import "dotenv/config";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { db, pool } from "../src/db";

migrate(db, { migrationsFolder: "./drizzle" })
  .then(() => console.log("Database is up to date."))
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => pool.end());
