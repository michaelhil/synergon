#!/bin/bash
# Local test of `bun run deploy --rollback` (tools/deploy.ts, builder D, step 1): the rollback floor (no going back to a
# release without a server once the live one has one) and the server checks after a rollback; and of the automatic
# switch-back after a failed deploy (since 2026-12-02: not onto data that the previous release cannot read). The server side is a
# folder on this machine: a stand-in `ssh` on PATH runs each remote command locally (on macOS with BSD `mv -h` for GNU `mv -T`),
# and a local web server serves <root>/current at the root like Caddy, with /api/* answered by a stand-in
# server that reports the revision of the live release. No network beyond 127.0.0.1. Run `bun run dist` first.
#   bash tools/deploy-tests/rollback.test.sh
set -uo pipefail
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
T=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/rollback-test.XXXXXX")" && pwd -P)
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
    if (process.env.SRV !== "1") delete v.server;
    Object.assign(v, JSON.parse(process.env.MORE));
    await Bun.write(process.argv[2], JSON.stringify(v, null, 1) + "\n");' "$DIST/version.json" "$d/version.json"
}
switch_to() { ln -sfn "$T/srv/synergon/releases/$1" "$T/srv/synergon/current"; }
live() { basename "$(readlink "$T/srv/synergon/current")"; }

# the site: like Caddy, with the API answered by a stand-in that reports the live release's revision and answers the
# read-only scene API (the shared workspace, its tree, a scene's meta, the catalog, the commands: the checks a deploy
# or rollback makes of a server, tools/deploy.ts)
cat >"$T/site.ts" <<EOF
import { serveFolder } from "$REPO/tools/dist.ts";
import { readFileSync } from "node:fs";
const WS = { id: "00000000-0000-4000-8000-000000000001", name: "Shared" }, PROJECT = "6f1c2a3e-5b7d-4c9a-8e0f-1a2b3c4d5e6f", SCENE = "7a2d3b4f-6c8e-4dab-9f10-2b3c4d5e6f70";
const live = () => JSON.parse(readFileSync("$T/srv/synergon/current/version.json", "utf8"));
const api = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => {
  const path = new URL(req.url).pathname;
  if (path === "/api/health" && live().broken) return new Response("a release that fails its checks", { status: 404 });
  if (path === "/api/health") return Response.json({ ok: true, revision: live().revision, format: live().server?.format, mode: "deployed" });
  if (path === "/api/workspaces") return Response.json({ workspaces: [WS] });
  if (path === "/api/workspaces/" + WS.id) return Response.json({ ...WS, projects: [{ id: PROJECT, name: "Control room", scenes: [{ id: SCENE, name: "Control room" }] }] });
  if (path === "/api/scenes/" + SCENE + "/meta") return Response.json({ id: SCENE, name: "Control room", version: 0, liveConnections: 0, workspace: WS, project: { id: PROJECT, name: "Control room" } });
  if (path === "/api/catalog") return Response.json({ releases: (live().server?.releases ?? []).map((r) => ({ ...r, modelUrl: "/api/library/" + r.digest + "/model.glb" })) });
  if (path === "/api/commands") return Response.json({ commands: [{ id: "instances.move" }, { id: "assessment.run" }] });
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
printf '{"host": "fakehost", "remoteRoot": "%s", "publicUrl": "http://127.0.0.1:%s/", "keepReleases": 5}\n' "$T/srv/synergon" "$PORT" >"$T/test.config.json"
rollback() { (cd "$REPO" && PATH="$T/bin:$PATH" bun tools/deploy.ts --rollback --config "$T/test.config.json" "$@") >"$T/$NAME.log" 2>&1; echo $? >"$T/$NAME.rc"; }

echo "rollback test (logs in $T, removed at the end)"

echo "1. live release with a server, the one before without: refused"
release 20261120T000000Z-aaaaaaa aaaaaaa 0
release 20261124T000000Z-bbbbbbb bbbbbbb 1
switch_to 20261124T000000Z-bbbbbbb
NAME=floor rollback
expect "exit non-zero" '[[ $(cat "$T/floor.rc") != 0 ]]'
expect "says why" 'grep -q "refusing to roll back: the live release 20261124T000000Z-bbbbbbb has a server and 20261120T000000Z-aaaaaaa has none" "$T/floor.log"'
expect "current unchanged" '[[ $(live) == 20261124T000000Z-bbbbbbb ]]'
expect "both version.json files read with cat (gate pattern)" '[[ $(grep -c "ssh -o BatchMode=yes -o ConnectTimeout=20 fakehost .cat $T/srv/synergon/releases/2026112[04]T000000Z-[ab]*/version.json" "$T/floor.log") == 2 ]]'

echo "2. both with a server: rolled back, and the server's health reports the older revision"
release 20261122T000000Z-ccccccc ccccccc 1
NAME=both rollback
expect "exit 0" '[[ $(cat "$T/both.rc") == 0 ]]'
expect "current is the older server release" '[[ $(live) == 20261122T000000Z-ccccccc ]]'
expect "health check ran and passed" 'grep -q "ok   server: api/health reports revision ccccccc within 20 s" "$T/both.log"'
expect "server.js not served" 'grep -q "ok   server code not served" "$T/both.log"'
expect "scene API checks ran and passed" 'grep -q "ok   server: api/workspaces lists the shared workspace" "$T/both.log" && grep -q "ok   server: installed public room editions" "$T/both.log"'
expect "summary names the server" 'grep -q "server: running revision ccccccc" "$T/both.log"'

echo "3. neither with a server: rolled back as before, no health check"
rm -rf "$T/srv/synergon/releases/"*
release 20261120T000000Z-aaaaaaa aaaaaaa 0
release 20261121T000000Z-ddddddd ddddddd 0
switch_to 20261121T000000Z-ddddddd
NAME=neither rollback
expect "exit 0, rolled back" '[[ $(cat "$T/neither.rc") == 0 && $(live) == 20261120T000000Z-aaaaaaa ]]'
expect "no health check" '! grep -q "api/health" "$T/neither.log"'
expect "summary: no server in this release" 'grep -q "server: no server in this release" "$T/neither.log"'

echo "4. live release without a server, the one before with one (cannot happen in order, but allowed): rolled back"
rm -rf "$T/srv/synergon/releases/"*
release 20261120T000000Z-eeeeeee eeeeeee 1
release 20261121T000000Z-fffffff fffffff 0
switch_to 20261121T000000Z-fffffff
NAME=up rollback
expect "exit 0, rolled back" '[[ $(cat "$T/up.rc") == 0 && $(live) == 20261120T000000Z-eeeeeee ]]'

echo "5. --dry-run prints the floor rule and the server checks"
NAME=dry rollback --dry-run
expect "exit 0" '[[ $(cat "$T/dry.rc") == 0 ]]'
expect "prints the refusal rule and both cat commands" 'grep -q "refused, before the switch" "$T/dry.log" && [[ $(grep -c "would run: .*cat .*version.json" "$T/dry.log") == 2 ]]'
expect "prints the server.js and api/health checks" 'grep -q "server/server.js  → anything but 200" "$T/dry.log" && grep -q "api/health  → for a release with a server: its revision within 20 s" "$T/dry.log"'
expect "nothing changed" '[[ $(live) == 20261120T000000Z-eeeeeee ]]'

# A whole publish (upload, switch, checks, switch-back) of a release that fails its checks on the live site: \`broken\` makes the
# stand-in answer its health with 404. The automatic switch-back asks the same question as --rollback about stored data, and may go
# back to a release without a server.
cat >"$T/publish.ts" <<EOF
import { loadConfig, publish } from "$REPO/tools/deploy.ts";
await publish(loadConfig(), null);
EOF
deploy_new() { # <revision> <changes to version.json>: uploads a new release with a server over the live one
  rm -rf "$T/new"; release - "$1" 1 "$2" "$T/new"
  (cd "$REPO" && PATH="$T/bin:$PATH" SYNERGON_DIST_TEST_DIR="$T/new" bun "$T/publish.ts" --config "$T/test.config.json") >"$T/$NAME.log" 2>&1; echo $? >"$T/$NAME.rc"
}
start_from() { rm -rf "$T/srv/synergon/releases/"*; release 20261120T000000Z-1111111 1111111 "$1" "$2"; switch_to 20261120T000000Z-1111111; }

echo "6. a good release: live, its receipt not uploaded, and the way back was asked before the switch"
start_from 1 '{"reads": ["content", "layers"]}'
NAME=good deploy_new 2222222 '{"built": "2026-12-02T10:00:00Z"}'
expect "exit 0 and live" '[[ $(cat "$T/good.rc") == 0 && $(live) == 20261202T100000Z-2222222 ]]'
expect "the previous release's version.json is read before the switch" 'grep -nE "^  [$] ssh.*(cat |ln -sfn)" "$T/good.log" | head -1 | grep -q "cat "'
expect "the deploy receipt stays on this machine" '[[ -f "$T/new/deploy-receipt.json" && ! -e "$T/srv/synergon/releases/20261202T100000Z-2222222/deploy-receipt.json" ]]'

echo "7. a release that fails, over one that reads all it may have written: switched back"
start_from 1 '{"reads": ["content", "layers"]}'
NAME=back deploy_new 3333333 '{"built": "2026-12-02T11:00:00Z", "broken": true, "reads": ["content", "layers", "scene-3"]}'
expect "exit non-zero, the previous release live again" '[[ $(cat "$T/back.rc") != 0 && $(live) == 20261120T000000Z-1111111 ]]'
expect "also when the failed release reads something new that it does not write yet (the reader ships first)" 'grep -q "switched back to .*1111111 (which passes its checks)" "$T/back.log"'

echo "8. a release that fails and may have written what the previous one cannot read: NOT switched back"
start_from 1 '{"reads": ["content", "layers"]}'
NAME=stay deploy_new 4444444 '{"built": "2026-12-02T12:00:00Z", "broken": true, "reads": ["content", "layers", "scene-3"], "writes": ["content", "layers", "scene-3"]}'
expect "exit non-zero, the new release stays live" '[[ $(cat "$T/stay.rc") != 0 && $(live) == 20261202T120000Z-4444444 ]]'
expect "said before the switch" '[[ $(grep -n "NO WAY BACK" "$T/stay.log" | cut -d: -f1 | head -1) -lt $(grep -n "^  [$] ssh.*ln -sfn" "$T/stay.log" | cut -d: -f1 | head -1) ]]'
expect "says why, and the receipt too" 'grep -q "refusing to switch back: the new release 20261202T120000Z-4444444 writes scene-3 into stored data and 20261120T000000Z-1111111 cannot read it" "$T/stay.log" && grep -q "NOT switched back" "$T/new/deploy-receipt.json"'
NAME=stay2 rollback
expect "--rollback refuses for the same reason" '[[ $(cat "$T/stay2.rc") != 0 && $(live) == 20261202T120000Z-4444444 ]] && grep -q "refusing to roll back: the live release 20261202T120000Z-4444444 writes scene-3" "$T/stay2.log"'

echo "9. the first release with a server fails, over one without: switched back all the same"
start_from 0 '{"reads": ["content", "layers"]}'
NAME=first deploy_new 5555555 '{"built": "2026-12-02T13:00:00Z", "broken": true}'
expect "exit non-zero, the previous release live again" '[[ $(cat "$T/first.rc") != 0 && $(live) == 20261120T000000Z-1111111 ]]'

echo
echo "rollback test: $PASS passed, $FAIL failed"
[[ $FAIL == 0 ]]
