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

## Tab command audit

Checked the running macOS Rex app’s tab context menu, File and Window menus, and the command palette with a `tab` search. The context menu offers named destination sessions. Move Tab Left and Move Tab Right were disabled on the single-tab reference session. No live tabs were moved or closed.

| Desktop commands | Current Rex plugin coverage | Porting work |
| --- | --- | --- |
| New Tab, Rename Tab, Close Tab | New, Rename and Close appear in the inline palette. Close uses the tab confirmation switch. | A tab context menu remains a follow-up. |
| Show Previous Tab, Show Next Tab, Previous Session, Next Session | The palette and registered commands navigate tabs in strip order and Rex sessions in provider order on the current host. | Available. |
| Move Tab Left / Right, Move Tab Backward / Forward, Move Tab to Session…, Move Tab to Previous / Next Session | The desktop context menu and palette cover reordering and transfers. The mux client exposes create, rename and close but has no window move operation. | Add a provider-owned move operation through rex-client, terminal-host and the host adapters. The native CLI supports an index or before/after anchor and a destination session. Preserve pane identity and reconcile both session views before revealing the moved tab. |
| Move Tab to New Window | Desktop opens an application window. | Requires a window destination supplied by the Lapis host and a policy for the web host. |
| Mute Tab, Mark as Unread, Undo Close | The plugin has program status indicators. It has no tab notification mute/read state or close history. | Define how mute/read follows a provider tab and where closed tabs can be recovered with their terminal state. |
| Change Tab Icon Color / Count, Hide Activity in Tabs, Enable Tabs Fill Available Space | Available in declarative settings. The four placement commands are in the palette. | Add the missing palette entries, Switch to Vertical Tabs and Focus Tab Filter. Stop Animating Blocked Tabs needs a motion preference. |
| Go to Directory…, Change Toolbar Behavior, Refresh Sessions, Collapse Other Sessions | The desktop palette also surfaces these commands. | Define provider directory navigation and toolbar behaviors, and wire session refresh and sidebar expansion before exposing actions. |

The desktop Activity icon opens a menu with All Hosts, Online Hosts, individual hosts, Show Idle Processes, Group by Session and Group by Priority. The adjacent search input accepts text independently. The shared plugin labels local and remote entries with their actual host names. The filter menu uses a 270 px minimum width where space permits.

## Workspace tabs

Normal Terminal now retains a session owner and renderer for each inner tab within the originating Lapis view. Its outer title follows the selected terminal number. Rex keeps the selected host, session and window in one leaf. A named multi-window session displays the session and selected window in the outer title. The declarative Interface switch “Open terminal tabs as Lapis tabs” defaults off for each plugin and opts into separate workspace tabs. Existing saved leaves can still be restored individually.

## Terminal text size and closing tabs

The running Rex app reported a 142 × 50 grid with 14 × 28 physical pixels per cell on a 2× display. AppKit measured a 12-point Menlo character at 7.22 logical pixels wide. At 100% browser zoom, the plugin’s 12-point setting requested 16-pixel Menlo and measured 9.63 CSS pixels per character. Both plugin views now pass the logical size directly to Ghostty. At default zoom their canvas measured the same 7.22-pixel Menlo character advance as AppKit. The web renderer rounds up to an 8 × 14 logical-pixel cell, while Rex Desktop uses 7 × 14. Top and bottom tabs use the pane’s inline confirmation treatment. Each plugin exposes separate confirmation switches for tabs and panes.

The final wiring check exercised Activity and palette search against two live normal-terminal tabs in the same leaf. The app-backed standalone Rex story discovers the contributed lapis-rex skill and installs its SKILL.md through the Lapis skill-management API. Desktop main still uses its built-in normal Terminal. The packed plugin was also exercised on Desktop’s separate shared-plugin integration branch.
