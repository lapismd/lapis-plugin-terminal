import type { StorybookConfig } from "@storybook/svelte-vite";
import tailwindcss from "@tailwindcss/vite";
import { mergeConfig } from "vite";
import { storybookDedupe, storybookOptimizeDeps } from "../storybook-vite";

// Package Storybook owns Terminal catalog acceptance under Plugins/Terminal/*.
const config: StorybookConfig = {
  framework: "@storybook/svelte-vite",
  stories: ["../src/**/*.stories.ts"],
  staticDirs: [{ from: "../spec/book", to: "/spec" }],
  addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
  core: { disableTelemetry: true },
  viteFinal: async (config) => {
    const next = mergeConfig(config, {
      resolve: { dedupe: storybookDedupe },
      build: { target: "esnext" },
      optimizeDeps: storybookOptimizeDeps,
    });
    // The Svelte compiler comes from vite.config.ts, which Storybook loads.
    next.plugins = [...(next.plugins ?? []), tailwindcss()];
    return next;
  },
};

export default config;
