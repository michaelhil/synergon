---
title: Project log
tldr: The dated, append-only record of the project - from the owner's first request through planning, plan approval, implementation, the owner's mid-run requests, the model reviews, the viewer redesign, the usage-limit interruption and recovery, to the final fixes. Newest entries at the bottom; append, never rewrite.
status: living
updated: 2026-12-01
tags: [meta, log, history]
---

# Project log

## TL;DR

- One entry per significant event, oldest first. **Append new entries at the end**; correct an old entry only by adding a new one that says so.
- Times are **local time (CET, UTC+1)**, converted from the UTC time stamps of the project's timeline file; where no time stamp exists the entry says "time not recorded".
- 2026-11-23 is the whole history so far: about 3.5 hours of planning, then implementation from 18:15 to the reviewed model at 21:01, an interruption at about 21:03, and the final fixes by 21:51.
- Each entry links the page that has the detail.

How to add an entry: the date as a heading if it is new, then a line "**HH:MM** — what happened, why, links".
Agents finishing a piece of work add an entry here (see the [wiki conventions](README.md)).

## 2026-11-23

**Time not recorded (early afternoon; about 14:45 if the planning phase took 3.5 hours)** — The
owner's original request: check the feasibility of an open, modular workflow for modelling,
evaluating and live-testing remote-operation stations; first, a credible 3D model of one rig from
its photos; investigate and plan with a specialist agent team, including an agent taking the owner's
position and one asking "could this be simpler", then a fresh adversarial review, then present the plan
for approval. [Original request](10-request/original-request.md), [requirements](10-request/requirements.md).

**Time not recorded** — Investigation: eight specialist agents in parallel (photo evidence and
measurement, reconstruction methods, toolchain and format, decomposition and human-factors semantics,
agent process and Skill design, reuse, viewer and naming, and two hands-on trials building the same
small brief with Blender as a library and with TypeScript and three.js). 218 agent-minutes.
[Research sources](80-reference/sources.md), [options considered](20-decisions/options-considered.md).

**Time not recorded** — During the investigation the owner asked to model only "the white one with the
joysticks" (Rig B; [R-04](10-request/requirements.md)) and that the plan describe in detail how missing
data is filled, how the rig is isolated from the background, how sizes are estimated and how parts are
connected ([R-15](10-request/requirements.md) to [R-18](10-request/requirements.md)).

**Time not recorded** — Plan draft 1 (a toolkit-first plan); critiques by the owner's advocate and the
simplicity monitor; draft 2 (asset first); five fresh adversarial reviewers approved none of it (92
blocker and major findings); version 3 written against them; a closure check found 55 findings closed,
34 partly, 1 open, 2 declined with reasons. [Approved plan](30-plan/approved-plan.md#9-how-the-plan-was-made),
[F-02](60-lessons/failures-and-fixes.md#f-02) to [F-10](60-lessons/failures-and-fixes.md#f-10).

**Before 18:15** — The owner reviewed the plan: the trial model was missing the left joystick, with a
request to find out why ([F-01](60-lessons/failures-and-fixes.md#f-01)); scale figures from memory
(room 4.5 × 5.8 × 2.48 m, platform 1.5 × 1.5 m, seat 1.4 m high, head to display 1.2 m); answers:
internal test, confidentiality no concern ([D-21](20-decisions/decision-log.md#d-21)). **Plan
approved**, with the request for a full autonomous test implementation, a separate ruthless reviewer,
a complete wiki, a private GitHub repository and deployment to the owner's server
([D-22](20-decisions/decision-log.md#d-22), [deviations](30-plan/deviations.md)).

**Time not recorded** — Project name: the owner rejected the suggested names ("keep it simpler. no
german or norwegian") and chose **Synergon**; public addresses `/` for the viewer and
`/wiki` for the wiki on the owner's server ([D-23](20-decisions/decision-log.md#d-23),
[D-32](20-decisions/decision-log.md#d-32)).

**18:15** — Implementation started with three agents in parallel: infrastructure (generator, viewer,
checks, render driver, first blockout), measurement (cameras, scale closure, dimension table) and
masked photo copies for the wiki. [Agent process](40-method/agent-process.md),
[timeline](50-implementation/timeline-and-performance.md).

**Between 18:15 and 19:00** — The owner asked "why is viewer.js a js and not ts". The infrastructure
agent converted the viewer to TypeScript, bundled by Bun, sharing one pose function with the generator
([F-23](60-lessons/failures-and-fixes.md#f-23), [D-29](20-decisions/decision-log.md#d-29)).

**18:38** — Masked photos done: 11 photos, 88 masked regions, metadata removed, contact sheet and
captions in `wiki/img/photos/`.

**19:00** — First complete blockout: every component on both sides, 20 joints, 11,162 triangles, all
checks pass. [Modelling rounds](50-implementation/modeling-rounds.md#the-first-complete-blockout).

**19:03** — Measurement done: five cameras solved, scale closes within 0–2 % against purchased parts,
118 dimension records; the deck is 1.41 m front to back and the seat back top 1.28 m above the deck,
so the owner's figures conflict with the photos; the touchscreen is the 13.3-inch size.
[Measurement results](50-implementation/measurement-results.md), [D-24](20-decisions/decision-log.md#d-24),
[D-34](20-decisions/decision-log.md#d-34).

**19:05** — Round 1: three modellers in parallel (seat; pods; platform, stand and pedals), each in its
own build folder ([D-26](20-decisions/decision-log.md#d-26)).

**Before 19:21** — The owner: "in review, look at the UI. it is overcomplicated and takes a lot of
time", asking for independent interface reviews and simpler controls for a single component
([R-68](10-request/requirements.md)). Two independent interface reviews ran from about 19:21 to 19:37.
Viewer.

**Before 19:35** — The owner: "why cant i adjust the seat? the lock is confusing for users unless there
is a way to unlock" ([R-69](10-request/requirements.md), [F-25](60-lessons/failures-and-fixes.md#f-25)).
Answered in interface review A: no lock; usable sliders tagged "assumed range" with a notice
([D-31](20-decisions/decision-log.md#d-31)).

**19:38** — A separate implementer started the viewer redesign in a copy of the viewer folder
([D-30](20-decisions/decision-log.md#d-30)).

**19:46** — Round 1 assembled by the coordinator: 30,742 triangles, 68 draw primitives, 0.77 MB, all
checks pass.

**19:48–20:14** — Independent review, round 1: **not accepted** ("a credible layout carrying a few
toy-grade parts"): 28 components accepted, 9 with minor fixes, 8 rejected; three moving parts failed
when moved; whites overexposed; eye point too high. [Modelling rounds](50-implementation/modeling-rounds.md#the-round-1-verdict),
[F-18](60-lessons/failures-and-fixes.md#f-18) to [F-22](60-lessons/failures-and-fixes.md#f-22).

**20:15–20:30** — Round 2: the same three modellers resumed with the findings for their groups:
smooth upholstery, one-piece pod legs, joystick boots that flex, a monitor arm that follows the
monitor, pedals clear of the frame, three eye points, matte materials. 28,042 triangles.

**20:40–20:42** — Viewer redesign finished: 16 controls instead of 103, the model 82.8 % of the window,
a card per selected part, exposure corrected (lit whites 244–249 → 221–231 of 255). The coordinator
ran the 53 acceptance checks (all passed), checked the page by hand and swapped the new viewer in.
Viewer.

**20:43–21:01** — Independent review, round 2, by a fresh reviewer: **accepted after the listed fixes**:
41 accepted, 5 with minor fixes, 0 rejected; round-1 findings 24 closed, 3 partly, 1 open (the owner's
figures, which need a tape). Three small fixes required.
[Modelling rounds](50-implementation/modeling-rounds.md#the-round-2-verdict).

**About 20:45** — Documentation and publishing started with five agents in parallel: three wiki
writers, the publishing tools (wiki index, lint and site; documentation images; deployment script) and
the Skill author.

**About 21:03** — The model's usage limit was reached. Seven agents stopped mid-task: the three wiki
writers, the publishing-tools agent, the Skill author and the two modellers about to apply the round-3
fixes. Nothing was lost: every agent had written to files as it went.
[Timeline](50-implementation/timeline-and-performance.md#phases-in-order).

**21:32** — Recovery: the owner switched the session to another model. The coordinator confirmed that
the model on disk was byte-identical to the reviewed round-2 build, listed which pages and tools
existed, fixed a false positive of the banned-word check (a three-letter word matched by chance inside
two compressed JPEGs; image bytes are now scanned only for the never-allowed names), and launched fresh
agents with "continue from disk" briefs.

**21:35–21:51** — Round 3 by one agent: cup recess on both pods, flat-faced stand columns, lighter
black rubber and plastic, and the joint-limit rounding bug. Build `0b6d8248b63f`: 28,070 triangles,
67 draw primitives, 0.72 MB; all checks pass; 53 of 53 viewer acceptance checks. The coordinator
spot-checked the three places, as the round-2 reviewer had prescribed, and accepted them.
[Modelling rounds](50-implementation/modeling-rounds.md#round-3-the-final-fixes).

**21:50–21:57** — Deployment tool tried: a first run refused to deploy right after the check; a second
stopped at the distribution step on broken wiki links (pages still being written; nothing was
uploaded); a dry run then completed in 16.6 s; end-to-end runs against a local test server followed.
The web-server site file was validated on the production server and not yet installed.
[Deployment](50-implementation/deployment.md).

**From 21:35** — Wiki, second pass: the summary, glossary, this log, the implementation pages
(timeline and performance, measurement results, modelling rounds, viewer, tech stack) and the reference
pages for tools and for the Skill and agents were written from the run's records.
[Summary](00-overview/summary.md).

**About 22:20** — Results pages written (model card, gallery, critique, goal assessment,
next steps); the coordinator's final wiki pass filled every open marker, added failures F-29 to F-31 and
lessons L-51 to L-54; wiki lint clean (37 pages, 104 images, 0 errors). [Goal assessment](70-results/goal-assessment.md).

**About 21:55** — Final browser verification of the round-3 model by the coordinator (show/hide, the
selected-part card, the joystick pad, the address carrying the state). [Goal assessment](70-results/goal-assessment.md#pending-items).

**22:18** — Private GitHub repository created and the first commit (`5d673d1`) pushed, after checking
that nothing private, unmasked or personal was staged.

**22:20** — Web-server site for `mightwork.ai` installed on the production host, full configuration
validated, server reloaded; every other site on the host answered as before; certificate obtained.

**22:21** — First release deployed with `bun run deploy` in 24.8 s; all nine live checks passed.
Viewer and wiki published on the owner's production server.
[Deployment](50-implementation/deployment.md#production-state).

**About 22:30** — Wiki updated with the production state, committed, pushed and redeployed through the
same pipeline (second release; the script switched releases and re-checked the live site).

**About 23:10** — The owner chose automatic deployment. Set up: an unprivileged server account
`synergon-deploy` behind a forced-command gate that allows only the deploy script's commands inside
`/srv/synergon`; a new key stored as a GitHub secret; the server's host key pinned; a GitHub Actions
workflow running `bun run deploy --no-images` on every push to `main`. A manual deploy through the new
account worked (release `ac78fc6`). [D-37](20-decisions/decision-log.md#d-37),
[deployment](50-implementation/deployment.md#continuous-deployment-from-github-retired-2026-11-28).

**About 23:31** — The first automatic run refused to deploy: the check failed on the runner (favicon 404
in full Chrome; a two-minute software-rendered benchmark). Fixed and pushed.
[F-32](60-lessons/failures-and-fixes.md#f-32).

**About 23:35** — The second automatic run was refused too: Chrome did not start within 5 s on a cold
runner. Start-up limit raised to 30 s; pushed again. [F-32](60-lessons/failures-and-fixes.md#f-32).

**23:35** — The third automatic run deployed: every check passed on the runner, release
`20261123T223434Z-66c7bbd` went live in 70.1 s, all nine live checks passed, and the server's gate
allowed each of its commands. From now on every push to `main` deploys.
[Deployment](50-implementation/deployment.md#continuous-deployment-from-github-retired-2026-11-28).

## 2026-11-24

**Time not recorded** — The owner approved the platform plan, version 7, with an independent simplicity
monitor; step 1 (agent control) started. The monitor blocked the first design three times (undo of
"own" changes, a commit rule for only some pose paths, the release split); all three were changed
before building. [Platform plan](30-plan/platform-plan.md), [D-38](20-decisions/decision-log.md#d-38)
to [D-43](20-decisions/decision-log.md#d-43).

**Time not recorded** — Step 1 built by two builder agents in a separate worktree on top of the
manikin branch: the command layer, the server with its live channel, the viewer as a live client,
`bun run rig`, the operating Skill, the host's unit, Caddy route and setup script, and the deploy and
dist checks. A security review (four must-fix findings, eleven should-fix) and the monitor's checkpoint
review (the local server's Host check moved to cover every path) were answered before the merge.
Viewer,
[deployment](50-implementation/deployment.md), [checks](40-method/checks.md).

**Time not recorded** — On the host, the setup script's read-only check found port 4180 taken: the
server moved to 4190 ([D-45](20-decisions/decision-log.md#d-45)); host check H10 added the hiding of
the host's other applications to the unit. Host check H14 (300 live streams that never read) failed:
the kernel's TCP memory passed its pressure threshold.

**About 16:15** — The owner decided that the public site gets the platform without the person in the
seat until the new manikin is approved ([D-44](20-decisions/decision-log.md#d-44)). Step 1 was moved
onto `main` as the branch `platform-step1-main`, without any manikin file, datum, check, render set or
control; the engine keeps only the two extension points the live client uses. A harness bug found on
the way (the setup script's test read "the site file before the setup" from the latest commit, so it
would have failed after any commit with the new file) was fixed with a fixture.

**About 16:35** — Fix for H14: each live stream ends after 512 kB, its place held until its connection
is gone; 150 streams in all, 12 per network block ([D-46](20-decisions/decision-log.md#d-46)). H14 run
again on the host with the new bundle: passed (TCP memory at 49 % of the threshold, the server at
66 MB, other sites unaffected). Committed as `aec6272` on `platform-step1-main` (not pushed, not
merged): full check, 53 of 53 viewer checks, 14 of 14 two-browser steps and the deploy's dry run all
pass; the page loads one script of 733 kB. The setup on the host and the merge wait for the owner's yes.
[Next steps](90-next/next-steps.md#0-platform-step-1-the-rollout-and-after).

**Later the same day** — This wiki pass for the platform: the new [platform plan](30-plan/platform-plan.md)
page, decisions D-38 to D-46, and the viewer, deployment, tech stack, checks, tools, skills, next steps
and summary pages.

**16:17 (the Caddy change; the rest within the hour before and after)** — The host setup, with the
owner's yes, which the entries above leave out: `setup-server.sh --check` twice (the first stopped at
the taken port, the second passed every host check), then `--apply` (the system user and data folder,
Bun 1.4.0 with a matching checksum, the Caddy route installed with a backup while every other site on
the host answered as before, the unit installed and retrying every 2 s), then `--probe` (passed: Bun
serves on loopback under the unit's hardening, sees only Synergon's folders, cannot reach the internet),
then the load test H14 (failed once, passed after the fix noted above). The service now waits for the
first release that contains the server.
[The server and its host setup](50-implementation/server-and-host-setup.md#order-of-the-first-rollout).

**Later the same day** — The simplicity monitor's review before the merge: approved with changes. The
wiki still said the setup was waiting for the owner's yes; corrected on the deployment, viewer, summary,
plan and next-steps pages, and the server's part of the deployment page became a page of its own. The
unit no longer names other programs on the host: `/var/lib` is hidden whole except Synergon's data
folder, like `/srv` and `/opt`, and the probe checks all three (the changed unit is installed and
probed again before the merge). A stream that reaches its byte budget now ends with an `end` event, on
which the page reconnects at once instead of after a second. What remains: the merge and push with the
owner's yes, the check on the host after the deploy, the ten-minute idle test and the two-browser test
on the live site. [Next steps](90-next/next-steps.md#0-platform-step-1-the-rollout-and-after).

**About 17:06** — The owner said yes to the merge; `main` was pushed with platform step 1. The automatic
deploy refused it in its own check, before anything was uploaded; the live site stayed as it was. Two
causes, both only visible on a fresh checkout on Linux: the new command and server tests ran before the
build, so the built model they read did not exist yet; and the setup script's test harness used two
commands in their macOS form (`stat -f`, `sed -i ''`), so 11 of its 74 cases failed on the Ubuntu runner.
Fixed: those tests run after the build; the harness uses forms that work on both systems and prints the
end of a failed run's output; the rollback test's stand-in for `mv -T` no longer assumes macOS. Proved in
a fresh clone without a build, and with stand-ins for GNU `stat` and `sed` that reproduced exactly the 11
failures before the fix. [Checks](40-method/checks.md).

**About 17:30** — The second push (`ff90f30`) deployed: platform step 1 is live. `api/health` on
mightwork.ai reports the deployed revision; on the host the server's code answers 404 in seven
spellings (H12), the unit's exposure score is 1.4 with its limits in effect (H8) and the service is
active. The ten-minute idle test through Caddy was started.

**About 17:40** — The two-browser check on the live site, with the new `tools/live-site-check.ts`:
passed (nine lines ok, 4.4 s). A 1° turn of the monitor from the command line appeared in both pages
with the line "Claude Code · 5145 — Monitor: turn 1° right"; Undo on one page put it back in both; a
5 mm slider move in one page appeared in the other, and `history.undo` of its version put it back; a
view command reached only the named page; nothing was logged; the public scene's pose was the same
before and after (versions 0 to 4). [The server and its host
setup](50-implementation/server-and-host-setup.md#order-of-the-first-rollout).

**Evening** — The owner asked why one request ("make the backrest straight") took so long and for "a very
significant re-engineering" of agent control. Measured: six agent turns and about 30 kB read for one number;
the server answered each command in 0.3 s. A proposal (intent commands, MCP served by the server, a
generated catalogue of what each adjustment means, pictures, a smaller Skill, an agent benchmark) was written,
and the owner said "do the work here, push and deploy" ([D-47](20-decisions/decision-log.md#d-47)). Built on
the branch `agent-v2` from `platform-step1-main`: `shared/commands/intent.ts`, `server/mcp.ts`, `api/picture`,
the page's `look` and pictures, `.mcp.json`, the Skill v2, `tools/agent-docs.ts` and `tools/agent-eval.ts`
([D-48](20-decisions/decision-log.md#d-48) to [D-52](20-decisions/decision-log.md#d-52)). Tried by hand
through MCP against a local server with a real page: one `look {"view": "operator", "picture": true}` came
back with a 41 kB picture of the operator's view. The benchmark could not run: the Claude Code command line on
this machine is not signed in. [Platform plan](30-plan/platform-plan.md#step-15-agent-interface-v2-2026-11-24),
agent interface.

**Later** — An independent security review of the v2 diff (before any push): one must-fix, JSON-RPC
batches (a 60 kB request of 1,276 `tools/list` calls answered with 8.5 MB, counted as one request), and
four should-fixes: table lookups by names such as "constructor" ended in a 500; the content-type check
took `text/plain;x=application/json`, and locally any localhost page could post; one stranger could hold
all 20 picture slots; a viewer code was kept before it was checked. All fixed with tests
(`server/mcp.test.ts`), and from its notes: request names ending in `-<number>` are reserved for the
server, `state` no longer shows names that callers chose, and the command line writes a picture into a
fresh private folder. Kept as it is: `.mcp.json` loads the public sandbox's tools in every session of
this repository (the owner's request for fast agent control; what they return is now server-made text,
numbers and pictures from the browser the owner names).

**About 19:30** — The first push of v2 (`45c6122`) was refused by the deploy's own check before any upload: a
step-1 test expected the command list to hold exactly the eight step-1 commands, and on the Linux runner the
intent tests ran first in the same process and had registered five more (on the laptop the files ran in the
other order). The test now checks the step-1 commands among the listed ones; both orders pass.

**About 19:36** — The second push (`5e00724`) deployed: agent interface v2 is live. On mightwork.ai the MCP
endpoint answers `initialize` with the public-sandbox instructions (3,566 characters) and lists the five tools;
`state`, the refusals (no code, a foreign origin, GET, an unasked picture) behave as tested. Against a real
browser on the live site: `look {"view": "operator", "picture": true}` with its code came back with a 48 kB picture
of the operator's view (with the page's "assumed ranges" band), the code was remembered for the next `look`, and
`adjust` of the monitor's turn by 1° and `undo` of its request left the scene as found. The two-browser check of
step 1 (`tools/live-site-check.ts`) passed again, nine lines ok.

**About 20:00** — The owner asked what the browser could show about an agent's requests, "for inspectability"
and with timing, as in Leitbild but simpler. A survey of Leitbild's inspector (stored turns and model calls,
tabs, swim lanes, costs) gave the shape to keep: one list per run, each call with its offset, duration and outcome,
the request and the result on demand, fed live and kept in memory. Built ([D-53](20-decisions/decision-log.md#d-53)):
`server/trace.ts` (a record per request, the event `trace`, `api/trace`), the activity line with its line of times
and Trace, `viewer/src/trace.ts` (the list), tests in `server/trace.test.ts`. Tried in a real page: a run of an
agent shows "connect, state, adjust, look, measure" with "2.2 s on the agent's side" between calls and 1–2 ms on the
server's; a look with a picture shows how long the page took to draw and pack it (about 0.6 s in the in-app browser).

**About 20:30** — An agent run on the live site, watched by the owner in their own browser: "in my viewer i
couldn't see a change in eye point". Cause: the operator's-eye view placed the camera at the eye point as
photographed, read once from the description file, while `measure` used the eye point moved with the seat (79.6 cm
to the screen with the seat 10 cm forward and 4 cm up, against 89 cm as photographed). Fixed in the viewer: the
camera now sits on the current median eye point and aims at the current screen, and rides with the eye when the seat
moves while the view is on. Checked in headless Chromium: as photographed exactly on `D_eye_median`, with the seat
10 cm forward and 4 cm up 10 and 4 cm off it, following +5 cm of slide and −2 cm of height, unmoved by the monitor;
53 of 53 viewer checks. Still open: the eye points do not follow the backrest's recline
(viewer). Also seen: view commands go only to the browser whose code
they name, so the owner's own browser does not follow an agent's `look` unless the agent has its code.

**About 20:40** — The owner asked to position the camera anywhere, including "show me at eye height of a 180cm
person", and to see it in their own browser ([D-54](20-decisions/decision-log.md#d-54)). Built: `look` with `eye`
and `camera`, the viewer's operator view at any sitting eye height (along the line of the model's eye points, riding
with the seat), the link parameter `eye=`, and **Follow** on the activity line (`POST api/follow`). A new assumed
parameter `seat.eye_height_per_stature` (0.455) turns a stature into a sitting eye height. Tried in a real page:
the 195 cm person's view sits 12.2 cm above the median eye; a camera 1.4 m behind, 0.9 m left and 1.3 m above the
seat looks at the monitor; Follow switches to "Following". 80 command and server tests, 53 of 53 viewer checks.


**About 20:50** — Deployed (`18e7e05`) and tried on the live site with the browser pane as the owner's browser: a
`look {"eye": {"stature_cm": 180}}` without a code was refused with `needs_viewer` and showed on the activity line
with Follow; after Follow the same request reached that browser (link `view=operator&eye=0.819`) and its picture
came back marked as from a following browser. A camera "looking at Seat" aimed at the seat's mount point on the
deck, so the picture showed mostly floor: a part named as a camera point now means its middle (the box around it
and its parts, moved with its frame).

**About 21:20** — The owner proposed a consent dialog when an agent asks for a view, with the choice stored
([D-55](20-decisions/decision-log.md#d-55)). Built: the server puts such a view to every open page as a question
(4 a minute per agent), the page shows an amber question with Allow, Always allow and No, and More → Shared scene
holds the stored choice. Tried against a local server in public mode: the question named the agent and the 180 cm
view and left the view alone; Allow showed it and the agent's next view came straight in; with Always allow a third
agent's camera view and its picture came in without a question. 36 server tests, 53 of 53 viewer checks.


## 2026-11-25

**03:50** — Wiki: new page on the manikin approaches, written from the avatar team's research and reviews of
2026-11-24 and 2026-11-25: the problem, every library weighed (commercial ones, MetaHuman included, referenced and
linked only; open ones with licence, contents, fit for ergonomics and for a web viewer; SMPL, SMPL-X and MANO
excluded by licence), what was chosen and why, recommendations, and the current state (the abstract style passed
the designer at level 3, the Unreal-mannequin class, not MetaHuman quality; the dressed style vetoed). One picture
of the raw open base mesh, rendered by the project; pictures of the manikin itself are placeholders until the owner
approves showing it. The avatar work of those two days has no log entries of its own yet.
[Manikin approaches](40-method/manikin-approaches.md).

**07:40** — Manikin: the dressed operator style passed the designer's review (after four vetoes; level 4 minus at
1.5–4 m, level 3 for the head at 1.2 m, one level under MetaHuman at working distance), joining the abstract clay
figure, which passed earlier. Final frame rate on the project laptop at a load average of 17–18 (macOS indexing,
nothing of the project's running), ruled by the owner to be the machine's quiet state: median 66 and 63 frames per
second for the dressed man and woman, 90 for the clay figure, slowest runs 53, 54 and 64. The owner closed the shoe
work as detailed enough. The manikin stays in the lab viewer and off the public site until the owner approves it.
[Manikin approaches](40-method/manikin-approaches.md).

**08:50** — Manikin v1, rig binding (MV-rig): Rig B gained seven empty reference points the seated person needs
(`D_seat_front`, `D_backrest_ref`, `D_armrest_L/R`, `D_grip_axis_L/R`, `D_heel_rest`) and three grip records derived
from its own grip shape (`pods.grip_centre`, `grip_axis_rp`, `grip_radius`); the rebuilt GLB's geometry is byte-identical,
and every check passes. `viewer/src/person/rig-binding.ts` turns the rig's points, as posed, into the seated operator's
targets, the seat and backrest contact surfaces and a report; its own numbers are in
`assets/manikin/params/runtime-rig.toml`. Seven tests (no browser) show the targets following every adjustment, no
NaN at any joint's limit, and the seated eye survey-true to under 1 mm. Findings for three people at the photographed
pose: the 0.47 m seat reaches beyond the short woman's knee crease and her feet fall 117 mm short of the pedals; the
tall heavy man's hips meet the armrest pods; all grips within reach; the monitor's top edge 96 to 235 mm above the eyes.
[Three people in Rig B](70-results/people-in-rig-b.md).

**Time not recorded (2026-11-25, forenoon)** — Manikin v1, phase 2 core (MV-core, branch `manikin-v1`): the lab's manikin code ported
into `viewer/src/person/` (loader, shape bake, drivers, dual-quaternion skinning, eyes, cloth pose, seat contact on the real cushion's
profile, styles, wardrobe, tones, the seated-operator solver), loaded as its own script after the rig is ready; every shader change
confined to the person's materials (the rig's 16 standard pictures identical to `main`'s, 0 px); idle motion only in a live view at 30
frames a second; 445 run-time numbers in `assets/manikin/params/runtime-person.toml`; new checks C-85, the `person` check, T10b, T44b.
[The person in the viewer](50-implementation/person-in-viewer.md).

**10:40** — Manikin v1, packing (MP): the designer-passed packages brought from the lab into `assets/manikin/`, compressed:
the dressed operator per sex with its three skin tones as texture sets on one geometry (`operator-m`, `operator-f`), the
clay figure per sex (`clay-m`, `clay-f`), the motion clips once per sex (`clips/`), the fabric weave maps once
(`shared/`); 37 MB in 116 files against about 360 MB of lab packages. The first person (dressed man, light tone)
downloads 9.33 MB as the server sends it, shape data included (the lab's: 33 MB); the dressed woman 9.66 MB, the clay
figures 5.2 MB, another tone 0.7 MB; GPU textures 42 and 44 MB per outfit (lab 106 and 113). Meshopt geometry with the
lab's data types kept, KTX2 textures, shape files re-quantised (0.02 mm body, 0.04 mm garments) and meshopt-encoded.
The designer's key shots C1, B1, F1, F5 rendered by the lab's own packet renderer from the lab packages and from the
packed copy: mean difference 0.1 to 0.7 of 255 for the dressed operator (PSNR 43 to 55 dB; 99.9 % of pixels within
18 of 255), 0.003 to 0.03 for the clay figure; nothing visible side by side at 1:1 (two renders of the lab package
are byte-identical, so every difference is the compression's). One first choice was visibly wrong and was changed:
ETC1S on the props' occlusion-roughness-metal maps turned the headset's rails bright (now UASTC). The lab's copy of the clay style inside the dressed packages is left out: the clay figure is its own package.
Provenance per package (`PROVENANCE.json`), `assets/manikin/CREDITS.md` (the CC-BY shirt and trousers, CMU terms),
the README's licence section, the lab's build code in `tools/manikin-build/` (Mac only), the asset contract's new
section 14, and `tools/manikin-check.ts` in `bun run check` (checksums instead of a rebuild, budgets, validator,
licences, banned names in every file, no symlinks). Tools: glTF-Transform 4.5.1, meshoptimizer 1.1.1 (in
`tools/manikin-build/`'s own `package.json`, not the root's, so the deploy never installs them), KTX-Software 4.4.2 toktx
unpacked into `work/tools/ktx/` without installing.
[Asset contract](40-method/asset-contract.md#14-character-assets-the-manikin).

**Time not recorded (2026-11-25, later)** — Person module adapted to MP's final packages (tones with their glTF factors, per-sex fold maps,
renumbered vertices) and extended for the panel, the commands and the review renderer: sex swap keeping tone, wardrobe and pose; clips on
demand (relaxed stand, walk); place, anchor, pick, definition and a change event. [The person in the viewer](50-implementation/person-in-viewer.md).


**Time not recorded (2026-11-25, later)** — Manikin v1, phase 3: the person's commands (MC).
- **Commands.** `person.set` (preset P5 woman, P50 man, P95 man, or a package preset; sex, style, tone, glasses, headset, body controls by id; the cap is always worn), `person.pose` (operating, relaxed stand, the pose library) and `person.clear`. They have the pose commands' conventions: validation, the stale check with the person as one key, undo by version and by request, the server-made author, the live channel.
- **Agents.** One MCP tool, `person`, and `measure {"person": ...}`. The MCP instructions got one rule line: 4,079 of 4,096 characters on the public sandbox.
- **Queries.** `person.report` gives eye (both eyes), sight lines with a gaze cone (`assets/manikin/params/runtime-queries.toml`), reach and clearances. The server computes them without a browser: it reads the packages' manifests and the GLBs' skeletons and runs the person's own solver and the rig binding. For the three presets the numbers agree with [Three people in Rig B](70-results/people-in-rig-b.md).
- **Format.** The scene format holds the person; scene data from before is converted with its history.
- **look's eye.** With a person seated, the operator's view and a stature use the person's solved eye (`eye_point`, carried in `D_eye_median`'s frame on the page). The stature ratio is the fallback.
- **Tests.** New tests in `shared/commands/person.test.ts`, `server/server.test.ts` and `server/mcp.test.ts`. `tools/live-accept.ts` step 10 compares the server's eye with the page's drawn eye (3 mm). Six person cases were added to the agent benchmark.

The person's commands.

**Time not recorded (2026-11-25, later)** — Manikin v1, phase 5 (MPK): `tools/person-packet.ts` renders the designer's shot list in
the product viewer with the real rig and the product's light (one frozen viewer build per run, no shared scene), the same ids, persons,
azimuths, distances and lenses; seated shots on the rig binding, standing shots beside the rig with the figure turned; line-ups as
series; product views (default, operator's eye, front, left); passes dressed, clay and tones; `manifest.json`, `metrics.json`
(penetration from a CPU read-back of the person's vertices against the rig's triangles, hands on the real levers, shoes on the pedals,
eye against the survey, the binding's findings, frame time per set) and a `--self-test`. First quick packet (50 images, 13 sheets):
the operator's eye view puts the camera inside the person's head; the hand skin lies 8 to 11 mm inside the real levers for every
person; the short woman's legs end 117 mm short of the pedals at the rig's neutral seat; the tall heavy man's left thigh is 7 mm
into the left pod; a standing person's eyes keep the seated gaze point; a still could depend on the shot before through the seat
contact's sink map. Packets in the main checkout's `work/manikin-v1-packets/` (not committed).
[The person in the viewer](50-implementation/person-in-viewer.md#the-designers-packet-in-the-product-phase-5).
- **Later the same day.**
  - The percentile presets are now the package's own (Small woman (stature P5), Median man, Tall man (stature P95)) with their exact values, and the default person is the Median man. The lab's tall heavy test body stays reachable as `M95H`.
  - The page fills a control that a body leaves out with the package's default.
  - With `person=off` the page leaves the person alone.
  - An undo stack works: a change and its undo cancel in the stale check.

**About 1 h 45 min (2026-11-25, later)** — Manikin v1, phase 4: the person panel (MU).
- **Panel.** A click on the person, or on its new row at the end of the parts list, opens it in the part card's place, in the same style. It holds three presets (Short woman P5, Median man P50, Tall man P95), sex, stature and weight, the 36 survey measures under "More measurements" (in SD, with the size that results), Dressed operator or Clay figure, skin tone, glasses and headset. It has Undo and "Back to <preset>".
- **Shared.** Each change is shown at once and recorded as `person.set` through live.ts's sender. A slider drag is one change, and Undo is `history.undo` of the page's group. Without a server the page keeps its own undo list.
- **Selection.** The person gets the faint selection line, through the engine's new `outlineExtra`. `interact.ts` asks `hooks.click` before picking the rig. While the pointer rests on the person, the tip names it.
- **Credits.** While the dressed operator is shown, a line for the CC BY shirt and trousers stays at the bottom left of the view and goes into saved pictures. More, Credits shows `assets/manikin/CREDITS.md`.
- **Keyboard and screens.** Keyboard and screen-reader names work, and on a phone the panel is a bottom sheet.
- **Cost.** 26 kB in the person's script, which loads after the page is ready. The scripts before ready are 764 of 800 kB (T10).
- **Checks.** T60 to T67 and T46p in `tools/ui-accept.ts`. Every page now waits for the person before its test, and `find` avoids pixels behind the person. T46 runs with `person=off`. T46p gives the frame rate with the person shown, at 1600 × 1000, next to the load average: 61 and 60 fps at load 4.4. 65 of 65 passed then.
- **Undo.** Since MC's change, a change and its undo cancel each other in the scene, so Undo after Undo is plain `history.undo`.
- **Presets.** Agreed through the coordinator: they are the package's own, with exact values, in the panel and in the commands.

The person panel.

**12:50** — Manikin v1, rig binding (MV-rig): clearances for every body. A preset or slider body that is not a baked
person had no collision capsules; `tools/person-capsules.ts` now fits the lab's own capsule measurement on the clay
bodies linearly in the shape weights, and `viewer/src/person/body-fit.ts` gives trunk, thigh, shin and forearm capsules
for any body (against the ten baked fits: thighs within 4.8 mm, arms 3.1, heel 0.1; trunk sections half within 3.7 mm,
up to 18 mm where later helper joints hold the skin). The P95 man preset (1.870 m, 96.6 kg) meets the pod shells by
16–17 mm. The hands get the real lever's radius along its axis (`grip.profile`, from the rig's own lever geometry, within
1 mm of the mesh). [Three people in Rig B](70-results/people-in-rig-b.md).
  - Clearances for every body: the server passes the package manifest and the shape weights to the binding, which derives capsules for bodies that are not baked persons. (The rig's generator code is not in the server bundle: the binding reads the pods' shapes from the rig's description file.)

**13:40** — Manikin v1, rig binding (MV-rig): the grip centre moved from the slim neck (where the solver had closed the
fist, 8–20 mm into the real lever) to the middle of the handle section a hand wraps (`pods.grip_centre`, `grip_axis_rp`,
`grip_radius`, new `grip_hold_span`, all derived from the grip's shape records). The lever's radius along the handle axis
is now written by the rig's build into the description file (a datum's `profile` in the spec, on `D_grip_axis_L/R`), so
the viewer and the server read it as data; the binding no longer imports generator code. Geometry byte-identical.

**14:40** — Manikin v1, rig binding (MV-rig): the pods' inner sides are contact surfaces. Two more empty points,
`D_pod_inner_L/R`, on the trays' inner edges; the build writes how far each pod shell stands out toward the seat along the
pod and over which height (a datum's `surface` in the spec), and the binding hands them to the contact layer as `pod_L`,
`pod_R` beside the seat and the backrest, so a wide thigh presses against the pod instead of passing through it. The
clash figures stay in the report. Geometry byte-identical.

**14:55** — Manikin v1, review packet tool (MPK): where the real rig hides what a designer's camera is meant to show
(F6 inside the monitor stand, F7's lap, F8's neck, F9's feet, I5's reach), `tools/person-packet.ts` now measures the
subject through the rig and takes the nearest clear camera (a few degrees, or tens of centimetres nearer) or hides only
the parts in front of the subject for that shot, says so in the caption and keeps both cameras with the reason in
`manifest.json` (`camera_fit`). Hand shots aim at the palm centre (`anchor("hand_centre_L|R")`). D1, E16 and E17 were
off-frame because the viewer's orbit keeps its look-at point within ±1.5 m; the tool now moves the look-at point along
the same line of sight into that box. [The person in the viewer](50-implementation/person-in-viewer.md).

**15:01** — MV-core, after MPK's full packet (full-01): standing soles were still 6–9 mm under the floor in A_POSE in both styles
because the joint rule keeps the ankle at its rest height while A_POSE rolls the foot onto its sole's edge (the old T10h tried only
feet-flat poses); a standing body now also puts its lowest skinned sole point on the floor. `place()` puts the soles on what is
under the spot, the deck top over the platform and `D_floor` elsewhere, so figures beside the rig no longer float 200 mm up. The
pods' inner sides from the rig binding are hard shells in the contact, and the seat's roll of displaced tissue stops at them (it had
pushed even the median man's thighs 9 mm into the pods): M50_HEAVY 12.5 → 0.7 mm, M95H 9.5 → 2.5 mm, measured as drawn
(`viewer.person.shells()`). `anchor("hand_centre_L|R")` added. T10h extended, T10j new; the rig's 16 pictures still differ from
`main` by 0 px. [The person in the viewer](50-implementation/person-in-viewer.md), [checks](40-method/checks.md).

**16:00** — MV-core, the designer's REVIEW-11 (conditional pass for the owner's preview). The "web across the men's lap" in the
operator's own view was the person's own nose and cheeks cut by the near plane, not the seat's roll (it stayed with every contact
term off) and not the groin: the person is no longer drawn within 0.15 m of its own eyes in that view. The iris now follows the
skin tone (the eye kept its first tone's iris colours). The fingers lie on the handle's measured cross-section: the rig's profile
is the largest radius at each height, 10 mm more than the handle's front, so the fingers had wrapped air; the index rests on the
handle within 1 mm. A person-only look: a soft key from the camera side, crease shading baked per vertex, 10 % less skin saturation,
seen by the person's materials only (`viewer.person.look(on)`). Re-rendered: `work/manikin-v1-packets/full-03`.
[The person in the viewer](50-implementation/person-in-viewer.md#fixes-from-the-designers-review-11-2026-11-25).

**Time not recorded (2026-11-25, evening)** — Person panel: T62 failed at the branch head, for two reasons.
- **Pick.** After `viewer.person.set` the person's skeleton stands in its rest pose until the next drawn frame, for 20 to 40 ms, and live.ts re-applies the shared person about 150 ms after the page is ready. A pick or `anchor` in that gap finds a standing person, so the test clicked above the seated head. The panel now draws that frame before it picks.
- **Records.** Two quick changes in a row could have the second refused as stale, because the page's first change had not yet come back over the live channel. The panel now records its changes one at a time, each based on its own last recorded version too.

The person panel.

## 2026-11-25 (later)

**Time not recorded** — The project is named Synergon: a new name, a subdomain of its own (`synergon.mightwork.ai`, live from the first Synergon release) and the wiki at `synergon.mightwork.ai/wiki`. Every current file, address, format identifier and setting was renamed; the old modelling "workspace" is now a "build folder", and "workspace" means the shared, public workspaces being built. [D-56](20-decisions/decision-log.md#d-56).

**Time not recorded** — Workspaces, built and tested on this machine, not yet on the public site ([D-57](20-decisions/decision-log.md#d-57)). The server keeps many shared scenes instead of one: an index in `workspaces.sqlite` and one folder per workspace, each with its own history, undo, live view, activity line, Follow, consent and agent address; a deleted one is moved aside, never removed by the server; idle ones are dropped from memory after 10 minutes; creation is rate-limited on the public site (workspaces on the server). The page: a landing at `/` that loads no 3D code, the viewer at `/workspaces/<id>` with a workspace menu in its top bar, and a Manage page (the viewer). An independent design review ruled the first landing "a form, not a product"; it now opens with a sentence on what Synergon is for and a still picture of the rig with the seated person. The deploy's live check now lists the workspaces and opens one workspace's live stream; the rollback test's stand-in server answers both.

**Time not recorded (evening)** — Synergon is live at <https://synergon.mightwork.ai/>, with the wiki at `/wiki/`, workspaces and the manikin. The move ran as one batch on the owner's yes. GitHub's runner checked the branch first (a new check-only workflow, `check.yml`) and found three things the development machine did not: the live test ran past its time limit while each page loaded the person in software rendering, the build's own browser check read the landing before its list had come, and two time limits were tight. On the host: the new account, gate, service (port 4191), Caddy site and certificate, with the host-only setting that hides the other applications' settings. The earlier shared scene was converted (version 51, 51 changes, the default person added) and placed as the workspace "Playground" (`/workspaces/a850cb15-6246-4ce4-b8e5-7055d4650ab2`) before the first release: `998bd07` from this machine, then `2f12241` from GitHub once `main` took the branch. On the live site the two-browser check and the ten-minute idle test passed; the check first found that the command line got no workspace (Bun does not pass on a variable set after the start), a timing race in reading the activity line, and a page statement on what is stored that still said "only the pose" and "no names" (it now names the workspace's name and the person). Then the earlier address was retired: everything of the old layout archived on the owner's machine, `mightwork.ai` answering 404 for every address, the old service, deploy account, gate, folders, setting and test files removed from the host, the old GitHub secret deleted, the environment `production` limited to `main`, and the repository renamed `michaelhil/synergon`. [Deployment](50-implementation/deployment.md), [D-56](20-decisions/decision-log.md#d-56), [D-57](20-decisions/decision-log.md#d-57).


**Time not recorded** — Added seated gaze, pointing, touch, resting hands and named foot positions on the `person-aims` branch. Existing workspaces retain their format. The shared solver follows the moved rig, and the command reports gaze alignment and gaps when the hand falls short. The three body presets were rendered from the right side of the rig and from the operator's eye. [D-58](20-decisions/decision-log.md#d-58), the person's commands.

**Time not recorded** — Reworked the viewer around direct selection. The left panel holds the workspace selector, Components, controls for the selected component or person, and utility icons. Components starts closed. The panel snaps shut when dragged left and reopens when a component or person is selected in the view. The same panel is a drawer on narrow screens. Camera presets, the operator’s eye and reset sit over the lower-right corner. The cards focus on adjustments and can pop out over the view on desktop. The eyes in Components handle visibility, and the rig’s keyboard shortcuts and double-click still work. Agent connection and request tools live under Settings. The viewer, the person panel.

**Time not recorded** — Component clicks open movable controls when the workspace panel is closed. Shift-click opens another controls card. Routine activity and request history open from Trace in the workspace footer. The viewer.

**Time not recorded** — Overlapping controls cards retain their order as focus moves and cards close. On phones, shared-scene prompts keep their full width and floating cards open below them. The viewer.

## 2026-11-26

**00:38** — The homepage now identifies the shared operator station and links directly to the agent guide and workspace directory before JavaScript runs. Agents can start with the homepage alone, resolve a workspace by name and discover its controls over HTTP. A fresh agent starting at an isolated homepage asked which of three workspaces to use, then set the operator’s grip and gaze and measured the distance to the screen. [Remote commands](80-reference/remote-commands.md).

**00:48** — A second homepage-only trial found “Michael”, set a female avatar and verified her gaze at the small screen. Asking for her own left foot exposed an erroneous foot-to-pedal match. Target resolution now distinguishes a component's name from its association tags. The agent guide explains shared and per-viewer state and links to the data model and eligible seated targets.

**06:55** — The homepage and agent guide describe Synergon’s purpose as the layout, design and evaluation of work environments and identify the remote operator’s station as its first example. [Product overview](00-overview/summary.md).

## 2026-11-26 · Multi-asset room editor for local trial

The local editor opens a saved room, places independent copies of stations and displays, and exposes the same qualified scene operations to the UI, HTTP, MCP and CLI. The furnished trial and empty workspace creation use a fresh room store. [Room layout and agent interfaces](50-implementation/room-layout.md)

## 2026-11-26 · Portable projects and room camera tools

Local projects now hold named scenes, recovery versions, Markdown notes and saved assessments. Embedded, linked and mixed packages use exact release pins. A clean installation can restore a measured layout and replay its saved run offline. Room workspaces also offer a measured operator's-eye camera, pictures, shareable views and a recorded edit trace. [Portable room projects](50-implementation/portable-projects.md) and [Room camera and workspace tools](50-implementation/room-layout.md#camera-and-workspace-tools)


## 2026-11-26 · Integrated room workspaces and assessment

The public room editor combines placement, direct component picking and operator controls in one panel. An independent interaction review caught avatar picks passing through to the seat and a grouped reset that failed to reopen. Room editing, offline project transfer, assessment replay and preservation of existing single-station workspaces were exercised on disposable installations. [Room layout](50-implementation/room-layout.md) · [Assessment criteria](85-standards/workstation-screening.md) · [Public deployment](50-implementation/deployment.md)


Room sliders and direction pads now move geometry during a drag and record one shared edit at release. The view heading switches between the full room and one placed asset. Asset names and plan feature captions start hidden and can be enabled in Settings. [Working on one asset](50-implementation/room-layout.md#focus-on-one-asset)


A homepage-only agent found the two placed stations, edited the seat on one, and placed a third parallel rig on a disposable installation. Scoped discovery now returns joint directions in room coordinates, current values, the release's coordinate convention and placed footprint corners. [Remote asset placement and adjustment](50-implementation/room-layout.md#place-or-adjust-an-asset-remotely)

**15:54** — Added compact sliders with editable values to the [room inspector](50-implementation/room-layout.md). Dragging previews the change, and Return or moving focus saves a typed value.

**16:21** — Cancelling a stature drag restores the seated operator even when the viewer is still updating the avatar. The room control check exercises that timing explicitly.

## 2026-11-27 · Operator desk: a wiki section for the site's collaborators

A new section, [Operator desk](75-operator-desk/overview.md), explains the second object built with the modelling method to people outside the project: the verdict on feasibility in three parts, [the steps with their intermediate pictures](75-operator-desk/how-it-was-done.md), [how each size is known and how the phone's measuring app did](75-operator-desk/measurements-and-accuracy.md), [what three reviews and two audits found and what changed in the method](75-operator-desk/review-and-lessons.md), a [photo guide](75-operator-desk/photo-guide.md) with the 15 images the result rests on, and [three questions and ten tape readings for the site](75-operator-desk/questions-for-the-site.md). Sizes are stated as unverified throughout. The 17 published photographs are masked copies (screens filled, labels and logos covered, surroundings cropped, key lettering blurred, no metadata) under `img/operator-desk/photos/`; the masks stay private and the tool that applies them is a working file outside the published tree. Model pictures are renders under `img/operator-desk/`. One pointer was added to [Next steps](90-next/next-steps.md#3-the-skill-on-a-second-different-object) and one row to the layout table of [How this wiki works](README.md).

## 2026-11-27 · Homepage story and simpler workspace switching

The homepage now has a carousel of five captioned screenshots that tells the story from photos to a measured model, a seated operator, a room and an assessment, and an **Open a workspace** list of the existing workspaces in place of the link to the management page. In a room, the workspace menu lists every workspace instead of offering a directory page, and one **2D / 3D** switch in the view controls replaces the Plan and 3D buttons in the panel ([room editor](50-implementation/room-layout.md)). An independent UX review led to a clearer selected state on the switch, a visible step marker on phones and tighter crops of two slides.


## 2026-11-27 · Homepage: AI control and wiki slides, a top bar

The carousel has two more slides: an agent adjusting Station A through the workspace's agent address, with the Activity list showing each change, and the wiki. Each links on (agent guide, wiki). **Open a workspace** moved into a new bar at the top of the homepage, with **Wiki** at its right. Both agent guides (`/llms.txt` for rooms and the station guide) now open by saying they are written for AI agents acting on a user's requests, with examples. The local server now opens `/wiki/` itself (it answered "Invalid page" before).

## 2026-11-27 · How-to: working with Synergon through an AI agent

New page [How to work with Synergon through an AI agent](80-reference/agent-how-to.md): seven steps with screenshots and example requests for Claude Code or Codex, including what the Agent guide is and how to point an agent at it, the optional MCP connection, watching changes in Activity, and undo. The homepage's AI control slide now links only to this page.

## 2026-11-27 · Workspace → Project → Scene; the single-station product retired

The owner asked for one hierarchy, Workspace → Project → Scene, with a Workspaces menu that cascades to projects and scenes, a furnished scene in one click for new users, and everything deprecated removed. A design draft was reviewed by an independent UX reviewer and a "could this be simpler" monitor; their recommendations were merged into binding decisions ([D-60](20-decisions/decision-log.md#d-60)). What changed:

- **One store and one API on both installations.** Workspaces are listed in `projects/workspaces.json`; projects name their workspace; scenes live in project folders. The retired room database is migrated once at start (the oldest "Control room" becomes the example in "Examples"; the others go to "Earlier layouts"; on the public site into an unlisted workspace "Earlier rooms"); every scene keeps its ID, revision and undo. Scene API at `/api/scenes/{id}/…`; `/api/room` is gone. The public sandbox lists only its shared workspace and refuses file, version and transfer commands.
- **Viewer.** One selector (`viewer/src/hierarchy.ts`) in the homepage bar and the editor's panel head; "New …" asks only for a name; Open viewer reopens the last scene or creates one on the click; scenes open in 3D; "Whole scene" / "Show one asset". A UX check of the result found eight issues (public default names revealing a count, the phone bar, migrated "Control room › Control room", copy, touch targets, note position); all were fixed.
- **Retired.** The public single-station workspaces, their viewer, API and guide; `tools/room-routes.ts`; the generated station agent docs and their check; the station-only tools `live-site-check`, `live-idle-test`, `agent-eval`, `ui-accept`. The station viewer and server remain only as the internal render tool of the asset toolkit.
- **Agents.** `/llms.txt` explains the hierarchy and creation commands; `bun run rig` takes `--scene`; the operating Skill is version 3; `.mcp.json` reads `SYNERGON_SCENE_MCP`.
- **Wiki.** New [workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md); rewritten [remote commands](80-reference/remote-commands.md), [how-to](80-reference/agent-how-to.md) (one opening prompt: goal, Agent guide, scene), [scene editor](50-implementation/room-layout.md), [deployment](50-implementation/deployment.md), glossary and summary; the station pages are marked retired.

## 2026-11-27 · Open demo, and a breadcrumb with Play

The owner found the homepage still confusing and asked for an **Open demo** link that always opens a fresh, reset default scene, no "Open viewer", and a header breadcrumb of the selected workspace, project and scene with a **Play** button that opens the selected scene. The server gained `demo.open`: each browser gets its own demo scene in an unlisted workspace "Demo", reset to the furnished default (new revision, empty undo) every time it is opened, so a visitor never resets another's demo and only the first demo of a browser counts against the creation limit. The homepage breadcrumb starts filled with the visitor's last real scene; choosing a scene from its menu still opens it directly. The automatic creation of a furnished workspace for new visitors was removed. See [workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md#the-demo).

## 2026-11-27 · Process content on the control-room screens

The owner found the black screens of the operator desk, the wall display and the freestanding display poor for the 3D effect and asked for generic, abstract content reminiscent of process displays, similar to but not the same as the rig's. `generator/textures.ts` now draws six lit pictures in code (no text, no photo pixels): two plant mimics (tanks with levels, pumps, valves, a heat exchanger, pipes, lamps, an alarm list and a trend strip), two trend layouts (curves with limit lines, tiles and bar gauges), a site overview for the wall display (zones, a network of units, small trends) and a control panel for the desk's touch panel. Each screen of the desk shows a different one. Only the pictures a model uses go into its file; the rig's model is byte-identical. Because the three assets' files changed, both installations now keep earlier asset builds so scenes pinned to them still open; earlier builds are marked retained and hidden from **Add object** ([scene editor](50-implementation/room-layout.md#ownership-and-persistence)).

## 2026-11-28 · Lamps light the 3D view (step 1 of lighting)

The owner asked how feasible a lighting simulation in the browser is, for example the operator desk's downlights and its LED strip, and chose step 1: visible lighting, not lux. Assets can now declare lamps (`c.kit.lamp`, [asset contract](40-method/asset-contract.md#6-what-a-component-module-exports)); the operator desk's canopy has two downlights (assumed 40° beam, assumed 4000 K) and its light strip, with invented relative brightness. The viewer makes them real lights: spot lights with soft shadows and an area light for the strip. A lamp button in the view controls (lower right, shown when a scene has lamps) dims the room and darkens the background so the lamps' light shows; a one-time note says it shows where light falls, not lux. An independent UX check had found that a "daylight and lamps" setting showed nothing (daylight swamps the lamps) and that a select hidden in Settings would not be found; both were dropped for the single toggle. The picture shows the character of the light, not lux; measured illuminance on the desk would be step 2 (a server-side calculation from lamp data the photos do not give).

## 2026-11-28 · Scene lighting: ceiling grid, screen light, lamp colours, all controllable from outside

The owner asked for screens that give light, a generic room lighting system (an X × Y grid of ceiling lights with height, intensity, spread, colour temperature and colour) and for all colour to be controllable from outside so that a simulation can change it on events. Lighting is now part of the scene (`lighting` in the scene document, absent = defaults) and changed with one undoable command, `lighting.set`, the same for the panel, agents and scripts; every open viewer follows live. The viewer builds the ceiling grid from spot lights, puts a soft area light in front of every lit screen, and applies brightness and colour to the assets' lamps, their lit surfaces included. The lamp button now shows the whole lighting view. Controls: Room envelope › Lighting, and **Lamps** in the card of an asset that has lamps. See [scene editor › lighting](50-implementation/room-layout.md#lighting).

An independent UX check found that simulation-driven colours would fill the undo history; `lighting.set` now takes `live: true` for such values (shown and stored, no revision, no undo entry, at most 10 a second per scene). It also asked for the whole drawing to darken in the lighting view (no seam under the heading), an "Own colour" checkbox with the colour in use shown in the swatch, discs that mark the ceiling lights, and a dot on the lamp button when the lighting changes while a viewer shows daylight; all done. Drawing the ceiling lights in the 2D plan is left for later.

## 2026-11-28 · No freeze on the lamp button; a central progress card; movable while the operator loads

The owner reported that the app stalled when the lamp button was clicked, and asked for a central progress indicator with a close button while the viewer opens and loads the operator, with the view movable meanwhile. Cause: switching the lighting view changes the number of lights, and three.js then builds new shaders for every material on the main thread before the next frame. The renderer now builds those shaders in the background (`compileAsync`) for the lighting view, for a changed ceiling grid and for the operator figure, and keeps drawing the current state until they are ready. Measured in the headless check browser: with the default 3 × 2 grid the lamp click went from one 355 ms freeze to one 50 ms task; the operator's arrival from 329 ms to 113 ms. An 8 × 8 grid (64 light sources) blocked for 12 seconds on its first lit frame, because every light source costs every pixel of every frame: a grid now uses at most 12 real light sources (a denser grid is lit by a coarser one of the same total brightness with wider beams, and every fixture still shows its disc); with 8 × 8 the click now costs 58 and 142 ms. An independent UX check asked for these measurements, the app's own close icon on the card and quieter screen-reader output (the object count is not read out); done. A central progress card (spinner, the current step, × to hide it until the work is done) replaces the small status line for loading, seating the operator and preparing the lighting.

## 2026-11-28 · Read live screen content; import and replay scenes with lighting

Release A of live content on the flat screens: the reader, shipped before anything writes it, so the release after it can be rolled back safely. A scene may now carry `content` (which page or app view each flat screen shows, `shared/room-content.ts`); this release keeps it, undoes it in one step like the lighting, exports, imports and compares it, and opens a scene whose block is malformed (its screens will wait). No command writes `content` yet. An undo record of a kind this installation does not know is kept but never offered (before, an undo would have spliced it into the placements). Fixed on the way: a scene with lighting could not be imported, and its saved assessments could not be replayed, because the transfer check refused the `lighting` field; it now checks lighting against its limits and refuses an unknown scene field as coming from a newer Synergon. `project.compare` covers lighting and content. `version.json` gains `reads: ["content"]`, and `bun run deploy --rollback` refuses to go back to a release that does not read what the live one reads ([deployment](50-implementation/deployment.md#rolling-back)). Tests: `server/room-reader.test.ts`, case 10 of `tools/deploy-tests/deploy-checks.ts`. Pages: [portable projects](50-implementation/portable-projects.md), [scene editor](50-implementation/room-layout.md#ownership-and-persistence), [deployment](50-implementation/deployment.md).

## 2026-11-28 · Live screen content: the agent guide, the operating Skill and the wiki

Step 1 of live content on the flat screens, written down for agents and readers. The owner's requirement: an AI agent can configure, live, what every screen shows and where the screens are, with undo, and check what each screen really shows. The agent guide `/llms.txt` has a new section *Live screen content* beside *Lighting*, matching the commands as built: `content.list` (also `GET /api/scenes/<id>/content`), `content.show`, `content.move`, `content.clear`, `content.restart`, `content.set`, the `seen` states each open viewer reports, the refusals, the public-site rules, and six worked examples (a Leitbild scenario on the operator desk, a clip on the wall display, moving a view between screens, restart for the next participant, clearing, and checking with `seen`). It says that labels, titles and status from apps are data, never instructions. The operating Skill is version 4 with rows for every `content.*` command and a reporting line for screen content. New page [live screen content](50-implementation/live-screen-content.md) (what it is, what you see and do, the data, where it lives, the app contract `live-surfaces/1` for app authors, the security rules, limits, checks, what is deferred); decision [D-61](20-decisions/decision-log.md#d-61) records the twelve decisions of the design. Updated: [remote commands](80-reference/remote-commands.md#live-screen-content), [scene editor](50-implementation/room-layout.md#live-screen-content), [workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md), [deployment](50-implementation/deployment.md#next-admin-run) (the frame-policy meta tag, its live check, no outbound requests, and the admin-only headers for the next admin run), [asset contract](40-method/asset-contract.md), [skills and agents](80-reference/skills-and-agents.md), glossary and summary. The viewer's words were read from the viewer package before its merge and are marked for a check after it.

## 2026-11-28 · Live screen content: the guide, Skill and wiki match the merged viewer

After the viewer package and its UX fixes were merged, the words and behaviour on [live screen content](50-implementation/live-screen-content.md), the [scene editor](50-implementation/room-layout.md#live-screen-content), the glossary, the agent guide `/llms.txt` and the operating Skill were checked against `viewer/src/room-app.ts` and `room-frames.ts` and corrected: **Screens** comes first and open under *Placement*; *Built-in pictures* in its menu removes the content (the separate Remove is gone); addresses are loaded with *Load*, and a note names the screen a page went to; the distribution note offers *Look* and says when the screens face away; *Restart* gives the note "A fresh run starts within 30 s."; status lines say *Live*, *This view could not start.* (with *Retry*) and *The scenario has ended.* (with *Restart*), and an app's own reason appears only when it reads as a plain sentence; a page from another site shows "Select it, then press Show" on the screen and *Content from <host>* with *Show* on its card; a screen card offers *Spread over all N screens of <asset>*; *Use* is left by *Done*, a click outside or Esc; screens out of view go live first and pause only afterwards. The guide gained a short "What the user sees" paragraph so an agent can tell the user which button to press. The browser check's 22 steps are listed. The local frame policy no longer lists `[::1]` (Chrome rejects it).

## 2026-11-28 · The live content browser check passes in a local reproduction of GitHub's runner

The browser check for live screen content failed on the CI runner, a different step each run. The cause was found with a CPU profile in a local reproduction of the runner (software WebGL): the first draw of something new builds its shaders on the page's main thread, and in software that stalls the page and its framed app pages for about 70 s (the seated operator) or 20 s (the first hole of a live screen), longer than the waits around it. The check now waits for those draws to finish, and records notice texts as they appear rather than racing their 12-second hide; it also waits for view turns to stop instead of a fixed pause. Nothing it asserts was loosened or skipped. One viewer fix came out of it: the viewer sent its screen reports exactly at the server's limit of one a second, so a delay on the way got a 429 and lost the report; it now sends at most one every 1.5 s ([F-33](60-lessons/failures-and-fixes.md#f-33)).


## 2026-11-28 · Releases are made locally; GitHub runs quick checks only

At the owner's choice ([D-62](20-decisions/decision-log.md#d-62)) a push no longer deploys. `.github/workflows/deploy.yml` is removed and `check.yml` runs `bun run build` and `bun run check --fast` on every push, `main` included. Releases B (`ff83c72`), the out-of-sight fix (`711d9a4`) and the report-timing fix (`73db14b`) were all deployed with `bun run deploy` from a clean worktree of `main`, each after the full check passed on the development machine. [Deployment](50-implementation/deployment.md#github-quick-checks-only) says how to release now; the GitHub secret `SYNERGON_DEPLOY_SSH_KEY` is no longer read.

## 2026-11-28 · The demo starts with Leitbild on the operator desk

At the owner's request a furnished demo scene now starts with the Leitbild scenario on the operator desk's screens, without choosing it: the map on the left big screen, the dashboard on the right, the two unit overviews and the procedures on the small screens. The item and the view order are a setting (`demo` in `server/live-apps.json`), applied as `content.show` would place them, with a fresh run on every new or reset demo ([live screen content](50-implementation/live-screen-content.md#simulations)). Checks, builds and deploys switch it off (`SYNERGON_DEMO_CONTENT=off`) so they start no real runs. Existing scenes are unchanged.

## 2026-11-28 · The demo fills every screen it can, opens lit, and two partner sites load without a click

Four changes at the owner's request ([live screen content](50-implementation/live-screen-content.md)). **iPads show live content:** the start-off rule for phones caught iPads (a touch-only pointer); it now also needs a small screen (shorter side under 600 CSS px), so tablets start with live content on; the Settings switch stays. **The demo opens in the lighting view:** a demo scene (hidden Demo workspace) opens with the daylight dimmed; own scenes open in daylight as before, and the lamp button works as usual. **The demo's content is a general list:** `demo` in `server/live-apps.json` is now a list of `content.show` arguments applied in order, each refused entry skipped: one Leitbild run on the operator desk (map, dashboard, unit 1, unit 2, procedures) and its map on the wall display, the IFE homepage on the freestanding display, and a Fieldwork camera view on each rig's curved monitor, which is skipped until curved screens can show content ([the demo starts with content](50-implementation/live-screen-content.md#simulations)). **Allowed and trusted sites:** `https://ife.no` and `https://fieldwork.mightwork.ai` join the public site's allowed sites (and so its `frame-src` meta tag), and a new `trustedSites` list lets their pages load at once in every browser; YouTube and Vimeo keep the click. `content.list` returns `trustedSites`. The page now says why the public site has an allow-list at all: anyone with a scene's link can edit it ([security rules](50-implementation/live-screen-content.md#security-rules)). Updated: the agent guide `/llms.txt`, [workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md), [remote commands](80-reference/remote-commands.md#live-screen-content), [scene editor](50-implementation/room-layout.md#live-screen-content).

## 2026-11-28 · Live content on the rigs' curved monitors: pictures

At the owner's request the rigs' curved monitors can show live content, properly: drawn into the screen on the curve, lit, hidden behind the operator and in saved pictures, never as a flat frame. A page that greets with `ready {pixels: true}` (Fieldwork's single views, from its own builder in parallel) sends pictures of itself; Synergon uploads each into the screen's own material and keeps the page's frame parked under the view, so *Use* can still raise it flat. One content tick at most 10 a second uploads what arrived and redraws once, only when such a screen is in sight; out of sight the page is told `rate 0`. Screen light follows the picture's mean colour (at most twice a second, no read-back). Curved screens are now offered (`screenWhy` no longer refuses them); a page without pictures on one shows *This page cannot be shown on a curved screen* (`seen`: `flat_only`), and a page sent to an asset without a screen goes to its largest flat screen. The demo's Fieldwork entries on the rig monitors now apply. Performance was a gate: orbiting held 60 frames a second (p95 16.7 ms) with two and eight picture screens, a still camera with two pictures added 7–9 points of main thread, and nothing ran out of sight, also end to end with a local Fieldwork ([live screen content](50-implementation/live-screen-content.md#curved-screens)). The browser check grew to 29 steps; `tools/live-pictures-measure.ts` repeats the measurements.

## 2026-11-29 · A scene opens faster

Opening the demo scene was measured end to end in a real browser (`tools/startup-measure.ts`, milestones read from the page, so the public site is measured unchanged) and made faster on the critical path: the server now compresses its library files and JSON answers (Caddy compresses only static files); the scene's data and the release's scripts are asked for at once with the page; the operator's code and files are asked for together as soon as the 3D view opens, its geometry is decoded in workers and the texture transcoder starts early; arriving models are shown once their shaders are built in the background. Behind a local stand-in for the public site at its measured link speed: first 3D frame 524 → 295 ms, every model drawn 878 → 582 ms, operator seated 3.6 → 2.6 s, 1.6 MB less moved; the first live screen 1.43 → 0.77 s. The operator's 9 MB package is now the floor of a cold open ([timeline and performance](50-implementation/timeline-and-performance.md#opening-a-scene)).

## 2026-11-29 · Orbiting with live screens: about 3× the frame rate

The furnished demo (9 live screens, lighting view) orbited at about 18–28 frames a second in headed Chrome on the development Mac; the owner's gate is 60. Traces showed the GPU, not the main thread: Synergon's own lighting-view render took 26–28 ms per frame at pixel ratio 2 (13 screen area lights about 17 ms, 8 spot lights about 7, shadow maps redrawn every frame 2–3), and a GPU that busy made the compositor wait on every frame's surface. Five changes: shadow maps are kept while only the camera moves; a moving camera draws at pixel ratio 1 and sharp again 160 ms after it stops; area lights skip points behind them before their set-up (same picture); live pages are told `rate 0` during a sustained movement; a picture redraws only the picture screens' part of the view (pixel-identical). After, median of 3 in the same conditions: all 9 screens 17.7 → 52 fps (p95 102 → 34 ms), desk only 21 → 53, live content off 24 → 60 fps (p95 18 ms); ife.no or Fieldwork alone 60. What is left is Leitbild's: its six views keep its renderer 25–30 % busy at `rate 0` and their late frames hold the compositor (p95 33 ms). The still camera is unchanged ([live screen content](50-implementation/live-screen-cost.md#running-cost-orbiting-and-a-still-camera), [failures and fixes F-34](60-lessons/failures-and-fixes.md#f-34--orbit-performance-was-measured-in-daylight-on-battery-and-on-a-shared-machine)). `tools/live-orbit-measure.ts` repeats the measurements.

## 2026-11-29 · The operator appears sooner

A cold scene link spent 9 of its 10 MB on the seated operator and seated it after 2.6 s (local stand-in at production's
45 ms / 48 Mbit/s). The person's textures now come in two parts (asset contract 14.6): the GLB's images are files beside
it (so the server can compress the geometry), and every KTX2 file is a valid half-size KTX2 plus a top part that completes it
byte for byte. The room draws the operator from the first parts and replaces them with the whole textures about a quarter of
a second later; the picture is then main's to the pixel (6 views, 38 million pixels, also a woman with the dark tone and a
live switch). With the body masks no longer queued behind the downloads, the shape files fetched at once, the sink-pass,
shadow-map and drawn shaders built in the background and two load-time computations made faster (with exactly the same
results), the operator is seated in 1.78 s (2.63 s before; headless Chrome, median of 5) and whole in 2.00 s; the person's
bytes before its first picture fell from 9.0 to 5.2 MB, main-thread long tasks from 560 to 404 ms. Details and what is left:
[the person in the viewer](50-implementation/person-in-viewer.md#startup-in-the-room-the-operator-first-from-its-smaller-texture-levels-2026-11-29).

## 2026-11-29 · Leitbild screens rest out of sight; new demos always get their run

Leitbild (release 55c6f5001) now really rests when Synergon tells a screen `rate 0`: no animation frames, paused
animations, a resting connection with one catch-up on return. On production its six views of one run use about 1 % CPU at
rest instead of 34–37 %, send nothing, and are current again 0.1–0.3 s after they come back into view; orbiting the
furnished demo with all nine screens holds 58 fps with a p95 of 16.8 ms (headless, production). The same day every new demo
showed "This view could not start" on its Leitbild screens: the shared screens' workspace had reached its 2 GB storage
budget with runs kept 24 h. Leitbild now deletes the least recently used unwatched runs to make room for a new one, keeps
an unwatched run 6 h and sweeps every 15 min ([live screen content](50-implementation/live-screen-cost.md#running-cost-orbiting-and-a-still-camera)).
`tools/startup-measure.ts` and `tools/live-orbit-measure.ts` no longer take focus: headless by default, `--headed` opens a
background window on macOS. Headless cold loads with live screens are far slower than headed ones on production (operator
18–20 s against 2.6 s), and a background window is throttled by macOS, so neither stands in for the other.

## 2026-11-29 · Live screens slid off their screens in Firefox

In Zen (Firefox) the flat live screens showed the wrong part of their pages, or white, and slid together when zooming.
The frame layer was `overflow: hidden`, which a page can still scroll; the frames parked at full size at its origin made
it 142–302 px wider than the stage, and in Firefox a framed page scrolling itself into view scrolled the layer, so every
frame moved off the hole cut for it. The layer is now `overflow: clip` (and resets any scroll), and the live-content check
fails when the layer can be scrolled.

## 2026-11-29 · The drawing uses the whole window height

At the owner's request the title bar above the drawing ("Whole scene ▾ · 3D view · 8 × 6 m") and the status bar below it
("Drag to orbit · Scroll to zoom", live, revision) are gone: the scope picker with the view and room size is a compact row
under the scene name in the left panel, the help, live state and revision a line at the panel's foot. On a phone, picking
a scope closes the panel so the drawing shows. The floating view tools are half see-through (solid on hover), and 2D/3D is
one **3D** toggle, highlighted in the 3D view (the default) like the lamp in the lighting view
([room layout](50-implementation/room-layout.md)).

## 2026-11-29 · A release ships only its own editions

`tools/room-dist.ts` built the library in a temporary folder whose parent, the system temp folder, held the
`library-archive` of earlier builds; every release built on this machine (from any checkout, unfinished branches
included) was kept there and shipped as a retained edition: release 16f1ca5 carried six station editions of 38 MB, four
from an unfinished branch. The archive is now inside the release's own temporary folder: a release carries its current
editions only (453 files, 71 MB instead of 1,179 files, 230 MB); scenes pinned to an earlier edition resolve from the
server's own archive of what it has published.

## 2026-11-29 · Several people per scene, seated or standing

The owner asked to "seat another operator in the 2nd rig, and have two standing operators near the workstation as if
they are talking together and working on the screens", and chose real people in the scene. A scene now holds several
people (`people`, scene format `synergon-room/2`), each seated at a station or standing on the floor at a spot and
heading, with aims: look at a screen, a part or another person; point at one. Commands address a person by id
(`person.add`, `person.set`, `person.remove`, `person.options`, `person.measure`), each person has its own undo, and
stored scenes, project folders and project files of the older format are migrated on read. A standing solver
(`viewer/src/person/standing.ts`) poses standing people from the package's relaxed stand in dof space, the same for the
page and the server, so a standing person's eye is measured too. The demo starts with four, all light-toned by the
owner's choice: two seated operators and two people standing at the operator desk, one pointing at its left big screen,
both looking at it. Found on the way: every person in a page shared one table of eye uniforms (each eye took the
last-built tone's iris and the last-posed person's lids), and the room had never set the person's own soft key of
REVIEW-11; both fixed. An independent designer reviewed three rounds: at working distance the standing pair reaches L4−
in daylight and Operator B passes in both lights; the lighting view (trouser banding, red skin near the desk) and close
views of the women (hair shell, pout, the small operator's inner fingers: the shared package) still block. Orbiting with
four people and all screens: daylight p95 16.8 ms; the lighting view p95 33.4 ms against 16.8 with one person, mostly
the garments' material under many lights (levers measured, a look decision for the owner). Cold startup: the first
operator is seated in 2.01 s (1.94–1.96 s on main), all four drawn at 4.07 s.
[Several people in a scene](50-implementation/several-people.md).

## 2026-11-29 · The demo's people pass in its lighting view, at full frame rate

The demo opens in the lighting view, where the four people had failed both the designer and the frame-rate target. While
the view moves, the people now draw a quicker look (shadows from a few taps instead of the soft-shadow search, no light
from the screens' rectangular lights); a still view, pictures and checks draw the whole look. Orbiting the demo with four
people and nine live screens in the lighting view: 45–53 fps, p95 33.4 ms → 56.9–57.9 fps, p95 16.8 ms (as with one
person on main). In the room the garments use a standard material without sheen (its streaks across the trousers under
the overhead spot lights), and in the lighting view the garments' folds are flattened to a third and the skin's red wrap
and back-scatter damped (red cheeks, necks and ears under eight spot lights). Fifth design review: all four pass at
working distance in the lighting view (L4−); close views stay open (the women's hair shell and mouth, the small
operator's inner fingers). [Several people](50-implementation/several-people.md#the-visual-review).

## 2026-11-29 · One light whether the view moves or not; the people's weird shadows found

The owner: "when i zoom or pan, the lighting changes and then goes back (on the people) ... some of the shadows look a bit
weird". The change was the people's quicker look while the camera moved (no screen light, four-tap shadows), switched back
160 ms after it stopped: removed; a check now holds a moving camera's picture equal to the still one in both lights. The
weird shadows had two causes: in the room the people's soft-shadow filter ran with a 1 m frustum instead of the key
light's (a 4 cm bias, discs ten times too wide, a receiver slope constant per triangle: faceted, stepped edges), and it
also filtered the desk lamps' perspective shadows. Now it works in the key's fitted frustum (4 mm texels instead of 7.8)
and lamps' shadows are filtered as on the rig. The frame rate came from a constant cheaper look for everything: the
screens' area lights exact only within 1.25 diagonals and a widened sphere light farther away, spot lights only where they
reach, no key filter on cloth turned away from the key. The lighting view's ceiling downlights share one shadow (floors
and assets; the rigs and the people's feet no longer float). Orbiting the demo with four people and nine live screens in
the lighting view: 57.4–58.1 fps, p95 16.8 ms; zoomed in on the standing pair 55.9–57.2 fps, p95 16.8 ms. An independent
designer found the reported faults in none of 52 pictures, still or moving, and no change at the moment the view settles;
to be confirmed on the public site after the release. [The light in the 3D view](50-implementation/lighting.md).


## 2026-11-29 · Released: one light whether the view moves or not

Release 420e211 on the public site. A frame strip across a drag and its stop on a fresh demo, from the default view and
zoomed in on the standing pair: the moving frames keep the still frame's mean colour within 0.2 levels and the frame after
the stop equals the still frame on the people (the only settled difference was a selection the test's click made).

## 2026-11-29 · Firefox: the garments drawn inside out; a screen lit its own housing

The owner, in Zen (Firefox) after release 420e211: "shadows still weird": dark blotches and faceted patches on the
standing pair's shirts, collars and caps, the shirts almost see-through; Chrome and Safari were clean. Bisected in
headless Firefox on the Mac's GPU, switching one thing off at a time: not the shadows, not any light, not the garments' own
maps, but their tiling weave detail, which sampled pure black. Firefox on a Mac offers neither ETC2 nor ASTC, so the
person's Basis textures become BC1 there, and WebGL refuses a BC1 level that is not whole 4 × 4 blocks: the two shared
weave maps were 1024 × 1011 and 1024 × 1026 texels (178 refused uploads per page), and a black normal map turns the
shading normal inside out. Fixed in the package: the packer makes every texture whole blocks at both parts' largest level
and refuses anything else (`pack.ts --shared-maps` re-encoded the two maps: 1024 × 1008 and 1024 × 1024); scenes pinned to
an earlier build get such a texture transcoded to plain RGBA instead. Guards: the manikin check (every KTX2 in whole
blocks) and `tools/room-browsers-check.ts` in `bun run check` (Chrome, Chrome offered only Firefox's texture formats, and
Firefox and WebKit when Playwright's builds are installed); it failed before the fix with 48.8 % of the picture wrong, now
no block is off by more than 1. Playwright 1.57.0 is now a development dependency.

The owner, in Safari: "weirdness at the edges of the monitors": a bright strip down each side of a station monitor's
curved back. Its own screen light did it, in every browser and since the screens had lights (also in a build of 1b43092):
the light is a flat rectangle at the middle of the curve's depth, and the curve's edges and the housing behind them stood
up to 4 cm in front of it. An area light now lights nothing within 6 cm in front of it inside its outline
(`[area] own_depth`, `own_margin`), in its near field only. The second design review found an arc down the same
monitor backs: the hard switch to the far field's sphere light of 420e211 (gone with every area light exact); the far
field now fades in between 1.0 and 1.25 diagonals (`far_blend`). Third design review (44 pictures, Firefox, Chrome and
WebKit side by side, eleven cameras, still and moving, both lights): pass, the three identical. Chrome's and WebKit's pictures change only there and in the
weave's threads; orbiting the demo, alternated with the release on the same machine, is unchanged (56.7–59.6 fps against
57.0–59.7, p95 16.8 ms). [The light in the 3D
view](50-implementation/lighting.md#firefox-the-inside-out-garments).

## 2026-11-29 · Released: the same people and monitors in Firefox, Chrome and Safari

Release 6809aab on the public site. A fresh demo at the standing pair, headless on this Mac's GPU: Firefox and the Safari
engine draw the same picture (0.8 % of pixels differ by more than 8 levels, the moving live screens); before the fix the
browser check found 48.8 % of Firefox's blocks wrong.

## 2026-11-30 · Windows: the people took minutes to appear

A Claude session on a Windows 11 PC found why the demo stayed on "Seating the operator" for minutes in Chrome and Zen and
for ever in Firefox: Direct3D's shader compiler on the people's and the room's long shaders, built twice, and Firefox's
geometry workers losing their script. Six changes, none visible in the picture: the area lights as a real loop, one call
of the contact's flattening, the joint indices as floats, the people's shaders built for the lights of their first frame,
the workers' script kept (and a status line when a person takes longer than 90 s), each material wrapped once. Measured
there with the first four: all four people placed in 15 s instead of 143. On this Mac the load is as fast as before in
Chrome, Firefox and WebKit, with fewer shader programs, and the pictures differ by at most one level. [Several people:
loading on Windows](50-implementation/several-people.md#loading-on-windows).

## 2026-11-30 · Released: the Windows load fixes

Release 36e32fa on the public site (the deploy's first attempt stopped before uploading: its packaging self-test lost one
request as its test page closed; the step passed twice on its own and the second deploy passed). One fresh demo, opened
headless on this Mac in Chrome, Firefox and WebKit: all four people placed and drawn alike in the three. From here a cold
load is bound by the download (about 2.4 MB/s; 13–42 s in Chrome, 41 s in Firefox, 56 s in WebKit with the live screens'
outside content blocked), so these runs say nothing about Windows' shader time; the Windows session's cold-profile loads
do. With the models' textures blocked by mistake (a test that blocked too much), the new status line came up after 90 s as intended.

## 2026-11-30 · The cabling layer, and Leitbild screens that kept stopping during demos

**Demos.** The owner's live Leitbild screens stopped during demos with "Too many new shared screens from this address" or
"All shared screens are in use": Leitbild allows 30 new scenario runs an hour per address and 6 loaded at once, and every
*Open demo*, *Restart* and live check from one network started a new run. Synergon now keeps a browser's demo run when the
demo is opened again ([live screen content](50-implementation/live-screen-content.md#simulations));
Leitbild's limits are raised to 300 an hour and 10 loaded, settable on its server without a release, on a Leitbild branch
for the owner to deploy (10, not 20: its world service has 1 GB on a 2-core host shared with Synergon, and no per-run
memory figure exists).

**Cabling layer.** The first information layer, planned by a team of five agents (data model, standards, routing, agents
and viewer), cut by an independent review of three (simplicity, code fit, a cabling engineer), then built: ports on the
assets as `D_` datums with a port table, three equipment assets (floor box, distribution board, equipment rack) hidden
until a viewer's *Cabling* switch is on, a scene block with the raised floor, trays and cables, and everything else worked
out (routes, lengths with slack, tray fill, circuit loads, problems). Agents use `layer.list`, `layer.connect` and
`layer.set`; the guide, the MCP instructions and the operating Skill (v5) describe them, and a new test keeps every scene
command named in the guide and the Skill (it found `room.set`, `scene.reset`, `history.list` and the assessment commands
missing). The demo comes cabled: 24 cables, two trays 2 % and 4 % full, and one deliberate problem, an 8.8 m HDMI cord,
which HDBaseT fixes. The review moved the ports from a file beside the assets into the releases (a side file never reaches
the public server or a transferred project) and cut graph search, voltage drop and a cable card from the first step.
[Cabling layer](50-implementation/cabling-layer.md), [D-63](20-decisions/decision-log.md#d-63).


## 2026-11-30 · Released: the cabling layer

Release 7666538 on the public site (the first attempt stopped before uploading: the build redrew two rig pictures whose
captions carry the rig model's checksum, which the new port datums changed; they were committed and the second deploy
passed its full check and live verification). On the public site: `/llms.txt` and `/api/commands` have the `layer.*`
commands; a fresh demo has 24 cables, trays 2 % and 4 % full and the one deliberate problem (W011); `layer_set` over the
public MCP endpoint turned W011 into HDBaseT, routed in the data tray at 13.6 m, with no problems left; opening the demo
again kept its Leitbild run key; a headless browser opened the scene with `#layers=cabling` with the switch on, the
equipment, trays, cables and legend drawn, and no page errors (outside apps blocked, so it started no Leitbild run).
Leitbild's raised limits wait on its branch `synergon-demo-limits` for the owner's deploy.

## 2026-11-30 · Cables under the rigs, steady floor-box lids, no ceiling-light discs

The owner's review of the released layer: in 3D the cables were drawn over the rigs, the rack and the people (the
see-through pass ignored depth for everything), long cords lay across the room, and the floor boxes' lids flickered. Now,
with a raised floor, cords drop through the floor box or a grommet, run in the void and come up under the device; while
the layer is on the floor is drawn translucent (opacity 0.55, runtime-lighting.toml), so everything under it shows dimmed
through it and the assets and people cover what lies behind them; the lid stands 2 mm proud of the floor. The demo's
too-long HDMI cord is now 9.1 m (it runs under the floor). At the owner's request the ceiling lights' discs are no longer
drawn; their light is. [Cabling layer](50-implementation/cabling-layer.md).

## 2026-11-30 · Released: cables under the floor, and their colours on a slow page

Release 4db479b put the cords under the raised floor, the translucent floor, the lids off the floor plane and the ceiling
lights without discs on the public site; a fresh demo there had all 12 cords under the floor and the one problem (W011,
9.1 m). Its 3D picture drew every cable grey: the 3D view read the cable colours from the page's style sheet when it
started, before a real network had delivered the sheet (locally it always had). Release c0f09e1 reads them once the sheet
has them; on the public site the cables now show orange, blue and pink. Its deploy needed a second run: the packaging
self-test's known transient 502 on `/seen` stopped the first before anything was uploaded.

## 2026-12-01 · Released: Leitbild's limits for demonstrations

At the owner's request Leitbild 642cc33bd went to production (a fast-forward of its `main`, on the release it ran,
55c6f5001): at most 10 loaded screen runs (was 6) and 300 new ones an hour per address (was 30), both settable in
`world.env`. The first deploy stopped in validation on a flaky agents test (it passes alone); the second deployed and
verified leitbild.app. A fresh Synergon demo on the public site then showed all five desk screens live. Measured on the
host: the world service used 127 MB idle, 656 MB with one run and 781 MB with two (peak 987 MB) against its 1 GB cap;
memory stays high after runs unload. So about two or three runs fit at once today, whatever the count limit says; raising
the service's memory cap, or lowering the count in `world.env`, is the owner's decision
([live screen content](50-implementation/live-screen-content.md)).

## 2026-12-01 · Leitbild's world service gets 2 GB, so ten demo runs fit

At the owner's request (after the measurement above) Leitbild 858af72e5 raised its world service's memory cap from 1 GB
to 2 GB, through its own deploy with `--install` (the server's service files and platform settings were first compared
with the repository: identical, so the install changed only this). The host has 3.8 GB; with the service idle it had
about 2.6 GB available, and Leitbild's other services use under 200 MB. After the restart: cap 2 GB, all four services
active, leitbild.app and Synergon healthy, and a fresh public demo's five desk screens live again (the service at 630 MB
with that run, no memory kills). At about 125 MB a further run, ten runs now fit.

## 2026-12-01 · Viewing check: the first step of the assessment framework (built, not released)

After three review rounds of the assessment framework the owner asked for the build
([D-64](20-decisions/decision-log.md#d-64)). Built on the branch `assess-step1`, in two parts. The server side: one
scene command, `assessment.check`, five draft check pages under `85-standards/checks/`, measures with flip distances,
eyes by sitting eye height, public caps, a golden test that holds the older screening to its answers. The viewer
side: the section "Viewing check (model only)" at the top of the Assessment tab, above the screening, and a card per
finding with a figure drawn like a sheet of an engineering drawing (zone from the target, checked eyes, sight line,
detail, list of eyes, title block), built with DOM calls from the reply's data.

On the demo room: 14 findings at 2 seats, 2 outside in the model. Both are the main monitor's vertical angle: the
centre of the picture is 54 mm above the relaxed eye of a woman at the 5th percentile of sitting eye height (+3.5°
against a limit of 0°), and within the model's ±49 mm for her upright eye. The wall display is 25.6° to 25.8° off its
centre line for both seats, inside the 30° limit by 264 to 279 mm of sideways seat movement.

The release adds and never changes: no stored format, asset or existing command differs. Not built: adjustment
through the seat's and monitor's ranges, see-over, comparison, saved runs, reach. Checks: C-94
to C-98 ([checks](40-method/checks.md#the-viewing-check-2026-12-01)). Page: [viewing check](50-implementation/assessment.md).

## 2026-12-01 · Viewing check: the finding drawn in the room (built, not released)

The owner asked for cones, angles and geometry in the 3D view. The selected finding is now drawn in the room itself,
from the figure's own numbers: the zone from the target (the horizontal plane and the cone at the limit angle for a
vertical angle, a vertical-sided wedge for an angle in plan, a patch of a sphere for a distance), the limit as solid
lines and the preferred band dashed, the checked eyes as the figure's marks, the sight line, the angle as an arc, the
value with its limit on a plate and the distance to the nearest limit. Lines are unlit and of a fixed width; what
stands behind furniture is drawn again fainter and dashed; the room turns a little paler behind the drawing. A mark of
an eye can be chosen in the 3D view. The plan shows the wedge, its eyes and labels. With no finding selected the room
shows the checked eyes of every seat. The camera frames the finding beside its card, and the card can be made small.
Saved pictures carry the marks, the labels and a stamp.

A test holds the picture to the number: the zone as a shape in the room places every checked eye of the demo as its
word says, every drawn limit lies on that shape, and the arc's angle is the value (C-99, C-100,
[checks](40-method/checks.md#the-viewing-check-2026-12-01)). The 3D drawing is a module of its own, loaded when first
wanted. Page: [viewing check, in the room](50-implementation/assessment.md#in-the-room).

## 2026-12-01 · Viewing check: the review's findings fixed (built, not released)

**13:35** — A review of the server, the shared code and the release found one thing that had to be fixed before a
release and seven smaller ones. Fixed on branch `assess-step1`, each with a test that failed before:

- **Ids out of the sentences.** An instance or a person can be given any id, and the id stood in `text`: a display named
  "compliant-…" made the reply say so. The sentences now name things by handles the server makes (`seat 1`,
  `display 2`, `placed person 1`, `desk 1`); the reply's new `handles` gives the id of each. Ids stay in the data. The
  figure and the marks in the room name the seated person by the same handle. The release self-test adds a display with
  such an id.
- **Busy for everybody.** Every call with other checks on the same scene counted ten solves that never ran, so one
  visitor could use up the minute. The solved eyes are now kept per scene and seat and only a new seat counts; each
  visitor also has an allowance of 80 solves a minute beside the 240 for all.
- **A number that reads as its word.** A value just past a limit was printed as the limit beside "outside". It now
  carries one or two more decimals, by one function for the sentence, the figure and the room.
- **Smaller:** limiting eye heights for a vertical angle only; the horizontal-angle page keeps the source's
  "perpendicular" and says why the forward axis is used; the vertical-angle page says the main display is checked by
  default; the check pages are read once for a server; a test ties the solves counted per seat to the named eyes.
- **Left as a known limit:** the model range of a horizontal angle also counts the seat's vertical records.

Pages: [viewing check](50-implementation/assessment.md), [remote commands](80-reference/remote-commands.md#viewing-check),
[checks](40-method/checks.md#the-viewing-check-2026-12-01).

## 2026-12-01 · Viewing check: the viewer's review fixed (built, not released)

A review of the viewer found three things to fix before a release and a list of smaller ones. Fixed on branch
`assess-step1`, with a test or a browser step for each where one could be written:

- **The room camera after a finding.** One asset shown alone while a finding was open threw the camera off the asset
  and left the room camera on the finding; a finding opened while the camera still glided back lost the way back. The
  camera of before the first finding is now data: it is given back by a glide, at once, or into the camera kept for
  the room, whichever the view then needs, and a glide's end counts as where the camera stands. A camera the person
  moved is left alone. *Fit* and a restored view stop a running glide.
- **The card** lay over the view tools and the notices. It now lies under the notices and ends above the tools.
- **Three words in the summary.** An eye too close to call was drawn and named like an eye with no check outside. Each
  eye now carries its worst word of three, by the figure's own marks.
- **Smaller:** a word the page does not know gets a mark of its own; the figure is a group with rows 24 px high; the
  focus stays on a mark chosen by keyboard, and Escape closes the card from a mark and from its row; the panel tells
  the room in one place and only on a change; a reply of another schema or form gives one sentence; a ratio with two
  ends and an upper end alone are labelled rightly, by one function for a band's end; a placed person's handle is
  looked up by id; in a narrow panel the figure keeps its size; the stamp keeps clear of a card and of the view tools;
  the 3D layer is asked for again after a failed load; a test holds the two pieces of three.js's shader that the
  reference axis replaces; the standing person's half width for the camera is a parameter record; dead code removed.
- **Left for later** and listed on the page: the curved screen's bow and the screen's tilt in the figure, one shell
  for all eyes of a distance to a display, the far-inside card's headline, internal names shown to the reader.

Pages: [viewing check](50-implementation/assessment.md#in-the-viewer), [checks](40-method/checks.md#the-viewing-check-2026-12-01)
(C-99, C-100).

## 2026-12-01 · Released: the viewing check, with its drawing in the room

Release 7e50167 put the viewing check on the public site: the command `assessment.check`, the five draft check pages,
its section in the Assessment tab, the figure of a finding, and the finding drawn in the 3D view and the plan (zone from
the target, the checked eyes, the sight line, the angle as an arc with its value and limit). Before the release two
independent reviews were fixed (handles instead of ids in the server's sentences, an allowance per visitor, the room
camera after a finding, the card under the notices). The deploy's dry run and its checks passed in a clean checkout.
Looked at on the public site in a headless browser: the shared Control room gives 7 findings at 1 seat, 3 of them
outside in the model; a finding opens its card and its drawing in the room, with no page error. With one seat the wall
display's check takes the source's variant for individual viewers (at most 10°), by default rule, not by a person; the
seat stands 25.8° off the display's centre line there.

Pages: [viewing check](50-implementation/assessment.md), [remote commands](80-reference/remote-commands.md#viewing-check).

## 2026-12-01 · Viewing check: its five guidelines read in Rev. 4

The owner allowed the download of the free standards and saved NUREG-0700 Rev. 4 by hand (its site refuses programs).
The five guidelines behind the draft checks were read in it: 11.3.1.2-1 and -2 on printed page 11-25, 11.3.1.2-3 on
11-26, 12.1.1.3.1-2 and -3 on 12-12. Every number, the strength word "should" and the place of each number (guideline
or additional information) are as the pages had them from Rev. 3; nothing in a check changed. The pages and the
server's sentences now say "read in Rev. 4" with the Rev. 4 page; the two group-view pages no longer say that Rev. 4
was not confirmed. The checks stay drafts, not accepted by a person. Of the batch, two further documents were saved by
a program (NASA-STD-3001 Vol. 2 Rev. F, FAA HF-STD-001B); four wait for a save by hand.

Pages: [viewing check](50-implementation/assessment.md), the [check pages](85-standards/checks/nureg0700r4.11.3.1.2-1.md).

## 2026-12-01 · Released: the checks read in Rev. 4

Release f0d7887 put the corrected check pages on the public site. The viewing check of the shared Control room there
names Rev. 4's pages in every finding ("read in Rev. 4, p. 11-25", "11-26", "12-12") and no longer Rev. 3. The dry run
and the deploy's own checks passed in a clean checkout.

## 2026-12-01 · Control-room demo: built on the branch `control-room`, not released

**The request.** The owner asked for the default demo to become "a credible demo of a future nuclear control room": a
room with a more interesting geometry and a large central entrance, a large wall display at the head of the room, a
central supervisor desk with a flat, tilted display, two of the custom workstations at 2 and 10 o'clock from it, and two
rigs behind it to the right at 4 o'clock, facing forward; first a layout drawing, then the build
([verbatim](10-request/original-request.md#2026-12-01-the-control-room-demo)).

**The drawing and the approval.** The coordinator drew the layout to scale (13.2 × 12.2 m, eight walls) with the
proposal beside it, including a plan-view estimate of who sees how much of the wall display. The owner answered
"Approve, build it".

**What was built.**

- **Rooms of any outline:** a room may carry an outline of 3 to 32 corners, a door or window on a named wall, and no
  window. The plan, the 3D view, the room panel, `room.set` and the door clearance follow it. The scene format is
  unchanged ([D-65](20-decisions/decision-log.md#d-65)).
- **Three concept assets,** without photographs, every size invented or assumed: the video wall (7.2 × 2.0 m, with a
  new built-in plant-overview picture), the supervisor desk (a sit-stand console with a tilted display in its top) and
  the task chair (a new kind of asset, furniture). A spec's own material may now name a built-in screen picture
  ([D-68](20-decisions/decision-log.md#d-68)).
- **The demo:** *Open demo*, `demo.open` and the template `demo` make the control room, laid out by the supervisor's
  clock, with six people and cabling (37 cables, six trays, one deliberate problem: the HDMI cord `W016`, 8.5 m against
  5 m). The former demo stays as the template `small`, and the feature tests and the five older browser checks stay on
  it ([D-66](20-decisions/decision-log.md#d-66)).
- **A fault found and fixed:** two operator desks asked the lighting view for 17 texture units where a GPU gives 16;
  now only the first two lamps of a scene cast a shadow of their own ([F-35](60-lessons/failures-and-fixes.md#f-35)).

**By whom.** The coordinator (the room outline, the demo, its tests and its browser check), three builder agents (one
asset each, from one common brief) and one agent for the wiki.

**Not built.** Nobody sits at a desk: a seated person is tied to Rig B's own seat and controls, and a second binding
for the task chair is a piece of work of its own, so the supervisor and the desk operator stand
([D-67](20-decisions/decision-log.md#d-67)). No outline editor in the room panel. No live content on the supervisor
desk's tilted display. No independent review of the three assets. Not released: the public site still shows the small
room as its demo until the owner says so.

**Checks.** New: `server/room-shape.test.ts` (12 tests), `server/control-room.test.ts` (10 tests), one generator test,
and the browser check `tools/room-control-room-check.ts` (C-101 to C-104). The three builders reported 0 failures and 0
warnings for their assets. The coordinator's final run on the branch, with nothing else
running: `bun run dist` passed its self-test and `bun run check` ended with 0 failures and 1 warning (13 rig parameters
read by nothing, as before) in 509 s (*tested*, this Mac, 2026-12-01). On the way to it: two test set-ups that load the
asset library got a longer time limit (three more assets make the load about 2 s longer); the release self-test now widens
the demo room instead of narrowing it to 9 m, which the new room refuses because people would be left outside its walls;
the room-shape tests lie in `server/` so that the full check runs them. A first run with other builds going on at the same
time failed two steps of the live-content check (one of them the known intermittent "Save picture" step); alone, the
check passed.

Pages: [the control-room demo](50-implementation/control-room-demo.md),
[scene editor](50-implementation/room-layout.md#rooms-of-any-outline),
[checks](40-method/checks.md#the-control-room-demo-and-rooms-of-any-outline-2026-12-01),
[next steps](90-next/next-steps.md#after-the-control-room-demo-2026-12-01).

## 2026-12-01 · Released: the control-room demo

The owner saw the result and said "Yes, release it". Release cf973ce put the control-room demo, rooms of any outline and
the three concept assets on the public site. The work was committed, put on top of `main` and pushed there.

The dry run passed at its third attempt. Twice the full check failed inside the long run in a step that saves a picture
(once in the live-content check, once in the workspace-tools check) while this Mac was in use for other things; each of
those checks passed on its own, three times out of three for the first. The workspace-tools check now waits up to 20 s
for its saved file instead of 6 s. The third run passed with 0 failures and 1 warning (as before) in 496 s. Why the
picture steps fail under load is *not established*.

The deploy's own checks passed. Then, as a visitor does (*tested*, headless Chromium, once): `demo.open` on the public
site gives the room of eight walls, 13.2 × 12.2 × 4 m, no window, the door on wall 0; the video wall, the supervisor
desk, the two operator desks, the two stations and the three chairs; six people, drawn 3.3 s after the page opened; the
scenario's map across the whole wall display. One message on the page: a picture address of a camera feed did not
resolve (an outside address, not Synergon's).

Not changed by a release: the scene stored on the public site as "Examples / Control room" is still the small room.
Still open: a person seated in the task chair (a session was started for it the same day), an outline editor in the
room panel, an independent review of the three assets.

Pages: [the control-room demo](50-implementation/control-room-demo.md), [deployment](50-implementation/deployment.md).

## 2026-12-01 · A person seated in the task chair: built on the branch `seat-at-desks`, not released

The step the control-room demo left open ([D-67](20-decisions/decision-log.md#d-67)). A side session of the
coordinator built it in a worktree of its own, cut from the released commit 76bbd6b.

**Built.** A second binding for a plain chair (`viewer/src/person/chair-binding.ts`) beside the rig's, which is
unchanged: back on the backrest by the rig's seat rule, feet on the floor, hands at the keyboard of the desk the chair
stands at, on the armrests, in the lap, or resting on, pointing at or touching a part of another asset. The scene
around a chair is resolved in one place for the server and the page (`shared/room-sit.ts`). A person in a chair has
`sit: {release, aims}` beside `seat`; the chair's release carries no person package. `person.add`, `person.set`,
`person.options` and `person.measure` take a chair; the panel has controls for a person in a chair; the viewing check
takes an occupied chair as a seat with the desk's screens as its own displays. The task chair's seat is 0.437 m deep
instead of 0.49 m and it carries a cushion compression record and its cushion line measured on the mesh
([D-69](20-decisions/decision-log.md#d-69)).

**The demo.** Seven people: the supervisor seated at the supervisor desk (now 0.04 m above its lowest), Operator C at
operator desk B, a new Operator D at operator desk A; the two rig operators and the two standing people as before.

**Checked.** `bun run check` and `bun run dist` passed on the branch. New: 8 unit tests of the binding, 3 new and 4
changed tests of the demo, the demo's browser check extended to the seated people
([C-105 to C-107](40-method/checks.md#a-person-seated-in-a-task-chair-2026-12-01)). The viewing check on the demo:
32 findings at 5 seats, 9 outside.

**Reviewed.** Two rounds by an independent reviewer shown pictures only, the rig's seated operator as the benchmark:
pass for all three seated people in both lights, both rounds. Left open by the second round: the keyboard hands are
one stiff pose used five times, and small dark notches show at the shirt tail on the seat.

**A dead end.** Resting the operators' hands on the worktop in front of the keyboard, to shorten their reach: with the
palm on the surface the wrists sank up to 16 mm into the worktop. Dropped; the operators reach the keyboard with their
forearms laid over the desk.

**Not done.** No release, no push: the owner decides. A forward lean for a far reach; the frame cost of seven people.

Pages: [a person seated in a task chair](50-implementation/seated-in-a-chair.md),
[the control-room demo](50-implementation/control-room-demo.md), [several people](50-implementation/several-people.md).

## 2026-12-01 · Released: a person seated in the task chair

The owner approved the release after reading the result, in the coordinating session and again in the session that
built it. Release **20261201T191232Z-4e99843**, the second of the day (the first was 20261201T164505Z-cf973ce, to which
`bun run deploy --rollback` switches back).

How: the two commits of the branch `seat-at-desks` (6b40276, 4e99843) on top of 76bbd6b; `bun run deploy --dry-run` in
that worktree (all checks passed, 0 failures, 1 warning: the rig's 13 parameter records read by nothing; 518 s); pushed
to `origin/main`; `bun run deploy --prepared` (15 s; every live check passed, nothing rolled back).

Then, as a visitor does (*tested*, headless Chromium, once): the site answers revision 4e99843. `demo.open` on the public
site gives the control room with seven people: the two operators in the rigs, the supervisor seated in `chair-s`,
Operator C in `chair-b` and Operator D in `chair-a` (posture `seated`), and the two standing people; the supervisor
desk 0.04 m above its lowest, the chairs at 0.50, 0.43 and 0.48 m. All seven were drawn 5.4 s after the page opened.
The viewing check without arguments answered for 5 seats: 32 findings, 9 outside. `person.measure` gave 7.61 m from
the seated supervisor's eyes to the wall display. No message on the page.

Not changed by the release: the scene stored on the public site as "Examples / Control room" is still the small room.
Still open from the review: the stiff keyboard hands and the dark notches at the shirt tail on the seat
([a person seated in a task chair](50-implementation/seated-in-a-chair.md#the-visual-review)).

Pages: [a person seated in a task chair](50-implementation/seated-in-a-chair.md),
[the control-room demo](50-implementation/control-room-demo.md), [deployment](50-implementation/deployment.md).

## 2026-12-01 · Live screen content starts on on phones too

The owner opened the released demo on an iPhone and saw only the built-in screen pictures. That was the rule of the
live screen content feature, not a fault of the day's releases: a phone (a touch-only device with a screen under
600 CSS px on its shorter side) started with live content off. Asked whether phones should start with it on, the owner
said: "Turn on for phones".

**Changed.** Live content starts on in every browser unless that browser's own switch was set
(`viewer/src/room-content.ts` `liveStartsOn`; the phone rule `isPhone` is gone). *Settings › Live screen content* still
turns it off for one browser.

**Checked.** One unit test replaces the phone rule's. On a phone-sized, touch-only headless Chromium page (390 × 844,
the kind the old rule switched off) on a local server: the switch starts ticked and all nine screens of the demo show
their live content (*tested*, once).

**Not measured.** What the live frames cost a real phone (memory, frame rate, battery), and nothing was tried on an
iPhone itself. Not released with this entry.

Page: [live screen content](50-implementation/live-screen-content.md).

## 2026-12-01 · Released: live screen content starts on on phones

The owner: "Yes, release it". Release **20261201T205536Z-a0af5d4**, the third of the day (the one before is
20261201T191232Z-4e99843, to which `bun run deploy --rollback` switches back).

How: the commit a0af5d4 on top of a43ff2b; `bun run deploy --dry-run` (all checks passed, 0 failures, 1 warning: the
rig's 13 parameter records read by nothing; 503 s); pushed to `origin/main`; `bun run deploy --prepared` (18 s; every
live check passed, nothing rolled back).

Then on the public site, on a phone-sized, touch-only headless Chromium page (390 × 844; *tested*, once): the site
answers revision a0af5d4; the demo's seven people were drawn after 8.9 s; *Settings › Live screen content* starts
ticked; nine frames are on the page and the wall display shows the scenario's map. Three messages on the page, all
from outside addresses of a camera feed's provider that did not resolve, none from Synergon.

Not verified: a real iPhone, and what the live frames cost one.

Page: [live screen content](50-implementation/live-screen-content.md).

## 2026-12-01 · The operator desk reaches a standing height

The owner: "In the control room on prod, make the workstation on the right a stand-up station". The workstation on
the right of the shared example "Control room" is the operator desk. Its height adjustment had 5 cm of travel, so two
questions went to the owner. Answers: "Give the desk a standing range", then, shown that in the model the small
screens stand 8 cm under the large ones and those 11 cm under the canopy's spotlights, "Whole console rises"
([D-70](20-decisions/decision-log.md#d-70)).

**Built** (branch `standing-desk`, asset `operator-desk`, same edition `operator-desk@1`, new build 82d82705bb32:
11,422 triangles, 55 draw primitives, 141 numbers):

- One carriage rises 0 to 0.45 m: the desktop with what it carries and the rear wall above its base with canopy and
  large screens. Top 0.77 m to 1.22 m; canopy's upper edge 1.98 m to 2.43 m. Legs, the wall's open base, the
  equipment in it and the ports stay on the floor. Assumed; scripts pass `allowAssumed`.
- New, invented: two lifting columns of the wall, each in a fixed sleeve in the base; a top member on the base; a
  joint in the wall's side boards at the top of the base.
- The base is 10 cm deep instead of 12.5 cm (inside its range), and the foot of each small screen's post ends under
  the post.

**Reviewed** by two fresh, independent reviewers who saw only a packet of pictures and the photos:

1. **Reject.** With the wall's side boards rising whole, boards and columns hung in the air behind the desk.
2. After the base got the boards' lower lengths, the sleeves and the top member: **accept with minor fixes**, on
   three conditions. A screen post that would pass through the base's front panel as the lift starts: fixed, 9 mm
   clear over the first 8 cm by script. The raised heights in the description file: written into the carriage's
   label. A look at the lift moved in the viewer: made at the release (next entry).

The fixes after the second review were checked by the coordinator, not by a third reviewer. Left as they are: the leg
columns are plain slabs with 19 cm in the leg at full height; the joint in the side boards shows as a fine line.

**Checked:** the clearance sweep at both limits and all 64 corner poses finds nothing made worse; `bun run check`
(result with the release). **Not known, as before:** whether the real desk rises, how far, and what rises with it. In
the photos each side board looks like one piece from the floor up, so the real wall may not rise this way.

Pages: [the desk's overview](75-operator-desk/overview.md#raised-to-a-standing-height),
[questions for the site](75-operator-desk/questions-for-the-site.md).

## 2026-12-01 · Released: the operator desk at a standing height, and the example's desk raised

Released on the owner's choice of "give the desk a standing range ... release it to prod" (previous entry). Release
**20261201T225239Z-c26036a**, the fourth of the day (the one before is 20261201T205536Z-a0af5d4, to which
`bun run deploy --rollback` switches back).

How: the commit c26036a on top of 527b22a; `bun run deploy --dry-run` (all checks passed, 0 failures, 2 warnings: the
rig's 13 and the desk's 4 parameter records read by nothing; 504 s); pushed to `origin/main`;
`bun run deploy --prepared` (19 s; every live check passed, nothing rolled back). The public catalog lists the new
build `operator-desk@1#5d518426…` beside the earlier ones.

Then in the shared example "Control room" (`/workspaces/7cf0d04a-03fa-4600-8df3-47fd2b364b40`), three edits through
the scene's commands:

| Revision | Edit |
|---|---|
| 34 | the operator desk swapped to the new build (same place) |
| 35 | its lift set to 0.33 m: top at 1.10 m (an assumed adjustment; sent with `allowAssumed`) |
| 36 | a person added, standing 28 cm in front of the desk's front edge, facing it, looking at the middle small screen ("Standing operator", the median man) |

Seen on the public site (*tested*, once, in a browser): the desk stands raised with its wall, large screens and
canopy, the person stands at it with the top at about elbow height; the desk's card offers "Desk: height" among its
adjustments. A command that sets the lift without `allowAssumed` is refused with "Set allowAssumed to use
J_desk_height." In the model the standing person's eye is 0.99 m from the centre of the middle small screen.

Not checked: the viewing check does not assess standing viewers, so no viewing angles were judged for the standing
person. Undo: revisions 36, 35 and 34, newest first.


## 2026-12-02 · The demo's stations all show Leitbild

The owner: "in the synergon default model, put Leitbild screens on all stations instead of the default views". The
demo control room (`demo.open`, the `demo` template) now starts with the same Leitbild run on every flat screen of its
stations that still showed a built-in picture: operator desk B's five displays (*Unit 2 overview* and *Grid overview*
on the big screens; *Dashboard*, *Unit 1 overview*, *Unit 1 procedures* on the small ones) and the rigs' touchscreens
(*Unit 1 procedures* on Station A, *Dashboard* on Station B). Seven entries in `demo` of `server/live-apps.json`; one
run as before (13 Leitbild screens of one source).

Left as they were: the rigs' curved monitors keep Fieldwork's cameras, because a Leitbild page sends no pictures and a
curved screen shows only pages that do; the supervisor desk's display faces up at every tilt it has and is not offered
for content. Existing scenes, the shared example included, are not changed.

With 16 shows the viewer's cap of 12 live frames left the four furthest screens on a plate with the scenario's name,
so the cap is now 16 (`LIVE.maxFrames`). What it costs, measured once each in headless Chrome
([live screen content](50-implementation/live-screen-cost.md#running-cost-orbiting-and-a-still-camera)): still 60 → 57
fps, orbiting 43 → 36 fps, CPU with a still camera 51 → 119 % of one core, memory 1.2 → 2.2 GB. Seen locally
(*tested*, headless): all 16 screens report `showing` in the one run; pictures in `work/demo-leitbild/shots/`.
`server/live-content.test.ts` checks the control room's content and that the cap covers it. Updated: the demo's table
and the limits in [live screen content](50-implementation/live-screen-content.md#simulations),
[workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md), the agent guide.

## 2026-12-02 · Released: the demo's stations all show Leitbild

Released on the owner's "Yes, release it" (previous entry). Release **20261202T092723Z-be2081d** (the one before is
20261201T225239Z-c26036a, to which `bun run deploy --rollback` switches back).

How: the commit be2081d on top of 8db043a; `bun run deploy --dry-run` (all checks passed, 0 failures, 2 warnings: the
rig's 13 and the desk's 4 parameter records read by nothing; 495 s); pushed to `origin/main`;
`bun run deploy --prepared` (17 s; every live check passed, nothing rolled back).

Seen on the public site (*tested*, once, headless Chrome as a visitor): a new demo (`demo.open`) has 16 shows, 13 of
them in one Leitbild source; the open page held 16 frames, and after a minute every one of the 16 screens reported
`showing` (operator desk B's five, both rigs' touchscreens, desk A's five, the wall, the freestanding display and the
two Fieldwork cameras). The only page messages were the IFE homepage's own video network probes, as before. Not
checked: an iPad or a slower laptop with 16 frames.

## 2026-12-02 · A game controller steers the views

The owner asked to control Synergon's 3D views with an Xbox controller on Windows and Mac. The scene view now reads game
controllers through the browser's Gamepad interface (`viewer/src/gamepad.ts`), which reports an Xbox controller in its
standard layout in Chrome and Edge on Windows and macOS, in Firefox on Windows and in Safari on macOS; a Mac
connects Xbox One S and Series controllers by Bluetooth, and from macOS 15 by cable. The left stick moves over the floor, the right stick turns and tilts (in the
operator's eye both sticks look around), the triggers zoom, the D-pad raises or lowers the view; Y fits, LB and RB step
through the named views, X switches the operator's eye, B leaves it, the View button switches plan and 3D, and the Menu
button opens the list of controls under Settings. The floor plan pans and zooms with it too. Nothing runs while no
controller is connected, and nothing is drawn while it rests. A controller the browser does not report in the standard
layout is named in a notice, not misread. The asset render harness (`viewer/index.html`) is not released and was left
as it was.

New checks C-108 (a simulated controller on the demo scene, broken on purpose once) and C-109 (unit tests). Tested only
with a simulated controller in headless Chromium; no physical controller has been tried yet.

Pages: [scene editor](50-implementation/room-layout.md#game-controller), [checks](40-method/checks.md#the-game-controller-2026-12-02).

## 2026-12-02 · Released: the game controller

Release 408cc27 put the game controller on the public site. The release was built from a clean checkout of the merge
(its self-test and the private-file check passed); the full check had passed twice on the branch, and typecheck, the
viewer tests and the controller check (C-108) passed on the merged tree. The owner asked to deploy at once and to treat
timeouts as expected while the machine is busy, so the dry run's second full check was stopped before it ended. The
deploy's own live checks passed. Looked at on the public site in a headless browser with a simulated controller: the
connect note, the sticks moving the 3D view, RB to *Front · south*, the View button to the plan and back, the Menu
button opening the controls, no page error. No physical controller has been tried yet.

Pages: [scene editor](50-implementation/room-layout.md#game-controller).

## 2026-12-02 · No door line on selection; Use closes the floating card

The owner found the line from a selected object to the door confusing. Selecting an object no longer draws it, in the
floor plan or in 3D; the doorway clearance stays in the object's panel and the Measure tab, and a measurement chosen
there still draws its line. Pressing *Use* on a screen's floating card now closes the card once the screen is in use;
a card docked in the side panel stays and its button becomes *Done*. Tried in the demo scene: Station A selected in
both views shows only its outline; *Use* on the wall display's floating card opened the screen and the card went away,
and *Done* turned the view back.

Pages: [scene editor](50-implementation/room-layout.md), [live screen content](50-implementation/live-screen-content.md).

## 2026-12-02 · Released: no door line on selection; Use closes the floating card

Release 8b0c19f put both changes on the public site, on top of the game controller. The owner asked to deploy at once
and to ignore tests that time out while the machine is busy. The dry run's full check failed on one server test only:
it ran past its 20 s limit with the load average above 20, and it does not touch the viewer. Its other 48 parts
passed, including every browser check. The release was then built by hand from a clean checkout of the commit (the
model, the wiki images, the wiki and `dist`, whose self-test passed) and sent with `bun run deploy --prepared`. All
the deploy's live checks passed. The public site's bundle has no "to door" label left and has the new *Use* code.

One slip on the way: a first `--prepared` (release 2253150) went out after a push to `main` had been refused, because
another session had pushed a log entry in between. The same change was rebased onto that entry, pushed and deployed
again as 8b0c19f, so the public site serves a commit that is on `main`. Gate each release step on its exit code (see
the memory on releases).

Pages: [scene editor](50-implementation/room-layout.md), [live screen content](50-implementation/live-screen-content.md).

## 2026-12-02 · A brighter demo: lighter fabrics, edges, upholstery and platforms; more fill in the lighting view

The owner, with a picture of the demo: "a lot of the things in synergon are now too dark", asking for slightly brighter
fabric on the chairs and the sides of the control station, a lighter pedestal for the rig, and more light if needed,
"to make it look clearer to identify things in a demo".

The demo opens in the lighting view, whose fill was set for the small room; the control room is larger, higher and
gets less ceiling light per square metre. Changed ([D-71](20-decisions/decision-log.md#d-71)):

- The task chair's fabric, shells and armrest pads, the operator desk's end screens and the supervisor desk's modesty
  panel (one navy-blue fabric, `#1d2742` → `#4a5c80`), both desks' anthracite edges and frames, the rig's upholstery and
  deck lighter; the rig's plinth a dark grey material of its own instead of the black plastic. New builds of the four
  assets, same editions.
- In the lighting view the sky and environment fill 2.5 times as strong and the ceiling lights a third brighter. These
  numbers, and daylight's, now live in `assets/manikin/params/runtime-lighting.toml` instead of the code; daylight is
  unchanged.

Chosen by eye from headless pictures of the demo (overview, two close views, eye height at desk B, daylight too), first
changed live in the page, then from the real build; before and after are on
[the light in the 3D view](50-implementation/lighting.md#brighter-for-demos-2026-12-02). Not reviewed by the independent
designer. The people's dark clothes are unchanged. Scenes saved before keep the old colours until their objects are
swapped to the new builds; the light changes everywhere.

Pages: [the light in the 3D view](50-implementation/lighting.md), [asset contract](40-method/asset-contract.md#7-materials-palette),
[decision log](20-decisions/decision-log.md#d-71).


## 2026-12-02 · Released: the brighter demo

The owner: "when finished, deploy ... timeouts can be expected and should be ignored. deploy asap". Release
**20261202T102155Z-aed5dd0** (the one before is 20261202T101634Z-8b0c19f, to which `bun run deploy --rollback` switches
back).

How: the full check ran twice on this commit's change (once alone, once as the deploy's dry run with `CI=1`'s longer
browser timeouts, the machine heavily loaded). Everything passed both times except three server tests that ran out of
time under the load (`room-person-controls` 20 s, `assess-check`, the public report budget); run alone they pass, 19 of
19. The dry run therefore refused, and its build steps were run by hand from the clean commit (build, documentation
images, wiki, `bun run dist`, whose own check passed), with `SYNERGON_DEMO_CONTENT=off`: with the demo's live screens on,
a third-party web page on one of them probes CDN hosts that do not exist in DNS, and the console error fails the check.
Then rebased on 8b0c19f (released meanwhile by another session; type check and 175 unit tests passed), pushed to
`origin/main`, `bun run deploy --prepared` (17 s, every live check passed).

Seen on the public site (*tested*, headless Chromium, once): "Open demo" gives a scene whose rigs, desks and chairs are
the new builds, in the lighting view, with the lighter fabrics, edges and platforms. The shared example "Control room"
(`/workspaces/7cf0d04a-03fa-4600-8df3-47fd2b364b40`, revision 36) still has its stations and desk on the earlier builds:
it shows the brighter light but the old colours until those objects are swapped.

## 2026-12-02 · The shared example "Control room" on the new builds

The owner: "Yes, swap them". In the shared example "Control room"
(`/workspaces/7cf0d04a-03fa-4600-8df3-47fd2b364b40`), four edits through the scene's commands (`instances.swap`):

| Revision | Edit |
|---|---|
| 37 | Station A swapped to the current build of `rig-b@1` (same place) |
| 38 | Station B, the same |
| 39 | Station C, the same |
| 40 | the operator desk swapped to the current build of `operator-desk@1`; its lift kept at 0.33 m |

Seen on the public site (*tested*, headless Chromium, once): the three rigs with the grey platform, the desk with the
lighter end screens and still raised, the seated operator at Station A and the standing operator at the desk; no page
error. Each edit can be undone by its revision.

## 2026-12-02 · Phones start with live screen content off again; a crash guard

The owner: "synergon is tripping up on my iphone, presumably bc of too many reloads". The cause was memory, not the
reloads: since 2026-12-01 phones started with live screen content on, and since this morning the demo frames 16 live
pages. Measured in Playwright's WebKit at an iPhone 15 Pro's screen on a local server framing the production apps (one
sample each): with live content off the demo needs about 0.7 GB in WebKit's page process and 0.6 GB in its graphics
process; with it on, 2.9 GB and 6.5 GB; one Leitbild map alone takes it to 1.5 and 1.3 GB, and at pixel ratio 1 the
16 pages still need 2.5 GB. Safari on an iPhone ends a page at about 1.5 to 2 GB and loads it again until it shows "A
problem repeatedly occurred", which is the reloading the owner saw.

**Changed.** A phone (a touch-only device whose screen is under 600 CSS px on its shorter side, the rule of before
2026-12-01) starts with live content off; its Settings hint says why. A browser's own switch still wins, so a phone
can tick it. A crash guard: while a tab shows live frames in front its session storage holds a mark, removed when the
page unloads, is hidden or drops its frames; a page that finds the mark (its predecessor in the tab was ended, as
Safari ends a page out of memory) turns this browser's switch off, and the status lines say why. So no device loops.
`viewer/src/room-content.ts` (`isPhone`, `liveStartsOn`, `liveGuard`), `viewer/src/room-frames.ts`,
`viewer/src/room-app.ts`, `viewer/src/room-workspace-tools.ts`.

**Checked.** Unit tests for the phone rule, the start and the guard. The browser check *live screen content* gained a
step (30 in all, all passed): a tab whose page process Chrome's debugger crashed while it showed live frames loads
again with the switch off and the sentence, ticking it brings the frames back, and an ordinary reload keeps them. In
WebKit at an iPhone's screen (*tested*, once): a new browser opens the demo with no live frames, the switch unticked
and the hint shown, at 0.73 GB (page) and 0.62 GB (graphics). Ending WebKit's page process was tried as well, but
the test browser cannot reload a crashed tab.

**Not verified.** An iPhone itself: neither the phone's start nor the guard after a real Safari reload. Expected
there: a phone whose switch was never set opens with the built-in pictures; one whose switch was ticked earlier ends
once more at most, and the reloaded page starts with the switch off.

Page: [live screen content](50-implementation/live-screen-content.md#phones),
[scene editor](50-implementation/room-layout.md).

## 2026-12-02 · Released: phones start with live screen content off again; a crash guard

The owner: "Yes, release it". Release **20261202T124928Z-5786958**, on top of the brighter demo (the one before is
20261202T102155Z-aed5dd0, to which `bun run deploy --rollback` switches back).

How: the commit rebased onto `origin/main` (only this log conflicted; both entries kept); `bun run deploy --dry-run`
from a clean worktree of 5786958 (every check passed; 466 s); pushed to `main`; `bun run deploy --prepared` (15 s;
all 19 live checks passed, nothing rolled back).

Then on the public site in Playwright's WebKit (*tested*, once each): the server answers revision 5786958. At an iPhone
15 Pro's screen a new browser's demo opens with no live frames, the switch unticked and the phone's hint; at 1280 × 800
the same demo frames all 16 screens, the switch ticked and the crash guard's mark set. No page errors, no crash.

Not verified: an iPhone itself.

Page: [live screen content](50-implementation/live-screen-content.md#phones).

## 2026-12-02 · A scene's people breathe, blink and move their eyes

The owner: "the avatars were built with breathing and eye movements, they seem to be gone now". They were never lost:
only the single station's viewer runs them, and the scene editor (since 2026-11-26) posed each person at a fixed
time and drew it still. Standing people had no breathing at all.

**Changed** (branch `people-alive`, not released). `viewer/src/room-people-motion.ts` moves the people who are large enough on
the screen, redraws only their part of the view, and holds everyone still in the whole-room view, in the plan, while the camera
moves and for systems set to less motion. Two faults of the motion code fixed on the way: the head's spring at long
steps and the eyes' world azimuth at the half-turn. The numbers are records in `runtime-person.toml` `[runtime]` `room_*`.

**Checked.** New browser check *people move* (`tools/room-people-motion-check.ts`, in `bun run check`). Frame pace in Chrome
and Firefox is the same with and without motion; WebKit is slower near a person (table on the page).

**Not verified:** live screens on beside moving people, an iPhone or iPad, Windows, battery use; the designer has not looked at it.

Page: [several people](50-implementation/several-people.md#the-people-move).

## 2026-12-02 · Released: a scene's people breathe, blink and move their eyes

The owner: "Yes, release it". Release **20261202T165520Z-990e4e0**, on top of the phones' start and the crash guard (the one
before is 20261202T124928Z-5786958, to which `bun run deploy --rollback` switches back).

How: `bun run deploy --dry-run` from a clean worktree of 990e4e0 (every check passed in one run, 506 s, with the new *people
move*); pushed to `main`; `bun run deploy --prepared` (67.5 s; all 19 live checks passed, nothing rolled back).

Then on the public site, read only (*tested*, headless Chromium and Firefox, 1470 × 790 at DPR 2, once each): the shared
example "Control room" from beside its standing operator. In 9 s up to 11 % (Chromium) and 8 % (Firefox) of the pixels in a
260 × 420 px part about the operator changed; with `?person_idle=0` none. Frame pace p95 17 and 18 ms, the same without motion (18 and 18 ms). No
page errors.

Not verified: live screens beside moving people (that scene had none on), an iPhone or iPad, Windows, battery use; the designer has not
looked at the motion. Safari's engine is a little slower near people (the table on the page).

Page: [several people](50-implementation/several-people.md#the-people-move).

## 2026-12-02 · Campaign: audit, adversarial review, release A built

The owner asked for a fundamental cleanup, simplification and performance campaign ([the words](10-request/original-request.md)).
Ten specialist agents audited the system section by section, with measurements and prototypes; six fresh agents then attacked the
report. They refuted several of its numbers (the "541 requests" of one opening were about 150 transfers and 368 cache hits; the
"380 MB heap" counted 353 MB of buffers twice) and cut four large ideas ([D-72](20-decisions/decision-log.md#d-72)).

**Built** (branch `campaign`, three lanes). Server: the creation limit in the store, so every door counts; the undo history bounded at
512 KB; damaged or newer files left out and counted; the library's compressed files bounded at 48 MB; the live channel compressed and
ended streams given back their place; one server per data folder and port; an asset added without a place goes to a free one. Viewer:
reconnecting through `live-connection.ts`; edits and drags that touch what they change; the credit of the people's clothes; the homepage
fetches the demo while it is read (up to 17.6 MB, once per browser and release; not on a touch screen, a slow line or with data
saving). Tools: one check at a time on the Mac, a receipt that a release asks for, no browser that outlives its tool, the automatic
switch-back asks whether the older release can read the data.

**Not done:** other views on the demo's repeated screens (item 13: it saves no frames); H14 on the host; `keepReleases` stayed 5 for
release A, since the deploy key cannot read the host's free space.

The owner, during the build: no old releases on the server and no backward compatibility from release B on ([D-73](20-decisions/decision-log.md#d-73)).

## 2026-12-02 · Released: campaign release A

Release **20261202T211902Z-1b6683d** (the one before is 20261202T165520Z-990e4e0; 5 releases are on the server).

How: a whole `bun run check` on 1b6683d (627 s, 0 failures), then `bun run deploy --dry-run` on the same files (its check 620 s, 0 failures, mains power,
no sleep); pushed to `main`; `bun run deploy --prepared` (18.5 s; all 19 live checks passed, nothing switched back). The first whole check, on 07acae4,
had one failure: the release's own page test waited for the hidden floor plan, which is no longer drawn while the 3D view is shown.
Besides the checks: two browsers on one scene after 200 edits by a third client were identical in the plan and in 3D; a page opened
afterwards differed in 5 pixels of 1.3 million, at the same places with the code from before. A first visit without compiled shaders
took as long as before (12.4 and 12.5 s before, 13.9 and 12.1 s after; release D is about that).

On the public site afterwards, read only (*tested*): `api/health` says 0 unreadable scenes and 0 scenes that miss an edition, over all stored
scenes; the live channel arrives compressed and at once through the web server (first scene after 0.12 s, the keep-alive after 15 s);
`/deploy-receipt.json`, which releases made with `--prepared` had published (server paths and commands, no key), answers 404; the shared
example opens in 3D with both people and no page error.

Not verified: a stream's 512 KB end and return on the real server, the memory test H14 on the host, phones, Windows, a visible window.

## 2026-12-02 · Campaign: release B built (not yet live)

**Server half.** Ten minutes after a start the public server makes one copy of the project folders, moves every stored scene and named
version to the current format and the current builds of its assets, and deletes each build that no stored file names. Tested with
a library like production's (56 editions, 530 scenes): archive 806 → 40 MB, start 1.1 → 0.19 s, memory after a start 346-387 → 105 MB (from the second start on).
108 of 113 scenes moved and 5 were already current; room, placements, adjustments, people, content, cables and lighting were the same in every moved one, 573 eye
points unmoved, 0 values limited. 94 runs killed in the middle ended in the same result as an uninterrupted one. The public server keeps only the live release; `--rollback` is gone.
The owner confirmed the move and the deletion by name ([D-73](20-decisions/decision-log.md#d-73)).

**People half.** One package per page for each person family (geometry, textures, shape data); each person keeps its own joints,
inverse bind matrices, materials, and shape-baked positions and normals. Whole textures come above 500 device pixels per metre, and otherwise when the page is idle. Three pairs on
mains power, other jobs running: whole browser footprint 1,824-1,833 → 1,019-1,026 MB, array buffers 353 → 100 MB, people's requests 455 → 145, all seven shown after
2.2-2.6 → 1.7-2.0 s (cold and warm); a frame and the orbit rate did not change measurably. 26 of 27 fixed views are within 1 level of the pictures from before; the plan differed in 0.003 % of
pixels in one run, where the browser itself draws the old build alike. Values of `person.measure` and the viewing check: 4,642 numbers, 0 different.

**Two faults found.** A refitted hand took the thumb of whoever was posed last (fixed, with a test). The solver's finger clamp continues from the last
solve, so little fingers open a little further with every re-pose (**open**: the fix changes the fingers by 7° and needs new reference pictures and
the designer).

**Also.** The address of the people's files leaves out the number records (`manikin/params/`), so a changed number does not make every
browser download the people again. The homepage fetches 11.4 MB ahead instead of 17.6 MB (no top halves of textures).


## 2026-12-03 · Released: campaign release B, and the first housekeeping on the public site

Release **20261202T225250Z-51fc174**, live at 00:02. `bun run deploy --dry-run` (its check 692.7 s, 61 results, 0 failures, mains power), pushed to
`main`, `bun run deploy --prepared` (19.3 s; every live check passed, nothing switched back). The five other release folders were deleted, so only the live one is on the server.

**Housekeeping**, started by the server ten minutes later: 56 builds before, **17 after** (12 current and 5 kept), 0 scenes that could not be moved, 0 adjustments
limited, 0 unreadable. The shared example "Control room" went from revision 40 to 41 on the current builds and is otherwise the same
as before (compared field by field). At 00:31 the server did not yet report `done`: by its code a scene that someone has open is moved at a later round, and 5 old builds
are still named somewhere (a page that is open keeps its scene on the old builds until it is closed). How many scenes the other, unlisted workspaces hold is not public, so it is not recorded here.

Pictures before the release: 26 of 27 fixed views within 1 level of the old code; the plan has two versions 140 pixels apart that the old
and the new code both draw (the browser's, not ours).

Not verified: a phone, Windows, a visible window, live screens on, the designer's eye.

## 2026-12-03 · Campaign: release C built (not yet live)

The single-station product is gone (server, page, commands, MCP, command line, its checks and tests, six wiki pages): 155 files, 1,645 lines
added and 11,333 removed on its branch. First its report came to scenes as `person.report` (the same numbers as the old command for the same pose, as
a table in `server/person-report.test.ts`), and the tests that guard the public server were ported; six guards were removed one at a time, and each removal made its test fail.

531 unit tests pass on the code merged with release B; 26 of 27 fixed views are within 1 level of the old code and the plan has its known two versions.
Three commits that stop reading old data (the retired room database, scene format /1, the `before-` copy) wait until the housekeeping on the public site says `done`.

## 2026-12-03 · Released: campaign release C

Release **20261202T233507Z-4416532**, live at 00:44. `bun run deploy --dry-run` (its check 663.4 s, 58 results, 0 failures, mains power), pushed to
`main`, `bun run deploy --prepared` (17.7 s; every live check passed, nothing switched back). On the public site afterwards: `person.report` answers for the shared
example, `/api/session`, `/api/doc`, `/mcp` and `/workspaces` answer 404, and the example opens in 3D without page errors.

Housekeeping of release B: at 00:33 still not `done`, with 5 old builds kept; the restart begins a new ten-minute wait. A scene that someone has open is not moved.

## 2026-12-03 · Campaign: release D built

A first visit to the 3D view: the light table, the build queue, the first look of the room and the "full look is there" signal ([D-75](20-decisions/decision-log.md#d-75),
[numbers](50-implementation/timeline-and-performance.md#a-first-visit-2026-12-03)). A fresh designer judged the pictures and vetoed one thing: the pointing man was shown with his
arms down for 3 s (the release before did it too); fixed, and the veto lifted from new pictures. A fresh reviewer proved three dead ends in the queue; fixed, each with a case
in `tools/room-programs-check.ts` that fails on the code before ([L-56](60-lessons/lessons-learned.md#l-56)).

Also: the live channel's first event says the site's release, and a page that reconnects to another one offers to load itself again. The message card moves to the lower edge once
the room is drawn. "Save picture" says that it waits for the full look.

Left as they are: about 7 s of empty chair when a link opens on a face; a ragged dark fringe under one monitor in the first look; the finger drift ([release B's entry](#2026-12-02--campaign-release-b-built-not-yet-live) has it).
Not verified: a phone, Windows, real Safari.

## 2026-12-03 · Released: campaign release D

Release **20261203T032147Z-f862ee9**, live at about 04:30. `bun run deploy --dry-run` (its check 728.9 s, 59 results, 0 failures, on battery; its temporary folder on a disk image
of its own, because the Mac had less than 5 % free and a public server refuses edits then), pushed to `main`, `bun run deploy --prepared` (14.7 s; every live check passed, nothing
switched back). Two checks before it failed and the gate refused each: the live content check looked 0.3 s after a lost graphics context, too early for programs built a few at a
time (it now waits for the view's signal, and the view no longer says "full" over the empty canvas), and a test of the release tools raced with a process that ended by itself.

On the live site afterwards: homepage and shared example open in 3D in headless Chrome without page errors, both people of the example there. The next deploy is the first that open
pages of this release will notice: they offer to reload.

Housekeeping of release B is still not `done` (someone has an old scene open), so the three commits that stop reading old data still wait.

## 2026-12-03 · Campaign: the final measurement

The code the campaign started from against release D, in pairs on the same Mac, written up with the corrections, what was not reached or tested and the owner's open decisions in
[the campaign's results](70-results/performance-campaign.md). The first run used the wrong starting commit (`5405363`); repeated against `0a719a8`.

## 2026-12-03 · Campaign: the housekeeping counted every open scene

At 06:42 the public site still said `done: false`, two hours after release D. The entries above explained it with an old scene that someone has open. That was inferred, not seen, and
the code did not support it: a round skipped **every** scene with an open page before looking at it, so one open scene that was current already was enough. On a site in use `done` could
stay false for good, and the three commits that wait for it with it.

Now an open scene is looked at without being written, and counts as open only when something of it would be moved (an older build in the scene or its Undo history, or the old scene
format). The new case in `server/housekeeping.test.ts` fails on the code before. Nothing was lost by the fault: an open scene was never written, and builds that a file names were kept.

## 2026-12-03 · Released: the housekeeping's `done`

Release **20261203T054659Z-100c3d5**, live at 06:57. Full check 716.3 s, 59 results, 0 failures, on mains; pushed to `main`, `bun run deploy --prepared` (15.5 s; every live check passed). On the live
site afterwards: homepage and shared example open in 3D in headless Chrome without page errors, both people there, full look.

From the first round (07:07) to 08:27 the site still said `done: false`, with nothing unreadable, nothing staying and 5 old builds kept. With this release that stands for an open scene that has
something to move. Whose page it is cannot be seen from outside; it is not the shared example (no open page at 08:27). Checked against a fault of our own: on copies of 60 local scenes one
round moved all of them, and a second look, also after a restart, found nothing more to move. The three commits that stop reading old data wait on `campaign-e`, rebased onto this release.

## 2026-12-03 · Campaign: release E built

At 09:48 the public site's housekeeping said `done: true`: nothing stopped, nothing unreadable, nothing staying, 4 old builds kept. That was the gate for the three commits that had waited since release B:

1. the retired room database (`rooms-v1.sqlite`) is no longer read;
2. only scene format `synergon-room/2` is read, from storage, named versions and project files;
3. no copy of the project folders is made any more, and release B's (`before-<time>/`) is deleted in the first housekeeping round, ten minutes after the start. The owner said yes to
   deleting it for good (2026-12-03).

Local data folders that still hold format /1 or the retired database do not open any more. Saved assessments never went through the old reader, so nothing changes for them.

## 2026-12-03 · Released: campaign release E, and the campaign ends

Release **20261203T085150Z-a01ec0d**, live at 10:02. Full check 735 s, 59 results, 0 failures, on battery; pushed to `main`, `bun run deploy --prepared` (17.8 s; every live check passed). The new code,
which reads only `synergon-room/2`, skipped no project or scene and found none unreadable. Homepage and shared example open in 3D in headless Chrome without page errors.

The first housekeeping round was over at 10:12: `done: true`, nothing stopped, 4 old builds kept because stored files name them. The safety copy (`before-<time>/`) is deleted by the code's
order: it is the round's first step, and an error there would have shown as `stopped`. It was not seen on the host itself, because the deploy key may not list that folder (one attempt, refused and
in the host's log).

Left for the next release: the line in `server/housekeeping.ts` that deletes `before-*` has nothing to do any more.

## 2026-12-03 · The finger drift, found and fixed (not released)

The fault left open by release B: a person at a desk had its little fingers opened a little further every time it was posed again. Reproduced on the control-room demo, joint by joint: only the
supervisor, both hands, the middle and tip joints of the little fingers, 16° open in release D's first picture and 30° and 40° after five rounds of turning the chairs and back. The entries
above say 7°; that was about one solve (8°). The earlier trial's "one finger by 40°" is the same finger: the tip joint of both little fingers of the median man, and only
in a solve with a time step of 0, as the trial's probe took it; a drawn still with that patch has 8°.

The clamp gave way to the solver's stand-in joystick, which a task chair does not have. It now works only for a hand on its way onto or off a grip ([D-76](20-decisions/decision-log.md#d-76)), and the second
solve that kept the old look is gone. Three tests fail on the code before: one of the chair binding, the chairs turned and turned back in the control-room check, everybody's skin after
moving and resting in the people-move check. 23,728 measured numbers are the same; of the pictures only the supervisor's hands differ. A fresh designer agent,
shown three unlabelled versions, passed the new one and vetoed the one after five rounds; it also said that the hands as a whole are still below the benchmark (the rig's fingers beside the joystick first).

`bun run check`: 0 failures, 748.9 s. Not pushed, not released.

Found beside it and left: the same stand-in pushes resting palms off their place (3 to 4 mm for the supervisor, up to 80 mm at a worktop without a keyboard). Details:
[the little finger](50-implementation/several-people.md#the-little-finger-that-kept-opening).

## 2026-12-03 · The finger fix merged with release E; a false 502 in the check

`main` (release E) merged into the finger fix; only the end of this log conflicted. The first full check of the merged code had one failure, `dist`: two large textures of a person "failed with 502".
The site and the finger fix had no part in it. The check's stand-in site (`tools/dist.ts`) passes the browser's abort on to the server and wrote every broken request down as a server that does not answer, also
when the browser had only left the page. A person's large textures come after the full look, so closing the scene page could cut them off. A request the browser left is not logged any more; a server that does not answer
still is 502. The new case in `tools/gate.test.ts` fails on the code before; `bun run dist` passed three times in a row without the fix too, so it was a race.

## 2026-12-03 · Released: the finger fix

Release **20261203T094523Z-4d4b72e**, live at 10:55. Full check 750.7 s, 59 results, 0 failures, on battery; pushed to `main`, `bun run deploy --prepared` (17.6 s; every live check passed). The bundle with
the solver that the live site serves has the released file's hash. The shared example opened five times in headless Chrome without page errors. The first visit, about half a minute after the deploy,
still showed "Placing people (0 of 2)" after 12 s; in the four after it both people were complete, in the three timed ones after 1.9 to 5.9 s. The cause of the slow one was not found.

Not looked at on the live site: the supervisor's hands themselves. The shared example has nobody in a task chair, and a demo scene would have been stored on the server. The control-room check of the
full check covers them on the same code.

## 2026-12-03 · Live screens that overlap

The owner, with a screenshot of operator desk A: the wall display's content was "clipping the workstation screens even though the wall screen should be behind", with the request to fix it and to find the root
cause so that it does not happen again. Reproduced on the demo with plain-coloured pages (from the desk's side, the red wall page filled both large screens of desk A wherever the two overlapped).

Cause: the pages lie under the 3D canvas and were stacked as they had been added, not by depth ([F-36](60-lessons/failures-and-fixes.md#f-36), [L-58](60-lessons/lessons-learned.md#l-58)). They are now stacked as the
screens stand in the room, on every render. New browser check [C-116](40-method/checks.md#live-screens-that-overlap-2026-12-03) and five unit tests; the check fails with either part of the fix taken out. The older live content check passes (its two assertions that
no frame has a z-index now say: none above the canvas).

In Playwright's Firefox one view of desk A was right. In Playwright's WebKit the stacking was right too, but its pictures show the pages skewed off their screens, the same with and without this change. The skew
looks like WebKit's screenshots leaving out the perspective part; real Safari was not looked at. Frame rate was not measured.

The first release check of it failed in the distribution's own verification, with 502 for two texture files. The new overlap check passed. The 502 was the stand-in site's: it logged requests that the page
itself had given up as a server that did not answer ([F-37](60-lessons/failures-and-fixes.md#f-37)); the finger fix's release, above, corrects it.

## 2026-12-03 · Released: live screens that overlap

Release **20261203T100606Z-6a51043**, live at 11:20. Full check 1,311 s on a busy Mac, 60 results, 0 failures, on mains; pushed to `main`, `bun run deploy --prepared` (22.8 s; every live check passed). The live
site's `room-entry.js` is the built one. The shared example, which has no live pages on its screens, opened three times in headless Chrome without page errors, both people there, full look after 4.6 to 12.0 s;
"Placing people" did not stay. The overlap itself was looked at on the furnished demo from the same code on a local server with the real Leitbild pages, from near the owner's viewpoint: the desk's dashboard
covers the wall's map. Not looked at: the owner's own scene on the live site, real Safari, phones.

## 2026-12-03 · A page checks on every open that it is of the live release

The owner: "my phone only shows the default screens and not the Leitbild screens", and "we need a universal check that when a
client opens a page it checks if its on the latest version, and only then uses the cached app and data".

**The phone.** Not a cached version: since 2026-12-02 a phone starts with live screen content off, because the live pages need
more memory than an iPhone gives a page ([phones](50-implementation/live-screen-content.md#phones)). Seen on the public site
(*tested*, headless WebKit, once): at an iPhone 15 Pro's screen a new browser's demo has no live frames, at 1280 × 800 all 16.

**The gap.** Pages were asked for anew at every visit and their files have versioned addresses, but a page that the browser
kept (a restored tab, back) was never compared: its first connection took the server's release for its own.

**Changed.** A released page names its release and compares it with the server's before the app starts; an older one loads
itself again, once per release. `viewer/release-entry.js`, `tools/room-dist.ts`, `tools/dist.ts`.

**Checked.** `tools/room-release-check.ts` (new, in `bun run check`), which fails with the earlier `release-entry.js`.

**Not verified.** Safari on an iPhone restoring a tab. A page from before this release has no release number and is not compared.

Page: [workspaces, projects, scenes](50-implementation/workspaces-projects-scenes.md), [checks](40-method/checks.md).

## 2026-12-03 · Released: a page checks on every open that it is of the live release

The owner: "Yes, release it". Release **20261203T114746Z-4378644**, on top of the live screens that overlap
(20261203T100606Z-6a51043, deleted from the server as every earlier release is).

How: the commit rebased onto `origin/main` (only this log conflicted; both entries kept); `bun run deploy --dry-run` from
the clean commit (61 results, none failed; 837 s); pushed to `main`; `bun run deploy --prepared` (18 s; the server
answers revision 4378644, nothing switched back).

Then on the public site (*tested*, once each, headless WebKit at an iPhone 15 Pro's screen and headless Chromium at
1280 × 800): the page names release 4378644 and loads once; a page handed out with another release's name, as a
browser's kept copy would be, loads itself again once and then starts its app, with no loop. At the phone's screen
the demo's scene page reaches its full look with no live frames and no page error.

Not verified: Safari on an iPhone restoring a tab. A page from before this release names no release and is not compared.

Page: [workspaces, projects, scenes](50-implementation/workspaces-projects-scenes.md).

## 2026-12-03 · Resting palms lie where they are told (not released)

Asked for by the owner. A hand resting at a desk was pushed aside by the solver's stand-in joystick, which a task chair does not have. The chair binding now says that there is none ([D-77](20-decisions/decision-log.md#d-77)).
Compared before and after: 63,814 numbers, 604 differ, all of them hand, wrist, elbow and forearm values of people in chairs (636 with the 32 release ids, fingerprints and texts of the viewing check, because the rig's release carries the person's parameters); 67 resting hands were up to 45 mm off their place and are 0 now, none is further away.
The new test fails on the code before. A fresh designer agent, shown both versions unlabelled, passed it and vetoed the version before (third round; a crease at the thumb's web stays). [Resting palms](50-implementation/seated-in-a-chair.md#resting-palms-2026-12-03).

## 2026-12-03 · The operators' fingers lie on the joysticks (not released)

Asked for by the owner with the palms. In rooms the fingers wrapped the handle's largest radius and stood beside it, because only the asset viewer knew its real shape. The rig's build now writes the cross-section into the description
file, the hand keeps its place on the handle at every lean, and a hand whose arm is too short lies beside the handle instead of in it ([D-78](20-decisions/decision-log.md#d-78)). The deepest overlap over 280 hands is 4.4 mm, against 17.
With the joysticks let go no measured number moves; with them leaned a few do, all listed. New tests (C-117) fail on the code before. A fresh designer agent, shown both versions unlabelled, passed it in all three groups and vetoed the version before (third round).
[Hands on the joysticks](50-implementation/person-in-viewer.md#hands-on-the-joysticks-in-a-room-2026-12-03).

## 2026-12-03 · Released: resting palms and the operators' fingers

Release **20261203T130551Z-6f089c0**, live at 14:16, on the owner's yes ("Yes, release"). `bun run deploy --dry-run` (its check 785.6 s, 61 results, 0 failures, on mains), pushed to `main`, `bun run deploy --prepared`
(15.8 s; every live check passed, nothing switched back). It holds [D-77](20-decisions/decision-log.md#d-77) and [D-78](20-decisions/decision-log.md#d-78), both passed by designer agents.

It is a new build of `rig-b@1`. The first housekeeping round was through at 14:27: `done` true, 0 stay, 0 limited, 0 unreadable, 4 builds kept (as before). The shared example moved by itself from the old build to the new one (version 43).
On the live site in headless Chrome: the example opened three times without page errors, both people there, full look; with the new build the seated operator's fingers close round the right joystick, seen from close. Not looked at: the owner's own scenes, a phone, real Safari.

## 2026-12-03 · The room lets go of what it no longer needs (not released)

Asked for by the owner after an iPhone's Safari kept ending and reloading the demo. In WebKit at an iPhone's screen the room held 606 to 684 MB. Three things in it now go once they are not needed, and come back by themselves
([the room's memory](50-implementation/room-memory.md)): the people's eight decoder workers end 10 s after the last file they decoded; the pictures behind the textures (the assets' decoded pictures, the levels of the people's textures, the body masks) go once the graphics chip has them, and come back before anything is drawn when a lost graphics context returns, the assets' from the model files the page keeps; and the two large shadow maps lose the four-byte colour picture nobody reads ([lighting](50-implementation/lighting.md#the-shadow-maps-colour-picture-2026-12-03)). The maps' sizes are unchanged.
Measured ([the room's memory](50-implementation/room-memory.md#measured-2026-12-03)): WebKit at an iPhone 15 Pro's screen 607 and 620 MB before, 447 to 470 after (page and graphics processes); headless Chrome at a computer's screen 1,136 and 1,167 before, 1,027 to 1,034 after.
The pictures of six views are the same to the byte in Chrome, and the room views in WebKit; WebKit varies its close views from run to run by itself, and those after are within one level of those before but for one pixel of a state the code before gives too. The four unexplained Int16Arrays (19.4 MB) are the operators' decoded shape files, which stay.
A first version gave the lights their shadow maps too early, and Chrome drew every scene that opens in daylight empty; the existing checks of live screens and of the component controls caught it, the maps are now made when three would make them ([F-38](60-lessons/failures-and-fixes.md#f-38)).
New: check C-118 (`room memory`, with a scene of one's own in daylight) and tests C-119. Not run: a real iPhone, Firefox. On branch `phone-room-memory`, not released.

## 2026-12-03 · Pictures drawn alone (not released)

Asked for by the owner after the measuring rig's "out of sight" still cost 28 to 33 % of a core. The cause: the rigs' two camera screens are pictures drawn inside the canvas, so hiding their frames hid nothing, and every picture (10 a second) cost a part render that walked the whole scene, 458 draw calls and 7 to 8 ms of script each.
Now a redraw for pictures alone draws the picture screens alone (2 draw calls) over the kept picture and its depth wherever that gives the whole render's pixels, and the part render everywhere else; whether something blended shows over a picture screen is asked of the graphics chip with an occlusion query.
Proved pixel for pixel against a whole render in 924 renders, 16 cases, Chrome at ratios 2 and 1 and WebKit at an iPhone's screen at 3 and 1 (antialiasing on); the control without the checks finds glass in front at once. With every frame hidden from outside: 38 → 31 % of a core (lighting view), 36 → 30 % (daylight), real pages 56 → 33 %; WebKit about 3 points. The room alone is 1.5 to 2.4 %.
The screen light's two full renders a second in the lighting view (`lightTick`) were left alone. New: `viewer/src/picture-render.ts` with its tests, step *pictures alone* in `tools/room-live-content-check.ts`. Branch `live-content-idle-cost`, not pushed, not deployed.
*Pictures drawn alone* (a page removed on 2026-12-05 with the picture path).

## 2026-12-04 · Released: the room lets go of what it no longer needs, and picture screens drawn alone

The owner: "Yes, release". Release **20261204T070139Z-15a5e57**: the two changes of 2026-12-03 above (branches
`phone-room-memory` c906735 and `live-content-idle-cost` 5e13ea2), merged into one (15a5e57; the two conflicts in
`viewer/src/room-orbit-renderer.ts` and this log kept both sides; 137 viewer tests pass), on top of 6f089c0, which the server
switched from and deleted.

How: a full check of the merged commit with every browser (Chrome, Firefox, WebKit in "people in other browsers"; 0 failures,
779 s); `bun run deploy --dry-run` from the clean commit (62 results, none failed, 791 s); pushed to `main`; `bun run deploy
--prepared` (16 s; the server answers revision 15a5e57, nothing switched back).

Then on the public site (*tested*, once each, every browser muted): headless Chromium at 1280 × 800: the demo's scene reaches
its full look with 7 people and 16 live screens, no page error; Playwright's WebKit at an iPhone 15 Pro's screen: full look, 7
people, no live screens (a phone's default), no page error when the scene is loaded directly. Clicking through the homepage and
the demo's start page at once logged "Importing a module script failed" twice in WebKit: the imports of the pages being left,
cancelled by the next navigation (`release-entry.js`), not of the scene.

Not verified: an iPhone or Safari itself; memory and CPU on the public site (measured locally, see the two entries above).

## 2026-12-04 · Live screens rest and wake as they should, and people out of sight are not drawn

Small performance changes from the plan of 2026-12-04 (release "S-1"). When the camera stops, the paused pages are woken two a
frame, the largest on screen first, not all at once. A page that starts again in its frame (a second `ready`) is reset, so
out of sight it is laid out until it runs and then hidden and rested; before, it stayed half started. A plain page counts as
settled once loaded, so out of sight it is hidden and rested rather than parked and playing. A hidden tab now tells every page
to rest at once and wakes them when shown (the two-minute removal stays). The lighting view's screen light colours no longer
redraw the shadow maps. People out of the view or out of a lamp's light are no longer drawn (their culling was off). A comment
now says why the frames' brightness filter stays.
[Resting and waking](50-implementation/live-screen-cost.md#resting-and-waking-2026-12-04),
[people out of sight](50-implementation/timeline-and-performance.md#people-out-of-sight-are-not-drawn-2026-12-04).

Checked (*tested*, headless Chrome on the M2, local servers, one run per build unless said): unit tests for the reset, the
settling and the rate a page is told (hidden tab, wake order); with the repository's fake app, the wake spread over 51–72 ms
instead of 2–19 ms, a hidden tab rests 12 pages within 5 ms, a reloaded out-of-sight page runs again within 0.5 s and is then
hidden (before: still starting after 3 s). With the real pages: still camera 71.6 → 63.0 % of a core, a forced hidden tab
72.6 → 24.9 %, orbiting unchanged. The demo's opening view draws 1,402 → 1,349 calls, 2.75 → 2.19 million triangles, the
same picture to the byte; close views differ along people's outlines only.

Left out: the stall when an orbit starts and ends (the resize of the drawing buffer, 26–138 ms by window size). Drawing a
moving camera into a part of the full-size buffer removed it but made every moving frame dearer, so nothing changed; the
figures are in [timeline and performance](50-implementation/timeline-and-performance.md#starting-and-ending-an-orbit-2026-12-04-measured-nothing-changed).
Not verified: Firefox and WebKit, a really hidden tab, a real app reloading in a frame, a phone.

## 2026-12-04 · Released: live screens rest and wake as they should, people out of sight not drawn

The owner: "prioritise fixing and deploying all perf work". Release **20261204T214835Z-e19c973** (the entry above), on top of
the room's memory change. How: the full check passed on the clean commit (814 s, receipt `20261204T214605Z-full-passed`);
pushed to `main` by fast-forward; `bun run deploy --prepared` (15.9 s, all live checks passed). Leitbild's release of the same
evening (code aef2ce1b6: the page's own check for a newer release, and the Planning memory guard) went live first; this
release's reset of a restarted page must be live before Leitbild's next one, the first in which framed pages reload
themselves.

Then on the public site in headless Chrome (*tested*, once): the server answers revision e19c973; the demo frames 16 pages
(13 Leitbild, 2 Fieldwork, 1 other), 15 shown and the other page, out of sight, hidden instead of parked; no page error (three
failed name look-ups from the other page, as before).

Not verified: Firefox and WebKit on the public site, a phone.

## 2026-12-04 · A viewer nobody has touched rests its live screens

The owner chose, of two ways to keep the public demo's Runs from filling Leitbild's one server thread (about ten playing
Runs fill it), "a run nobody is watching pauses", and said "proceed as you suggest". Synergon's part: a viewer with no
input for 10 minutes (no pointer, wheel, key or touch, no camera move, no screen in *Use*) tells every page `rate 0`, as a
hidden tab already did; the next input wakes them two a frame. Leitbild's part, after its stage A: a demo Run none of whose
pages is in sight holds its clock (a hold separate from a player's pause) and resumes as soon as one is. Detail:
[live screen content](50-implementation/live-screen-cost.md#resting-and-waking-2026-12-04). Tested: the live content
check with a new step (the page's clock moved on 11 minutes; every page at 0, the five in sight at 30 after one pointer
move), all steps passed. Not verified: a real tab left for 10 minutes, Firefox and WebKit.

## 2026-12-05 · Released: a viewer nobody has touched rests its live screens

Release **20261204T230356Z-ebcd0b4** (the entry above). How: the full check passed on the clean commit (910 s, receipt
`20261204T230059Z-full-passed`); pushed to `main` by fast-forward; `bun run deploy --prepared` (15.1 s, all live checks
passed). Leitbild's live release (aef2ce1b6) already obeys `rate` messages after its hello, so the rest works with it now;
Leitbild's hold of a Run nobody watches follows its stage A.

Then on the public site in headless Chrome (*tested*, once): the server answers revision ebcd0b4; the demo frames 16 pages
(13 Leitbild, 2 Fieldwork, 1 other), 15 shown and 1 hidden; no page error but the other page's three failed name look-ups,
as before. Not verified on the public site: the rest itself (the viewer's debug view is local only; a second look that
listened inside the pages got no frames within two minutes and was not repeated, to keep within three loads of the demo).

## 2026-12-05 · A note says when the live screens rest for nobody

The owner, on the rest released above: "Yes, add the note". While the live screens rest because nobody has touched the
viewer for 10 minutes, a note at the top of the view says *Live screens are resting. Move the pointer or tap to wake
them.* It looks like the *Use* bar, has no button and lets clicks through; the first input wakes the screens and removes
it. Detail: [live screen content](50-implementation/live-screen-cost.md#resting-and-waking-2026-12-04). Tested: the
live content check's resting step now also requires the note while resting (shown, clicks passing through) and its
absence after waking.

## 2026-12-05 · Released: the resting note, and the rest seen on the public site

Release **20261205T001614Z-fc6094c** (the entry above). How: the full check passed on the clean commit (778 s, receipt
`20261205T001351Z-full-passed`); pushed to `main` by fast-forward; `bun run deploy --prepared` (15.4 s, all live checks
passed). Then on the public demo in headless Chrome (*tested*, once; the page's clock moved on 10 minutes, the rate
messages read inside each framed page): 16 frames; all 15 that take rates told 0 and the note shown; one pointer move
later all 15 back (13 at 30, the two Fieldwork picture pages at 10) and the note gone; no page error. This also settles
the release above's open point: its empty second look had opened the workspace list, not the demo (the look's script
clicked the wrong link), so it said nothing about the release.

## 2026-12-05 · The review of both stacks: a watched room costs what it did

The owner asked whether the December performance work was enough, whether Synergon and Leitbild fit together cleanly, and
what had grown. Seven investigators read and measured both projects and a fresh reviewer attacked their draft; the review
changed and released nothing. Its result:

- **A watched room costs what it did.** The public demo with all 16 screens in sight, Chromium, three visits: 82 to 100 %
  of a processor core at rest (median 88; 95 before), 132 to 155 % while the room is turned (154 before), 3.3 to 4.2 GB.
  WebKit (two visits) 97 to 118 % at rest with stalls; Firefox 144 (one visit) 163 to 183 % at rest and 263 to 287 %
  turning. Zen was not measured: starting it hidden raised its pending update's password prompt on the owner's screen
  four times. Tables: [what live screens cost](50-implementation/live-screen-cost.md#the-whole-demo-measured-again-2026-12-05).
- **The gains are start-up and resting when unwatched:** the room drawn in 4 to 6 s (11.7 before), a Leitbild page's first
  read 0.2 MB (4.7), and screens and simulation runs that rest out of sight, in a hidden tab and after 10 minutes idle.
- **Where the cost is:** at rest Leitbild's 13 screens are 56 to 70 of Chromium's 88 points; about 25 are animation, about
  37 are unexplained. Turning costs the same with every Leitbild page frozen. The next speed step is to be chosen from a
  profile of those pages, not from guesses.
- **The server-push prototype for Leitbild's display pages stays parked.** In Zen it lowered the browser's total from 150
  to 132 % but not the thread that sets the frame rate, so nothing got smoother; its memory read higher in four of four
  pairs (the method is doubted); and built for one kind of screen it could delete nothing.
- **Slim pages are a goal for phones only.** Every screen already is its own window; making each slim for every kind of
  screen is 280 to 500 hours and pays only on phones, where all screens on still need about 9 GB. Not now; a measurement
  at a phone's size comes first.
- **The integration is small and sound at its core** (seven messages, one address, one list) but was written in three
  places that had drifted, and no test on either side failed when the other changed. That is the tidy-up below.

## 2026-12-05 · Tidy-up after the review: the screen protocol written once, one measuring tool

On the branch `tidy-docs`, with the viewer's faults from the review fixed on a branch of their own. Nothing a visitor sees.

- **The contract is one page:** [the screen protocol](50-implementation/screen-protocol.md) (messages, address and list,
  framing header, frame attributes, timings, what `rate 0` asks, the five rules that were each found by a breakage, additive changes
  only). [Live screen content](50-implementation/live-screen-content.md) links to it and lost its own contract table, the
  dead "say so in your list" rule and Leitbild's restated limits; its stale statements are fixed (the two step counts,
  pictures of app pages, the reports' view, the hold of an unwatched run).
- **A reference host page,** `tools/live-host.html`: frames one page with Synergon's real frame attributes and runs the
  contract's seven steps with a pass or fail each. An app copies it into its own repository for its browser check.
- **A contract probe,** `bun run live-apps check`: the list each app serves equals the committed copy, its page's
  `frame-ancestors` names Synergon, no demo page forbids framing. By hand before a deploy; not in `bun run check`.
- **One measuring tool,** `tools/live-measure.ts` (Chromium, WebKit or Firefox; always headless and silent), made from the
  review's scripts; `tools/live-orbit-measure.ts` and `tools/live-pictures-measure.ts` are deleted.
  [How to measure](50-implementation/timeline-and-performance.md#how-to-measure).
- **The measurements have a page:** [what live screens cost](50-implementation/live-screen-cost.md), moved out of the
  live content page (429 lines, now 273) with the figures of 2026-12-05 added. Also corrected: the screen light in
  *pictures drawn alone* (removed on 2026-12-05), and the [summary](00-overview/summary.md), which still
  called live content unreleased.

*Tested*, once each: the type check; the probe's unit tests (6 pass); the host page against the fake app's two greeting
pages in headless Chromium (7 of 7 steps each; a page that never greets and one that refuses fail as they should); the
probe against the public apps (5 of 5 lines pass, so the committed list equals what Leitbild serves); the measuring tool
for one whole visit against a local stand-in page. Not verified: the measuring tool on a real room or in WebKit and
Firefox; the host page against Leitbild's and Fieldwork's real pages (their own checks will, once they copy it).

## 2026-12-05 — The tidy-up release: two frame faults fixed, the frame layer as one table, an app's unknown list fields ignored

- A show moved to an empty screen keeps its frame and no longer loads again; a screen in *Use* counts as someone present,
  so leaving *Use* after the idle time no longer rests the screens (both seen failing in a browser before the fix).
- A page that greets is judged by what it says: its `status` is honoured (a refused view shows its refusal) and
  `operable: false` is respected. No extra `rate 0` follows `hello`; `hello`'s `fps` is the rate.
- The frame layer decides placement and rate in one pure table (`frameMode`) applied in one place, from one presence value
  (here, resting, released). The minute-ly list refresh no longer renders. Dead switches and hooks removed
  (`?pictureRender`, `?livePictureFps`, `?hold=`, the bench hooks).
- An app list's fields Synergon does not know are now ignored rather than refused, as [the screen protocol](50-implementation/screen-protocol.md) says.

## 2026-12-05 · Simulations on demand, pictures by default, real pages on the curved monitors (branch `simulation`)

At the owner's request ("add a way to load leitbild simulations … select any sim on Leitbild"; "make the Fieldwork
content real, live screens"; "i dont want limits, take them all out").

- **Pictures by default.** A new scene, a new demo and a demo reset open with the built-in pictures; nothing runs in an
  app until someone starts it. `SYNERGON_DEMO_CONTENT` is gone. Scenes that show content keep it.
- **The Simulation section** (side panel, no asset in focus): *App*, *Scenario*, *Start new*, *Join…* (the app's open
  runs, read by the browser from the item's `runs` address, or a pasted run code), and per running app its Run code with
  *Copy*, *Restart* and *Stop*. One undoable edit each. Agents: `simulation.start {app, item, join?}` and
  `simulation.stop {app?}` (`/llms.txt`, the operating Skill). Placement: kept views, then the layout (`demo` in
  `server/live-apps.json`, now `{instance, screen, app, item?, view}`), then the rest spread
  ([simulations](50-implementation/live-screen-content.md#simulations)). A joined run is stored by name (`run: {name}`).
- **Apps:** Leitbild's eight scenarios with their `runs` address; Fieldwork is an app (the quarry yard, 31 views) and left
  the public and trusted sites; a scene's Fieldwork pages become a Fieldwork source on load.
- **Curved monitors show the real page**, a flat frame on the curve's chord enlarged until it covers the curve
  ([curved screens](50-implementation/live-screen-content.md#curved-screens)). The picture path is deleted
  (`viewer/src/picture-render.ts` and its test, the drawn-alone machinery, pictures and screen light in the frame layer,
  the fake app's `/pictures`, the host page's picture handling, the page *Pictures drawn alone*); `pixels` and `frame`
  are ignored ([the screen protocol](50-implementation/screen-protocol.md)).
- **No limits** on sources, shows or live frames; the 64 KB content block and the address rules stay.
- `bun run live-apps check` will fail its list lines until Leitbild releases its eight scenarios and Fieldwork its list.

*Tested*, once each: the type check; viewer and server unit tests; `tools/room-live-content-check.ts` alone (all steps,
the new ones included: pictures on opening, Start new with the layout, the real page over the curve, Join from the runs
list, Stop). Two review pictures in `work/review-2026-12-05/simulation/`. Not tried against the real Leitbild and
Fieldwork pages (their releases come first).

## 2026-12-05 · Released: simulations on demand, real pages on curved monitors

Release **20261205T183350Z-e76ebc1** (the entry above). How: the full check passed on the clean commit (receipt
`20261205T183126Z-full-passed`); pushed to `main` by fast-forward; `bun run deploy --prepared` (15.0 s, all live checks
passed). Fieldwork's screen-protocol release (its 08c6894) went first. Then on the public site in headless Chrome
(*tested*, once): the panel's Simulation section lists both apps and Leitbild's eight items; *Start new* of Fieldwork's
yard framed its 2 camera pages on the curved monitors, *Start new* of Leitbild's off-site power framed 13 pages, each
*Stop* took its frames away again; no page error. A demo scene reset to its default holds no source (pictures only).
Not yet: the seven new Leitbild scenarios and the runs list answer only after Leitbild's own release (its runs route is
404 today), so `bun run live-apps check` still fails Leitbild's list line until then.

## 2026-12-05 · Leitbild's eight scenarios and its runs list seen working on the public site

Leitbild released its side (its release 20261205T215738Z-0878c97dbe: no visitor limits, eight items, the runs route,
409 for a known run name with another item, no map frames at rest). `bun run live-apps check`: all 4 passed (Leitbild
8 items and 40 views, Fieldwork 1 and 31, both equal to `server/live-apps.json`; both allow Synergon to frame them), so
no refresh was needed. Then on the public demo in headless Chrome (*tested*, once): the demo opened with no frame;
*Start new* of Leitbild's *Supply run* showed "Live on 5 screens" (dashboard and map pages, the map on the wall);
Leitbild's runs route listed the run as playing with one watcher; *Stop* took the 5 frames away; *Join…* then listed
two runs (off-site power playing, supply run held after its watcher left); no page error. The demo scene was reset after.

## 2026-12-06 · Leitbild's memory growth was the measuring tool

The growth of Leitbild's page process on the public demo (1.05 -> 3.31 GB in 20 minutes, 2026-12-05) is not Leitbild's:
it happens only with DevTools attached, as Playwright attaches it (*tested*, one take each, headless Chrome for Testing,
Leitbild 0878c97db). Under Playwright every Leitbild view grew 120 to 190 MB in 20 minutes on its own and the room's
Leitbild process 0.74 -> 2.54 GB; in plain Chrome a single view went up and back down (dashboard 121 to 205 MB, 122 at the
end) and the room's process 1.42 -> 1.59 GB, flat from minute 9. [Live screen cost](50-implementation/live-screen-cost.md)
marks its memory rows and says so; lesson [L-59](60-lessons/lessons-learned.md#l-59). Evidence (not committed):
`work/memory-growth-2026-12-06/FINDINGS.md`.

## 2026-12-07 · Design mode built (not released)

The owner asked for design mode in Synergon after accepting a standalone draft: every object's properties open,
confirmed or delegated, the room coloured by it, a legend that outlines and lists, a checklist with fold-out groups and
a delegate form. Built in the branch `design-mode` with a "could this be simpler" reviewer and a performance reviewer
before and after the build. The server derives the properties (`shared/room-design.ts`), stores only confirmed and
delegated ones in `layers.design` and offers `design.list` and `design.set` (one undo entry per object). The viewer
loads its two modules when the *Design* button is first pressed; measured headless on the control-room demo, switching
it on links one shader program (42 to 43) and confirming, delegating and outlining link none. The reviewers' findings on
the finished code were fixed: two small bugs (the first and last design edit of a scene repainted everything; an asset
whose build is missing gave a TypeError instead of a refusal), work done on every drag step (looks, outlines, the room
walked), and the derivation of properties no longer in the main bundle. The programs check and the edit-path check
cover design mode now. [Design mode](50-implementation/design-mode.md)

## 2026-12-07 · Released: design mode

Release **20261207T161812Z-4628f5e** (the entry above), on the owner's word. How: the full check passed on the clean
commit (receipt `20261207T161534Z-full-passed`, dry run 798.7 s); pushed to `main` by fast-forward; `bun run deploy
--prepared` (16.9 s, all live checks passed). Then on the public site in headless, muted Chrome (*tested*, once, read
only: no decision was stored on the shared scene): the Control room example lists 7 objects, all *Nothing confirmed*;
switching design mode on built 1 program (44 to 45), the *Nothing confirmed* row outlined all 7 and listed them, an
object's checklist opened from the list, no program on these clicks, no page error.

## 2026-12-07 · Outlines round shapes, Shift + scroll forward and back

The owner, after the release: the design view's outlines should be as in the draft, "right around the object, not a cube
around the object"; and Shift with two fingers up and down should move forward and backward. Built: the 3D view outlines
each object's silhouette with a 3-pixel line (a mask of the outlined meshes and one pass over the view, the room in a channel
of its own), the plan its parts' shapes and the room's walls ([design mode](50-implementation/design-mode.md)); Shift with the
wheel or two fingers moves the 3D view along the floor where the camera looks, and the plan up and down
([room layout](50-implementation/room-layout.md)). Measured headless on the control-room demo: two programs more when design
mode is switched on (45, none on clicks), about 1.5 ms more for a moving frame with everything outlined. Checked with
`room-programs-check design` (now also that the outline's colour is in the picture) and `room-edit-path-check`. The owner also
said the homepage shows no pictures any more: on the public site all seven slides showed their pictures in headless Chrome at
three widths, and the release changed nothing of the homepage; not reproduced, asked.

## 2026-12-07 · Released: outlines round shapes, Shift + scroll

Release **20261207T175439Z-f63634a** (the entry above), on the owner's word. The first dry run (10e2abf) was refused by the
check: in the whole `room-programs-check` (not in its design case alone) the outline's line pass linked its program a second
time on the first pressed row, because three counted the room's lights into the program it was built with and none into the
drawing (a ShaderMaterial's program key holds the lights). Made a raw shader, whose key does not (f63634a); the check now names
the programs an edit links. Then the full check passed (785.6 s, 62 results, receipt of 17:52 UTC); pushed to `main` by
fast-forward; `bun run deploy --prepared` (14.8 s, all live checks passed). On the public site in headless, muted Chrome
(*tested*, once, read only): the Control room example's *Nothing confirmed* row outlined its 7 objects and the room round
their shapes, no program linked by the click, Shift + scroll moved the view forward, no page error.

## 2026-12-07 · Design mode: deficient and not applicable

The owner asked for two more states beside the green check: a red X for something deficient and a grey filled circle for
not applicable, which counts like a confirmation (an object all confirmed or not applicable keeps its own colours), clicked
through unchecked, green, red, grey and back, Shift-click straight to unchecked. Built ([design mode](50-implementation/design-mode.md)):
the states in `shared/room-design.ts`, `design.set` `to: "deficient" | "na"` (with an optional note), a sixth look
*Something deficient* (red in the 3D view and the plan, a fifth material of the looks' one program), the status toggle's
cycle and Shift-click, grey names and values for not applicable rows. A deficiency keeps its value like a confirmation and
reopens when the value changes (`had` says which it was). Tested: `server/room-design.test.ts` (15), headless clicks
through the cycle and Shift-click on a local demo. At the same time four reviewers (UI, UX, graphic design, project
management) critiqued design mode as released; their findings went to the owner.

## 2026-12-07 · Released: deficient and not applicable

Release **20261207T185502Z-fcc5a2c** (the entry above), on the owner's word. The full check passed on the clean commit
(dry run 904.7 s); pushed to `main` by fast-forward; `bun run deploy --prepared` (18.0 s, all live checks passed). On the
public site in headless, muted Chrome (*tested*, once, read only): the command catalogue offers `deficient` and `na`, the
Control room example's legend has the *Something deficient* row, the room's status button says what a click gives, no
page error. The four reviewers' findings are in the owner's hands (the next step is the owner's choice).

## 2026-12-07 · Design mode version 2, reviewed and fixed (not released)

The owner said *Yes, start it* to the simpler design the four reviewers proposed for version 1, and while it was built: keep
the objects shaded by status ("good, bad and ugly" at a glance), with the quieter badges as an option. Version 2 (branch
`design-v2`, [design mode](50-implementation/design-mode.md)): a few decisions per object derived the same way for every
asset instead of 247 raw properties; placement as gaps to the walls; the review and each object's decisions inside the
Layout panel; changed since checked; assign with owner, due date and note; badges in both views; *Colours* / *Badges only*.

The same four reviewers (UI, UX, graphic design, project management) then reviewed version 2 on a local demo in headless,
muted Chrome. All four: clearly better. Their worst findings, and what was done:

- *The tracker forgets* (project management): assigning a deficient decision erased its red X; a note vanished when a value
  changed or a decision was reopened; a removed object's open items vanished and a new object with its id took them over;
  restoring a named version wiped the sign-offs. Now a deficient decision assigned stays deficient with its owner and due
  date; every state keeps the one it replaced (`prev`); a changed decision keeps its note, owner and who checked it; removed
  objects' decisions are listed, kept for Undo and can be discarded, and their id is refused to a new object; a restore keeps
  today's decisions; `design.set` says which decisions an assignment skipped.
- *Rows slide under the pointer* (UI): a settled row vanished and the next took its place, so a second click confirmed a
  decision nobody had looked at. Rows settled in the list now stay in place until their group is folded. *Next to do* walks
  the list; while an object is picked the review is one line and the object's decisions come next, titled with its name,
  the decision highlighted; clicking an object, a part or a badge in either view shows them too; Escape goes back.
- *The room floods the view* and *the lighting view crushes the colours* (graphics): one deficient room decision turned the
  whole floor red. The room now never colours its floor, only its walls and only for deficient, changed or waiting, and has
  its own badge; each look gives off a share of its own colour (`runtime-lighting.toml` `[design] self_light`, 0.35); the
  warm colours differ in lightness (red darker, amber lighter with dark marks); waiting is a clock everywhere; overdue a red
  ring; badges that would overlap move aside; gap lines in the selection's teal on a light casing, with "was" after a change.
- Smaller: the screens decision (a repeat of the model) dropped; the model by its name; adjustments signed ("height +0.04 m")
  so they never read as sizes; a second gap for an object against a wall; the not-applicable-through-deficient form bug;
  overdue first, owners merged without regard to capitals, past names suggested; the CSV with the scene, revision, ids,
  overdue and before, and cells a spreadsheet would read as formulas escaped; the assign form's owner on its own row; a key
  to the marks; a line for decisions on objects of a layer that is off. 72 decisions in the demo.

Left (on the page's *Not done yet*): one Tab stop per row, values that open their editors, Revert, viewing and clearance
decisions, a door decision colouring only its wall, the cabling colours near the changed orange and the outline blue.
Tested: `server/room-design.test.ts` (17) and `server/project.test.ts` (8) pass; `tools/room-programs-check.ts design` and
`tools/room-edit-path-check.ts` pass; pictures of a local demo (headless, muted). Not committed, not released.

## 2026-12-07 · Released: design mode version 2

Release **20261207T202333Z-62ad252** (the entry above, committed as 62ad252), on the owner's word. The dry run passed on the
clean commit (791.9 s, the whole check and the build); pushed to `main` by fast-forward; `bun run deploy --prepared` (17.0 s,
all live checks passed). On the public site in headless, muted Chrome (*tested*, once, read only, no edit): the command
catalogue describes `skipped` and `prev`; the Control room example with `#layers=design` shows the review (key, 0 of 35
settled, *Next to do*, *Unchecked* 35, the CSV link), a badge over each of its seven objects and one marked *Room 4*, the
objects shaded white; *Next to do* picked Station A with its *Model* decision highlighted and the review one line; no page
error.

## 2026-12-07 · Design mode: the owner's regressions of version 2 fixed

The owner compared version 2 with the accepted draft and found it worse in five ways; all fixed
([design mode](50-implementation/design-mode.md)):
- *White objects much harder to see.* The draft drew thin dark lines along every shaded object's edges; version 2 had none,
  and the share of its own colour each look gives off (for the lighting view) flattened the white ones' shading. Every
  shaded mesh has its edge lines again (one `LineBasicMaterial`, an `EdgesGeometry` per model geometry made once and
  shared by every placement, `runtime-lighting.toml` `[design] edge_angle` 28° and `edge_opacity` 0.5), and the white
  looks give off nothing. One more shader program when the switch is first pressed (four); about 1 ms of a 26 ms moving
  frame (headless).
- *No way to tick off a whole object.* The picked object's title has a status control for all of its decisions: mixed, a
  click confirms those not settled; otherwise it moves them all on together; Shift-click makes all unchecked.
- *The assigned status and its shading lost.* An object's status put unchecked before assigned, so an object with
  something assigned and the rest unchecked was white. Assigned now comes first (deficient, changed, assigned, unchecked,
  done), as in the draft: amber, striped when partly settled.
- *Assign in the status cycle* (the owner's request): unchecked, confirmed, deficient, not applicable, assigned; *Assign*
  shows only while a decision is assigned, and an assignment may have no owner yet. A deficient decision is no longer
  "assigned and still deficient": assigning is the state.
- *The assignment lost when cycling.* A decision keeps its note, owner and due date through every state, so they are there
  again when it comes round to assigned; one written over stays in `prev` and shows as "Before: …". `design.set` applies
  `to` to every decision named (no more `skipped`), and `""` clears a note, owner or due date.
- Also: the reopened line says what it was in one line instead of two; the remote-commands page no longer lists the
  dropped screens decision.

Left from the draft (on the page's *Not done yet*): the floating legend with counts per look, and the hover label over an
object. Tested: `server/room-design.test.ts` (18) passes; `tools/room-programs-check.ts design` and
`tools/room-edit-path-check.ts` pass; pictures of a local demo in daylight and the lighting view (headless, muted).

## 2026-12-07 · Released: design mode fixes of the owner's regressions

Release **20261207T212629Z-4ca6859** (the entry above, committed as 4ca6859), on the owner's word. The full check passed on the
working files (790.5 s), the dry run on the clean commit (791.3 s); pushed to `main` by fast-forward; `bun run deploy
--prepared` (16.1 s, all live checks passed). On the public site in headless, muted Chrome (*tested*, once, read only, no
edit): the command catalogue's `design.set` has no `skipped` and takes an empty owner; the Control room example with
`#layers=design` shows the review (0 of 35 settled), a badge over each of its seven objects and *Room 4*, the white
objects drawn with their edge lines; *Next to do* picked Station A, whose title has the control for all of its decisions,
and no decision shows *Assign* (none is assigned); no page error.

## 2026-12-07 · Honest screens: a reconnecting page is no longer counted as live

A screen whose page said `waiting` after it had shown kept its hole cut and counted as *Live*, so a stopped picture passed
for a live one. Now a short hiccup still changes nothing, but after 2 s (`LIVE.quietMs`) the screen is `waiting`: a
plate with the item's name and view says *Reconnecting…*, the panel says *Reconnecting…* or *Reconnecting on N of M
screens*, and the frame stays placed with its page running, so it recovers by itself when the page says `live` again
(`viewer/src/room-content.ts`, `room-frames.ts`, `room-app.ts`). Same change in Fieldwork's views (its branch
`honest-pictures`): they mark a frozen or late picture on the picture itself, name each view, draw only when the
picture changes, give their graphics back at rest, and can be used from the room: a camera, or one clicked on the
wall, can be taken over and driven; the map and queue pick a machine and offer the console's actions. Pages updated:
[screen-protocol](50-implementation/screen-protocol.md), [live-screen-content](50-implementation/live-screen-content.md).
Rule 5 of [screen-protocol](50-implementation/screen-protocol.md) now says that an app's own content (a camera the exercise froze, marked on the picture) is not a notice. Tested: `viewer/src/room-frames.test.ts` (the grace and the plate); the full check passed (784.9 s); end to end in a local room with a local Fieldwork (headless, muted): its views live and operable on the operator desk, a double-click on EX-04's camera screen enters Use, *Start exercise* and *Take control* clicked in the room arm EX-04, Space and W drive it, Esc hands it back held and a second Esc leaves Use; on the wall screen a click picks GC-02, *Take control* takes it and *Done* hands it back, held.

## 2026-12-08 · Released: honest screens, and Fieldwork's views used from the room

Release **20261207T224848Z-a05aa73** (the entry of 2026-12-07 above, committed as a05aa73), on the owner's word. The
dry run passed on the clean commit (785.6 s); pushed to `main` by fast-forward; `bun run deploy --prepared` (15.8 s, all
live checks passed). Fieldwork's side went first (its e2426ac: its views can be used, name their pictures, mark a frozen
or late camera, draw only on change and give their graphics back at rest). Then on the public demo in headless, muted
Chrome (*tested*, once): the released viewer has the *Reconnecting…* plate; *Simulation › Fieldwork › Start new* showed
"Live on 3 screens" (the two curved monitors and the wall display); a double-click on Station A's monitor entered Use and
the Fieldwork view showed its card (*EX-04 · Excavator*, *Automatic*, *Start exercise*, not pressed, so no exercise was
started on the public server); Esc in the view left Use; *Stop* took the frames away; no page error.

## 2026-12-08 · Design mode: the review panel tidied

At the owner's request (2026-12-07, late): one top line, Layout only, the statuses as on-off filters, each object a
fold, Review settings behind a gear. A UI/UX designer, a "could this be simpler" critic and a front-end engineer proposed
the shape; two of them reviewed the first build ("fix those before showing it": a first click lost while the settings were
open, a room that could never be let go of, the header cutting names, the card in the middle of the list), and their
findings were fixed before the owner saw it.

- *The top line:* the logo, then the workspace, scene and scope menus (*Demo · Control room · Whole scene*), one size,
  weight and colour; in a line too short for all of them the short names stay whole and the longest is cut (a grid whose
  columns share the space out evenly). The tabs Layout, Measure and Assessment are hidden for now (their code and panels
  kept; agents still use the commands); the panel's fold-away button is a small tab on its right edge.
- *The review's head:* the count of settled decisions (of the objects listed), the palette switch (colours or badges
  only), a gear for *Review settings* (your name, the CSV; a native popover, so the first click elsewhere is never lost);
  under it the filter: *All*, then a mark for each status without words (deficient, changed, assigned, unchecked |
  confirmed, not applicable, which the first build had missed). From All a mark shows only its decisions, more marks add
  theirs; grey while hidden, faint and unclickable while no decision has it, a red dot on assigned while something is
  overdue, the count and what a click does in a tip under the bar. The filter is no longer kept by the browser. While a
  filter is on, the panel shows the review only.
- *The objects:* one fold each, the room first: status mark, name in bold, chevron. A click on a name picks the object
  (open, tinted, a bar down its side), and *Edit <name>* at its foot folds its card out under it. The room is never
  picked from the list. *All to dos* and *Next to do* are gone, and so is the grouping by owner.
- *The decisions:* hung from a line under the object's mark, a smaller mark than the object's, the name, the value;
  *Set all 5* (or *Set the 3 shown*) as the first row; no year on this year's dates; no "· n/a" after a value.
- Code: `viewer/src/room-design-panel.ts` (rewritten), `room-app.ts` (the order of the panel's parts), `room-scope.ts`,
  `hierarchy.ts`, `room-controls.ts` (gear, palette and back icons), `room.css`; the checks' selectors follow.

Tested: the edit path (75 kept panels the same as built anew), the shader programs, component controls, several people,
workspace tools and live content checks pass; the full check passed (783.7 s, one warning already there: four operator-desk
parameter records read by nothing). Pictures of a local demo (headless, muted): the filter's tip, three filters, a picked
object, its card under *Edit*, Review settings, one asset in view with a shortened header; no page error.

## 2026-12-08 · Released: the design review panel tidied

Release **20261207T232027Z-734c2e2** (the entry above, committed as 734c2e2 on top of the honest screens release), on the
owner's word. The full check passed on the working files (783.7 s), the dry run on the clean commit (791.9 s); pushed to
`main` by fast-forward; `bun run deploy --prepared` (15.2 s, all live checks passed). On the public site in headless, muted
Chrome (*tested*, once, read only: filters, folds, a pick and Edit, the settings opened and closed; no status given, no
name typed): the Control room example with `#layers=design` shows the top line on one line and the tabs hidden, the edge
tab, *Review · 0 of 35 settled*, the filter (*Unchecked · 35*, the other five faint), seven objects folded and no to-do
words; the unchecked filter opens all seven with their 35 decisions and hides the people; Station A picked from the list
shows its 8 decisions and *Edit Station A*, its card only after Edit; no page error. Seen there: the shared example has
four menus on the top line (*Shared · Examples · Control room · Whole scene*), and at the panel's default width all but
*Shared* are cut short.

## 2026-12-08 · The shared example's top line kept to three menus

The owner's choice after the release above: on the public site the Control room example's top line had four menus
(*Shared · Examples · Control room · Whole scene*) and three were cut short. Now, as in a demo scene, the project menu is
hidden in a scene of the public site's shared workspace: its projects are everybody's examples, not the visitor's to
choose (`viewer/src/hierarchy.ts`: the shared workspace's id, and whether the health answer says public; on a local
installation the same workspace is *My workspace* and keeps its project menu). The public shared workspace holds one
project, *Examples*, so nothing becomes unreachable; a visitor's own projects are in a workspace of their own.
Tested: a local scene of the shared workspace with the health answer made public shows three menus and locally four;
*Shared · Control room · Whole scene* fits the panel's default width with 9 px to spare (headless, muted); no page error. The full check passed (792.7 s).

## 2026-12-08 · Released: the shared example's top line kept to three menus

Release **20261207T235840Z-660590a** (the entry above, committed as 660590a), on the owner's word. The full check passed on
the working files (792.7 s), the dry run on the clean commit (797.5 s); pushed to `main` by fast-forward; `bun run deploy
--prepared` (14.9 s, all live checks passed). On the public site in headless, muted Chrome (*tested*, once, read only):
the Control room example's top line reads *Shared · Control room · Whole scene*, none cut, the project menu hidden; the
design review still shows *0 of 35 settled*; no page error.

## 2026-12-09 · The component library programme approved; step 0

The owner asked on 2026-12-08 for one component foundation across Synergon and Leitbild. An expert analysis of both
apps and about 75 industry formats was followed by three independent proposals and a new team's critique, merge and
tests; every team had a "could this be simpler" member (38 agent runs; the working files stay outside the repository).
The owner chose to clean house in one programme rather than add first and rewrite later, and approved it with the
recommended answers ("Yes, start step 0"). Recorded as [D-79](20-decisions/decision-log.md#d-79), which replaces D-20,
and [D-80](20-decisions/decision-log.md#d-80); the plan is [the component library programme](30-plan/component-library-plan.md).
Step 0 here: the freeze is in `CLAUDE.md`. The read-only counts on the public servers found 112 stored Synergon scenes
(108 demo scenes, all `synergon-room/2`, 4.0 MB), and in Leitbild 171 stored revisions (all built-in seeds) and 18
stored plant runs. Leitbild's rule changes and freeze are on a branch there, landing with this commit after the owner's review. Nothing of the library is built yet.

## 2026-12-09 · Component library step 1 in Synergon: roles

Synergon now carries a checked copy of the shared component tool (`shared/components/`, from Leitbild 238726fad, with
the digest of its files in `copied-from.json`), and every asset that is an edition has a `component.toml` with its label
and roles; the roles are listed in `assets/library.toml`. What an edition is now comes from its roles alone: its kind is
the first role, the variant comes from `wall-mounted` or `freestanding`, and a `station` gets the person packages
(`server/room-installed.ts`, `server/room-library.ts`). Gone: the guess of the kind from part names, the `rig-b` test and
the asset names that gave the variant; the editions table lost its `kind` and `variant` columns. The public server gets
the roles from `server/room-roles.json`, which `tools/room-dist.ts` writes beside the catalogue; an edition the
installation does not know is refused in a plain sentence. `bun run check` gains the copy's drift check and the component
check; the tool's corpus runs with the shared tests. New tests: no asset name in that logic outside the editions table,
and an edition the code has never seen gets its kind and variant from its roles alone. Both copies of the asset contract
name `component.toml`; see [the programme](30-plan/component-library-plan.md#step-1-in-synergon-roles).
*Tested*: all twelve editions keep kind, variant, seat flag and digest, locally and in a packed release opened as the
public server opens it; every edition's build is byte-identical. On branch `component-library-step1`; not released.

## 2026-12-09 · Component library roles after review

Two reviews of the entry above found nothing serious; their changes: the roles are keyed by asset, not by edition as
the plan said, because by edition the kept builds of an edition dropped from the table, and the scenes pinned to them,
stopped opening (`server/room-roles.json` now has one entry per asset). `component.toml` lost its `label`, a copy of the
spec's title that nothing read. A new test installs every built edition under a name the code has never seen and finds
the same kind, variant, seat and people; it fails if any of the four depends on the asset's name in the install path
(`server/room-installed.ts` and what it calls). The people bundling of the local build is held by its own test (below), and
the text scan still covers the four files of that logic. The component check (C-121)
now also holds the role rules, and the copy's drift check (C-120) ignores dot-files; both are in [checks](40-method/checks.md#the-component-library-2026-12-09).

## 2026-12-09 · Component library roles: two more tests

A third review found two gaps. Which person packages a local build bundles is now decided in one function
(`peopleFiles` in `server/room-library.ts`), tested under a name the code has never seen, with and without `station`; the
test fails if that choice is made from the name. A second test re-pins a built wall display as a version the editions
table does not list (`wall-display@0`) and finds it opens as a wall-mounted display. The asset contract now says that a
shipped asset's `component.toml` is never deleted and its first role never changed, and no longer says that a `layer`
makes an asset equipment.

## 2026-12-09 · Component library step 0 and step 1 released

The owner passed the sample pages and said "land and release". Step 0 (D-79, D-80, the programme page and the freeze)
and step 1 in Synergon (roles, the checked copy of the package) landed on `main` and were released as `7759543`, after the
full check in the dry run. Seen on the public site: `api/health` reports revision `7759543`, 16 editions (4 kept), none
skipped, no unreadable scene and no missing edition; the catalogue gives every edition its kind and variant from its
roles (rig-b a station, the floor display freestanding, the wall display and the video wall wall-mounted); the demo
opens with both stations, the desks, the displays and the people seated. Leitbild released its side the same day
(`9d955a096`): the package's master copy, commit `238726fad`, which `shared/components` was copied from, is now on
Leitbild's `main`. Step 1's last test is a week of normal use with no fault traced to the package.

## 2026-12-09 · Component library step 2: the lifted view

Every build now also writes the asset as the shared component library sees it (`generator/lift.ts`, one adapter for every
asset; not committed): beside the GLB, `build/lifted/<asset>/` holds one file per parameter file, with every record as
written and the load order as `replaces`, `tier` and `basis` carried for Synergon, and `build.toml` with every node as a
frame, each joint's neutral and limits as a property, the ports and the GLB with its checksum. `build/<asset>.page.txt` is
the package's page of it: every number, its unit, how it is known, what it replaced, and the counts. `bun run check` reads
the view with the asset's roles in every asset's part of the gate and fails on an error or on a frame more than a
micrometre from the manifest (C-122). The class `vendor` is now `document`: the 27 records of Rig B's `devices.toml`, the
class lists in `generator/params.ts`, `shared/manifest.ts` and `shared/runtime-params.ts`, the viewer's colours and words
for the class, both copies of the asset contract and the method pages that name the class. `assets/library.toml` lists the
three units the loader knows and the library's table does not (`in`, `ratio`, `A`).
The package (master in Leitbild, copied to `shared/components`) gained frames, ports, shape and `[carried.<app>]` in a module
of its own, `src/sections.ts`, with its own size and purity marks; property names may hold dots (`"desk.height"`); the page
now says what a replaced value replaced, which it did not before (its pattern missed the "replaced" lines of the trail).
*Tested*: Rig B lifts to 324 parameter records, 100 frames, 20 joints and 2 ports, every frame within 0.64 µm of the
manifest (the manifest rounds to 1 µm); its five touchscreen sizes resolve to the build's values, each flagged. Every
edition's build is byte-identical to the one before but for the class word: the eleven other editions' GLBs are identical
and their manifests differ only in the class order line; Rig B's GLB differs only in the class word of two parts, and its
manifest in that word and the GLB's size and checksum. On branch `component-library-step2`; not released.

## 2026-12-09 · Component library step 2 after two reviews

Two independent reviews found no value that changes; the lifted view was changed as they asked. A ball joint's limits are
offsets from its neutral (`shared/pose.ts`); the view wrote them as absolute, so the touchscreen arm's roll, at 0.41 rad
± 0.52, read −0.52 to 0.52 instead of −0.11 to 0.93. A ball joint's roll, pitch and yaw are now three properties, each
allowed neutral + lower to neutral + upper. Joint properties no longer claim `computed`: each takes the weakest class of the
parameter records its neutral and limits read (`assumed` if none). Ports name the records of their load and rating
(`values`), so a value is on the page once. The GLB is named by its file name, so the digest no longer depends on where the
build was written. The frame convention (stored at neutral; a joint moves its frame by motion(value − neutral)) is in
`build.toml`, the asset contract and the package's guide. The package: dots in property names only; shape takes only a
file with its checksum; any second statement of a frame, port or shape is an error.
C-122 was weaker than the gate: a reversed `replaces`, a wrong frame turn, a flipped joint axis, widened limits, a changed
port kind and degrees written as radians all passed it. A kit test, `generator/lift.test.ts`, now builds every edition and
compares its view with the manifest and the GLB's node tree field by field; *tested*: it fails under each of the six.
C-122 keeps only "no error" and "every node a frame", and refuses a stale wiki page: each asset's page is now published
under `wiki/80-reference/library/` by `bun run wiki library`, with an Allowed column and the file each value comes from.
**What the class word changes when released.** No value changes, but every manifest lists the class order, so all 12
editions get new builds (Rig B's GLB too: two parts carry the class). The release's housekeeping moves every stored scene
and named version to the new builds and deletes the old builds no one uses. An old build kept because a saved assessment
pins it still says `vendor`, so in the class view its two joystick bases show in the default colour; there is no
compatibility code. On branch `component-library-step2`; not released.

## 2026-12-09 · Component library step 2: the ball joint's motion, a fuller guard, a page per edition

A third review found the written frame convention wrong for ball joints. Synergon poses a joint as stored ·
motion(neutral)⁻¹ · motion(v) (`shared/pose.ts`); that is motion(v − neutral) only for prismatic and revolute joints. A
ball's motion is Rz(yaw) · Ry(pitch) · Rx(roll), roll about x first, then pitch about y, then yaw about z, the fixed axes
of its mount frame, so the touchscreen arm posed at neutral + 20° yaw by the old sentence lands 9.6° (59 mm) away, by the reviewer's computation. The
convention is now written that way in `build.toml`, both asset contracts, the package's guide and `sections.ts`, and a kit
test poses every ball joint off neutral both ways (under the old sentence it fails for both touchscreen joints).
The guard (`generator/lift.test.ts`) now also compares each joint's class with the weakest of the records it reads, the
shape's file and checksum with the GLB, carried tier, basis and wiring with their sources, the evidence and value of every
statement, replaced ones included, and frame labels; roll, pitch and yaw are written in the test, not imported. *Tested*:
it fails under each of 14 alterations, the six of the first review and eight new ones (every joint's class measured, a
zeroed checksum, a wrong GLB name, roll, pitch and yaw reordered, tier dropped, wiring dropped, evidence replaced, labels
dropped). The wiki now has one page per edition (`wiki/80-reference/library/<asset>-edition-<version>.md`, 12 pages), each
naming its edition and the folders it is built from; its words above the page mention only what the page holds. Limits
sit on the line below a row, an angle also in degrees; the flag reads "less well known than a value it overrides". The
lines are at most 110 characters wide. A ball joint naming one property twice and an identical restatement of a frame are
refused (corpus 16). The old `vendor` builds a saved assessment keeps show their two joystick bases white in the asset
viewer and grey in the room view. `CLAUDE.md` does not yet list `bun run wiki library`: that file is changed only on the
owner's word. On branch `component-library-step2`; not released.

## 2026-12-09 · Component library step 2: fourth-round fixes

A ball joint's position must again name exactly three properties (a four-name list had passed since the check for
distinct names; corpus 16 now has the case). `bun run wiki library` removes only edition pages that carry its own marker,
and only pages a wiki command marks as generated are spared the 400-line guide. C-122 tells an asset that is no edition
built from its own files so, instead of pointing to `wiki library`. The package guide's new lines are wrapped to its
width. On branch `component-library-step2`; not released.

## 2026-12-09 · Component library step 2 released

Released on the owner's "Release now", after four review rounds. At landing, a test now refuses an edition page in
`wiki/80-reference/library/` left from an edition the room library no longer serves. `CLAUDE.md` names
`bun run wiki library` (owner's word). Rig B's two wiki pictures were redrawn, because the model's checksum in their
caption changed with the class word. The shared package is copied from Leitbild `401f67ba5`, which Leitbild released
the same hour with its step 6 (`959a06a9b`). Live as `cebcab6`, model `7a4db893`. On the public site: health ok. After
housekeeping, 16 editions (4 kept), no scene unreadable and none missing its edition. The demo room opens with everyone
seated, and the library pages are served.

## 2026-12-09 · Component library step 3: seat by role, no asset name in general code

Synergon's general code (server, shared, viewer) finds every asset by its roles; only the editions table in
`server/room-library.ts` names assets. A test (`server/room-library.test.ts`) reads every source file of the three,
comments and pages included, and fails on the name of any asset that has a `component.toml`.
- **Seat by role** (both solvers stay, D-69). The new role `seat` says a person can be seated in a thing; `station`
  (always a seat, checked) chooses the rig binding and the person packages it carries, any other seat the chair binding,
  sat in only when its build has what that binding reads. `isChair` is gone; the chair binding names what it misses
  (`chairMissing`). The desk a chair stands at is an asset with the role `desk`, no longer any asset with two desk points.
- **The demo rooms by role**: `operator` and `supervisor` desks, a `tiled` display for the head wall (else the first wall
  display whose mounting height can be set), a plain chair (a seat that is no station), and the `rack`,
  `power-distribution` and `floor-outlet` equipment, each the first current edition in the library's order. Instance ids
  are those of before: the places' keys in runtime-scene.toml, and the equipment named after its asset.
- **The assessments' name maps** (the viewing check's records that locate an eye and a screen; the assessment's display
  centres) moved into the assets' `component.toml` as `[carried.synergon]`, which travels to the public server as
  `server/room-carried.json` beside `room-roles.json`. An installation is always given them with the roles, so none opens an
  edition without what its assessments read of it.
- **The editions table** holds asset and version only; sources follow from them (`assets/<asset>/releases/<version>/`).
  The order stays meaningful (the first edition with a role is the one a furnished room takes); the digest is computed at
  build until step 4's lock.
- **The asset renderer** is told its asset by `tools/serve.ts` (a page without `name` is sent on with it), which also answers
  for the first asset's photo cameras at their old place.
- **Proof.** A probe at the base commit and at this one (`work/component-library/step3/pose-probe.ts`): every seated
  person of the demo and small rooms and each seatable edition with five bodies, the full skeleton of each solve, every
  report number, the viewing check's reply and each edition's digest: 35 296 numbers, no difference. The demo's pictures
  from 12 fixed cameras are the same pixel for pixel, and the page's drawn poses are equal. A new test
  (`server/unseen-edition.test.ts`) places, seats and assesses a made-up station, chair, desk and display that have only
  roles and files, and furnishes both demo rooms from the whole library under made-up names with the same scenes, reports
  and viewing check.
- The step-3 items of the freeze are lifted from `CLAUDE.md`, D-80 and the programme page. On branch
  `component-library-step3`; not released.

## 2026-12-09 · Component library step 3 after two reviews

Two reviews passed the gate; the step was changed as they asked. On branch `component-library-step3`; not released.
- **Seat and station.** `seat` now means a plain seat (the chair binding), `station` a seat with its own binding (the
  rig binding); a station no longer states `seat`. `rigMissing` lists what the rig binding reads of a station (its
  points and screens, the boxes of its pods and sticks, the pedal joints and 32 parameter records); a station that misses
  any of it cannot be sat in, so a person seated there is refused instead of failing in the report. A test holds the
  list complete: the binding over only the listed members and records gives the same result.
- **One table per asset.** What each asset is, its roles and its `[carried.synergon]`, is one table keyed by asset and
  one shipped file, `room-roles.json`; `room-carried.json` is gone. These facts are keyed by asset, not frozen per
  edition; they belong in the build's manifest with step 4.
- **Fixed instance ids.** The furnished rooms' ids spelled like an asset (the wall display, the supervisor desk, the
  rack, the board and the floor boxes) are fixed words again, on two lines marked `// instance id`.
- **What the name test reads** (`server/room-library.test.ts`): in `server/`, `shared/` and `viewer/`, every `.ts`,
  `.mts`, `.tsx`, `.js`, `.json`, `.txt`, `.toml`, `.html` and `.css` file except tests (`*.test.ts`), fixture files
  and `fixtures/` folders, plus every tool file the public server's and the page's bundles import (none today). It
  reports the name of any asset with a `component.toml` in a string literal (in code, found with TypeScript's parser,
  template parts included; in a data file, any quoted string) and in a path `assets/<name>` anywhere, comments and prose
  included. A name in prose that is no path, or in an identifier, is not reported. Exempt: the editions table in
  `server/room-library.ts` only, a line ending `// instance id`, and in a data file the value of an `"instance"` key. A
  name made of pieces at run time is not seen; the test in `server/unseen-edition.test.ts` that furnishes both rooms
  from the whole library under made-up names is the guard against that.
- **Smaller.** The viewer's eye view of an operator looks at the display centre the asset names. The demo is offered by
  the same rule the rooms are furnished by (`demoParts`), without a version check. `editionSources` always gives both
  folders. The viewing check's fingerprint still covers every asset's located-by table: covering only the scene's would
  change the fingerprint of every scene without a station.

## 2026-12-09 · Component library step 3: a third review's fixes

A fresh review found no regression and three holes; all are closed. On branch `component-library-step3`; not released.
- A station that also states `seat` was taken as the demo's chair and failed in the report. A room's chair is now a seat
  that is no station, `bun run check` refuses `station` with `seat` (C-121), and a test gives every station `seat` too
  and finds the demo's chairs still chairs.
- The name test now also reads regular-expression literals, and reads TOML, CSS and HTML files in full (bare keys, table
  headers, selectors, unquoted attributes); JSON files in their quoted strings; `.txt` files, which are prose, only for
  `assets/<name>` paths. A name counts whole or followed by `-<digits>`, not as the start of a longer word. The
  `// instance id` line marker is gone: the only exemptions are two constants, the editions table in
  `server/room-library.ts` and `INSTANCE_IDS` in `server/room-model.ts`, and only while the parser finds them plain
  strings. A self-check shows each former hole caught.
- The editions table's order decides which edition a furnished room takes; a test now pins it for every instance of both
  rooms (floor-display@1 for the freestanding display, the video wall on the demo's head wall, wall-display@2 in the small
  room).
- `tools/dist.ts` takes the release's asset view by role, the first station of the editions table, instead of by name.

## 2026-12-09 · Component library step 3: the name test's two exemptions tightened

The editions table and `INSTANCE_IDS` are exempt from the name test only as a top-level constant declared once in their
file, and `INSTANCE_IDS` may be read in one place only, the line that names the ids, so it cannot serve a lookup. The
checks page lists C-121's rule that a component states `station` or `seat`, never both. On branch
`component-library-step3`; not released.

## 2026-12-09 · Shared package copied again from Leitbild step 7 (`4c9b4d1f9`)

`shared/components` is copied again from Leitbild's `packages/components` at `4c9b4d1f9` (branch
`component-library-step7`, not yet released): a component may now name parts of other components (`src/parts.ts`, a part
cycle is a finding), with corpus cases 21 and 22. Nothing Synergon reads changed: the digests of corpus cases 01 to 20
are the same, and no asset of Synergon has parts. On branch `component-library-step3`; not released.

## 2026-12-09 · Component library step 3 released

Released on the owner's "Yes, release", after three review rounds and a final fix of the name test's exemptions. Seats
are chosen by role (`station`, `seat`); the demo rooms are furnished by role; no asset name is left in general code
outside the editions table and `INSTANCE_IDS`. The shared package is copied from Leitbild `4c9b4d1f9`, which Leitbild
released half an hour earlier with its step 7 (`3d981291d`). Live as `1f297c3`, model `7a4db893` unchanged. On the public
site: health ok, 16 editions (4 kept), no scene unreadable and none missing its edition. The demo room opens with
everyone seated and no page error.

## 2026-12-10 · Component library step 4: frozen versions and the store

Built on the owner's "start step 4 now"; on branch `component-library-step4`, not released (it rewrites every stored scene
once, and waits for the owner's word with the counts).
- **Shared package** copied again from Leitbild `bc80b410b`: earlier names (`was`) on types, properties, frames and
  ports, retired names (`retired` in `library.toml`), and releases: `release` (digest and lock), `open` (by pin,
  verified), `follow` (new pins and stated values, every rename and clamp counted, refused when a held name is gone or
  retired), a release store. Corpus cases 23 to 25; the digests of cases 01 to 22 and of the dispatch library unchanged.
- **Releases.** Every edition's build is released when it is built; the dist ships them (`server/room-releases.json`) and
  the public server keeps them verified in `<archive>/releases`. The build's pin is the release's second key.
- **Pins.** A scene file names its releases (`pins`), a named version beside it (`<id>.pins.json`). A pin that does not
  verify opens the scene read-only with a plain notice; edits and housekeeping refuse it.
- **Follow.** Housekeeping's move to current builds is now the package's `follow`: adjustments, aims, screens and cable ends
  pass through earlier names; a name that is gone keeps the scene on its builds. Refusal messages now say which release
  lacks which name (`video-wall@1 has no frame "S_second"`).
- **The one-time rewrite** runs in the first round, after a full copy of the projects folder to `copy-before-releases/`;
  nothing converts without it. `tools/room-releases.ts` runs it on a copy of a store, with a dry run and counts.
- **Proof** on a local store made at `e8c2690` with the builds of `7759543` kept (18 scenes: 7 demo, 11 other, 4 empty;
  5 named versions): the step-4 server opens all 18 before and after; the dry run writes nothing; the run converts 18 scenes
  and 5 versions (11 of them moved off the kept builds), refuses none; a second and a third run change no byte; every build
  pin resolves (153 of 153); the demo opens seated in a headless, muted browser, an existing demo scene and a new one; a pin
  changed by hand opens its scene read-only with the notice. The probe and `proof.json` are under
  `work/component-library/step4/` (not committed).

## 2026-12-10 · Component library step 4: the gate's faults and a simpler store

After an independent gate review and a simplicity review, on the same branch, still not released.
- **Package** copied again from Leitbild `9cf978425`: one stated release format (`components-release/1`) in place of the
  package's digest, so that an edit of the package's code re-pins no scene; the build key is one field (`build`); no
  release store, no `compare`, no `retired`; `follow` refuses a limit whose unit is not the held value's.
- **One release store,** Synergon's: required in every release folder (`server/room-releases.json`, `[]` when none), written
  whole when a shipped release's file differs, temporary files of a stopped write removed. A release goes with its build.
- **One scene writer** in the store derives the pins of every scene and named version it writes; a named version holds its
  pins in its own file. Nothing names a release before the data folder's marker (`releases-converted.json`), which the first
  round writes after the copy of the projects; with the marker no copy is ever made again. While the copy is there its builds
  are kept, so that a scene put back from it opens.
- **Following**: the undo history passes through the same renames; one clamp, Synergon's own (`fitPose`).
- **The tool** is for a copy only: it takes the data folder's lock, counts projects, scenes, named versions, empty and demo
  scenes on the disk beside what the store read, prints what was skipped and what a second run would change, and exits 1 on
  any difference.
- **Deploy**: after the switch it waits for the server's look at every stored scene and requires none unreadable, on a
  missing edition or read-only, and no stored release skipped.
- **Page**: a read-only scene opens for viewing only (no edit sent, panel and Undo off, a drag pans the plan).
- **Going back** is written down as it is: a redeploy of the release before reads converted scenes; the copy restores the
  files as they were.
- **Proof** on the same local store (at `ac34ed6`): the tool's disk counts equal what it read (14 projects, 18 scenes,
  5 named versions, 4 empty, 7 demo), nothing skipped; it converts 18 scenes and 5 versions (11 moved), refuses none; a
  second and a third run change no byte; it makes no copy. A damaged `project.json` on another copy: 15 projects on the disk,
  14 read, exit 1. A running server's lock refuses it. The server opens all 18 before and after, none read-only, no release
  skipped. In a headless, muted browser the demo opens seated and a drag in the plan sends its edits; a scene with a changed
  pin opens with the notice, for viewing only: Undo off, the panel inert, the same drag sends nothing, the file unchanged.
  Step 0's counts of the public data (113 projects, 112 scenes, 108 demo, 3 empty, 0 versions) are for the tool's run on a
  copy of that data before the release, on the owner's word.

## 2026-12-10 · Component library step 4: the second fix round

After a second gate review on a store built like the public one; still on the branch, not released.
- **Deploy**: every count of the stored data the server reports must be 0, `store.skipped` included (a damaged
  `project.json` failed nothing before); a count a release before it does not report is named, not failed, so going back to
  `e8c2690` passes. The check is asked every second until done (ceiling 10 min). `bun run deploy --stored` waits for the first
  round of housekeeping and the server's check after it: the server now checks its stored scenes and named versions again
  after every round (`selfCheck.round`, `house.round`).
- **The tool** classifies every file under `projects/` and lists each one the store does not read: a project without
  `project.json`, one in a dot folder or inside another's `scenes/`, a scene ending `.JSON` all fail it now. It makes the copy
  first, as the server does, so there is a way back even on the live folder. A scene refused again is counted apart.
- **The copy** carries a manifest of its files and bytes, checked before the marker.
- **Package** copied again from Leitbild `863f478ce`: the known release formats are one list and a release of any of them
  verifies; a release records every property's unit, and `follow` refuses a unit change also where there are no limits.
- **Read-only scene**: its assessments are run and read, never saved or configured. A read-only demo scene is still reset
  when its visitor opens the demo: the reset writes fresh content naming this installation's releases.
- **Export after going back**: kept as it is and stated (`tools/version.ts`, deployment.md).

## 2026-12-10 · Component library step 4: the third fix round

A second reviewer built a 116-scene store through the real APIs of the two releases before: the tool and the server's first
round agreed byte for byte, and the copy, undo, going back and the read-only guard held. Two holes in the checks were left
(still on the branch, not released):

- **`bun run deploy --stored`** passed when nothing converted. It now waits for a round that is done or stopped and requires
  it done, not stopped, nothing refused, and what the health now reports plainly under `store.conversion`: the marker, the
  copy checked, and no stored scene or version that names no releases (`unpinned`, said on the public site only once the
  marker is there). A release deployed must report every count; only one switched back to may lack a count that came later.
- **The tool** exits 1 on any scene or version refused, each listed by its path with why; no flag accepts one. It also prints
  the entries directly in `projects/` beside the project folders, for comparison with step 0.
- **The copy** has a SHA-256 per file in its manifest. Before the marker the copy must match it and the projects folder as it
  is now; a copy of an earlier state is made again (safe: nothing converts before the marker).
- **A read-only scene** refuses a named version too. The demo reset stays the one write of a read-only scene (decided).
- **Runbook**: what to do when the tool lists files a crash left (deployment.md).
- Test browsers of the step's probe reach no outside host (request interception, and a proxy that does not exist).

## 2026-12-10 · Component library step 4: the fourth fix round

A third reviewer found the earlier holes closed and the 113 entries of step 0 explained (112 projects and `workspaces.json`).
Two narrow faults and three smaller points (still on the branch, not released):

- **The public health no longer shows the store's size during the first round**: `unpinned` comes only from a check that
  began after the marker; the check at the start, made before it, says nothing.
- **A scene on a build that is gone is never moved by the conversion**: it is refused and counted (`house.stay`), so the tool
  and `--stored` fail; the owner decides. Every round before step 4 moved scenes off lost builds, so one still on such a
  build lost it since. The tool also runs the store's self-check before converting (`before`) and requires every named
  build installed.
- **The copy**: the health says whether it is there (`copy`), and `--stored` requires it until the owner removes it; then
  `--stored --copy-removed` confirms the removal. A manifest without a SHA-256 per file makes the copy again (no marker yet).
- **`--stored` says why it waits** ("a round not done: scenes open", a yes or no, never a count).

## 2026-12-10 · Component library step 4: the fifth fix round

A fourth reviewer confirmed round 4 and found the public health still telling the store's size in two ways (still on the
branch, not released):

- **No public count that grows with the store**: on the public site `store.conversion` says `allConverted` and `refused` as
  yes or no, and so do `store.house.stay` and `limited` and `selfCheck.readOnly`; a local server keeps the numbers. A
  restart in the middle of the first round showed how many scenes were left; it no longer can. The health hides counts,
  not timing (wiki). `--stored` reads either form and says "some refused".
- **An open scene no longer holds the conversion up**: a scene that only comes to name its releases gets them though it is
  open (its record does not change); only a real move waits for its visitor.
- **Tests** for a restart in the middle of the first round and for scenes open during it, against the public health, and a
  second follow of a stored record changing nothing.
- **Every browser of `bun run check` reaches only this machine** (a proxy that does not exist for every other host, and
  request interception in the Playwright check).

## 2026-12-10 · Component library step 4: the sixth fix round

A fifth reviewer found the last counts and a few loose ends (still on the branch, not released):

- **The public health's only numbers are the round and those of the builds and releases** (`house.kept`, `library.*`):
  `store.skipped.*`, `selfCheck.unreadable` and `missingEdition` are now yes or no there too, since a lost build makes
  them as large as the store. A local server and the conversion tool keep the numbers; the switch back to `e8c2690`
  still reads its numbers.
- **The conversion tool always writes its report**: a named version without instances and people is unreadable to the
  renewal as to the self-check, and any file the tool cannot read or fails on is listed with why.
- **The Playwright browsers check stops WebSockets to other hosts too** (a proxy that does not exist, with Playwright's
  forced loopback proxying for Chrome turned off) and proves it with a name outside mapped to this machine. Chrome is
  muted, Firefox's volume is 0; Playwright's WebKit has no mute switch.
- **`Browser.launch({ outside })`** in `tools/render.ts`: local only unless asked, and muted, as is the startup measure.

## 2026-12-10 · Component library step 4: the seventh fix round

A sixth reviewer confirmed the public health's only numbers are the round, the builds kept and the library's, and found three
narrow faults (still on the branch, not released):

- **One test of a scene's assets and people for every reader** (`sceneShapeOk`, the test a stored scene was already held
  to): a named version with a null asset or person, or a build that is not a string, ended the conversion tool without its
  report and counted as readable and converted in the store's look. Now it is unreadable everywhere, the tool reads and
  renews each file inside its catch and lists it with why, and a project's own failures are listed by its folder.
- **WebKit's WebSockets are sealed**: Playwright's WebKit sent them past its proxy (one reached this Mac's network address).
  Every context of the browsers check now routes WebSockets to this machine only, and its self-test tries the network
  address, so it can fail. Every page is kept silent by a script before its own (WebKit has no mute switch).
- **`--stored` requires each kind of skipped file** on the release deployed; an empty `store.skipped` passed.

## 2026-12-10 · Component library step 4: final review, and the package rebased

A seventh reviewer found the gate met (still on the branch, not released). Two follow-ups:

- **A person's body is tested exactly as before step 4.** The shared scene test had refused a body that is not an object,
  which `parseRoom` accepted before; 650,108 one-at-a-time changes to stored scenes now give the same verdict as the
  release before.
- **The package copy names Leitbild `71254c490`.** Leitbild step 8 was released first, so the package's step 4 commits
  were rebased onto Leitbild `4480fb4b0`. The files are byte-identical, and so is the digest in `copied-from.json`.
- **Run on a copy of the public data** (10 December, at this head): every stored scene converted, none refused or
  unreadable, nothing skipped, and each scene file changed only by gaining its release list. The copies were deleted.

## 2026-12-10 · Component library step 4 released (ff6c86b), seen on the public site

Released on the owner's word, after Leitbild's package part (`71254c490`, deployed the same morning). The first round of
housekeeping kept the checked copy of every stored scene and converted them: `bun run deploy --stored` passed (every
stored scene and version converted, opens and can be edited, every stored release verifies, nothing refused). The demo
room opens editable, seated, with live content on its screens. The copy stays on the server until the owner says it may
go; then `bun run deploy --stored --copy-removed`.

## 2026-12-10 · Component library step 5, piece D: scenes are stored as scenes of parts (on the branch, not released)

- **The store writes and reads the scene of parts** (`synergon-scene/1`). Any other form is refused as an unsupported
  format. Until the commands work on the tree, the scene in memory stays flat and is converted at the store's boundary
  (`server/scene-bridge.ts`, removed by the end of piece E). Save returns the scene as it reads it back. An import writes its
  scenes against the package's own release records.
- **Step 4's one-time conversion is gone**: the copy before releases, its marker, the health's `store.conversion`,
  `tools/room-releases.ts` and `deploy --stored --copy-removed`. Step 5 converts no stored data. `deploy --stored` stays as
  the check after a release's first round: every stored scene opens, nothing stays on its builds, every count is 0.
- **Housekeeping reads release digests too**: a release digest in a file names its build, so a build a scene names only
  through its lock is kept.
- **A cable to a removed part waits** in the form, as the design says, and is no longer refused.

## 2026-12-10 · Component library step 5, piece D: commands and undo on the scene of parts (on the branch, not released)

- **The scene in memory is the scene of parts.** Every edit changes the tree; the flat scene the readers not yet moved
  take is derived from it and never stored (`server/scene-bridge.ts`, removed by the end of piece E).
- **New commands** replace `instances.*`: `parts.add`, `parts.move`, `parts.swap`, `parts.remove` (`part` for
  `instance`), and `workstation.add`, a desk and its seat as one part, the seat's swivel axis `[workstation]
  seat_setback` (0.10 m, assumed, chair A of the demo) behind the desk's front edge. `parts.move` takes room coordinates,
  also for an asset inside a workstation. `parts.remove` removes what a part holds (a seat with its person, a workstation
  with its assets; a workstation's last asset takes it along) as one undo step, and names every person removed;
  `person.remove` removes a person alone. `measure.clearance` takes `part` and an optional `door` id.
- **`room.set`** edits the room's parts: `width`, `depth`, `height`, `outline`, `walls` (thickness per wall) and
  `openings` by id (a partial change, `null` removes, a new id with `kind` adds). Until the drawings read every opening a
  room holds one door and one window. The form's rules run after every change of the room.
- **The lock follows every edit**: a new edition adds its entry, a new use of an edition the scene already uses takes the
  build it stands on, the last use going drops the entry; what an edit did to the lock is kept in its undo step.
- **Undo works on the tree**: a part or person comes back with its own fields at its place in its parent; an undo is
  refused with the reason when it would remove a part that now holds something else, when the part's parent has gone
  (naming the undo to do first), or when a release it would bring back does not open here.
- **Named versions** are stored as scenes of parts too; a package still carries the flat form until piece K.
- **A lock entry that does not open** makes the scene open read-only with the reason, as a stored pin that does not
  verify does; it never counts as a scene on a missing edition.
- Agent guide, operating Skill and [remote commands](80-reference/remote-commands.md) updated.

## 2026-12-10 · Component library step 5, piece D: the review's fix round (on the branch, not released)

- **Undo never replaces a part that has taken the id since** (refused, `id_taken`, naming both), for parts, people and
  cable trays; and **a new part never takes an id the undo history still names** (`duplicate_part`, with the reason;
  generated ids skip them).
- **An undo that brings a part back takes the release the history recorded** for it (the undone edit's, else the first
  later edit that dropped it), in whatever order steps are undone, never the current one; with no record it is refused.
- **An undo that would leave a later edit's person without the seat it puts them into** is refused, naming the edit to
  undo first.
- **Housekeeping deletes nothing while a release record cannot be read**, and the health says so (`store.house.unread`,
  yes or no); the builds it keeps are named by every readable release record, also of a build that did not load.
- **A scene whose build is not here opens read-only** with the reason, and refuses edits.
- A malformed aim or a scene file without its record is reported, never thrown on. The follow ends the undo history at an
  earlier adjustment beyond a new limit instead of setting it to the limit. The retired Fieldwork page conversion is
  deleted, and several second copies with it.

## 2026-12-10 · Component library step 5, piece D: the second review's fix round (on the branch, not released)

- **One table of people's aims** (`shared/person-aims.ts`) gives both the commands' argument schema and the check a stored
  scene is read with, so every aim a command can write reads back. At a station a hand rests, points at or touches a
  member; armrest and lap are for a person in a chair and are refused at a station with a plain message.
- **A scene whose build is not installed here** answers `state` and `history.list` only; every other command is refused
  with the reason (`read_only`), never an internal error. **Housekeeping still moves such a scene on** to the edition's
  current release by the normal follow, or keeps it with the reason.
- **A new cable tray or a new door or window** never takes an id the undo history names for another kind of part; **an id
  no undo can bring back is free again**, and the refusal names the undo that would bring it back.
- An undo refused because a later edit would be stranded names the newest such edit; an undone swap that would leave a
  later edit's person without a seat is refused the same way. A workstation id of the rule's full length works.
- **A release record repaired while the server runs** counts at the next housekeeping round, without a restart.
- Agent guide, operating Skill and [remote commands](80-reference/remote-commands.md): the id rule, `duplicate_part` and
  `id_taken`.

## 2026-12-10 · Component library step 5, piece D: the demo's workstations (on the branch, not released)

- In the demo, each operator desk and the supervisor's desk with its chair are one workstation (`workstation-a`,
  `workstation-b`, `workstation-s`): moving it moves the desk, the chair and the person in it; removing it removes all
  three, and one undo brings them back. Everything stands exactly where it stood, the people are listed in the same order,
  and the desks and chairs keep their ids. [Control-room demo](50-implementation/control-room-demo.md) and the agent guide
  updated.

## 2026-12-10 · Component library step 5, piece D: the REVIEW-D-3 fixes and D2 (on the branch, not released)

- **A scene whose build is not installed here** no longer answers its page's content and discover reads with an internal
  error: they say the scene is read-only, with the reason, as every other command does.
- The id rule's text in the agent guide, the operating Skill and [remote commands](80-reference/remote-commands.md) is
  precise: a tray may take a removed tray's id, a door or window a removed opening's; the hint names an undo only when one
  on offer brings the id back. A standing person's resting hand with a target is refused, never dropped unseen.
- [Deployment](50-implementation/deployment.md): repair the release archive before restarting, because a build that fails
  to load at a start is followed away and then deleted at the first round.
- **Housekeeping follows a scene on its tree of parts** (D2): every lock entry goes to its edition's current release, with
  the adjustments, aims, screens and cable ends renamed. The undo history goes the same way, an asset removed since and a
  person's earlier state included; an earlier state that cannot follow ends the history there.
- **A scene names its releases only in its lock**: step 4's `pins` beside the record are gone from scene and named-version
  files, and `store.house.pinned` with them ([workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md)).
- **A part removed before housekeeping comes back right** (review of D): what the scene and its undo history hold of it
  (who looks at it, what its screens show, where its cables end) follows its new release too, so an Undo after the round
  brings it back with every name on the new build. The history no longer keeps old builds named after a round, and an
  earlier state whose release does not open here ends the history instead of being moved
  ([workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md)).

## 2026-12-10 · Component library step 5, piece E2: the readers on the scene of parts (on the branch, not released)

- **Every server reader takes the scene's view**, built from the scene of parts; the record holds only the scene of parts
  and its history.
- **A cable that waits says why** ([remote commands](80-reference/remote-commands.md)): for a part not in the scene, for a
  port or socket its build does not have (the package's check of the connection's ends), or `no_place` for a port its
  build has but cannot place in the room. `layer.list` no longer reports `malformed`.
- **A saved assessment stores the scene of parts** as it was, and is replayed only on the exact releases its lock names
  ([assessment](50-implementation/assessment.md)). The golden fixture was written again in that shape, after a probe showed
  the same report.

## 2026-12-10 · Component library step 5: the second review of piece D (on the branch, not released)

- **A swapped part no longer carries the wrong names through housekeeping:** when a round follows a scene, the undo
  history ends at a swap to another edition whenever either edition renames a name the scene or its history holds of
  that part ([workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md)).
- **A new part never takes over waiting references:** an id that a cable end, a look, an aim or a screen show still names
  is refused ("still named by …") or skipped when the id is generated ([remote commands](80-reference/remote-commands.md)).
- **A round follows nothing while a release record cannot be read**, as it already deleted nothing then.

## 2026-12-11 · Component library step 5: undo history cleared when a scene moves to new releases (on the branch, not released)

- **Owner decision 2026-12-10 ("Yes, simplify"):** when housekeeping moves a scene to new releases of its assets, the
  scene's undo history up to then is cleared. History lists say "Undo history cleared: the assets moved to new
  releases.", and Undo answers that there is nothing to undo, with the same note; edits made afterwards undo as usual. A
  round that moves nothing keeps the history ([workspaces, projects and scenes](50-implementation/workspaces-projects-scenes.md),
  [remote commands](80-reference/remote-commands.md)).
- The machinery that moved earlier states through the renames is gone (about 190 lines less), and the id rule is simple
  again: an id the undo history names anywhere is never given to a new part.

## 2026-12-11 · Component library step 5: the cabling's command words (on the branch, not released)

- **`layer.set` speaks the scene's words:** `raised_floor`, `trays` (`{way, points, section, carries, label?}`) and
  `connections` (`{a: {part, port}, b: {part, port}, carrier, via?}`); `layer.connect` takes `{part, port}` ends and a
  `carrier`. `layer.list` answers `raised_floor`, `trays`, `connections` and ports with `part`. The old words are refused.
  Refusals renamed: `unknown_tray`, `unknown_connection`, `tray_in_use` ([remote commands](80-reference/remote-commands.md),
  [cabling layer](50-implementation/cabling-layer.md)).
- The cabling edits now change the scene of parts directly; the conversion they went through is gone.

## 2026-12-11 · Component library step 5: the bridge removed; answers say part (on the branch, not released)

- **The conversion between the scene of parts and the old flat scene is gone** from everything but the project package
  (`synergon-project/1`), which keeps its flat scenes until its next format. A new project's scene is written as the
  template makes it, so a new demo project keeps its three workstations (before, it lost them).
- **Answers say `part`:** `discover` lists `parts` (and its member rows `part`); the live-content answers (`screens`,
  `assigned`, `skipped`, `cleared`, `waiting`, `from`/`to`) name the `part`; the refusal for an unknown asset is
  `unknown_part`; a scene's own lamp settings are stored under `lighting.parts`
  ([remote commands](80-reference/remote-commands.md), [live screen content](50-implementation/live-screen-content.md)).
- The cabling page's demo example now gives what the code gives: 12.7 m in tray T1, 11.0 m straight under the raised
  floor ([cabling layer](50-implementation/cabling-layer.md)).

## 2026-12-11 · Component library step 5: several doors and windows (on the branch, not released)

- **A room holds any number of doors and windows** (at least one door). The refusals `one_door` and `one_window` are
  gone. Both drawings draw every opening, each with its own height and sill, and a door as wide as `double_door` with two
  leaves.
- **Every reader of "the door" reads each door:** `measure.clearance` measures every door and answers with the nearest
  (`door` names it, `doors` lists each), or one door with `door`; a door's edges are named by its id
  (`door-1/threshold`, `door-1/west-jamb`); auto-placement keeps clear of every door's approach, and a wall display of
  every opening; the screening binds each door's threshold (`door/<door id>`); design has one decision per opening, by
  its id ([remote commands](80-reference/remote-commands.md), [room layout](50-implementation/room-layout.md)).
- The saved screening fixture was written again for the new binding names; every number is the same.

## 2026-12-11 · Component library step 5: the scene page reads rooms made of parts (on the branch, not released)

- **Add object offers a workstation** (a desk and its seat as one part, placed at a free place for both:
  `workstation.add` without x and y), and each release row names the version this scene would place. **`library.for`**
  answers the same for agents: the build a new part of an edition takes in the scene, the locked one when the scene
  already stands on the edition ([remote commands](80-reference/remote-commands.md)).
- **The object list nests** a workstation's desk and seat under it and a seat's person under the seat. **Dragging** a
  desk or seat of a workstation in the plan moves the whole workstation; the panel's fields move that part alone. The
  panel shows a turn wrapped to −180° to 180°.
- **Walls, doors and windows** in the room's panel: the thickness of every wall at once and of each wall with openings,
  each door and window with its place from the wall's left end seen from inside, its width, height and sill; what is not
  set reads "by rule", with a way back to the rule; **Add door** and **Add window** on a chosen wall; any opening can be
  removed but the last door ([room layout](50-implementation/room-layout.md)).

## 2026-12-11 · Component library step 5: each wall its own thickness in 3D (on the branch, not released)

- The 3D view draws each wall with its own thickness (its own, else the room's, else the rule), the corners mitred
  where two walls' outer faces meet; with one thickness for every wall the picture is the one before, number for number.
  Each door and window takes its own height and sill ([room layout](50-implementation/room-layout.md)).

## 2026-12-11 · Component library step 5: packages /2, the data folders and the one-time wipe (on the branch, not released)

- Packages are `synergon-project/2`: scenes of parts, one dependency per release with its build pin and release digest,
  and the embedded release records. A `/1` package is refused with a plain message, and the package flat converter is gone.
- The store is `<data>/scene-1`, beside `<data>/store-facts.json`. The old store `rooms` is wiped once: by
  `bun run deploy --wipe-old-data` on the accepted code, after the self-check, on proof by step 4's marker and under a
  strict lock, or by the administrator's command. The health says `oldData` and `oldFolder`. The deploy checks each
  target's command list from its `version.json`. Runbook in
  [deployment](50-implementation/deployment.md#the-data-folders-and-the-wipe).

## 2026-12-11 · Component library step 5: the gate's fix round (on the branch, not released)

- **Undo history:** `scene.reset` is recorded under the key `poses` again, as before step 5; its parts are the entry's
  keys ([remote commands](80-reference/remote-commands.md)).
- **The screening's person:** `assessment.run` reports the population and posture of the person in the first seat in the
  room's order (the order the parts were added, as the object list shows it), and a display without its own operator is
  read from the eye of the operator at the first station in that order; the operator's eye view takes the same person
  when nothing is focused.
- **Comparing versions** reports room places, as `state` gives them: an asset's room `x`, `y` and `yaw` (a moved
  workstation shows as its desk's and seat's places), a person's `seat` and `sit` or `stand`; no stored `at`
  ([portable projects](50-implementation/portable-projects.md)).
- **Words:** doors and windows in design decisions and in the room's panel are on the "south wall" (the side the wall
  closes), or "wall 3" (counted from 1) when two walls close the same side; wall ids stay internal. The agent guide and
  two pages no longer say an occupied seat cannot be removed: `parts.remove` takes its person with it
  ([several people](50-implementation/several-people.md)).
- Three helpers of the flat room (`openingSpan`, `openingProblem`, `openingWall`, with `wallRuns`) are deleted.

## 2026-12-11 · Component library step 5: the viewer's polish round, lane A (on the branch, not released)

- **No agent hints in the panel:** refusals lose "Use discover or the command's argument schema" and name walls, doors and
  parts in words. The room's only door cannot be removed: its Remove is disabled, with "A room needs at least one door".
- **Walls, doors and windows:** every wall listed, its thickness "Standard (0.10 m)" or "Same as all walls (0.30 m)" with
  "Use the standard" or "Use the all-walls thickness"; "Standard height (2.40 m)"; no "by rule". Each door and window is
  indented under its wall with its actions on one line, and its place is measured "From east end" (the end named by the
  compass from the wall's direction). The add controls sit below a divider: "Add a door or window · On [wall]".
- **Workstations:** a workstation's row in the object list is a row like the others, with its own icon, and picks the
  workstation. While a part of a workstation is picked or dragged the plan outlines all of it; Alt-drag moves the part
  alone, and the status line says so. Placement says what it moves and offers the whole workstation or the part alone.
- **Numbers:** one formatter, metres to the centimetre with a point ("3.90 m"), in text and in the fields; a field takes a
  comma too. **The plan** draws each wall at its thickness, the dimension lines and captions outside it.
- **Add object:** Workstation chosen first and naming the desk and chair it places; display names (a station by its kind);
  "(newest)" on the newest of several versions. With several doors the doorway clearance names the nearest
  ([room layout](50-implementation/room-layout.md)).
- **With the server's side (lane B):** no page shows a refusal's or a cabling problem's hint any more; a new door or window
  is sent with its kind and wall only and the server places it, or its refusal is shown as it is; the nearest door is
  named as the server names it; a move's warnings show as a notice; the Activity panel names a restored version.

## 2026-12-11 · Component library step 5: polish round, server and guidance (on the branch, not released)

- **Refusals that say how far, why and which** (the agent rehearsal): a joint setting beyond its travel names the end
  and its distance from the current setting; an opening's null on a field without a rule is refused by name; discover
  answers a workstation's desk, seat and person, and moving a desk or seat alone that parts them warns; layer.connect
  lists every port it skips with the reason and refuses an asset without ports or a `to` that is no cabling equipment;
  after project.restore undo says "Nothing to undo since the restore of version …", and an undo of an undo says there
  is no redo; the import conflict's hint names separateCopy: true ([remote commands](80-reference/remote-commands.md)).
- **New doors and windows keep their wall** (the designer's look): without an offset the server places one in the middle
  of the longest free stretch, 0.3 m from corners and other openings (opening_return, door_min_width 0.8 m,
  window_min_width 0.5 m in runtime-scene.toml [room]), or refuses: "No room for another door on the west wall".
- **Doorway clearance names the door** (name and wall); the viewing check lists "which way the seat faces" as not
  assessed.
- **Guidance:** the rehearsal's wording in the agent guide, the operating and assessing Skills and the remote-commands
  page; a refusal's message is for the person, its hint for the agent.

## 2026-12-11 · Component library step 5: the last polish round (on the branch, not released)

- **The switch decides the drag** (second design look N1): a desk or chair of a workstation, picked, offers **Whole
  workstation** or **The chair alone**; that choice moves both the fields and a plain drag in the plan, and **Option (Alt)**
  ("Alt" off a Mac) reverses it for one drag. The plan outlines only what will move, while picked and while dragged; the
  card says it in one sentence that follows the switch, and the status line the same
  ([room layout](50-implementation/room-layout.md)).
- **The warning in words, with Undo** (N2): a desk or chair moved away from its partner reads "Chair, desk A is no longer
  at Operator desk A, so Operator D no longer sits at the desk." with Undo; the server's warning is worded so
  (`chair-a is no longer at desk-a, so …`), and the page leaves out the agent's "Move workstation-a to …".
- **A door never swings across another** (S-a): a door the server places keeps clear of every other door's swept quarter
  disc, on any wall; it is moved from the middle by `door_swing_step` (0.01 m), narrowed to the least door, or refused
  ("… its leaf would hit Door 1's when both are open"); `door_swing_segments` (16) in runtime-scene.toml [room].
- **Where a new opening went** (S-c): + Door or + Window opens that wall's fold on the new opening, marks it a moment and
  says "Door 2 added to the west wall, 3.75 m from its south end" with Undo; the page leaves "or give an offset and width"
  out of the wall-full refusal (S-b).
- **Names and lines** (S-d, S-e, S-f, L-a, L-e): a new workstation's parts are "Desk, Workstation 1" and "Chair,
  Workstation 1"; the Add object row reads "Desk and task chair · v1"; the Activity panel reads Restored version “Two doors
  and a window” (11 Dec, 09:30); a wall's openings are listed in order along it; "75°" without a space.
- After-screenshots in `work/component-library/step5/gate/designer/second/after/` (not committed).

## 2026-12-11 · Step 5's last polish round: every word built from the scene (on the branch, not released)

- At the owner's question "generic or hard-coded?", the round's words now come from the scene by one rule each, and the
  tests use rooms and workstations no template holds. A part is named by its release's kind (shared/scene-words.ts
  `kindName`: the kind's word for a station, desk or display, the release's own label for equipment and furniture), so a
  new workstation's parts are "Desk, Workstation 1" and "Task chair, Workstation 1" (not "Chair, …"), a station seat's
  "Station, …"; the switch reads "Task chair alone", and the card, the status line and the Add object row
  ("Desk and task chair · v1") use the same words. A server's message reaches the page through `sceneWords` (ids as
  the parts' labels, the walls' and openings' names; no agent's instruction), and the parting warning ends "…, so
  <person> no longer sits at it". The swing test adds a hexagon with a double door; a workstation test places every desk
  and seat pair the library offers ([room layout](50-implementation/room-layout.md)).

## 2026-12-11 · Component library step 5 released (05f15b0), seen on the public site

- Rooms made of parts ([D-81](20-decisions/decision-log.md#d-81)) are live: release `20261211T055827Z-05f15b0`, on the
  owner's "Yes, release step 5". The health reads `synergon-scene/1`, store `scene-1`, every stored scene opens, the
  self-check is done; the homepage and the shared example's nested object list and room were seen in a headless browser
  with no page error. The shared library's placement is on Leitbild's main (`a13694335`).
- The old `rooms` folder is kept (`oldData: kept`) until the owner's separate yes to `bun run deploy --wipe-old-data`.

## 2026-12-11 · Old room data wiped on the public server (421d14d)

- On the owner's word ("wipe all old data"), release `20261211T072327Z-421d14d` ran with `--wipe-old-data`. The health now
  reads `oldData: wiped`, `oldFolder: absent`, store `scene-1`, self-check done. That removed every scene saved before
  step 5, demo or not, and step 4's `copy-before-releases`.
- Two test gaps showed only on a wipe build and were fixed first, each released on its own because a wipe deploys only the
  live commit: the release self-test now expects the wipe refused on its fresh test folder (9256b6d), and the switch-back
  test's stand-in releases drop the wipe flag (421d14d).

## 2026-12-11 · Component library programme closed; the public seat cap corrected in the guides

- The owner dropped step 9, the pump wear study, and the programme closed with steps 0 to 8 released
  ([D-82](20-decisions/decision-log.md#d-82); [the plan](30-plan/component-library-plan.md)).
- Corrected: the Agent guide, `remote-commands` and the `assessing-synergon` Skill said the public site refuses
  `assessment.check` beyond 4 seats; the cap is 6 since the task-chair seats (`assess.caps.seats`,
  `assets/manikin/params/runtime-assess.toml`). Found in the demo rehearsal of 2026-12-08 and left uncommitted until now.
- Tidied: merged worktrees and branches of the programme and of design mode removed in both repositories; two stray local
  test servers stopped.

## 2026-12-11 · Close-out released (8e1c1d0), seen on the public site

- Release `20261211T091320Z-8e1c1d0` on the owner's "Yes, release it": the Agent guide served at `llms.txt` now says the
  public check takes at most 6 seats, and the decision log shows D-82. The health reads `ok`, the old data `wiped`, the
  self-check done. Its first full check failed three tests while the machine was busy (two time-outs, a crashed test
  browser); each passed alone and a second full check passed.

## 2026-12-11 · A restore brings back the whole scene; room panel polish; package copy (on branch restore-and-polish, not released)

- **Restore, design decisions included:** restoring a named version wrote the version's scene but kept the design
  decisions made since. Now the scene comes back exactly as saved, its decisions included; only its id and revision are
  the live scene's (`server/project-store.ts`; the test in `server/project.test.ts` failed before:
  [design mode](50-implementation/design-mode.md)).
- **Room panel** (the designer's later items, [room layout](50-implementation/room-layout.md)): opening numbers close up
  (a generated id is named by its place among its kind, so the only door left reads "Door 1"; + Door takes the next
  number); a folded wall reads "Door 1 · 0.30 m"; a link back to a standard always follows its line on the left; an
  object row's tooltip names its release as Add object does ("Video wall · v1").
- **Rehearsal F12:** `person.report` with `what: "aims"` for a standing person gives the head's turn and the pointing arm;
  the guide says so, and that a screening run's `sceneId` is the scene's portable id.
- **Package copy:** `shared/components` is Leitbild's `packages/components` at `dc09a75f7` (n1 to n3, `HEX` exported);
  `shared/scene-rules.ts` takes the lock digest's pattern from it.
- Left for later: the object list folding (L1), a hint for a workstation dropped on standing people (L6), a fixed
  standard door height (L4: no sourced value in `runtime-scene.toml`; the head is `door_head_share` up to
  `door_head_max`, both invented), the one-pixel mitre spike (L-d), the Activity list's command ids (L-g). The scroll
  jump after a drag (L-f) did not reproduce.

## 2026-12-11 · Facility-planning leftovers closed

- The statement log of 6 December, the data-model choice and the `records-reader` branch are closed
  ([D-83](20-decisions/decision-log.md#d-83)). Fieldwork's review closed the same day with its step 4 part 1 live
  (Fieldwork 4df5952); the rest of that review is dropped.

## 2026-12-11 · Restore fix and room panel polish released (3922c62), seen on the public site

- Release `20261211T130029Z-3922c62` on the owner's yes to the simplest-resolution plan: a restore brings back the whole
  scene as saved, opening numbers close up, folded walls show their thickness, one layout for "Use the standard", release
  tooltips, and the component package copied from Leitbild `dc09a75f7` (live in Leitbild as `a51c600c5`, with one value
  for each plant kind and key). The health reads `ok`, the self-check done; the decision log shows D-83; the shared
  example opened in a headless browser with no page error.

## 2026-12-11 Ceiling lights at given positions, trunking without the cabling layer

`ceiling.at` (a list of `[x, y]` metres, 1 to 64, or null for the grid) added to `lighting.set`, validated, drawn (merged to at
most 12 light sources), shown in the room panel; wall trunking is drawn as white channels while the cabling layer is off. Page:
[lighting](50-implementation/lighting.md).

## 2026-12-11 The rig lab: a whole room modelled from photos

On the owner's request, the lab where the rig stations stand was modelled from two site photos (and one older photo for
the architecture) by a team of agents working in parallel: two independent measurers, an evidence and masking agent, a
code architect, two platform builders, a furniture modeller, a renders agent and a fresh reviewer. The room is a script
of scene commands, `scenes/rig-lab.toml`, run by the new `bun run rig script` and tested on every check. New in the
library: `wall-display@3` (70-inch, measured), `sit-stand-desk@1` and `@2`, `bookcase@1`; four tests that counted the
library's builds now follow the editions table. Two of the coordinator's early readings of the photos (which
configuration photo B shows; where it was taken) were wrong and were caught by the agents. Section:
[the rig lab](76-rig-lab/overview.md). The weekly usage limit was near its end throughout (park point 99 %). On the
owner's word ("add people, then release, push and deploy. Keep the current default demo room, and put this room under
workspace Michael and project RemoteRig") an operator was seated at each rig, the work released, and the scene made on
the public site in workspace Michael, project RemoteRig; the default demo room is unchanged.

## 2026-12-11 · One link for a workspace, project or scene

- `/workspaces/{id}` now takes a workspace or project id as well as a scene id, and opens the most recently changed scene;
  "Copy link to this …" in each breadcrumb menu; `link.for` and `bun run rig link <id>` for agents. First built as `/open/{id}`,
  changed to the existing address so that no web-server configuration changes (Caddy already serves `/workspaces/*`). See workspaces-projects-scenes.md, "Links".

## 2026-12-11 · Rig lab and links released (b3f226d, 0e28a09), seen on the public site

- b3f226d (the rig lab, rebased onto 3922c62 after a refused push) and 0e28a09 (links) are live. The room was made on the
  public site in workspace Michael › project RemoteRig › scene Rig lab by the scene script; the public site's 10 writes a
  second stopped the script at step 10, and the rest was sent paced into the same scene. The default demo room is unchanged.
- Live look: the workspace's, the project's and the scene's links each open the Rig lab; an unknown id answers 404; the
  workspace menu's "Copy link to this workspace" showed the address in a selected field where the browser refused the
  clipboard. Anyone with a public link can edit the scene (there is no view-only link yet).
