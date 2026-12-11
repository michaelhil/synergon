---
title: Workspaces, projects and scenes
tldr: Synergon is organised as Workspace → Project → Scene on both installations. A scene is the live layout (room, placed assets, people seated or standing, undo history) and opens at /workspaces/{scene}. One folder-based store holds everything; the older single-station product and the separate room store are retired.
status: living
updated: 2026-12-08
tags: [implementation, server, viewer, workspaces, projects, scenes]
---

# Workspaces, projects and scenes

## TL;DR

- **Workspace → Project → Scene.** A workspace holds projects; a project holds scenes plus its record, named versions and saved assessments; a scene is what you see and edit.
- **A scene** is a room (walls, door, window), zero or more placed assets and any number of people (up to 8), each seated at a station, seated in a task chair or standing on the floor ([several people](several-people.md)), with its own revision and undo. Inside a scene, **Show one asset** views one asset on its own; that changes only the view.
- **Links name the scene only**: `/workspaces/{scene}`. The API is `/api/scenes/{scene}/…`. The same paths work locally and on the public site.
- **New users start in one click**: **Open demo** on the homepage always opens a freshly reset, furnished demo scene. Your own scenes are in the breadcrumb at the top, with a **Play** button that opens the selected one.
- **Retired**: the single-station workspaces of the public site, the `/api/room` and `/workspaces/room` prefixes and the separate room database.

## The model

| Level | Holds | Created with | Default name |
|---|---|---|---|
| Workspace | projects | `workspace.create` (also makes a first project and scene) | My workspace, then Workspace 2 … |
| Project | scenes, project record, named versions, saved assessments | `project.create` (also makes a first scene) | My project, then Project 2 … |
| Scene | room, placed assets, people (seated or standing), lighting, what its screens show, undo history | `project.scene` | Scene 1, Scene 2 … |

Scenes made from the menus start as an empty room. Only the demo scene is the furnished example (two operator stations with an operator each, an operator desk with two people standing at it, a freestanding display and a wall display); it opens in the lighting view with the built-in pictures on its screens, and the panel's *Simulation* section puts a Leitbild scenario or Fieldwork's yard on them ([live screen content](live-screen-content.md#simulations)). Names may repeat; agents act by ID and ask when a name matches more than one item.

## In the viewer

- **Homepage**: **Open demo** opens the demo scene, reset to the furnished default every time. The bar at the top is a breadcrumb of three menus, **Workspaces ▾ › Projects ▾ › Scenes ▾**, filled in with your last scene when you have one, followed by an **Open** button (a play symbol) that appears once a scene is selected and opens it. Choosing a scene in its menu opens it directly; a single project is chosen for you. **Wiki** is at the right.
- **Editor**: the panel's top line shows `Workspace ▾ Project ▾ Scene ▾` and then the view's scope ([room layout](room-layout.md)). Each menu lists its items, marks the current one, and ends with **New …** and **Rename …**; the project menu adds **Project details…** on a local installation. In a demo scene, and on the public site in a scene of the shared workspace (*Shared*, its examples), the project menu is hidden: those projects are not the visitor's to choose, and the line keeps to three menus (the owner, 2026-12-08). A visitor's own projects are in a workspace of their own.
- **New …** asks only for a name, filled in with the next default; Enter accepts.
- `/workspaces/` reopens the last scene this browser opened; without one it offers **Open demo**. Nothing is ever created by merely loading a page, so crawlers create nothing.
- On the public site a one-time note in a visitor's own scene says: "This is your scene. Changes save automatically. Anyone with the link can open it." A demo scene says each time: "This demo resets each time you open it from the homepage. Your changes here are not kept."

## The demo

Each browser has its own demo scene (`demo.open`), kept in a workspace "Demo" that no list shows. Opening the demo from the homepage resets that scene to the furnished default (a new revision with an empty undo history) and opens it, so a demo always starts fresh and one visitor never resets another's. The demo workspace never lists its scenes, so no visitor can find another's demo. Only making a browser's first demo scene counts against the creation limit, and nothing else is made there: a project or a scene for the demo workspace is refused (`not_here`). A demo scene starts with its built-in pictures (also after a reset) and opens in the lighting view; a visitor starts simulations there ([live screen content](live-screen-content.md#simulations)).

## On the public site

The public site is an open sandbox without sign-in. The **Workspaces** menu lists the shared workspace and the workspaces this browser created or opened (kept in the browser). Any other workspace opens only from its link. Creation is rate-limited per visitor, per network block and in total. The store itself asks before it makes a scene, so the limit counts through every door (command and MCP). A scene holds at most 300 placed assets and 1 MB, its undo history not counted. The other limits are in [the live channel and the public limits](#the-live-channel-and-the-public-limits). Project files, named versions, comparisons, restores and transfers (export and import) work only on a local installation; the public server refuses them. Every scene of the shared workspace (the shared example) refuses live screen content edits (`content_not_here`), so no visitor can make every other visitor start a scenario; on the public site only YouTube and Vimeo pages are allowed on screens ([live screen content](live-screen-content.md#security-rules)).

## Storage

One store for both installations: the project folders of [portable room projects](portable-projects.md), under `<data>/projects/`. `workspaces.json` in that folder lists the workspaces; each `project.json` names its workspace. Projects written before workspaces existed belong to the default workspace ("My workspace" locally, "Shared" on the public site). On the public server the in-memory index of projects is authoritative, so an unknown ID never makes the server walk the store.

**Undo history.** A scene file holds the scene and its undo entries: at most 200, and at most 512 KB of them, but always the newest 20 (`HISTORY_BYTES`, `HISTORY_KEEP` in `server/room-model.ts`). Ordinary edits keep all 200. A cabling edit stores the whole cabling block, so a scene of the demo's size keeps about 80 of those. When entries are dropped, `historyStart` moves with them; without it a scene does not open. Earlier releases open what this one stores.

**Damaged or newer files.** One file that cannot be read never stops the server or its neighbours. An edition, an edition's receipt, a project, a scene, `workspaces.json` or a list of embedded editions that is damaged or of a newer kind is left as it is on the disk, left out, written to the log once and counted: `GET /api/health` has the counts under `library.skipped` and `store.skipped` (numbers only, no names; on the public site `store.skipped` says yes or no per kind). After a start, and again after every round of housekeeping, the public server also opens every stored scene and named version once, slowly, and reports `store.selfCheck` (unreadable, missingEdition, readOnly, done, and `round`: the round of housekeeping it follows, 0 for the start, beside `store.house.round`; how many projects and scenes the site holds is shown only by a local server; on the public site `unreadable`, `missingEdition` and `readOnly` are each a yes or no). An edition that the running release ships is put right from the release (`library.repaired`). A package export still refuses a project with an unreadable scene, so that no copy is incomplete in silence. A damaged `workspaces.json` is kept as `workspaces.json.damaged-<time>` with the next change; a workspace whose name was lost opens from its link as "Workspace".

<a id="housekeeping"></a>

<a id="releases"></a>

**Releases: every build frozen, every scene naming its releases** (component library step 4; `server/room-releases.ts`). Each build of an edition is frozen as a release of the shared package (`shared/components/src/release.ts`): what the asset's `component.toml` and the build's lifted view say, a lock of every type it reaches, the model's checksum, each property's unit, the release format (`components-release/1`; the known formats are one list in the package, and a release of any of them verifies, so that a change of the package's code re-pins nothing and a new format leaves every pinned scene readable), and the build's own pin (`rig-b@1#<build digest>`) as its second key (`build`), so every pin a scene, a named version, a saved assessment or a package holds still resolves. Its id is the edition (`rig-b@1`), its digest is of all of that. The local library makes the releases when it builds; `bun run dist` ships them in `server/room-releases.json`, which a release folder must have (`[]` when it ships none). There is one release store, Synergon's own: `<archive>/releases/<digest>.json`, each file verified when the server starts. A shipped release whose file differs is written again whole (a temporary file, then renamed; one left by a stopped write is removed); any other file that does not verify is left out and counted under `library.releases.skipped`. A release goes with its build: when housekeeping deletes a build, the releases keyed by it go too (never a shipped one).

A scene names the releases it stands on in its own lock (component library step 5: the scene in the file is a scene of parts, `synergon-scene/1`, whose `lock` holds one `{id, digest}` per edition it uses; step 4's `pins` beside the record went into the lock, D2). A named version's file is `{id, name, scene}`, the scene a scene of parts with its own lock, written in one step. A package carries versions as `{id, name, scene}`; an import drops `pins` from a version that has them (a release that does not know them exports the file as it is). One writer in `server/project-store.ts` writes every scene file and named version (save, demo, create, import, restore, housekeeping); a file of any other form is refused as of an unsupported format, and the writer returns the scene as it reads it back.

When a scene is opened every entry of its lock must open and verify in this installation's store, and its build must be here. **One that does not opens the scene read-only with a plain notice** (`/meta` says `readOnly`): edits are refused (`read_only`), and so are a named version saved of it, a saved assessment run and a change of the assessment settings (an assessment is still run and read), housekeeping does not touch it, nothing changes at read, and `store.selfCheck.readOnly` counts such scenes. The page is then for viewing only: the notice stays until dismissed, no edit is sent, the panel's controls and Undo are off, and a drag in the plan pans instead of moving an asset or a person. **The one exception, decided:** opening the demo always resets the visitor's own demo scene to the furnished default, read-only or not; the reset writes fresh content on this installation's releases, and nothing of the old demo is kept (it never is). A new use of an edition the lock holds takes the locked build; a new edition adds its current release to the lock, and an entry goes with its edition's last use.

**Housekeeping: stored scenes follow the current releases** (the owner, 2026-12-02: no old builds on the server; `server/housekeeping.ts`, `server/room-builds.ts`). A scene locks one release of each edition it uses, and each release stands for an exact build (`rig-b@1#<digest>`). Ten minutes after a start, and again every ten minutes while something is left to do, the public server does the following. A local installation does not do it by itself: nothing of a person's own projects is changed or deleted unasked (`createRoomApi(...).tidy()` is one round).

1. deletes the copy of the project folders (`before-<time>/`) that release B made before the very first move;
2. brings every stored scene and named version to the release each edition it locks ships now (`rig-b@1`), on the tree of parts (`followDoc`), by the shared package's `follow` and the rules of `parts.swap`: placement, ID, explicit adjustments, people with their aims, screen content and cables stay. What the scene holds of an asset (adjustments, the members people look at or touch, screens with content, cable ends) passes through the new release's earlier names (`was`), each rename counted (`store.house.renamed`); a name that is gone keeps the scene on its builds. An adjustment beyond a new limit is set to the limit and counted: by Synergon's own rule for edits (`fitPose`, a ball joint's angles about its neutral), the one clamp; a limit whose unit is not the stored value's refuses the move. **A round that moves a scene to new releases clears its undo history** (the owner, 2026-12-10): no earlier state is moved, so nothing in a history spans a release change. The round's own entry is then the only one and says why (`cleared`: when, and each edition moved, from and to its release, the digests shortened so that the text names no old build); `history.list` shows "Undo history cleared: the assets moved to new releases." and Undo answers that there is nothing to undo, with the note. What the scene still names of a part it no longer holds (a look, a cable end, a screen's content) waits as it was, and no new part takes that id. A round that moves nothing keeps the history. The scene's lock then names the releases it stands on. It is one new revision that Undo does not offer. A scene that someone has open and that has something to move is left for a later round; only such a scene keeps the round from being `done` (until 2026-12-03 every open scene did);
3. deletes every build that this release does not ship and that no file of the data folder names (read from the files' text in the same round, everything written meanwhile included; a release digest found in the text names its build too: every release record that can be read says which build it is of, whether that build loaded or not), and with it its releases. **While any release record cannot be read, nothing is deleted** (a record that cannot be read cannot say which build it names), **and no scene is followed either** (step 2 is skipped: a round that moves a scene clears its history, which a fault that may be repaired must never cost): the round is then not done, and `store.house.unread` says so (yes or no). The next round after the repair follows and deletes as usual. The retired `rooms-v1.sqlite.migrated` does not count.

`GET /api/health` reports each round under `store.house`; `store.house.scenesOpen` says whether the last round left a move for later because a scene was open. **The public health gives no count that grows with what the site holds**: there `store.house.stay` and `limited` are yes or no; a local server gives the numbers. What could not be read and what the look found are yes or no there too (`store.skipped.*`, `selfCheck.unreadable`, `missingEdition` and `readOnly`): a lost build or a release store that fails would make any of them as large as the store. The only numbers the public health gives of the store and the library are `round` and those of the builds and releases (`store.house.kept`, `library.*`). It hides counts, not timing: how long the check at the start or a round takes grows with the store, as it did before.

| What | What happens to it |
|---|---|
| A scene whose adjustment, aim, screen or cable would find nothing on the current build (no name and no earlier name), or whose edition is not shipped any more | stays as it is, with its builds, as a whole; counted in `store.house.stay`, the reason in the log. It names the releases of those builds that have one |
| A scene with a pin that does not verify | read-only: not touched; counted in `store.house.stay` |
| Undo history | cleared when the round moves the scene to new releases, with the note "Undo history cleared: the assets moved to new releases." (the owner, 2026-12-10); kept when nothing moves |
| Saved assessments | never changed: they are records with digests. The builds they name stay (`library.kept`) and they replay to the same report |
| Editions a package brought along (local) | used until the project's scenes and versions have moved on, then dropped from the project folder |
| Exported packages | files on a user's disk, not touched. With embedded editions they still import, and move on at the next round; one that only links an older build is refused (`missing_release`) |
| An older pin in a command (`parts.add`, `parts.swap`) | means the current build of that edition, or the build the scene stands on when its lock holds the edition |

Ten minutes, because a failed deploy switches back within the minute its checks take, and the release before must find everything as it left it. Every step may be interrupted: a scene is the old file or the new one, and a build's receipt goes before its files. `GET /api/health` has the result under `store.house` (on the public site without how much there was to move). `retained` in the catalogue marks a build kept for such a scene or assessment; it cannot be placed, and normally there is none.

**One server per data folder.** A server takes a lock on its data folder (`in-use.sqlite`, an empty file) and a second process on the same folder is refused, with the number of the first. The system frees the lock when the process ends, also after a kill. A restart waits up to 5 s for the server before it.

The retired room database of November (`rooms-v1.sqlite`) was moved into projects at the first start after it and renamed `rooms-v1.sqlite.migrated`. That file is left on the disk and read by nothing; housekeeping does not count what it names. The code that read such a database went on 2026-12-02: a data folder that still has one as `rooms-v1.sqlite` needs a release before that day first.

## The live channel and the public limits

`GET /api/scenes/{id}/live` is a stream of server-sent events (`server/live-stream.ts`, `server/room-api.ts`):

| Event | When | Data |
|---|---|---|
| `viewer` | first | `{"viewer"}`: the stream's private token for its [screen reports](live-screen-content.md) |
| `snapshot` | at once, then after every change | the whole scene, and `undoable`: whether Undo has something to take back. `id` is the scene's revision. A rename, live lighting and a demo reset come this way too |
| `end` | public site: before the server ends a stream that was given 512 KB | `{"resume"}`: a token, also the event's `id` as `end.<token>` |
| (comment) | after 15 s without an event | `: heartbeat` |

The stream sets `retry: 2000`, and `retry: 8000` as its last words when the server stops, so that a browser's own reconnect comes back after the restart.

**A page of an older release.** Only the live release is on the server, so the files an old page may still want to load are gone. The first event of a stream (`viewer`) says the site's release. A page that reconnects to another one loads itself again: at once when its tab is hidden, else it says "Synergon has been updated" with *Reload this page*. It does not reload in front of somebody, because the live screens begin anew with the page. A local installation has no release number and says nothing.

**Every open checks the release.** Since 2026-12-03 a released page (homepage, scene and project pages) names its own release (`<meta name="synergon-release">`, written by `tools/room-dist.ts`) and compares it with the server's (`/api/health`, never cached) before the app starts (`viewer/release-entry.js`). An older page, such as one the browser kept when it restored a tab, loads itself again; a page shown again from the browser's memory (back, forward) is compared too. Once per release and tab, so that page and server differing while a deploy switches does not loop; without an answer within 2 s the app starts. What may come from the browser's cache after that cannot be old: scripts and stylesheets have the release's tag or their content's hash in their address, library files their digest, and a scene's data is never cached (`no-store`). Not covered: the wiki's pages (asked for anew at every ordinary visit, `no-cache`) and the texture transcoder `/libs/basis/`, whose address has no tag and which changes only with three.js.

**Compression.** With `Accept-Encoding: gzip` (every browser) the stream is one gzip file, flushed after every event, and each event is compressed once for all viewers with the event before as its dictionary: about 135 bytes for a moved desk in the demo instead of 13,111. Chrome, Firefox and WebKit received all events within 16 ms (2026-12-02). Caddy passes it on at once, as any `text/event-stream`.

**The place of an ended stream.** A stream that the server ended keeps its place in the limits for up to 45 s, because bytes given to a client that does not read stay in the kernel's memory ([host check H14](server-and-host-setup.md#host-check-h14-live-streams-that-do-not-read)). A client that connects again with `?resume=<token>` has read everything, and the place is free at once. A browser's own reconnect sends the same token by itself, as `Last-Event-ID`. A token counts once.

| Public limit (`server/limits.ts`) | Number |
|---|---|
| Edits | 60 a minute per visitor, 10 a second per network block, 50 a second in all |
| Posted commands that only read (state, discover, measure.\*, content.list, layer.list, assessment.check and the like, by command or MCP) | 300 a minute per visitor, 60 a second in all; never counted as edits |
| `person.report`, counted in people | 120 a minute per visitor, 960 in all |
| Any post | 60 a second per block, 200 in all |
| Every request but library files | 600 a minute per visitor |
| Library files (`/api/library/`) | 2,400 a minute per visitor, 7,200 per block (opening the demo for the first time asks for about 120) |
| Making a workspace, project, scene or demo | 10 an hour per visitor, 30 per block, 200 a day in all |
| Live streams | 6 per visitor, 12 per block, 150 in all |

The library's files are compressed once per content, not per edition, and at most 48 MB of them are kept in memory.

## Gone

The single-station workspaces (one rig per workspace, with a viewer, an API and a guide of their own) were the first product; the
public site stopped serving them on 2026-11-27 and their code was deleted on 2026-12-02 (git has it). Their data on the server's
disk was left as it was. The addresses `/api/room`, `/workspaces/room` and links of that form are gone too.

## Links

One address for any of the three: `/open/{id}`, where the id is a workspace, project or scene id, on the installation's own origin
(local and public). The page asks the server (`link.for`, a read; also allowed on the public site) which scene it opens and goes
there: a scene opens itself (as `/workspaces/{scene}` does, which keeps working); a project opens its most recently changed scene;
a workspace opens its most recently changed project's most recently changed scene ("changed" is the stored scene file's time; ties
go to the first by name). An unknown id gets a plain page saying the link is not valid, with a link to the homepage. The
breadcrumb then shows where the person is. Each breadcrumb menu has "Copy link to this workspace / project / scene" (it says "Link
copied", or shows the address in a selectable field when the clipboard is refused); the demo workspace has none, as every browser
has its own. For agents: `link.for {id}` returns `{url, kind, name, opens}`, and `bun run rig link <id> [--server URL]` prints it.
The web server of an installation must serve the viewer page for `/open/*` (`deploy/synergon.caddy` and `tools/room-serve.ts` do).

## Deferred

Keeping a copy of the demo as a scene of one's own; duplicating and deleting scenes, projects and workspaces; removing unused sandbox workspaces after a while; a phone layout with a drill-down sheet; an asset editor.

## Related

- [How to work with Synergon through an AI agent](../80-reference/agent-how-to.md)
- [Remote commands](../80-reference/remote-commands.md): the full agent interface.
- [Room layout](room-layout.md): the scene editor.
- [Portable room projects](portable-projects.md): project record, versions and transfer.
