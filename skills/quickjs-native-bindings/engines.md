# quickjs-ng and other engines

Part of the `quickjs-native-bindings` skill (§25, §26). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 25. quickjs-ng: one source for both engines

quickjs-ng (github.com/quickjs-ng/quickjs, checked at v0.18.0-50) is a supported second engine of the qjs-* stack. Write
for both with `#include <quickjs-compat.h>` (canonical in `cmake/`, synced by `cmake-sync.sh`, header comment holds the
table) instead of `<quickjs.h>`; `QUICKJS_NG` is defined by it on ng. Call-site rules:

- **Write the superset form**, the macro drops what the other engine lacks: `JS_NewClassID(JS_GetRuntime(ctx), &id)`
  (ng needs the runtime for its counter; vanilla macro drops it), `JS_IsArray(ctx, v)`/`JS_IsError(ctx, v)`/`JS_IsBigInt(ctx, v)`
  (vanilla form; ng drops `ctx`). A function-like macro named like its function does not recurse.
- **Keep the vanilla form, static inline helpers adapt**: `JS_NewArrayBuffer(ctx, buf, len, free_func, opaque, shared)`
  (ng takes a realloc function plus `max_len`; the free function is boxed, the buffer cannot grow, transfer to a larger
  size fails), `JS_WriteObject2(..., &tab, &tab_len)` (ng: `JSSABTab*`), `JS_LoadModule(ctx, base, file)` (ng adds an
  `attributes` value), `JS_SetInterruptHandler(rt, cb, opaque)` with `cb(JSRuntime*, void*)` (ng calls the handler with
  the context; one small box stays allocated per call, set the handler once per runtime).
- **Not a macro job, write it correctly by hand**: callback typedefs that return `bool` on ng (the exotic methods and
  `JSModuleLoaderFunc` still return `int`, checked; recheck with GCC 14+, `-Wincompatible-pointer-types` is an error),
  `JS_SetOpaque` returns `int` on ng (ignore it), `js_std_loop` returns `int`, `BOOL`/`JS_BOOL` (compat typedefs `int`).
- **Reference counts are not readable on ng** (checked at 0.18.0-50): `JSRefCountHeader` is not in its `quickjs.h`, the count
  sits in the allocator header before the object and `JS_DupValue`/`JS_FreeValue` are functions. Code that reads
  `->ref_count` (qjs-sound labsound sweep) needs an `#ifdef QUICKJS_NG` fallback.
- **A C++ file must not include ng's `cutils.h`** (invalid `void*` conversions): wrap `#include <cutils.h>` in
  `#ifndef QUICKJS_NG` (the compat header gives `BOOL`, `TRUE`, `FALSE`, `countof`).
- **Strict equality**: `JS_StrictEq(ctx, a, b)` on vanilla, `JS_IsStrictEqual(ctx, a, b)` on ng, and the compat header has
  no shim for it: a file that needs it carries its own `#ifdef QUICKJS_NG` macro (qjs-modules quickjs-textcode.c `cells_strict_eq`;
  not compiled against ng yet).
- Unchanged, no shim: `JS_TAG_*` (but not `JSRefCountHeader`, see above),
  `JS_NewCModule`, `JS_ToCStringLen2`, `JS_GetTypedArrayBuffer`, `JS_NewTypedArray`, `JS_Eval`, `JS_Call`,
  `JS_ReadObject`/`JS_WriteObject`, class and exotic structs, `JS_SetModuleLoaderFunc`, `JS_PROP_*_DEF`.
- **Absent on ng** (fork features; guard with `#ifndef QUICKJS_NG` and give ng a real replacement): `quickjs-debugger.h`
  and `-d`, `JS_SetStripInfo`, `JS_PrintValue*`, `js_realloc2`, `JS_GetModuleStatus`, `JS_IsModuleAsync` (the compat
  header provides `JS_GetPropertyInternal`/`JS_SetPropertyInternal` as helpers: receiver via `Reflect.get`, the set
  variant ignores receiver and flags and always throws on failure), `quickjs-find-module.c` and the `QUICKJS_MODULE_PATH` search (ng has
  `JS_SetModuleLoaderFunc2` with attributes), `quickjs-config.h`. ng only: `JS_NewCFunction3`, `JS_NewCClosure`,
  `JS_NewUint8Array*`, `JS_IsPromise/IsMap/IsSet/IsDate/IsProxy`, `JS_GetLength/SetLength`, `JS_GetVersion`,
  `QJS_VERSION_*`, `js_calloc`.
- **ng's `cutils.h`** has no `BOOL`, `pstrcpy`, `unicode_to_utf8`/`unicode_from_utf8` (it has `js__pstrcpy`, `js__strstart`,
  mutex/cond/thread wrappers, `dbuf_default_realloc`, `utf8_decode`/`utf8_encode`); the compat header supplies `BOOL`, `TRUE`,
  `FALSE`, the two unicode functions and, when ng's `cutils.h` is on the include path, `pstrcpy`/`pstrcat`/`strstart`.
- **Engine layout**: library `libqjs` (not `libquickjs`), std/os in `libqjs-libc.a` (linked into its `qjs`, not
  shared), `qjs` links `libqjs.so` dynamically (no second engine copy, so no JSClassID collision with a module `.so` that
  links it too). `cmake --install` installs only `quickjs.h`, `libqjs`, `qjs`, `qjsc` and `lib/cmake/qjs/qjsConfig.cmake`:
  no `quickjs-libc.h`, `cutils.h`, `libqjs-libc.a` or `.pc`. A binding that calls `js_std_*` or uses `DynBuf` needs the
  source/build tree (`-DBUILD_QUICKJS=ON -DQUICKJS_SOURCES_ROOT=~/Sources/quickjs-ng`), not an installed ng.
  Termux has a `quickjs-ng` package (version not checked).
- **cmake**: `FindQuickJS` reads `QJS_VERSION_MAJOR` from the found `quickjs.h` and sets `QUICKJS_NG`, `QUICKJS_ENGINE`,
  `QUICKJS_VERSION`, `QUICKJS_LIBRARY_NAME`, `QUICKJS_LIBC_LIBRARY`, and adds the dir of `quickjs-compat.h` to the include
  path; `BuildQuickJS` takes `-DQUICKJS_ENGINE=ng` to clone quickjs-ng (a `QUICKJS_SOURCES_ROOT` or parent tree is used as
  it is). See [`cmake.md`](cmake.md).
- **Deferred**: an ABI adapter (an ng that loads unmodified vanilla `.so`): same-named symbols with other signatures
  cannot coexist in one process, `bool` vs `int` returns differ in the ABI, `JS_NewClassID` cannot find its runtime.
  Modules are built per engine.
- **More helpers the compat header supplies for ng**: `JS_CB_BOOL` (type of a boolean parameter of an engine callback,
  `bool` on ng and `int` on vanilla; a `JSHostPromiseRejectionTracker` declared with `BOOL` is an incompatible pointer
  type), `JS_IsUncatchableError(ctx, v)` (ng declares it with one argument, never redeclare it), `JS_ToInt64Clamp`
  (static inline; delete the project's own declaration under `#ifndef QUICKJS_NG`), `CONFIG_VERSION` (from
  `QJS_VERSION_*`), `has_suffix`, `countof`.
- **libqjs does not export** `js_std_*`/`js_os_*` (in `libqjs-libc.a`, linked into `qjs`; a module `.so` that calls them
  fails at import with `undefined symbol: js_std_loop`) nor `lre_*` (libregexp). FindQuickJS appends `libqjs-libc.a` to
  the list `QUICKJS_LIBRARY` on ng (build tree only). For `lre_compile`/`lre_exec` compile ng's `libregexp.c` and
  `libunicode.c` into the module and supply `lre_realloc`, `lre_check_stack_overflow`, `lre_check_timeout`,
  `lre_hash_key` (qjs-modules `src/ng-regexp.c`).
- **Tool differences**: ng's `qjsc` has no `-v` and no `-c` (a plain run writes the bytecode array; `-e` adds `main()`),
  `qjsm.cmake` uses `QJSC_BYTECODE_OPTIONS`; ng has no `-T` trace allocator (`JSMallocState`, `JS_NewRuntime2` with the
  fork's `JSMallocFunctions`), no `quickjs-config.h`, no `JS_SetStripInfo`.
- **A host that embeds ng statically** (txiki.js) exports no `JS_*`: `JS_EXTERN` is empty without
  `BUILDING_QJS_SHARED` on the `qjs` target, and the executable needs `ENABLE_EXPORTS`. Build the module without
  `-lqjs`, else a second engine copy is loaded. Such a host may have no `os`/`std` modules: `os.setReadHandler`
  reached from C fails there.
- **A second copy of ng working on a host's `JSContext`** (a shim loaded into an unpatched host) needs the host's
  exact version and flags: without `-DNDEBUG` strings gain a list link and `js_alloc_string` segfaults.
- **Module evaluation is a promise on ng.** `JS_EvalFunction` of a module returns a promise; a top-level `await` anywhere
  in its static graph leaves it pending until the job queue runs, and the fork's synchronous assumption breaks: an embedder
  that evaluates a bytecode builtin from inside its module loader (qjsm `jsm_builtin_init`) must run
  `JS_ExecutePendingJob` until the promise settles, else the importer's body never runs and nothing is reported
  (qjs-modules: `terminal/internal.js` awaits `import('misc')`, so `util`, `globals` and `node` stalled; `requireModule('globals')`
  then failed with `[uninitialized]`). A rejected module promise is not an exception: read `JS_PromiseState`/`JS_PromiseResult`.
  Debug trick: `import 'pre.mjs'` (queues a microtask that logs MICRO), `import '<module>'`, then log BODY: BODY after MICRO
  means the module is async, no BODY means it never settles.
- **Module search on ng**: nothing in libqjs/quickjs-libc searches `QUICKJS_MODULE_PATH` (`quickjs-find-module.c` is a fork
  file), but qjsm has its own search (`jsm_search_path`, `:` and `;` separators) and it works unchanged: a bare name, an
  absolute path and `./x.so` all load native modules on ng. `js_module_loader()` of ng (4 arguments, `.so` through dlopen)
  is what qjsm calls last. No cmake probe is needed; a binding project that wants the search outside qjsm takes
  `quickjs-find-module.c` from the fork.
- **Debugger**: `js_debugger_build_backtrace` and the debugger protocol are fork features; qjsm's configure probe turns them
  off on ng, `qjsm-debugger`/`qjs-debugger` are not built there.
- **Port protocol** (per project, in this order; qjs-ffi, nanovg, glfw, imgui, ort, sound, lws done this way):
  1. `cmake-sync.sh status`; if the project's FindQuickJS/BuildQuickJS differ, diff against the previous canonical, adopt
     real improvements into the canonical file first, then `apply --force`; `apply` the header (never `apply all` while a
     project is excluded: it re-adds the files).
  2. Replace `#include <quickjs.h>` (angle and quote forms) by `<quickjs-compat.h>` in the project's own sources only.
     **Never run the `sed` over a tree that contains `cmake/quickjs-compat.h`**: it turns the header's own include of
     `<quickjs.h>` into a self-include and every type becomes unknown (hit in qjs-lws and qjs-modules); exclude `cmake/`,
     build dirs and `third_party/`, and `cmp` the header with the canonical copy afterwards.
  3. `JS_NewClassID(&id)` becomes `JS_NewClassID(JS_GetRuntime(ctx), &id)`; where the call has no `ctx`, pass the runtime
     you have.
  4. Configure and build twice: `-DBUILD_QUICKJS=ON -DQUICKJS_SOURCES_ROOT=<ng tree>` and `-DBUILD_QUICKJS=OFF` (vanilla
     installation). `cmake --build <dir> -j8 -- -k` (`-k` is for the native tool: `cmake --build -k` prints usage). Group
     the errors by cause before editing; most projects need only steps 2 and 3.
  5. A project that overwrites a target's `INCLUDE_DIRECTORIES` property (qjs-sound's `module_include_directories`) must
     add `${QUICKJS_COMPAT_INCLUDE_DIR}` itself.
  6. Import every produced `.so` with ng (`LD_LIBRARY_PATH=<build>/quickjs-build <build>/quickjs-build/qjs -m t.js`) and
     with vanilla `qjsm`; run the project's tests where they can run on both.
- Verify a port by compiling the `.so` against both engines and importing it in vanilla `qjsm` and in ng
  `LD_LIBRARY_PATH=<ng build> qjs -m` (ng's std is `import * as std from 'qjs:std'`, `std.gc()`), exercising a finalizer
  and an ArrayBuffer free once.

## 26. A QuickJS C API on another engine (js-engines `qjs-api-wrap/`): rules for a module that must run there

A binding that will be recompiled unmodified against such a wrapper (JSC, V8, SpiderMonkey, N-API, Emscripten) must not rely on engine
internals. Verified 2026-12-02 on the Emscripten wrapper:
- **Do not switch on `JS_VALUE_GET_TAG(v)` for numbers**: on NaN boxing (every wasm32 build) a double has an arbitrary tag; use
  `JS_VALUE_GET_NORM_TAG` or `JS_IsNumber`/`JS_ToFloat64`.
- **A C constructor has no own `prototype` until `JS_SetConstructor`.** A binding that reads `new_target.prototype` and falls back to
  `JS_GetClassProto` (js_object_from_target) is right on QuickJS even when the constructor never calls `JS_SetConstructor` (stk `StkFrames`);
  a wrapper whose functions are plain JS functions has to hide the default prototype for that fallback to work.
- **Memory handed to JS with `JS_NewArrayBuffer(ptr, ...)` is only mirrored on engines whose buffers are not in the C heap**; do not keep a raw pointer
  from `JS_GetArrayBuffer` past the call, and do not rely on JS and C seeing writes immediately.
- A C++ binding that `catch`es library exceptions needs `-fwasm-exceptions` on Emscripten, or the first throw aborts the instance.

Verified on the Emscripten flavour (qjs-modules as the driver, 2026-12-03):
- WebAssembly traps on a function pointer called through a cast to another signature (a 1-argument finalizer called as a
  2-argument one); native code does not notice. Fix the call, or link with `-sEMULATE_FUNCTION_POINTER_CASTS=1`.
- Code that reads a value after `JS_FreeValue` while another reference keeps the object alive is legal natively: a shim that
  frees the box at once breaks it; keep freed boxes until the outermost C call returns.
- A class with a `call` hook (`JSClassDef.call`) has to be created as a JS function; `JS_CFUNC_iterator_next` returns the
  value and `*pdone` (2 = the result object is ready), and the value is kept when done is 1.
- Registering one module twice under different names (lexer already holds `Location`) aborts at `JS_NewClass` time.
- A host that runs the microtasks cannot back `JS_ExecutePendingJob`: C code that spins on it to wait for a promise ends early.
