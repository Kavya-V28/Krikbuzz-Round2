import "dotenv/config";
import pg from "pg";
import { randomBytes } from "node:crypto";
// Unique schema per suite. Never truncate an existing application database.
const schema = "test_" + randomBytes(10).toString("hex");
const url = new URL(process.env.DATABASE_URL!);
const admin = new pg.Client({ connectionString: url.href });
await admin.connect();
await admin.query("CREATE SCHEMA " + schema);
await admin.end();
url.searchParams.set("options", "-c search_path=" + schema);
Object.assign(process.env, {
  DATABASE_URL: url.href,
  NODE_ENV: "test",
  AI_PROVIDER: "test",
  ADMIN_EMAIL: "operator@example.org",
  ADMIN_PASSWORD:
    process.env.E2E_OPERATOR_SECRET || randomBytes(20).toString("hex"),
  PORT: "3217",
  APP_ORIGIN: "http://127.0.0.1:3217",
  HOST: "127.0.0.1",
  SIMULATION_INTERVAL_MS: "850",
  DEMO_OVERS_PER_INNINGS: "5",
  JWT_SECRET: randomBytes(32).toString("hex"),
});
export async function cleanup() {
  const c = new pg.Client({ connectionString: url.href });
  await c.connect();
  await c.query("DROP SCHEMA " + schema + " CASCADE");
  await c.end();
}
