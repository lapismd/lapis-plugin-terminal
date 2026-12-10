import type { Preview } from "@storybook/svelte-vite";
import "@lapismd/design-core/storybook.css";
import "@lapismd/design-core/themes/lapis.css";
import "@lapismd/design-core/workspace/workspace.tokens.css";

document.documentElement.dataset.uiTheme = "lapis";

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    options: { storySort: { order: ["Plugins", ["Terminal", ["Rex"]]] } },
  },
  globalTypes: {
    colorMode: {
      description: "Colour mode",
      toolbar: {
        icon: "mirror",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { colorMode: "light" },
  decorators: [
    (story, context) => {
      document.documentElement.classList.toggle("dark", context.globals.colorMode === "dark");
      document.documentElement.dataset.uiTheme = "lapis";
      return story();
    },
  ],
};

export default preview;
