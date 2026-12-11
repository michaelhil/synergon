---
title: Tool reference
tldr: Every command of the project (build, check, render, serve, rig, dist, wiki, deploy; the deploy tests; the setup script; the independent model reader) with its options, outputs and typical run time, plus the asset renderer's options, the build folders and where every output goes.
status: living
updated: 2026-12-11
tags: [reference, tools, commands, viewer, agents]
---

# Tool reference

## TL;DR

- `bun install` once; then `bun run build` (0.2 s), `bun run check` (4.2 s, 20 checks), `bun run render --set sheet` (1.4 s plus 0.4 s browser start). Typical times are medians from the project's timeline, one Apple M2, 2026-11-23.
- Renders come from the [asset renderer](../50-implementation/asset-renderer.md) in a headless Chromium; anything with photo pixels is written under `private/`, never `work/` or `wiki/`.
- The asset renderer takes its options as **URL parameters** (`view`, `only`, `hide`, `fit`, `pose`, `mode`, `cam`, …) or by `window.viewer.apply({...})` with the same keys.
- Parallel agents set `SYNERGON_BUILD_DIR` (own build and render folders) and `SYNERGON_AGENT` (their name in the timeline). `SYNERGON_VIEWER_DIR` points the tools at a copy of the viewer.
- `bun run deploy` checks, builds, packages and publishes, and switches back if the live pages fail; see [deployment](../50-implementation/deployment.md).
- `bun run rig <command> '<json>' --scene <link>` sends one command to a scene, locally or on the public site: [remote commands](remote-commands.md).

Every tool appends one line per run to the timeline file (`work/timeline.jsonl`, not committed):
`{"ts", "agent", "event", "seconds", "note"}`. The "Typical time" column below is the median and range
of those lines up to 20:53 UTC on 2026-11-23 (613 lines) (one machine, one run of the project; treat as
indications). What the checks verify is on the [checks](../40-method/checks.md) page; how the tools
fit together is in [the pipeline](../40-method/pipeline.md).

## Before the first command

| Need | Detail |
|---|---|
| Bun | the only runtime for TypeScript (version 1.4.0 on the build machine); `bun install` is the only install step and installs exact versions (`bunfig.toml`: `exact = true`) |
| Chromium | for every command that renders or tests the page. Found in the Playwright browser cache (`~/Library/Caches/ms-playwright/chromium_headless_shell-*` or `chromium-*`); no Playwright package is installed. Override with `SYNERGON_CHROME=<path to a Chromium binary>` |
| Python 3 | standard library only, for the independent model reader |
| Photos and cameras | under `private/` (not committed). Without them `render --set matched` renders nothing and says so; everything else works |

## Commands

| Command | What it does | Options | Inputs → outputs | Typical time |
|---|---|---|---|---|
| `bun run build` | parameters + spec + component code → model file and description file | `--only <group>[,<group>]` builds only those groups' meshes (the frame tree stays complete); `--build <name>`; `--asset <id>` (default `rig-b`); `--out <dir>`; `--quiet`; `--no-timeline` | `assets/rig-b/params/*.toml`, `spec/rig.toml`, `src/*.ts` → `assets/rig-b/build/rig-b.glb` and `rig-b.manifest.json` | full 0.19 s (0.12–0.32 and one of 0.79; 42 runs); `--only` 0.12 s (0.09–0.38, 62 runs); a failing build stops in 0.03–0.21 s naming the component and the reason |
| `bun run check` | full build, then every check; exit code 1 if one fails | `--fast` skips the checks that need the browser and `dist/`; `--build <name>`; `--asset <id>`; `--no-wait` (end with code 75 instead of waiting for another check on this Mac) | build → `dist/`, printed `ok` / `warn` / `FAIL` lines and a receipt in `work/check-receipts/` ([the gate](../40-method/checks.md#the-gate-around-the-checks-2026-12-02)) | 2026-12-02: about 9 min; `--fast` about 3.5 min (2026-11-23: 4.2 s and 2.1 s) |
| `bun run render` | drives the asset renderer headless and writes images | `--set <set>[,<set>]` (below; default `sheet`); `--only <group or id>[,…]`; `--fit <group or id>[,…]`; `--cam <photo>[,…]`; `--pose J_x:val,…`; `--mode ids\|class`; `--out <dir>`; `--build <name>`; `--viewer <dir>`; `--photos <dir>` (use masked photos) | current build → PNG or JPEG files (see "Where outputs go") | per set, below; browser start 0.38 s (0.26–2.47, 144 runs) |
| `bun run serve` | the local installation: homepage, scene editor, project pages and the scene API over one folder of projects | `--port <n>` (default 4173); `--data <dir>` (default `work/synergon-data`; the store is its `scene-1`); `--empty-library` | — | starts in about 3 s |
| `bun tools/serve.ts` | the asset renderer's server, by hand: one built asset on a plain stage to turn round; also `/private/` and `/work/` for local work, to this machine's own host names only | `--port <n>` (default 4173); `--build <name>`; `--asset <id>`; `--viewer <dir>` | — | starts in 0.2 s |
| `bun run rig` | runs one command on a scene and prints the JSON reply | `<command> '<json>'`; `--scene <link or id>`; `--server <url>`; `script <file.toml> [--project <id> \| --workspace <id>]` runs a scene script into a new scene | — | under a second |
| `bun run dist` | assembles the self-contained deployable folder and verifies it | `--out <dir>` (default `dist`); `--no-verify` | → `dist/index.html`, the page's scripts and styles, `server/`, `asset/rig-b.glb`, `asset/rig-b.manifest.json`, `wiki/`, `version.json`; then served from the site root and loaded in headless Chromium: every request must succeed, no console error | 0.5 s (0.03–0.80, 6 runs, before the wiki was included); 1.3 s with the wiki (1 successful run: 124 files, 17.0 MB) |
| `bun run wiki index` | regenerates `wiki/index.md` from the pages' front matter | — | `wiki/**/*.md` → `wiki/index.md` | 0.004–0.013 s |
| `bun run wiki lint` | front matter, links, anchors, images and captions, stable IDs, page length, index freshness | — | `wiki/` → findings; exit code 1 on errors | 0.01–0.02 s |
| `bun run wiki library` | builds every edition of the room library into a temporary folder and writes its page in the component library (`generator/lift.ts`) to `wiki/80-reference/library/<asset>-edition-<version>.md`, only where it changed, and removes the pages of editions that are gone; a stale page fails the check (C-122 for the edition built from the asset's own files, the kit test for every edition) | — | `assets/*` → `wiki/80-reference/library/*.md` | about 4 s |
| `bun run wiki build` | renders the wiki as a static site (relative links, search, generated index) | `--out <dir>` (default `dist/wiki`) | `wiki/` → HTML site | 0.12–0.15 s (3 successful runs; 0.07–0.25 s including runs that stopped on broken links) |
| `bun run deploy` | refuses unless the check and the wiki lint pass and the working tree is committed; then build, documentation images, wiki index and site, dist; copies the folder to the production server as a new release, switches the live link in one step, checks the live pages over HTTPS and switches back if they fail. A release with a server is first checked against the live route (`api/health` must not answer 404) and, after the switch, must report its own revision on `api/health` within 20 s; `server/server.js` must never answer 200 | `--dry-run` (every local step; prints the server commands without running them); `--force-check "<failed checks>"` (release although exactly these checks failed; recorded); `--prepared` (upload, switch and check a `dist/` that a dry run of the same clean commit has just built; the GitHub workflow runs the two as separate steps so the deploy key is on disk only for the network part); `--allow-lint`, `--allow-dirty`, `--no-images`, `--config <file>` | settings in `deploy.config.json` → the production server; `dist/deploy-receipt.json` | one dry run 16.6 s before step 1 (check 4.6, documentation images 10.1, dist 1.3); the full check now takes about 105 s of it; see [deployment](../50-implementation/deployment.md) |
| `bun run test` | `bun test generator`: known-answer tests of the geometry kit (5 tests); also part of `check` | — | — | part of the check time |
| `bun run typecheck` | `tsc --noEmit` over generator, shared code, viewer, tools and asset sources; also part of `check` | — | — | part of the check time |
| `bun tools/room-control-room-check.ts` | the [control-room demo](../50-implementation/control-room-demo.md) in a headless browser, on a temporary local server started with `serveRoom` (`tools/room-serve.ts`): six people drawn, the standing ones with their soles on the floor and no skin inside an asset's part, eight walls in 3D with those toward the camera cut away, 2 of 4 lamps with a shadow of their own, the plan's wall parts, double door and no window, the room panel, a wider room scaling the outline, no error or warning on the page; also part of the full `check` as "control-room demo" (since 2026-12-01) | — (`SYNERGON_DEMO_CONTENT`, default `off` here) | → one summary line; exit code 1 at the first failed assertion | not recorded |
| `serveRoom({port, dataDir, example?})` in `tools/room-serve.ts` | not a command: the local server every room browser check starts. `example: "small"` makes that server's furnished example and its `demo.open` the small room (the demo until 2026-12-01) instead of the control room; the five older room browser checks (`room-component-controls-check.ts`, `room-workspace-tools-check.ts`, `room-live-content-check.ts`, `room-people-check.ts`, `room-browsers-check.ts`) pass it, because they were written for the small room's layout | `example`: `"demo"` (default) or `"small"`; `emptyLibrary`; `apps` | — | — |
| `bash deploy/setup-server.sh` | one-time setup of the Synergon server on the production host, as root and only with the owner's yes: system user and data folder, Bun 1.4.0 from the official zip checked against a pinned SHA-256, the Caddy site file (validated, backed up, reloaded, every other site checked before and after, the backup put back on any failure), the service unit | `--check` (changes nothing; prints the state and the host checks of `deploy/HOST-CHECKS.md`); `--apply` (idempotent); `--probe` (after `--apply`: runs Bun once under the unit's hardening, host check H7); `--undo [--purge-data]` | the three files `deploy/setup-server.sh`, `deploy/mightwork-apex.caddy`, `deploy/synergon-server.service`, copied to the host → the host's configuration; log in `/var/log/Synergon-setup.log` and `journalctl -t Synergon-setup` | see [the server and its host setup](../50-implementation/server-and-host-setup.md) |
| `bash tools/deploy-tests/setup-server.test.sh` | the setup script against a stand-in host folder (74 cases); part of `check` | `[path/to/setup-server.sh]` (test another copy) | → `setup-server.sh test: N passed, M failed` | about 9 s |
| `bun tools/deploy-tests/deploy-checks.ts` | the deploy's live-site checks against local stand-ins of the site (16 cases); needs `dist/`; part of the full `check` | — | → `deploy checks test: …` | part of about 90 s for both deploy tests |
| `bash tools/deploy-tests/switch-back.test.sh` | whole publishes with a stand-in `ssh` on a local folder: good, failing and switched back, failing and not switched back, and that only the live release stays (12 cases); needs `dist/`; part of the full `check` | — | → `switch back test: …` | as above |
| `bun tools/deploy-tests/stream-load.ts` | the host's load test (host check H14): 300 attempts at a live stream that never reads and 50 full-pose edits a second against a throwaway server in deployed mode; pass criteria on the [checks](../40-method/checks.md#the-hosts-load-test-host-check-h14) page; not part of `check` | `--seconds <n>` (60); `--streams <n>` (300); `--edits <n>` (50 a second); `--limit-mb <n>` (150); `--budget-kb <n>` (512); `--bundle <server.js> --asset <dir>` (a release's bundle, as on the host) | → memory, CPU, health time and (Linux) TCP memory every 5 s; `stream load: passed` or `FAILED` | the seconds given plus the read-out |
| `python3 -I tools/glb_inspect.py <file.glb>` | independent reader of the model file (standard library only; shares no code with the generator) | `--poses <poses.json>` adds posed matrices; `--tree` | GLB → one JSON document: nodes, meshes, statistics, joint motion sets | used inside `check` |
| `bash .claude/skills/modeling-3d-assets-from-references/scripts/check-vocabulary.sh` | keeps the Skill free of asset-type words and banned names | `--banned-b64 <base64>[,…]` | Skill files and agent definitions → hits by position; exit 0 clean, 1 hits, 2 no banned list | under a second |

A failed `build` exits with the component id and the reason (for example "8 triangle(s) wound against
their normals" or "unknown parameter 'pods.tray_rimm' … Closest: …"). Of 21 failed builds in the
timeline, two were deliberate tests of the checks ([P-21](../60-lessons/patterns.md#p-21)).

### Render sets

| Set | Produces | Images | Typical time |
|---|---|---|---|
| `sheet` | contact sheet: five orthographic views and one perspective view, footer with counts, omitted and missing parts, partial-build warning | 1 | 1.39 s (1.18–1.54, 18 runs) |
| `ortho` | front, rear, left, right, top, orthographic, with axis gizmo and 0.5 m scale bar | 5 | 1.10 s (0.93–1.18, 8) |
| `ids` | each component in its own flat colour, with legend | 3 | 0.70 s (0.61–0.75, 7) |
| `groups` | one sheet per group shown on its own, three views | 5 (or one per `--only` group) | 0.81 s (0.62–3.70, 26) |
| `matched` | per solved photo camera: render, ID colours, outlines on the photo, 50 % blend, side-by-side. Images with photo pixels go to `private/renders/matched/` | 20 for 5 cameras | 8.0 s (7.3–9.1, 7 runs with all 5 cameras); 3.3 s (1.5–6.4, 35 runs) for fewer cameras or one group |
| `matched --photos wiki/img/photos` | the same through the **masked** photos: `rig-<rig>-photo-<n>-side-by-side.jpg`, `-outline.jpg`, `-strip.jpg`, each under 400 kB, into `wiki/img/matched/` | 15 | not timed separately |
| `focus` | six views framed on `--fit` parts; add `--only` to isolate them | 1 sheet | 1.41 s (1.17–1.78, 43) |
| `selftest` | projection self-test: marker spheres through synthetic and solved cameras; fails above 1 px | 0 (a JSON file) | 0.04 s (5) |
| `wiki` | every model image the wiki uses, under stable names, into `wiki/img/model/` (contact sheet, colour-coded parts, one sheet per group, four 1600 px views, joint limits) and the masked comparisons into `wiki/img/matched/`; refuses a partial build | 27 | 9.6 s (9.4–10.4, 20 runs) |
| `all` | `ortho`, `sheet`, `ids`, `groups`, `matched` | 34 | 16.3 s (1 run) |

## The asset renderer's options

Every parameter is optional; lists are comma-separated. Wherever a part is named, it may be a component id (`C_stand_monitor`), a group name
(`seat`, `pods`, `stand`, `pedals`, `platform`) or one of the units `joystick_L`, `joystick_R`,
`touchscreen`. Source: the header of `viewer/src/app.ts` and `viewer/src/engine.ts`.

| Parameter | Values | Effect |
|---|---|---|
| `view` | `three_quarter` (default), `front`, `rear`, `left`, `right`, `top`, `front_quarter`, `operator` | standard camera; `operator` sits on the median eye point |
| `proj` | `persp` (default), `ortho` | projection |
| `camera` | `px,py,pz,tx,ty,tz[,fovDeg]` | explicit camera position and target in the model frame (metres) |
| `cam` | a photo name, for example `IMG_2530` | camera of a solved photo; only on the local server, which reads the private camera file |
| `overlay` | `none`, `photo`, `blend`, `outline` | how the photo is shown with `cam` |
| `only` | parts | show only these |
| `hide` | parts | hide these |
| `fit` | parts | frame the view on these instead of the whole rig |
| `pose` | `J_x:value,…` | joint values: degrees for revolute joints, metres for prismatic ones, `roll/pitch/yaw` in degrees for ball joints (`J_ts_arm:0/25/0`). Includes estimated ranges. |
| `mode` | `normal` (default), `ids`, `class` | materials; one colour per component; colour by size class |
| `wire` | `1` | wireframe |
| `frames` | `1` | show joint and reference frames |
| `legend` | `1` | legend for `ids` or `class` |
| `hud` | `1` | axis gizmo, and a 0.5 m scale bar in orthographic views |
| `caption` | text | a caption on the image |
| `person` | `1`, or the address of a person's manifest | loads the person into the station; `ui=0` keeps it still |
| `asset`, `name` | folder, asset name | where the model is (default folder `asset`; without a name the page is sent on with the asset `tools/serve.ts` serves, Rig B unless `--asset` says otherwise) |
| `look` | `now` (default), `previous`, or `exposure:0.9,env:0.5,key:2,fill:0.3` (also `tone`, `kx`, `ky`, `kz`) | lighting; `previous` restores the lighting before the exposure correction, for comparing old renders |

Examples: `/?view=front&proj=ortho&hud=1`, `/?only=seat&fit=seat&mode=class&legend=1`,
`/?pose=J_mon_height:-0.05,J_mon_tilt:-9,J_seat_recline:20`, `/?cam=IMG_2530&overlay=outline`, `/?name=task-chair` (with
`bun tools/serve.ts --asset task-chair`).

**Script interface** (`window.viewer`, available when `window.viewerReady` is true; `window.viewerError` holds a load error):
`apply(options)` (reset, then apply the same keys as the URL; resolves when drawn), `state()` (view, photo, hidden parts, joint
values, camera, triangles and draw calls, frame rate, assumed joints in use), `selfTest()`, `pickAt(x, y)`, `project(point)`,
`worldPosition(id)`, `cameras()`, `cameraInfo(name)`, `manifest()`, `benchmark(n)`, `frame()`, and `person` when one is loaded.

## Build folders and environment variables

| Variable | Same as | Effect |
|---|---|---|
| `SYNERGON_BUILD_DIR=<name>` | `--build <name>` on `build`, `check`, `render`, `tools/serve.ts` | build output goes to `work/<name>/build/`, renders to `work/<name>/renders/<set>/`, so agents building at the same time do not overwrite each other's model |
| `SYNERGON_AGENT=<role>` | — | the `agent` field of the tool's timeline lines; unset gives `unnamed` (3 such lines in this run) |
| `SYNERGON_VIEWER_DIR=<dir>` | `--viewer <dir>` on `tools/serve.ts`, `render` | the asset renderer's source folder (default `viewer`), to compare a changed copy |
| `SYNERGON_CHROME=<path>` | — | Chromium binary, when the Playwright cache has none |

Build folders isolate outputs, not inputs: parameter files and the spec are shared, so a syntax error in
one agent's file can still stop another agent's build (it happened; see
[agent process](../40-method/agent-process.md#how-collisions-were-avoided)).

## Where outputs go

| Output | Default place | Committed? |
|---|---|---|
| Model file and description file | `assets/rig-b/build/` (with a build folder: `work/<name>/build/`) | no; rebuilt from source by `build` and `dist` |
| Renders | `work/renders/<set>/` (with a build folder: `work/<name>/renders/<set>/`) | no |
| Anything containing photo pixels (matched outlines, blends, side-by-sides from the originals) | `private/renders/matched/` | never |
| Masked photo comparisons and model images for the wiki | `wiki/img/matched/`, `wiki/img/model/` | yes |
| Deployable folder (with `server/server.js`, the server bundled into one file, never served) | `dist/` | no |
| The projects of `bun run serve` | `work/synergon-data/scene-1/` (`--data <dir>` elsewhere; `work/room-layout/`, the store before rooms were made of parts, is never opened) | no |
| Timeline of tool runs | `work/timeline.jsonl` | no |
| Wiki site | `dist/wiki/` | no |

`private/` and `work/` are excluded from version control (`.gitignore`), as are `dist/`,
`node_modules/` and `assets/*/build/`. The repository layout folder by folder is on the
[tech stack](../50-implementation/tech-stack.md#repository-layout) page.
