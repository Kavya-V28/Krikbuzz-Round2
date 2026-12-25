import "dotenv/config";
import WebSocket from "ws";
import type { Event } from "../shared/types.js";
import { setTimeout as sleep } from "node:timers/promises";
const origin =
  process.env.LOAD_ORIGIN || process.env.APP_ORIGIN || "http://localhost:3000";
const start: number = (await (await fetch(origin + "/api/matches/demo")).json())
  .seq;
const clients = Array.from({ length: 50 }, () => ({
  ws: null as WebSocket | null,
  last: start,
  ready: false,
  seqs: [] as number[],
}));
const ms: number[] = [];
let gaps = 0,
  duplicates = 0,
  replay = 0,
  errors = 0,
  measuring = false;
const open = (c: (typeof clients)[number]) => {
  c.ready = false;
  const ws = (c.ws = new WebSocket(
    origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + c.last,
  ));
  ws.on("error", () => errors++);
  ws.on("close", () => {
    if (ws === c.ws) c.ready = false;
  });
  ws.on("message", (m) => {
    const e: Event = JSON.parse(m.toString());
    if (e.type === "ready") c.ready = true;
    if (e.type !== "ball") return;
    if (e.seq <= c.last) duplicates++;
    if (e.seq > c.last + 1) gaps += e.seq - c.last - 1;
    c.last = e.seq;
    c.seqs.push(e.seq);
    if (!c.ready) replay++;
    else if (measuring) ms.push(Math.max(0, Date.now() - e.at));
  });
};
async function wait(test: () => boolean) {
  const end = Date.now() + 20000;
  while (!test()) {
    if (Date.now() > end) throw Error("Timed out");
    await sleep(10);
  }
}
try {
  clients.forEach(open);
  await wait(() => clients.every((c) => c.ready));
  measuring = true;
  const high = Math.max(...clients.map((c) => c.last));
  await wait(() => clients.every((c) => c.last >= high + 3));
  const group = clients.slice(0, 10);
  group.forEach((c) => c.ws!.terminate());
  await wait(() => clients.slice(10).every((c) => c.last >= high + 5));
  replay = 0;
  group.forEach(open);
  await wait(() => clients.every((c) => c.ready && c.last >= high + 8));
  const missing = clients.reduce(
    (n, c) => n + Math.max(0, high + 8 - c.last),
    gaps,
  );
  const same = clients.every((c) => c.seqs.join() === clients[0].seqs.join());
  ms.sort((a, b) => a - b);
  const max = ms.at(-1)!,
    pass =
      same &&
      ms.length >= 370 &&
      max < 1000 &&
      !errors &&
      !missing &&
      !duplicates &&
      replay >= 20;
  console.log(
    JSON.stringify({
      pass,
      clients: clients.length,
      start,
      end: clients[0].last,
      same,
      replay,
      missing,
      duplicates,
      errors,
      samples: ms.length,
      p50: ms[Math.floor(ms.length * 0.5)],
      p95: ms[Math.floor(ms.length * 0.95)],
      max,
    }),
  );
  if (!pass) process.exitCode = 1;
} finally {
  clients.forEach((c) => c.ws?.terminate());
}
