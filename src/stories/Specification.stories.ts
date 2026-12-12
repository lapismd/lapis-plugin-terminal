import type { Meta, StoryObj } from "@storybook/svelte-vite";
import Specification from "./Specification.svelte";

const meta = {
  title: "Specification",
  component: Specification,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Specification>;
export default meta;

export const Book: StoryObj<typeof meta> = {};
