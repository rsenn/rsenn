# Docs, tests and verification

Part of the `quickjs-native-bindings` skill (§18, §19). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 18. Documentation and test file conventions

**Every new binding gets a doc file and a test file, not just the `.c`.**
Default locations, applied going forward:
- Doc: `doc/native/<module-name>.md` (e.g. `doc/native/portmidi.md`) -
  API surface, module-level functions/constants, every class with its
  methods/getters, at least one worked example, same shape as this
  project's existing `doc/*.md` files (see e.g. `doc/aubio.md`,
  `doc/stk-io.md` in `qjs-sound` for the established prose/table style
  to match).
- Tests: `tests/test-<module-name>.js` (e.g. `tests/test-portmidi.js`).

**Check the project's own established convention before assuming these
defaults apply** (local convention wins, section 0). `qjs-sound` now follows
them: native-module docs in `doc/native/<module>.md`, docs for JS modules and
cross-module docs (e.g. `doc/api-interoperability.md`) directly in `doc/`,
tests under `tests/` as `<name>-test.js`. Other projects may differ; flag a
mismatch and ask before introducing a layout.

**Prefer `tinytest.js` for new test files if the project tree already
uses it anywhere** (`grep -rl tinytest` or look for a `tests/tinytest.js`
file - several sibling projects, e.g. `qjs-modules`, `qjs-net`, `qjs-lws`,
already carry a copy). It's a genuinely minimal, zero-dependency,
MIT-licensed single file (originally `github.com/joewalnes/jstinytest`,
lightly adapted here to call `std.exit(1)` on failure under `qjs`/`qjsm`
so a failing test suite gives CI a nonzero exit code). Shape:

```js
import { tests, assert, assertEquals, eq } from './tinytest.js';

tests({
  async 'openInput throws PmError for an invalid device id'() {
    assert(true, 'placeholder');
  },
});
```

`tests()` is fire-and-forget at module scope (not awaited by the
caller), logs a `PASS`/`FAILED` line per test plus a summary, and exits
nonzero on any failure.
`eq`/`assertEquals` compares with `!=`: two equal arrays or objects fail
(the message prints both as the same string). Compare them through
`JSON.stringify` (a local `same(a, b)` helper).

**If the project has no `tinytest.js` anywhere yet, offer to add one and
wait for a yes - never add it (or restructure any existing ad hoc test
files to use it) silently.** Copying the file itself is cheap and safe
either way; the thing that needs sign-off is establishing a new
project-wide testing convention, not the one-file copy.

## 19. Verifying a binding actually works

**A clean compile is necessary, not sufficient.** Before calling binding
work done:

1. **Build it** (section 20), then **actually load it** in the
   interpreter - don't stop at "it compiles." Check which loader the
   project actually uses before assuming: `qjsm` has native ES-module
   `import` support and is what most of these projects' own scripts are
   shebanged with (`#!/usr/bin/env qjsm`); plain `qjs` needs `-m`/
   `--module` flags that mean something different (loading *library*
   modules, not running a script as a module) - don't mix the two up.
2. **Point the project's module-search mechanism at the fresh build
   output**, not a stale installed copy (`QUICKJS_MODULE_PATH=<build-dir>`
   in projects that support it). A stale-install shadowing a local build
   is a real, previously-hit trap in this exact project (a bare `import
   'stk'` silently loading `/usr/local`'s copy instead of the just-built
   one) - always confirm you're actually exercising the code you just
   changed, not a cached older `.so`.
   `QUICKJS_MODULE_PATH` is not enough for a module linked *into*
   `qjsm` (qjs-modules' `textcode`, `misc`, ...), nor for `lib/*.js`, which
   `qjsm` embeds at build time: those resolve before the path. Rebuild the
   `qjsm` target and run `build/<triplet>/qjsm`, and rebuild again after
   every `lib/*.js` edit.
3. **Watch for a `JSClassID` collision if two independently-built copies
   of the QuickJS core can coexist in one process** (one binary statically
   embeds its own QuickJS core while a dynamically-loaded `.so` links a
   separate `libquickjs.so`, or two different builds of the interpreter
   get mixed). Each copy hands out class IDs from its own independent
   counter starting at the same baseline, so two *unrelated* classes
   registered by the two copies can numerically collide - the later
   registration silently overwrites the earlier class's prototype/slot in
   the single shared `JSRuntime`, since `class_array` is runtime-global,
   not scoped per compiled copy of `quickjs.c`. Real, confirmed instance
   (`std-file-methods-broken-after-opencv-import` in `qjs-opencv`'s
   `BUGS`): `std.open(...)`'s returned object ended up with `opencv.Line`'s
   own prototype after both modules were imported in the same script. The
   *symptom* of this bug class is "object X has the wrong
   prototype/methods after importing unrelated native module Y" - that
   shape of bug is a strong signal to check `nm`/`ldd` on both binaries
   for which QuickJS core each one actually links, not to go looking for
   a logic error in either module's own C code.
4. **Smoke-test at minimum**: construct an instance, exercise every
   exported method/getter once, then drop all references and force a GC
   (`gc()`, if the runtime exposes it) so finalizers actually run. Do
   this at least once under a leak/memory-error checker (`-fsanitize=address`
   is normally trivial to add to a debug build) - a finalizer bug like the
   `cvptr` smart-pointer footgun (section 9) produces no visible symptom
   from plain JS and will not be caught by "did it crash," only by a
   tool that actually watches allocations.
   **Check a wrapped DSP/library class against its definition, not only "it produced samples"**: gain of a filter at
   two frequencies against the textbook formula, a convolution against the direct sum, a quadrature pair against its
   correlation. Of 22 newly bound SndObj classes, 8 (Pluck, Hilb, Balance, the four Butterworth filters, Convol) were silent or
   wrong upstream (an undefined `m_count--` in a noise source, a summed output, `0 * HUGE_VAL` = NaN, a misplaced
   coefficient, a doubled normalisation); a smoke test that only checks "finite output" passes most of them. Work around such a defect in a subclass of the library class that overrides the broken
   method (a header `<lib>-fixes.hpp`, one `BUGS` entry each), not in the vendored source.
   Run the test once under `valgrind -q --leak-check=no qjsm test.js` (about 5 minutes for 60 tests): it found
   one-past-the-end writes in library code the tests never noticed.
5. **When something hangs instead of crashing, reach for `qjsm-debugger`
   (or `qjs-debugger` under plain `qjs`) instead of guessing.** It's a
   gdb-style source debugger for QuickJS (`qjsm-debugger --help` for the
   full flag/command list; `qjsm-debugger --args script.js a b c` spawns
   the debuggee). Two gotchas that waste time if you don't know them
   going in, plus the technique that actually nails a hang to one line:
   - **`QUICKJS_MODULE_PATH` list separator**: the engine's own resolver
     (`quickjs-find-module.c`) accepts both `:` and `;` on Linux in
     principle, but an installed build can behave differently in
     practice - confirmed on one build where a `:`-joined multi-path
     value (e.g. `"$BUILD_DIR:/usr/local/lib/x86_64-linux-gnu/quickjs:/usr/local/lib/quickjs"`)
     broke module resolution outright (`could not load module 'timers'`,
     failing even for `qjsm-debugger` itself, since it's a `qjsm` script
     too), while the exact same paths joined with `;` resolved fine. A
     single path always works regardless of separator, which is why this
     type of bug hides during normal single-path development and only
     surfaces when you add your project's build dir to the default
     search path to run under a debugger. If a multi-path
     `QUICKJS_MODULE_PATH` produces a "could not load module" error for a
     *stdlib* module you never touched, try `;` before assuming a real
     resolver bug.
   - **The debuggee inherits `process.env` from the debugger's own
     invocation** when launched via `--args` (confirmed in
     `qjs-debugger.js`'s spawn call, `env: { ...process.env, ... }`) - so
     set `QUICKJS_MODULE_PATH` (and any other env the debuggee's own
     native modules need) on the `qjsm-debugger` command itself, not
     hoping to inject it some other way.
   - **Nailing a hang to an exact line**: `break FILE:LINE` at the last
     point you're confident executes, `run`, then `next` one line at a
     time (not `continue`) through the suspect region. Every line that
     returns promptly is cleared; the line where `next` itself never
     returns *is* the hang. Confirmed effective for a real hang in
     `qjs-opencv`'s vectorizer GUI this way - single-stepped through an
     entire event-loop iteration (window creation, `imshow`, `waitKey`)
     with each `next` returning in a couple seconds, proving none of
     those individual lines was the problem, before the real cause (a
     native property query that behaved differently under sustained
     real-time use than under manual single-stepping) was found.
   - **`Ctrl-C`/`SIGINT` to the *debugger process* interrupts the running
     debuggee and should print a stop location** - but only if the
     debuggee is actually executing JS bytecode at that moment. If it
     instead prints "(Press Ctrl-C again to quit)" and never reports a
     real stop no matter how long you wait or how many times you send
     the signal, that itself is a diagnostic result: the hang is inside a
     blocking native call (a syscall, a mutex, a native event-loop
     iteration) that the engine's bytecode-level interrupt check can
     never reach, not inside JS. Switch strategy at that point to
     bisecting with breakpoints/`next` across the suspect *native* call
     boundary (previous bullet) rather than continuing to wait on
     interrupt.
   - **Synthetic input (`xdotool key`/`click --window <id>`) is not a
     reliable way to reproduce a GUI/mouse-callback bug** - on at least
     one window manager, window-relative synthetic key/click events
     silently failed to reach a real GTK-backed HighGUI window (no
     breakpoint in the mouse callback ever fired, no visible effect)
     while the same window was fully interactive to real input, and
     `xdotool getwindowgeometry` + absolute-screen-coordinate
     `mousemove`/`click` (no `--window`) *did* work reliably, confirmed
     by screenshotting with `import -window <title> out.png` between
     steps and reading the image back. If synthetic input produces no
     effect at all (not even a wrong effect), suspect the input delivery
     method before suspecting the app; don't conclude a hang exists on
     the strength of synthetic input alone; a live user reproducing the
     bug while the debugger sits armed is more reliable evidence.
6. **Check for, and update, the project's own `BUGS` file.** Both
   `qjs-sound` and `qjs-opencv` maintain a plain-text, canonical-name-keyed
   `BUGS` file (format documented in each project's own `CLAUDE.md`) -
   binding work specifically tends to surface exactly the classes of bug
   covered in this skill (finalizer/ownership bugs, `argv` bounds bugs,
   API-shape mismatches against other bindings). Log anything discovered
   that isn't the thing currently being fixed rather than fixing it
   inline without asking, and check whether anything surfaced during this
   session's own work (a warning, a crash, something that "shouldn't
   happen but did") already got logged before finishing.
