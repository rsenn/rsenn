---
name: quickjs-scripting
description: Writing scripts (not native bindings) that run on QuickJS via qjsm and stay portable to Node.js, Bun, Deno and, where the API exists, the browser. Use whenever creating or editing a standalone .js/.mjs script for qjsm, choosing which module or library a script should import (fs, fsPromises, child_process, perf_hooks, process and the other qjs-* modules), checking whether a script runs the same on qjsm/node/bun/deno, or debugging a script with qjsm-debugger. For writing C/C++ bindings use quickjs-native-bindings instead.
---

# QuickJS scripting, portable across runtimes

The target: **one script file, ES module syntax, runs unchanged under `qjsm`,
`node`, `bun` and `deno`** (and in a browser when it only touches web APIs).
The interpreter is `qjsm` (QuickJS plus the qjs-modules standard library),
the debugger is `qjsm-debugger`.

## This skill is self-modifying: learn as you work

This file is a living document, not a frozen reference. **Whenever work done
under this skill teaches something it does not already say, edit the skill
before finishing the task**:

- a mistake you made and the rule that would have prevented it
- a user correction or stated preference ("always do X", "never Y")
- an API quirk, portability difference or gotcha found by running code
- a pattern that worked and is likely to recur
- a statement here that turned out wrong or outdated: fix or delete it

How to edit:

- put the fact in the section it belongs to; add a section only if none fits
- state the current rule and its reason in a few lines; no session history
- verify before writing (run it, `diff` it, `grep` it); never record a guess
- prefer one precise line over a paragraph; merge duplicates instead of appending
- comments follow the `comment-style` skill; code style follows the rules already in this file
- code style: **No braces around a one-statement body** of `if`/`else`/`for`/`while`: `if(remainder)` newline `remainder++;` and `while(cond && (0x03 & j))` newline `out[j++] = c;`. Braces only for two or more statements (or to disambiguate a dangling `else`).
- code style: Initialize a variable in its declaration when the value is known there; do not declare it and assign it on a later line. When declaration and first assignment cannot be adjacent and the variable is only tested, fold the assignment into the test, as long as readability holds and the line stays reasonably short (a short right-hand side and a simple comparison). A blank line separates the declarations from the statements that follow.
- code style: Group declarations of the same base type at one scope into one declaration; pointers to that type join it with their own asterisks. Order within the line: names without an initializer first, then initialized ones from the simplest initializer to the most complex; a variable another initializer depends on comes before its dependant. Keep an initialized variable on its own line when the initializer is a call or expression that does not fit comfortably, when it has side effects whose order matters, when the line would pass about 80 columns, or when the group would hold more than about four names. Never merge types that differ in indirection depth or qualifiers (const, volatile) just to save a line.
- the skill dir is a symlink into the `rsenn` repo; leave committing that
  repo to the user, and mention in your reply what you changed here

## Files in this skill

| File | Purpose |
|------|---------|
| `modules.yaml` | Index of importable modules: which runtimes support each (`compatibility`), import specifier per runtime, doc file, source file, why to use it, verified gotchas |
| `deno-import-map.json` | Lets Deno resolve the bare names (`fs`, `process`, ...) qjsm and node use |
| `scripts/portable-check.sh` | Runs a script under qjsm, node, bun, deno and reports where output or exit status differ |

Start every task by reading `modules.yaml`. It is short; do not guess an API
from memory when the entry points at a doc file.

## Tools

Tools: see `tool-registry/skill-uses.yaml` key `quickjs-scripting`; run them via `tool-registry/scripts/qtool`.
Facts per tool live in `tool-registry/tools.yaml`. Useful here:

- is a module or function portable: `qtool qjs-ffi-describe.sh -d qjsm,node --flat <mod>` (also `-l -d qjsm,bun` for
  builtin module lists, `--dts <mod>` for declarations); `runtime-diff` (run from `qjs-modules/`) gives
  "present in [runtimes]" per member. Record the result in `modules.yaml` notes instead of guessing
- what a lib module offers: `qtool list-exports <path>.js | grep -v ': took'`
- audit a script's imports: `qtool resolve-imports --list-imports -q script.js`, `-u` for unused ones
- a script that does not behave: `qjsm-debugger --plain -x cmds.txt script.js` (section 5; no tty needed)

## 1. Choosing modules

1. Find the capability in `modules.yaml` (`grep -n "^  [a-zA-Z_]*:$"` lists the
   module names; the `use:` text says what each is for).
2. Check `compatibility`. The script may only depend on a module whose
   compatibility line contains **every runtime the user named**. If the user
   named none, require `quickjs node bun deno`. A module missing a token is
   fine only for a quickjs-only script, and then say so at the top of the file.
3. Read the entry's `notes` and the linked `doc` (path is relative to the
   project root in `projects:`). Notes are gotchas seen in real runs, e.g.
   `execSync` output capture, `readFileSync` returning ArrayBuffer instead of
   Buffer.
4. If a module you need is not in the index, follow "Adding a module" below
   before using it. Do not import it blind.

The modules come from these projects (all under `~/Projects/plot-cv/`):
qjs-modules (Node/Bun/WHATWG-style stdlib, the default), qjs-lws (HTTP,
WebSocket), qjs-ffi (call C), qjs-opencv, qjs-glfw, qjs-nanovg, qjs-sound.
Only qjs-modules is portable to other runtimes by design; the rest are
`quickjs`-only bindings to native libraries, so a script that imports them is
quickjs-only.

## 2. Portability rules

- **ES modules only** (`import`/`export`, top-level `await`). No `require()`,
  no CommonJS, no `module.exports`.
- **Bare specifiers for built-ins** as listed in each entry's `import.quickjs`
  (`fs`, `process`, `perf_hooks`, `child_process`). They resolve on qjsm, node
  and bun. Deno needs `--import-map=<skill>/deno-import-map.json`.
- **`node:<name>`** resolves on qjsm built from qjs-modules after 2026-10-14 (`lib/loaders/node.js`), for
  Node's own module names only: `node:deep`, `node:sqlite` throw `ERR_UNKNOWN_BUILTIN_MODULE` (after 2026-10-21).
  `node:os` is Node's os after 2026-10-21 (`lib/node/os.js`), bare `os` stays QuickJS's. An older installed qjsm has
  no `node:` at all. Where the
  specifier differs between runtimes (today only `fsPromises` vs
  `fs/promises`), put that one import in its own small file
  (`fsp.mjs`) and provide one variant of that file per runtime, or use the
  `*Sync` functions from `fs`. Never scatter runtime tests through the script.
- **`std.loadFile()` returns `''` for `/proc` and `/sys` files** (their size is 0): read them with
  `std.open(p, 'r').readAsString()`. `fs.readFileSync` reads them on a current qjsm (checked 2026-12-24).
- **Synchronous sleep**: `Atomics.wait` throws "cannot block in this thread" on qjsm; `Bun.sleepSync` works on
  qjsm and bun.
- **UNIX sockets**: `Bun.listen`/`Bun.connect({ unix })` run on bun and on qjsm with qjs-lws. Differences
  (checked 2026-12-24): bun's `write` takes only part of a large chunk (queue the rest, flush in `drain`);
  qjs-lws takes it all but sends it on a later loop turn, so it is lost on `process.exit` in the same tick and on
  `listener.stop()`; a failed connect calls `error` unless `connectError` is given. `stop()` unlinks the socket
  path on both, so a delayed stop can remove a successor's file.
- **Reading stdin on qjsm**: `fs.readFileSync('/dev/stdin')` throws `RangeError: invalid array index` (size 0) and `readFileSync(0)` fails with ENOENT. Loop `fs.readSync(0, buf.buffer)` until it returns 0, collect the chunks and decode once with `TextDecoder` (checked 2026-11-05 on a pipe).
- **Never import `std` or `os`** (quickjs-only) in a portable script. The
  same jobs are done by `process` and `fs`.
- **Text vs bytes**: always pass an encoding for text (`readFileSync(p, 'utf8')`);
  for binary `fs.readFileSync(p)` returns a `Buffer` on qjsm, node, bun and deno
  (qjsm returned `ArrayBuffer` before 2026-10). Normalise with
  `new Uint8Array(b.buffer, b.byteOffset, b.byteLength)` to copy away from any pooled Buffer.
- **A node `Buffer` is a `Uint8Array` that shares memory**: `buf.slice()` returns a view, and
  `fs.readFileSync` may hand out a pooled `Buffer`, so a library that stores `input.slice(...)` of its
  argument aliases unrelated memory and `deepStrictEqual` rejects `Buffer` against `Uint8Array`. Normalise
  input first: `new Uint8Array(b.buffer, b.byteOffset, b.byteLength)` (a plain view; its `slice` copies), and
  test with `Buffer.from(...)` on node, since `new Uint8Array(fs.readFileSync(f))` copies and hides it
  (checked 2026-12-05, node 23). `new TextDecoder('utf-8', { fatal: true })` throws `TypeError` on invalid
  bytes on qjsm and node alike, so UTF-8-then-Latin-1 decoding is portable.
- **`XMLParser` on an older installed qjsm loses line breaks** (before 2026-12-28): text is split at newlines with
  the break dropped, and whitespace-only runs vanish even in `<pre>`. A current build keeps both.
- **Booleans**: coerce results that are compared or printed (`!!fs.existsSync(p)`).
- **Exit** with `process.exit(n)`, not `std.exit`.
- **A rejected top-level `await` ends a qjsm script with status 0 and no message** (checked 2026-12-27): put a
  `.catch` on calls such as `WebAssembly.instantiate` that print and exit non-zero.
- **A local declaration never shares a name with an import**: qjsm accepts `import { writev } from 'misc'` next to
  `export function writev` (a SyntaxError in node) and the local one wins, so a call meant for the import recurses.
  A hoisted local function also replaces the exporting module's binding for every other importer of that name.
  Import native helpers under a prefix (`writev as sys_writev`).
- **Diagnostics**: `console.error`/`warn` go to stderr on qjsm built from qjs-modules `src/qjsm.c` after
  2026-10-20; an older installed qjsm writes them to stdout. Where stdout is data, use `process.stderr.write(...)`.
- **Redirecting output on qjsm**: `console.log` writes through `std.out.puts`, so replacing that one function
  captures it (control sockets, a TUI transcript). The qjs-modules `repl` line editor draws with
  `misc.ttyWrite(stdout, s)` and bypasses such a patch (checked 2026-11-19). `process.stdout.write` bypasses it too:
  patch `write` as well, or use `record()` from `terminal`. On bun and deno `console.log` does not go through
  `process.stdout.write` (node's does), so patching that captures nothing there (checked 2026-12-27).
- **`fs` on qjsm is partial**: no `appendFileSync`, `rmSync` or `chmodSync` on the build of 2026-12-28, and
  `openSync(p, 'a', mode)` ignores the mode. Use `openSync(p, fs.constants.O_WRONLY | O_CREAT | O_APPEND, 0o600)` with
  `writeSync`, and `unlinkSync` after `existsSync`; this gives the same result on node, bun and deno.
- **`fs.rmSync` throws on a missing path** (`SyscallError`, unhandled when it is inside an async start-up); `os.remove`
  returned an error code instead. Pass `{ force: true }` where the file may not exist (checked 2026-11-19). `os` has
  `exec`, `dup`, `dup2`, `waitpid` but no `execve`: `exec(argv, { block: true })` runs the child and returns its exit
  status, the parent stays alive (so a restart that must not nest processes cannot replace itself).
- **`new SockAddr(AF_UNIX, path)` (sockets) can leave `sun_path` zero and a bind uses only `byteLength - 2` bytes of the
  path**: in qjsm 757b576bf8ab-dirty `new SockAddr(AF_UNIX).byteLength` is 28, so 26 bytes of path; a longer path binds a
  prefix (a directory: `EADDRINUSE`). Build the address from the raw struct (`new SockAddr(buf)`, family `setUint16(0,
  AF_UNIX, true)` then the path bytes), keep paths under that limit and check it at run time (checked 2026-11-19).
- **`dbi` (qjs-modules `lib/dbi.js`) with sqlite**: `db.exec(sql)` runs the statement when called, the promise only
  carries the result or error, so writes work from a synchronous callback (a COMMIT still follows a failed INSERT).
  `db.quote(arrayBuffer)` gives `X'..'`, `db.quote(uint8array)` gives JSON text: pass `u.slice().buffer` (checked
  2026-12-27).
- **Timing**: `import { performance } from 'perf_hooks'`; qjsm has no global.
- **`os.ttySetRaw` cannot restore**: it ignores a second argument, and a second call saves the raw state as the one to
  restore at exit, so the shell stays without echo. Use `ttySetRaw` from `misc`: `(0, false, true)` enters raw mode with
  ^C read as byte 3, `(0, true)` restores. A JS `SIGINT` handler does not run while `os.read` blocks (checked 2026-12-24).
- **Timers fire while `qjsm -i` waits at the prompt** (checked 2026-11-29 with a `setTimeout` typed into a piped
  session), so a REPL helper may run a `sleep`-driven loop in the background; top-level `await` works in `-i` too.
- **Network globals**: `fetch`, `Request`, `Response`, `Headers`, `FormData`, `URL`, `AbortController`, `Bun.serve`
  exist on qjsm (built from qjs-modules after 2026-10-21) only when qjs-lws is in the module path, loaded on first
  use. Test for a global qjs-lws lacks (`typeof structuredClone`) to decide whether to `import 'globals'`, not `URL`.
  **Setting `QUICKJS_MODULE_PATH` replaces the default path**, which holds `/usr/local/lib/quickjs` (the JS modules,
  among them `fetch.js` and `lws/`): with only `.../x86_64-linux-gnu/quickjs` (the `.so` dir) `typeof fetch` is
  `undefined` and `lws.fetch` is an undefined export. Leave the variable unset, or append `;/usr/local/lib/quickjs`
  (checked 2026-11-29). After any `fetch` the process stays alive on qjsm: end the script with `process.exit(0)`.
- **Intl**: qjsm (built from qjs-modules after 2026-10-21) has an English-only `Intl` global: every locale formats as
  en-US. Only `UTC`, fixed offsets (`'+05:30'`) and the local zone work as `timeZone`; `toLocaleString()` and
  `localeCompare()` do not use it, so call `Intl.NumberFormat`/`DateTimeFormat`/`Collator` directly for portable output.
- **Arguments**: user arguments are `process.argv.slice(2)` on all runtimes.
- **qjsm `fetch` (qjs-lws) takes `http`/`https` only**: `file:` and `data:` URLs reject with `dropped` (checked 2026-12-28).
- **`getOptHelp` (util)** adds `-h`/`--help` itself; an own `help` entry replaces that handler, so nothing is printed.
- **Script location**: `import.meta.filename`/`dirname` work on qjsm (built from qjs-modules after 2026-10-21),
  node 20.11+, bun, deno; `import.meta.main` only on qjsm, bun, deno, node 24.2+ (undefined on older node).
- **`import.meta.url` is a `file://` string**: derive a sibling path with `import.meta.url.replace(/^file:\/\//, '')` and `path.join`. `new URL('../x', import.meta.url).pathname` returned `'/'` on a qjsm built before 2026-11-20 (lib/url.js dropped path segments when resolving a relative URL); it is correct after that, so keep the string form only for scripts that must run on an older installed qjsm.
- **`bun:sqlite`** (Database, Statement, SQLiteError) resolves on qjsm built from qjs-modules after 2026-11-06, when the
  native sqlite module is in the module path (`bun:<name>` maps to `bun/<name>`); node and deno have no such specifier.
  Bun-only code, not portable: guard with `typeof Bun`.
- **A backslash-u escape typed in a Bash command arrives as the character itself** (seen 2026-11-06 in a heredoc and in a
  python script), so a regex written that way into a file holds a raw U+2028 and qjsm fails with "unexpected line
  terminator in regexp" while node accepts it. Write such files with the Write tool, or build the escapes from chr(92).
- **Resolving a specifier**: `import.meta.resolve(spec)` works on qjsm (built from qjs-modules after
  2026-10-21), node, bun and deno, and finds `node_modules` packages everywhere. A second argument (the parent)
  works only on qjsm and bun: node ignores it without `--experimental-import-meta-resolve`, deno throws.
- **Child processes**: do not rely on `execSync`/`spawnSync` returning captured
  output on qjsm; redirect to a file and read it (see the `child_process` notes).
- Prefer the synchronous fs API in short scripts; use promises only when the
  script is already async, and then via the one swapped `fsp` import file.
- Browser: none of the five indexed modules exist there. A browser-portable
  script confines itself to web APIs (`fetch`, `URL`, `performance`, streams).

## Web servers

Two routes, pick by whether the script must be portable:

| Route | Use when | Portable |
|---|---|---|
| `Bun.serve({ port, fetch, routes, websocket })` | HTTP/WS server that should also run on bun | qjsm and bun (node, deno: no `Bun`) |
| `createServer({ port, vhostName, mounts, protocols })` from `lws` | raw lws callbacks, mounts, TLS, raw TCP | qjsm only |

Both need qjs-lws in the module path (see "Network globals"). Docs: qjs-lws `doc/js/bun.md`
(Bun shim, with its documented gaps), `doc/js/middleware.md` (express-style `App`), `doc/native/http-server.md`,
`ws-server.md`, `protocols.md`, `callbacks.md` (the C-native lws API).

```js
// Bun-compatible; the same file ran unchanged on qjsm and bun (checked 2026-12-08)
const s = Bun.serve({
  port: 8080,
  websocket: { open(ws) { ws.subscribe('r'); }, message(ws, d) { ws.send('echo ' + d); } },
  fetch(req, server) {
    if(server.upgrade(req, { data: {} })) return;   // must be called synchronously
    return new Response('hi ' + new URL(req.url).pathname);
  },
});
s.stop();
```

- `routes`, `server.publish`, `ws.subscribe/publish`, `server.timeout`, `maxRequestBodySize` exist; `serve()` with
  no callback returns an async iterable (not Bun). `Response#status` is a number as in WHATWG; the chainable
  `res.status(code)` belongs to `ServerResponse` (express-style `App` handlers), not `Response`.
- `server.upgrade()` runs inside lws's confirm-upgrade callback: an `async fetch` or streamed body cannot reject
  an upgrade (the connection is dropped), and the subprotocol is chosen from `Sec-WebSocket-Protocol`, not the URL.
  Check `BUGS` in qjs-lws before serving several upgrade endpoints from one server.
- Native route: a `mounts` entry with `originProtocol: LWSMPRO_CALLBACK` routes a path to the protocol; reply with
  `wsi.respond(status, headers)` then `wsi.write(data, LWS_WRITE_HTTP_FINAL)`. In `onHttp(wsi, uri)` the `uri`
  argument arrived as an `ArrayBuffer` (the doc says string; checked 2026-12-08): read `wsi.uri` instead.
  `this` in a callback is per-connection state. WebSocket: a mount with `originProtocol: LWSMPRO_NO_MOUNT` plus
  `onEstablished/onReceive/onClosed`; write big data only from `onServerWriteable` after `wsi.wantWrite()`.
- Test a server from the same script with `fetch`/`WebSocket` and end with `process.exit(0)`: the lws context
  keeps qjsm alive. Use a high port and call `s.stop()` first.

## 3. Running

```sh
qjsm script.mjs arg1 arg2          # the interpreter
qjsm -l                            # modules built into this qjsm
qjsm -e 'import("fs").then(m => console.log(Object.keys(m).length))'   # probe one
qjsm --std script.mjs              # exposes std/os to the script (quickjs-only)
```

`qjsm -e` evaluates a script, not a module: a static `import` there is a SyntaxError (expecting '('). Use
`import()` or write a scratch file.

Look at `qjsm -l` before assuming a module exists: the installed
`/usr/local/lib/quickjs/*.js` can be older than the repo's `lib/` (seen with
`fsPromises`). When behaviour contradicts a doc, the installed build wins for
what the user will actually run; report the mismatch.

A `lib/` module compiled into qjsm (`BUILTINS_COMPILED`) may import only other builtins that qjsc can follow
from its directory: `lib/loaders/*.js` use `std` and `os`, since `import 'fs'` fails to compile there
(`could not load module filename 'node/events'`). After editing such a file, rebuild qjsm: an import of it,
even by absolute path, can load the compiled copy.

A new `lib/` module needs its entry in qjs-modules `cmake/qjsm.cmake`, and a build directory with a cached
`BUILTIN_MODULES` still leaves it out: reconfigure it with `cmake -UBUILTIN_MODULES .` or use a fresh one (checked
2026-12-27).

To run against a repo's `lib/` instead, give absolute paths:
`QUICKJS_MODULE_PATH="$PWD/build/<triplet>;$PWD/lib"`. A relative entry breaks
a child qjsm a test starts in another cwd: the module silently resolves to the
installed copy instead.

To override a compiled-in module (to instrument or patch it), `--disable-builtin` takes the names `qjsm -l` prints,
without `.js` (`terminal_core`, not `terminal/core`); a wrong name is ignored silently and the builtin stays.
Builtins that import a disabled one (`util` imports `terminal/core`) must be disabled too, or the load fails. Check
what loaded with `import.meta.resolve(spec)`: `String(fn)` shows `[native code]` for builtins either way (checked
2026-12-27).

## 4. Verifying portability

```sh
skills/quickjs-scripting/scripts/portable-check.sh script.mjs [args...]
RUNTIMES="qjsm node" scripts/portable-check.sh script.mjs        # a subset
```

The first runtime (qjsm) is the reference; the others are diffed against its
stdout and exit status. Have the script print deterministic output (no pids,
timestamps, absolute temp paths) or the check reports noise. A `DIFF` is a
finding: fix the script, or add a note to the module's entry if it is a runtime
quirk. Do not claim a script is portable without running this.

## 5. Debugging

Drive it from a script, not a tty; the output is parseable and the exit status tells the result:

```sh
printf 'break d.js:3\nrun\nbt\nprint a\ncontinue\nquit\n' | qjsm-debugger --plain --timeout 60 d.js
qjsm-debugger --json --timeout 60 -x cmds.txt script.mjs   # one JSON record per line, schema in doc/json-protocol.md
qjsm-debugger -e -c --plain -x cmds.txt                    # attach to QUICKJS_DEBUG_LISTEN_ADDRESS=host:port
```

- `--plain`/`--no-color` removes line editing and ANSI; `-x FILE|-` runs commands from a file or stdin
- exit status: `quit N`, else 124 on `--timeout`, else 1 if any command failed, else the debuggee's code
- commands follow gdb: `break FILE:LINE [if EXPR]` / `break fn` / `tbreak`, `run`, `continue`, `next`, `step`,
  `finish`, `until`, `watch EXPR`, `backtrace`, `print EXPR`, `eval EXPR`, `set var X = V`, `info locals|source`
- a test or tool drives it as a library: `import { Debugger } from 'qjs-debugger'`
  (`launch`, `break`, `continue`, `step`, `eval`, `backtrace`, `on('stopped')`)
- interactive: `qjsm-debugger script.mjs`, `-m gui` (qjs-glfw, qjs-nanovg), `-m dap` for editors
- `watch` single-steps, so it is slow; `return` is unsupported; the installed `qjs` may be a stale 32-bit build,
  use `qjsm-debugger`

A script that needs a terminal (line editing, raw mode, ^C) runs in a detached tmux pane: `new-session -d ... cat`,
`set-option window-size manual`, `resize-window -x 40 -y 14`, then `respawn-pane -k` with the command, `send-keys`
(`-l` for text, `paste-buffer -p` for a bracketed paste) and `capture-pane -p [-e]` plus `display -p
'#{cursor_x},#{cursor_y}'`. Without `window-size manual` the `-x` size is ignored. Limit it with
`systemd-run --scope -p RuntimeMaxSec=90`, not `timeout`: `timeout` forwards the terminal's SIGINT to its child,
so each ^C arrives twice.

Manual: `~/Sources/quickjs/qjs-debugger/README.md` and `doc/json-protocol.md`. Use it when a script misbehaves on
qjsm only: reproduce with the check script, then break and print on qjsm.

## Comments

Every comment follows the `comment-style` skill; load it and print the
ruleset of the context you are writing in (`comment-style/scripts/rules-for`):

| What you write | Context |
|---|---|
| top of a script or module (banner) | `JS \| script \| file` |
| function or method others call | `JS \| script \| function` |
| class | `JS \| script \| class` |
| object or JSON format | `JS \| script \| data-shape` |
| switch, lookup Map, list of flags | `JS \| script \| table` |
| inside a function, after a statement | `JS \| script \| inline` |

The project's own `CLAUDE.md` wins where it differs.

## Adding a module

1. Find the implementing project (see `projects:`) and the module's doc file
   (`<name>.md` under that project's `doc/`), and its source (`.c` for native,
   `.js` for pure JS).
2. Probe it: `qjsm -e 'import("<name>").then(m => console.log(Object.keys(m)))'`.
   Then `node`, `bun`, `deno` (with the import map) with a five-line script
   that uses its main function. Use `scripts/portable-check.sh`.
3. Add the entry to `modules.yaml` with `compatibility` = the runtimes where the
   check agreed, the `import` per runtime, `doc`, `source`, a `use` text that
   says why a script wants it, and every difference found under `notes`.
4. Update `verified_with` if the runtimes changed.

Never list a runtime in `compatibility` that was not tested.
