# linux-glibc

Raspberry Pi and other Debian-style glibc boards. Definition: [../../targets.yaml](../../targets.yaml) (`linux-glibc`). Bullets: `[seeded]` = not yet run here.

## Identity
- `[seeded]` Triples: Pi 3/4/5 64-bit `aarch64-linux-gnu`; 32-bit userland `arm-linux-gnueabihf` (armv7) or, Pi 1/Zero, armv6 hard-float; plain x86 boards `x86_64-linux-gnu`.
- `[seeded]` **Kernel arch is not userland arch**: a 64-bit kernel can run a 32-bit Raspberry Pi OS. `uname -m` says `aarch64`; `dpkg --print-architecture` (or `file /bin/ls`) says `armhf`. Build for the userland arch.

## Build
- `[seeded]` Native on the board: fine for small projects, slow for big ones; use `ninja`, `ccache`, or distcc.
- `[seeded]` Cross: `apt install gcc-aarch64-linux-gnu` (or `gcc-arm-linux-gnueabihf`), plus a sysroot to get the board's real libs: `rsync -a --safe-links <user>@<host>:/{lib,usr/include,usr/lib} sysroot/` then fix absolute symlinks (`symlinks -rc sysroot`), build with `--sysroot=sysroot` / `CMAKE_SYSROOT`. Helper in rsenn projects: `cfg-aarch64`. Hub: [activities/build.md](../activities/build.md).
- `[seeded]` Match the board's glibc: a binary built against a newer glibc than the board's fails with `GLIBC_2.xx not found`. The rsynced sysroot avoids it.

- `[verified 2026-11-25]` Cross build without a gcc cross package: host `clang` + `lld` with `CMAKE_C_COMPILER_TARGET=aarch64-linux-gnu` and `CMAKE_SYSROOT=<sysroot copy>` (`CMAKE_EXE/SHARED/MODULE_LINKER_FLAGS_INIT=-fuse-ld=lld`; find-root modes `LIBRARY`/`INCLUDE` `BOTH` so a prefix outside the sysroot is found). A shared module built that way needed only GLIBC_2.17 and ran on a glibc 2.36 board. A small example toolchain file: qjs-ort `tools/aarch64-clang.toolchain.cmake`.
- `[verified 2026-11-25]` `UseMultiArch.cmake` (the copy in the qjs-* projects) runs `${CMAKE_C_COMPILER} -dumpmachine` without the target flag and names the HOST triplet for the library dir when cross compiling with clang: set `CMAKE_ARCH_LIBDIR` (and `CMAKE_LIBRARY_ARCHITECTURE`) in the toolchain file.
- `[verified 2026-11-25]` A vendor package copied into a sysroot may lack the SONAME link (`libfoo.so`, `libfoo.so.1.2.3` but no `libfoo.so.1`): install the real file under the SONAME (`readelf -d` shows it), not under the name of a version glob, or the loader says `libfoo.so.1 => not found`.

## Test
- `[verified 2026-11-20]` Cross from an x86_64 host with no cross gcc: host `clang --target=aarch64-linux-gnu --sysroot=<copy of the Pi's /usr> -fuse-ld=lld` (clang 22, lld). Copy the Pi's `usr/include`, `usr/lib` (keep `usr/lib/gcc` and `usr/include/c++`: crt files, libgcc, libstdc++ headers) and `usr/share/pkgconfig` with rsync once instead of building over an sshfs mount (about 1.2 GB; js-engines `make sysroot-pi`), make absolute symlinks relative, and add `/lib -> usr/lib` inside the copy. pkg-config needs `PKG_CONFIG_SYSROOT_DIR` and `PKG_CONFIG_LIBDIR=<sysroot>/usr/lib/aarch64-linux-gnu/pkgconfig:...`. `cfg-aarch64` (c-utils/cfg.sh) does all of it; a zlib hello built that way ran on the Pi 4 (zlib 1.2.11). Trap: the Pi OS tree can be a mix of releases (os-release said bullseye, libc.so.6 was glibc 2.36), so do not guess its glibc from `os-release`; read `libc.so.6`.
- `[verified 2026-11-21]` Trap of the clang cross route: a CMake toolchain file with only `CMAKE_C_COMPILER_TARGET` and `CMAKE_CXX_COMPILER_TARGET` assembles `.S` files for the host (OpenCV's `3rdparty/mlas` AArch64 `.S` failed with `unknown use of instruction mnemonic without a size suffix` on `add x13,x2,x7,lsl #2`). Also set `CMAKE_ASM_COMPILER clang` and `CMAKE_ASM_COMPILER_TARGET`. `cfg-aarch64` and qjs-opencv's `build-opencv.sh pi-cross` do now.
- `[verified 2026-11-21]` Trap of the clang cross route: Debian's TBB 2020.3 headers (`libtbb-dev`, `tbb/task.h:590` `kind_type(bound+1)`, out of the enum's range) are a hard error for clang >= 16 (`in-class initializer for static data member is not a constant expression`); `-Wno-enum-constexpr-conversion` only turns one diagnostic into a warning and the error stays. Cross builds with clang therefore must not use that TBB (OpenCV: `-DWITH_TBB=OFF`, pthreads backend); a native build with the Pi's own gcc compiles it. Do not patch the sysroot copy.
- `[verified 2026-11-21]` Two more traps of building OpenCV 5.1 against a Pi sysroot copy: (1) the Pi's system libavif is 0.8.4, too old for OpenCV's `grfmt_avif.cpp` (no `avifDecoder::diag`/`strictFlags`): `-DWITH_AVIF=OFF`. (2) A `-dev` package's CMake config that names files not copied into the sysroot (OpenJPEG: `opj_decompress`, `libopenjpip*`) leaves the package half found: the configure only warns, then `openjpeg.h` is missing at compile time. Either copy the files the config references or let the project build its bundled copy (`-DBUILD_OPENJPEG=ON`); grep the configure log for `references the file` after every sysroot refresh.
- `[verified 2026-11-21]` ONNX Runtime for an OpenCV 5.1 aarch64 cross build: OpenCV's `DOWNLOAD_ONNXRUNTIME` fetches `github.com/microsoft/onnxruntime/releases/download/v<ver>/onnxruntime-linux-aarch64-<ver>.tgz`, which was a 404 from the workstation for every version tried (1.21 to 1.32; the repo page itself 404ed too). Workaround: the NuGet package `microsoft.ml.onnxruntime` (api.nuget.org flat container) holds `runtimes/linux-arm64/native/libonnxruntime.so` (needs only glibc 2.28, GLIBCXX 3.4.22) and `build/native/include/*`; repack them as `onnxruntime-linux-aarch64-<ver>/{include,lib}` into `$OPENCV_DOWNLOAD_PATH/onnxruntime/onnxruntime-linux-aarch64-<ver>.tgz` (default `<opencv>/.cache`) and configure with `-DWITH_ONNXRUNTIME=ON -DDOWNLOAD_ONNXRUNTIME=ON -DONNXRUNTIME_VERSION=<ver>`. `-DONNXRT_ROOT_DIR` alone does not work: dnn/CMakeLists tests `HAVE_ONNXRUNTIME` (never set by FindONNX) and the download branch overwrites the cache entry. Delete `CMakeCache.txt` instead of editing it with sed (orphaned comments break the parse).
- `[seeded]` Real: copy over and run via [ssh](../transports/ssh.md). Smoke: `qemu-aarch64 -L /usr/aarch64-linux-gnu ./prog` (`qemu-user-static`, `binfmt`) on the build host: reports "smoke-tested under qemu", not "tested on device". Hub: [activities/test.md](../activities/test.md).

- `[verified 2026-11-25]` Smoke test before the board: `qemu-aarch64 -L <sysroot> <exe> ...` with `LD_LIBRARY_PATH` set to the staged library directories (host absolute paths work when they do not exist under the sysroot); running the binary directly via binfmt fails with `Could not open '/lib/ld-linux-aarch64.so.1'`. Report such a run as emulated; then copy a tarball of just the needed files to the deploy dir, set `LD_LIBRARY_PATH` to its `lib/` (an absolute RUNPATH of the build host does not exist there) and run the suites on the board.

## Debug
- `[seeded]` `gdbserver :<port> ./prog` on the board, `gdb-multiarch` on the host: `set sysroot <sysroot>`, `file ./prog` (unstripped), `target remote <host>:<port>` ([remote-debug](../transports/remote-debug.md)). Or just `gdb` on the board over ssh. Core dumps: `ulimit -c unlimited`, `coredumpctl`.

## Trace
- `[seeded]` `strace -f -tt -o log`, `ltrace`, `perf record -g` / `perf stat` (`linux-perf` package), `bpftrace` (kernel dependent), `journalctl -f`, `dmesg -w`. Hub: [activities/trace.md](../activities/trace.md).

## Instrument
- `[seeded]` gcc/clang ASan, UBSan, TSan work natively on aarch64; `valgrind` is available on Debian ARM. `gcov`/`--coverage`: copy `.gcda` back and merge on the host. Hub: [activities/instrument.md](../activities/instrument.md).

- `[verified 2026-11-25]` SpiderMonkey ESR 153 cross-built on the workstation for the Pi (`SYSROOT=~/sysroots/pi ./build-spidermonkey.sh` in js-engines: host clang + lld, `--target=aarch64-linux-gnu --with-sysroot`, rust target `aarch64-unknown-linux-gnu` from rustup; 10 minutes at 8 jobs) and run there inside a bundle (`~/ci-work/deploy/qjs-sm-pi`: qjs-sm, the adapter as `libquickjs.so.1.4`, opencv.so, aubio.so, OpenCV 5.1 libs; 123 MB unpacked, 46 MB tar.gz): a QuickJS DSP script (aubio onsets and pitch) and a CV script (blur, Canny) gave the same output as on qjsm. The mach build's final smoke test of the aarch64 `js` exits 255 on the workstation unless `QEMU_LD_PREFIX=<sysroot>` is set; the build itself is fine.
- `[verified 2026-11-25]` Cross builds of qjs-* projects: (1) a cross-built `qjsc` run through binfmt qemu-user needs `QEMU_LD_PREFIX=<sysroot>` ("aarch64-binfmt-P: Could not open '/lib/ld-linux-aarch64.so.1'"); (2) a library prefix outside the sysroot (staged OpenCV) is invisible to `find_package` because the toolchain file restricts roots to the sysroot: c-utils `cfg-aarch64` takes `CROSS_FIND_ROOT=<prefix-root>`; (3) vendored dependency sub-builds (qjs-sound's fftw3, aubio; qjs-modules' libpq, libmariadb) do not inherit the cross toolchain and build for the host, so linking fails with "incompatible with aarch64linux": use the sysroot's libraries (`-DBUILD_AUBIO=OFF -DBUILD_FFTW3=OFF -DAUBIO_HAVE_FFTW3=1 -DAUBIO_INCLUDE_DIRS=... -DAUBIO_LIBRARIES=...`); (4) `exif-find` of qjs-opencv does not build against the Pi's Exiv2 (no `enableBMFF`) and qjs-sound's `quickjs-sndfile.c` fails with an incomplete `JSCFunctionListEntry[]` sizeof: build the module targets only (`cmake --build . --target quickjs-opencv` / `qjs-aubio`).

## Package
- `[seeded]` `.deb` (cpack `-G DEB` with `CPACK_DEBIAN_PACKAGE_ARCHITECTURE=arm64|armhf`, or `dpkg-deb --build`), or `tar.gz`. Hub: [activities/package.md](../activities/package.md).

## Transfer
- `[seeded]` `rsync -az -e ssh`, `scp`, sshfs ([sshfs](../transports/sshfs.md)); build on the host into the mount, run on the board. Hub: [activities/transfer.md](../activities/transfer.md).

- `[verified 2026-11-15]` A Pi's userland can be older than the current Raspberry Pi OS: read `/etc/os-release` and `ldd --version` before choosing a sysroot or container (one board ran Debian 11 bullseye, glibc 2.31, cmake 3.18.4, gcc 10.2, 1.8 GB RAM). A matching sysroot without copying from the board: a `debian:<release>` arm64 image (`docker run --platform linux/arm64`, qemu-user) with the `-dev` packages installed, exported to a directory.
- `[verified 2026-11-15]` Host clang with lld cross-compiles to aarch64 without a gcc cross package: `clang --target=aarch64-linux-gnu --sysroot=<dir> -fuse-ld=lld` (clang 22, lld on the host); pairs with `qemu-aarch64 -L <sysroot>` for smoke tests.

## Gotchas
- `[seeded]` Headless first boot: enable ssh with an empty `ssh` file in the boot partition, user via `userconf.txt` or the imager; serial console needs `enable_uart=1` ([serial](../transports/serial.md)).
- `[seeded]` SD card wear: keep build trees and logs on tmpfs or an external disk.
- `[seeded]` Throttling under load (check `vcgencmd get_throttled`) makes timing tests flaky.

## See also
[musl](musl.md) · [ssh](../transports/ssh.md) · [serial](../transports/serial.md) · [vnc](../transports/vnc.md)
