import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

const holder = globalThis as unknown as { pool?: mysql.Pool };

export const pool = (holder.pool ??= mysql.createPool({
  uri: process.env.DATABASE_URL,
  connectionLimit: 10,
  timezone: "Z",
  charset: "utf8mb4",
}));

// Dates are stored and compared in UTC, whatever the database server's own time zone is.
if (!(pool as unknown as { utc?: boolean }).utc) {
  (pool as unknown as { utc?: boolean }).utc = true;
  pool.on("connection", (c) => { (c as unknown as { query(q: string): void }).query("SET time_zone = '+00:00'"); });
}

export const db = drizzle(pool, { schema, mode: "planetscale" });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type DB = typeof db | Tx;
export * from "./schema";
