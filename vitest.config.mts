import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

process.env.TZ ??= "Asia/Ho_Chi_Minh"; // tests write Vietnam wall clocks; workers inherit this
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// *.ui.test.tsx are React Native component tests: jest-expo runs them (jest.config.js).
// CI runners vary several times in speed: no per-test timeout there (timing tests skip themselves on CI); 20 s locally still flags a hang.
export default defineConfig({
  resolve: { alias: [{ find: /^@\/assets\//, replacement: at("./assets/") }, { find: /^@\//, replacement: at("./src/") }] },
  define: { __DEV__: "false" },
  test: { setupFiles: ["./src/test/vitest.setup.ts"], exclude: [...configDefaults.exclude, "**/*.ui.test.tsx", ".claude/**"], ...(process.env.CI ? { testTimeout: 0 } : { testTimeout: 20_000 }) },
});
