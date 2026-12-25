import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { createClient } from "redis";
import { randomUUID } from "node:crypto";
import { cfg, id, log, Failure } from "./config.js";
import { pool, state } from "./db.js";
import { history } from "./simulator.js";
import type { Event } from "../../shared/types.js";
export const validCursor = (s: unknown) =>
  typeof s === "string" && /^\d+$/.test(s) && +s <= 2147483647;
const channel = "krikbuzz:" + id + ":events";
const windowScript = `
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]-10000)
if redis.call('ZCARD',KEYS[1])>=5 then return 0 end
redis.call('ZADD',KEYS[1],ARGV[1],ARGV[2])
redis.call('PEXPIRE',KEYS[1],10000)
return 1`;
export function createHub() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const pub = cfg.REDIS_URL
    ? createClient({ url: cfg.REDIS_URL, disableOfflineQueue: true })
    : null;
  const sub = pub?.duplicate();
  const local = new Map<string, number[]>();
  const alive = new Set<WebSocket>();
  const peers = new Map<
    WebSocket,
    { last: number; replaying: boolean; buffer: Event[] }
  >();
  let offset = "0",
    busy = false,
    again = false,
    closed = false;
  const timers: NodeJS.Timeout[] = [];
  function send(ws: WebSocket, e: Event) {
    if (ws.bufferedAmount > 4e6) return ws.terminate();
    if (ws.readyState === 1) ws.send(JSON.stringify(e));
  }
  function dispatch(ws: WebSocket, e: Event) {
    const p = peers.get(ws);
    if (!p) return;
    if (p.replaying) {
      if (p.buffer.length > 1000) return ws.terminate();
      p.buffer.push(e);
      return;
    }
    if (e.type === "ball") {
      if (e.seq <= p.last) return;
      if (e.seq !== p.last + 1) {
        p.buffer.push(e);
        void replay(ws);
        return;
      }
      p.last = e.seq;
    }
    send(ws, e);
  }
  async function replay(ws: WebSocket) {
    const p = peers.get(ws)!;
    p.replaying = true;
    try {
      const high = (await state()).seq;
      if (p.last > high) return ws.close(1008, "Invalid cursor");
      while (p.last < high && ws.readyState === 1) {
        const rows = await history(p.last, high);
        if (!rows.length) throw Error("Gap");
        for (const ball of rows) {
          while (ws.readyState === 1 && ws.bufferedAmount > 500000)
            await new Promise((r) => setTimeout(r, 15));
          if (ws.readyState !== 1) return;
          if (ball.seq !== p.last + 1) throw Error("Gap");
          send(ws, ball);
          p.last = ball.seq;
        }
      }
      const buffered = p.buffer.splice(0);
      p.replaying = false;
      for (const e of buffered) dispatch(ws, e);
      if (!p.replaying) send(ws, { type: "ready", seq: p.last });
    } catch {
      ws.close(1011, "Replay failed");
    }
  }
  // Redis transports the high-water signal. Every gateway consumes the same
  // committed records in order, even after missed or repeated notifications.
  async function drain() {
    if (closed) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        const { rows } = await pool.query(
          "SELECT id,event FROM outbox WHERE match=$1 AND id>$2 ORDER BY id LIMIT 256",
          [id, offset],
        );
        for (const row of rows) {
          for (const ws of peers.keys()) dispatch(ws, row.event);
          offset = row.id;
        }
        if (rows.length === 256) again = true;
      } while (again && !closed);
    } catch {
      log("outbox_retry");
    } finally {
      busy = false;
    }
  }
  function notify() {
    void drain();
    if (pub?.isReady)
      void pub.publish(channel, "committed").catch(() => log("publish_retry"));
  }
  async function attach(server: Server) {
    if (pub && sub) {
      for (const r of [pub, sub])
        r.on("error", () => log("redis_disconnected"));
      await Promise.all([pub.connect(), sub.connect()]);
    }
    offset = (
      await pool.query(
        "SELECT coalesce(max(id),0) n FROM outbox WHERE match=$1",
        [id],
      )
    ).rows[0].n;
    if (sub) await sub.subscribe(channel, () => void drain());
    timers.push(
      setInterval(drain, 450),
      setInterval(() => {
        for (const ws of peers.keys()) {
          if (!alive.delete(ws)) ws.terminate();
          else ws.ping();
        }
        for (const [k, t] of local)
          if (t.at(-1)! < Date.now() - 10000) local.delete(k);
      }, 20000),
    );
    server.on("upgrade", (req, socket, head) => {
      try {
        const u = new URL(req.url!, "http://internal");
        const since = u.searchParams.get("since") ?? "0";
        if (
          u.pathname !== "/ws" ||
          u.searchParams.get("matchId") !== id ||
          !validCursor(since) ||
          (req.headers.origin && req.headers.origin !== cfg.APP_ORIGIN)
        ) {
          socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          peers.set(ws, { last: +since, replaying: true, buffer: [] });
          alive.add(ws);
          ws.on("close", () => {
            alive.delete(ws);
            peers.delete(ws);
          });
          ws.on("pong", () => alive.add(ws));
          ws.on("error", () => ws.terminate());
          ws.on("message", () =>
            send(ws, { type: "error", message: "Read-only feed" }),
          );
          void replay(ws);
        });
      } catch {
        socket.destroy();
      }
    });
  }
  async function allow(uid: string) {
    const now = Date.now();
    if (pub) {
      try {
        return (
          (await pub.eval(windowScript, {
            keys: [channel + ":chat:" + uid],
            arguments: [String(now), randomUUID()],
          })) === 1
        );
      } catch {
        throw new Failure(503, "Chat rate limiter unavailable.");
      }
    }
    const times = (local.get(uid) ?? []).filter((t) => t > now - 10000);
    if (times.length >= 5) return false;
    local.set(uid, [...times, now]);
    return true;
  }
  async function close() {
    closed = true;
    timers.forEach(clearInterval);
    for (const ws of peers.keys()) ws.terminate();
    wss.close();
    if (sub?.isOpen) sub.destroy();
    if (pub?.isOpen) pub.destroy();
  }
  return {
    notify,
    attach,
    allow,
    close,
    status: () => ({
      clients: peers.size,
      redis: !!(pub?.isReady && sub?.isReady),
    }),
  };
}
export type Hub = ReturnType<typeof createHub>;
