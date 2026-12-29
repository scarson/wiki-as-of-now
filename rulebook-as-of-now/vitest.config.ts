// ABOUTME: Vitest configuration for the rulebook project's unit tests.
// ABOUTME: Runs in plain Node; no network, no downloaded corpus needed.
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { environment: "node", include: ["test/**/*.test.ts"] } });
