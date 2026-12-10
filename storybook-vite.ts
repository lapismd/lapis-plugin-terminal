// Browser dependency handling shared by Storybook and its Vitest lane.
// Source packages compile through Vite; their CommonJS leaves are prebundled.
export const storybookOptimizeDeps = {
  exclude: ["@lapismd/design-core", "@lapis-notes/api", "ghostty-web"],
  include: [
    "@lapismd/design-core > @iconify/utils",
    "@lapismd/design-core > @iconify/utils > debug",
    "@lapis-notes/api > @iconify/utils",
    "@lapis-notes/api > @iconify/utils > debug",
    "@lapis-notes/api > eventemitter3",
    "@lapismd/design-core > bits-ui",
    "storybook > @testing-library/dom",
    "@storybook/addon-a11y/preview",
  ],
  esbuildOptions: { target: "esnext" },
};

export const storybookDedupe = ["svelte"];
