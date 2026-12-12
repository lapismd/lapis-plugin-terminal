import type { PackagedSkill, Plugin } from "@lapis-notes/api";
import skill from "./rex-skill-content.json" with { type: "json" };

/** Contribute once, from the plugin that owns the Rex view in this App. */
export function contributeRexSkill(plugin: Plugin, packages: PackagedSkill[]) {
  const { name, description, instructions } = skill;
  packages.push({
    name,
    source: plugin.id,
    version: plugin.manifest.version,
    files: {
      "SKILL.md": `---\nname: ${name}\ndescription: ${description}\n---\n\n${instructions}\n`,
    },
  });
  plugin.register(() => { packages.length = 0; });
  plugin.registerAgentSkill?.(skill);
}
