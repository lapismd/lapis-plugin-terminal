---
"@lapis-notes/lapis-plugin-terminal": minor
---

Rex sessions and tabs can be renamed: the session menu offers "Rename session…", and double-clicking a tab or pressing F2 on it renames its window. The mux client contract gains optional `renameSession` and `renameWindow` methods; hosts without them hide renaming. The pane close icon now matches the other header icons in size and weight. A pane that holds keyboard focus after Rex focused another pane now shows the idle cursor instead of blinking. Window tabs sit in a grey rounded track with a white pill for the active tab and dividers between the rest, share their width evenly as windows are added, and show a green prompt tile with white-edged cards stacked behind it for windows with several panes.
