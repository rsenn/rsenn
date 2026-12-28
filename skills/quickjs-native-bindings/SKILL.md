---
name: quickjs-native-bindings
description: Writing native C/C++ bindings for QuickJS (wrapping a C or C++ library as a loadable QuickJS module). Use whenever creating or modifying a `quickjs-*.c`/`.cpp` binding file, planning/designing a new binding's JS API surface, adding a class/constructor/method/getter to an existing binding, wrapping a C++ class hierarchy, exposing an enum/flag surface, bridging a C callback into JS, or writing an async/Promise-returning native function for QuickJS. Also covers maintaining the synchronized cmake files across qjs-* projects (FindQuickJS, BuildQuickJS/BUILD_QUICKJS, QuickJSModule, qjsm.cmake).
---

# QuickJS native C/C++ bindings

This is a global skill, not tied to one project. It applies to any
`quickjs-*.c`/`.cpp` file (or a from-scratch new one) in any project built
against QuickJS's C API (`quickjs.h`).

It was compiled by reading the official QuickJS examples
(`examples/fib.c`, `examples/point.c`, `tests/bjson.c`) plus five real
binding codebases: `qjs-nanovg` (clean, broad reference), `qjs-opencv`
(C++ inheritance via type erasure), `qjs-sound`'s own `quickjs-stk.cpp`
and `quickjs-labsound.cpp` (two different, deliberate answers to wrapping
a C++ class hierarchy), `qjs-imgui`, `qjs-glfw`, `qjs-rgfw`, `qjs-lws`,
`qjs-ffi`, and `qjs-net`. File:line citations below point at those trees
as a starting point for deeper examples; they may drift as those repos
change, but the patterns are stable.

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

- put the fact in the section it belongs to (the index below says which file);
  add a section only if none fits, and give it the next free number and a row
- keep this file under 30000 characters (phalanx `load_skill` cuts there): only
  what every binding task needs stays here, everything else goes in a topic file
- state the current rule and its reason in a few lines; no session history
- verify before writing (run it, `diff` it, `grep` it); never record a guess
- prefer one precise line over a paragraph; merge duplicates instead of appending
- comments follow the `comment-style` skill; code style follows the rules already in this file
- code style: **No braces around a one-statement body** of `if`/`else`/`for`/`while`: `if(remainder)` newline `remainder++;` and `while(cond && (0x03 & j))` newline `out[j++] = c;`. Braces only for two or more statements (or to disambiguate a dangling `else`).
- code style: Initialize a variable in its declaration when the value is known there; do not declare it and assign it on a later line. When declaration and first assignment cannot be adjacent and the variable is only tested, fold the assignment into the test, as long as readability holds and the line stays reasonably short (a short right-hand side and a simple comparison). A blank line separates the declarations from the statements that follow.
- code style: Group declarations of the same base type at one scope into one declaration; pointers to that type join it with their own asterisks. Order within the line: names without an initializer first, then initialized ones from the simplest initializer to the most complex; a variable another initializer depends on comes before its dependant. Keep an initialized variable on its own line when the initializer is a call or expression that does not fit comfortably, when it has side effects whose order matters, when the line would pass about 80 columns, or when the group would hold more than about four names. Never merge types that differ in indirection depth or qualifiers (const, volatile) just to save a line.
- the skill dir is a symlink into the `rsenn` repo; leave committing that
  repo to the user, and mention in your reply what you changed here

## Tools

Tools: see `tool-registry/skill-uses.yaml` key `quickjs-native-bindings`; run them via
`tool-registry/scripts/qtool`. Facts per tool live in `tool-registry/tools.yaml`. Useful here:

- designing the JS API: `qtool extract-c -l -p '^<lib>_' <include>` for the surface and
  `qtool qjs-ffi-genbindings --emit-ir=ir.json -I <inc> <hdr>` for compiler-true types, enums and struct sizes;
  `qjs-ffi-genbindings ... -o proto.js` gives a throwaway FFI prototype to try the API from JS before writing C
- struct wrappers: `qjs-ffi-genstructs --format=c ir.json` emits layout asserts to compile into the binding tests
- parity with a reference API: `qjs-ffi-describe.sh -d qjsm,node --flat <mod>`, and `--dts <mod>` for declarations
- a callback or finalizer misbehaving at the JS boundary: `qjsm-debugger --args test.js`

## Index: read the file before you start on its topic

This file holds only what every binding task needs. The other sections are
in files next to it: **when your task matches a row, read that whole file**
before editing. `§N` / "section N" anywhere in this skill means the section
with that number, in the file this table names.

| When you are | Sections | Read |
|---|---|---|
| designing an API, or changing an existing one | §0 | below |
| reading `argv` | §2 | below |
| creating or storing a `JSValue` | §4 | below |
| naming anything; writing a comment | §17, Comments | below |
| adding any class | §23 | below |
| starting a module; adding a class, constructor, finalizer, accessor or struct wrapper; static state, `os.Worker` | §1, §3, §5, §6 | [module-class.md](module-class.md) |
| taking or returning an `ArrayBuffer`/typed array; conversion code outgrows the binding file (`utils.[ch]`) | §7, §8 | [buffers-utils.md](buffers-utils.md) |
| wrapping a C++ class hierarchy, virtual bases or smart pointers | §9 | [cpp-classes.md](cpp-classes.md) |
| live/computed/indexed properties; exporting enums, flags or constants | §10, §11 | [properties-enums.md](properties-enums.md) |
| a C callback calls JS; audio/realtime threads; returning a Promise; JS closure as C function pointer; non-trivial finalizers | §12, §13, §14, §15, §16 | [callbacks-async.md](callbacks-async.md) |
| writing docs or tests; before reporting a binding as working; run-time data files | §18, §19 | [docs-verify.md](docs-verify.md) |
| compiling the `.so`; building one module shared and static | §20, §21 | [build.md](build.md) |
| wiring a vendored or system C/C++ library into the build; patching it | §22 | [cmake-vendored.md](cmake-vendored.md) |
| editing or syncing the shared cmake files; `BUILD_QUICKJS`; setting up a new qjs-* project | §24 | [cmake-monorepo.md](cmake-monorepo.md) |
| making a module build against quickjs-ng too, loading it into another host, or running it on another engine | §25, §26 | [engines.md](engines.md) |
| looking for the source tree a pattern came from | - | [references.md](references.md) |
| using or extending the binding helper functions | - | [helpers.md](helpers.md) |
| keeping per-runtime or per-context state | §3 | [per-runtime.md](per-runtime.md) |
| looking up the canonical cmake files | §21, §24 | [cmake.md](cmake.md) |

## 0. Before designing anything: survey existing bindings of the same library

**Don't invent a JS API for a C/C++ library from scratch. Someone has
almost certainly bound it before, in some language, and independent
bindings that converge on the same shape are strong evidence for what
the "natural" JS API should look like too.** Do this survey step before
proposing an API for a *new* binding, and before implementing one, not
after.

**Where to look**: search broadly, not just JS-ecosystem sites, since
even a non-JS binding's naming/argument-shape/error-handling choices are
useful signal. In rough order of how directly they transfer to a JS
design (a binding in a dynamically-typed, GC'd, exception-based language
transfers more directly than one in a language with a very different
type/memory/error model, but check several regardless of language):
- **npm/JSR** (JS/TS, most directly transferable, check first if present)
- **PyPI** (Python: exceptions, GC, duck typing, closest cousin to JS
  semantics among the rest of this list)
- **crates.io** (Rust), **RubyGems** (Ruby), **Hex.pm** (Elixir/Erlang)
- **pkg.go.dev** (Go), **Hackage** (Haskell), **CPAN** (Perl), **Maven**
  (Java/Kotlin), **NuGet** (.NET)
- Also worth checking: the library's own official/reference bindings if
  it ships any (e.g. a C library with an "official" Python or Lua
  wrapper in-tree), and any widely-used wrapper-of-a-wrapper (like
  `pygame.midi`, which wraps PortMidi specifically rather than being a
  general audio/MIDI library, but is a real, heavily-used binding worth
  checking on its own merits).

**Survey at least 2-3 independent bindings before finalizing anything.**
One binding's choices could be idiosyncratic; agreement across several,
written independently, in different languages, is the actual signal.
Pull out, for each:
- Function/method/class naming (verbatim, not paraphrased)
- How resources are opened/closed (constructor vs static factory vs
  separate open-functions-per-mode, e.g. an input/output split)
- How errors surface (exceptions vs error codes/tuples vs `Result`-style
  return values) and what info they carry
- How compound/packed native data is represented (decoded fields vs a
  single packed value, nested vs flat)
- Argument shapes for anything with more than one reasonable JS calling
  convention (three loose args vs one options object, buffer+offset+
  length vs a single view, positional vs named)

**Worked example, from this exact process (PortMidi)**: before settling
on `PortMidiStream`'s API, four independent bindings were surveyed - Go
(`github.com/markbates/portmidi`), Elixir (`hex/portmidi`), Haskell
(`Sound.PortMidi`), and Python (`pyPortMidi`, plus `pygame.midi` as a
second Python data point). All four independently agreed on two things
that had been open questions: **events are decoded** (`{status, data1,
data2, timestamp}`-shaped, not a packed 32-bit value) even though
PortMidi's own C struct packs them, and **opening splits into
input/output-specific constructs** (separate `NewInputStream`/
`NewOutputStream`, `openInput`/`openOutput`, or separate `Input`/
`Output` classes) rather than one constructor with a direction flag.
That convergence is what the final `PortMidiStream.openInput()`/
`.openOutput()` design and decoded-event shape were built on, not a
guess or a single reference implementation.

**Present findings before implementing, and let convention win over
invented vocabulary** unless there's a concrete reason specific to this
project to diverge (an existing local naming convention already
established in sibling `quickjs-*.c` files in the same codebase takes
priority over an external binding's naming when the two genuinely
conflict - match the codebase you're actually adding to first, external
convention second).

**For an *existing* QuickJS binding already in the codebase: never
silently rewrite its API to match what other-language bindings do.**
Surveying other bindings against an *existing* API can surface real
mismatches (a method named differently than every other binding, an
error style that diverges from convention, a resource-lifetime shape
nothing else uses) - when that happens, **offer** the finding and the
specific change to the user and ask before touching anything. The
existing shape may be a deliberate, already-considered divergence, or
changing it may break real consumers already written against it; that's
the user's call to make, not something to "fix" proactively.

## 2. `argc`/`argv` bounds safety

**Never read `argv[i]` for `i >= argc`.** A JS call site is free to pass
fewer arguments than a function's declared arity, and relying on the
engine having "padded" `argv[]` with extra `undefined` slots up to that
declared length is relying on an implementation detail, not a guarantee
in `quickjs.h`'s own contract. Always guard every optional-argument read
with an explicit `argc >` check, the same way every example in this
skill already does (`if (argc > 1) JS_ToInt32(ctx, &y, argv[1]);`) -
never assume, never skip the check "because it's usually padded."

**This is not a hypothetical.** A real, confirmed memory-corruption bug
was found in `qjs-opencv`'s `minMaxLoc` binding (`js_cv.cpp`, filed as
`minmaxloc-argv-out-of-bounds-read` in that project's `BUGS`), which
supported 4 optional trailing callback arguments by unconditionally
reading `argv[1]` through `argv[4]` with no `argc` bound check at all:

```c
for (size_t i = 0; i < 4; i++)
  if (js_is_function(ctx, argv[i + 1]))
    JS_Call(ctx, argv[i + 1], JS_NULL, 1, &results[i]);
```

Every ordinary call site (`cv.minMaxLoc(dst)`, `argc == 1`) read past
the end of the real `argv[]` array, interpreting whatever bytes happened
to follow as a `JSValue` and potentially dereferencing them as a heap
object pointer inside `JS_IsFunction`. This is memory corruption, not
merely a wrong-value bug - it crashed with a `SIGSEGV` deep inside a
later, *unrelated* call, not at the read's own call site, which is what
made it hard to trace back. The fix is mechanical: guard each read with
`argc > int(i) + 1` before touching `argv[i + 1]`.

**A wrapped C++ function that does no input validation is the binding's job to guard.** OpenCV contrib code
(`alphamat::infoFlow`, parts of `photo`) segfaults on a wrong `Mat` type, depth or size instead of throwing
`cv::Exception`. Check type/channels/size in the binding before the call and throw `TypeError`/`RangeError`; a
`try { } catch(const cv::Exception&)` does not help. Test the bad-input case too: it shows up as a silent test-run
exit 139, not a failure line.

**A wrapped C++ library's own precondition aborts the whole process.** This toolchain builds with libstdc++
assertions on: `smf::MidiFile::write()` on a track without events calls `back()` on an empty `std::vector`,
and `qjsm` dies with `Assertion '!this->empty()' failed` instead of throwing. Where the library's source shows
such a precondition (a `back()`, `front()`, `[i]` on a list that can be empty), establish it in the binding
(add the missing end-of-track event, or throw a `RangeError`) before the call.

## 4. `JSValue` ownership cheat-sheet

The single most common source of leaks/use-after-free/double-free across
every binding surveyed (including two real bugs already cited in this
skill: the `cvptr` smart-pointer finalizer footgun in section 9, and the
GLFW `this_val` reference-cycle leak in section 12). Every `JSValue` is
either **borrowed** (you don't own a reference, never free it, dup it
before storing it anywhere) or **owned** (you hold a +1 reference, you
must eventually free it exactly once, whether by `JS_FreeValue`, by
returning it, or by handing ownership to something else that will free
it). Know which one you're holding at all times:

| You have a `JSValue` from... | Ownership | What to do with it |
|---|---|---|
| `argv[i]`, `this_val`, `new_target` (function arguments) | **borrowed** | Never `JS_FreeValue` it. `JS_DupValue(ctx, v)` before storing it anywhere that outlives the current call. |
| `JS_GetPropertyStr`/`JS_GetProperty`/`JS_GetPropertyUint32` | **owned** (+1) | `JS_FreeValue` when done reading it, unless you're returning it or storing it (still owned, no extra dup needed). |
| `JS_NewXxx` (`JS_NewObject`, `JS_NewInt32`, `JS_NewString`, `JS_NewArray`, ...) | **owned** (+1) | Same as above. |
| `JS_NewPromiseCapability`'s `resolving_funcs[2]` | **owned** (+1 each) | Free both, unconditionally, in whichever of resolve/reject actually runs (section 14). |
| `JS_DupValue(ctx, v)` | **owned** (+1), independent of `v`'s own reference | Pairs with exactly one later `JS_FreeValue`. |
| A `JSCFunction`'s own return value | ownership transfers to the caller (the engine) | Return an owned value, `JS_UNDEFINED`, or `JS_EXCEPTION` - never a borrowed value without duping it first. |
| A value stashed in a struct/global for later use (a callback, a cached prototype) | must become **owned** at the moment of storing | `JS_DupValue` at store time if it arrived borrowed; free it in the finalizer, or the owning object's explicit teardown path, whichever actually runs. |

**Two habits that catch most mistakes:**
- On every `goto fail`/early-return error path, free everything acquired
  *so far* in that function - an error path is exactly where a dup or
  malloc is easiest to forget to unwind (see the `goto fail` pattern in
  section 3).
- `JS_FreeValue(ctx, JS_UNDEFINED)`/`JS_FreeValue(ctx, JS_NULL)` are
  always safe no-ops, so a defensive free never has to be conditioned on
  "did I actually get a real value here" - but freeing the *same* real
  owned reference twice (double-free) or never freeing one you own (leak)
  are both real bugs; there's no such thing as a harmless extra free of
  a value you don't actually own.

## 17. Naming conventions (consistent across every binding surveyed)

- File names: `quickjs-<lib>.c`/`.cpp`, or a `<lib>js-module.c` +
  `<lib>js-utils.c` split when generic marshalling helpers are large
  enough to be reused across many entry points.
- C identifiers: prefix everything file-scope with the module's own short
  tag (`nvgjs_`, `js_stk`, `js_pa`, ...), this avoids collisions with the
  wrapped library's own C API, which the binding calls directly and sits
  right next to.
- JS-facing names mirror the underlying library's own names as closely
  as possible (`Context.RoundedRectVarying` <-> `nvgRoundedRectVarying`,
  `nvg.ANTIALIAS` <-> `NVG_ANTIALIAS`); minimize invented vocabulary.
- Magic-value enums: `SCREAMING_SNAKE_CASE`, `<SCOPE>_<VARIANT>`
  (`TRANSFORM_TRANSLATE`, `INSTANCE_BIQUAD`).
- Struct-by-value conversion helpers (section 6/8): name them
  `js_<typename>_wrap` (native struct/value -> JS object, e.g.
  `js_padeviceinfo_wrap(ctx, proto, PaDeviceInfo)`) and
  `js_<typename>_fromobj` (JS object -> native struct, e.g.
  `js_pastreamparameters_fromobj(ctx, JSValueConst obj, PaStreamParameters *out)`),
  keyed off the **type being produced**, not the caller/class doing the
  producing, and not a generic verb like `get`. This keeps the two
  directions of the same conversion visibly paired at a glance
  (`_wrap`/`_fromobj` on the same `js_<typename>_` prefix) instead of one
  named after its source (`js_pastream_get_streamparameters`, which reads
  like a `PaStream` method) and the other after its destination.
  **Independently confirmed in `qjs-lws/lws-context.c`**, which already
  uses `_fromobj` for exactly this JS-object-to-native-struct direction
  (`retry_bo_fromobj`, `client_connect_info_fromobj`,
  `tls_connect_info_fromobj`, `lwsjs_context_creation_info_fromobj`)
  alongside its own `_wrap` (`lwsjs_socket_wrap`) - two codebases
  converging on the same suffix independently is the real signal, not
  just a naming preference from one rename.
- `JSClassID` globals: `js_<lib>_<class>_class_id`, one static per class
  (or per hierarchy level, see section 9).
- Headers that only a C native module includes and that are not the
  project's public API get no `#ifdef __cplusplus` / `extern "C"` guards.
  The guards belong on headers a C++ consumer may include (the project's
  public API); on internal ones they are noise and promise a C++ use that
  does not exist. If a header later becomes public, add the guards then.

## Comments

Every comment follows the `comment-style` skill; load it and print the
ruleset of the context you are writing in (`comment-style/scripts/rules-for`):

| What you write | Context |
|---|---|
| top of a `.c` file (banner) | `C \| quickjs \| file` |
| struct member | `C \| quickjs \| member` |
| internal helper (error contract) | `C \| quickjs \| prototype` |
| function, class or object visible to JS | `C \| quickjs \| js-facing` |
| conversion switch, accessor list, export list | `C \| quickjs \| table` |
| inside a function body | `C \| quickjs \| implementation` |

The project's own `CLAUDE.md` wins where it differs, as in section 0.

## 23. Every class needs a `Symbol.toStringTag`

`quickjs/examples/point.c` doesn't set one, but every real binding
surveyed does, on every class, without exception - `Point`'s omission is
a minimal-example simplification to skip, not a pattern to copy. Add one
`JS_PROP_STRING_DEF` entry to each class's proto function-list table:

```c
static const JSCFunctionListEntry js_point_proto_funcs[] = {
  JS_CGETSET_MAGIC_DEF("x", js_point_get_xy, js_point_set_xy, 0),
  JS_CGETSET_MAGIC_DEF("y", js_point_get_xy, js_point_set_xy, 1),
  JS_CFUNC_DEF("norm", 0, js_point_norm),
  JS_PROP_STRING_DEF("[Symbol.toStringTag]", "Point", JS_PROP_CONFIGURABLE),
};
```

This is what makes `Object.prototype.toString.call(new Point(1,2))`
report `"[object Point]"` instead of the useless generic `"[object
Object]"` every plain/exotic-less object without a proto chain to a
built-in otherwise gets - and, more practically day to day, it's what a
REPL, `console.log`, or a debugger's object inspector actually displays
for an instance, so a class without it is much harder to identify at a
glance while debugging. `JS_PROP_CONFIGURABLE` (not `JS_PROP_ENUMERABLE`)
matches the spec's own `Symbol.toStringTag` properties (e.g.
`Map.prototype[Symbol.toStringTag]`): present via inspection/`for...in`
opt-out but not accidentally enumerated. Confirmed at scale, not just as
an occasional convention: `qjs-nanovg` (`nvgColor`, `nvgTransform`,
`nvgPaint`, `NVGcontext`, `NVGLUframebuffer`), `qjs-sound`
(`quickjs-stk.cpp`'s `Stk`/`StkFrames`/`Generator`/..., this skill's own
`quickjs-portmidi.c`'s `PmDeviceInfo`/`PmDevices`/`PortMidiStream`), and
across dozens of classes throughout `qjs-opencv` (`js_mat.cpp`,
`js_point.cpp`, `js_rect.cpp`, `js_dnn.cpp`, ...). Add it to every class
you write, including the lightweight struct-by-value/proto-splice
variants from section 6, not just opaque-pointer classes.
