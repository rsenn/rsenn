# Build tools

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

### genmakefile — quick compile-check tool

`/usr/local/bin/genmakefile` (source: `../c-utils/genmakefile.c`, sibling
to the project dirs). Generates build files for many toolchains/compiler
frontends and make-program flavors (`-m make/ninja/mplab/mplabx/shell/...`)
— for this role, the relevant compiler types are `-t xc8` and `-t sdcc`.

**Never add its generated output to a project repo** — it's a throwaway
quick-compile-check tool, not a build system generator for these
projects (`pictest`/`lc-meter` already have their own hand-maintained
`build/*.mk`). Its real value: a genmakefile command line is itself a
**source of truth artifact** — by construction it has to name every
source file, every `-I` include path, and every `-D` define the build
needs, so writing one out is a good way to double check (or discover)
exactly what a given firmware source actually needs to compile.

Confirmed real invocation shape (from `pictest/gen-mk.sh` and
`lc-meter/gen-mk.sh`, both scripts sweep the full chip/compiler/
build-type/make-program matrix — this is the pattern, adapt the
sources/defines per program):

```
genmakefile -t xc8 -m make \
  -I. -Ilib -Isrc \
  <PROGRAM>.c lib/*.[ch] src/config-<CHIP>.h src/config-bits.h src/*.c \
  -DUSE_TIMER0=1 -DUSE_UART=1 ... \
  --create-bins --no-create-libs \
  --debug \
  --chip=<CHIP> \
  -o <PROGRAM>-<CHIP>-<COMPILER>-<BUILD_TYPE>.mk
```

**Generic strategy for building a genmakefile command line for a given
firmware source — TBD, not yet fully worked out.** The intended method
(per the user, still to be validated/refined against real projects, one
program at a time):
1. Start from the `main()`-containing source (`src/<name>.c` in
   `pictest`, `<Name>.c` at the project root in `lc-meter`).
2. Scan it (and whatever it `#include`s) for `USE_*` preprocessor
   defines it needs or optionally supports — these drive which `lib/*.c`
   files actually need compiling in, and go on the `-D` list.
3. Cross-check against the project's own build-system source of truth —
   `build/vars.mk` (both projects) and, where present, `build/targets.mk`
   (confirmed present in `lc-meter/build/`; **not present in
   `pictest/build/`** as of this writing — `pictest`'s per-program
   `_SOURCES`/`_DEFS` variables live directly in `build/vars.mk` instead,
   see `pictest.md`) — rather than re-deriving defines
   from scratch by reading source alone.
4. **A `-D` list isn't only what the main-entrypoint file itself
   references** — a `lib/*.c` module being linked in can have its own
   internal `USE_*` dependency that nothing in the application code ever
   calls directly. Confirmed concretely: `pictest`'s `lib/softpwm.c`
   hardcodes `timer1_init()` as its own internal tick source
   unconditionally (regardless of `lib/softpwm.h`'s `SOFTPWM_TIMER`
   macro, which turned out to be vestigial/unused by the real
   implementation) — so `USE_TIMER1` has to be defined for the link to
   succeed even though `rgbtest.c` itself never mentions Timer1 at all.
   Check every `lib/*.c` file actually being pulled in for its own
   `#if USE_*` guards, not just the top-level source, before finalizing
   a `-D` list.
5. **Before touching a prototype's design, confirm it against the
   CURRENT shared lib header it includes — don't trust the prototype's
   own comments or dead scaffolding.** Concretely: `pictest/src/rgbtest.c`
   referenced `SOFTPWM_ISR1/2/3`, `SOFTPWM_CHANNELS`, `SOFTPWM_MASK2/3` —
   none of which exist in the current `lib/softpwm.h` (single-port,
   fixed 3-channel). Tracing it back, `src/pictest.h` itself still has a
   large commented-out block sketching that exact multi-port scheme — it
   was planned once but never actually implemented in the library. A
   `main()`-containing source, once it's not brand new, can silently be
   written against an *aspirational* or *abandoned* library API rather
   than the real one — grep every macro/function the prototype uses
   against the header's actual current contents (or just try compiling
   it) before designing anything on top of it.
6. **`genmakefile` itself has now actually been run and checked**
   (2026-09-15, `pictest`, generating a standalone Windows/wine-targeted
   `xc8`+`gmake` Makefile for a new program, `glcdtest`, so it could be
   built via `wine cmd /c 'mingw32-make.exe <path>'` with `xc8.exe` for
   a `.cof` with full debug symbols/source references for Proteus). It
   works, but has one real, reproducible bug in its `xc8`+`gmake`
   backend: **the generated `CPPFLAGS`'s `-I` paths are relativized
   against `BUILDDIR`'s directory depth (e.g. 3 path segments in
   `-d some/nested/dir` yields `-I../../../lib`), but the compile
   recipe's own source-file prerequisites (e.g. `lib/foo.c`) are left
   project-root-relative** — inconsistent, since both are read by the
   same `$(CC) ... -I../../../lib ... -c lib/foo.c` command line
   invoked from the same directory (wherever `make` itself is run from,
   which is the project root when a generated `.mk` file is passed by
   path rather than `cd`'d into and doesn't itself `cd`). Confirmed via
   direct comparison at three different `-d` depths (0, 1, 3 segments)
   -- the `-I` prefix's `../` count exactly tracks `-d`'s segment count
   every time, while the recipe/prerequisite paths never change.
   **Workaround**: after generating, hand-edit the `CPPFLAGS` line back
   to the plain `-I` values originally passed on the command line
   (e.g. `-I. -Ilib -Isrc`) -- confirmed this produces a working build
   (real `xc8 v1.43` invocation, full link, valid `.cof` with symbol
   names and source paths readable via `strings`). Also observed but
   apparently harmless: the generated implicit pattern rule for `.p1`
   files has a stray leading `:` (`: $(BUILDDIR)%.p1: %.c`) -- GNU make
   accepted it without error or warning in this run, sitting alongside
   working explicit per-object rules that take precedence anyway; not
   pinned down further since it never actually caused a problem.
   Everything else about the tool matched the reference invocation
   shape at the top of this section: `--chip=`, `--debug`/`--release`,
   `--create-bins --no-create-libs`, and `-m gmake` (not `-m make`,
   which `genmakefile --help` calls "Other make" -- `gmake` is the
   correct type for a real GNU-make-compatible program like
   `mingw32-make.exe`) all worked exactly as documented.

   **Two more real findings from a follow-up run the same day, adding
   `-s mingw` (`--system`) to the same invocation** — done specifically
   because the target really is Windows (`xc8.exe`/`mplink.exe` via
   `wine cmd /c 'mingw32-make.exe ...'`, no MSYS/coreutils on the
   Windows side), so the generated recipes must use `cmd.exe` builtins,
   not `test`/`mkdir -p`/`rm -f`. **Both since fixed by the user
   upstream in their own `genmakefile` fork (`../c-utils`, rebuilt and
   reinstalled to `/usr/local/bin/genmakefile` 2026-09-16) and confirmed
   fixed here by regenerating and re-testing** — a real case of this
   skill's own bug report round-tripping back into a fix, worth noting
   as precedent, not just recording the bugs themselves:
   - `-m gmake` now correctly emits `IF NOT EXIST <dir> MKDIR <dir>`
     (one line per path level, e.g. three chained lines for a
     3-segment `-d`) and `DEL /F <path>` with backslash separators
     already applied -- no more hand-editing needed for this part.
     Re-confirmed via real `wine cmd` that the exact chained
     `IF NOT EXIST a MKDIR a && IF NOT EXIST a\b MKDIR a\b && ...`
     output pattern creates every directory level correctly.
   - The bogus `EXTRA_LIBS = libkernel32.lpp` from `-s mingw` (meant for
     a native Win32 EXE target, meaningless for a PIC `.cof`, previously
     a real `mplink` link failure) is gone -- `EXTRA_LIBS` is no longer
     emitted at all for this compiler type.
   - **One of the three original findings is NOT fixed yet**: the `-I`
     paths in `CPPFLAGS` are still computed relative to `BUILDDIR`'s
     depth, inconsistent with every source-file prerequisite (which
     stays invocation-dir-relative) -- confirmed still reproducible
     with the rebuilt tool, and pinned down to the exact root cause by
     reading the (now-available) modular source tree directly:
     `../c-utils/src/genmakefile/includes.c`'s `includes_cppflags()`
     calls `path_relative_to(absdir.s, dirs.build.sa.s, &arg)` (line
     ~103, anchored on `dirs.build`), while
     `../c-utils/src/genmakefile/sources.c` anchors every source-file
     path on `dirs.this` instead (the invocation directory) -- two
     different anchors for the same command line.
     **Update, same day, after yet another rebuild+reinstall
     (`/usr/local/bin/genmakefile` mtime moved from 00:20 to 00:51):
     this is now fixed too.** Re-ran the identical invocation several
     times (varying `-d` depth, pre-existing vs. fresh `BUILDDIR`, an
     absolute vs. relative `-o`) and `CPPFLAGS` came out
     project-root-relative (`-I. -Ilib -Isrc`) every time -- so all
     three original findings are resolved as of this binary. The
     hand-edit workaround is no longer needed; `pictest`'s
     `glcdtest-18f25k50-xc8-{debug,release}.mk` were regenerated clean
     (byte-identical to a pure `genmakefile` run, no manual patching)
     and rebuild correctly both via the native Linux `xc8` and via real
     `wine cmd`+`mingw32-make.exe`+`xc8.exe`. **Caution for next time**:
     given how many rebuilds happened in one day, always regenerate and
     diff against a known-buggy sample rather than trusting this
     write-up's "still broken" claims at face value -- confirm current
     behavior directly before either applying or skipping the
     workaround.
   - Also worth knowing for next time: the tool's own source moved from
     a single `genmakefile.c` to a modular tree under
     `../c-utils/src/genmakefile/*.c` (`includes.c`, `sources.c`,
     `rule.c`, `output.c`, etc.) at some point in this fix -- grep the
     whole `src/genmakefile/` directory, not just the top-level
     `genmakefile.c`, when tracing a specific behavior in the future.
   - A still-live gotcha independent of any of the above, confirmed via
     real `wine cmd` both before and after this fix round: `cmd.exe`'s
     `MKDIR`/`DEL` builtins reject forward-slash paths outright
     (`Path not found.`/`File not found.`, confirmed hands-on -- both a
     single-level `DEL /F a/*.p1` and a multi-level `MKDIR a/b/c`
     failed, while the backslash forms `DEL /F a\*.p1`/`MKDIR a\b\c`
     worked). This is real Windows/`cmd.exe` behavior, not a
     `genmakefile`/`wine` quirk -- any Windows-targeted Makefile recipe
     (whether hand-written or `genmakefile`-generated) needs backslash
     paths specifically for `cmd.exe` builtins, even though the same
     Makefile's `$(CC)`/`$(LINK)` compile/link recipes can keep forward
     slashes (XC8/`mplink` tolerate both). The rebuilt `genmakefile`
     now gets this right on its own (see above); if hand-editing a
     `MKDIR`/`DEL` recipe for any other reason, keep the *target name*
     forward-slash (so GNU make's own path matching against the
     compile/link rules stays consistent) but hardcode a literal
     backslash-converted path inside the recipe text itself rather than
     reusing `$@`.

   **End-to-end confirmation, same day (2026-09-16)**: the fixed
   `genmakefile` output (just the CPPFLAGS hand-edit on top) was
   actually run through `wine cmd /c 'mingw32-make.exe -f <the .mk>'`
   against the real Windows `xc8.exe`/`mplink.exe` (not just the native
   Linux `xc8` proxy check from the first round) and produced a working
   `.cof` with full debug symbols and source paths (`strings` on it
   shows `D:\Projects\pictest\src\glcdtest.c`, every function and local
   variable name) -- this is as close to "will this actually work for
   the user's real Proteus workflow" as this skill can verify without
   Proteus itself. **The load-bearing gotcha that made this work**: the
   default `~/.wine` prefix is NOT where `xc8`/`mingw32-make` actually
   live for this setup -- the real prefix is `WINEPREFIX=/mnt/data/.wine`,
   which has **no `Z:` drive at all** (confirmed: `~/.wine/dosdevices/`
   has `Z:`, `/mnt/data/.wine/dosdevices/` does not) and instead maps
   `D:` → `/mnt/data` and `M:` → `/mnt/data/msys64` (`winecfg`-configured
   drives, not wine's usual default root mapping). Concretely, from
   this project's own root:
   ```
   WINEPREFIX=/mnt/data/.wine wine cmd /c \
     "cd /d D:\Projects\pictest && M:\mingw64\bin\mingw32-make.exe -f glcdtest-18f25k50-xc8-debug.mk"
   ```
   Using bare `Z:\mnt\data\...` paths against the *default* prefix
   instead silently either resolves to a *different*, mostly-empty wine
   environment (no `xc8`, `where xc8` finds nothing) or intermittently
   fails outright (`Path not found.` / "Can't recognize ... as an
   internal or external command", seen a few times switching back and
   forth between prefixes in the same session -- not fully root-caused,
   but the fix is the same either way: use the real prefix and its real
   drive letters, don't assume `Z:` is `/`). If `xc8`/`mingw32-make.exe`
   ever can't be found via a bare `wine cmd` invocation again, check
   `WINEPREFIX`/`echo %PATH%`/`dosdevices` before assuming the Makefile
   itself is broken -- this cost real back-and-forth before being
   isolated to the wine prefix/drive-mapping, not the build files.

   **SDCC backend, same day, same real-`wine` method**: generated
   `glcdtest-18f25k50-sdcc-{debug,release}.mk` with `-t sdcc -m gmake -s
   mingw` (otherwise identical invocation shape/defines to the `xc8`
   pair above) and ran both through the same
   `WINEPREFIX=/mnt/data/.wine wine cmd /c 'cd /d D:\Projects\pictest &&
   M:\mingw64\bin\mingw32-make.exe -f <file>'` pattern, against a real
   Windows SDCC 4.6.0 (`C:\SDCC\bin`) with gputils' `gplink.exe`
   (`C:\gputils\bin`) also on `PATH`. Both produced a working
   `<program>.cod` with real debug symbols (`strings` shows
   `src/glcdtest.c` and mangled function names like
   `_st7735r_draw_line`) -- no manual fixes needed at all this time
   (this was already past the `-s mingw`/`CPPFLAGS` fix round above).
   Two things worth knowing about this backend specifically:
   - **The two-step "compile each `.c` with `-c`, then link all the
     `.o` in one final `sdcc ... -o file.cod obj1.o obj2.o ...`
     invocation" pattern this backend generates matches the "reliable
     two-step form" already documented above (SDCC pic16 CLI gotchas)
     -- and it's `sdcc` itself doing the link, not a direct `gplink`
     call.** `sdcc`'s own driver auto-detects `gplink.exe` on `PATH`
     and invokes it internally (confirmed via the link step's own
     stdout: `message: Using default linker script
     "C:\gputils\lkr\18f25k50_g.lkr".`) -- no separate `gplink`
     Makefile rule is needed, unlike this project's own hand-written
     `build/sdcc.mk`, which does call `gplink` directly. Both are
     legitimate, working paths; `genmakefile`'s is simpler to generate.
   - `genmakefile`'s generic (non-compiler-specific) post-processing
     unconditionally appends `-O2` (or `-O1` for minsizerel) to
     `CFLAGS` for any non-debug build type, assuming a gcc-style `-O`
     flag -- SDCC doesn't have one (`--opt-code-speed` is what the
     sdcc-specific branch already adds instead). Harmless here: SDCC
     just emits `warning 117: unknown compiler option '-O2' ignored`
     and proceeds, but it's a real, reproducible quirk worth knowing
     about rather than mistaking for something wrong in the generated
     Makefile. `-DSDCC=1` (also auto-added, no underscore) and
     `-llibm18f.lib` (an unused floating-point math lib, since this
     program does no float math) are similarly harmless no-ops for this
     specific program, not something to "fix" preemptively.

### XC8 v2 (xc8-cc) command-line build of a MPLAB X project, bootloader hex

Verified 2026-11-04 on USB-Stack `CDC_Serial_UART_Example.X` (PIC18F25K50,
XC8 2.31 at `/mnt/data/opt/microchip/xc8/v2.31/bin`, pack
`/mnt/data/opt/microchip/mplabx/v5.35/packs/Microchip/PIC18F-K_DFP/1.3.84`).
Tools: `genmakefile -t xc8-cc --import-mplabx ...` and `ihextool vectors`
(see tool-registry `skill-uses.yaml` key `mcu-firmware-engineer`).

- **`-std=c90` makes XC8 2.31 ignore `__interrupt()`** (warning 1316 "attribute
  ignored", 967 "unused function isr"): the ISR is not linked, a USB firmware
  is dead. MPLAB X projects of the USB-Stack set `-std=c90`; build with c99.
  Always grep the compile output for 1316/967.
- **Bootloader-offset hex (`-mcodeoffset=0x2000`) does not run standalone**:
  erased flash is NOP, reset slides to 0x2000, but interrupt vector 0x0008
  slides into 0x2000 (restart). Fix: add `GOTO 0x2000/0x2008/0x2018` at
  0x0000/0x0008/0x0018 (`ihextool vectors -a 0x2000`). The USB-uC bootloader
  skips every block below `PROG_REGION_START` and ignores ID/config records
  (`bootloader.c` `safely_write_block`), so ONE `-universal.hex` serves both.
  Standalone flashing programs the hex config words (check with piccfg).
- **The bootloader forwards 0x0018 to 0x2018 unconditionally.** In XC8's
  single-ISR layout the ISR body starts at 0x2008 and 0x2018 is mid-code. Give
  0x2018 real code: `__interrupt(high_priority)` for the handler plus an EMPTY
  `__interrupt(low_priority)` function (+18 bytes). Do NOT call the shared
  handler from both ISRs: the compiler duplicates the call graph (+4 KB).
  Keep `IPEN=0`; with it set, an unserviced low-priority source storms.
- **How we use genmakefile for a vendor MPLAB X example (pattern, adopted
  2026-11-04):** keep the vendor project untouched, add `gen-<board>.sh`
  (cd to the project dir, `genmakefile -t xc8-cc -m gmake --import-mplabx
  nbproject/configurations.xml --mplabx-conf <CONF> --code-offset <hex>
  --create-bins -d build -o Makefile.<board> -D <BOARD>=1`) and the generated
  `Makefile.<board>`; commit both, never hand-edit the Makefile. Board-specific
  behaviour is one `#ifdef <BOARD>` block in the source (picstick: activity
  LED + low-priority ISR), not a fork. `genmakefile` supports gmake/make,
  ninja and shell for this (batch generated only); `-m ninja -o
  Makefile.ninja` + `ninja -f Makefile.ninja`, or `-m shell` + `sh`. Run it
  from inside the project: the hex depends on the source path spelling
  (relative vs absolute gave different RAM addresses in c-utils' test).
  Defaults for `XC8_BIN`, `DFP_DIR`, `IHEXTOOL`, `CODE_OFFSET` are in the
  file and overridable (`make IHEXTOOL=...`, `EXTRA_CFLAGS=-DX=1`). The
  installed `/usr/local/bin` genmakefile/ihextool may be older than c-utils
  main: use `GENMAKEFILE=~/Sources/c-utils/build/x86_64-linux-gnu/genmakefile`.
  Missing features go to the `c-utils` session (SendMessage) with a repro,
  not into a local wrapper.
- Free (non-licensed) XC8 ignores `-Os` ("optimization level 2" advisory);
  sizes are those of the free mode.

### piccfg — dump config word (fuse) settings from a hex file

`/usr/local/bin/piccfg` (source: `../c-utils/piccfg.c`).

```
piccfg <hex-file> <cfgdata-file>
```

| Flag | Meaning |
|---|---|
| `-h, --help` | show help |
| `-o, --oneline` | output oneliner |
| `-D, --no-default` | don't output settings with default value |
| `-d, --default` | output settings with default value |
| `-C, --no-comments` | don't output description comments |
| `-n, --name` | output register name |
| `-N, --no-name` | don't output register name |
| `-v, --verbose` | show verbose messages |

`cfgdata` files (one per chip) — confirmed real paths:
- XC8 v1.43: `/opt/microchip/xc8/v1.43/dat/cfgdata/<chip>.cfgdata`
- XC8 v4.00 (via MPLAB X device family pack): `/mnt/data/opt/microchip/mplabx/v6.35/packs/Microchip/PIC18F-K_DFP/1.16.308/xc8/pic/dat/cfgdata/<chip>.cfgdata`
  (the DFP path segment — `PIC18F-K_DFP` here — varies by chip family;
  confirmed for `18f25k50` only so far).

### pathtool — convert a Linux path to the Windows path wine sees

`/usr/local/bin/pathtool` (source: `../c-utils`). Useful whenever
driving a wine-hosted toolchain (XC8/mingw32-make under wine, see
`pictest.md`) from a shell script — computes the
drive-letter path a given wine prefix would actually resolve, instead
of hand-typing `D:\...`/`M:\...` paths (error-prone across prefixes
with different drive mappings, see the wine notes in `pictest.md`).

```
pathtool -a -w build/
D:\Projects\pictest\build
```

`-a` = absolute, `-w` = Windows-style output. Confirmed real (2026-09-16,
`pictest`, `roman@gniltag`).
