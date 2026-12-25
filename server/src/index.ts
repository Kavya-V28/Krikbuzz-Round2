import { launch } from "./launch.js";
import { log } from "./config.js";
const stop = await launch().catch((e) => {
  log("startup_failed", { code: e.code ?? "configuration" });
  process.exit(1);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    setTimeout(() => process.exit(1), 15000).unref();
    await stop();
    process.exit(0);
  });
