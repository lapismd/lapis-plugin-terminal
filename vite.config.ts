import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { storybookDedupe, storybookOptimizeDeps } from "./storybook-vite";

export default defineConfig({
  plugins: [svelte()],
  test: {
    projects: [
      {
        // Inherit the Svelte plugin so `.svelte.ts` runes compile in tests.
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        // Plugins/Terminal/* interaction and axe lanes (LPT-007).
        plugins: [
          svelte({ preprocess: vitePreprocess() }),
          storybookTest({ configDir: ".storybook" }),
        ],
        resolve: { dedupe: storybookDedupe },
        optimizeDeps: storybookOptimizeDeps,
        test: {
          name: "storybook",
          testTimeout: 45_000,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium", viewport: { width: 1280, height: 800 } }],
          },
        },
      },
    ],
  },
});
