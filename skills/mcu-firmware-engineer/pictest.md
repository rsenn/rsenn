# Project notes: pictest

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

## Projects

### pictest — `/mnt/data/Projects/pictest` (also checked out at `/home/roman/Projects/pictest`)

Test firmware for several PIC boards/experiments.

- `src/*test.c` — sources with `main()` entrypoints.
- `lib/` — `libpicp`, the shared library submodule common to all PIC
  projects (this repo and `lc-meter` both use it).
- `build/*.mk` — GNU-make build system: `xc8.mk`, `sdcc.mk`, `htc.mk`
  (HI-TECH C — discontinued compiler, present for legacy reasons only),
  `vars.mk` (per-program `<program>_SOURCES`/`<program>_DEFS`, chip/baud/
  code-offset handling — the actual source of truth for what a program
  needs), `common.mk`. **No `build/targets.mk` in this project** (unlike
  `lc-meter`).
- `eagle/` — CAD/CAM files for the boards; `eagle/lbr/` — the EDA
  libraries (schematic/board parts) used by those designs.
- Build matrix example (top-level `Makefile`):
  ```
  BUILD_TYPES="debug release" CHIPS="18f252 18f2550 18f25k50" COMPILERS="xc8" PROGRAM=miditest make compile
  ```
  `CCDIR` must be passed as a `make` variable on the command line (not
  exported as a shell env var) when using a non-default SDCC install —
  the top-level `Makefile` drops an env-only `CCDIR` before it
  re-invokes `build/sdcc.mk`, silently falling back to whatever `sdcc`
  is on `$PATH`.
- Known real bug fixed here (not an SDCC version issue, despite first
  appearances): `lib/device.h` used to unconditionally emit an absolute
  `__config_word` at `0x2007` into *every* SDCC+PIC16 (`16f876a`)
  translation unit, so any multi-file link collided. Fixed via a
  `DEVICE_EMIT_CONFIG_WORD` opt-in macro, defined only by
  `src/config-bits.h` (included solely by top-level program files, never
  `lib/*.c`). Worth remembering as a general pattern: a "some other SDCC
  version might fix it" hypothesis is worth checking directly (multiple
  versions were installed and tested here) before assuming it's a
  compiler bug rather than something in this codebase's own headers.
- `build/xc8.mk`/`build/sdcc.mk` already run `piccfg` on every built
  `.hex` automatically as part of the normal build recipe (producing a
  matching `.cfg` file next to it) — no separate manual step needed to
  get a config-word dump for a program that's just been built.
- `lib/softpwm.[ch]`: `SOFTPWM_RANGE` (currently `100`) is the ISR's
  actual duty-cycle domain, **not 0..255** — the ISR's free-running
  counter only ever reaches `SOFTPWM_RANGE`, so any `softpwm_set()`
  value above it just saturates to always-on. Express duty values
  directly in `0..SOFTPWM_RANGE`, don't assume an 8-bit 0..255 PWM
  range. Only single-port, fixed `SOFTPWM_PIN_COUNT=3` is actually
  implemented today (see the genmakefile-strategy item above for the
  abandoned multi-port design still visible as dead code in
  `src/pictest.h`).
- `src/rgbtest.c` is a real, exercised example of all of this: a minimal
  SoftPWM RGB-LED color-cycle demo, `18f25k50`, builds clean under both
  SDCC and XC8, debug and release. Applies two `hard-won-lessons.md`
  techniques directly (confirmed they hold up outside the reference
  firmware, not just in theory): the free-running-tick-counter timebase
  (`BRESENHAM_INC8`/`BRESENHAM_COND`/`BRESENHAM_SUB` on Timer0, same
  idiom `miditest.c` already uses) and duty-cycle-from-tick-modulo
  actuator control (here: color animation step timing, not an actuator,
  but the same "no dedicated timer/state needed" shape).
- The `bresenham.h` macro set's actual origin/rationale is Roman Black's
  zero-cumulative-error timing algorithm (`roman-black-bresenham-timing`
  in `sources.yaml`) — applying Bresenham's line algorithm to timer-tick
  accumulation so a binary timer overflow (256/65536 ticks) yields an
  exact real-world period at any crystal speed, with the remainder
  carried forward each time instead of dropped. Read that source before
  touching this macro set or building an equivalent timebase elsewhere —
  it's the reason the accumulate/compare/subtract-remainder shape is
  correct, not just a description of what the macros do.
- Roman Black's site has several other cheap-integer-math/low-RAM
  techniques worth knowing about before reaching for something heavier,
  none used by a project here yet (see `sources.yaml` for the full
  write-up of each): `roman-black-integer-degree` (XY vector → compass
  degree without ArcTan/ArcCos), `roman-black-dtmf-algorithm` +
  `roman-black-dtmf-remote-example` (DTMF tone decoding via period
  measurement, no FFT/Goertzel — theory page plus a complete worked
  PIC12F675 implementation), `roman-black-btc-sound` (1-bit/sample audio
  playback from a single GPIO pin, integer-only RC-curve modeling), and
  `roman-black-picthread` (cooperative multitasking via
  `THREAD_START()`/`THREAD_BREAK`/`THREAD_END()` macros — the natural
  step up from flat main-loop polling before reaching for a real RTOS).
