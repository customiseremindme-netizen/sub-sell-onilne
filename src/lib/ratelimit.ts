import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Fixed-window limiter kept in the database, so it holds across restarts and several app processes. */
export async function rateLimit(key: string, max: number, windowSec: number) {
  const k = key.slice(0, 190);
  await db.execute(sql`
    INSERT INTO rate_limits (\`key\`, \`count\`, reset_at) VALUES (${k}, 1, UTC_TIMESTAMP() + INTERVAL ${windowSec} SECOND)
    ON DUPLICATE KEY UPDATE
      \`count\` = IF(reset_at <= UTC_TIMESTAMP(), 1, \`count\` + 1),
      reset_at = IF(reset_at <= UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL ${windowSec} SECOND, reset_at)`);
  const [rows] = (await db.execute(sql`SELECT \`count\` AS n FROM rate_limits WHERE \`key\` = ${k}`)) as unknown as [{ n: number }[]];
  return Number(rows[0]?.n ?? 1) <= max;
}

/** Forgets what was counted, after proof that the right person is there. */
export const clearLimit = (key: string) => db.execute(sql`DELETE FROM rate_limits WHERE \`key\` = ${key.slice(0, 190)}`);

export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";
