# When the Harness Becomes the Engineer

*The Agnes-2.5 redesign, in three moves.*

## A milestone post

This is the story of the redesign that turned Phalanx from "a chat REPL that
happens to have tools" into a harness where the model and the human drive
the *same* machine. The work was traced across five files and above before
a single line was written — `repl.js`, `lib/agent/tool-loop.js`,
`lib/agent/tool-requests.js`, `lib/session/scratchpad.js` and
`lib/agent/system-prompt.js` — because the interesting bugs in a harness
are always *between* files, not inside them.

## Move 1: the universal scratchpad, by placeholder injection

Before the redesign, scratch paths leaked: the model sometimes learned the
*shape* of a scratch directory from an example in its prompt and reused it
for a different session. The fix is one paragraph in the system prompt
(`lib/agent/system-prompt.js`):

> You may ONLY write files to: (a) the project root directory
> ([PROJECT_ROOT]), or (b) your session scratchpad at
> [SESSION_SCRATCHPAD_PATH] … The actual scratchpad path is injected at
> runtime by the harness.

The path is a *placeholder*, filled in per session by
`agent/state.js` (the `sessionScratch` note is "inserted once into the
system prompt"), and `isInScratch()` in `lib/session/scratchpad.js`
answers the containment question with a real `../` test —
`.../scratchpad/../../etc/passwd` is false, not a trick. One mechanism
serves every session, every project: that is what "universal" means here.

## Move 2: `/tool_name` commands, generated, not written

The second move is the dual-access surface. `lib/commands/tool-commands.js`
generates one slash command per entry of the `TOOLS` registry — the file
says it plainly: *nothing is hardcoded here; a tool added to the registry
gets its command automatically*. A human types

```sh
/read_file --path lib/foo.js --start 1
/run_command "git status"
```

and the call goes through the *same* `executeTool()` the model uses: same
arg guards, same `runtime.confirmRun` / `confirmAst` approvals, same
limits. A direct command can never bypass a check the model-facing path
runs, because there is only one path.

## Move 3: why dynamic beat hardcoded

The tempting design was a list: `/read`, `/grep`, `/run` — each command
special-cased, each gate re-implemented per command, each new tool a PR
touching three places. The redesign replaced the list with a registry
loop and moved every gate *down* into `executeTool()`, so new tools (and
their commands) inherit the security for free. The test that proves it:
add a tool to `TOOLS` in `agent/tool-requests.js`, and
`/tool_name` exists in the REPL the next boot — the completer's
`commandNames` set in `lib/boot/repl.js` picks it up, no other file
changes.

That is the harness becoming the engineer: it stopped being a fixed menu
and started being a *mechanism* that makes the right things the default.
