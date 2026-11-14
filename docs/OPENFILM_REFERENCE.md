# OpenFilm, CapCut and other references

## How the references were studied

- **OpenFilm** (https://github.com/openfilm/openfilm, MIT) is open source, so no reverse engineering was needed. Its published source was read directly on 2026-11-13: the Studio UI components, the timeline sizing constants, the desktop app's agent roster and its ACP integration. Reading source is more accurate than decompiling a build, and it is what the MIT licence allows.
- **CapCut** is closed, proprietary software. LayerStage does **not** decompile, disassemble or extract CapCut's binaries or assets. That would conflict with CapCut's terms of service and would put LayerStage's code at copyright risk. Only what any user sees is used: the general conventions of consumer editors, such as a left tool rail (Media, Text, Shapes and so on), a central preview with transport controls, an inspector, and a bottom timeline with snapping, split and zoom. These are industry-wide conventions shared by CapCut, Premiere, Resolve and OpenFilm.
- **REA** (https://github.com/morluto/rea, MIT) is a legitimate reverse-engineering toolkit. It was not installed for this work: OpenFilm's source is public, and using it on CapCut would have the problem described above.

## What LayerStage takes from OpenFilm (ideas, no code copied)

| OpenFilm idea | LayerStage |
|---|---|
| Media on the left, viewer in the centre, inspector on the right, chat on the far right, timeline at the bottom | Same arrangement, with resizable panes and the layout saved per user |
| Click an element in the picture to select it; handles and a size badge | Canvas hit testing, 8 resize handles, a rotate handle, a size badge, and snapping guides to the stage and other layers |
| Double-click text to type in place | Inline text editor styled with the layer's real font |
| Chat that drives the person's own agent over ACP, through the official Claude and Codex adapters | Same protocol and adapters (Apache-2.0), with the LayerStage MCP server attached ([AGENTS.md](AGENTS.md)) |
| "Worked 3 m 06 s · 11 steps" activity summary | Collapsible steps per turn, with live tool status |
| `@` to point the agent at a file | `@` mentions for layers, compositions and assets |
| Track heights 56 px visual and 44 px audio, plus a toolbar, ruler and markers | Rows of 40 px for every track, audio included (with a waveform drawn inside the clip), a 26 px ruler, and a 38 px toolbar. Audio tracks are grouped under the picture tracks |
| Strict project format with undo from edits | Strict schema and inverse patches |

## What LayerStage takes from CapCut (conventions a user sees)

Taken from screenshots of CapCut's home screen and editor shared by the project owner, and from CapCut's published shortcut list:

| CapCut convention | LayerStage |
|---|---|
| A home screen first, with a large "create" action and a grid of projects showing size and length | Home with **New video** and **New poster** (each with format chips) and project cards showing thumbnail, size, length and when last opened |
| Creating a project goes straight into the editor | Same: one click, no dialog; renamed later |
| Track controls (lock, hide, mute) at the left of each row | Same, with a mute button on audio rows |
| Split, delete-left and delete-right at the playhead | Ctrl+B, Q and W, with the same keys |
| Timeline keys: ←/→ frames, ↑/↓ cut points, Home/End, J/K/L, Ctrl+= / Ctrl+-, Shift+Z, N, A/B tools, V on/off | Same keys (J steps back 1 s; there is no reverse playback yet) |

Only the conventions are used. The layout of each screen, the colours, icons and wording are LayerStage's own.

## What LayerStage deliberately does not copy

- **No OpenFilm name, logo or look-alike branding.** OpenFilm's `TRADEMARK.md` excludes them from the MIT grant. LayerStage has its own graphite and violet palette, its own icon and its own copy. The UI icons are Lucide (ISC).
- **No pixel copy** of OpenFilm's or CapCut's exact colours, icons or wording.
- **No OpenFilm code yet.** If MIT code is reused later (for example its NLE exporters), keep its copyright notice in `THIRD_PARTY_NOTICES.md` and check every transitive dependency. The OpenFilm installer bundles GPL FFmpeg builds, which the MIT licence does not cover.

## Planned

- **film.html import (subset):** clips, timing, text and images become native layers. Code-driven parts stay as opaque, flattened clips with a written loss report.
- **NLE interchange export** (FCPXML, xmeml) after round-trip tests.
