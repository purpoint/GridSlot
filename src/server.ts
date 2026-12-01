import pg from "pg";
import { buildApi } from "./api.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required");
}

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new RangeError("PORT must be an integer between 1 and 65535");
}

const pool = new pg.Pool({ connectionString });
const app = buildApi(pool);
app.addHook("onClose", () => pool.end());
pool.on("error", (error) => console.error(error));

try {
  await pool.query("SELECT 1 FROM account_sessions LIMIT 0");
  const address = await app.listen({ host: process.env.HOST ?? "127.0.0.1", port });
  console.log(`GridSlot API listening at ${address}`);
} catch (error) {
  await app.close();
  throw error;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
  });
}
