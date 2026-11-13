# How LayerStage uses OpenFilm as a reference

OpenFilm (https://github.com/openfilm/openfilm) is a local-first, MIT-licensed video editor where AI agents write films as HTML pages. The research audit (`research/nebula/OPENFILM_TECHNICAL_AUDIT.md`) covers it in depth. This page records what LayerStage takes from it and what it deliberately does not.

## Ideas adopted (interaction and architecture, no code copied)

| OpenFilm idea | LayerStage today |
|---|---|
| Standard editor layout: media and layers on the left, viewer in the centre, inspector on the right, timeline at the bottom | Same arrangement (compositions and layers left, stage centre, inspector right, timeline bottom) |
| Click an element in the picture to select it, then edit it in the inspector | Canvas hit testing selects the topmost layer; locked layers are clicked through |
| The agent and the person edit the same project files on disk | One project folder, edited through the same atomic patch engine by the editor and the MCP server; agent edits appear live in the open editor |
| A strict project format where unknown or misspelled attributes are errors | Strict schema: unknown keys fail validation |
| Undo computed from edits, not from file snapshots | Every edit returns an inverse patch, and undo applies it |
| Versions and agent turns are visible | Every edit is a numbered revision. A version history panel is planned |
| Exports with a quality check | Export reports, a missing-media failure and a text-overflow warning |

## Planned

- **film.html import (subset).** Import the declarative part of OpenFilm projects (clips, timing, text and images) as native layers. Keep anything driven by code as an opaque, flattened clip with a written loss report. Never run imported code without the sandbox described in `specs/SECURITY.md`.
- **Export to NLE interchange formats** that OpenFilm also writes (FCPXML, xmeml) after round-trip tests.

## What is deliberately not done

- **No OpenFilm name, logo or look-alike branding.** OpenFilm's `TRADEMARK.md` excludes its name and logo from the MIT grant. LayerStage has its own palette (graphite and violet), icon and copy.
- **No pixel copy of the OpenFilm UI.** Common editor conventions are fine; reproducing its exact colours, icons and wording is not.
- **No OpenFilm code yet.** If MIT-licensed OpenFilm code is reused later (for example parts of its timeline or NLE exporters), keep its copyright notice in `THIRD_PARTY_NOTICES.md` and check every transitive dependency's licence. The OpenFilm installer bundles GPL FFmpeg builds, which the MIT licence does not cover.
