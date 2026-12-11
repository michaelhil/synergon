---
title: Portable room projects
tldr: Create a local project, restore named scene versions, and transfer exact asset releases and assessment inputs between installations.
status: living
updated: 2026-12-11
tags: [implementation, viewer, server, assets]
---

# Portable room projects

Open **Projects** on a local installation. **New project** creates a folder with its first empty scene. A folder such as `Customer/Operations/Phase 2` can sit inside another project. Choose a scene name to enter its live workspace. The workspace's project link returns to its scene list. **Add scene** offers an empty or furnished starting layout.

## Project record and recovery points

Edit **Project record** to save the entire `project.md`. Use headings for purpose, goals, requirements, issues, pipeline, chosen standards and predecessor projects as needed. Additional fields, Markdown and free-form notes travel verbatim. Assessment profile settings and frozen runs also travel when present.

**Named versions** saves a complete snapshot of one scene and its source revision, its lighting and its screen content included. Compare a snapshot with the current layout or another saved version of the same scene; the comparison lists what changed by path: `name`, `lighting/…`, `content/…`, `design/…`, `connections/<id>/…`, `lock/<release id>` and `parts/<id>/<field>` for every part at any depth (its own fields, without its children and its stored place; for example `lighting/ceiling/countX`, `parts/station-a/pose/J_mon_height`, `parts/desk-a/x`). Places are room places, as `state` gives them: an asset reports its room `x`, `y` and `yaw`, so a moved workstation shows as its desk's and seat's places; a person reports `seat` (with `sit` in a task chair) or `stand` (room `x`, `y`, `heading`, with the aims inside either). A door or window reports its `offset` along its wall and its two ends in room coordinates, `a` and `b`, so a moved door shows there. Restore replaces that scene and starts a new undo interval. Subsequent edits can be undone. Other scenes and saved versions retain their state.

**Project settings** changes the title or moves the folder. The local data directory contains `projects/<folder>/project.json`, `project.md`, `scenes/` and `versions/`. Projects containing assessments also have `assessment.json`. The scene file holds the installation's single writable layout and undo history. Moving the complete folder keeps project and scene IDs. A receiving installation issues its own workspace handles.

## Transfer

Under **Export project**, select **Embed pinned files** or **Link exact release** for each listed pin. A package (format `synergon-project/2`) carries each scene and named version as its scene of parts (`synergon-scene/1`, as it is stored: under its portable id, `version` its source revision), the saved assessment runs (each with the scene of parts it was run on), and one dependency for each release that a scene, a named version or a saved run names in its lock. A dependency records the build pin and the release digest: `{pin, digest, mode: "link"}`, or `{pin, digest, mode: "embed", files, release}` with the build's files and the full release record (its digest is `digest`, its build `pin`). Embedding includes the release inventory, model, manifest and the station's operator files. Every model, motion clip, shape file and texture requested by the viewer must resolve within the release inventory. Attribution links in source records are preserved. A mixed package contains bytes for embedded pins and exact IDs for linked pins. Restricted releases require links.

On a second local installation choose **Import project** and select the package. Before making a folder visible the importer checks the complete project: the dependencies must be exactly the releases the scenes, versions and saved runs name; a linked release must be that exact release here (its digest), of that build, installed; embedded bytes are verified and their release records staged. Each scene and named version is then read as a stored scene is (the form, its tree and lock, the room's shape, the lighting) on those releases, every lock entry must open, and poses, seats and people's eyes are checked; saved assessments are replayed. A scene that does not read, or whose lock does not open, refuses the import with the reason (`invalid_project`, `invalid_dependency`). A scene's lighting, screen content (`content`, which page or app view each flat screen shows), design decisions, trays and cables travel with it; lighting outside its limits is refused with the reason. A scene field this installation does not know is refused as coming from a newer Synergon (`newer_format`): update the receiving installation. A package of another format is refused (`unsupported_format`): one of `synergon-project/1` (flat scenes, before rooms were made of parts) has no reader; export it again from a current installation. A missing release names the build to install from an approved library. An identical project re-import opens its existing copy. If the package supplies files for a previously linked release, the importer saves those files with that copy so they remain available after restart. Embedded editions are kept in the project folder's `dependencies/embedded.json` as `{pin, digest, files, release}`; their release records are added to the installation's releases in memory at import and at every start, never to its release store. Housekeeping keeps an entry while its build pin or its release digest occurs in the project's scenes, versions or saved runs, and drops it, files and record, when neither does. If the ID already belongs to divergent content, **Import as separate copy** creates a fresh project and workspace handles. Source scene IDs remain valid for its named versions and assessment runs.

For an offline demonstration, start a second server using `bun run serve --port 4174 --data <empty-directory> --empty-library`. Import an embedded package, reopen the scene and make a new edit. Restart with the same data directory and `--empty-library` to reopen it. Public installations expose room workspaces only. The local project directory and its contents are outside the public asset bundle.

## Agent interfaces

Read `GET /api/projects/commands` for argument schemas. Send `POST /api/projects/command` with a JSON body `{"id":"project.list","args":{}}`, a JSON content type and the `X-Synergon: 1` header. Local MCP clients can connect to `/api/projects/mcp` and inspect `tools/list`. Open the returned workspace ID at its [room command interface](room-layout.md) to edit or measure a scene.

```sh
bun run rig project.list
bun run rig project.create '{"name":"Operations study","folder":"Operations/Phase 2"}'
bun run rig project.open '{"project":"<project UUID>"}'
bun run rig project.save '{"project":"<project UUID>","scene":"<scene UUID>","name":"Surveyed"}'
bun run rig project.export '{"project":"<project UUID>","defaultMode":"embed","file":"study.synergon.json"}'
bun run rig project.import '{"file":"study.synergon.json"}' --server http://127.0.0.1:4174
```

CLI file paths refer to the machine running the CLI. An exported package has format `synergon-project/2`; a project folder's `project.json` names the same format. Workspace handles, command histories, camera preferences and session codes stay on the originating installation.
