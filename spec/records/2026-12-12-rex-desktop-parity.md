# Rex desktop and Terminal Storybook review

The review uses the running Rex desktop app and the Terminal plugin’s app-backed Storybook. The Toolbar story boots one Lapis workspace and one in-memory session. Its placement control moves the toolbar around the mounted panes. Terminal and Rex use the same plugin-owned settings source. LPT-007 tracks catalog coverage.

| Surface | Desktop reference | Storybook review |
| --- | --- | --- |
| Horizontal tabs | The session selector, tab strip, eye, command and plus buttons share a row above or below the panes. | Both positions use the mux window header. The top strip has a 4 px gap to the pane cards. A long tab title fades at the edge and its close control overlays the title. |
| Left and right sidebars | The toggle stays in its top corner when the sidebar closes. In the left sidebar, Activity, Command Palette and New Tab sit together toward the panes. The right sidebar mirrors the order. | Both positions use the Design Core rail. Closing it expands the panes and reserves header space in the upper outside pane. The workspace host owns the surrounding window chrome. |
| Activity | Horizontal tabs open a compact list with status groups, program icons, session names, relative ages and a filter. In sidebar mode, Activity replaces the tab list and the footer stays available. | Both placements use the same activity component. Grouping by status, filtering, offline state and navigation to a pane have review fixtures. |
| Command palette | The search field is 30 px high, with roughly 12 px corners in a 330 px wide palette. Rename Session replaces the results with a labeled input, the existing name as a placeholder, and a short hint. | The palette opens centered in the page, keeps its origin across steps and leaves the terminal visible. Selection and hover colors come from Lapis. Placement actions use the desktop labels. |
| Settings | Rex exposes toolbar, tabs, panes and terminal typography preferences. | The plugin API declares Interface, Typography, Advanced font settings, and Tabs and activity groups. The settings renderer supplies the controls. The Tasks catalog’s settings heading uses DM Sans Variable at 16 px and weight 700. |

## Production wiring

Desktop’s shared-plugin integration and Server register the public Terminal plugin. The standalone Rex entry point uses the same surface and keeps its own plugin ID, commands and persisted settings. Storybook boots those entry points over in-memory host data. The placement selector moves the toolbar around mounted panes.

The palette searches sessions across trusted hosts and tabs in mirrored sessions. Activity reads live program state from mirrored sessions on each host, groups by priority or session, and navigates through the originating host. Window moves between sessions, undo-close, mute, mark-unread and directory navigation require provider operations beyond the published mux contract.

Ghostty Web exposes live family, size, block/bar/underline cursor shape and blink on/off. Fallback fonts use the canvas font stack. Smoothing applies only to terminal surfaces. The renderer measures and draws individual cells. The UI omits native-only line and character spacing, face overrides, cross-cell ligatures, custom blink speed, force-style overrides and cursor shader effects.

Rex Desktop’s Terminal settings showed Block as the selected cursor style, Normal blink speed, a blink interval, Force style, and a shader selector. The plugin’s Cursor group exposes the shapes and blink switch supported by its renderer.

The packed plugin passed 12 Desktop terminal catalog tests on the shared-plugin branch and 16 Server terminal tests across desktop and narrow layouts. The Server tests cover retained sessions, live Ghostty output and ANSI colors in the 200 px bottom dock. Short docks float the plain pane’s close action so the extra title row does not displace terminal output. These checks use the hosts’ fixture transports.
