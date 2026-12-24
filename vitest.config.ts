import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // The players' pieces, which pawns/fixture.ts reads without a server.
  assetsInclude: ["**/*.bin"],
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "e2e/**"],
    // Vitest blanks stylesheets by default; reduced-motion.test.ts reads them.
    css: { include: [/\.css\?raw$/] },
  },
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
    }),
  ],
});
