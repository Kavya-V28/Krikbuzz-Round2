import pg from "pg";
import type { PoolClient } from "pg";
import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { cfg, id, log } from "./config.js";
import { start, teams } from "./game.js";
import type { Event, State, Rank } from "../../shared/types.js";
export const pool = new pg.Pool({
  connectionString: cfg.DATABASE_URL,
  max: 14,
  connectionTimeoutMillis: 5000,
});
pool.on("error", () => log("database_disconnected"));
export async function tx<T>(fn: (client: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function migrate() {
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(71244)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS migrations(version int PRIMARY KEY)",
    );
    if (!(await c.query("SELECT 1 FROM migrations WHERE version=1")).rowCount) {
      await c.query(await readFile("server/migrations/001.sql", "utf8"));
      await c.query("INSERT INTO migrations VALUES(1)");
    }
    for (const team of teams) {
      await c.query("INSERT INTO teams VALUES($1) ON CONFLICT DO NOTHING", [
        team.name,
      ]);
      await c.query(
        "INSERT INTO players SELECT unnest($1::text[]),$2 ON CONFLICT DO NOTHING",
        [team.players, team.name],
      );
    }
    const max = cfg.DEMO_OVERS_PER_INNINGS;
    await c.query(
      "INSERT INTO matches(id,overs) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [id, max],
    );
    await c.query(
      "INSERT INTO simulator(match,state) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [id, start(id, max)],
    );
  });
}
export async function seed() {
  const email = z.string().email().parse(process.env.ADMIN_EMAIL).toLowerCase();
  const password = z.string().min(12).max(72).parse(process.env.ADMIN_PASSWORD);
  await pool
    .query(
      "INSERT INTO users(email,name,hash,role) VALUES($1,'Match operator',$2,'admin') ON CONFLICT(email) DO UPDATE SET hash=excluded.hash WHERE users.role='admin' RETURNING id",
      [email, await bcrypt.hash(password, 12)],
    )
    .then((r) => {
      if (!r.rowCount) throw Error("Admin email belongs to an existing fan");
    });
}
export async function state(
  c: PoolClient | pg.Pool = pool,
  lock = false,
): Promise<State> {
  return (
    await c.query(
      "SELECT state FROM simulator WHERE match=$1" +
        (lock ? " FOR UPDATE" : ""),
      [id],
    )
  ).rows[0].state;
}
export async function board(c: PoolClient | pg.Pool = pool): Promise<Rank[]> {
  return (
    await c.query(
      'SELECT uid "userId",name,points,correct,total,round(100.0*correct/total)::int accuracy,(row_number() over(order by points desc,correct desc,uid))::int rank FROM leaderboard JOIN users ON uid=users.id WHERE match=$1 ORDER BY rank',
      [id],
    )
  ).rows;
}
// Serialize outbox allocation through the match lock so commit order equals id order.
export async function emit(c: PoolClient, event: Event) {
  await c.query("SELECT 1 FROM simulator WHERE match=$1 FOR UPDATE", [id]);
  await c.query("INSERT INTO outbox(match,event) VALUES($1,$2)", [id, event]);
}
