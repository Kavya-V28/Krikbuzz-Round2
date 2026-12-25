import express, {
  type RequestHandler,
  type ErrorRequestHandler,
} from "express";
import { rateLimit } from "express-rate-limit";
import cors from "cors";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { pool, state, board, tx, emit } from "./db.js";
import { cfg, id, log, Failure } from "./config.js";
import { testPush } from "./jobs.js";
import { ask, moderate, aiStatus } from "./ai.js";
import { predict, tick, history } from "./simulator.js";
import { validCursor, type Hub } from "./hub.js";
import { buckets, type User } from "../../shared/types.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      fan?: User;
      sid?: string;
    }
  }
}
const auth: RequestHandler = async (req, _res, next) => {
  const header = req.get("authorization") || "";
  if (!header.startsWith("Bearer ")) throw new Failure(401, "Sign in first.");
  let claims;
  try {
    claims = jwt.verify(header.slice(7), cfg.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "krikbuzz",
    });
  } catch {
    throw new Failure(401, "Invalid or expired session.");
  }
  if (typeof claims === "string" || !claims.jti)
    throw new Failure(401, "Invalid session.");
  req.sid = claims.jti;
  req.fan = (
    await pool.query(
      "SELECT u.id,u.email,u.name,u.role FROM users u JOIN sessions s ON s.uid=u.id WHERE s.id=$1 AND u.id=$2 AND expires>now()",
      [claims.jti, claims.sub],
    )
  ).rows[0];
  if (!req.fan) throw new Failure(401, "Session expired.");
  next();
};
const admin: RequestHandler = (req, _res, next) => {
  if (req.fan?.role !== "admin")
    throw new Failure(403, "Administrator access required.");
  next();
};
const text = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^<>\p{Cc}]+$/u);
const credentials = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((p) => Buffer.byteLength(p) <= 72 && !!p.trim()),
});
const limiter = (limit: number) =>
  rateLimit({
    limit,
    windowMs: 60000,
    message: {
      error: "RATE_LIMIT",
      message: "Too many requests. Try again shortly.",
    },
  });
export function api(hub: Hub) {
  const app = express(),
    base = "/api/matches/" + id;
  app.disable("x-powered-by");
  if (process.env.TRUSTED_PROXIES)
    app.set("trust proxy", process.env.TRUSTED_PROXIES.split(","));
  app.use(
    cors({ origin: cfg.APP_ORIGIN }),
    helmet({
      crossOriginOpenerPolicy: { policy: "same-origin" },
      contentSecurityPolicy: {
        directives: {
          "connect-src": ["'self'", cfg.APP_ORIGIN.replace(/^http/, "ws")],
          "upgrade-insecure-requests":
            cfg.NODE_ENV === "production" ? [] : null,
        },
      },
    }),
    express.json({ limit: "10kb" }),
  );
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/api/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  });
  app.post(
    ["/api/auth/signup", "/api/auth/login"],
    limiter(40),
    async (req, res) => {
      const { email, password } = credentials.parse(req.body);
      const signup = req.path.endsWith("signup");
      const user: User = await tx(async (c) => {
        if (signup) {
          const name = text(40).parse(req.body.name);
          const added = await c.query(
            "INSERT INTO users(email,hash,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,email,name,role",
            [email, await bcrypt.hash(password, 12), name],
          );
          if (!added.rowCount)
            throw new Failure(409, "Email is already registered.");
          return added.rows[0];
        }
        const u = (await c.query("SELECT * FROM users WHERE email=$1", [email]))
          .rows[0];
        if (!u || !(await bcrypt.compare(password, u.hash)))
          throw new Failure(401, "Incorrect email or password.");
        return { id: u.id, email: u.email, name: u.name, role: u.role };
      });
      const sid = randomUUID();
      const token = jwt.sign({ sub: user.id }, cfg.JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: cfg.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
        jwtid: sid,
        issuer: "krikbuzz",
      });
      await pool.query("INSERT INTO sessions VALUES($1,$2,to_timestamp($3))", [
        sid,
        user.id,
        (jwt.decode(token) as jwt.JwtPayload).exp,
      ]);
      res.json({ user, token });
    },
  );
  app.get("/api/auth/me", auth, (req, res) => {
    res.json({ user: req.fan });
  });
  app.post("/api/auth/logout", auth, async (req, res) => {
    await pool.query("DELETE FROM sessions WHERE id=$1", [req.sid]);
    res.json({ ok: true });
  });
  const match = async () => ({
    ...(await state()),
    name: "Mumbai Waves vs Delhi Kites",
    demo: true,
    ai: aiStatus,
  });
  app.get("/api/matches", async (_req, res) => {
    res.json({ matches: [await match()] });
  });
  app.get([base, base + "/scorecard"], async (_req, res) => {
    res.json(await match());
  });
  app.get(base + "/balls", async (req, res) => {
    const since = req.query.since ?? "0";
    if (!validCursor(since)) throw new Failure(400, "Invalid sequence.");
    const end = (await state()).seq;
    let pos = Number(since);
    res.type("json").write('{"balls":[');
    while (pos < end && !res.destroyed) {
      const rows = await history(pos, end);
      if (!rows.length) throw Error("missing deliveries");
      const chunk =
        (pos === Number(since) ? "" : ",") +
        rows.map((row) => JSON.stringify(row)).join(",");
      pos = rows.at(-1)!.seq;
      if (!res.write(chunk)) {
        const abort = new AbortController();
        try {
          await Promise.race([
            once(res, "drain", { signal: abort.signal }),
            once(res, "close", { signal: abort.signal }),
          ]);
        } finally {
          abort.abort();
        }
      }
    }
    res.end("]}");
  });
  app.post(base + "/predictions", auth, async (req, res) => {
    const { innings, over, bucket } = z
      .object({
        innings: z.number().int().positive(),
        over: z.number().int().min(1).max(20),
        bucket: z.enum(buckets),
      })
      .parse(req.body);
    res.json(await predict(req.fan!.id, innings, over, bucket));
  });
  app.get(base + "/predictions/me", auth, async (req, res) => {
    res.json({
      picks: (
        await pool.query(
          "SELECT innings,ov AS over,bucket,points FROM predictions WHERE match=$1 AND uid=$2 ORDER BY innings DESC,ov DESC",
          [id, req.fan!.id],
        )
      ).rows,
    });
  });
  app.get(base + "/leaderboard", async (_req, res) => {
    res.json({ leaderboard: await board() });
  });
  app.get(base + "/chat", async (_req, res) => {
    res.json({
      chat: (
        await pool.query(
          "SELECT c.id,name,text,(extract(epoch from at)*1000)::bigint::float8 at FROM chat c JOIN users u ON u.id=c.uid WHERE match=$1 ORDER BY c.id DESC LIMIT 50",
          [id],
        )
      ).rows.reverse(),
    });
  });
  app.post(base + "/chat", auth, async (req, res) => {
    const msg = text(280).parse(req.body?.text),
      uid = req.fan!.id;
    if (!(await hub.allow(uid)))
      throw new Failure(
        429,
        "Five messages per ten seconds. Please wait.",
        "RATE_LIMIT",
      );
    const ok = await moderate(msg);
    const chat = await tx(async (c) => {
      await c.query(
        "INSERT INTO moderation(match,uid,decision) VALUES($1,$2,$3)",
        [id, uid, ok === null ? "unavailable" : ok ? "allowed" : "blocked"],
      );
      if (!ok) return null;
      const row = (
        await c.query(
          "INSERT INTO chat(match,uid,text) VALUES($1,$2,$3) RETURNING id,at",
          [id, uid, msg],
        )
      ).rows[0];
      const chat = {
        id: row.id,
        at: row.at.getTime(),
        name: req.fan!.name,
        text: msg,
      };
      await emit(c, { type: "chat", chat });
      return chat;
    });
    if (ok === null)
      throw new Failure(503, "Moderation temporarily unavailable.");
    if (!chat)
      throw new Failure(
        422,
        "Your message violates the community guidelines.",
        "MESSAGE_REJECTED",
      );
    hub.notify();
    res.json(chat);
  });
  app.post(base + "/ask", limiter(40), async (req, res) => {
    const q = text(240).parse(req.body?.question);
    const snapshot = await state();
    res.json({
      answer: await ask(snapshot, q, (await board())[0]),
      seq: snapshot.seq,
    });
  });
  app.get(base + "/summary", async (_req, res) => {
    res.json({
      summary:
        (
          await pool.query(
            "SELECT payload FROM summaries WHERE match=$1 ORDER BY innings DESC LIMIT 1",
            [id],
          )
        ).rows[0]?.payload ?? null,
    });
  });
  app.post(base + "/simulate", auth, admin, async (_req, res) => {
    const b = await tick(true);
    hub.notify();
    res.json(b);
  });
  app.get("/api/admin/status", auth, admin, async (_req, res) => {
    res.json({
      simulator: cfg.SIMULATOR_ENABLED === "true",
      seq: (await state()).seq,
      ...hub.status(),
      database: true,
      ai: aiStatus,
      counts: (
        await pool.query(
          "SELECT decision,count(*)::int count FROM moderation WHERE match=$1 GROUP BY decision",
          [id],
        )
      ).rows,
      pending: (
        await pool.query(
          "SELECT count(*)::int n FROM jobs WHERE NOT done AND attempts<3",
        )
      ).rows[0].n,
    });
  });
  app.get("/api/push/key", (_req, res) => {
    res.json({ key: cfg.VAPID_PUBLIC_KEY || null });
  });
  app.post("/api/push/test", auth, limiter(5), async (req, res) => {
    const result = await testPush(
      req.fan!.id,
      z.string().url().parse(req.body?.endpoint),
    );
    if (result === "missing")
      throw new Failure(
        404,
        "Subscription expired. Disable and enable alerts again.",
      );
    if (result === "failed")
      throw new Failure(503, "Push service unavailable. Try again later.");
    res.json({ accepted: true });
  });
  app.post("/api/push/subscribe", auth, async (req, res) => {
    const data = z
      .object({
        endpoint: z.string().url(),
        keys: z.object({
          auth: z.string().regex(/^[\w-]{22}$/),
          p256dh: z.string().regex(/^[\w-]{87}$/),
        }),
      })
      .parse(req.body);
    const u = new URL(data.endpoint);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(
        u.hostname,
      )
    )
      throw new Failure(400, "Unsupported push service.");
    await pool.query(
      "INSERT INTO subscriptions VALUES($1,$2,$3) ON CONFLICT(endpoint) DO UPDATE SET uid=excluded.uid,data=excluded.data",
      [data.endpoint, req.fan!.id, data],
    );
    res.json({ ok: true });
  });
  app.delete("/api/push/unsubscribe", auth, async (req, res) => {
    await pool.query("DELETE FROM subscriptions WHERE endpoint=$1 AND uid=$2", [
      z.string().url().parse(req.body?.endpoint),
      req.fan!.id,
    ]);
    res.json({ ok: true });
  });
  app.use("/api", () => {
    throw new Failure(404, "Unknown match or route.");
  });
  if (existsSync("client/dist/index.html")) {
    app.use(express.static("client/dist"));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(resolve("client/dist/index.html"));
    });
  }
  const errors: ErrorRequestHandler = (e, _req, res, _next) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (e instanceof Failure) {
      res.status(e.status).json({ error: e.code, message: e.message });
      return;
    }
    if (e instanceof z.ZodError || e.status === 400 || e.status === 413) {
      res.status(e.status || 400).json({
        error: "INVALID_INPUT",
        message: "Check the required fields and lengths.",
      });
      return;
    }
    log("request_failed", { code: e.code ?? "internal" });
    res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to complete request.",
    });
  };
  app.use(errors);
  return app;
}
