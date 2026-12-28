# CMake layout across qjs-* projects

Part of the `quickjs-native-bindings` skill (§24). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 24. CMake project structure across the qjs-* monorepo

> **Shared cmake layer** (FindQuickJS, BuildQuickJS/`-DBUILD_QUICKJS`, QuickJSModule, qjsm.cmake):
> canonical files in `cmake/`, reference in [`cmake.md`](cmake.md), drift tool
> `scripts/cmake-sync.sh status`. Read it before editing any of those files in any qjs-* project.
> **Rule: quickjs + qjs-* nesting is 1 level deep, never 2.** A quickjs built by `BUILD_QUICKJS`
> inside a qjs-* project builds no qjs-* project (`-DMODULE_<X>=OFF` for all of them).

Every `qjs-*` project (`qjs-modules`, `qjs-glfw`, `qjs-imgui`, `qjs-lws`,
`qjs-net`, `qjs-ffi`, `qjs-nanovg`, `qjs-sound`, `qjs-rgfw`, `qjs-debugger`,
...) keeps a `cmake/` directory built from the same handful of
conventionally-named files. **This is a real, load-bearing convention, not
just a naming coincidence** - a project's own `CMakeLists.txt` stays short
by `include()`-ing these, and the *names* (not the file contents) are what
lets `-DBUILD_SHARED_MODULES=...` and friends propagate unchanged through
`add_subdirectory()` across the whole monorepo (section 21). Know the
shape before adding new CMake code to any one of these projects:

| File | Holds | Don't put here |
|---|---|---|
| `cmake/functions.cmake` | Generic, QuickJS-agnostic CMake utility functions/macros with no coupling to modules or vendored libraries: string/list helpers (`BASENAME`, `DIRNAME`, `CONTAINS`, `ADD_UNIQUE`, `ADDPREFIX`/`ADDSUFFIX`), `check_function_exists`/`check_include_file` wrappers (`CHECK_FUNCTION_DEF`, `CHECK_INCLUDE_DEF`), `try_compile`/`try_run` helpers (`TRY_CODE`, `RUN_CODE`, `CHECK_EXTERNAL`), `SYMLINK`, `RPATH_APPEND`. If it would make sense unchanged in a project that had nothing to do with QuickJS, it belongs here. | Anything referencing `qjs-<name>` targets, `JS_INIT_MODULE`, `BUILD_SHARED_MODULES`, or a specific third-party library by name. |
| `cmake/QuickJSModule.cmake` | Everything about building/registering a *QuickJS module specifically*: `quickjs_module_options()` (section 21), `make_module()`/`compile_module()`/`module_path()`, `JS_INIT_MODULE`/`JS_SHARED_LIBRARY` wiring, the `quickjs-<name>.module.cmake` sidecar-export convention. | A specific vendored/system library's discovery or build logic - that's a `Find*`/`Build*` file's job even if the only thing that ever calls it is a module target. |
| `cmake/FindQuickJS.cmake` | Locating the QuickJS engine itself to build/link against: headers, `libquickjs`, `qjsc` (bytecode compiler), `qjs` shell, and - where relevant, e.g. `qjs-lws` - a sibling-built `qjsm` binary. One file, not `Find*`-per-project, since every `qjs-*` project needs the exact same thing here. | Anything about a project's *own* modules - that's `QuickJSModule.cmake`. |
| `cmake/UseMultiArch.cmake` | Multi-arch/cross-compile `CMAKE_INSTALL_LIBDIR`/`CMAKE_ARCH_LIBDIR` detection (`cc -dumpmachine`-based). Generic across every project that installs anything, kept as its own file (not folded into `functions.cmake`) purely because it's large enough and single-purpose enough to read on its own. | — |
| `cmake/check-flags.cmake` | Compiler-flag detection/application (`check_flag`, `check_flags`, `NOWARN_FLAG`, `ADD_NOWARN_FLAGS`). Same "own file for a self-contained concern" reasoning as `UseMultiArch.cmake`. | — |
| `cmake/Find<Library>.cmake` + `cmake/Build<Library>.cmake` | One pair per wrapped third-party library (section 22): `Find*` picks system-vs-vendored and exposes `<LIB>_INCLUDE_DIRS`/`<LIB>_LIBRARIES`; `Build*` builds the vendored copy from `third_party/<lib>`. Library-specific by construction - never shared across libraries even when two `Build*.cmake` files end up structurally similar (see the dual-PIC pattern below). | — |

**The test for "does this belong in a shared file" - use the user's own
rule, verbatim**: a pattern earns extraction out of a project's own
`CMakeLists.txt` into one of the files above when it (a) already appears,
inline, in **at least two** `qjs-*` projects' top-level `CMakeLists.txt`,
or (b) is generically useful to **every** `qjs-*` project even if only one
currently has a clean implementation of it (a compiler-flag-detection
idiom, a way of discovering cross-compilers, locating the QuickJS engine
to build against, ...). Then classify by the table above: QuickJS-module-
build-specific → `QuickJSModule.cmake`; third-party-library-specific →
that library's own `Find*`/`Build*.cmake`; everything else → `functions.cmake`.

**These files are a convention, not a shared library - they drift, and
drift is the normal state, not a bug to panic over.** There's no symlink,
no git submodule, no build-time fetch tying one project's `cmake/foo.cmake`
to another's; each copy is independent, hand-maintained, and only ever
updated when someone happens to be working in that particular project.
Concretely, as surveyed across the monorepo in 2026-09:
- `cmake/BuildLibwebsockets.cmake` in `qjs-lws` gained a dual PIC/non-PIC
  build split (section 22's "vendored dependency is `ExternalProject_Add`-
  built" case) that `qjs-net`'s copy - older, single-PIC-build - never
  received. Confirmed by literally diffing the two: `qjs-net`'s is the
  direct predecessor `qjs-lws`'s evolved from, not an independent design.
- `cmake/FindQuickJS.cmake` in `qjs-lws` detects a sibling-built `qjsm`
  binary in addition to `qjs`; every other project's copy doesn't, because
  nothing else has needed it yet.
- `cmake/QuickJSModule.cmake`'s `quickjs_module_options()` macro (section
  21) exists in `qjs-modules`/`qjs-glfw`/`qjs-imgui`/`qjs-lws` but not
  `qjs-net`/`qjs-sound` (bare bespoke `option()` calls instead) or
  `qjs-ffi`/`qjs-rgfw`/`qjs-nanovg` (no file, or a stub) - a real
  functional gap in the latter group, not merely cosmetic.
- A `module_path(NAME OUTVAR)` helper (centralizing the precompiled-JS-
  module output path, e.g. `${CMAKE_BINARY_DIR}/modules/<name>.c`, instead
  of reconstructing that string at every `compile_module()` call site)
  existed only in `qjs-lws/cmake/QuickJSModule.cmake` until adopted into
  `qjs-modules/cmake/QuickJSModule.cmake` the same day this section was
  written, replacing three separate hand-written copies of that path in
  `qjs-modules/CMakeLists.txt`.

**Before trusting a claim that one project's copy is "missing" something
a sibling has - diff it yourself.** A comparative survey across all ten
`qjs-*` projects' `cmake/` directories, done specifically to write this
section, reported that `qjs-modules/cmake/functions.cmake` was missing
`VAR2DEFINE`/`RUN_CODE`/`LIBNAME` relative to its siblings - concrete-
sounding, cited line numbers, and *wrong*: a direct `diff` against
`qjs-glfw/cmake/functions.cmake` (mirrored losslessly across `qjs-imgui`/
`qjs-nanovg` too) showed the two files are functionally byte-for-byte
identical, differing only in comment style (`##`/`#`) and line-wrapping,
almost certainly from one project having been run through a `cmake-format`
pass (`qjs-modules` has a checked-in `.cmake-format` config; several
siblings don't) and the other not. The lesson isn't "don't survey" - it's
**verify a specific, actionable finding with your own `diff`/`grep` before
editing anything on the strength of it**, exactly as the top-level "no
assumptions in direct answers" discipline already demands elsewhere; a
plausible-sounding line-cited claim is still a claim.

**A same-named macro defined in two different included files is a real,
if usually harmless, footgun - grep before adding one.** CMake
function/macro names are case-insensitive and last-definition-wins with no
redefinition warning. `qjs-modules` has both `functions.cmake` and
`check-flags.cmake` defining `check_flag()`, and includes `functions.cmake`
twice (once before `check-flags.cmake`, once after) - so which file's
`check_flag()` is actually live depends on include order at each call
site. Harmless there only because both copies happen to behave
identically; it would not be harmless if they ever diverged. Before adding
a macro/function to any `cmake/*.cmake` file, `grep -rn 'macro(<name>\|function(<name>'` across the project's whole `cmake/` directory first.
