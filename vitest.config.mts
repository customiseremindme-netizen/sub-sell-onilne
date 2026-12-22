import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"], fileParallelism: false, testTimeout: 20000 },
  resolve: { alias: { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") } },
});
