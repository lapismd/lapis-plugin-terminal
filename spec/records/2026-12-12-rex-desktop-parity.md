# Rex desktop and Terminal Storybook review

The review uses the running Rex desktop app and the Terminal plugin’s app-backed Storybook. The Toolbar story boots one Lapis workspace and one in-memory session. Its placement control moves the toolbar around the mounted panes. Terminal and Rex use the same review settings source. LPT-007 tracks catalog coverage.

| Surface | Desktop reference | Storybook review |
| --- | --- | --- |
| Horizontal tabs | The session selector, tab strip, eye, command and plus buttons share a row above or below the panes. | Both positions use the mux window header. The top strip has an 8 px gap to the pane cards. A long tab title fades at the edge and its close control overlays the title. |
| Left and right sidebars | The toggle stays in its top corner when the sidebar closes. In the left sidebar, Activity, Command Palette and New Tab sit together toward the panes. The right sidebar mirrors the order. | Both positions use the Design Core rail. Closing it expands the panes and reserves header space in the upper outside pane. The workspace host owns the surrounding window chrome. |
| Activity | Horizontal tabs open a compact list with status groups, program icons, session names, relative ages and a filter. In sidebar mode, Activity replaces the tab list and the footer stays available. | Both placements use the same activity component. Grouping by status, filtering, offline state and navigation to a pane have review fixtures. |
| Command palette | The search field is 30 px high, with roughly 12 px corners in a 330 px wide palette. Rename Session replaces the results with a labeled input, the existing name as a placeholder, and a short hint. | The palette opens centered in the page, keeps its origin across steps and leaves the terminal visible. Selection and hover colors come from Lapis. Placement actions use the desktop labels. |
| Settings | Rex exposes toolbar, tabs, panes and terminal typography preferences. | The plugin API declares Interface, Typography, Advanced font settings, and Tabs and activity groups. The settings renderer supplies the controls. The Tasks catalog’s settings heading uses DM Sans Variable at 16 px and weight 700. |

## After visual review

1. Wire the Lapis workspace tab title to the active session name in the production views. Move approved commands and settings from the review fixture into the Terminal and standalone Rex plugin registrations. Exercise load, unload, persisted values and hotkey overrides in both plugins.
2. Extend search to sessions and tabs. Map additional desktop commands to available host operations, including moving tabs between sessions, Undo Close, Mute Tab, Mark as Unread and Go to Directory. Resolve host support before exposing each action.
3. Extend Activity to the desktop’s session grouping and priority grouping commands. Verify list selection, host filtering and keyboard navigation with multiple hosts.
4. Qualify renderer support for advanced typography, including line height, character spacing, ligatures and face overrides. Verify font changes against real terminal output. Check popovers and settings retain the Lapis UI font.
5. Compare live data against the approved stories in both plugins. Recheck nested splits, narrow windows, palette focus restoration and close confirmation before updating visual baselines.
