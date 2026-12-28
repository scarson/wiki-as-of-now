// ABOUTME: Lets Node run this folder's TypeScript directly by resolving extensionless imports to .ts files.
// ABOUTME: Used as: node --import ./record/wiki/ts-resolve.mjs record/wiki/cli.ts
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
      try { return next(`${specifier}.ts`, context); } catch { /* fall through to the default resolver */ }
    }
    return next(specifier, context);
  },
});
