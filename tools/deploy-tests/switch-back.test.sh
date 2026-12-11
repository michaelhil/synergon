#!/bin/bash
# Local test of what `bun run deploy` does with the live link and the release folders (tools/deploy.ts): the switch back after a
# failed deploy (not onto data that the previous release cannot read), and that only the live release stays on the server after a
# good one. The server side is a folder on this machine: a stand-in `ssh` on PATH runs each remote command locally (on macOS with
# BSD `mv -h` for GNU `mv -T`), and a local web server serves <root>/current at the root like Caddy, with /api/* answered by a
# stand-in server that reports the revision of the live release. No network beyond 127.0.0.1. Run `bun run dist` first.
#   bash tools/deploy-tests/switch-back.test.sh
set -uo pipefail
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
T=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/switch-back-test.XXXXXX")" && pwd -P)
export SYNERGON_AGENT=builder-D-test
DIST=${SYNERGON_DIST_TEST_DIR:-"$REPO/dist"}
PASS=0 FAIL=0
ok() { PASS=$((PASS + 1)); printf '  ok    %s\n' "$1"; }
no() { FAIL=$((FAIL + 1)); printf '  FAIL  %s\n' "$1"; }
expect() { if eval "$2"; then ok "$1"; else no "$1"; fi; }

mkdir -p "$T/bin" "$T/srv/synergon/releases"
cat >"$T/bin/ssh" <<'EOF'
#!/bin/bash
while [[ "$1" == -* ]]; do [[ "$1" == -o ]] && shift; shift; done   # options; then the host; the rest is the command (rsync sends it in parts)
shift; cmd="$*"
# GNU mv (Linux, the CI) knows -T; BSD mv (macOS) has -h for the same purpose
if mv --version 2>/dev/null | grep -q GNU; then exec /bin/sh -c "$cmd"; else exec /bin/sh -c "${cmd//mv -T /mv -h }"; fi
EOF
chmod +x "$T/bin/ssh"

# release <name> <revision> <with server: 1|0> [<changes to version.json, a JSON object>] [<folder>]: dist/ with its own version.json
release() {
  local d="${5:-$T/srv/synergon/releases/$1}"
  mkdir -p "$d"
  for f in "$DIST"/*; do [[ "$(basename "$f")" == version.json ]] || ln -s "$f" "$d/$(basename "$f")"; done
  REV=$2 SRV=$3 MORE=${4:-"{}"} bun -e '
    const v = JSON.parse(await Bun.file(process.argv[1]).text());
    v.revision = process.env.REV; v.dirty = false; v.short = "test " + process.env.REV;
    delete v.wipe; // these stand-ins test the switch back, not the wipe (its own test: tools/deploy-tests/wipe-checks.ts)
    if (process.env.SRV !== "1") delete v.server;
    // today'"'"'s form (the live release before rooms were made of parts): no command list, the flat format word
    else if (JSON.parse(process.env.MORE).today) { delete v.server.commands; v.server.format = "synergon-room/2"; }
    Object.assign(v, JSON.parse(process.env.MORE));
    await Bun.write(process.argv[2], JSON.stringify(v, null, 1) + "\n");' "$DIST/version.json" "$d/version.json"
}
switch_to() { ln -sfn "$T/srv/synergon/releases/$1" "$T/srv/synergon/current"; }
live() { basename "$(readlink "$T/srv/synergon/current")"; }

# the site: like Caddy, with the API answered by a stand-in that reports the live release's revision and answers the
# read-only scene API (the shared workspace, its tree, a scene's meta, the catalog, the commands: the checks a deploy
# makes of a server, tools/deploy.ts)
cat >"$T/site.ts" <<EOF
import { serveFolder } from "$REPO/tools/dist.ts";
import { readFileSync } from "node:fs";
const WS = { id: "00000000-0000-4000-8000-000000000001", name: "Shared" }, PROJECT = "6f1c2a3e-5b7d-4c9a-8e0f-1a2b3c4d5e6f", SCENE = "7a2d3b4f-6c8e-4dab-9f10-2b3c4d5e6f70";
const live = () => JSON.parse(readFileSync("$T/srv/synergon/current/version.json", "utf8"));
const api = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => {
  const path = new URL(req.url).pathname;
  if (path === "/api/health" && live().broken) return new Response("a release that fails its checks", { status: 404 });
  // the release switched back to (1111111) answers as the server of e8c2690 (2026-12-09), the release before the stored data
  // names its releases: without selfCheck.readOnly and library.releases, which the checks then name as not reported. A release
  // deployed must report every count, and answers as this one does (its first start, before any round).
  const skipped = { projects: 0, scenes: 0, workspaces: 0, embedded: 0 }, told = { projects: false, scenes: false, workspaces: false, embedded: false };
  if (path === "/api/health") return Response.json({ ok: true, revision: live().revision, mode: "public", public: true, format: live().server?.format,
    ...(live().revision === "1111111" ? { library: { editions: 12, kept: 0, skipped: { editions: 0, receipts: 0 }, repaired: 0 }, store: { skipped, selfCheck: { unreadable: 0, missingEdition: 0, done: true } } }
      : { library: { releases: { releases: 12, skipped: 0 } }, store: { skipped: told, selfCheck: { unreadable: false, missingEdition: false, readOnly: false, round: 0, done: true } } }) });
  if (path === "/api/workspaces") return Response.json({ workspaces: [WS] });
  if (path === "/api/workspaces/" + WS.id) return Response.json({ ...WS, projects: [{ id: PROJECT, name: "Control room", scenes: [{ id: SCENE, name: "Control room" }] }] });
  if (path === "/api/scenes/" + SCENE + "/meta") return Response.json({ id: SCENE, name: "Control room", version: 0, liveConnections: 0, workspace: WS, project: { id: PROJECT, name: "Control room" } });
  if (path === "/api/catalog") return Response.json({ releases: (live().server?.releases ?? []).map((r) => ({ ...r, modelUrl: "/api/library/" + r.digest + "/model.glb" })) });
  // the commands of the live release: its version.json's list (a step 5 release), or today's form's (instances.move)
  if (path === "/api/commands") return Response.json({ commands: (live().server?.commands ?? ["instances.move", "assessment.run"]).map((id) => ({ id })) });
  return new Response("no", { status: 404 });
} });
const s = serveFolder("$T/srv/synergon/current", "/", { api: "http://127.0.0.1:" + api.port });
console.log(s.server.port);
EOF
bun "$T/site.ts" >"$T/site.port" 2>"$T/site.err" &
SITE=$!
trap 'kill $SITE 2>/dev/null; [[ -n "${KEEP:-}" ]] || rm -rf "$T"' EXIT
for _ in $(seq 1 50); do [[ -s "$T/site.port" ]] && break; sleep 0.1; done
PORT=$(head -1 "$T/site.port")
printf '{"host": "fakehost", "remoteRoot": "%s", "publicUrl": "http://127.0.0.1:%s/"}\n' "$T/srv/synergon" "$PORT" >"$T/test.config.json"

echo "switch back test (logs in $T, removed at the end)"

# A whole publish (upload, switch, checks, switch-back) of a release that fails its checks on the live site: \`broken\` makes the
# stand-in answer its health with 404.
cat >"$T/publish.ts" <<EOF
import { loadConfig, publish } from "$REPO/tools/deploy.ts";
await publish(loadConfig(), null);
EOF
deploy_new() { # <revision> <changes to version.json>: uploads a new release with a server over the live one
  rm -rf "$T/new"; release - "$1" 1 "$2" "$T/new"
  (cd "$REPO" && PATH="$T/bin:$PATH" SYNERGON_DIST_TEST_DIR="$T/new" bun "$T/publish.ts" --config "$T/test.config.json") >"$T/$NAME.log" 2>&1; echo $? >"$T/$NAME.rc"
}
start_from() { rm -rf "$T/srv/synergon/releases/"*; release 20261120T000000Z-1111111 1111111 "$1" "$2"; switch_to 20261120T000000Z-1111111; }
# the release before: today's form (no command list in its version.json; its server serves instances.move)
TODAY='"today": true, '

echo "1. a good release: live, its receipt not uploaded, and the way back was asked before the switch"
start_from 1 "{$TODAY\"reads\": [\"content\", \"layers\"]}"
release 20261101T000000Z-0000001 0000001 1; release 20261110T000000Z-0000002 0000002 1; mkdir "$T/srv/synergon/releases/not-a-release"
NAME=good deploy_new 2222222 '{"built": "2026-12-02T10:00:00Z"}'
expect "exit 0 and live" '[[ $(cat "$T/good.rc") == 0 && $(live) == 20261202T100000Z-2222222 ]]'
expect "the previous release's version.json is read before the switch" 'grep -nE "^  [$] ssh.*(cat |ln -sfn)" "$T/good.log" | head -1 | grep -q "cat "'
expect "the deploy receipt stays on this machine" '[[ -f "$T/new/deploy-receipt.json" && ! -e "$T/srv/synergon/releases/20261202T100000Z-2222222/deploy-receipt.json" ]]'
expect "every other release folder is deleted, the one before it too, and nothing else" '[[ "$(ls "$T/srv/synergon/releases" | tr "\n" " ")" == "20261202T100000Z-2222222 not-a-release " ]]'
expect "the receipt names them" '[[ $(grep -c "Z-000000[12]\|Z-1111111" "$T/new/deploy-receipt.json") -ge 3 ]]'

echo "2. a step 5 release that fails, over today's form: switched back, the commands checked by the target's own version.json"
start_from 1 "{$TODAY\"reads\": [\"content\", \"layers\"]}"
NAME=back deploy_new 3333333 '{"built": "2026-12-02T11:00:00Z", "broken": true, "reads": ["content", "layers", "scene-3"]}'
expect "exit non-zero, the previous release live again" '[[ $(cat "$T/back.rc") != 0 && $(live) == 20261120T000000Z-1111111 ]]'
expect "also when the failed release reads something new that it does not write yet (the reader ships first)" 'grep -q "switched back to .*1111111 (which passes its checks)" "$T/back.log"'
expect "the release switched back to passes its command check without a list (instances.move)" 'grep -q "ok   server: public scene command catalogue" "$T/back.log" && [[ $(grep -c "ok   server: public scene command catalogue" "$T/back.log") -ge 1 ]]'
expect "nothing is deleted after a failed deploy" '[[ $(ls "$T/srv/synergon/releases" | wc -l) -eq 2 ]]'

echo "3. a release that fails and may have written what the previous one cannot read: NOT switched back"
start_from 1 '{"reads": ["content", "layers"]}'
NAME=stay deploy_new 4444444 '{"built": "2026-12-02T12:00:00Z", "broken": true, "reads": ["content", "layers", "scene-3"], "writes": ["content", "layers", "scene-3"]}'
expect "exit non-zero, the new release stays live" '[[ $(cat "$T/stay.rc") != 0 && $(live) == 20261202T120000Z-4444444 ]]'
expect "said before the switch" '[[ $(grep -n "NO WAY BACK" "$T/stay.log" | cut -d: -f1 | head -1) -lt $(grep -n "^  [$] ssh.*ln -sfn" "$T/stay.log" | cut -d: -f1 | head -1) ]]'
expect "says why, and the receipt too" 'grep -q "refusing to switch back: the new release 20261202T120000Z-4444444 writes scene-3 into stored data and 20261120T000000Z-1111111 cannot read it" "$T/stay.log" && grep -q "NOT switched back" "$T/new/deploy-receipt.json"'

echo "4. the first release with a server fails, over one without: switched back all the same"
start_from 0 '{"reads": ["content", "layers"]}'
NAME=first deploy_new 5555555 '{"built": "2026-12-02T13:00:00Z", "broken": true}'
expect "exit non-zero, the previous release live again" '[[ $(cat "$T/first.rc") != 0 && $(live) == 20261120T000000Z-1111111 ]]'

echo
echo "switch back test: $PASS passed, $FAIL failed"
[[ $FAIL == 0 ]]
