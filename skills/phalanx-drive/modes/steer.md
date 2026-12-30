# mode=steer

Follow what the model does as it happens and correct a wrong turn early. Prompts are answered as in
[`step.md`](step.md).

```sh
qjsm ctl.js -s $S monitor > $SCRATCH/monitor.log 2>&1    # background: reasoning, answer, tool calls
tail -c 4000 $SCRATCH/monitor.log                        # read the tail, never the whole log
qjsm ctl.js -s $S steer 'TEXT'                           # cancels the running request, goes ahead of the queue
```

Look at the tail after each `wait.sh` round, or watch the log with the Monitor tool filtered to errors and tool
calls. The raw stream is too large to read along.

Steer only when the run is going wrong: a file outside the task, the same read a third time, a wrong path or
import, an edit that drops something it had to keep. One steer gives one fact and the next step:
`src/midi/desc.c is the only file; the table is at usb_desc[], do not read lib/`. Every steer costs the request
in flight.

Planner run: `steer` goes to the session's main input, not to `agent-N`; talk to the agent with
`/agent say agent-N TEXT` (not yet checked whether a `steer` reaches a running agent; note the result in LESSONS).
