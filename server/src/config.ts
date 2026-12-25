import "dotenv/config";
import { z } from "zod";
const optional = z.string().optional();
export const cfg = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(0).default(3000),
    HOST: z.string().default("127.0.0.1"),
    DATABASE_URL: z.string().url(),
    REDIS_URL: optional,
    JWT_SECRET: z.string().min(32),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/)
      .default("7d"),
    DEMO_MATCH_ID: z.literal("demo").default("demo"),
    SIMULATION_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(200)
      .max(3000)
      .default(2500),
    DEMO_OVERS_PER_INNINGS: z.coerce.number().int().min(1).max(20).default(5),
    SIMULATOR_ENABLED: z.enum(["true", "false"]).default("true"),
    AI_PROVIDER: z
      .enum(["local", "compatible", "test", "off"])
      .default("local"),
    AI_API_KEY: optional,
    AI_MODEL: optional,
    AI_BASE_URL: optional,
    VAPID_PUBLIC_KEY: optional,
    VAPID_PRIVATE_KEY: optional,
    VAPID_SUBJECT: optional,
    APP_ORIGIN: z.string().url().default("http://localhost:3000"),
  })
  .parse(process.env);
if (cfg.AI_PROVIDER === "test" && cfg.NODE_ENV !== "test")
  throw Error("Test model disabled outside tests");
if (
  cfg.AI_PROVIDER === "compatible" &&
  (!cfg.AI_API_KEY || !cfg.AI_MODEL || !cfg.AI_BASE_URL?.startsWith("https://"))
)
  throw Error("Configure compatible model environment");
if (
  cfg.NODE_ENV === "production" &&
  (!cfg.REDIS_URL ||
    !cfg.APP_ORIGIN.startsWith("https://") ||
    cfg.AI_PROVIDER === "off" ||
    !cfg.VAPID_PUBLIC_KEY ||
    !cfg.VAPID_PRIVATE_KEY ||
    !cfg.VAPID_SUBJECT)
)
  throw Error("Production requires HTTPS, Redis, AI and VAPID");
export const id = cfg.DEMO_MATCH_ID;
export const log = (action: string, info: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date(), action, ...info }));
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "REQUEST_FAILED",
  ) {
    super(message);
  }
}
