# Reference map

Part of the `quickjs-native-bindings` skill. A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## Reference map: where each pattern came from

| Pattern | Primary source |
|---|---|
| Function-only module, class w/ ctor+finalizer+magic getters | `quickjs/examples/fib.c`, `quickjs/examples/point.c` |
| ArrayBuffer/serialization interop | `quickjs/tests/bjson.c` |
| Prototype/proto-splice, probe-and-discard fallback chain, exotic-style typed-array marshalling library, JS_OBJECT_DEF-adjacent flag export | `qjs-nanovg` |
| C++ hierarchy via type-erased smart pointer (Strategy C) | `qjs-opencv` |
| `argv` bounds-check bug, `cv::Ptr` finalizer-bypass bug (9 instances) | `qjs-opencv/BUGS`: `minmaxloc-argv-out-of-bounds-read`, `cvptr-finalizer-bypasses-refcount-release` |
| Auxiliary `utils.[ch]` pair for type-conversion/array-marshalling helpers, mirrors `cv::_InputOutputArray` | `qjs-nanovg/nvgjs-utils.{c,h}`, `qjs-lws/js-utils.{c,h}`, `qjs-modules/{include,src}/*-utils.{h,c}`, `qjs-opencv/include/js_inputoutputarray.hpp` |
| Realtime/non-JS-thread callback danger, blocking-I/O sidestep | `qjs-sound/quickjs-portaudio.c` vs PortMidi's ALSA backend (`doc/portmidi.md`) |
| `JSClassID` collision across two coexisting QuickJS cores | `qjs-opencv/BUGS`: `std-file-methods-broken-after-opencv-import` |
| C++ hierarchy, one class ID per level + magic constructor (Strategy A) | `qjs-sound/quickjs-stk.cpp` |
| C++ hierarchy, one class ID per leaf + JS_SetPrototype chain (Strategy B) | `qjs-sound/quickjs-labsound.cpp` |
| Exotic classes (`JSClassExoticMethods`) | `qjs-sound/quickjs-portaudio.c` (`PaDevices`) |
| Callback-from-C bridging, leak gotcha | `qjs-glfw` |
| Poll-based alternative to callbacks | `qjs-rgfw` |
| Struct-by-value duck-typed conversion, varargs bridging, JS_OBJECT_DEF at scale | `qjs-imgui` |
| `_wrap`/`_fromobj` naming pair for struct-by-value conversion helpers | `qjs-lws/lws-context.c` (`client_connect_info_fromobj`, `lwsjs_socket_wrap`), `qjs-sound/quickjs-portaudio.c` (`doc/portaudio.md`'s planned `js_pastreamparameters_fromobj`) |
| Promise-from-callback bridging, reusable JSCallback/ResolveFunctions helpers | `qjs-lws`, `qjs-net` |
| JS closure to raw C function pointer trampoline | `qjs-ffi` |
| `Symbol.toStringTag` on every class | `qjs-nanovg`, `qjs-sound` (`quickjs-stk.cpp`, `quickjs-portmidi.c`), `qjs-opencv` (dozens of classes) |
| CMake wiring for a vendored library (system-or-source, static+PIC), `CMP0077`/target-name/header-vs-library-check gotchas | `qjs-sound/cmake/VendoredLibrary.cmake`, `cmake/Find*.cmake`/`Build*.cmake` (portaudio, portmidi, sndfile, samplerate, soundtouch, aubio, rubberband) |
| Dual shared+static module build from one source list, `quickjs-<name>.a` + `quickjs-<name>.cmake` transitive-deps sidecar | `qjs-ffi/CMakeLists.txt` (`BUILD_STATIC_MODULES`, single-module reference implementation, `QUICKJS_FFI_LIBRARIES`-style variables); `qjs-imgui/CMakeLists.txt` (`BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES`) + `qjs-imgui/cmake/QuickJSModule.cmake` (`make_module()`/`write_module_cmake()`, shared-helper reference implementation, `${VNAME}_STATIC_LIBRARY`-style variables); `qjs-lws/CMakeLists.txt` (pre-existing single-project `TARGET_LINK` macro extended in place, `QUICKJS_LWS_LIBRARIES`/`QUICKJS_LWS_LINK_FLAGS`) |
| `quickjs_module_options()` macro (shared `BUILD_SHARED_MODULES`/`BUILD_STATIC_MODULES` names across the whole monorepo) | `qjs-glfw/cmake/QuickJSModule.cmake` (new file, macro only, no `make_module()`); `qjs-imgui/cmake/QuickJSModule.cmake`, `qjs-lws/cmake/QuickJSModule.cmake`, `qjs-modules/cmake/QuickJSModule.cmake` (macro added alongside each project's own pre-existing `make_module()`) |
| `ExternalProject_Add`-built vendored dependency needing two builds (PIC for the shared module, non-PIC for the static one) instead of "always static+PIC", `ExternalProject_Add` target-name-vs-link-library-name collision | `qjs-lws/cmake/BuildLibwebsockets.cmake` (`build_libwebsockets(TARGET ... PIC ON\|OFF)`) + `qjs-lws/CMakeLists.txt` (`BUILD_SHARED_MODULES AND BUILD_STATIC_MODULES` orchestration); `qjs-glfw/cmake/BuildGLFW.cmake` (`build_glfw(SOURCE BINARY SUFFIX PIC)`, plus the one-time-source-prep-vs-per-variant-build split that avoids two `ExternalProject_Add`s racing a clone against the same submodule dir, and patching a vendored `CMakeLists.txt`'s own hardcoded `POSITION_INDEPENDENT_CODE ON` target property instead of trusting `CMAKE_POSITION_INDEPENDENT_CODE` alone) |

Every citation in this document is file:line-sourced from those trees at
the time this skill was written; treat line numbers as approximate if the
source has moved on, but the patterns themselves are stable QuickJS API
usage, not project-specific.
