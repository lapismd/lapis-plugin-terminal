---
name: lapis-rex
description: Work with Rex sessions, tabs, panes and activity in Lapis, or use the Rex CLI on the connected host.
---

# Rex in Lapis

A session contains tabs. Rex calls a tab a window and a pane a block. The outer Lapis workspace tab usually stays in place as you switch Rex tabs.

In Lapis, open **Rex: Attach session** to choose a host and session. With a Rex pane active, use its inline Command Palette for **Change Session…**, **New Tab**, **Rename Tab** or **Show Activity**. Select an Activity row to focus its pane. The pane header offers split right, split down and zoom. Use the owning plugin’s settings for appearance and tab placement.

When an agent has a shell on the intended Rex host, run `rex __internal skill --feature-session-naming=false` for that CLI version’s guide. If it is unavailable, use `rex --help` and the relevant command’s help.

- Identify your connection with `rex whoami --json` and list sessions with `rex ls --json`. Compare the host and session with the one open in Lapis, especially when Lapis uses an SSH forward.
- Inspect the selected session with `rex session inspect SESSION --json`. Find its active window and focused block. An inherited `REX_BLOCK` identifies the calling shell and can differ from the pane the user is viewing.
- Use the full target ID for each action. For example, `rex window new -s SESSION Logs` adds a tab, `rex split -b BLOCK --split=right` splits a pane, and `rex capture -b BLOCK --trim` reads its output. Replace SESSION and BLOCK with IDs from that host.
- Closing a Rex tab ends its panes for every attached client. To leave the view while keeping its processes running, close the outer Lapis workspace tab.

A browser session can attach to a remote Rex host through Lapis. Run CLI commands in a shell that can reach that host.
