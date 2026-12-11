---
"@lapis-notes/lapis-plugin-terminal": patch
---

Draw a Rex pane that another client sizes at its imposed grid instead of a stale 80x24 canvas, so prompts no longer garble and long lines wrap at the owner's width.

Rex panes another client controls are now claimed when you focus them by default (`terminal.rex.claimMode` `focus`), so the pane fits and wraps to its Lapis pane. Choose `manual` to keep the other client's size until you use Take control.
