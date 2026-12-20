# Architecture

A technical tour of Phalanx, from boot to tool execution. Paths are relative
to the repo root; the task map below is the content of `lib/INDEX.md`.

## Boot sequence

`repl.js` is a thin entry point; its `main()` runs:

```
parseArgs -> bootSession -> bootSessionState -> bootModels
-> bootResume -> bootStart -> bootApprovals -> bootRepl
-> runtime.repl.run() -> flushState
```

- `parseArgs` (`lib/cli/parse-args.js`) reads `--provider`, `--model`,
  `--root`, `--config`, `--resume` etc.
- The `boot/*.js` phases each return `{ state, next }`; state is carried
  between phases instead of living in `repl.js` itself.
- `bootApprovals` wires in the approval functions (`approveWrite`,
  `confirmRun`, `askUser`) that every later gate uses.
- `bootRepl` builds the TUI and registers `runtime.repl.commandNames`;
  `runtime.repl.run()` then takes over the terminal.

New state goes in `<area>/state.js` (agent, gateway, session) or
`session/runtime.js` — never in `repl.js`.

## Tool execution path

Human and model commands converge on one executor:

```
human:  /run_command "ls"        model:  tool_call run_command({command:"ls"})
             \                          /
              v                        v
       commands/tool-commands.js   agent/tool-loop.js
              \                        /
               v                      v
        executeTool(name, args, root, confirmRun, askUser, forEach,
                    confirmAst, limits, ...)
                    in agent/tool-requests.js
```

- A model tool call is validated (`validateToolCall`, required args,
  unknown names → `unknown tool: ...`), then run inside `loopBody`
  with limits resolved by `toolLimits()`.
- The guard runs *before* execution: for writes,
  `needsApproval(mode, name)` and `approveWrite(describeWrite(...))`
  (`lib/agent/tool-loop.js`); for shells, `confirmRun` / the AST-level
  `confirmAst` gate.
- Slash commands generated for tools (`commands/tool-commands.js`)
  invoke the same `executeTool`, so the human path gets the identical
  security guards — a `/run_command` is not looser than a model
  `run_command`.
- Sub-agents are the special case: `spawnAgent` receives the same
  `confirmRun` / `askUser` / `forEach` handles, so a delegated tool
  loop respects the same gates.

## Security boundaries

- **Scratchpad containment.** `isInScratch(targetPath, scratchDir)`
  (`lib/session/scratchpad.js`) answers whether a path is inside the
  session scratch directory; `../` segments that escape the prefix are
  rejected (`.../scratchpad/../../etc/passwd` → false).
- **Write approval.** In the current mode every non-exempt write
  (`write_file`, `edit_file`, `insert_above`, ...) asks
  `approveWrite` with a one-line description of the change
  (`describeWrite`).
- **Command confirmation.** `run_command` passes the shell AST through
  `shell_parse` / `shell_splice` / `shell_execute_harness`; dangerous
  commands are intercepted and confirmed via `confirmAst`, and the
  plain `run_command` path via `confirmRun`.
- **Mode-based.** Gates are keyed off the session mode
  (`opts.mode`, `needsApproval`); read-only tools never ask.

## File map

From `lib/INDEX.md`:

| Task                        | Files                                                              |
| --------------------------- | ------------------------------------------------------------------ |
| Slash commands              | `commands/index.js`, `commands/*.js`                                |
| One prompt / chat round     | `agent/turn.js`, `agent/chat-round.js`                              |
| Tool loop & tools           | `agent/tool-loop.js`, `agent/tool-requests.js`, `agent/tool-mode.js`, `agent/limits.js`, `agent/loop-control.js`, `agent/loop-budget.js` |
| Sub-agents                  | `agent/delegate-tools.js`, `agent/spawn-agent.js`, `agent/subagent-dir.js`, `agent/doc-stream.js`, `agent/delegates.js`, `agent/delegate-candidates.js` |
| Models / gateway / failover | `gateway/*.js`, `failover/*.js`, `clients/*.js`                    |
| Session / boot              | `session/*.js`, `boot/*.js`                                         |
| TUI                         | `tui/*.js`                                                          |
| Project scan / files        | `project/*.js`                                                      |
| Config / CLI                | `config.js`, `cli/parse-args.js`, `paths.js`                        |

Key files by size: `agent/tool-requests.js` (1127 lines, tool
implementations), `agent/tool-loop.js` (621, the tool-calling loop),
`agent/chat-round.js` (444, failover/streaming chat round),
`agent/spawn-agent.js` (308, sub-agent dispatch), `gateway/availability.js`
(782), `tui/tui.js` (1246), `tui/chat-repl.js` (1624).
