# CMake for a vendored library

Part of the `quickjs-native-bindings` skill (§22). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 22. CMake wiring for a vendored C/C++ library: system-or-source, always static+PIC

A binding's wrapped library needs to build two ways: against whatever the
system already has installed, or from a vendored copy in `third_party/`
when no system package exists (or a specific/patched/newer version is
wanted). Worked out in full, with a working reference implementation, for
`qjs-sound`'s `portaudio`/`portmidi`/`sndfile`/`samplerate`/`soundtouch`/
`aubio`/`rubberband` bindings - `cmake/FindPortMIDI.cmake` and
`cmake/BuildPortMIDI.cmake` are the smallest complete pair to read first.

**The shape, per library `Foo`:**
- `cmake/FindFoo.cmake` - an `option(BUILD_FOO ... OFF)`
  (default OFF: use the system install, matching what most of these
  libraries already are on a typical dev machine - flip the default to
  ON only for a library with no realistic system package, see aubio's
  own `FindAubio.cmake` for a documented example of when and why). If
  the option is OFF, locate the system library; else
  `include(BuildFoo.cmake)`.
- `cmake/BuildFoo.cmake` - builds the vendored `third_party/foo`
  submodule as a static, `-fPIC` archive, and sets the same result
  variables the system-detection path would.

**Locating a system install** needs three ways in, in priority order,
because different environments have different amounts of control over
where the library actually lives:
1. Explicit hints, settable from the `cmake` command line without
   editing any file: `-DFOO_PREFIX=/usr` (implies `<PREFIX>/include` and
   `<PREFIX>/lib` for whichever of the other two isn't also given), or
   the finer-grained `-DFOO_INCLUDE_DIR=/usr/include
   -DFOO_LIBRARY_DIR=/usr/lib/x86_64-linux-gnu`. This is the pinning
   mechanism a packager/CI job actually needs; a `pkg-config`-only
   `Find*.cmake` doesn't offer any way to pin an install pkg-config
   doesn't already know about.
2. `pkg-config`, when a `.pc` file exists for the library (many do -
   `portaudio-2.0`, `sndfile`, `samplerate`, `soundtouch`, `aubio`,
   `rubberband`; PortMIDI is the one library in this set with no `.pc`
   file on Debian/Ubuntu, confirmed by checking, so its `Find*.cmake`
   skips straight to step 3).
3. Plain `find_path()`/`find_library()` against the default system
   search paths, as a last resort.

**Building from source, correctly, means more than `add_subdirectory()`:**
- **Static, always** - `set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)`
  before the `add_subdirectory()` call. A vendored library's own
  `CMakeLists.txt` almost always branches on this exact variable (every
  one of the seven libraries above does), so forcing it off is what
  makes `add_library(foo ...)` inside the vendored project actually
  produce a `.a` instead of a `.so`.
- **`-fPIC`, always** - `set(CMAKE_POSITION_INDEPENDENT_CODE ON)` before
  the same call (save/restore the prior value after, since - unlike
  `BUILD_SHARED_LIBS` - there's no reason this one should leak into
  unrelated later targets). A static archive without `-fPIC` can't be
  linked into this project's own shared `.so` modules, which is the
  entire point of building it in the first place (see section 20) -
  skip this and the link step fails with relocation errors, or on some
  platforms silently produces a broken module.
- **...except when section 21's dual shared+static module build is also
  in play - then "always PIC" is wrong, and the vendored library needs
  building *twice*.** Section 21's whole point is that the static module
  target must stay **non**-PIC (so it can be linked cleanly into an
  embedder's own executable); linking a PIC-tainted vendored archive into
  that target defeats it just as surely as leaving the module's own
  object files PIC would. When both `BUILD_SHARED_MODULES` and
  `BUILD_STATIC_MODULES` are `ON` and the vendored library is linked into
  both module targets, build it as **two independent targets from one
  shared source tree**: PIC for the one linked into the `.so`, non-PIC
  for the one linked into the `.a`. Confirmed against `qjs-glfw`'s
  `cmake/BuildGLFW.cmake` (`build_glfw(SOURCE BINARY SUFFIX PIC)`, called
  once per enabled module variant with `SUFFIX` `shared`/`static` and
  `PIC` `ON`/`OFF`), with two gotchas that only show up once you actually
  try it, not from reading the single-build version of this pattern:
  - **A vendored library's own `CMakeLists.txt` may hardcode
    `POSITION_INDEPENDENT_CODE ON` as an explicit target property**, not
    merely rely on the `CMAKE_POSITION_INDEPENDENT_CODE` directory-level
    default - an explicit target property always wins over that default,
    so passing `-DCMAKE_POSITION_INDEPENDENT_CODE:BOOL=OFF` to the
    non-PIC build silently has no effect. Confirmed on GLFW's own
    `src/CMakeLists.txt`, which sets `POSITION_INDEPENDENT_CODE ON`
    directly on its `glfw` target: caught only by grepping the actual
    `flags.make` for `-fPIC` after a from-source build, exactly the same
    verification section 21 already recommends for the module's own
    targets. The fix is the same trick as `DEFINE_SYMBOL` two bullets up
    (this section's other `sed`-patch) - replace the hardcoded `ON` with
    a variable (`sed`, once, in the shared source-prep step:
    `POSITION_INDEPENDENT_CODE ON` -> `POSITION_INDEPENDENT_CODE
    ${GLFW_FORCE_PIC}`), then pass that variable's value
    (`-DGLFW_FORCE_PIC:BOOL=${PIC}`) in each variant's own `CMAKE_ARGS`.
    Don't assume "I set `CMAKE_POSITION_INDEPENDENT_CODE`, so it's
    respected" for any vendored library without checking its own
    `CMakeLists.txt` for a hardcoded property first.
  - **The clone/patch step itself must run exactly once, not once per
    variant.** Two `ExternalProject_Add` targets both pointing
    `GIT_REPOSITORY`/`SOURCE_DIR` at the same shared submodule directory
    race their own download steps against each other - reproduced as a
    real failure (`Error removing directory ... Failed to remove
    directory`) the first time this was tried naively (one
    `ExternalProject_Add` per variant, each with its own full
    `GIT_REPOSITORY`+`UPDATE_COMMAND`). The fix: split a **one-time
    source-prep `ExternalProject_Add`** (clone-if-missing +
    `sed` patch, `CONFIGURE_COMMAND ""` `BUILD_COMMAND ""`
    `INSTALL_COMMAND ""`, guarded by `if(NOT TARGET glfw_source)` so a
    macro called twice only adds it once) from the **per-variant
    configure+build `ExternalProject_Add`** (own `BINARY_DIR` per
    `SUFFIX`, `DOWNLOAD_COMMAND ""` `UPDATE_COMMAND ""`, `DEPENDS
    glfw_source`) - both variants configure/build independently out of
    the one already-prepared `SOURCE_DIR`, so nothing races.
  - Separately, **pin `GIT_REPOSITORY` clones with `GIT_TAG`/`GIT_COMMIT`
    whenever `SOURCE_DIR` already points at a submodule pinned to a
    specific commit** - without it, `ExternalProject_Add` happily
    re-clones the upstream default branch on top of the submodule,
    silently moving it off the pinned commit (and discarding any
    `sed` patch already applied). Not specific to the dual-build pattern
    above, but exactly the kind of thing that only gets noticed by
    actually running the `BUILD_FOO=ON` path once (this section's
    closing rule, restated below) - filed as
    `build-glfw-reclones-past-pinned-commit` in `qjs-glfw/BUGS` after
    being caught this way.
- **Per-library build options forced into the CACHE, not set as plain
  variables** - e.g. `set(SOUNDSTRETCH OFF CACHE BOOL "" FORCE)` to skip
  building SoundTouch's bundled CLI tool. This is not a style
  preference: policy `CMP0077` ("`option()` honors normal variables")
  only takes effect when the *vendored project's own*
  `cmake_minimum_required()` declares CMake ≥ 3.13, and several real
  libraries here declare less (SoundTouch: 3.5, PortAudio: 3.10) - their
  own `cmake_minimum_required()` call resets that policy back to
  OLD/warn *regardless of what the including project set beforehand*,
  even via an explicit `cmake_policy(SET CMP0077 NEW)` right before
  `add_subdirectory()`. This was found the hard way while building this
  exact skill section's reference implementation: a first attempt using
  plain `set()` + `cmake_policy(SET CMP0077 NEW)` produced a real CMake
  dev warning (*"option is clearing the normal variable 'SOUNDSTRETCH'"*)
  and silently built the CLI tool anyway. A pre-existing **cache** entry,
  by contrast, is left alone by a subsequent `option()` call in both OLD
  and NEW policy modes - `option()` only ever creates a cache entry if
  none exists yet, so forcing one first always wins regardless of the
  vendored project's own CMake version. `cmake/VendoredLibrary.cmake`'s
  `vendored_build_static_subdirectory()` does this for every `OPTIONS`
  entry automatically; if writing a `Build*.cmake` from scratch without
  that helper, don't skip this and reach for a plain `set()` instead -
  it'll appear to work on some vendored libraries and silently fail to
  apply on others, exactly like the SoundTouch case above.
- **Same target-name confirmation as any `add_subdirectory()` consumer**
  - after building, check *what CMake target the vendored project's
    `CMakeLists.txt` actually produces* before wiring it into
    `target_link_libraries()`, rather than assuming it matches the
    library's own conventional name. This one is easy to get wrong
    silently: an earlier draft of `cmake/BuildPortMIDI.cmake` listed
    both `portmidi` and `porttime` as link targets, mirroring PortMidi's
    historical two-library split - but in the actual vendored
    `CMakeLists.txt`, `porttime.c` is compiled straight into the
    `portmidi` target, with no separate `porttime` target at all.
    `target_link_libraries()` doesn't error on an unknown target name -
    it just passes it straight through as a linker flag (`-lporttime`),
    which happened to silently link against an unrelated *system*
    `libporttime.a` left over from an old package on the machine this
    was built on, instead of failing loud on a clean machine without
    one. Caught only by testing the from-source build path on a machine
    that happened to have that stray library - a strong argument for
    actually building each `BUILD_FOO=ON` path at least
    once, not just trusting that `add_subdirectory()` "should" work.
  - a static build still needs its own runtime dependencies linked into
    whatever finally consumes it, explicitly - the archive doesn't embed
    them. PortMIDI's ALSA backend and PortAudio's ALSA/JACK backends
    both call directly into system libraries that a static build doesn't
    bundle; both `FindPortMIDI.cmake`/`BuildPortAudio.cmake` locate
    those (`find_package(ALSA REQUIRED)`, `find_library(JACK_LIBRARY
    jack)`) and append them to the same `FOO_LIBRARIES` output variable
    the system-detection path also produces, so a consumer never needs
    to know or care which path was taken.
- **A header-only check for optional API surface, not a compiled-library
  check, if a from-source build is one of the two paths** -
  `check_library_exists()` needs an already-built library file it can
  hand the linker, which doesn't exist yet at configure time for the
  `BUILD_FOO=ON` path (the result variable is just the
  not-yet-built CMake target name at that point). Confirmed the hard way
  building `qjs-portaudio`'s own optional-`Pa_GetStreamHostApiType`
  check against a from-source PortAudio: `check_library_exists()`
  silently found nothing and left the feature undetected even though the
  vendored version does export the symbol, while `check_symbol_exists()`
  (a header-only check that works identically whether the library is
  pre-built or not yet built) got the right answer either way.

**A system library can be present but built without the feature the binding needs** (aubio without FFTW3 takes
power-of-2 FFT sizes only). Probe behaviour, not metadata: `check_c_source_runs` calling the function with the
size needed (`new_aubio_fft(254)`), and fall back to the vendored build when it fails (`FindAubio.cmake`; skip
the probe when `CMAKE_CROSSCOMPILING`). pkg-config often reports `<include>` while the header sits in
`<include>/<lib>/`, so test `EXISTS .../<header>` before trusting it.

**A dependency the vendored library lacks a switch for** (aubio's CMake never enables FFTW3) is added after
`add_subdirectory()` with `target_compile_definitions/include_directories/link_libraries(<target> PRIVATE ...)`
(allowed from another directory). When that dependency is itself downloaded, use `ExternalProject_Add` into
`third_party/<name>` (`DOWNLOAD_EXTRACT_TIMESTAMP TRUE`, `BUILD_BYPRODUCTS`, `CMAKE_POLICY_VERSION_MINIMUM=3.5` for
old CMakeLists) and `add_dependencies(<target> <external>)`: its library is a plain path, not a target.

**The one real exception - no `CMakeLists.txt` to `add_subdirectory()`
at all:** Rubber Band's upstream build is Meson-only. A first attempt at
`cmake/BuildRubberBand.cmake` shelled out to `meson setup
--default-library=static -Db_staticpic=true ...` + `ninja` via
`ExternalProject_Add` (the "call an external build system, then import
its output as an `IMPORTED` library" shape this same project's
`CMakeLists.txt` already uses for LabSound/STK) - it worked, but added a
hard `meson`/`ninja` dependency and a second, separately-cached configure
pass just to get one static library, unlike every other vendored library
here. The actual `BuildRubberBand.cmake` instead compiles the needed
sources **directly**, with a plain `add_library(rubberband STATIC ...)`:
read `library_sources`/`feature_defines` straight out of the vendored
`meson.build` for the same configuration Meson's own `auto` options
resolve to on Linux (`fft=builtin`, `resampler=builtin` - no external FFT/
resampler dependency needed), which produces the same object code Meson
would, just through one ordinary `add_library()` in this project's own
single configure pass, with no new tool dependency and a real, immediately
resolvable CMake target (not an `IMPORTED` archive path that only exists
after a separate external build step completes). This is more source-list
maintenance than `add_subdirectory()` needs (a future Rubber Band release
adding a source file means updating this list by hand), a real cost worth
naming - but for a single relatively stable library with no
`CMakeLists.txt` to reuse, direct compilation beats carrying a second
build-system dependency. Confirmed working end to end, including a
standalone C-program link test against the resulting `librubberband.a`
that caught a real, easy-to-miss consequence of this approach: **a
vendored library's own build system's per-language linking knowledge
doesn't come along for free** - Meson (or `add_subdirectory()` into a
CMake project that calls `project(... CXX ...)`) would have linked
`libstdc++`/`libm` into anything consuming the library automatically;
compiling the sources directly into a plain `add_library()` target
doesn't confer that, so `RUBBERBAND_LIBRARIES` has to list `stdc++`/`m`
explicitly for the (`.c`, not `.cpp`) consumer that eventually links
against this C++-implemented archive - caught only by actually running
a link, not by "it compiled cleanly." Check what build system a vendored
library actually ships (`meson.build` and no `CMakeLists.txt` is a real,
not rare, case among widely-used C/C++ audio libraries) before assuming
the `add_subdirectory()` shape applies, and weigh source-list maintenance
against a second build-system dependency before picking direct
compilation over `ExternalProject_Add` for a library like this.

**A client library built from its git repository (`ExternalProject_Add GIT_REPOSITORY`, clone into
`third_party/<repo>`; qjs-modules `cmake/deps/BuildLib{PQ,MariaDB,SQLite}.cmake`, `BuildOpenSSL.cmake`)** adds
these, each hit for real:
- **`GIT_SUBMODULES ""` skips submodules only under policy CMP0097 NEW**, and a project with
  `cmake_minimum_required(VERSION 3.5)` has it OLD, so OpenSSL's test-only submodules (gigabytes) were cloned anyway.
  Wrap the clone: `cmake_policy(PUSH)`, `cmake_policy(SET CMP0097 NEW)`, `ExternalProject_Add(...)`, `cmake_policy(POP)`.
- **A dependency two scripts need (zlib for libarchive and OpenSSL, OpenSSL for libpq and MariaDB) goes through one
  `use_<dep>(BINARY SUFFIX PIC)` macro** that picks the system copy or builds it once per SUFFIX
  (`if(NOT TARGET <dep>_${SUFFIX})`), and sets `<DEP>_LIBRARIES_${SUFFIX}` plus `<DEP>_DEPENDS_${SUFFIX}` for DEPENDS;
  two `build_<dep>()` calls for one SUFFIX die on a duplicate target name.
- **Run an autotools or make build with `find_program(MAKE_PROGRAM NAMES gmake make)`, not `CMAKE_MAKE_PROGRAM`**:
  under the Ninja generator the latter is ninja, which has no build file in the library's tree.
- **A static archive built against a static OpenSSL with zlib needs `-lz -ldl -lpthread` in the consumer's configure**
  (`LIBS=...`): libpq's `AC_CHECK_LIB(crypto, ...)` fails with undefined `inflate` otherwise. Export the same libraries
  as plain flags (`<DEP>_LINK_FLAGS_${SUFFIX}`) next to the imported-target list.
- **PostgreSQL's static `libpq.a` leaves `pg_char_to_encoding` and friends to `libpgcommon_shlib.a` and
  `libpgport_shlib.a`** (the plain `libpgcommon.a` only has the `_private` names), so link the `_shlib` pair, in the
  order libpq, pgcommon_shlib, pgport_shlib. `make -C src/interfaces/libpq all-static-lib install-lib-static` builds
  only the static library and does not install `libpq-fe.h`: copy it (and `libpq-events.h`) yourself.
- **MariaDB Connector/C 3.4.9 has no build without a TLS library** (`WITH_SSL=OFF` ends in "Invalid TLS/SSL option"),
  so its script always needs OpenSSL. SQLite from git needs `tclsh` for `make sqlite3.c`; compile only that file.
- **Prove the from-git path by linking, not by building**: compile a small program including every header and calling
  one function per library against the archives (static) and with `-shared -Wl,-z,defs` (PIC), then `qjsm -e
  'import(...)'` each module; `ldd -r` on a module `.so` shows undefined symbols a successful build hides.

**A system library built with meson (libcamera) and consumed by a subproject that runs its own `pkg_check_modules(REQUIRED)`**
(qjs-opencv `cmake/BuildLibcamera.cmake`) must be built at configure time with `execute_process`, not `ExternalProject`,
because the `.pc` and headers have to exist while the subproject is configured. Hit for real:
- an unquoted `AUTO` is a TRUE constant to `if()`: resolve an ON/AUTO/OFF option into a plain ON/OFF normal variable and keep
  the user's text in the cache; never FORCE the resolved OFF into the cache
- `list(REMOVE_ITEM SOURCES name.cpp)` does nothing after `file(GLOB ...)` (absolute paths); use `list(FILTER ... EXCLUDE REGEX)`
- `ninja` on PATH may be depot_tools' launcher script, which puts its own python3 first and breaks meson code generators:
  `find_program` in `/usr/bin` first and export `NINJA`
- `meson install` strips rpaths, so a bundled `libpisp.so` is not found by `libcamera.so`: link it into the consumer with
  `-Wl,--no-as-needed` so it lands in the consumer's NEEDED list
- a find macro that treats "unchanged prefix" as "no hint" falls back to the system copy once its found-flag is cleared;
  keep the cached prefix as the hint until something was resolved from it
- a pkg-config consumer sees a scratch prefix only through `PKG_CONFIG_PATH`: set it in every configure, not only the one that resolved it

**A worth-extracting shared helper, not seven copies of the same
logic:** six of these seven libraries need the exact same
system-detection chain and the exact same static+PIC-forcing
`add_subdirectory()` dance; `cmake/VendoredLibrary.cmake`'s
`vendored_find_system_library()`/`vendored_build_static_subdirectory()`
functions hold that logic once, and every `Find*.cmake`/`Build*.cmake`
pair above is a thin, library-specific configuration of them (header
name, library name(s), `pkg-config` module name, extra system
dependencies, any source patch needed). Extracting this only became
worth doing at seven libraries - for one or two vendored libraries in a
smaller project, writing the system-detection chain and the
static+PIC-forcing `add_subdirectory()` dance directly in each
`Find*.cmake` is simpler and clearer than adding an indirection layer
for its own sake.

**When the vendored dependency is `ExternalProject_Add`-built (a full
nested CMake project configured/built as its own separate step, not
`add_subdirectory()`), "always static+PIC" above is a choice, not a
requirement - and sometimes the wrong one.** A PIC static archive links
into anything (a final executable, another `.so`) with no functional
cost beyond the position-independence overhead itself, so reusing
"always static+PIC" for an `ExternalProject_Add`-built dependency too is
fine, and simplest, when a module builds only `BUILD_SHARED_MODULES` or
only `BUILD_STATIC_MODULES` (section 21), or doesn't care about that
overhead on the static side. It stops being sufficient the moment a
module offers *both* `BUILD_SHARED_MODULES` and `BUILD_STATIC_MODULES`
*and* the vendored dependency is large enough, or the project cares
enough about a lean non-PIE static artifact, that forcing PIC onto every
object file feeding `quickjs-<name>.a` is unwanted.
`qjs-lws`'s vendored `libwebsockets` (pulled in via `ExternalProject_Add`
specifically because it's a full nested CMake project with its own
configure/build steps, unlike this section's `add_subdirectory()`
libraries) hits exactly this: PIC on `lws.so`'s share of it is required,
PIC on `quickjs-lws.a`'s share of it is pure waste.

The mechanism, `qjs-lws/cmake/BuildLibwebsockets.cmake`'s
`build_libwebsockets()` + `qjs-lws/CMakeLists.txt`'s `BUILD_LIBWEBSOCKETS`
block:
- `build_libwebsockets(TARGET <name> PIC <ON|OFF>)` takes a `TARGET` name
  and a `PIC` flag, builds into `${CMAKE_CURRENT_BINARY_DIR}/<name>`
  (never a fixed shared binary dir) and forwards `PIC` straight to the
  vendored project's own PIC-toggle CMake option
  (`-DLWS_STATIC_PIC:BOOL=${PIC}` here - whatever the equivalent option
  is called in a different vendored project). The per-`TARGET` binary
  dir isn't cosmetic: two builds from the one vendored source checkout
  need two separate `BINARY_DIR`s, since a single `ExternalProject_Add`
  binary dir can't hold two different `-fPIC` object trees at once (the
  `SOURCE_DIR` *can* stay shared between both - confirmed safe as long
  as any patch step applied to it is idempotent, e.g. checks
  `git apply --reverse --check` before applying, since each
  `ExternalProject_Add`'s own patch-step stamp is per-`BINARY_DIR` and
  both builds will otherwise try to reapply the same patch to the one
  shared source tree).
- When both `BUILD_SHARED_MODULES` and `BUILD_STATIC_MODULES` are ON, the
  including project's `CMakeLists.txt` calls `build_libwebsockets()`
  *twice* - `TARGET websockets_shared PIC ON` and
  `TARGET websockets_static PIC OFF` - producing two independent
  `ExternalProject_Add` targets, each with its own include/library
  directory. With only one of the two module flavors enabled, a single
  call suffices.
- Each call stashes its own result in per-target output variables
  (`<name>_LWS_INCLUDE_DIR`/`_LWS_LIBRARY_DIR`/`_LWS_LIBRARIES` here -
  name them after whatever the vendored library actually is), **not
  `CACHE`d** - a `CACHE` variable set without `FORCE` silently keeps the
  *first* call's value on a second call in the same configure, which
  would otherwise leave both module flavors linking against whichever
  variant happened to build first. The including project's own
  module-linking macro (section 21's `TARGET_LINK`-style macro) then
  copies the matching variant's values into whatever plain variable name
  it already uses for that dependency, right before linking each of the
  shared/static module targets - so the one link-time macro that already
  existed for sections 20/21 doesn't need to know two vendored builds
  exist at all.
- **Don't reuse the module's own bare link-library name as an
  `ExternalProject_Add` target name.** `target_link_libraries()` treats a
  bare argument that also matches an existing CMake target specially,
  and an `ExternalProject_Add`-created custom target isn't a linkable
  library type - so if the vendored library's plain name (`websockets`
  here, from the `-lwebsockets` already present in the libraries list
  passed to `target_link_libraries()`) is also used as the
  single-build-case `ExternalProject_Add` target name, the link step
  fails outright (*"Target \"websockets\" of type UTILITY may not be
  linked into another target"*) as soon as those two collide. Confirmed
  the hard way building this exact pattern: naming the single-build-case
  target `websockets` (matching the library name for symmetry) broke the
  plain, already-working default `BUILD_SHARED_MODULES`-only
  configuration. Name it something that can't collide with any linked
  library name instead (`libwebsockets` here for the single-build case,
  or the `_shared`/`_static`-suffixed names for the dual-build case).

Reference implementation: `qjs-lws/cmake/BuildLibwebsockets.cmake`
(`build_libwebsockets()`) + `qjs-lws/CMakeLists.txt`
(`BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES` orchestration; its
`TARGET_LINK` macro applies section 21's `quickjs-<name>.a`/`.cmake`
naming and `QUICKJS_<UNAME>_LIBRARIES`/`_LINK_FLAGS` sidecar convention
on top of whichever vendored-dependency variant it's linking against).

**Patching a vendored library, two traps** (qjs-sound): a header may exist twice (sndobj `src/Lp.h` and
`include/SndObj/Lp.h`, a quoted include takes the first), so patch both; and `ExternalProject_Add` does not rebuild
after a source edit, so to see a test fail without a patch build its binary dir (`cmake --build <build>/third_party/<lib>`).

**A vendored CMake project's "library only" option may still build tools and install into your prefix.**
midifile's `BUILD_MIDILIBRARY_ONLY=ON` still built `midi2beep` and added `install(TARGETS ...)` rules that
would land in this project's install tree; `add_subdirectory()` of such a project is wrong. Compile the
library sources in a `Build<Lib>.cmake` of your own (`add_library` of the listed `src/*.cpp`, PIC, `-w`,
include dir PUBLIC), the way `cmake/deps/BuildMidifile.cmake` in qjs-sound does (checked 2026-12-05).
