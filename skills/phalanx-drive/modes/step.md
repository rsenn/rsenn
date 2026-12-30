# mode=step (default)

One round: wait, read what is asked, answer it.

```sh
~/.claude/skills/phalanx-drive/scripts/wait.sh $S $SCRATCH/watch.log
qjsm ctl.js -s $S asks
qjsm ctl.js -s $S reply ID 0    # 0 yes, 2 no
```

- Answer every prompt yourself, one at a time. No auto-approving loop, no "stop asking".
- "Send this to the planner?": project text leaves the machine; glance at what it is.
- "Run this task?" / "Apply this patch?": read it against the task list. Files, check command, nothing destructive.
- After a task: the check's result, the diff, and which model answered (failover shows in the turn row).
- A human check or login wall: never solve it; ask the user.
- Stop a run: reply `2`, then `/agent close agent-N` (`/agent list`).
