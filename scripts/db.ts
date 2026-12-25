import { pool, migrate, seed } from "../server/src/db.js";
try {
  await migrate();
  if (process.argv.includes("seed")) await seed();
  console.log("Database ready");
} finally {
  await pool.end();
}
