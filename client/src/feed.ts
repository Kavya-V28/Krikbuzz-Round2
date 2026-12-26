import { useEffect, useState } from "react";
import { QueryClient } from "@tanstack/react-query";
import type { State, Ball, Event } from "../../shared/types.js";
export const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});
export const base = "/matches/demo";
export async function api<T>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
): Promise<T> {
  const token = sessionStorage.token;
  const r = await fetch("/api" + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(18000),
  });
  const value = await r.json();
  if (r.status === 401 && token && token === sessionStorage.token)
    window.dispatchEvent(new Event("expired"));
  if (!r.ok) throw Error(value.message || "Request failed. Please retry.");
  return value;
}
declare global {
  interface Window {
    KrikAlerts?: { enabled(): boolean; sync(): void };
  }
}
type Feed = { s: State; balls: Ball[] };
function cached(): Feed | undefined {
  try {
    return JSON.parse(localStorage.snapshot);
  } catch {
    return undefined;
  }
}
export function useFeed() {
  const [missed, count] = useState(0);
  const [feed, set] = useState(cached),
    [status, label] = useState("Connecting"),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let current = cached(),
      ws: WebSocket | undefined,
      dead = false,
      delay = 500,
      timer: number;
    function save(f: Feed) {
      current = f;
      set(f);
      try {
        localStorage.snapshot = JSON.stringify(f);
      } catch {
        /* storage disabled */
      }
    }
    function later() {
      if (dead) return;
      label(navigator.onLine ? "Reconnecting" : "Offline");
      timer = window.setTimeout(connect, delay + Math.random() * 300);
      delay = Math.min(delay * 2, 15000);
    }
    async function connect() {
      if (dead) return;
      if (!navigator.onLine) return later();
      try {
        if (!current) {
          const s = await api<State>(base);
          const { balls } = await api<{ balls: Ball[] }>(
            base + "/balls?since=" + Math.max(0, s.seq - 24),
          );
          if (dead) return;
          save({ s: balls.at(-1)?.state || s, balls });
        }
        const socket = (ws = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/ws?matchId=demo&since=" +
            current!.s.seq,
        ));
        let replaying = true;
        socket.onopen = () => {
          if (!dead) label("Catching up");
        };
        socket.onclose = (e) => {
          if (e.code === 1008) current = undefined;
          later();
        };
        socket.onmessage = (m) => {
          if (dead || socket !== ws || !current) return;
          const e: Event = JSON.parse(m.data);
          if (e.type === "ball") {
            if (e.seq <= current.s.seq) return;
            if (e.seq !== current.s.seq + 1) return socket.close();
            if (e.wicket) {
              if (replaying) count((n) => n + 1);
              else if (import.meta.env.MODE === "android")
                window.KrikAlerts?.sync();
            }
            save({ s: e.state, balls: [...current.balls.slice(-39), e] });
          } else if (e.type === "commentary")
            save({
              ...current,
              balls: current.balls.map((b) =>
                b.seq === e.seq
                  ? { ...b, source: "ai", commentary: e.commentary }
                  : b,
              ),
            });
          else if (e.type === "ready") {
            replaying = false;
            if (import.meta.env.MODE === "android") window.KrikAlerts?.sync();
            delay = 500;
            label("Live");
            void qc.invalidateQueries();
            void api<{ balls: Ball[] }>(
              base + "/balls?since=" + Math.max(0, e.seq - 40),
            )
              .then(({ balls }) => {
                if (!dead && current)
                  save({
                    ...current,
                    balls: current.balls.map(
                      (b) =>
                        balls.find(
                          (x) => x.seq === b.seq && x.source === "ai",
                        ) || b,
                    ),
                  });
              })
              .catch(() => {});
          } else void qc.invalidateQueries({ queryKey: [e.type] });
        };
      } catch {
        later();
      }
    }
    const offline = () => {
      label("Offline");
      ws?.close();
    };
    const online = () => retry((n) => n + 1);
    void connect();
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      dead = true;
      clearTimeout(timer);
      ws?.close();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, [attempt]);
  return {
    feed,
    status,
    missed,
    dismiss: () => count(0),
    retry: () => retry((n) => n + 1),
  };
}
