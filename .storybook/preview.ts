import type { Preview } from "@storybook/svelte-vite";
import "@lapismd/design-core/storybook.css";
import "@lapismd/design-core/themes/lapis.css";
import "@lapismd/design-core/workspace/workspace.tokens.css";
import "@lapismd/design-core/forms/form.tokens.css";
import "@lapis-notes/ui/theme.css";

document.documentElement.dataset.uiTheme = "lapis";

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    options: {
      storySort: { order: ["Specification", "Plugins", ["Terminal", ["Rex"]]] },
    },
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
      document.body.toggleAttribute(
        "data-ui-catalog-full-viewport",
        context.parameters.layout === "fullscreen",
      );
      document.documentElement.classList.toggle(
        "dark",
        context.globals.colorMode === "dark",
      );
      document.documentElement.dataset.uiTheme = "lapis";
      return story();
    },
  ],
};

export default preview;
