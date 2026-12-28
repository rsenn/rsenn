# The shared cmake layer of the qjs-* projects

Reference for sections 21 (build.md) and 24 (cmake-monorepo.md). Canonical copies live in `cmake/` of this skill,
scope per file in `cmake/MANIFEST`, drift tool `scripts/cmake-sync.sh`.

## Files and ownership

| File | Scope | Holds |
|---|---|---|
| `FindQuickJS.cmake` | all, synced | `find_quickjs()`: installation or built source tree; `configure_quickjs()` |
| `quickjs-compat.h` | all, synced | the one-source-for-both-engines header (engines.md section 25); included as `<quickjs-compat.h>`, found through `QUICKJS_COMPAT_INCLUDE_DIR` |
| `BuildQuickJS.cmake` | all, synced | `build_quickjs()`: clone/reuse + configure + build quickjs (`BUILD_QUICKJS`) |
| `QuickJSModule.cmake` | all, synced | `quickjs_module_options()`, `config_module()`, `make_module()`, `compile_code()` |
| `Deps.cmake` | qjs-modules for now, synced | generic, nothing quickjs-specific: toolchain prefix/includedir/libdir/pkgconfigdir and diversion of pkg-config and `find_*()`, dependency tree (`dep_declare`, `dep_resolve`, `dep_provide`, `dep_summary`) |
| `qjsm.cmake` | qjs-modules only | what gets baked into `qjsm` (builtins) |
| `Functions`, `Checks`, `Compat`, `UseMultiArch` | all, **not yet reconciled** | generic helpers; copies differ per project |
| `Find<Lib>`, `Build<Lib>` of third-party libs | per project | never synced |

Location: `cmake/<file>`; when the project has `cmake/deps/`, `Find*`/`Build*` files go there
(`qjs-modules`). `cmake-sync.sh` knows both.

Include order in a top-level `CMakeLists.txt`: `UseMultiArch`, `Functions`, `Checks`, `Compat`,
`FindQuickJS` (pulls `BuildQuickJS` and, if missing, Functions/Compat), `QuickJSModule`, `qjsm`.

## QuickJS variable contract (set by `find_quickjs()` / `build_quickjs()`)

`QUICKJS_INCLUDE_DIR(S)`, `QUICKJS_LIBRARY` (+ `QUICKJS_SHARED_LIBRARY`/`QUICKJS_STATIC_LIBRARY`),
`QUICKJS_LIBRARY_DIR`, `QUICKJS_C_MODULE_DIR`, `QUICKJS_JS_MODULE_DIR`, `QUICKJS_PREFIX`, `QUICKJS_INSTALL_LIBRARY_DIR` (absolute, for `INSTALL_RPATH`),
`QUICKJS_BUILD_ROOT` / `QUICKJS_SOURCES_ROOT` (when a tree is used), `QJSC`, `QJS`, `QJSM` (exact names: grep `FindQuickJS.cmake`)
(lookup off with `set(QUICKJS_FIND_QJSM OFF)` before the include: qjs-modules builds its own).

`QUICKJS_MODULE_PATH` (written to `config.h`) = the path in the found `quickjs-config.h` first, then the
configured dirs, de-duplicated. A C file including both headers must include `<quickjs-config.h>`,
`#undef QUICKJS_MODULE_PATH`, then `"config.h"` (see `qjs-modules/src/qjsm.c`), else the macro is redefined.

Rule: compile and link refer to the **build** tree (headers, libs), run time (rpath, module dirs)
refers to the **project's install dirs**. Never use `QUICKJS_LIBRARY_DIR` for `INSTALL_RPATH`.

## Engine: vanilla or quickjs-ng

`find_quickjs()` reads `QJS_VERSION_MAJOR/MINOR/PATCH` from the `quickjs.h` of `QUICKJS_SOURCES_ROOT` or the include
dirs (only ng defines it) and sets `QUICKJS_NG`, `QUICKJS_ENGINE` (`vanilla`|`ng`), `QUICKJS_VERSION` (empty on
vanilla), `QUICKJS_LIBRARY_NAME` (`quickjs`, `qjs` for ng) and, for ng with a build tree, `QUICKJS_LIBC_LIBRARY`
(`libqjs-libc.a`, std/os). `QUICKJS_COMPAT_INCLUDE_DIR` is the directory of `quickjs-compat.h` (`cmake/` or one level
above `cmake/deps/`); it is added with `include_directories()`. `pkg-config` is not tried for ng (no `.pc`).
Select the engine: install prefix `-DBUILD_QUICKJS=OFF -DQUICKJS_PREFIX=<prefix>`, or a source tree
`-DBUILD_QUICKJS=ON -DQUICKJS_SOURCES_ROOT=<tree>`, or `-DBUILD_QUICKJS=ON -DQUICKJS_ENGINE=ng` to clone quickjs-ng
(`third_party/quickjs-ng` or `<build>/quickjs-ng-src`). Tested 2026-11-28: ng build tree, ng install prefix, vanilla
installation. An installed ng lacks `quickjs-libc.h`, `cutils.h` and `libqjs-libc.a`. On ng `QUICKJS_LIBRARY` becomes the list
`libqjs.so;libqjs-libc.a` (build tree) because libqjs does not export `js_std_*`. `qjsm.cmake` passes `-v -c` to qjsc only on
the fork (`QJSC_BYTECODE_OPTIONS`).

## BUILD_QUICKJS

`ON` always build, `AUTO` (default) build only when no installation is found, `OFF` never.
Source dir, first hit wins: `QUICKJS_SOURCES_ROOT`; the project's parent dir if it is a quickjs tree
(no clone); `git clone` of `QUICKJS_GIT_URL` (default `git@github.com:rsenn/quickjs.git`, https
fallback) into `third_party/quickjs` if `third_party/` exists, else `<build>/quickjs-src`. The
`qjs-modules` submodule is fetched (quickjs includes its cmake files). Build happens at configure
time in `<build>/quickjs-build` (qjsc/qjs are needed while configuring); reconfigured only when
the stamp hash changes; logs `quickjs-configure.log`, `quickjs-build.log`. Installed with the
project (`BUILD_QUICKJS_INSTALL`). The nested configure gets `-DMODULE_<X>=OFF` for every known
qjs-* project (a fixed list in `quickjs_configure_args()`, no sibling glob, quickjs has no in-tree
siblings any more) and `DEPS_MISSING=DISABLE`.

**Nesting is exactly one level, never two.** qjs-<x> -> quickjs is the only allowed nesting: the
quickjs that a qjs-* project configures never add_subdirectory()s any qjs-* project, neither the
one building it nor another one (qjs-modules included; quickjs only resolves its cmake helpers
through `QJS_MODULES_DIR`, which it does also when `MODULE_MODULES=OFF`). Otherwise the nested
build loops back into the project, or pulls in the optional dependencies and cross-run host tools
of projects nobody asked for. A new qjs-* project is added to that list.

**No double build.** Variables are plain, so `add_subdirectory()` children inherit
`QUICKJS_BUILD_ROOT` and `find_quickjs()` builds nothing (also if `TARGET quickjs` exists).
A separate configure (ExternalProject, script) must be given
`-DQUICKJS_BUILD_ROOT=.. -DQUICKJS_SOURCES_ROOT=.. -DQUICKJS_PREFIX=..`.
Limits: cross-compiling needs a host `qjsc` supplied; a fresh clone needs network + submodule access.

## QuickJSModule.cmake

- `quickjs_module_options([SHARED_DEFAULT ON|OFF] [STATIC_DEFAULT ON|OFF])` declares `BUILD_SHARED`
  (default ON) and `BUILD_STATIC` (default OFF; forced the other way on WASI/Emscripten).
- `make_module(<name> [sources..])`: target `qjs-<name>`; sources default to `quickjs-<name>.c` plus
  `<name>_SOURCES`; libraries, link dirs/flags, deps come from the variables `<name>_LIBRARIES`,
  `<name>_LINK_DIRECTORIES`, `<name>_LINK_FLAGS`, `<name>_DEPS` (dashes -> underscores). Builds
  `<name>.so` (BUILD_SHARED) and/or `quickjs-<name>.a` (BUILD_STATIC); installs both.
- static builds also write `quickjs-<name>.module.cmake` in the build dir; `include()` it from another
  configure to get `<name>_MODULE_LIBRARY`, `<name>_MODULE_LIBRARIES`, `<name>_MODULE_LINK_FLAGS`,
  `<name>_MODULE` (library + deps, link line ready).
- JS modules: `compile_code()` / `compile_module()` (qjsm.cmake) turn a `.js` into C bytecode.

## qjsm.cmake (qjs-modules)

Functions: `get_native_modules, get_compiled_modules, module_depends, module_path, compile_module,
generate_module_header, make_module_header, list_definitions, include_definitions,
extract_definition, remake_module, make_script`.
Macros (set variables the top level reads, so keep them macros), called in this order:
`qjsm_init_builtins`, `qjsm_resolve_builtins`, `qjsm_declare_imports`, `qjsm_compile_builtins`,
`qjsm_process_builtins`, `qjsm_add_executable`.

**Out-of-tree natives.** A `BUILTIN_MODULES` entry that is a build dir named `.../qjs-<name>/...` or a
`quickjs-<name>.a` is routed to `EXTERNAL_MODULES`: `quickjs-<name>.module.cmake` is included
(`<name>_MODULE` = archive + libraries, `_MODULE_LINK_FLAGS`), the archive and libraries join the
link line and `BUILTIN_NATIVE(<name>)` registers `js_init_module_<name>`. Verified: glfw, nanovg, stk
import from a qjsm built with them. A dir holding several modules (qjs-sound) is given as one
`quickjs-<name>.a` per module. Symbol clashes between archives and `libmodules.a` are
prevented by `hide_static_symbols()` (next section); full description: `qjs-modules/doc/qjsm-layout.md` 4.2.

Baking in: `BUILTIN_MODULES` entries are a bare name (`lib/<name>.js` -> bytecode, `quickjs-<name>.c`
-> native, native wins), a `.js` file, or a directory/library of an out-of-tree `qjs-<name>` built
with `-DBUILD_STATIC=ON` (goes to `EXTERNAL_MODULES`, `<name>_MODULE` from its `.module.cmake`).
Natives are linked as `quickjs-<name>.a` and their init function runs at first import.
Overrides: `BUILTINS_NATIVE`, `BUILTINS_COMPILED`.

**Closed builtins.** A compiled JS builtin never loads a `.js` from disk: `qjsm_resolve_builtins`
scans each builtin's literal `import`/`export from` specifiers (`qjsm_scan_imports`; computed
specifiers are invisible) and bakes what they name in too (`BUILTINS_NEEDED[_JS|_NATIVE]`, not
cached: drop the dependants and the dependencies go). Compiled in = `BUILTIN_MODULES` +
`BUILTINS_NEEDED`; needed natives join the link closure. Builtins must not import `node:x`
(use `node/x`). Names with `-` are emitted with `BUILTIN_COMPILED_AS(symbol, "name")`.
The qjsm.c side (static imports of a builtin see only the builtin table) is in
`qjs-modules/doc/qjsm-layout.md` 4.1.

## Deps.cmake

Library dependencies of any CMake project; no function carries a `qjs_` prefix.

- `toolchain_*(OUT)`: triplet, prefix, includedir (list), libdir, pkgconfigdir (list), `is_native`, read from
  the compiler (`-dumpmachine`, `-print-search-dirs`, `CMAKE_C_FLAGS` such as `-m32`, `CMAKE_SYSROOT`);
  `musl-gcc` is recognised by name and gets `<arch>-linux-musl` dirs. Override with `TOOLCHAIN_PREFIX`,
  `TOOLCHAIN_INCLUDEDIR`, `TOOLCHAIN_LIBDIR`, `TOOLCHAIN_PKGCONFIGDIR`.
- `toolchain_divert()`/`toolchain_restore()`: set `PKG_CONFIG_LIBDIR` (host `.pc` dirs left out) and
  `CMAKE_PREFIX_PATH`/`CMAKE_INCLUDE_PATH`/`CMAKE_LIBRARY_PATH`, switch off the system paths of `find_*()`.
  `TOOLCHAIN_DIVERT=AUTO` skips the host's own toolchain, `ON`/`OFF` force it. Macros: call them inside a function.
  The toolchain file's own roots (`CMAKE_FIND_ROOT_PATH`, `CMAKE_PREFIX_PATH`) and its
  `CMAKE_SYSTEM_INCLUDE_PATH`/`CMAKE_SYSTEM_LIBRARY_PATH` stay in and are searched first (a sysroot such as
  `/usr/x86_64-w64-mingw32/sys-root/mingw` is not where the compiler keeps its C library, probing never finds it);
  pkg-config looks in `<root>/lib/pkgconfig` and `share/pkgconfig` of every root, then the probed dir.
- pkgcfg (c-utils) replaces pkg-config while diverted when found (`<triplet>-pkg-config`, else `pkgcfg`, or
  `TOOLCHAIN_PKGCFG`): it rewrites the prefixes of foreign `.pc` files as it reads them (`PKGCFG_PATH_MAP`, list in
  `TOOLCHAIN_PKGCONFIG_PATH_MAP` as `FROM=TO`). For a Windows target `/mingw64 /mingw32 /ucrt64 /clang64` map to the
  first root with a `lib/pkgconfig`, and `<dir>/sysroot` to `<dir>/sys-root`. The map replaces
  `PKG_CONFIG_SYSROOT_DIR` (it would be prepended to absolute paths); `toolchain_restore()` puts the environment back.
- `dep_declare(name DEPENDS ... PKGCONFIG ... HEADERS ... LIBRARIES ... FIND cmd BUILD cmd [BUILDER cmake|autotools|tool]
  [TOOLS ...])`, option `BUILD_<NAME>` is a tri-state `AUTO` (default), `ON` (build even when installed), `OFF`
  (never build); the cache type is STRING, so use `dep_mode()`, not `if(${option})`. `dep_resolve(name SUFFIX s PIC b BINARY d SOURCE d)` finds the installed copy, and only without one
  (or with the option) resolves `DEPENDS` and calls `BUILD`. FIND and BUILD report with `dep_provide(name suffix
  SOURCE system|built ORIGIN ... INCLUDE_DIRS ... LIBRARIES ... LINK_FLAGS ... TARGETS ...)`.
- `dep_include_dirs|libraries|link_flags|targets(name suffix OUT)` give the dep and what it was built with, link
  order kept; `dep_tree`, `dep_print_tree`; `dep_summary(DEFER)` prints one row per dependency and suffix when the
  configure ends: where it came from, and what it was built with.
- Build policy (who decides whether a missing library is built): `BUILD_<lib>` is ON/OFF/AUTO, `MODULE_<m>` is a
  boolean, ON or OFF only (`AUTO` is an error: a module is never chosen by which libraries are installed).
  `BUILD_<lib>=ON` builds, `OFF` never; `MODULE_<m>=ON` builds the module and a missing library (error when it
  cannot); `MODULE_<m>=OFF` drops it. `DEPS_BUILD` = `REQUESTED` (default: only what the two ask for) | `NONE` (a
  request is an error) | `CMAKE` (also every missing library with a CMake build) | `ALL`. `DEPS_MISSING` = `FAIL`
  (default) | `DISABLE` (an explicit opt-in: the module is switched off with a warning).
  A build kind the machine cannot run is never built (autotools on MSVC; `TOOLS` and `sh`/`make` must exist).
- `dep_mode(value out)`, `dep_module_mode(module out)`, `dep_builder_usable(builder out [TOOLS ...])` (sets
  `<out>_WHY`), `dep_gate(lib MODULE m BUILDER b [TOOLS ...] FOUND bool OUT var [OPTION BUILD_x])` yields
  `FOUND`/`BUILD`/`SKIP` for a library a module needs; SKIP warns and is listed by `dep_summary` ("skipped for lack of a
  library"). `dep_resolve` applies the same policy to registry deps (`<name> not found and not built (why)`).
- `dep_summary` prints at STATUS level when `QUICKJS_MODULE_QUIET` is set, so it shows through a quiet module configure.
- Used by qjs-modules `cmake/deps/BuildZlib.cmake` (`use_zlib`) and `BuildOpenSSL.cmake` (`use_openssl`), which keep
  their old result variables; the other `Build*.cmake` move over one at a time.
- Gotcha: FIND/BUILD run in a function scope, so a variable a macro sets inside them is gone; hand it to
  `dep_provide()` and let a thin `use_<dep>` macro in the caller's scope map it back.

## Syncing

```sh
scripts/cmake-sync.sh status                 # = same  ~ whitespace only  ! differs  - missing  . n/a  ? no canonical
scripts/cmake-sync.sh diff qjs-ffi FindQuickJS.cmake
scripts/cmake-sync.sh apply qjs-ffi FindQuickJS.cmake BuildQuickJS.cmake   # never overwrites ! without --force
scripts/cmake-sync.sh adopt qjs-modules Functions.cmake                    # promote a project's copy
```
Project names are the directory names (`qjs-modules`). Nothing is committed by the tool; commit per
project afterwards (qjs-modules: no `Co-Authored-By`).

**Reconciling a file** (Functions/Checks/Compat/UseMultiArch/QuickJSModule variants): run `status`,
`diff` the minority variants against the newest, merge the functionality into one version, `adopt`
it, apply to one project, verify (below), then the rest. `QuickJSModule.cmake` in qjs-glfw (21 KB)
and the older variants carry bytecode helpers that only qjs-modules uses (now in `qjsm.cmake`).

## Verifying a change

1. Snapshot configure artifacts before/after in scratch build dirs (builtins.h, link flags,
   `cmake_install.cmake`, config.h, target list, `ctest -N`) and compare: refactors must be identical.
2. Fresh configures currently find 0 `HAVE_*` (bug `check-source-definitions-no-dash-d` in qjs-modules
   `BUGS`): preload them from an existing cache with `-C`.
3. Test installed/system quickjs, `-DBUILD_QUICKJS=ON` in-tree (parent is a quickjs tree), out-of-tree
   (clone; for local tests use `QUICKJS_GIT_URL=file://..` plus
   `GIT_CONFIG_COUNT/KEY/VALUE` for `protocol.file.allow=always` and the submodule url), and nested
   (child must not rebuild).
4. Run qjsm/tests under limits (`timeout 60 systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0`).
5. Install to a scratch prefix; check `readelf -d qjsm` RUNPATH is absolute and the module loads.

## Hidden symbols of static modules (`hide_static_symbols`)

Every static module carries its own copies of helpers (`js_error_print`, `js_function_prototype`,
...) that `libmodules.a` and other modules define too, so linking two of them fails with
`multiple definition`. `make_module` therefore rewrites the finished `quickjs-<name>.a`; a project
without `make_module` (qjs-lws) calls `hide_static_symbols(<static-target> js_init_module_<name>)`
itself, after `quickjs_module_options()`:

```
cc -r -nostdlib -o merged.o -Wl,--whole-archive foo.a    # calls between files resolved
nm -g --defined-only merged.o                            # strong T D B R C S G symbols
objcopy --localize-symbols=local.txt merged.o            # all but js_init_module_foo
ar qc foo.a merged.o && ranlib foo.a
```

- Only strong definitions are localised. Undefined references and weak symbols (C++ inline
  functions, `DW.ref.__gxx_personality_v0`) must stay global: `objcopy --keep-global-symbol=<init>`
  also localises the weak ones and breaks the final link (`undefined hidden symbol DW.ref...`).
- `<name>_EXPORT_SYMBOLS` (before `make_module(<name>)`) keeps extra symbols global, for a module
  whose archive is used by another module's archive. `-DHIDE_STATIC_SYMBOLS=OFF` skips the step;
  macOS, MSVC, Emscripten and WASI skip it by themselves (needs `objcopy` and `nm`).
- The generated `<build>/CMakeFiles/<target>-hide/hide.cmake` is run with `cmake -P` and needs
  `cmake_minimum_required(VERSION 3.20)` for `IN_LIST`.
- Check: `nm -g --defined-only quickjs-*.a | awk '$2 ~ /[TDBRCSG]/ && $3 !~ /^js_init_module_/'`
  prints nothing.
- Because the archive no longer exports its helpers, a symbol another project calls in a static
  build must be listed in `<name>_EXPORT_SYMBOLS`.

## Static modules: init symbol and checks

A `quickjs-<name>.a` is linked next to others into one binary, so it must export exactly
`JSModuleDef* js_init_module_<name>(JSContext*, const char*)` and no plain `js_init_module`:

```c
#ifdef JS_SHARED_LIBRARY
#define JS_INIT_MODULE js_init_module
#else
#define JS_INIT_MODULE js_init_module_foo
#endif
```

- The module's init file must pick the symbol name on `JS_SHARED_LIBRARY`, not on a module define such as
  `JS_<NAME>_MODULE`: `make_module` sets that one on the static target too.
- `make_module` sets the target's `INSTALL_RPATH` itself. A project that needs more (e.g. a library prefix under
  `/opt`) sets `INSTALL_RPATH` again after `make_module`.
- `JS_SHARED_LIBRARY` is defined for the shared target only (`make_module` does this; a hand-written
  target must too). A helper that declares exports must not be named `js_init_module_<name>`
  (qjs-sound used `js_<name>_add_exports`).
- Check: `nm -A quickjs-*.a | grep " T js_init_module"` lists one symbol per archive.
- Test per project: scratch dir, `cmake -DBUILD_STATIC=ON -DBUILD_SHARED=OFF`, build, `nm` check, read
  `quickjs-<name>.module.cmake`.
- `make_module(<name> [sources])` takes sources, not a language: `make_module(stk quickjs-stk.cpp)`.
- With `BUILD_SHARED=OFF` the target `qjs-<name>` does not exist, only `qjs-<name>-static`; code that
  configures targets after `make_module` must loop over both (`if(TARGET ...)`). Replace a target's
  `INCLUDE_DIRECTORIES` instead of appending, or a directory-wide include dir shadows same-named
  headers (stk's `ADSR.h` over sndobj's).

## Gotchas

- `option()` under old policy CMP0077 discards a pre-set variable: use `if(NOT DEFINED)`.
- Macros see `CMAKE_CURRENT_LIST_DIR` of the caller: capture dirs at include time (`_QUICKJS_CMAKE_DIR`).
- `Functions.cmake` / `Compat.cmake` are included on demand by FindQuickJS from its own dir or one up.
- Do not install into `QUICKJS_BUILD_ROOT`; the build tree is only for compile/link.
- A CMake list item cannot hold `;`: a regex match containing it splits in two. Keep `;` out of the
  pattern, and cut a match with `string(FIND)` + `SUBSTRING`, not `REGEX REPLACE "^[^x]+"` (errors on an empty match).
