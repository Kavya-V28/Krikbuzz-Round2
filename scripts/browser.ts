import { cleanup } from "./isolated.js";
const { migrate, seed } = await import("../server/src/db.js");
await migrate();
await seed();
const { launch } = await import("../server/src/launch.js");
const stop = await launch();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await stop();
    await cleanup();
    process.exit(0);
  });
