# phalanx-drive lessons

Newest last. Symptom, cause, what to do.

## 2026-12-27 - USB-MIDI firmware run (session USB-Stack, not finished when recorded)

### web planner sites

- **DeepSeek** answered the first message with "Send failed. Try again later."; once followed by a "verify you're
  human" check. Ask the user; do not retry in a loop.
- **Qwen**: the chat was created, but `check` failed at stage `reply` after 200 s: the message arrives, the bridge
  does not see the answer. One run got a single prose reply. Cause not found (guess: reply selector).
- **Kimi**: `check` failed at stage `input`, "input field not found".
- **Gemini**: `check` ok in 20 s and planned well. It replies with a `js` fence.
- `chat-bridge --listen PORT check` said "no chat-bridge serving"; `curl -X POST .../v1/check` on the same port
  worked.
- Run `check` before starting a planner; it saves a silent idle session.

### planner

- `504: no reply seen before timeout`, "stopped after 0 replies": only in the session's output, not in the
  transcript, which just ends at the goal. Keep a `watch` log running.
- A first reply in prose gets "I could not read your last reply"; approve it, it usually recovers.
- The planner's file list leaves out untracked files, so it saw an example directory as "(empty)" and its patch was
  refused: "the file exists, patch it". Move old attempts aside first (`git stash push -u -- PATHS`) and tell the
  user.
- A patch is refused when `old` is not unique in the file; the planner retries by itself.
- Bundling four files and the full build in one task ran into the token cap. Ask for one or two files.
- `agent-N` stays open after a run: `/agent close agent-N` before the next one.

### worker

- After `/restart` the list showed `qwen3.8-27b`, but the worker's requests went to the saved default
  `agnes-2.5-flash`, pin or not. `/model qwen3.8-27b` then a one-word prompt fixed and proved it. Cause not found.
- The 100k task cap counts the tokens of all requests of the task: agnes 34 requests, 569k; Qwen 17 requests,
  250k and no change. Small tasks only.
- `ledger.js` shows this at a glance; `triage.js --session USB-Stack` found 0 turnarounds, worker runs of a planner
  seem not to be in the session cache (guess).

### coordination

- Another Claude session committed, pushed, edited `CLAUDE.md` and reinstalled qjsm and phalanx during the run.
  `ListAgents` and one message about files and sessions first; re-read `git log` before committing.
- A planner fix in `lib/planner/` reaches a running session only after its `/restart`.

## 2026-12-27 USB-Stack, bridge:gemini run 2

- worker ran on the saved default model although `ctl list` showed the pinned one: after `/restart` the client
  kept the configured model (fixed in phalanx 98dc901). Read the model in the first turn row of the worker, not
  only in `ctl list`, and stop the run when it is wrong.
- planner 504 "no reply seen before timeout" after a large send: `/agent say agent-N Your reply did not arrive,
  continue` got the answer.
- `/planner` needs `cap=600000 max-chars=48000` for a 27B worker on C sources; the defaults are too small.
- a prompt may be answered from the web UI (`answered by remote: 2` in the watch log): that is the user
  stopping the run. Do not restart it; report and ask.
- newest file in `~/.config/phalanx/planner/` can belong to another session: keep your own transcript's name.

## 2026-12-27 - one C bug in qjs-lws (session qjs-lws, done)

- Gemini: `502: the page did not take the prompt (a dialog in the way?)` on the first message; `/agent close` and
  the same `/planner` again worked. No dialog seen. A second chat-bridge (another session's) drove the same Chrome
  (guess: related).
- Replying `2` to "Run this task?" or "Send this to the planner?" ends the run (`task refused by you`). Go on with
  `/agent say agent-N TEXT`: say why it was refused.
- The planner made a test-only task whose check could not pass before the fix. Read the gate against the goal.
- The worker (qwen3.8-27b) spent the 100k cap reading a large C file and lws internals, changing nothing. For a
  small edit, ask the planner to send PATCH_FILE blocks itself and give it the one fact that was hard to find:
  done in 3 replies.
- gemini 429 "Limit reached. Resets <date>": the planner waits and retries for nothing; `ctl cancel`, close the
  agent, take another site.
- planner 504 while another session tests or reinstalls chat-bridge on the same Chrome (guess): check
  `ls -l /usr/local/bin/chat-bridge` and ListAgents before blaming the site.

- 2026-12-27 bridge:qwen: "I could not read your last reply" although the chat shows good JSON. chat-bridge hands a
  qwen code block over as "json", line numbers 1..N as text lines, non-breaking spaces as indentation. phalanx
  449a6d0 reads it; other clients and PATCH blocks may still break. Reported to the qjs-lws-2 session.
- 2026-12-27: to test a planner reply against parseReply, take the text after "## planner" (the transcript starts
  with "## harness"; an awk that exits at the first one yields an empty file).
- 2026-12-27: a ctl watch ends when its session restarts, and the run shows "stopped by the user"; compare the
  session pids and start times before blaming the planner. Restart the watch after every restart.
- 2026-12-28: ctl send waits for a session that ctl list does not show. A phalanx started without --listen has no
  control socket; start a test session with `phalanx --listen --name NAME`, or type into its tmux pane with
  `tmux send-keys`.
- 2026-12-28: a task run that only reads and stops on "repeat guard" or "round limit" with 0 edits, the model
  saying its reads were elided: skill + attached task file + rules exceed contextBudget (24000 tokens). Raise it
  (`/limits save contextBudget 120000`: worked, all edits applied) or give smaller task files. The retry then
  stopped at round limit 48 and needed a `continue`. Check the diff, not the model's "completed" message.

## 2026-12-30 shish, bridge:gemini monitor

- a review prompt got "I'm having a hard time fulfilling your request"; the next one got a NUDGE. Phalanx reads
  the refusal as NONE and says nothing. Grep the planner dialog for it before trusting a quiet monitor.
  Cause on Gemini's side unknown.

## 2026-12-30 shish, gemini limit and task checks

- `check` still answered `skipped: rate_limit ... Resets 3:52 AM` half an hour after 3:52 (`ms: 0`, a cached
  cooldown; guess: the time was taken as the next day). qwen passed `check`.
- planner task checks must run the feature: a `ctest -R case` check passed tasks while `;&` did not parse.
  Name in the GOAL a command that fails without the change.

## 2026-12-30 shish, bridge:qwen report run

- `"old" has to occur exactly once` on a patch of a file with e-mail addresses (ChangeLog): the planner sees them
  masked. The planner got round it by giving a task to the worker (phalanx TODO N14).
- `check: commit is not permitted`: never ask in the GOAL for the planner to commit; commit after verifying.
- do not write "task 6" in a GOAL without saying whose numbering: the planner's `t6` and the plan's task 6 differ,
  and the written report mixed them up.

- 2026-12-30: triage.js --session reported 0 turnarounds for a turn still running. Cause: session.json
  held only the system message. Do: read the session's transcript.jsonl (tool panels and approval diffs)
  and usage.jsonl until the turn ends.
