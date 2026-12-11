---
title: Deployment
tldr: Every push to main deploys automatically; bun run deploy does the same by hand. It checks everything, builds the viewer, model, wiki and server into one release, uploads it through a restricted account, switches the site atomically, checks it over HTTPS at synergon.mightwork.ai and switches back on failure. The host's one-time setup, its service and the cutover from the earlier address are on a page of their own.
status: living
updated: 2026-11-28
tags: [deployment, implementation, wiki, viewer, server]
---

# Deployment

## TL;DR

- **`bun run deploy`** publishes the viewer at `synergon.mightwork.ai/` and this wiki at `synergon.mightwork.ai/wiki/` ([R-64](../10-request/requirements.md#r-64), [R-65](../10-request/requirements.md#r-65), [SF-25](../10-request/requirements.md#sf-25), decision [D-32](../20-decisions/decision-log.md#d-32)). Always run **`bun run deploy --dry-run`** first: it does every local step and prints the exact server commands without running them.
- It refuses to publish when `bun run check` fails, when `bun run wiki lint` finds an error, or when the git working tree has uncommitted changes. What goes live is therefore always a commit that passed every check.
- Each deployment is a **complete new folder** on the server; the live site is a symbolic link switched in one step. A failed check after the switch puts the link back automatically. After a good deploy only the live release stays on the server (the owner, 2026-12-02); to go back later, deploy the older commit again ([going back](#going-back)).
- The distribution is about **21.3 MB in 151 files** (*measured* on 2026-11-24 with 37 wiki pages; 17 MB in 129 files on 2026-11-23): viewer 0.75 MB, server 65 kB, model 0.94 MB with its description, wiki 19.6 MB, almost all of it images. No file under `private/` or `work/` is ever copied, and every photograph in it is a masked copy.
- **Releases are made locally** ([D-62](../20-decisions/decision-log.md#d-62), 2026-11-28): `bun run deploy` from a clean checkout of `main` on a machine with the deploy key. It runs the full check there, including the headless-browser checks, then uploads, switches and verifies the live site. A push no longer deploys: GitHub runs only the quick checks (`bun run check --fast`) on every push ([GitHub](#github-quick-checks-only)). The deploy key can log in only as the unprivileged account `synergon-deploy` and run only the deploy script's own commands inside `/srv/synergon`.
- **The server** is part of the release: `server/server.js`, the live channel and the commands behind `synergon.mightwork.ai/api/` ([the platform plan](../30-plan/platform-plan.md)). On the host it is one service, `synergon-server`, on `127.0.0.1:4191`, reached through one Caddy route; its own code is never served ([the server and its host setup](server-and-host-setup.md)). The release keeps today's layout: no split into a served and an unserved folder ([D-42](../20-decisions/decision-log.md#d-42)).
- **Order of the first rollout:** the host's setup (`deploy/setup-server.sh --apply`) must run **before** the first release reaches `main`; the deploy refuses otherwise. **Status on 2026-11-25: prepared, not yet run.** The files, the setup script and its tests are in the repository; the owner approves the commands as one batch ([order and status](server-and-host-setup.md#order-of-the-first-rollout)).
- **The address.** Synergon is served at `synergon.mightwork.ai` (the viewer at `/`, the wiki at `/wiki/`, the server at `/api/`). The bare domain `mightwork.ai` serves nothing: it answers 404 for every address.

The script is `tools/deploy.ts`, its settings `deploy.config.json`; the checks it runs are on the [checks page](../40-method/checks.md).

<a id="public-rooms-and-existing-station-workspaces"></a>

## What the public site serves

Since 2026-11-27 the public site serves one product, organised as Workspace → Project → Scene
([workspaces, projects and scenes](workspaces-projects-scenes.md)). Caddy forwards `/api/*` unchanged to the
service and rewrites `/workspaces/*` to the page of the release; the paths are the same as on a local installation.
The service (`server/room-public.ts`, bundled as `server/server.js`) runs only the scene API; it no longer contains
the single-station server. The retired room database was moved into
projects in November (`rooms-v1.sqlite.migrated`) and is not read any more. The single-station data under the data folder is left untouched and is
not served.

| Address | Contents |
|---|---|
| `/`, `/llms.txt` | Homepage and the guide for agents |
| `/workspaces/<scene>`, `/workspaces/` | Scene editor; without an ID the last scene of this browser, or a start screen |
| `/api/workspaces`, `/api/workspaces/<id>` | The shared workspace; one workspace's projects and scenes |
| `/api/scenes/<scene>/state\|command\|live\|mcp\|discover\|meta\|content\|seen` | One scene: state, commands, live events, MCP; what its screens show and the viewers' reports of it ([live screen content](live-screen-content.md)) |
| `/api/projects/command`, `/api/projects/mcp` | Create and rename workspaces, projects and scenes |
| `/api/catalog`, `/api/library/<digest>/` | Installed editions and their verified, immutable dependency files; the people's files under the digest of the person packages (`peopleUrl` in the catalogue), so that a rig built again does not make browsers fetch them again. Since release B they lie in the release's `server/library/`, which Caddy never hands out: until then every file also answered under `/library/<digest>/`, without the server's limits |
| `/standards/workstation-screening.md` | Public criteria read by the assessment engine, also rendered in the [standards wiki](../85-standards/workstation-screening.md) |
| `/wiki/` | Public project documentation |

The public store lives under `/var/lib/synergon/scene-1` (since step 5, rooms made of parts; the releases before
kept theirs in `/var/lib/synergon/rooms`, which step 5 never opens: [the data folders and the wipe](#the-data-folders-and-the-wipe)).
It holds the workspaces, projects and scenes, and its `public-library-v1` archive keeps redistributable editions admitted by published
release catalogs. A new edition is verified and installed atomically. Stored scenes follow to the current builds and the
builds nothing needs any more are deleted ([housekeeping](workspaces-projects-scenes.md#housekeeping)). Include this directory with the existing station data in backups. Local project packages,
imports and customer requirements stay in their own local installation.

## What is published

`bun run dist` builds the browser bundle, the first station's model (the deploy's own file check), the declared room
editions and their file inventories, the public screening source and the wiki. The backend entry
`server/room-public.ts` builds to `dist/server/server.js`. The release stores its catalog and evaluator
source under `dist/server/`, which Caddy refuses to serve. `version.json` records the revision,
station format, room format and current release pins.

Local distribution checks launch the bundled server against disposable storage. Chromium opens the
room plan, renders the seated operator in 3D and follows an original station link. An isolated edit
and assessment exercise the public API. A second server starts from a release that omits the station
edition and verifies saved room state, exact model bytes, solved eye measurement and the previous
station database row. Production release probes read the station index and metadata only. They also
verify the public room revision, catalog, commands, directory, screening source and project boundary.

The wiki site has navigation by section, a table of contents per page, the TL;DR highlighted, a status
badge and the date of the last update, previous and next links, a search over titles and summaries,
light and dark themes, tables that scroll sideways on a phone, and a link back to the viewer. Every page
carries `noindex`, so search engines are asked not to list it.

Never in the distribution: anything under `private/` (photo originals, solved cameras, unmasked renders)
or `work/`. `bun run dist` compares every file it writes with every file under `private/` by size and
hash and fails on a match; `bun run check` scans every file outside `private/` and `work/` for banned
names. The photo comparisons in the wiki are made from the masked copies only (next section).

## Images for the wiki

**`bun run render --set wiki`** regenerates every model image the wiki uses, under names that never change,
so pages need no edit when the model changes (about 10 s, *measured*):

| Folder | Files |
|---|---|
| `wiki/img/model/` | `rig-b-contact-sheet.jpg` (five orthographic views and one perspective); `rig-b-parts-colour-coded.jpg` (one colour per part, with legend); `rig-b-group-<group>.jpg` for platform, seat, pods, stand, pedals; `rig-b-view-front-left.jpg`, `-rear-right.jpg`, `-operators-eye.jpg`, `-side.jpg` (1600 × 1000); `rig-b-joint-limits.jpg` (seat slide and recline, monitor height and tilt, joystick pitch and roll, armrest pad and a pedal, each at both ends of its travel) |
| `wiki/img/matched/` | per solved photo camera: `rig-<rig>-photo-<n>-side-by-side.jpg` (photo, model), `-outline.jpg` (model outlines on the photo), `-strip.jpg` (all three); `<rig>` is b, c1 or c2, the rig in the photo |

The photo comparisons use the **masked** photographs in `wiki/img/photos/` as the photo layer (the same
framing as the working copies, smaller: the camera's pixel numbers are scaled to fit). While they are made,
the local server has no route to `private/` at all except the camera file, which it answers already
re-pointed at the masked copies; the tool also stops if the page asks for any file it does not expect.
`bun run render --set matched --photos wiki/img/photos` makes the comparisons alone.

An image whose new picture is the same as the file already there (up to the noise of JPEG coding) is left
untouched, so running the set again on an unchanged model changes no committed file. Every image is a
JPEG under 400 kB.

## The deploy pipeline step by step

Settings, in `deploy.config.json` (committed):

```json
{
  "host": "synergon-deploy",
  "remoteRoot": "/srv/synergon",
  "publicUrl": "https://synergon.mightwork.ai/"
}
```

A release is about 77 MB in 520 files. Until 2026-12-02 five were kept (`keepReleases`); now only the live one is.

`host` is an SSH alias from the deploying person's `~/.ssh/config`; no address, user name or key is
stored in the repository.

1. **Refuse early** (all reasons are listed at once):
   - the git working tree must be clean; a folder that is not a git repository yet counts as not clean
     (override: `--allow-dirty`);
   - `bun run wiki lint` must report no error (override: `--allow-lint`).
2. **Build, then check, locally**, stopping at the first failure; nothing has touched the server yet:

   ```sh
   bun run build               # the model: 0.2 s
   bun run render --set wiki   # the wiki's images: 10 s (--no-images skips it)
   bun run wiki index          # the generated index: 0.01 s
   bun run wiki build          # the wiki site: 0.15 s
   bun run check               # every check; builds dist/ and checks that one (about 9 min)
   ```

   Nothing is built after the checks: what goes up is the `dist/` that `bun run check` built and tested (until 2026-12-02 it was
   built afterwards, and the deploy tests ran on the one before). The release stands on the run's **receipt**
   ([the gate](../40-method/checks.md#the-gate-around-the-checks-2026-12-02)): a whole run on exactly these files, every check
   passed, no file changed while it ran, and `dist/` still the same to the byte. The last run counts; an earlier failure on the
   same files is printed and kept in the deploy receipt, because it points at a check that fails now and then.

   **`--force-check "<name>,<name>"`** releases although checks failed. It must name exactly the failed ones, as the refusal
   prints them, and it is written into `dist/deploy-receipt.json`, the timeline and the last lines of the command. Say in
   [the log](../log.md) why. There is no way past a missing receipt, an unfinished run or a changed `dist/`: run the check.

   If these steps changed a committed file (a regenerated image, the index), the site would not match
   the commit, and the deployment stops with the list of files: commit them and run it again.
3. **Ask the server's route first** (new in step 1; only for a release whose `version.json` has a
   `server` entry): with the old release still live, `GET https://synergon.mightwork.ai/api/health`. A 404
   means the web server has no route for the API, hence no 404 rule for `server/` either, and the new
   release would make `server/server.js` public; no answer means the rule cannot be confirmed. Either
   way the deploy stops here, before anything is uploaded, and prints the [order of the first
   rollout](server-and-host-setup.md#order-of-the-first-rollout). A 200 (an older server) or 502/503 (the route without a running
   service, as before the first server release) lets it go on.
4. **Upload** a new release folder named after the build time and the revision, for example
   `20261123T204500Z-3f2c1ab`:

   ```sh
   ssh synergon-deploy 'mkdir -p /srv/synergon/releases'
   rsync -az --delete dist/ synergon-deploy:/srv/synergon/releases/20261123T204500Z-3f2c1ab/
   ssh synergon-deploy 'chmod -R u+rwX,go+rX,go-w /srv/synergon/releases/20261123T204500Z-3f2c1ab'
   ```

   A release folder that already exists is never overwritten.
5. **Switch** the live link in one step (the web server sees either the old or the new release, never a mix):

   ```sh
   ssh synergon-deploy 'ln -sfn /srv/synergon/releases/20261123T204500Z-3f2c1ab /srv/synergon/current.tmp && mv -T /srv/synergon/current.tmp /srv/synergon/current'
   ```

6. **Check the live site over HTTPS**: the viewer page answers 200 with HTML; `version.json` is exactly
   the one just built; the model file has the same size and SHA-256 as the local one; the wiki's start page
   and two wiki pages answer 200. New in step 1, for every release: `server/server.js` must **not** answer
   200 (the server's code is in the release folder but never served). For a release with a server:
   `api/health` must report the deployed revision within 20 s, asked every second (a 404, or a 502 or
   another revision after 20 s, is a failure); then, asked every second until it is done (at most 10 min), every count of the stored data must be there and 0 (`store.skipped`, `store.selfCheck`, `library.releases.skipped`); only a release switched back to may lack a count that came after it (named in the receipt).
   `api/commands` must serve exactly the command ids of the target's `version.json` (`server.commands`, written by `bun run dist`);
   the target is the new release on the way forward and the release before on the way back. A target without the list is the
   release before step 5, checked for `instances.move` and `assessment.run` as then.
   After a release, run `bun run deploy --stored` (read only): it waits for the first round of housekeeping that is done or stopped and the check after it, and requires the same counts, the round done and not stopped, and nothing staying on its builds (`store.house.stay`). While it waits it says why (for example "a round not done: scenes open"; never a count). The public health says yes or no, never how many. Every browser of `bun run check` reaches only this machine (`tools/chrome.ts` `LOCAL_ONLY`).
   Each check is tried three times a second apart. If one
   fails, the link goes back to the previous release, that release is checked, and the command ends with
   an error; the failed release stays on the server to be looked at. The link does **not** go back when the failed release may
   have written data that the previous one cannot read ([going back](#going-back)): it stays live, and the command says so
   and what to do. Whether there is a way back is asked, and printed, before the switch. Three more things are reported as
   warnings only: `/wiki` redirects to `/wiki/`, the address of a workspace (`/workspaces/<id>`) gives the viewer page, and
   the `X-Robots-Tag: noindex` header is sent.
7. **Tidy up** (only after the checks passed): every release folder but the live one is deleted.
8. **Report**: a summary on the screen and `dist/deploy-receipt.json` with the release, the previous
   release, the version, every remote command, every check and the server's state, and what the check's receipt said. The file stays on this
   machine: until 2026-12-02 a `--prepared` release carried the dry run's copy to the site (`/deploy-receipt.json`: the host's
   SSH alias, the folder names and the remote commands; no key and no address).

`bun run deploy --dry-run` runs steps 1 and 2 for real and prints the probe of step 3 and the commands
and checks of steps 4 to 7 without running them. **`bun run deploy --prepared`** (new in step 1) runs
only steps 3 to 8, and refuses unless the working tree is clean and `dist/version.json` says it was built
from that same commit without uncommitted changes (what a dry run of the clean commit leaves behind), and the check's receipt
says that this very `dist/` passed;
GitHub Actions uses the pair so that the deploy key is on disk only for the network part. Measured on 2026-11-23 on the build machine (one Apple M2): a dry run takes about 17 s, of
which the documentation images take 10 s, `check` 4.5 s and `dist` with its browser test 1.5 s. The same
pipeline was run end to end against a stand-in server on the build machine (a local folder reached
through a substitute for `ssh`, and a local web server): three deployments, pruning and an automatic switch back after a deliberately failed check all behaved as
described (*tested*). Since the first deployment on 2026-11-23 it runs against the production server
on every push ([production state](#production-state)).

<a id="rolling-back"></a>

## Going back

**A failed deploy goes back by itself** (step 6), within the minute its checks take. The release before is still on the server
then, and the new one has changed nothing that is stored: its [housekeeping](workspaces-projects-scenes.md#housekeeping)
begins ten minutes after its start.

**Later, deploy the older commit again**: `git switch --detach <commit>` in a clean checkout, then `bun run deploy` (about ten
minutes with the check). `bun run deploy --rollback` and the older release folders are gone since 2026-12-02. The stored scenes
have followed to the newer builds of the assets by then, and follow back to the older commit's builds the same way. The copy of
the project folders from before the first such move (`before-<time>/`) goes ten minutes after the start of release E.
**Going back across step 5 (rooms made of parts)** works until the old data is wiped, and not after. Step 5 keeps its store in
a new folder, `scene-1`, and never writes the old one, `rooms`, which the release before reads as it left it; step 5 converts
nothing. After the wipe there is no way back but the optional archive ([the data folders and the wipe](#the-data-folders-and-the-wipe)).
Step 4's one-time conversion (the copy `copy-before-releases/`, its marker, `tools/room-releases.ts` and
`deploy --stored --copy-removed`) went with step 5.

**When it does not go back by itself.** The failed release's `version.json` `writes` names something that the previous one's
`reads` does not: a scene saved in between could not be opened there. The deploy says so before the switch, and the failed
release stays live; deploy a fixed one. `reads` lists what a release can open in stored data that the one before could not (a
scene field, a file format, a kind of history entry or of library edition), `writes` what it may put there. Both are empty
since 2026-12-02 (`content` and `layers` went: every release that can still be live reads them). A new name goes out in two
releases, the reader first
([D-61](../20-decisions/decision-log.md#d-61); `tools/version.ts`). `tools/deploy-tests/deploy-checks.ts` tests the rule, and
`tools/deploy-tests/switch-back.test.sh` publishes good and failing releases to a stand-in server.

After any switch the service exits by itself (it watches where `current` points, every 2 s) and systemd starts it again from the
release now live.

**Repair the release archive before you restart the server.** A build that fails to load when the server starts (a damaged
copy, a file missing from the archive) counts as lost for that run. Its scenes open read-only, and the server's first round of
[housekeeping](workspaces-projects-scenes.md#housekeeping) moves them on to the edition's current release. After that, nothing
names the lost build, so the round deletes it. Nothing in a scene is lost, because the scene moves to the current release.
But a build that was only damaged for a moment is gone after that first round. So when the health or the log reports an
edition or a build that could not be read, put the archive right first (copy the build back from the release folder or from
an archive), and only then restart. A release record that cannot be read is safer: while one cannot be read, housekeeping
moves no scene and deletes no build (`store.house.unread`), and the first round after the repair goes on as usual.

<a id="the-data-folders-and-the-wipe"></a>

## The data folders and the wipe

**Folders named by their format** (component library step 5, `server/store-facts.ts`). A release keeps its store in
`<data>/scene-1` (`/var/lib/synergon/scene-1`; locally `work/synergon-data/scene-1`). The releases before step 5 keep
`<data>/rooms`, which step 5 never opens or writes, and which they never leave. So a failed step 5 deploy goes back to a store as
it was, and `READS` and `WRITES` stay empty (the note in `tools/version.ts`). A leftover `scene-1` of a failed first attempt
is a valid store and is reused. Locally, the old store `work/room-layout` is never opened or deleted; `bun run serve` names it
while it is there.

**The facts file** `<data>/store-facts.json` lies outside every store and is written by one module, atomically. It records when
`scene-1` was made (`created`, written by the start that found no `scene-1`, before the folder is made; never for a folder that
is there) and, under `rooms`, the wipe: `{release, hidden, state: intent|renamed|removed, at}`. A facts file that cannot be read,
or a `scene-1` without a recorded creation, refuses every wipe.

**No start ever deletes anything on its own.** `rooms` is wiped once, only by one flag, after the owner's word, on the code the
owner accepted:

```sh
bun run deploy --wipe-old-data
```

- **The deploy refuses** unless HEAD is the live release's revision (deploy the accepted release first, then the same commit
  again with the flag: nothing newer may ride along), and the live health reports `data: "scene-1"`, a clean store,
  `oldData` `kept` (or `intent, untouched` or `refused`) and `oldFolder: "present"`. It passes `--wipe rooms` to
  `bun run check`, which passes it to `bun run dist`; only that writes `"wipe": ["rooms"]` into `version.json`, never the
  environment. On both paths, the build and `--prepared`, the deploy refuses unless `dist/version.json`'s flag equals its
  command line. The receipt records the command, and the summary prints it before the switch.
- **The server wipes** in deployed mode only (the flag is refused and logged in local mode, and outside a release layout),
  after it listens and after its first self-check found the store clean (every scene read, none read-only, nothing skipped):
  1. the facts read (a wipe fact `removed`: nothing; `renamed`: step 9);
  2. `scene-1` a real folder, not inside `rooms`;
  3. `rooms` literally that, a real folder (not a link), neither the store nor inside it, holding step 4's marker
     `releases-converted.json` whose `at` is **older than `scene-1`'s creation** (a `rooms` made after the store, by an old
     release started by mistake, fails here), and no `.rooms-wiped-*` in `<data>`;
  4. to 8., as one synchronous run: `rooms`' strict lock (it never waits and never makes the folder), `current` read again (it
     must still be this release), the intent stored, `rooms` renamed to `.rooms-wiped-<release>`, the state `renamed`;
  9. the hidden folder, checked again, removed in the background; the state `removed`. Any release does this step.
- **A crash** between the intent and the rename leaves `rooms` and no hidden folder: any flagged release (or the administrator
  command) goes on. After the rename (`rooms` gone, the hidden folder there) any release goes on with step 9. Both or neither
  there: refused, `interrupted`, and the owner decides.
- **The administrator command**, when the flag cannot be used (the deploy prints it), with the server stopped:

  ```sh
  sudo systemctl stop synergon-server && sudo -u synergon /opt/synergon/runtime/bun /srv/synergon/current/server/store-facts.js wipe --data /var/lib/synergon; sudo systemctl start synergon-server
  ```

  It does steps 1 to 8 with the same checks (it takes `scene-1`'s lock, so it refuses while a server holds it, and it refuses
  when `scene-1` is not there); the server does step 9 at its next start, so the fact is the same as a flagged wipe's.

**The health's two words:** `oldData`, from the facts only: `kept`, `intent, untouched`, `interrupted`, `wiping`, `wiped`,
`refused` (this start refused the flag; the reason is in the log), `facts unreadable`, `facts incomplete`. `oldFolder`,
from the folder only: `present` or `absent`. A `rooms` that appears again after the wipe changes only `oldFolder`; it is never
wiped by the flag (the fact exists); remove it by hand if wanted.

**Tests:** `tools/deploy-tests/wipe-checks.ts` (every refusal, the wipe, each crash state, a second start, a killed start
between the facts write and the folder, the administrator command, a `rooms` made again, on a temporary release layout of
`dist/`) and section 13 of `tools/deploy-tests/deploy-checks.ts` (the deploy's guards and flags), both in `bun run check`.

### The release runbook of step 5

1. **Disk.** Before the release, check that the free disk exceeds the size of `rooms`' installed builds plus half that size:
   at its first start `scene-1` installs every shipped build a second time while `rooms` still holds its own.
2. **A broken leftover `scene-1`.** The deploy requires every scene readable and none read-only, so a broken leftover blocks
   every retry. While the release before step 5 is live, an administrator deletes `/var/lib/synergon/scene-1` and the
   `scene-1` entry of `store-facts.json` by hand; before the wipe they hold nothing of value.
3. **Release** step 5 with `bun run deploy` (no flag), after the owner's word. Then `bun run deploy --stored`.
4. **Before the wipe**, with the owner's permission: a read-only copy of `/var/lib/synergon/rooms/projects` into
   `work/component-library/step5/before-wipe/` (never committed). Step 5 never writes `rooms`, so from the release on this
   copy is the data that is wiped. The four non-demo scenes are found there (the public site lists only the shared
   workspace) and shown to the owner as pictures (plan, 3D, from each door) by a local server of the live release before
   step 5 on a copy of that copy. The owner is told that the new release does not import them. Optional: an off-server archive
   of all of `rooms` by the administrator, as a way back.
5. **The owner's word on the wipe**, then `bun run deploy --wipe-old-data` from the same commit.
6. **After `oldData` reads `wiped`,** deploy the next release without the flag soon. Until then every restart reads the
   flag again, which is safe: the fact says `removed`.

**What the wipe removes: `/var/lib/synergon/rooms`, as a whole:** every workspace, project and scene of the releases before
step 5 (117 on 10 December, 113 of them visitors' demo scenes), named versions, undo histories, saved assessment runs and
embedded packages, step 4's kept copy and marker, the old library and its kept builds, and leftovers. **Not touched:** the code
releases, the runtime, the web server, the deploy keys and Leitbild. **The way back:** before the wipe, deploy the release before
step 5 again; after it, only the optional archive (accepted by the owner).

## Live screen content in a release

Since release B of [live screen content](live-screen-content.md) (2026-11-28):

- **The frame policy.** `bun run dist` inserts, right after `<head>` of the release's `index.html`, `<meta http-equiv="Content-Security-Policy" content="frame-src …">` with the app origins and public sites of `server/live-apps.json` (sorted). It sets nothing else: no `default-src`, no `child-src`, so workers, `blob:` and three.js are unaffected. The distribution's own check asserts the tag and that there is no other policy. The local server sends `frame-src https: http://127.0.0.1:* http://localhost:*` as a header on its pages instead.
- **A live check.** The deploy checks that the homepage (and `workspaces/deploy-check` when that page answers 200) carries exactly the tag of the repository's `live-apps.json`. The dry run lists it among its "would check" lines.
- **No outbound requests.** The public server may not open any connection to another host (its service already blocks it); `server/no-outbound.test.ts` fails on any network call in the server's code. App item lists are configuration, refreshed by hand with `bun run live-apps refresh <app>` and committed.
- **The contract probe, by hand before a deploy.** `bun run live-apps check` reads the apps themselves: the list each serves equals the committed copy, its page's `frame-ancestors` names this site, and no page of the demo forbids framing ([the screen protocol](screen-protocol.md#the-contract-probe)). It is not part of `bun run check` or of the deploy's own checks, which must not depend on another site being up.
- **Switching back.** `reads` and `writes` keep a failed deploy from going back to a release that cannot open what it stored ([going back](#going-back)).

<a id="next-admin-run"></a>

## Next admin run

Headers that only an administrator can add, because Caddy serves Synergon's pages as files and a deploy never changes `deploy/synergon.caddy`. None is needed for live screen content step 1; meanwhile the viewer hides *Show* and *Use* when Synergon is itself shown inside another site's frame. Add them to the site block at the next run of the host setup, after checking each on a test release:

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | `frame-ancestors 'none'` (in addition to the meta tag's `frame-src`, which stays in the page) | no other site can frame Synergon (frame-ancestors cannot be set by a meta tag) |
| `X-Frame-Options` | `DENY` | the same, for older browsers |
| `Permissions-Policy` | deny what no page on a screen needs (for example camera, microphone, geolocation, payment, usb) and delegate nothing to frames | a page on a screen cannot ask for these through Synergon |
| `Origin-Agent-Cluster` | `?1` | Synergon's page runs in its own process group, apart from pages on the screens |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` | a window opened by a page cannot reach Synergon's window, while app pages may still open their own popups |

<!-- The exact Permissions-Policy list and COOP value are to be settled at that run; the build plan names the headers, not their values. -->

## What the server must provide

The deploy script never reads or changes the web server's configuration. It expects:

- an SSH alias `synergon-deploy` (the `host` in `deploy.config.json`) that logs in as the unprivileged
  account `synergon-deploy`, which owns `/srv/synergon`; `rsync` and the GNU core utilities (for
  `mv -T`) on the server. Locally the alias is in `~/.ssh/config`; in GitHub Actions the workflow
  writes it;
- on the server, the gate `/usr/local/bin/synergon-deploy-gate` (source: `deploy/synergon-deploy-gate.sh`)
  as the forced command of every key of that account (next section);
- a static file server that serves the folder `/srv/synergon/current` (following the link, looked up on
  every request) at the address path `/` (the root of `synergon.mightwork.ai`), serves `index.html` for a folder,
  redirects a folder asked for without its trailing slash, serves the viewer page for `/workspaces/*`, and
  answers 404 for `/server/*`;
- preferably the header `X-Robots-Tag: noindex` (every page also carries the same instruction as a meta tag).

The site block for the production server is `deploy/synergon.caddy` in this repository (Caddy; one file per
site under `/etc/caddy/managed-sites/`). It serves the host name `synergon.mightwork.ai`: the viewer at `/`, the
wiki at `/wiki/` and everything else in the release from `/srv/synergon/current`, with `X-Robots-Tag: noindex` and
`Cache-Control: no-cache` on pages and data; `/api/*` goes to the server, `/server/*` answers 404, and
`/workspaces/*` gives the viewer page ([the Caddy route](server-and-host-setup.md#the-caddy-route)). Caddy obtains
the HTTPS certificate by itself. The setup script installs the file on the host; a deploy never changes it.
The bare domain `mightwork.ai` has its own file, `deploy/mightwork-apex.caddy`, which answers 404 for every address: nothing
is served from it any more.

The site is served from the root, so a file such as `/srv/synergon/current/wiki/index.html` is the address
`/wiki/index.html`; no prefix is removed.

### The restricted deploy account

Created on the host by `deploy/setup-server.sh --apply` ([the setup](server-and-host-setup.md#the-setup-script-and-the-host-checks)); the account, gate and folders have the same design as the first deployment account of this project, which the owner approved on 2026-11-23.

| Part | What it is |
|---|---|
| Account | `synergon-deploy`, a system user with no password and no sudo; owns `/srv/synergon` and nothing else |
| Keys | `/var/lib/synergon-deploy/.ssh/authorized_keys`, owned by root so the account cannot add keys; written by the setup script from a file of public keys: the GitHub Actions key and the owner's own key for manual deploys, both with `restrict,command="/usr/local/bin/synergon-deploy-gate"`: no shell, no terminal, no port or agent forwarding |
| Gate | `deploy/synergon-deploy-gate.sh`, installed as `/usr/local/bin/synergon-deploy-gate`. It compares the requested command with nine anchored patterns, one per command the deploy script sends (make the release folder, read the live link, list releases, test for a release, upload with rsync, set permissions and confirm two files, switch the link, read a release's `version.json`, delete old releases), all confined to `/srv/synergon`. Anything else is refused with exit code 126 |
| No links | after every upload the gate deletes symbolic links in that release, and it refuses to switch to a release that contains one, because the web server would follow a link to any readable file on the host |
| Log | every allowed and refused command goes to the system log with the tag `synergon-deploy-gate` (`journalctl -t synergon-deploy-gate`) |
| Host key | the server's host key is pinned in `deploy/known_hosts` (checked against the key already trusted for the server's address); the workflow refuses any other |
| Tested | allowed: every deploy command, both the GNU rsync form (GitHub runner) and the macOS openrsync form; refused: `id`, `cat /etc/passwd`, an interactive login, port forwarding, and in a local pattern test 12 injection and escape attempts (extra commands after `;` or `&&`, `$(…)`, paths outside `/srv/synergon`, `..`, links to `/etc`) |

To revoke GitHub's access: delete the first line of the server's `authorized_keys` (or the repository
secret `SYNERGON_DEPLOY_SSH_KEY`). To change what the deploy may do, change `tools/deploy.ts` and the gate together.

## Updating production after a change

After changing the model or the wiki:

1. Model: `bun run build` and `bun run check`; then `bun run render --set wiki` so the wiki's images
   show the new model (images that did not change are left as they were).
2. Wiki: `bun run wiki index` and `bun run wiki lint` until it reports no error.
3. Commit everything and push to `main` (GitHub runs the quick checks).
4. Deploy from a clean checkout of `main`: `bun run deploy --dry-run`, read what it prints, then `bun run deploy`. A separate worktree (`git worktree add ../synergon-release main`, then `bun install` and `bun run build` there) keeps untracked files of the working checkout out of the release.

Doing 1 to 3 before deploying means the deploy's own rebuild changes nothing and it does not stop to ask
for a commit. To publish a wiki fix without regenerating the images, add `--no-images`.

## GitHub: quick checks only

Since 2026-11-28 ([D-62](../20-decisions/decision-log.md#d-62)) `.github/workflows/check.yml` runs `bun run build` and `bun run check --fast` on every push to any branch, `main` included: types, tests, the model's checks, wiki lint and the name scan, without the headless-browser checks. It has no environment, no secret and no key, and deploys nothing. Why: the runner has no GPU and draws WebGL in software, many times slower than a desktop; the live screen content check took 7 to 15 minutes there and failed on timing in a different step each run ([F-33](../60-lessons/failures-and-fixes.md)), while every release made from the development machine passed it in under a minute. The secret `SYNERGON_DEPLOY_SSH_KEY` in the GitHub environment `production` is no longer read by anything; the owner may delete it there and remove its public half from the server's deploy keys at the next admin run.

## Continuous deployment from GitHub (retired 2026-11-28)

What follows describes the retired workflow `.github/workflows/deploy.yml` (2026-11-23 to 2026-11-28), kept for the record.

1. **Trigger**: every push to `main`, or by hand from the repository's Actions tab. Runs never overlap
   (one deploy at a time) and a run that is already deploying is never cancelled.
2. **Runner**: GitHub's Ubuntu 24.04 machine; Bun 1.4.0; `bun install --frozen-lockfile`; Google Chrome
   from the runner image for the headless checks, with WebGL in software (SwiftShader).
3. **Check and build, without the key** (since step 1): `bun run deploy --dry-run --no-images`, the same
   refusal rules as a manual deploy: every check, wiki lint, clean commit, build, wiki site, distribution
   with its own browser check (and the built server behind it).
4. **Key**: only then is `SYNERGON_DEPLOY_SSH_KEY` written to a file; the SSH settings pin the server's host key from
   `deploy/known_hosts`.
5. **Upload, switch and check**: `bun run deploy --prepared` (the route probe, upload, switch, the live
   checks including the server's health, automatic switch-back on failure); the key is removed in the next
   step, which runs whatever happened.
6. **Receipt**: `dist/deploy-receipt.json` is kept as a run artifact.

**Hardening added in step 1** (security review of step 1, S9):

- Each action (`actions/checkout`, `oven-sh/setup-bun`, `actions/upload-artifact`) is pinned to the
  commit its tag pointed to on 2026-11-24, the tag kept as a comment, so a moved tag cannot change what
  runs next to the deploy key. The workflow file says how to update them.
- The job runs only for `refs/heads/main`, also when started by hand, in the GitHub environment
  `production`; the checkout keeps no credentials (`persist-credentials: false`).
- `setup-bun` downloads Bun without a pinned checksum, and this Bun builds the `server.js` that runs on
  the host, so the job stops unless `bun --revision` is `1.4.0+34cbb9a40` (the official 1.4.0 build; a
  weak check, not a checksum).
- **For the owner** (settings only the owner can change): the one secret the workflow reads is
  `SYNERGON_DEPLOY_SSH_KEY`, the private half of the key whose public half is on the server for the account
  `synergon-deploy`. Create it in the environment `production` (not as a repository secret), limited to the
  branch `main`, and protect `main`. The workflow writes the SSH alias `synergon-deploy` itself (host name
  `synergon.mightwork.ai`, the host key from `deploy/known_hosts`).

What the runner cannot do, and how it is handled:

- **No private files.** The photo cameras and the photographs never enter the repository. The
  projection self-test then uses its two synthetic cameras only, and the photo-comparison images are
  not regenerated (`--no-images`): the committed images are published. After changing the model,
  regenerate the images locally (`bun run render --set wiki`) and commit them, or they will show the
  old model.
- **No GPU.** The frame-rate check runs in software rendering and reports a warning, not a failure,
  below 55 frames per second; the real figure is the one measured on a development machine.

A manual deploy from a working copy (`bun run deploy`) goes through the same restricted account and gate
(*tested* on the earlier address on 2026-11-23: 14.8 s, every server command allowed by the gate, including the macOS rsync form).

The model file built on the runner is not byte-identical to one built on macOS (floating-point functions
differ slightly between platforms; each platform is deterministic on its own), so the live model's
SHA-256 is the runner's. The live check compares against the file that was uploaded.

**First runs.** The first two runs (commits `ac78fc6` and `d21bd59`) refused to deploy because a check
failed on the runner ([F-32](../60-lessons/failures-and-fixes.md#f-32)); nothing was uploaded. The third
(commit `66c7bbd`, 2026-11-23 22:34 UTC) passed every check on the runner and deployed release
`20261123T223434Z-66c7bbd` in 70.1 s: check 22 s (it is slower in software rendering), distribution
with its browser verification 28.6 s, upload and switch about 10 s, nine live checks passed. The gate's
log shows every server command of that run allowed, including GNU rsync's upload form.

## Production state

**Not live yet** (2026-11-25): the cutover to `synergon.mightwork.ai` is prepared and waits for the owner's approval.
What is decided and what will be true afterwards:

| Item | Value |
|---|---|
| Addresses | viewer <https://synergon.mightwork.ai/>, wiki <https://synergon.mightwork.ai/wiki/>, API `https://synergon.mightwork.ai/api/` |
| Host | the production host that already runs the owner's other sites (Caddy on ports 80 and 443); `synergon.mightwork.ai` resolves to it (checked 2026-11-25, the same address as `mightwork.ai`) |
| Account and folders | the account `synergon-deploy` and its restricted alias; `/srv/synergon` (releases), `/opt/synergon/runtime/bun`, `/var/lib/synergon` (the server's data); all created by the setup script |
| Site block | `deploy/synergon.caddy` as `/etc/caddy/managed-sites/synergon.caddy`; the certificate comes from Caddy by itself |
| The bare domain | `deploy/mightwork-apex.caddy`, installed by `setup-server.sh --retire-apex` after the first deploy: 404 for every address, no route left. The earlier address and its service, account and folders are removed in the cutover, after an archive of the old data is copied to the owner's laptop |
| First deployment | `bun run deploy` from the laptop once the setup has run; its receipt goes to `dist/deploy-receipt.json` |
| Time of a full deployment (measured on the earlier address) | 70 s from GitHub Actions (runner, software rendering); 15–25 s from the development machine, including check, build, documentation images, wiki build, distribution with its own browser verification, upload and live checks; a dry run takes about 17 s |
| Release history | see `ssh synergon-deploy 'ls -1 /srv/synergon/releases'`; the deploy keeps the newest 5 |

This table is filled in with the measured state after the cutover.

### Updating production

After a change to the model, the viewer or the wiki: commit, push, then `bun run deploy`. The script
refuses to deploy an uncommitted or failing tree, builds everything from the commit, uploads a new
release folder, switches `current` only after the upload, checks the live site and switches back
automatically if a check fails.
