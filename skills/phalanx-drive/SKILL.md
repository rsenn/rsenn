---
name: phalanx-drive
description: Drive a running phalanx session (the harness) from outside until it has done a task end to end - phalanx-ctl, /planner and /agent with a web planner through chat-bridge, a local worker model, approvals, checks, the drive modes step, steer and handoff, task files written from TODO ids, and the phalanx tools (triage.js, ledger.js, turn-stats.js, usage-baseline.js) to see what went wrong. Use when asked to have phalanx (or "the harness", "the planner", a named session) do a task, to babysit or unblock a planner run, or to find out why one failed. Self-modifying - it records what it learns after every run. Also writes the task or prompt files only ("write a prompt file for each of N2,N3"). Called as /phalanx-drive SESSION GOAL.
argument-hint: "<session> [mode=step|steer|handoff] [granular] [planner=bridge:SITE|none] [model=NAME] GOAL"
---

# phalanx-drive

Get another model, inside phalanx, to finish a task. The job is driving and checking; do not write the task's code
yourself unless the user says so.

## Invocation

`/phalanx-drive SESSION [mode=step|steer|handoff] [granular] [planner=bridge:SITE|none] [model=NAME] [auto=yes] GOAL`
`/phalanx-drive write ... tasks` (files only, no session) and `/phalanx-drive SESSION resume handoff/SLUG`

Arguments of this call: `$ARGUMENTS`

| Part | Meaning | Default |
|---|---|---|
| `SESSION` | first word: a session of `ctl list` (name, pid or socket) | required |
| `mode=` | how closely to watch: [`step`](modes/step.md), [`steer`](modes/steer.md), [`handoff`](modes/handoff.md) | `step` |
| `granular` | one prompt file per task instead of one file with all | off |
| `planner=` | the web planner, or `none` | `bridge:` the first site of gemini, qwen, deepseek, kimi that passes `check`; `none` when task files are written |
| `auto=yes` | `mode=handoff` only: the planner runs tasks without asking | off |
| `model=` | the session's main model, which is the planner's worker | `qwen3.8-27b` |
| `GOAL` | the rest of the line | required |

A GOAL that names tasks of the project's task list (`do the N2,N3,H13 tasks`, `write a prompt file for each of
...`) goes through [`modes/handoff.md`](modes/handoff.md) first, in every mode: write the files, then run them
unless the GOAL only says to write.

With arguments, do sections 1 to 6 in order without asking in between, until the goal is verified done. No
`SESSION` or no `GOAL`: show `ctl list` and ask. A `write` goal
needs no session: write the files and stop. No such session, or it is busy with something else: say so and ask.

The call covers answering the session's prompts for this goal and restarting that session. Ask the user before
anything else: commit or push in the target project (unless its rules or the goal say so), deleting files,
touching another session, a paid model, a human check or login, changing the planner when the user named one.

Keep going through failures: diagnose (section 5), change one thing (smaller task, other bridge site, model set
again), retry. Stop and report after three failures with the same cause, or when only the user can unblock it.
While waiting, say in one line what you wait for; `wait.sh` can run in the background.

Read [`LESSONS.md`](LESSONS.md) first: grep it for the site, model and error you are about to meet.
Phalanx itself: `~/Sources/phalanx`, developer primer `doc/17_ARCHITECTURE.md`. All commands below run there.

## 1. Before starting

| Check | How |
|---|---|
| sessions, and which are busy | `qjsm ctl.js list` |
| other Claude sessions in the same checkouts | `ListAgents`; agree who holds which files and sessions |
| the task is written down, with a check command | project `TODO.md`: rules, exact values, small tasks in order |
| the tree | `git status`; untracked leftovers of earlier attempts confuse the planner (LESSONS) |
| the web planner reads replies | chat-bridge check, below |
| the worker model really answers | `/model NAME`, `/model pin`, then ask for one word and read the model in the turn row |

## 2. Start

```sh
S=SESSION                       # name from ctl list
qjsm ctl.js -s $S restart       # fresh harness, keeps the conversation
qjsm ctl.js -s $S send '/model qwen3.8-27b'    # or model=; then prove it with a one-word prompt
qjsm ctl.js -s $S send '/model pin'
qjsm ctl.js -s $S watch > $SCRATCH/watch.log 2>&1    # background: planner errors are only on screen
qjsm ctl.js -s $S send '/planner bridge:SITE chat=new mode=manual style=readable turns=80 cap=600000 max-chars=48000 GOAL'   # planner=
```

`cap=` is the tokens one worker run may use (default 100000, too low for firmware tasks); `max-chars=` is the
size of one message. `/model pin` takes its mask without quotes.

GOAL names the section of the task list, says to follow its rules, and asks for tasks of one or two files.

## 3. Drive

Read the file of the mode and follow it: [`modes/step.md`](modes/step.md), [`modes/steer.md`](modes/steer.md),
[`modes/handoff.md`](modes/handoff.md). With `planner=none` or a `write` goal, skip what concerns the planner in
sections 1 and 2.

## 4. chat-bridge

Web chats as planners (`/usr/local/bin/chat-bridge`, own Chrome profile `~/.chat-bridge-profile`).

```sh
pgrep -af '^qjsm /usr/local/bin/chat-bridge'          # the server
ss -ltnp | grep qjsm                                  # its port, and Chrome's CDP port
curl -s -m400 -X POST http://127.0.0.1:PORT/v1/check -d '{"site":["gemini","qwen"]}'
bun ~/.claude/skills/phalanx-drive/scripts/cdp-peek.js CDPPORT chat.qwen.ai   # read a tab, changes nothing
```

`check` sends a one-word prompt and names the failing stage: `input` or `reply` means an outdated selector
(`SITES` table in chat-bridge; source in qjs-lws `examples/chat-bridge/`).

## 5. When it goes wrong

| Look at | For |
|---|---|
| `ls -At ~/.config/phalanx/planner/` (dot files) | the planner dialog: what was asked, answered, reported |
| `watch.log` | bridge errors, worker tool calls, the model of each request |
| `qjsm tools/ledger.js --days 1` | outcome, requests and tokens of each task |
| `qjsm tools/turn-stats.js --days 1 [--agents]` | per model: change, done, verified |
| `qjsm tools/triage.js --session S --all` | interrupts, nudges, tool errors of the session's own turnarounds |
| `qjsm usage-baseline.js --days 1 --retries` | requests that needed retries |

A harness fault (not the model's) goes into phalanx's `BUGS`, or is fixed there under its `CLAUDE.md`.

## 6. End

Verify the result yourself (build, test, the exact values the task names) and say what still needs hardware or the
user. Say what you changed on the way (stash, revert, model, pin).

## Learning loop

No confirmation needed. Do it at once after a surprise or a user correction, and at the end of every call: a
finished run, a `write` goal, a `mode=handoff` start, a `resume`, or giving up.

1. `LESSONS.md`: one entry per thing that cost a retry: date, symptom, cause, what to do. Mark a guess as a guess.
2. A user correction or preference (options, task file wording, what to ask) goes into the file that decides it,
   not only into `LESSONS.md`.
3. Fix this file, `modes/` or `scripts/` when a step was wrong or missing; delete what no longer holds. A lesson
   that always applies moves into its step and leaves `LESSONS.md`. A script change keeps `test-handoff.js` green.
4. `ChangeLog` here: one entry per change.

A call that taught nothing changes nothing. Say in the last reply what was changed in the skill.

No secrets, tokens or project data in this skill. Leave committing to the user.
