# Phalanx: Local AI Development Harness

Phalanx is a local AI development harness with a dual-access architecture:
users and models share the same secure tool interfaces. What a model can do
through a tool call, you can do through a slash command — with the same
approval gates on both paths.

## Key features

- **Auto-generated slash commands.** Every model tool gets a matching
  `/tool_name` command in the REPL (`commands/tool-commands.js`), so the
  human and the model drive one and the same tool surface.
- **Universal scratchpad.** Every session has a private scratch directory
  (`/tmp/phalanx-<uid>/-<project-root>/<session>/scratchpad`) that the model
  may use for throwaway files and probes, and path traversal out of it is
  rejected (`lib/session/scratchpad.js`).
- **Tab-completion.** Command names are collected into one sorted set
  (built-in help commands, `/listen`, `/quit`, plus every tool command) and
  exposed to the REPL's completer (`lib/boot/repl.js` →
  `runtime.repl.commandNames`).
- **Approval gates.** Writes and shell execution are confirmed through
  `approveWrite` / `confirmRun` before the shared `executeTool()` runs
  (`lib/agent/tool-loop.js`).
- **Failover and session persistence.** Gateway routing with failover,
  standby and takeover; turns recorded to `turns.jsonl`
  (`lib/gateway/`, `lib/session/`).

## Architecture (bird's-eye)

```
qjsm repl.js --model <name> --root <project>
        |
        v
  parseArgs -> bootSession -> bootSessionState -> bootModels
  -> bootResume -> bootStart -> bootApprovals -> bootRepl
        |
        v
  runtime.repl.run()  (TUI + chat REPL)
        |
        +-- human: /command line ------+
        |                               v
        |                     executeTool(name, args, root,
        +-- model: tool call ---------> confirmRun, askUser, ...)
                                        |
                                        +-> agent/tool-loop.js
                                        +-> agent/tool-requests.js (18 tools)
```

See [architecture](architecture.md) for the full tour.

## Quick start

```sh
qjsm repl.js --model <name> --root <project>
# installed:
phalanx --provider ollama --model qwen2.5:14b --root ~/Sources/phalanx
```

The thin entry point is `repl.js` at the repo root; the harness lives under
`lib/` (see [reference](docs/commands.md) for the tool list).
