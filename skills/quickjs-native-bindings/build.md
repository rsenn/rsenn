# Building the module

Part of the `quickjs-native-bindings` skill (§20, §21). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 20. Build: compiling as a loadable `.so`

Two flags matter functionally, not just style, when compiling a
translation unit meant to be `dlopen()`-loadable as a QuickJS module:
```sh
cc -O2 -fPIC -DJS_SHARED_LIBRARY -Wall -c mymodule.c -o mymodule.pic.o -I<path-to-quickjs-headers>
cc -shared -o mymodule.so mymodule.pic.o
```
- `-fPIC`, required for any shared object.
- `-DJS_SHARED_LIBRARY`, required so the `#ifdef JS_SHARED_LIBRARY` block
  (section 1) picks the fixed `js_init_module` symbol name QuickJS's
  runtime module loader looks up via `dlopen`. Omitting it produces a
  `.so` whose init symbol has the wrong name and silently fails to load.

A JS `import` statement (e.g. `import * as mymod from "./mymodule.so"`)
is what actually triggers QuickJS's module loader to `dlopen()` the file
and call its `js_init_module` entry point; nothing in the C code itself
performs the load.

**This is a Linux-flavored example, not the whole story**: the same
translation unit is loaded the same way (a native dynamic library with a
`js_init_module` entry point) on macOS and Windows too, only the
extension and a couple of platform flags differ:

| Platform | Extension | Compile/link flags |
|---|---|---|
| Linux/BSD | `.so` | `-fPIC -DJS_SHARED_LIBRARY`, `cc -shared` |
| macOS | `.dylib` (or `.so`, QuickJS's loader accepts either extension for a native module) | `-fPIC -DJS_SHARED_LIBRARY`, `cc -dynamiclib` |
| Windows (MSVC/MinGW) | `.dll` | `-DJS_SHARED_LIBRARY`, `cc -shared` (`-fPIC` is a no-op/unneeded on Windows) plus `__declspec(dllexport)` on the exported `js_init_module` symbol (MinGW's `-shared` alone is usually enough since QuickJS's own headers already annotate the entry point; MSVC needs a `.def` file or the `__declspec` if building without one) |

A CMake-based project (this skill's own `qjs-sound`/`qjs-nanovg`/etc
included) doesn't need to branch on this by hand: `add_library(name
SHARED ...)` already picks the right extension and linker flags per
platform, so the only thing to actually get right is still `-DJS_SHARED_LIBRARY`.
Don't hardcode `.so` anywhere a path to a compiled module is
constructed (a loader script, a test harness, `doc/native/*.md` sample
code); build it from `CMAKE_SHARED_LIBRARY_SUFFIX` (or, outside CMake,
detect the platform) instead, or the binding silently only works on the
platform it was written on.

**Data files a module reads at run time** (headers, a support library) are installed next to the module
(`${QUICKJS_C_MODULE_DIR}/<name>/`) and found from the module's own path (`dladdr()` plus `realpath()`,
`GetModuleHandleEx(FROM_ADDRESS)` plus `GetModuleFileName` on Windows), with the build tree as fallback. A build
directory compiled in as their path breaks as soon as that tree is gone, and a passing test suite run from the build
tree never shows it: test from a `DESTDIR` staging install with the build directory renamed (qjs-ffi `compiler.c`).

## 21. CMake: building a module both shared and static, from the same sources

> **Current state (verified 2026-10):** the canonical `cmake/QuickJSModule.cmake` (qjs-modules)
> names the options `BUILD_SHARED` / `BUILD_STATIC` and writes the sidecar as
> `quickjs-<name>.module.cmake` (`<name>_MODULE_LIBRARY`, `_LIBRARIES`, `_LINK_FLAGS`, `_MODULE`).
> The `*_MODULES` names and `quickjs-<name>.cmake` below are the older vintage still found in
> unreconciled projects; see [`cmake.md`](cmake.md) before writing new code.

A module normally only needs the `SHARED` target from section 20 (a
`dlopen()`-loadable `.so`/`.dylib`/`.dll`). Some consumers instead want to
**statically link** the module straight into a custom QuickJS-embedding
executable (no filesystem `.so` to ship, no `dlopen` at runtime) - that
needs a second, `STATIC` target built from the *same* source list, with
one hard constraint: **a `.a` meant to be linked into another binary must
not be `-fPIC`-tainted the way the `.so` build is** (mixing the two in one
set of object files either fails to link or silently produces a slower,
needlessly-relocatable static archive). CMake's own answer to "same
sources, two targets, different flags" is to just declare two targets -
it compiles each target's sources into its own separate object files, so
nothing needs deduplicating by hand. Reference implementation: `qjs-imgui/
cmake/QuickJSModule.cmake`'s `make_module()`/`write_module_cmake()`.

**The two options - plural, `BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES`**,
declared via a shared `quickjs_module_options()` macro, not hand-rolled
per project. The names are plural even for a single-module project: the
whole point is that the *same* cache-variable name is shared by every
`qjs-*` project in the monorepo, so `-DBUILD_SHARED_MODULES=ON` passed
once to the top-level `quickjs/` build reaches every `add_subdirectory()`d
`qjs-*` submodule unchanged (plain CMake cache-variable inheritance across
`add_subdirectory()` - no extra plumbing needed, *provided* every project
uses the same name). A singular, project-specific name defeats that.

```cmake
# quickjs_module_options([SHARED_DEFAULT <ON|OFF>] [STATIC_DEFAULT <ON|OFF>])
#
# Guarded by NOT DEFINED so a value already set by the caller - this
# project's own earlier option() call, or the outer build - always wins;
# this macro only ever supplies the fallback default. WASI/Emscripten have
# no dlopen()-able shared-module story, so the shared default is forced
# off and the static default forced on there regardless of what the
# caller asked for.
macro(quickjs_module_options)
  cmake_parse_arguments(QMO "" "SHARED_DEFAULT;STATIC_DEFAULT" "" ${ARGN})
  if(NOT DEFINED QMO_SHARED_DEFAULT)
    set(QMO_SHARED_DEFAULT ON)
  endif(NOT DEFINED QMO_SHARED_DEFAULT)
  if(NOT DEFINED QMO_STATIC_DEFAULT)
    set(QMO_STATIC_DEFAULT OFF)
  endif(NOT DEFINED QMO_STATIC_DEFAULT)

  if(WASI OR EMSCRIPTEN OR "${CMAKE_SYSTEM_NAME}" STREQUAL "Emscripten")
    set(QMO_SHARED_DEFAULT OFF)
    set(QMO_STATIC_DEFAULT ON)
  endif(WASI OR EMSCRIPTEN OR "${CMAKE_SYSTEM_NAME}" STREQUAL "Emscripten")

  if(NOT DEFINED BUILD_SHARED_MODULES)
    option(BUILD_SHARED_MODULES "Build shared QuickJS module(s) (*.so)" ${QMO_SHARED_DEFAULT})
  endif(NOT DEFINED BUILD_SHARED_MODULES)
  if(NOT DEFINED BUILD_STATIC_MODULES)
    option(BUILD_STATIC_MODULES "Build static QuickJS module(s) (*.a)" ${QMO_STATIC_DEFAULT})
  endif(NOT DEFINED BUILD_STATIC_MODULES)
endmacro(quickjs_module_options)
```

Put this macro in the project's own `cmake/QuickJSModule.cmake` (create
that file if the project doesn't have one yet - see `qjs-glfw/cmake/
QuickJSModule.cmake` for a from-scratch example that's *only* this
macro, no `make_module()`). Call it **once**, right after that file's
`include()`, with whatever defaults this particular project wants:

```cmake
include(${CMAKE_CURRENT_SOURCE_DIR}/cmake/QuickJSModule.cmake)
quickjs_module_options(SHARED_DEFAULT ON STATIC_DEFAULT OFF)
```

Two ordering traps, both hit for real migrating the five existing
`qjs-*` projects to this macro:
- **Call it exactly once per project.** A project whose own
  `cmake/QuickJSModule.cmake` *also* calls `quickjs_module_options()`
  internally (e.g. from inside `make_module()`, to give the file a usable
  standalone default) races the project's own post-include call: whichever
  runs first wins the `NOT DEFINED` guard, silently discarding the other
  call's `SHARED_DEFAULT`/`STATIC_DEFAULT` arguments. Pick one call site -
  normally the project's `CMakeLists.txt`, right after the `include()` -
  and leave the shared file itself silent on defaults.
- **If the project reads `BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES`
  before it `include()`s `cmake/QuickJSModule.cmake`** (true of
  `qjs-lws`, whose `CMakeLists.txt` uses them starting at line 26 but only
  `include()`s the file - for an unrelated helper - near line 945), don't
  move the `option()` declarations into the included file at all; they
  have to stay declared at the point of first use. `quickjs_module_options()`
  is still worth having in that project's file for whatever *other* code
  in the same file wants the macro, but nothing there should call it
  itself - the project's earlier plain `option()` calls already won.

**Two independent `add_library()` targets from one source list**, inside
`make_module()`:

```cmake
if(BUILD_SHARED_MODULES)
  add_library(${TARGET_NAME} SHARED ${SOURCES})
  set_target_properties(${TARGET_NAME} PROPERTIES
    OUTPUT_NAME "${VNAME}" POSITION_INDEPENDENT_CODE ON)
  target_compile_definitions(${TARGET_NAME} PRIVATE JS_SHARED_LIBRARY=1 ...)
  # ... target_link_libraries, install(), same as section 20 ...
endif()

if(BUILD_STATIC_MODULES)
  add_library(${TARGET_NAME}-static STATIC ${SOURCES})
  set_target_properties(${TARGET_NAME}-static PROPERTIES
    PREFIX "" OUTPUT_NAME "quickjs-${VNAME}" SUFFIX ".a"
    ARCHIVE_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}"
    POSITION_INDEPENDENT_CODE OFF)
  target_compile_definitions(${TARGET_NAME}-static PRIVATE ...)   # no JS_SHARED_LIBRARY
  target_link_libraries(${TARGET_NAME}-static PUBLIC ${LIBS} ${QUICKJS_LIBRARY})
endif()
```

Three details that make this actually work, each confirmed against a real
build (`qjs-imgui`, ImGui + GLFW + OpenGL backends, ~4MB of C++ per
target):
- **`POSITION_INDEPENDENT_CODE` set explicitly on both targets, not left
  to CMake's default.** CMake already defaults `SHARED`/`MODULE` targets
  to PIC, so the `ON` on the shared target is redundant *unless* something
  upstream sets `CMAKE_POSITION_INDEPENDENT_CODE` globally (section 21's
  vendored-library pattern, section 22, does exactly that around its
  `add_subdirectory()` calls) - explicit beats implicit here specifically
  because two different global-default sources can otherwise disagree
  silently. The `OFF` on the static target is not redundant at all: if
  `CMAKE_POSITION_INDEPENDENT_CODE` is ever ON globally, an unguarded
  static target would inherit PIC too, defeating the entire reason for
  building it separately.
- **`PREFIX ""` + `SUFFIX ".a"` + `OUTPUT_NAME "quickjs-${VNAME}"` on the
  static target**, not the default `lib${name}.a` CMake would otherwise
  produce, and not the bare `${VNAME}` the `.so` target uses either. The
  `.so` stays bare (`OUTPUT_NAME "${VNAME}"`, section "make_module"
  pattern) because that name is also the `dlopen()`/module-registry key a
  script imports by; the static `.a` has no such runtime-name constraint,
  and a downstream project linking together several modules' archives
  needs them namespaced (`quickjs-imgui.a`, `quickjs-ffi.a`, ...) so a
  wrapped library that happens to share a module's own name (e.g. an
  `imgui` binding against a vendored `libimgui.a`) can't collide with it
  on the linker command line.
- **No object-file sharing to worry about.** Both `add_library()` calls
  list the identical `${SOURCES}`, but each target gets its own
  `CMakeFiles/<target>.dir/*.o` tree and its own `flags.make` - confirmed
  by grepping each target's `flags.make` for `-fPIC` after a build with
  both options ON: present only in the shared target's. This is ordinary
  CMake target semantics, not something the module-authoring code has to
  arrange.

**A `quickjs-<module-name>.cmake` sidecar for the static artifact.**
Unlike a `.so` (self-contained: its own dynamic-linker `NEEDED` entries
carry its dependencies), a `.a` carries no dependency information at all -
whatever links it in must separately supply every transitive library
(`libglfw.so`, `libGL.so`, `libquickjs.so`, ...) `quickjs-mymodule.a`
itself was built against. Since a plain path to a `.a` can't carry that,
write a tiny `.cmake` file next to it, at configure time, named after the
archive itself (`quickjs-<module-name>.a` -> `quickjs-<module-name>.cmake`,
not `<module-name>.a.cmake` or a `.module.cmake` suffix) that a
*different* top-level project's `CMakeLists.txt` can `include()` to pick
those libraries back up:

```cmake
if(BUILD_STATIC_MODULES)
  ...
  set(QUICKJS_${UNAME}_LIBRARIES ${LIBS} ${QUICKJS_LIBRARY})
  set(QUICKJS_${UNAME}_LINK_FLAGS "")   # extra raw linker flags, if any
  file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/quickjs-${VNAME}.cmake" "\
set(QUICKJS_${UNAME}_LIBRARIES \"${QUICKJS_${UNAME}_LIBRARIES}\")
set(QUICKJS_${UNAME}_LINK_FLAGS \"${QUICKJS_${UNAME}_LINK_FLAGS}\")
")
endif()
```

(`UNAME` = `VNAME` upper-cased, dashes to underscores - same derivation
`make_module()` already does for `JS_${UNAME}_MODULE=1`.) Write it right
after the static target's own `target_link_libraries()`, passing that
same library list through so the generated file can never drift out of
sync with what the target was actually linked against. The
`QUICKJS_${UNAME}_` prefix (matching the `.a`/`.cmake` file's own
`quickjs-<module-name>` stem) isn't cosmetic: a module's own
`CMakeLists.txt` frequently already has a same-named variable in scope
from its own dependency detection (`qjs-ffi`'s `FFI_LIBRARIES`, from
`pkg_search_module(FFI libffi)`) - reusing that bare name for the sidecar
output would silently alias the two. `file(WRITE ...)` (not
`file(GENERATE ...)`) is enough here because every value going in is a
plain configure-time CMake variable, not a generator expression that
varies per build configuration; reach for `file(GENERATE ...)` instead
only if a project's static-module deps genuinely differ across
`$<CONFIG>`. Reference implementation: `qjs-ffi/CMakeLists.txt`'s
`BUILD_STATIC_MODULES` block (`quickjs-ffi.a` / `quickjs-ffi.cmake` /
`QUICKJS_FFI_LIBRARIES` / `QUICKJS_FFI_LINK_FLAGS`) - a plain
`CMakeLists.txt`, not a shared `QuickJSModule.cmake` helper, since
`qjs-ffi` is a single-module project with no sibling modules to
generalize the helper across. (`qjs-imgui/cmake/QuickJSModule.cmake`'s
`write_module_cmake()` matches the `quickjs-${VNAME}.a` /
`quickjs-${VNAME}.cmake` file-naming half of this convention, since a
shared helper generalized across sibling modules needs the archive
namespaced the same way regardless of which module calls it, but still
emits its own `${VNAME}_STATIC_LIBRARY`-prefixed variables inside that
file rather than `QUICKJS_${UNAME}_LIBRARIES` - not wrong, just a
different vintage of the variable-naming half; don't silently rename it
to match without the same section 0 "offer the rename, let the user
decide" treatment as any other existing API surface.)

**Static entry point**: the archive must export only `js_init_module_<name>` (no plain `js_init_module`, see
the `JS_INIT_MODULE` macro in section 1); check with `nm -A quickjs-*.a | grep " T js_init_module"`. See
[`cmake.md`](cmake.md) "Static modules".
A static archive also has all its other global definitions made local at build time
(`hide_static_symbols`, `HIDE_STATIC_SYMBOLS`), so several modules and `libmodules.a` link into one
executable although each has its own copy of the same helpers; a module must not rely on another static
module for a non-init symbol (`<name>_EXPORT_SYMBOLS` lists the exceptions).

**Naming convention**: `BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES` -
plural, even in a project with only one module - is the settled monorepo
convention as of the `qjs-glfw`/`qjs-imgui`/`qjs-lws`/`qjs-modules`/
`qjs-nanovg` migration (2026-09), so every `qjs-*` project uses these two
names, not project-scoped or singular variants. This is a real behavior
change for anyone with a cached singular `-DBUILD_SHARED_MODULE=ON` from
before the migration (it silently stops taking effect) - that risk has
already been paid down across the monorepo, but keep it in mind (section
0's closing rule) before renaming a *different*, non-`BUILD_*_MODULES`
option that's already shipped and documented elsewhere.

**Linking a module statically into another project's `qjsm`** (cross builds such as WASI):
- pass its `quickjs-<name>.module.cmake` in qjs-modules' `EXTERNAL_MODULES`; `BUILTIN_MODULES="*;..."` changes the
  builtin set (on WASI it loses `mmap`).
- without `objcopy` localizing (WASI), helper names that qjs-modules' `src/utils.c` also defines are duplicate
  symbols: keep binding helpers prefixed with the module's tag (section 17).
