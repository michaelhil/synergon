---
title: Decision log
tldr: 80 decisions, D-01 to D-80, each with context, alternatives, reason, who decided, status and consequences, from the approved plan (D-01 to D-20) to the component library shared with Leitbild (D-79 and D-80, 2026-12-09).
status: living
updated: 2026-12-09
tags: [decisions, log, platform]
---

# Decision log

## TL;DR

- The plan's core decisions (D-01 to D-20) held through the build: parametric code as the route, text parameters as the source, TypeScript with three.js, a GLB plus a description file, no Blender, no live monitoring agent.
- The owner took eight decisions after approval (the eighth, automatic deployment, is D-37): internal test and no confidentiality concern (D-21), a full autonomous run (D-22), the name (D-23), usable assumed adjustments (D-31), the public addresses (D-32), a private repository (D-33) and the ban on the rig maker's name (D-35).
- The most consequential later ruling is D-24: where the photographs disagree with the owner's three scale figures, the photo value is modelled and the owner's figure is recorded as conflicting evidence. A tape measure must settle it.
- Four plan decisions were changed in execution: human gates (D-14 → D-22), masking (D-18 → D-21), serial modelling (→ D-26) and locked assumed motions in the viewer (D-10 → D-31).
- Platform step 1 (2026-11-24) added D-38 to D-46: the platform plan approved ([D-38](#d-38)); server-sent events plus POST commands ([D-39](#d-39)); undo by entry or request ([D-40](#d-40)); server-made author ids ([D-41](#d-41)); no release split ([D-42](#d-42)); the 800 kB budget for every script ([D-43](#d-43)); no manikin on the public site until approved ([D-44](#d-44)); port 4190 ([D-45](#d-45)); the stream byte budget ([D-46](#d-46)).
- Agent interface v2 (2026-11-24, "step 1.5") added D-47 to D-52: built here and deployed on the owner's word ([D-47](#d-47)); intent commands in plain words ([D-48](#d-48)); assumed adjustments moved and marked ([D-49](#d-49)); MCP served by the server itself ([D-50](#d-50)); pictures from the browser and views to every local page ([D-51](#d-51)); the meaning of each adjustment next to the page's words ([D-52](#d-52)); a trace of every request in the browser ([D-53](#d-53)); the camera anywhere, a person's eye by stature, and Follow ([D-54](#d-54)); a consent question in the browser ([D-55](#d-55)).
- The name Synergon, its own subdomain and the wiki at `/wiki` are D-56; public workspaces modelled on Leitbild's are D-57 (both 2026-11-25).
- [D-79](#d-79) replaces D-20: Synergon and Leitbild share one component library, code and all; [D-80](#d-80) cleans house in one programme and freezes the old forms (both 2026-12-09, [the programme](../30-plan/component-library-plan.md)).
- [D-59](#d-59) makes the HTTP command registry canonical and adds scoped discovery shared with MCP; [D-60](#d-60) is Workspace → Project → Scene; [D-61](#d-61) puts live web pages on the scene's flat screens, configurable by people and agents.
- The control-room demo (live since 2026-12-01) added D-65 to D-68: rooms get an optional outline instead of a new format ([D-65](#d-65)); the demo becomes the control room and the former demo stays as the template `small` ([D-66](#d-66)); the task chair is furniture and nobody is seated at a desk in this step ([D-67](#d-67)); a spec's own material may name a built-in screen picture ([D-68](#d-68)).
- Seating a person in the task chair (released 2026-12-01, the second release of that day) added [D-69](#d-69), which replaces D-67: a second binding for a plain chair, the person packages taken from a station's release, aims at other assets resolved by the callers, the desk a chair stands at worked out from where it stands, and an occupied chair as a seat of the viewing check.
- [D-70](#d-70) (2026-12-01) lets the operator desk reach a standing height: the whole upper console rises with the top, an assumed mechanism the owner chose.
- [D-71](#d-71) (2026-12-02) lightens the chairs', desks' and rig's dark colours and the lighting view, for demos, over the photos' colours.
- The campaign of December 2026 added [D-72](#d-72) (what it changes first, and which ideas were dropped after an adversarial review) and [D-73](#d-73) (no old releases and no backward compatibility from its release B on).
- [D-74](#d-74) (2026-12-03) deletes the single-station product; its ergonomic report is now `person.report` for scenes.
- [D-75](#d-75) (2026-12-03) puts the room's lights in one fixed table and shows the room in a first look until its programs are built.
- [D-76](#d-76) (2026-12-03) lets fingers give way to a grip only while a hand moves onto or off it.
- [D-77](#d-77) (2026-12-03) lets nothing keep a resting hand away from its place in a seat without joysticks.
- [D-78](#d-78) (2026-12-03) puts the joystick handle's cross-section into the rig's description file and lays the operator's fingers on it.
- New decisions get the next free number. To retire one, mark it "superseded by D-xx"; never delete or renumber.

## How to read an entry

- **Decided by** is one of: *owner*; *coordinator* (the AI agent that ran the project and wrote the plan); *plan* (coordinator's decision inside the plan, approved by the owner with the words "Plan approved"); *review finding* (forced by one of the reviews summarised in [../80-reference/sources.md](../80-reference/sources.md)).
- The plan itself lists seven decisions as D1 to D7. They map to this log as: D1 → D-01, D2 → D-03, D3 → D-04, D4 → D-14, D5 → D-15, D6 → D-10, D7 → D-16.
- D-01 to D-37 are dated 2026-11-23 ("before approval" and "after approval" give the order); D-38 to D-46 are dated 2026-11-24.
- Breadth behind each decision: [options-considered.md](options-considered.md). Changes from the plan: [../30-plan/deviations.md](../30-plan/deviations.md).

## Decisions from the approved plan

### D-01 — No automatic 3D reconstruction; an agent writes parametric generator code

- **Decided by / status:** plan; in force.
- **Context:** the owner asked how to get from photographs to a 3D model.
- **Alternatives:** photogrammetry, learned multi-view geometry, single-image depth, generative image-to-3D, splatting, a human artist.
- **Reason:** *tested*: photogrammetry found 35 points for Rig B, almost none on the rig. The other automatic routes give one fused, unscaled mesh and mostly fail the open-source or hardware constraint.
- **Consequences:** the model reproduces what the modeller understood from the photos; anything misread is built confidently and wrongly, so checks and review carry correctness.

### D-02 — The only editable source is text: parameter files plus generator code

- **Decided by / status:** plan; in force.
- **Context:** the asset must be re-adjustable when measurements arrive.
- **Alternatives:** a Blender file; a CAD document.
- **Reason:** text can be compared between versions and read by an agent; each value can carry unit, source and range.
- **Consequences:** the model file and the description file are build products and are never edited by hand.

### D-03 — Generator and viewer in TypeScript with three.js, run by Bun; measurement in Python

- **Decided by / status:** plan; in force.
- **Context:** two trial routes both built a working blockout.
- **Alternatives:** Blender as a library; a native Python mesh stack; code CAD on OpenCascade; OpenSCAD.
- **Reason:** *tested*: rebuild 0.07 s against 1.1 s; 50 MB against 781 MB; MIT licence.
- **Consequences:** no solid-modelling kernel, so shaped parts are hand-built from a small kit; three.js writes invalid geometry without an error, so a format validator and geometry checks run on every build.

### D-04 — Blender is not installed

- **Decided by / status:** plan; in force.
- **Context:** the owner asked whether Blender is worth using.
- **Alternatives:** Blender as the foundation; Blender as an optional finishing stage.
- **Reason:** in the trial it was not what made the asset parametric or articulated. For the seat the missing ingredient is evidence (about forty corner points in 3D from oblique views), which no tool supplies.
- **Consequences:** no photoreal renders. If presentation quality is wanted later, an artist-made shell can sit under the same node, and would then no longer follow the parameters.

### D-05 — The asset is one GLB model file plus one JSON description file

- **Decided by / status:** plan; in force.
- **Context:** the owner asked what format keeps modularity and parameters.
- **Alternatives:** metadata only inside the GLB; OpenUSD; URDF or MJCF; STEP.
- **Reason:** every candidate consumer reads GLB; no ratified glTF extension carries joint limits, so a custom description is needed anyway, and a separate JSON file can be compared between versions.
- **Consequences:** every consumer other than the project's own viewer needs a small piece of code to apply joints from the description file. Robotics and CAD formats are derived on request.

### D-06 — The rig is not isolated from the background

- **Decided by / status:** plan; in force.
- **Context:** the owner asked whether the rig must be extracted from the pictures.
- **Alternatives:** segmentation masks; silhouette comparison.
- **Reason:** nothing is extracted from pixels; the background is what fixed the camera positions (*tested*).
- **Consequences:** agents work on gridded crops per component. Masks are used for privacy only.

### D-07 — Sizes carry a class and a range; the scale must close before modelling

- **Decided by / status:** plan, after review findings; in force.
- **Context:** the first size estimates disagreed (two scale references by about 7 %; one height derived as 660 to 800 mm).
- **Alternatives:** publish one value with the method's own error bar.
- **Reason:** *tested*: a method's own error bar (±45 mm) understated the real error (about 115 mm).
- **Consequences:** every dimension is two-view, single-view or by-eye. "±x" means the true value is expected inside about nine times in ten. The named gauge features that tie cameras to the model are never counted as verification.

### D-08 — Gaps are filled from a ranked list of sources, and the class travels with the value

- **Decided by / status:** plan; in force.
- **Context:** the owner asked how missing data is filled reliably.
- **Alternatives:** fill by judgment without labels.
- **Reason:** invented values must not look measured.
- **Consequences:** five classes (measured, vendor, photo, assumed, invented). A value filled from an ergonomic standard cannot later be assessed against that standard.

### D-09 — One tree; decomposition first, as a hypothesis the blockout tests

- **Decided by / status:** plan; in force.
- **Context:** the owner asked whether to decompose first or model first, and wanted a functional and a structural decomposition.
- **Alternatives:** two separate hierarchies; model first and cut it up afterwards.
- **Reason:** a part's parent is whatever carries it; the human-factors view is a set of tags and reference frames on the same nodes, so the two cannot drift apart.
- **Consequences:** names are stable identifiers; values never freeze.

### D-10 — Motions that are only assumed are in the model, locked

- **Decided by / status:** plan; in force for the asset; **changed for the viewer by D-31**.
- **Context:** no photo shows the seat sliding, swivelling, changing height, tilting or reclining, or the pedal tray moving.
- **Alternatives:** leave them out; include them unlocked.
- **Reason:** keeps the tree stable and keeps guessed motion out of every result.
- **Consequences:** the owner's own example (reach against seat position) cannot be answered until the client confirms the motions. On this rig the joysticks ride with the seat, so hand reach would not change anyway.

### D-11 — Seat references are labelled "estimated", not as a standardised seat index point

- **Decided by / status:** plan, after a review finding; in force.
- **Context:** the first draft called the seat reference an ISO 5353 seat index point with a range of ±25 mm.
- **Alternatives:** keep the standard's name.
- **Reason:** the standard's conditions (adjustments at centre, a loaded measuring device, or the seat maker's statement) are not met.
- **Consequences:** two frames, a fixed and a live seat reference, with ranges of about ±70 mm vertically and ±60 mm or more front to back. See [../80-reference/standards.md](../80-reference/standards.md).

### D-12 — Conventions: metres and radians; Z up, X forward, Y to the operator's left

- **Decided by / status:** plan; origin fixed by the coordinator in the build contract; in force.
- **Context:** the trials used three different conventions.
- **Alternatives:** the file format's own Y-up axes throughout; an origin on the floor under the seat pedestal (proposed by the toolchain research).
- **Reason:** matches robotics tools and the fore-aft, vertical habit of the seat-based standards. The origin is the centre of the platform deck's top surface, which the deck outline defines in the photos.
- **Consequences:** one conversion to the file format's axes, at the root node on export. Node names follow one pattern with prefixes `C_`, `J_`, `D_`, `S_`.

### D-13 — The viewer is a three.js page, and the same page is the agents' renderer

- **Decided by / status:** plan; in force.
- **Context:** the owner asked for a good browser environment.
- **Alternatives:** Babylon.js; the `model-viewer` component; renders from the authoring tool.
- **Reason:** least material; the person sees what the agent checked; export errors cannot hide.
- **Consequences:** a screenshot is not a measurement; sizes are computed from the files, not read off images.

### D-14 — No agent watches the builder's reasoning live

- **Decided by / status:** plan; in force. The human gates it relied on were **replaced by D-22**.
- **Context:** the owner asked who monitors the modelling agent's thought process.
- **Alternatives:** a live monitoring agent; no review at all.
- **Reason:** *judgment*, supported by published evidence: a watcher would read the builder's own justifications. Instead: scripts on every build, an independent reviewer, and the owner at gates.
- **Consequences:** the reviewer sees photos and renders, not the builder's notes.

### D-15 — The rig is built first; the toolkit and the Skill are extracted afterwards

- **Decided by / status:** plan, after the simplicity critique; in force.
- **Context:** the first draft built a general toolkit and an eleven-file Skill before any asset existed.
- **Alternatives:** toolkit first.
- **Reason:** writing them before one asset exists would be guessing.
- **Consequences:** the Skill after one asset is version 0.x; see D-28.

### D-16 — No logos on the model

- **Decided by / status:** plan; in force (the build contract adds: no decals or text either).
- **Reason:** protects the owner with the client.

### D-17 — Rig B is the reference rig

- **Decided by / status:** plan (question Q3, recommendation "yes"); in force.
- **Context:** four physical rigs appear in the photos; none is covered all round.
- **Alternatives:** Rig C1 (best whole-platform view); a composite with no reference.
- **Reason:** Rig B has the only operator's-eye view and the only usable two-view pair, and stands alone in its room.
- **Consequences:** what Rig B does not show is borrowed from Rigs C1 and C2 and tagged as borrowed. The model is "composite, configuration B" and matches no single real station exactly.

### D-18 — A private repository; photographs never committed; neutral rig names

- **Decided by / status:** plan, after review findings; in force. The masking part was **changed by D-21**.
- **Context:** the photos show people, third parties' names and location data; the first draft wrongly said they stay "on this machine only".
- **Reason:** a photo an agent looks at is transmitted to the AI provider; a public history cannot be cleanly withdrawn.
- **Consequences:** rigs are Rig A, B, C1, C2 everywhere.

### D-19 — "Just the pictures" includes public vendor datasheets

- **Decided by / status:** plan, stated as a reading for the owner to contest; no objection recorded.
- **Reason:** purchased parts are better modelled from published dimensions than from photos, and they double as scale references.

### D-20 — No code is reused from the Leitbild project; its practices are

- **Decided by / status:** plan; replaced on 2026-12-09 by [D-79](#d-79), which shares one component library package with Leitbild.
- **Reason:** its 3D model has no joints, hierarchy, materials or glTF output. Reused practices: one editable authority, an independent reader of exported geometry, negative controls, a "not qualified for" list.

## Decisions after approval

### D-21 — Internal test; confidentiality is no concern

- **Decided by / status:** owner (answers to the plan's questions Q1 and Q2); in force.
- **Context:** the plan had made masked working copies a precondition for further work.
- **Consequences:** masking for agent viewing was dropped. Masking was kept for every image published in the wiki, because the production site is public (coordinator).

### D-22 — A full autonomous test implementation; reviewer rounds in place of human gates

- **Decided by / status:** owner (direction), coordinator (how); in force for this run only.
- **Context:** the plan had four owner sessions, about forty owner clicks, an acceptance specification by a separate agent and a look sample judged by the owner.
- **Alternatives:** follow the staged plan.
- **Reason:** the owner asked for a complete result in one go, checked by "a separate ruthless agent".
- **Consequences:** acceptance rests on a ruthless reviewer agent plus the coordinator's verification in the browser. No acceptance-author agent was used. No hold-out points clicked by a person exist.

### D-23 — The project's first name

- **Decided by / status:** owner; replaced by [D-56](#d-56) on 2026-11-25.
- **Context:** the owner rejected the plan's shortlist ("all bad. keep it simpler. no german or norwegian") and chose a first name from a later list of plain English names. The owner retired it on 2026-11-25 and renamed the project Synergon: [D-56](#d-56).
- **Consequences:** folder in the owner's Documents folder, which is not cloud-synced on this machine.

### D-24 — Photo values are modelled where they conflict with the owner's scale figures

- **Decided by / status:** coordinator, on the measurement agent's results; in force until a tape measurement arrives. **For the owner to confirm.**
- **Context:** the owner gave three figures: platform 1.5 × 1.5 m; seat 1.4 m high; head to display 1.2 m.
- **What was found (*measured* from the photos):** with the deck width set to 1.50 m the scale closes within 0–2 % (soundbar 0.411 m against 0.410 m). The deck is then about 1.41 m front to back, not 1.5. The top of the seat back is 1.28 ± 0.03 m above the deck on Rig B and 1.27–1.28 m on Rig C1, not 1.4. The distance from headrest to screen is 1.14–1.21 m, which fits 1.2; eye to screen centre is about 0.97–1.05 m in the measurement report (the coordinator's notes round it to 0.95–1.05 m).
- **Alternatives:** model the owner's figures and ignore the photos.
- **Reason:** the deck width is used as the one scale input; the other two figures are then predictions the photos contradict.
- **Consequences:** the owner's figures are written into the parameters' evidence text as conflicting evidence. All three need a tape.

### D-25 — A coverage check, an "omitted" list and a left/right counterpart check

- **Decided by / status:** coordinator, after the owner's report; in force.
- **Context:** the trial model shown in the plan lacked the left joystick.
- **Cause found:** the coordinator's brief for the trial named only the right armrest pod; the figures did not list what was left out; no check compared the model with the component tree.
- **Consequences:** every component in the tree must be in the model file or in an `omitted` list with a reason; every left part must have its right counterpart; every image sheet lists omissions.

### D-26 — Three modelling agents work in parallel

- **Decided by / status:** coordinator; in force for this run.
- **Context:** the plan built components one after another and deferred parallel builders to a later asset.
- **How:** one modeller each for the seat; the two pods with joysticks, controls and touchscreen; and the platform, stand, monitor and pedals. Each owns its own source and parameter files under a shared contract.
- **Consequences:** a build option that generates only one group's meshes, so one group can be worked on while another is mid-edit.

### D-27 — A fixed performance budget

- **Decided by / status:** coordinator, from the owner's request; in force.
- **What:** whole rig at most 150,000 triangles (target 60,000–120,000), 4 MB, 80 draw calls; 60 frames per second on the project machine at 1600 × 1000; a build well under 5 s.
- **Consequences:** no stitching, screws, cables, logos or text.

### D-28 — The Skill is extracted after the build

- **Decided by / status:** coordinator; in force.
- **Context:** the plan wanted a six-file Skill draft before modelling.
- **Consequences:** a build brief served as the working guidance during the build.

### D-29 — The viewer is written in TypeScript and shares its posing code with the generator

- **Decided by / status:** coordinator, after the owner's question; in force.
- **Context:** the first viewer was a JavaScript file with no build step.
- **Consequences:** generator and viewer use the same code to turn a joint value into a part's position, so they cannot disagree.

### D-30 — The viewer's interface is redesigned after two independent reviews

- **Decided by / status:** owner (direction), coordinator (how); in force.
- **How:** two independent reviewers (one on interaction design, one walking through as a first-time user), then a separate implementer.
- **What they proposed:** 103 controls reduced to 19; the 3D view enlarged from 58 % to 82 % of the window; one card for the selected part; two-axis pads in place of separate sliders; direct manipulation; no lock.

### D-31 — Assumed adjustments are usable in the viewer, marked "assumed range"

- **Decided by / status:** owner; in force. Changes D-10 for the viewer only.
- **Context:** "why cant i adjust the seat? the lock is confusing for users unless there is a way to unlock".
- **Consequences:** a pose that uses an assumed motion is exploratory; it says nothing about what the real rig can do.

### D-32 — Public addresses and deployment by one command

- **Decided by / status:** owner (addresses), coordinator (pipeline); in force.
- **What:** viewer and wiki on the owner's production server, the wiki as a subfolder of the viewer. One deploy command builds, checks, packages, copies a dated release to the server, switches a link and verifies the live pages.
- **Alternatives:** deployment from GitHub's automation; offered as a follow-up, because it needs a new access key on the server and no credentials are created unasked. The owner chose it afterwards: [D-37](#d-37).

### D-33 — The repository is private, and version control starts only at the end

- **Decided by / status:** owner (private), coordinator (timing); in force.

### D-34 — The touchscreen is modelled at the 13.3-inch size

- **Decided by / status:** coordinator, on the measurement agent's result; in force.
- **Context:** the plan carried two candidate models; the build contract first assumed the 15.6-inch one.
- **Reason:** *measured*: outer height 0.205 m and active height 0.1655 m, both 0.84–0.85 of the 15.6-inch figures.

### D-35 — The rig maker's name and the customer names never appear in the repository

- **Decided by / status:** owner (rig maker's name), plan (customer names); in force.
- **Consequences:** a check scans every file outside the private folders on every run.

### D-36 — Photographs in the wiki are masked copies

- **Decided by / status:** coordinator; in force.
- **What:** people and names blurred, metadata removed. Unmasked photographs never enter the repository.

<a id="d-37"></a>
### D-37 — Every push to main deploys automatically, through a restricted account

- **Decided by / status:** owner (automatic deployment, 2026-11-23, answering "Should a push to GitHub deploy to mightwork.ai automatically?" with "Yes, set it up"); coordinator (how); in force.
- **What:** a GitHub Actions workflow runs `bun run deploy --no-images` on every push to `main`. GitHub holds a new SSH key that the server accepts only for the unprivileged account `synergon-deploy`, and only for the exact commands of the deploy script inside `/srv/synergon` (a forced-command gate); the server's host key is pinned in the repository. Manual deploys use the same account and gate.
- **Alternatives:** the existing root login as the deploy key (rejected: a leaked secret would give full control of a server that hosts other sites); a deploy user with an ordinary shell (rejected: a leaked secret would allow any command as that user); building on the server from a pull (rejected: the server would need Bun, Chrome and the repository credentials).
- **Reason:** the owner asked for "a pipeline so that future updates will be pushed to prod"; least privilege keeps a leaked GitHub secret from reaching anything but the `/` release folders.
- **Consequences:** images that need the private photo cameras are not regenerated on the runner; after a model change they are regenerated locally and committed. Details: [deployment](../50-implementation/deployment.md#continuous-deployment-from-github-retired-2026-11-28).

## Decisions of platform step 1 (2026-11-24)

These were taken on 2026-11-24, for the platform plan ([plan v7](../30-plan/platform-plan.md)) and its
first step, agent control. "Simplicity monitor" is the independent reviewer that asks of every part of
the design whether it could be simpler; its objections and the coordinator's answers are kept in the
project's working files.

<a id="d-38"></a>
### D-38 — The platform plan (version 7) is approved, starting with step 1

- **Decided by / status:** owner (2026-11-24, "approved to proceed", with an independent simplicity monitor); in force.
- **What:** Synergon becomes a working platform in five steps that can each be stopped after: agent control, honest numbers, assessment, an agent in the app, the control room. Step 1 is started; steps 2 to 5 are decided after the owner has tried it.
- **Consequences:** every change to the scene becomes a command that buttons, Claude Code and later an agent in the app all use. Details: [the platform plan](../30-plan/platform-plan.md).

<a id="d-39"></a>
### D-39 — The live channel is server-sent events plus plain POST commands, not WebSocket

- **Decided by / status:** plan (the multi-user expert's report and the step-1 design); in force.
- **What:** browsers receive changes on one `GET api/live` event stream (a heartbeat every 15 s, resume with `Last-Event-ID` or `?since=`); every change is sent as `POST api/command`. This copies the core of Leitbild (the owner's other project: one server-side truth, numbered changes, a stale check, a snapshot on joining) but not its WebSocket transport.
- **Alternatives:** WebSocket as in Leitbild (rejected: Leitbild needed eight months to get reconnecting right by hand); polling (rejected: changes would arrive late and every open page would load the server).
- **Reason:** an event stream resumes from the last event it saw and passes through Caddy without special settings; commands are ordinary requests that a command line or a script can send.
- **Consequences:** the page reconnects by itself with Leitbild's rules (backoff 1 to 30 s, at once when the page becomes visible or the network returns, one resync), tested with Leitbild's cases. A browser over the laptop's HTTP/1.1 can hold six streams per host, so a seventh viewer tab on the laptop waits; the public site uses HTTP/2.

<a id="d-40"></a>
### D-40 — Undo reverts a named change or a named request, not "my last change"

- **Decided by / status:** simplicity monitor (blocking objection 1), accepted by the coordinator; in force.
- **What:** `history.undo {version}` reverts one entry and `history.undo {group}` reverts every entry of one request, each as a new entry, refused as stale when a joint it touches has changed since.
- **Alternatives:** "undo own last change" (rejected: the owner's Undo in the browser must undo Claude Code's change, and on an open server "own" cannot be established).
- **Consequences:** the activity line's Undo names the entry it undoes; Claude Code tags each request with a group (`--group lower-monitor`) and undoes it in one step.

<a id="d-41"></a>
### D-41 — Author ids are made by the server; no text written by a client is stored except a request's group name

- **Decided by / status:** simplicity monitor and security review (M3), accepted by the coordinator; in force.
- **What:** the server labels each author from the declared kind ("Person", "Claude Code", "Script") and a keyed hash of a random client id ("Person · 3f2a"), with a secret made on the host at the first start. The client's own id is never stored or shown, so copying an id read on the live channel does not make a stranger look like someone else.
- **Alternatives:** names typed by visitors (rejected for step 1: they would need the text limits and the banned-names rule); the client id as the author (rejected: anybody can read it off the stream).
- **Consequences:** the page knows its own changes by the versions its requests recorded, never by author id. On a remote server `bun run rig` prints other requests' group names as `untrusted_group`, because they are claims.

<a id="d-42"></a>
### D-42 — No release split: the server travels in today's release folder, never served

- **Decided by / status:** simplicity monitor (blocking objection 3), accepted by the coordinator; supersedes the plan's release split; in force.
- **What:** `server/server.js` is part of each release next to the viewer. Caddy answers 404 for `/server/*` (installed by the setup script before any release with a server), the deploy checks that 404, and a rollback refuses a release without a server once the host runs one. The deploy account's gate is unchanged.
- **Alternatives:** separate `site/` and `server/` folders per release (rejected: two new gate patterns, a reinstall of the gate as root, a rollback floor for the whole site, and most of the security review's release risks).
- **Consequences:** the order of the first rollout matters: the Caddy rule must be on the host before a release with `server/` reaches `main` ([order of the first rollout](../50-implementation/server-and-host-setup.md#order-of-the-first-rollout)); it was installed on 2026-11-24.

<a id="d-43"></a>
### D-43 — The viewer's download budget counts every script of the default page: at most 800 kB, ready within 1 s

- **Decided by / status:** simplicity monitor (step 1 checkpoint review), accepted by the coordinator; in force.
- **What:** acceptance check T10 adds up every script the default page loads and allows 800 kB in all (before: 760 kB for `viewer.js` alone). "Ready in at most 1 s" stays.
- **Alternatives:** splitting default features into a second script (rejected: the visitor loads the same bytes, only the measured file shrinks); raising the old limit without a rule (rejected).
- **Reason:** the live client is a default feature the owner asked for; three.js is most of the script and its prebuilt modules cannot be trimmed by the bundler.
- **Consequences:** only modules that are off by default are split, each with its own budget. On the platform branch without the manikin the page loads one script of 733 kB and is ready in about 210 ms (*measured* 2026-11-24).

<a id="d-44"></a>
### D-44 — The public site gets the platform without the person in the seat, until the owner approves the new manikin

- **Decided by / status:** owner (2026-11-24: "No manikin yet: deploy the platform without the person: it appears on mightwork.ai only after you approve the new manikin"); in force.
- **What:** platform step 1 was moved onto `main` on its own branch (`platform-step1-main`) without any part of the manikin work, which stays on its own branch until the owner approves it.
- **Consequences:** the engine keeps only the two extension points the live client uses (before and after a reset of the page); the reference-frame reader `shared/kinematics.ts` stays because `measure.distance` uses it. The manikin is documented by its own pass when it is approved.

<a id="d-45"></a>
### D-45 — The Synergon server listens on 127.0.0.1:4190

- **Decided by / status:** coordinator (2026-11-24); in force.
- **What:** the plan's port 4180 is already used by another service on the production host (found by the setup script's read-only check); the unit, the Caddy route, the setup script and its test use 4190.
- **Consequences:** the setup script still refuses to install when its port is taken by another program.

<a id="d-46"></a>
### D-46 — A live stream ends after 512 kB; at most 150 streams, 12 per network block

- **Decided by / status:** coordinator, on host check H14 (2026-11-24); in force.
- **What:** the server ends a live stream once it has been given 512 kB in all, read or not (the browser reconnects with `since=` and receives only what it missed); the ended stream's place still counts in the limits until its connection is gone (at most 45 s). The plan's 300 streams in all and the security review's 30 per network block become 150 and 12.
- **Alternatives:** relying on the 1 MB queue limit alone (rejected: on the host's Linux kernel each non-reading stream held about 770 kB in socket buffers before that limit could act).
- **Reason:** *measured* on the host: without the budget, 300 non-reading streams took the kernel's TCP memory past its pressure threshold (59,172 against 58,837 pages); with it, 150 of 150 were ended by the server and TCP memory peaked at 49 % of the threshold.
- **Consequences:** at worst about 150 × 0.5 MB = 75 MB of socket memory. A stream that gets only heartbeats and occasional changes lasts for hours; one that reaches its budget ends with an `end` event, on which the page reconnects at once. Details: [the server and its host setup](../50-implementation/server-and-host-setup.md#host-check-h14-live-streams-that-do-not-read).

<a id="d-47"></a>
### D-47 — Agent interface v2 is built before step 2, in this session, and deployed on the owner's word

- **Decided by / status:** owner (2026-11-24: "do the work here, push and deploy"); in force.
- **What:** after a slow run of "make the backrest straight" on the public sandbox (six agent turns and about 30 kB read for one number; the server answered each command in 0.3 s), the owner asked for "a very significant re-engineering" of agent control. The proposal (kept in the project's working files) was built at once as a step between 1 and 2, by the session "Platform work status" because the coordinator was busy, on the branch `agent-v2` based on `platform-step1-main`.
- **Reason:** steps 2 to 5 each add agent-facing commands; building them on the step-1 interface would multiply lookups and prose.
- **Consequences:** the five owner decisions of the proposal were taken by their recommended answers (step 1.5 now; act-and-mark for assumed adjustments; pictures on the public sandbox with guards; built here; benchmark on demand). The benchmark itself waits for a signed-in Claude Code command line (see [next steps](../90-next/next-steps.md)).

<a id="d-48"></a>
### D-48 — Intent commands: plain words in, one checked reply out

- **Decided by / status:** owner, on the proposal (2026-11-24); in force.
- **What:** five commands over the step-1 layer (`shared/commands/intent.ts`): `adjust`, `look`, `measure`, `undo`, `state`. `adjust` resolves its target from plain words or an id (refusing `ambiguous` with the candidates when two are about as likely), takes `to` (a number, units, a named position such as "upright" or "as photographed") or `by` (a relative amount, worked out on the server when the edit is recorded, so no prior read and no expected version), records one request with a name the server makes ("seat-recline-21"), and replies with before → after, the undo handle and what else is moved.
- **Alternatives:** keeping only `pose.set` with better documentation (rejected: the four-call loop find → summary → set → summary stays); free-text commands parsed by a model on the server (rejected: no model on the server in step 1, and replies must be exact).
- **Consequences:** the low-level commands stay unchanged for scripts, tests and the page. Agents no longer invent group names, so the banned-name check on group names matters only for the low-level path.

<a id="d-49"></a>
### D-49 — `adjust` moves an assumed adjustment and marks it, instead of refusing it

- **Decided by / status:** owner, on the proposal (2026-11-24); in force.
- **What:** `pose.set` still refuses an assumed adjustment without `allowAssumed`; `adjust` moves it and its reply says, every time, that it is an assumed adjustment. The Skill and the MCP instructions tell the agent to say so, and to ask first only when it chose an assumed adjustment the owner did not name.
- **Reason:** five of the seat's adjustments are assumed, so almost every seat request hit the refusal and a round trip to the owner, although the owner had named the adjustment. The honesty rule needs the words, not the stop.

<a id="d-50"></a>
### D-50 — MCP served by the Synergon server itself, tools only; two entries in `.mcp.json`

- **Decided by / status:** owner, on the proposal (2026-11-24); in force.
- **What:** `POST api/mcp` (Streamable HTTP, JSON answers, no server-initiated stream) offers the five intent commands as tools, on the laptop and on mightwork.ai, through the same path and guards as `api/command`. Tool schemas and descriptions come from the registry; the server's instructions (at most 4,096 characters) carry the rules and one line per adjustment. `.mcp.json` names Synergon (local) and `synergon-public` with `alwaysLoad`, so the tool name says which scene an agent acts on and the tools are in context from the first turn.
- **Alternatives:** a stdio wrapper around `bun run rig` (rejected: the Claude API's MCP connector, the route for the step-4 agent in the app, takes only remote HTTP servers); one entry with a target argument (rejected: the target would again be decided per call).
- **Consequences:** no host change: Caddy already routes `/api/*`. After the security review of 2026-11-24: one JSON-RPC message per request (batches would let one rate-limited request carry hundreds of calls and megabytes of reply), a content type of exactly `application/json`, and only the server's own `Origin` (locally `http://<Host>`, so another local dev server's page cannot drive the scene). The caller is "Claude Code · <id>", with the id made from the MCP session.

<a id="d-51"></a>
### D-51 — Pictures from the browser on request; views to every page of a local server

- **Decided by / status:** owner, on the proposal (2026-11-24); in force.
- **What:** `look {picture: true}` sends a reply id with the view event; the page draws at once (also in a background tab), makes a JPEG of at most 60 kB (under Caddy's 64 KiB request limit, so the host needs no change) and posts it to `api/picture`, which accepts it only for a picture being waited for, from the page that was asked, once, as a JPEG; `look` waits at most 8 s and says so when no picture came. At most 20 pictures are waited for at once, 2 per visitor and 1 per browser (security review: one stranger could otherwise hold every slot). On a local server, `look` without a code goes to every open page; on the public sandbox it needs the code, which the MCP session remembers.
- **Consequences:** agents can check a view by looking at it. A picture from the public sandbox is drawn by whichever page holds the code: data, not evidence.

<a id="d-52"></a>
### D-52 — What each adjustment means is written next to the page's words

- **Decided by / status:** coordinator of agent interface v2 (2026-11-24); in force. A deviation from the proposal, which put it in the asset's spec.
- **What:** every adjustment rule in `shared/words.ts` now also says what the value 0 means ("backrest vertical", "as photographed", "released") and gives everyday names ("backrest", "seat back"). The catalogue agents read is generated from it and from the description file; a unit test fails when a joint has no rule, no zero or no names.
- **Reason:** the page's direction words were already there and shared by the page and the commands; adding the meaning to the spec would have changed the description file and the model's checksum for no gain in step 1.5. When the next asset arrives, its words go in the same place.

<a id="d-53"></a>
### D-53 — A trace of every request in the browser, simpler than Leitbild's inspector

- **Decided by / status:** owner ("would be nice for inspectability ... and also get some timing information ... it could be somewhat simplified here", 2026-11-24); in force.
- **What:** the server makes one record per request (an MCP tool call, a command from the command line or a script, a page's save, an MCP connect): who, how (MCP, command line, page), the command, what happened in the server's words, ok or refused with its code, the server's time, the time since that caller's previous reply (for an agent its own time between two tool calls, which is where most of the time goes), a picture's size and the page's time to draw it, and the request and the reply as the caller sent and saw them. It goes to every open page as the live-channel event `trace` and is kept in memory only (the last 100; `GET api/trace`). The activity line names the latest request by someone else with a line of times; its Trace button opens the list: one block per caller's run, a row per request with its offset, and each row opens to the request, the reply and an Undo.
- **Alternatives:** Leitbild's Prompt & Generation Inspector (stored turns and model calls in SQLite, tabs for instructions and messages, swim lanes, costs; rejected as more than this needs: Synergon sees no model calls, only tool calls, so the gap between two calls stands in for the model's time); showing only edits (the step-1 activity line; rejected: queries, views, refusals and timing were invisible).
- **Consequences:** on the public sandbox a record carries no text a caller wrote: arguments are shown as ids, numbers and words of the model's own vocabulary ("backrest", "upright", "-3 cm"), anything else as ‹text›; a refusal by its code and hint; only request names the server made. At most 8 records a second are sent there (the rest are counted). Nothing is written to disk.

<a id="d-54"></a>
### D-54 — The camera anywhere, a person's eye by stature, and Follow instead of a code

- **Decided by / status:** owner ("make sure i can ask to position the camera anywhere, incl requests like 'show me at eye height of a 180cm person', and i want to see that change in my browser", 2026-11-24); in force.
- **What:** `look` takes `eye` (a person by `stature_cm`, by `sitting_eye_height_cm`, or one of the model's three persons) and `camera` (`at` and `look_at` as model-frame metres or as point names with an offset, and `fov`). An eye height is found on the line through the model's eye points (the torso line), so it moves with the seat like them; a stature becomes a sitting eye height through a new assumed parameter, `seat.eye_height_per_stature` (0.455 ± 0.012), and the reply says so. On the public sandbox a browser can **Follow** an agent from its activity line (`POST api/follow`): that agent's views without a code then reach it, and it may answer the agent's pictures, which are marked as from a following browser.
- **Alternatives:** asking for the browser's code every time (kept, as the way for a verified picture; rejected as the only way: the owner wants to see the change without hunting for the code); sending views to every page on the public sandbox (rejected: a stranger's agent would steer everyone's camera).
- **Consequences:** anyone can follow any agent, since the trace shows callers' ids, so a picture from a following browser is not proof of what the owner sees. Only a browser named by its code gives that. The eye points still do not follow the backrest's recline.

<a id="d-55"></a>
### D-55 — A consent question in the browser when an agent asks for a view; the choice is stored

- **Decided by / status:** owner ("if the agent sends a request to do an action that is not allowed by default, such as adjusting the camera, a consent dialog comes up. if user agrees, the choice is stored", 2026-11-24); in force.
- **What:** on the public sandbox, a `look` that names no browser, from an agent that no browser follows, goes to every open page as a question: "Claude Code · 144d wants to change the view in this browser: <the server's words for it>", with **Allow** (this view, and the page follows that agent), **Always allow** (stored in this browser: any agent's views come straight here) and **No** (that agent's questions stop on this page until it is reloaded). The view moves only after an answer. The stored choice is also under More → Shared scene ("Views an agent asks for: ask me first, always allow, never"). Locally nothing is asked: views go to every open page as before.
- **Alternatives:** a blocking modal dialog (rejected: a question from a stranger's agent must not block the page); asking only pages that were active lately (rejected: no reliable signal); per-agent stored consent (rejected for now: an agent's id lasts one Claude Code session, so a stored per-agent yes would rarely be used again).
- **Consequences:** a stranger's agent can put a question on every open page, so questions are limited to 4 a minute per agent, are non-blocking notices, say only the server's own words, and No silences that agent. "Always allow" lets any agent's views in, strangers' included, and says so in its tooltip. A picture from an allowing page waits up to 25 s for the answer and is marked unverified. A refused `look` (`needs_viewer`) now means that no page is open or the agent asked too often.

<a id="d-56"></a>
### D-56 — The project is named Synergon (2026-11-25)

- **Decided by / status:** owner (2026-11-25); in force, live since 2026-11-25.
- **What:** the project is named Synergon. The viewer, its API and the agent endpoint are served at `https://synergon.mightwork.ai/`, and the wiki at `https://synergon.mightwork.ai/wiki/`, since 2026-11-25. The project has its own subdomain and no longer lives in a sub-folder of another address. The agent endpoint is per workspace, at `https://synergon.mightwork.ai/api/workspaces/<id>/mcp` ([D-57](#d-57)).
- **Reason:** the owner wanted a new name, a subdomain of its own, and the wiki at `/wiki` on that subdomain. Every current file, address, format identifier and setting uses the new name, so nothing in the repository refers to an earlier one.
- **Alternatives:** none recorded.
- **Consequences:** git history keeps its older commits unchanged (rewriting history is destructive); the check scans every current file for the earlier name so it cannot come back. In the code, the old tool meaning of "workspace" (a modelling output folder) is now called a build folder (`--build`, `SYNERGON_BUILD_DIR`); "workspace" now means the shared, public workspaces.

<a id="d-57"></a>
### D-57 — Public workspaces, modelled on Leitbild's (2026-11-25)

- **Decided by / status:** owner ("In the deploy, I also want a simple workspace functionality like in Leitbild", 2026-11-25; then the plan's options "Workspaces landing" and "Public like Leitbild"); in force, live since 2026-11-25.
- **What:** the site has many shared scenes, called workspaces, instead of one. Each is what the single shared scene was: the rig's adjustments, the person, history and undo, the activity line, Follow and consent, pictures and an agent (MCP) address of its own (`/api/workspaces/<id>/mcp`). The address `/` is a landing page: continue in the last workspace, make a new one, the five opened most recently in this browser, and all workspaces newest first with a search box from seven. Each workspace has an unguessable random link, `/workspaces/<id>`, and a menu in the viewer's top bar to copy its link, rename it, make a new one, switch, or delete it with one confirmation. A Manage page deletes several at once. The shared scene that existed before becomes the workspace "Playground".
- **Reason:** several people or groups can work on their own copy of the rig without changing each other's, the way Leitbild's workspaces work, without accounts.
- **Alternatives:** accounts and private workspaces (rejected by the owner's choice: no accounts, like Leitbild); a fixed set of named workspaces (rejected: nobody could make their own); workspaces deleted after a time without use (rejected: the owner chose "nothing deleted automatically").
- **Consequences:** anyone with a link can change, rename or delete that workspace; the landing lists them all. Making workspaces is rate-limited on the public site (10 an hour per visitor, 30 per network block, 200 a day in all, at most 5,000), and a delete moves the workspace's folder aside on the server instead of removing it, so the owner can bring one back by hand (workspaces on the server). Idle workspaces cost disk only: one is loaded on its first request and dropped from memory after 10 minutes without use. The landing loads no 3D code; the viewer loads only on a workspace's address. The recent list lives in the browser's own storage, never in a cookie.


<a id="d-58"></a>
### D-58 — Seated targets are stored as rig IDs

- **Decided by / status.** The owner requested seated targets on 2026-11-25. Implemented on the `person-aims` branch for review.
- **What.** An optional field in `synergon-scene/1` holds resolved IDs and limb modes. The initial command treated each aim request as replacement. D-59 changes this to patch semantics. Body and clothing edits preserve it. The shared solver works out the pose from the rig's current parts and points.
- **Reason.** Targets should move when the rig moves. Existing workspace documents and history already describe the operating defaults by omitting the new field.
- **Alternative considered.** Saving a library pose or a coordinate would tie the aim to one rig arrangement.
- **Consequences.** One command sets the requested targets and reports the result. Contact and gaze are model estimates. Standing remains a fixed pose. The person's commands.


<a id="d-59"></a>
### D-59 — Scoped discovery over the shared command registry

- **Decided by and status.** The project coordinator after the owner-requested architecture and independent review on 2026-11-26. In force.
- **Context.** The flat startup catalogue and text-only MCP responses made unfamiliar targets and errors harder to recover from. One aim update could discard other aims.
- **Decision.** Keep HTTP as the canonical command path and MCP as an adapter. Use one bounded discovery query with exact reusable references. Keep edit versions, routing state and asset identity distinct. Aim-only requests patch the selected fields. A supplied posture resets the baseline.
- **Alternatives.** A second generic executor, vendor-specific tool search, an immediate stateless MCP migration and multi-asset persistence were considered in the design review.
- **Consequences.** Familiar actions take one call. Existing scripts that relied on full aim replacement can include `posture:"operating"`. Workspace metadata and structured receipts are available through the shared path. A second placed asset will trigger explicit instance identity.


<a id="d-60"></a>
### D-60 — Workspace → Project → Scene; the single-station product retired (2026-11-27)

- **Decided by / status.** The owner ("What we should have is a hierarchy Workspace -> Project -> Scene … get rid of anything deprecated", 2026-11-27), designed by the coordinator and reviewed by an independent UX reviewer and a "could this be simpler" monitor ([workspaces, projects and scenes](../50-implementation/workspaces-projects-scenes.md)). In force; supersedes the meaning of "workspace" in [D-57](#d-57).
- **What.** One hierarchy on both installations: a workspace holds projects, a project holds scenes. A scene is the live layout (room, placed assets, optional seated operator, undo). One folder-based store holds everything; the separate room database is migrated once and kept as a renamed file. Links name the scene only (`/workspaces/{scene}`); the API is `/api/scenes/{scene}/…`, with no `/api/room` prefix. The public site no longer serves single-station workspaces; their viewer and server remain only as the internal render tool of the asset toolkit.
- **Reason.** Three overlapping models (station workspaces, room "workspaces", local projects) confused visitors and agents. One hierarchy with one store is simpler to explain, to document for agents and to maintain.
- **Alternatives.** Hierarchical links `/workspaces/{w}/{p}/{s}` (rejected: long, break when a scene moves); keeping SQLite and adding tables (rejected: two stores, versions and transfers rebuilt); listing every public workspace (rejected: the list fills with strangers' workspaces; the public menu shows the shared workspace and the browser's own).
- **Consequences.** New visitors get a furnished scene in one click; menus show Workspaces, Projects and Scenes. Old `/workspaces/room/{id}` links keep working; old station links show "This scene no longer exists". Project files, versions and transfers stay local-only. Duplicating, deleting and expiring unused sandbox items are deferred.


<a id="d-61"></a>
### D-61 — Live screen content: every screen shows a web page, stored in the scene, configurable by agents (2026-11-28)

- **Decided by / status.** The owner asked for live content on the scene's screens (Leitbild scenarios, any web page), for people to operate it (click displays and procedures, pan and zoom a map) and for an AI agent to configure everything live, screen content and placement, with undo and a way to check what each screen shows. Designed by the coordinator in three proposal rounds with two rounds of independent review (rendering, integration, model and agent, security, UX, build). Step 1 built on the branch `live-surfaces`; in force from its release ([live screen content](../50-implementation/live-screen-content.md)).
- **What.** Twelve decisions, one line each:
  1. Every surface shows a web page: one idea for Leitbild, a later Fieldwork, any address.
  2. Step 1 lays the page over flat screens (a frame placed with its own `matrix3d` under the 3D canvas, a depth-correct hole in the screen); curved screens wait for pictures in step 2.
  3. Synergon's server never calls an app: app lists are configuration in `server/live-apps.json`, refreshed by a local tool; a test forbids outbound requests.
  4. The app's page starts its own run (join the named run; if missing or failed, make it fresh under that name), so the contract has no start address.
  5. The configuration lives in the scene (`content`, beside `lighting`) with one history key, so Undo, versions, export, import and the live channel apply.
  6. Scenes store "app + item + view", never app addresses, so one scene works locally and on the public site.
  7. The run name is worked out from the live scene id and a random key, drawn on creation and on *Restart*; Undo restores the key and rejoins; copies get their own run.
  8. A screen never shows something else instead: it shows a status plate.
  9. The scenario is chosen on the object (*Screens*); one screen is changed on its card (*Shows*, *View*).
  10. One way into a screen, *Use* (double-click or the button); outside it the 3D view behaves exactly as before.
  11. Your apps load at once; other sites after one click per site per browser; the public site allows YouTube and Vimeo only.
  12. Agents get the same commands as the UI (`content.list`, `show`, `move`, `clear`, `restart`, `set`) plus a read-back of what each open viewer reports.
- **Reason.** One page per screen covers every source with one mechanism, and laying a real page over the screen is the only route that lets people operate it directly. Keeping the configuration in the scene reuses everything scenes already have (undo, versions, transfer, live updates). A public server that cannot reach the apps, and need not, removes a whole class of failures.
- **Alternatives.** Drawing pages into textures (pictures) first: no direct operation, deferred to step 2 for curved screens. `CSS3DRenderer`: no single frame can be raised above the canvas for *Use*. A separate configuration file: breaks when instance ids change and needs its own history and transfer. The scene version as the run epoch: depends on how every path numbers versions. Making the canvas transparent to input for *Use*: nearer objects would click through to hidden page controls.
- **Consequences.** Release A (the reader) shipped first so a rollback can never make a scene unopenable (`version.json` `reads`). The shared example on the public site refuses content edits; demos and own workspaces allow them. Admin-only headers wait for the next admin run ([deployment](../50-implementation/deployment.md#next-admin-run)). Live content in the public demo is an open owner question.
- **Note (step 5, 2026-12-11).** `version.json` `reads` and `writes` stay empty for step 5: its new store `scene-1` and
  `store-facts.json` are folders the release before never opens, and step 5 never writes into `rooms`. So a failed step
  5 deploy can always switch back. The old `rooms` folder is removed only after the owner has accepted the release, by
  `bun run deploy --wipe-old-data` ([D-81](#d-81)).

### D-62 — Releases are made locally; GitHub runs quick checks only (2026-11-28)

- **Decided by / status.** The owner, 2026-11-28, after GitHub's deploy run refused release B three times on browser-check timing. Supersedes the push-to-deploy part of [D-32](#d-32).
- **What.** `bun run deploy` from a clean checkout of `main` on a machine with the deploy key makes every release: full check (headless-browser checks included), upload, switch, live verification, automatic switch-back. `.github/workflows/deploy.yml` is removed; `.github/workflows/check.yml` runs `bun run build` and `bun run check --fast` on every push, `main` included, with no secret and no deploy.
- **Reason.** GitHub's runner has no GPU and draws WebGL in software, many times slower than a desktop: the live screen content check took 7 to 15 minutes there and failed on timing in a different step each run, while the same check passes in under a minute on the development machine. The browser checks belong where releases are made, on a machine that draws like the users' machines.
- **Alternatives.** Keep GitHub deploying and keep hardening the check for software WebGL (two rounds fixed real races and one real viewer bug, but each attempt cost 15 to 40 minutes and the last step still failed only there); no GitHub workflow at all (a push from another session or machine would get no check).
- **Consequences.** A release needs a machine with the deploy key (`~/.ssh/config` alias `synergon-deploy`). The GitHub secret `SYNERGON_DEPLOY_SSH_KEY` is unused; the owner may delete it and retire its public half at the next admin run ([deployment](../50-implementation/deployment.md#github-quick-checks-only)).

<a id="d-63"></a>
### D-63 — Information layers, cabling first: ports on the products, a small scene block, everything else worked out (2026-11-30)

- **Decided by / status.** The owner asked for an information-layer concept shown by a cabling layer (2026-11-30); the design came from a planning team (data model, standards, routing, agents and viewer) and was cut by an independent review (simplicity, code fit, a cabling engineer's view).
- **What.** Ports are `D_` datums of an asset's spec with a `port` table (class `<system>.<connector>`, direction, wiring, count, load or rating); distribution equipment are ordinary assets whose spec says `layer = "cabling"`; a scene stores `layers.cabling` = raised floor, paths and cables only; routes, lengths, fill, loads and problems are derived by one pure function; agents use `layer.list`, `layer.connect`, `layer.set`; viewers show a layer only while its switch is on.
- **Reason.** Ports that travel with the release reach the public site and transferred projects and cannot differ between machines (a port file beside the assets would not). Deriving instead of storing means a moved desk re-measures every cable with no edit and nothing can go stale. Three generic commands with a `layer` argument leave room for further layers without new command families.
- **Alternatives.** Ports in a file per asset read at start-up (never reaches the public server; one file cannot serve two builds); a separate "equipment" category outside the asset library; graph search over a tile grid; storing routes and lengths; voltage drop, a geometric separation check, scene-level port overrides and a cable card in the first step (cut as not earning their keep yet).
- **Consequences.** The displays, the desk and the rig have new builds (geometry unchanged); scenes pinned to the earlier builds open as before without ports. `version.json` `reads` gains `layers`, so a rollback to a release that would drop the block is refused. [Cabling layer](../50-implementation/cabling-layer.md).

<a id="d-64"></a>
### D-64 — Assessment framework, first release: a model-only viewing check with draft checks (2026-12-01)

- **Decided by / status.** The owner asked for an assessment framework, read the proposal after three review rounds and asked to build it (2026-12-01). The recommended answers to the open questions were taken as proposed. One question stays open: the batch download of further standards.
- **What.** The direction: checks are data (one wiki page per guideline with its limits and variants), measures are pure geometry, a result says what the *model* gives and how firmly, and a person accepts checks and states how a room is used. The first release holds back to one scene command, `assessment.check`: five NUREG-0700 viewing guidelines as **draft checks**, named eyes by sitting eye height, three words per eye (*inside*, *outside*, *too close to call*), nothing stored, the same on the public site within caps. The viewer shows it at the top of the Assessment tab with a figure per finding.
- **Reason.** A photo-estimated model can show where a layout stands against guidance, but it cannot verify a room; saying only that keeps the result honest and useful. Draft checks let the mechanism ship before a person has reviewed every page. A release that stores nothing and changes no format can be rolled back without care.
- **Alternatives.** Sampled bodies in the first release (cut: too slow for the public server; the limiting eye height gives the shares by formula, without sampling); stored runs, comparison and a printable page (later steps); accepted checks from the start (no person has reviewed the pages yet); zones drawn from the eye (no apex when there are several eyes).
- **Consequences.** The older screening is unchanged and keeps its section, under the heading "Screening (needs site evidence)". Public caps are parameter records. Every reply and every figure says "draft check, not accepted by a person". This release adds and never changes: no scene field, stored format, asset or existing command differs, and `version.json` `reads` is as it was. [Viewing check](../50-implementation/assessment.md).

<a id="d-65"></a>
### D-65 — Rooms get an optional outline and openings on a named wall, instead of a new room format (2026-12-01)

- **Decided by / status.** The coordinator (an AI agent), within the layout the owner approved on 2026-12-01 ("Approve, build it"); the layout itself, a room with "a more interestting geometry", is the owner's. Released 2026-12-01; superseded by [D-81](#d-81) (rooms made of parts) from step 5's release.
- **What.** A room keeps its box (`width`, `depth`, `height`) and may carry `outline`: its corners counter-clockwise, spanning the box. Walls are numbered in the outline's order. A door or window may carry `wall`, with its offset measured along that wall; `window` may be `null`. `room.set` takes all of it and refuses what cannot be a room, with the reason. The scene format stays `synergon-room/2`, and a rectangular room is stored exactly as before.
- **Reason.** No stored scene and no test of a rectangular room changes, and nothing has to be migrated. Width and depth keep their meaning (the box), so the dimension lines, the room panel's two fields and scaling still work.
- **Alternatives.** A new room format.
- **Consequences.** A project file with an outline or `window: null` cannot be read by an older Synergon, which refuses room fields it does not know (*judgment*: acceptable, as for every earlier addition). The outline cannot be edited in the room panel yet. [Scene editor](../50-implementation/room-layout.md#rooms-of-any-outline).

<a id="d-66"></a>
### D-66 — The demo becomes the control room; the former demo stays as the template `small` (2026-12-01)

- **Decided by / status.** The owner asked for the default demo to become a credible control room and approved the layout; the coordinator (an AI agent) decided to keep the former demo and where the tests run. In force; released 2026-12-01.
- **What.** *Open demo*, `demo.open`, the first-run example and the template `demo` make the control room. The former demo (8 × 6 m, two stations, four people, its cabling with `W011`) is the template `small` in `workspace.create`, `project.create` and `project.scene`. The feature tests and the five older browser checks stay on the small room: they name it (`newRoom(…, "small")`), or start their server with `example: "small"`.
- **Reason.** The feature tests and the older browser checks were written for the small room's layout and hold its known answers (the viewing check's golden text, the 24 cables, the four people). Kept on the small room they test the features as before. The new room has its own test and its own browser check.
- **Alternatives.** Replacing the small room and moving every test to the new room.
- **Consequences.** Everything the wiki wrote about "the demo" before 2026-12-01 describes the small room. Since the release on 2026-12-01 the public site's *Open demo* gives the control room too. [The control-room demo](../50-implementation/control-room-demo.md).

<a id="d-67"></a>
### D-67 — The task chair is furniture; nobody is seated at a desk in this step (2026-12-01)

- **Decided by / status.** The coordinator (an AI agent). It departs from one line of the approved drawing, which said the task chair was needed "so people can sit at desks". Released 2026-12-01 and replaced the same day by [D-69](#d-69). Reported to the owner with the result on 2026-12-01, with seating a person at a desk offered as the next step.
- **What.** The task chair is an asset of the new kind `furniture`: no seat for a person, no screen, no desk surface. The supervisor and the operator of desk B stand at their desks; only the two operators in the rigs are seated.
- **Reason.** A seated person is tied to Rig B's own seat, grips, armrest pods, pedals and screens: the code that seats a person (`viewer/src/person/rig-binding.ts`) reads the rig's parameters and reference points by name. Seating a person in another chair needs a second such binding, on the server and in the viewer, and a look that passes the manikin's quality bar. That is a piece of work of its own.
- **Alternatives.** Building the second binding in this step: not attempted.
- **Later.** Replaced the same day by [D-69](#d-69): a person can be seated in the task chair, and the supervisor and the desk operators sit.
- **Consequences.** The viewing check has only the two rigs as seats in the demo and lists the three desks as not assessed. The chair names `D_seat_ref`, `D_seat_front`, `D_armrest_L`, `D_armrest_R` and `D_backrest_ref` for later use. Seating a person at a desk is the largest open step ([next steps](../90-next/next-steps.md#after-the-control-room-demo-2026-12-01)).

<a id="d-69"></a>
### D-69 — A person is seated in the task chair by a second binding; the demo's supervisor and desk operators sit (2026-12-01)

- **Decided by / status.** The coordinator's side session for this step (an AI agent), on the task the coordinator set after the owner's "Approve, build it" of a drawing that promised a chair "so people can sit at desks". The owner approved its release after reading the result. In force; released 2026-12-01. Replaces [D-67](#d-67).
- **What.** Five decisions, one for each question of the task:
  1. **A second binding** for a plain chair (`viewer/src/person/chair-binding.ts`) beside the rig's, with the same kind of result. The rig binding is not changed. The seat rule is the rig's (survey sitting eye height less the cushion's compression). Feet always on the floor. Hands at the desk's keyboard when within reach, else on the armrests, or where told. **Aims at another asset** are kept beside the seat (`sit.aims`, `{instance, member}`), as a standing person's are, and resolved to points by the callers. **The desk a chair stands at is worked out** from where the chair stands, not stored.
  2. **The person packages are not copied into the chair's release.** A person in a chair names the release whose packages draw it (`sit.release`), as a standing person does. `seat` on a release now means "a person can be seated here"; the new `people` means "carries the packages".
  3. **The server seats the person with the same code** (`seatOnChair`, `catalog.chairEye`). **An occupied chair is a seat of the viewing check**; its own displays are the screens of the desk it stands at. The public cap on seats in one call goes from 4 to 6.
  4. **One posture in a chair, `seated`.** The panel offers the gaze and, per hand, the default rest, the armrest, the lap and pointing.
  5. **The chair** gets a cushion compression record and the cushion's top measured on its mesh, and a seat 0.437 m deep instead of 0.49 m.
- **Reason.** (1) The solver already poses a body from plain points; only the rig binding reads the rig by name, so a parallel binding leaves the rig's behaviour untouched. A stored "desk of this chair" would go stale when either is moved. (2) Each station release bundles the person files; a copy in the chair's release would make every browser download them twice. (3) The check asks whether seated viewers see their own screens and the shared displays; a desk's screens are the own screens of whoever sits at it. (5) At 0.48 m the cushion's front edge reached 29 mm beyond a median woman's knee crease.
- **Alternatives.** Generalising the rig binding into one binding for every seat: more risk to the rig's accepted look for no gain now. Storing the desk on the person or the chair. Explicit default aims written at `person.add`: the hands would then keep reaching for a desk the chair has left. Leaving the chair's depth and seating the demo's woman with the edge behind her knees.
- **Consequences.** A scene with a person in a chair has the new field `sit`; an older installation refuses it. The chair's release digest changed; a local installation keeps the earlier build, which stays furniture. The demo has seven people and five seats for the viewing check, which now reports the wall display's angle from the operator desks and the height of the desks' big screens as outside its limits. The look was passed by an independent reviewer against the rig's seated operator. Not built: a forward lean for a far reach. [A person seated in a task chair](../50-implementation/seated-in-a-chair.md).

<a id="d-68"></a>
### D-68 — A spec's own material may name a built-in screen picture (2026-12-01)

- **Decided by / status.** The coordinator (an AI agent), within the owner's approved layout. In force; released 2026-12-01.
- **What.** In an asset's spec, `[materials] x = { ..., screen = "<name>" }` makes that material a lit screen showing a built-in picture of `generator/textures.ts`. Only that asset's GLB embeds the picture; an unknown name stops the build. The video wall's picture `screen_wall` is the first use, and the supervisor desk's display shows it too.
- **Reason.** The video wall needed a picture of its own. Named in the asset's own spec, the picture changed no existing release.
- **Alternatives.** A new key in the shared palette. The description file of every asset lists the whole palette, used or not ([asset contract](../40-method/asset-contract.md), section 9), so that would have changed existing assets' files.
- **Consequences.** The builder verified that the model file and the description file of the wall display, the operator desk and Rig B are byte-identical before and after, so no existing release pin changed. One new generator test. [Asset contract](../40-method/asset-contract.md#7-materials-palette).

<a id="d-70"></a>
### D-70 — The operator desk reaches a standing height: the whole upper console rises with the top (2026-12-01)

- **Decided by / status.** The owner, in two answers on 2026-12-01: first "give the desk a standing range", then, shown what stood in the way, "whole console rises". In force. Ruling R20 of the desk's working record.
- **Context.** The owner asked for the operator desk on the right of the example control room as a stand-up station. The desk's height adjustment was assumed and locked, with 5 cm of travel: only the top and the small screens rose, and that travel was the clearance solver's output ([review and lessons](../75-operator-desk/review-and-lessons.md)). In the model the small screens stand 8 cm under the large ones and the large ones 11 cm under the canopy's spotlights.
- **What.** One carriage rises: the desktop with what it carries, and the rear wall above its base with the canopy and the two large screens. The legs, the wall's open equipment base, the equipment in it and the ports stay on the floor. Travel 0 to 0.45 m (top 0.77 m to 1.22 m), a common sit-stand travel taken as a design intent. Two lifting columns in the wall's base are added as one invented part, each sliding in a fixed sleeve; the wall's side boards are divided at the top of the base, their lower lengths staying with it. The adjustment stays assumed and locked for scripts (they pass `allowAssumed`). Node ids did not change; the base, the equipment and the ports moved from the wall to the root of the tree.
- **Reason.** It is the only way the five-screen desk reaches a standing height in this model without one part passing through another. The owner preferred it to the alternative offered.
- **Alternatives.** Swapping in the sit-stand supervisor desk (one display): offered, not chosen. Raising only the top and the small screens: stops at 5 cm. Letting the large screens rise under a fixed canopy: 11 cm at most. Lifting the wall's side boards whole, off the floor, with no seam invented in a photographed part: built first and rejected by the independent reviewer (boards and columns hanging in the air). A second reviewer accepted the divided boards with minor fixes.
- **Consequences.** A new build of `operator-desk@1` (same edition, new digest); scenes keep the build they were saved with until swapped. Nothing about the real desk is learned: whether it rises, how far and what rises with it stays the [first question to the site](../75-operator-desk/questions-for-the-site.md), and its answer replaces this. The joint in the side boards is invented: in the photos each board looks like one piece from the floor up, so the real wall may not rise this way. Raised by 0.45 m the canopy's upper edge stands at 2.43 m. The depth of the wall's base went from 12.5 cm to 10 cm, inside its range, so that a screen post clears the base when the top rises (listed as set by a review finding). [The desk's overview](../75-operator-desk/overview.md#raised-to-a-standing-height).

<a id="d-71"></a>
### D-71 — Dark colours lighter than photographed, and more fill in the lighting view, so a demo reads (2026-12-02)

- **Decided by / status.** The owner asked for it on 2026-12-02 ("choose slightly brighter fabric for the chairs and the sides of the control station, and for the pedestal of the rig ... raise lighting levels slightly if needed, to make it look clearer to identify things in a demo"); the coordinator chose the values by eye. In force.
- **Context.** The control-room demo opens in the lighting view, whose fill was set for the small demo room. There the task chairs, the operator desk's end screens, the rigs' upholstery and platforms read almost black, and the walls gloomy.
- **What.** Lighter colours for the task chair's fabric, shells and pads, the operator desk's end screens and the supervisor desk's modesty panel (one fabric), both desks' anthracite edges and frames, the rig's upholstery and deck, and a plinth material of its own for the rig's platform; in the lighting view 2.5 times the fill and ceiling lights a third brighter. Values on [the light in the 3D view](../50-implementation/lighting.md#brighter-for-demos-2026-12-02).
- **Reason.** Things must be recognisable at a glance in a demo; a colour is not a measurement, and the rig's and the desk's colours carry no parameter records.
- **Alternatives.** Raising only the light: lifts the floor and walls, which are already light, before the dark fabrics read. Brightening the demo scene's own ceiling intensity: only new demos would change, not the shared example scenes.
- **Consequences.** The rig's upholstery and platform and the desk's end screens are now lighter than in the photos (the photos show black and a darker blue); the asset contract's palette says so. New builds of `rig-b@1`, `operator-desk@1`, `supervisor-desk@1` and `task-chair@1` (same editions, new digests); scenes keep the build they were saved with until swapped. The people's dark clothes are unchanged.

<a id="d-72"></a>
### D-72 — The performance campaign: safety and felt speed first; append log, patch protocol and a new agent protocol dropped (2026-12-02)

- **Decided by / status.** The coordinator (an AI agent), after ten audits and a review by six fresh agents; the owner asked for the campaign and for that order ("update the plan, implement and deploy"). In force.
- **Context.** Measured on the control-room demo: every person loaded a private copy of the avatar; a first visit compiles about 50 graphics programs; the live channel sent the whole scene, 13 KB, per change; eight faults were live on the public site (a scene locked after about 157 cabling edits, viewers cut off and refused, a creation limit that one door bypassed, a server that did not start with one damaged file).
- **What.** Four releases. A: the faults, the live channel compressed against the event before, reconnecting, edits and drags that touch only what they change, the release gate. B: people share one package; old builds go. C: the retired station product goes. D: the first visit.
- **Alternatives dropped.** An append-only log for scenes (four ways to lose a scene were shown; it saved under 0.3 ms); a patch protocol on the live channel (compression gives 130 bytes a change with no new client code); one new door for agents instead of MCP (a model driving it did 7 of 12 tasks, 11 with the HTTP routes of today); batching the assets' draw calls (no frames gained here).
- **Consequences.** 10 to 20 times is reachable for a first visit on a fast line and for the bytes of the live channel, not for everything: a returning visitor opens a scene about 1.2 to 1.5 times faster.

<a id="d-73"></a>
### D-73 — From release B of the campaign on: no old releases on the server, no backward compatibility (2026-12-02)

- **Decided by / status.** The owner: "for releases b-d: we dont need any old releases on the server. always clean hous, keep it lean and efficient. no backward comp, breaking changes ok". In force from release B.
- **What.** Only the live site release stays on the server. Old asset builds go too. Asked by name, because it changes other people's scenes and cannot be undone, the owner answered "Yes, move and delete" (2026-12-02): a stored scene moves to the current build of the same edition, unused builds are deleted for good, and a scene that cannot move, or a saved assessment, keeps its build. Old formats are converted once, then the code that reads them is deleted.
- **Consequences.** Going back means deploying an older commit again. The automatic switch-back while a deploy is being checked stays. People's stored scenes must still open: the owner's words do not give those up.

<a id="d-74"></a>
### D-74 — The single-station product is deleted; its ergonomic report becomes `person.report` (2026-12-03)

- **Decided by / status.** The owner's campaign request (check for orphaned, stale code and tech debt) and [D-73](#d-73); carried out by the coordinator. In force from release C.
- **Context.** Scenes replaced the first product, one station in one page, but its server, page, commands, MCP, command line, checks and wiki pages were still in the repository, and the only report of reach and clearance for a seated person was inside it.
- **What.** `person.report` gives that report for any person of a scene: at a station, in a task chair and standing, with the station's numbers unchanged and `not_applicable` where nothing is computed. The tests that guarded the public server were ported first. Then the product went: about 8,800 lines of code and six wiki pages; the lessons, failures, decisions and log stay.
- **Consequences.** Nothing reads the old product's stored data any more; what is left of it on the host is untouched. Reading the scene format /1 and the retired room database goes with release E, once the housekeeping of release B has finished; so does release B's safety copy of the project folders (the owner's yes, 2026-12-03).

<a id="d-75"></a>
### D-75 — A first visit: one light table, a build queue, and a first look of the room (2026-12-03)

- **Decided by / status.** The coordinator, after the campaign's look review had set conditions, a designer agent with a veto had judged pictures and films, and a fresh reviewer had read the code. In force from release D.
- **Context.** On a machine that has never seen the demo the 3D view waits for about 50 shader programs. The stage stayed empty for 9.5 s and stood still for up to 3.7 s; a third desk cost 25 programs and 1.9 s, because three.js builds the number of lights into every program.
- **What.** The renderer always sees the same few lights; the others are in one table of 60 spot and 160 area places. A queue builds the programs a few at a time, people first. Until the room's own programs are there it stands in a cheaper first look, then the full look fades in over 0.6 s. People are left out of the first look and appear complete, in the pose they keep. `data-look` says when the full look is there.
- **Alternatives.** A first look for people: left out, because their vertex stage makes one as dear as a material of theirs. Dropping lights or lobes: changes the picture. WebGPU: synthetic pipelines were built about three times faster in the campaign's audit (one machine), but three.js's WebGPU renderer was not tried here, a public report has it slower on scenes with many meshes, and the light and people shaders would have to be rewritten.
- **Consequences.** Daylight costs 8 to 11 % more per frame, because its programs read the table too. Of 27 fixed views, 17 are within 1 level of the pictures from before and 10 differ in 1 to 14 pixels of 4.4 million, which the designer accepted. The light table changes three.js's own shader text, and throws when that text changes. An old page of an earlier release is offered a reload ([the live channel](../50-implementation/workspaces-projects-scenes.md#the-live-channel-and-the-public-limits)).

<a id="d-76"></a>
### D-76 — Fingers give way to a grip only while the hand moves onto or off it (2026-12-03)

- **Decided by / status.** An AI agent, on the coordinator's task "find and fix the finger drift"; a fresh designer agent with a veto passed the pictures. In the code since 2026-12-03; whether it is released is the owner's decision.
- **Context.** A person at a desk had its little fingers opened a little further at every new pose, up to 40°, by a clamp that kept out of a joystick a task chair does not have ([the little finger](../50-implementation/several-people.md#the-little-finger-that-kept-opening)).
- **What.** The clamp opens fingers only between "no grip" and "grip held". A resting hand, a holding hand and an aimed hand open nothing, and every run of the solver starts without an opening.
- **Reason.** A finger can only be in the way of a grip it is moving to or from. The result then depends on the pose, not on how often a person was posed, and the first picture no longer needs a second solve.
- **Alternatives.** Emptying the opening at every start while keeping the clamp for resting hands: no drift, but the fingers still give way to a joystick that is not there (8° in a drawn still, up to 40° in a solve with a time step of 0). A mark on task chairs alone ("no joysticks here"): keeps the clamp for hands resting at a rig, which would bend their middle finger back when the stick leans toward them. Working out the clamp's allowance from the hand instead of recording it: changes the OPERATE clip in the asset viewer, which the designer had passed.
- **Consequences.** The supervisor's little fingers are 16° less open at two joints than in release D. No measured value changes. The same stand-in joystick still pushes resting palms aside; that is a separate change, because it moves reported distances.

<a id="d-77"></a>
### D-77 — In a seat without joysticks nothing keeps a resting hand away from its place (2026-12-03)

- **Decided by / status.** The owner asked for the fix ("fix the resting palms and rig operators' fingers next"); an AI agent chose the rule; a fresh designer agent, shown both versions unlabelled, passed it and vetoed the version before (third round; a crease at the thumb's web stays). In force; the owner said yes to the release ("Yes, release", 2026-12-03).
- **Context.** The solver's stand-in joysticks, there for a person not bound to any seat, pushed the palms of people in task chairs aside ([resting palms](../50-implementation/seated-in-a-chair.md#resting-palms-2026-12-03)).
- **What.** The chair binding marks its targets `noSticks`, and the solver then skips keeping the palm and the forearm out of the grips.
- **Alternatives.** Moving the stand-in far away: the same effect by a trick, and a pointing hand starts from it. Giving a chair no grips at all: every reader of `Targets.grip` would have to allow for it.
- **Consequences.** The hands of people at desks lie where the report says. *Measured*, at most: a hand's distance from its place 45.4 mm (67 hands, all now 0), the forearm's underside above the worktop 13.4 mm, the elbow above the armrest pad 10.6 mm, the forearm's gap to the parts around 7.1 mm, the wrist 3.6°. 30 hand results go from "short" to "contact", and 3 elbows are no longer over their pad. Rigs are unchanged.

<a id="d-78"></a>
### D-78 — The handle's cross-section is in the rig's description file, and a hand keeps its place on it (2026-12-03)

- **Decided by / status.** The owner asked for the fix ("fix the resting palms and rig operators' fingers next"); an AI agent chose how; a fresh designer agent, shown both versions unlabelled, passed it in all three groups and vetoed the version before (third round). In force; the owner said yes to the release ("Yes, release", 2026-12-03).
- **Context.** Only the asset viewer knew the handle's real shape, measured from the drawn mesh; in rooms the operators' fingers stood 5 to 9 mm beside the joystick ([hands on the joysticks](../50-implementation/person-in-viewer.md#hands-on-the-joysticks-in-a-room-2026-12-03)).
- **What.** The rig's build writes the cross-section beside the profile; the solver fits the fingers on it from the hand's fixed place on the handle; a hand whose arm is too short is drawn beside the handle and the shortfall stays reported.
- **Alternatives.** Measuring the mesh in the room as well: the server has no meshes, and there would be two copies of the same shape. Letting the hand turn behind the handle, or the trunk lean, so that a small woman reaches: it would hide a real reach finding.
- **Consequences.** A new build of `rig-b@1` (same edition, new digest). Nothing measured moves with the joysticks let go.

<a id="d-79"></a>
### D-79 — Synergon and Leitbild share one component library, code and all; D-20 is replaced (2026-12-09)

- **Decided by / status.** The owner, on 2026-12-09 ("Yes, start step 0"), accepting the recommended answers of the investigation. In force; nothing of the library is built yet ([the programme](../30-plan/component-library-plan.md)).
- **Context.** The owner asked on 2026-12-08 for one foundation for components across both apps. An expert analysis, three independent proposals and a new team's critique and integration followed. The three prototypes disagreed on four basic cases of which value applies, so two separate implementations of the same rules would drift.
- **What.**
  - A component is a name with roles and values. Every value states its unit and how it is known: measured, document, photo, computed, assumed, invented, decided or unsourced.
  - Parts, ports, frames, shape and behaviour are optional files.
  - A placed part states only its differences, and the nearest statement wins.
  - Two statements at the same level that disagree are *contested*: neither is used until one says it replaces the other.
  - Nothing is filled in. An unknown value answers "unset".
  - One small package holds this, a pure model plus a reader. Its master copy lives in Leitbild's `packages/`; Synergon carries a checked copy that records the commit and digest it came from.
  - Leitbild's first use is its dispatch units.
  - The statement log of 6 December and the `records-reader` branch wait.
- **Alternatives.**
  - A shared format with two implementations: the rule twice, and a permanent comparison test.
  - A third repository: both apps still need a copy, because Leitbild's release installs only its own workspaces. It can come later.
  - "Measured beats assumed" as an automatic rule: it would have changed five of Rig B's screen sizes to the wrong model's sheet.
- **Consequences.**
  - Synergon may now use code that also lives in Leitbild, through the checked copy only.
  - Leitbild amends two platform rules and one World rule, and adds a freeze section; the commit names them.
  - Every package change lands in both repositories and must pass a shared test corpus in both.

<a id="d-80"></a>
### D-80 — Clean house in one programme, with a freeze on the old forms (2026-12-09)

- **Decided by / status.** The owner, on 2026-12-09 ("i lean to clean house", then "Yes, rewrite the plan" and "Yes, start step 0"). In force from step 0.
- **Context.** The integrated design proposed to add the library beside what exists, and to leave rooms made of parts, frozen versions and plant identity for separate yeses later. The owner prefers to pay the debt now. The risk on that side is real too: "add first" often ends with two systems for ever.
- **What.**
  - Steps 0 to 9 are one committed programme ([the programme](../30-plan/component-library-plan.md)).
  - Step 1 proves the format in both apps, through both release paths, before anything stored is converted.
  - A step starts when the one before it passes its gate, judged by an independent reviewer.
  - The owner's word is still needed for the step-1 sample pages, for the four releases that change stored data (steps 4, 5, 6 and 8) and for any failed gate.
  - From step 0 no new work may build on the forms the programme removes. The forms are listed in each app's rule book: `CLAUDE.md` here, `apps/world/AGENTS.md` in Leitbild.
- **Alternatives.**
  - Add first, with one yes per later step: cheaper if the design proves wrong, but the rewrites may never come.
  - Convert everything before the format is proven: risks converting twice.
- **Consequences.**
  - 60 to 100 agent-days in two lanes, one per app.
  - The read-only counts of step 0 are on [the programme page](../30-plan/component-library-plan.md#step-0-the-counts).
  - Received CAD and building files stay outside the programme.
  - Step 3 lifted Synergon's two step-3 freeze items (an asset named in general code; a kind decided from part names or
    an asset's name). They are now a standing rule in `CLAUDE.md`, the first held by a test. Step 5 lifted
    Synergon's last freeze item, the flat `RoomScene.instances` list ([D-81](#d-81)).

### D-81 — Rooms made of parts: one tree in the library's words, released once, old data wiped (2026-12-11)

- **Decided by / status.** The owner, 2026-12-10: "Yes, option 1" (a full recast, no backward compatibility, old data
  wiped on a separate yes), "Yes, approve" (34.5 to 50 agent-days, stop at 50) and "Yes, simplify" (undo history cleared
  when a round moves a scene to new releases); "Yes, release step 5" on 2026-12-11. Supersedes [D-65](#d-65).
- **What.**
  - **A scene is one tree of parts** (`synergon-scene/1`): the room, its walls and their doors and windows, cable trays,
    workstations holding a desk and a seat, assets, and people seated in their seat or standing. Beside the tree: the
    connections, the lock of the releases it uses, and the lighting, content and design blocks.
  - **Placement in the shared library's words:** `at {pos, turn, frame}` relative to the parent part, composed by the
    library's `compose`; sockets and connection ends by `socket` and `ends`.
  - **Absent numbers follow the rule:** a wall's thickness and an opening's height and sill are stored only when set; the
    rules are records in `runtime-scene.toml [room]`. A new door or window is placed by one rule (the middle of the
    longest free stretch, clear of corners, other openings and every door's swing) or refused with the reason.
  - **Several doors and windows,** each with its own clearance, design decision and viewing-check binding.
  - **The people order** is the tree's: seats in workstation order, then standing people. The screening reports the
    person at the first seat in that order.
  - **Undo** works on the tree. A housekeeping round that moves a scene to new releases clears its history, with a note.
  - **Packages are `synergon-project/2`;** a `/1` package is refused.
  - **The store is `scene-1`,** beside `store-facts.json`. The old `rooms` folder is wiped once, by
    `bun run deploy --wipe-old-data` on the accepted release, under a strict lock, after its own yes.
- **Reason.** One form for scenes, in both apps' words; no second system kept alive for old data in a sandbox.
- **Alternatives.** A partial recast keeping the flat list (rejected: it would be redone later). Exact undo across
  release changes (dropped as not worth its cost).
- **Consequences.** Every command and reply says `part`, and the agent guide and Skills say so. Saved runs, versions and
  scenes from before the release do not carry over.

### D-82 — The component library programme closed; the pump wear study dropped (2026-12-11)

- **Decided by / status.** The owner, 2026-12-11: "lets scrap step 9". In force.
- **What.** The programme of [D-80](#d-80) ends with step 8. Step 9, a bench study of one pump's bearing wear fed into a
  reference-plant run, is not built. The format for one particular unit and its history stays reserved.
- **Reason.** It proved a method with an invented wear rate and delivered nothing a user needs now. It is built when a real
  unit's history is to be studied.
- **Consequences.** Nothing to remove: no code or stored data was made for it. The programme spent about 11 agent-days
  on step 5 against 15 to 25 planned.

### D-83 — Facility-planning leftovers closed: the statement log and the records reader dropped (2026-12-11)

- **Decided by / status.** The owner, 2026-12-11, approving the simplest-resolution plan ("Yes, go ahead"). In force.
- **What.** The statement log of 6 December is not built, the three-team data-model choice is closed, and the
  `records-reader` branch (a reader of project records in format 4.4.2) is deleted. A copy of its commit stays in the
  local working files.
- **Reason.** The component library already records for each value who made it and on what evidence, which was the
  log's purpose ([D-80](#d-80)); the reader reads a format written before the library and would be redone.
- **Consequences.** If facility planning resumes, it starts as a new plan on the library's form, not as a resume.
