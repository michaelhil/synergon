# Scene scripts

Each `*.toml` here is a room written as command steps (`name`, then `[[step]]` tables with `id` and `[step.args]`),
not a saved scene: run against a server it makes a new empty scene and an ordinary, editable scene results.

    bun run rig script scenes/<file>.toml [--project <id> | --workspace <id>] [--server URL]

It stops at the first refused step and names it. TOML has no null: write the string "null" where a command takes null
(removing an opening or a tray). Every number in a script cites its row of the measurement table in a
comment. `server/scene-scripts.test.ts` runs each file here (and an inline one) into a fresh scene on every check.
