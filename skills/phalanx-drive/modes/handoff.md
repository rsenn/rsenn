# Handoff files and mode=handoff

Tasks named in the GOAL are written to files first. The files are the contract: any later session can drive or
check the run from them alone.

## GOAL forms

| GOAL says | Do |
|---|---|
| `do the N2,N3,H13 tasks` | write the files by the `granular` option, then run them |
| `write ... as one prompt` | one task file, do not run |
| `write a prompt file for each of the ... tasks` | one file per task, do not run |
| `write ...` with nothing else | files by the `granular` option, do not run |

The words of the GOAL win over `granular`. A `write` goal needs no `SESSION` and touches none.

## Files

In the target project, `handoff/<slug>/` (slug: the ids or two words of the goal):

| File | Content |
|---|---|
| `task-<slug>.txt` | default: all tasks, one section each, in the order to do them |
| `task-<ID>.txt` | `granular`: one per task |
| `status.md` | one line per task: `- [ ] N2 task-N2.txt` |

Names start with `task`: phalanx treats such a file as the job and renames it `.done`.

When `handoff/` does not exist yet and you create it, add a `handoff/` line to the project's `.gitignore` (create
the file if there is none; not in a project without git). An existing `handoff/` is left as it is: it may be
tracked on purpose.

## Writing the files

1. `qjsm ~/.claude/skills/phalanx-drive/scripts/handoff.js entries TODO.md N2,N3,H13` prints the entries with
   the rules of their section. An id it does not find, or one marked done: tell the user, leave it out.
2. Turn the entries into a prompt that a model without this conversation can follow. Read the files they name.
   Per task: what to change, the files, the anchors (function names, quoted text), what must not change, and a
   check command that fails before the change.
3. Each file carries the common rules once (commit, ChangeLog, build). It must stand alone.
4. One file for many tasks and a small local worker: warn in one line that the token cap may end the run, and
   name `granular`. Write what the user asked for.
5. Write `status.md`.

## Running

Without `planner=` the file goes to the session's model, since the planning is already done:

```sh
qjsm ctl.js -s $S send 'execute @handoff/SLUG/task-N2.txt'
```

With `planner=`: `/planner bridge:SITE ... do the tasks in handoff/SLUG/task-N2.txt`.

With `granular`, one file at a time, in order:

```sh
H=~/.claude/skills/phalanx-drive/scripts/handoff.js
qjsm $H next handoff/SLUG/status.md
qjsm $H mark handoff/SLUG/status.md N2 running
qjsm $H mark handoff/SLUG/status.md N2 done 'make test ok'    # done | blocked | open
```

Mark `done` only after running the task's check yourself. A blocked task gets the reason as note; go on with the
next one unless it depends on it.

## mode=handoff: start and leave

Send the run, mark it `running`, say which prompts may stop it, and end. Do not wait.

- Prompts stay open until the user or a later call answers them.
- `auto=yes` (the user's choice only): planner runs start with `mode=auto`; `may=` never holds commit, push or
  install unless the user names them. Without a planner there is nothing to set.
- Later: `/phalanx-drive SESSION resume handoff/SLUG`: read `status.md`, answer open prompts (`asks`), run the
  check of every `running` task, mark it, go on with the next.
