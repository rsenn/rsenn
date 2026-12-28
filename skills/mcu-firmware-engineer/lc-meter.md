# Project notes: lc-meter

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

### lc-meter — `/home/roman/Projects/lc-meter`

An LCF (inductance, capacitance, frequency) meter. `LC_meter_HD44780`
(main-entrypoint `LC-meter.c`) is the flagship program; `Cap_meter_HD44780`
(`Cap-meter.c`) and `Freq_meter_HD44780` (`Freq-meter.c`) are secondary
programs sharing the same `lib/`.

- Targets: PIC16F876A, PIC18F252, PIC18F2550, PIC18F25K50. **Correction:
  PIC18F252 does NOT have an onboard analog comparator** — confirmed
  against its actual XC8 v1.43 header (`pic18f252.h` has zero
  comparator-related symbols: no `CMCON`, `CM1CON0`, `CVRCON`, `C1OUT`,
  anything), unlike 18F2550 (`CMCON`+`C1OUT`/`C2OUT`) and 18F25K50
  (`CM1CON0`+`C1OUT`, single comparator only, no `C2OUT`). The
  frequency-counter/oscillator scheme this project uses genuinely needs
  that peripheral, so `Cap_meter_HD44780`/`Freq_meter_HD44780` (both
  reference `CMCON`/`C2OUT` directly or via `HAVE_COMPARATOR`) fail to
  build on 18F252 with a real, correct compiler error — this isn't a
  build-system bug to route around, it's this specific chip lacking the
  hardware the program needs. `LC_meter_HD44780` itself still builds on
  18F252 (its own comparator setup is guarded `#ifdef __16f876a` only,
  so it silently does nothing on 18F252 — worth knowing if 18F252 is
  ever actually the flashed target, since the LC-meter's own oscillator
  input then isn't configured at all). Don't repeat the "all four chips
  have a comparator" assumption without checking the specific chip's
  header first — a whole chip family sharing a peripheral is not
  something to assume across every member.
- Folder structure is approximately the same as `pictest` — `lib/`,
  `build/`, `src/`, `eagle/` all present — but **does** have
  `build/targets.mk` (confirmed present, unlike `pictest`) alongside
  `build/vars.mk`. `build/targets.mk` turned out to just be dead/
  superseded scaffolding sitting alongside the real `build/vars.mk` —
  it defines its own `LC_meter_HD44780_SOURCES`/`_DEFS` etc. for extra
  variants (`LC_meter_Nokia5110`, `LC_meter_julznc`, `serialtest`) that
  aren't in the default `PROGRAMS` list and were never exercised here;
  the actual programs that build (`LC_meter_HD44780`, `Cap_meter_HD44780`,
  `Freq_meter_HD44780`) get their real `_SOURCES`/`_DEFS` from
  `build/vars.mk`, which is included after `targets.mk` and wins on
  any overlap.
- Main-entrypoint sources live at the project root, not under `src/`
  (`LC-meter.c`, `Freq-meter.c`, `Cap-meter.c`, each with a matching
  `.h`) — `src/` here holds per-chip `config-<chip>.h` headers instead
  (confirmed: `config-12f1840.h` through at least `config-18f2550.h`
  present). Curiously `measure.c`/`measure.h` and `print.c`/`.h` (real
  library-ish helper modules used by `LC-meter.c`) also live under
  `src/`, not `lib/` — despite the project's own convention (mirrored
  from `pictest`) that `src/` is for chip-config headers and main
  entrypoints. Check `src/` as well as `lib/` when looking for a
  lc-meter-specific helper module, don't assume it's in `lib/` just
  because it isn't a chip config or a `main()` file.
- `gen-mk.sh`/`gen-mk-mplab.sh` present at the project root, same shape
  as `pictest`'s — real, runnable examples of `genmakefile` invocations
  for this project specifically.
- **Full real build matrix exercised** (2026-08-28): `make compile
  COMPILERS=<xc8|sdcc> CHIPS=<chip> BUILD_TYPES=<debug|release>
  PROGRAMS=LC_meter_HD44780`, all 4 chips × both compilers × both build
  types = 16 combinations. **14/16 succeed** after the fixes below;
  the 2 failures (SDCC on 16F876A, debug and release both) are a
  genuine flash-capacity overflow, not a bug: SDCC's `pic14` software
  floating point is much larger than XC8's, and `LC_meter_HD44780`'s
  Thompson-formula float math plus its HD44780 driver don't fit in
  16F876A's 8K-word flash under SDCC (`error: No target memory
  available for section "S_format__format_float"`) even though the
  same source fits comfortably (13%) under XC8. Shrinking this would
  need real size-reduction work (e.g. fixed-point instead of
  float/double math) — noted here, not attempted. `sdcc` itself isn't
  on `$PATH` on this machine; `PATH=/opt/sdcc-4.6.0/bin:$PATH` before
  invoking `make` is required (`build/sdcc.mk` resolves the compiler via
  `which sdcc` with no fallback to the toolchain path in the table
  in `SKILL.md`).
- **Five real, project-specific bugs found and fixed while getting that
  matrix green** — each is a build-system/portability bug independent
  of any single chip, and each is the kind of thing worth checking for
  in *any* project under this skill, not just here:
  1. `build/vars.mk` added three `MATH_SOURCES` (`frexpf.c log10f.c
     logf.c`) to every XC8 build, but those `.c` files don't exist
     anywhere in the repo (not even under the `lib/math/` the build's
     own `VPATH` expects) — `make: *** No rule to make target
     'frexpf.c'`. Only `log10f` was actually still called anywhere
     (`lib/format.c`); fixed by calling `log10()` there instead (see
     #2) and deleting the dead `MATH_SOURCES` inclusion outright — no
     source files needed to exist for either compiler once the call
     site uses the right name.
  2. `lib/device.h` already has exactly the right portability idiom for
     this — a `MATH_LIB_ALIASES` block that, only under SDCC, `#define`s
     the plain math name to the float-suffixed one SDCC actually
     declares (`log10` → `log10f`, `pow` → `powf`, etc. — SDCC's PIC
     math.h only declares the `f`-suffixed forms; XC8 declares the
     plain forms directly). `lib/format.c` wasn't using this shim: it
     called `log10f(num)` directly, which XC8 has no declaration or
     symbol for at all (`undefined identifier "_log10f"`). Fixed by
     calling the plain `log10(num)` at both call sites, so XC8 resolves
     it natively and SDCC resolves it through the existing alias.
     **General lesson**: when a project already has a compiler-name-
     aliasing shim for a whole class of symbols (SFR bits, or here, math
     functions), a call site bypassing it with a compiler-specific name
     directly is the bug, not the shim being wrong — grep for the
     alias table before assuming a missing symbol needs a new one.
  3. `lib/interrupt.h`'s `INTERRUPT_FN()` macro picked the
     priority-numbered SDCC ISR form (needed only for PIC18/`pic16`
     target — see the Toolchains section of `SKILL.md`) by checking this
     project's own `PIC16` macro — but this project's `PIC16` means
     "is a PIC16-series chip" (16F628A/16F876A), the **opposite** of
     SDCC's own `pic14`-vs-`pic16` instruction-set naming (where
     `pic16` = PIC18). So the guard fired backwards: it added the
     PIC18-only priority-number ISR form for 16F876A instead of for the
     PIC18 chips. Fixed by keying it on this project's own `PIC18`
     macro instead (which does mean what it says), and by fixing the
     syntax itself as covered in the Toolchains section
     (`__interrupt(1)`, not `__interrupt 1`).
  4. Same `__config_word`-collides-at-0x2007 class of bug the `pictest.md`
     notes already describe (and the fix for it —
     `DEVICE_EMIT_CONFIG_WORD`, opt-in, defined only by the top-level
     program's own `config-bits.h`) — but lc-meter's own copy of
     `lib/device.h` had never actually received that fix; it still
     guarded config-word emission on `defined(PIC16)`, which (see #3)
     means the *opposite* of what was intended and fired for every
     translation unit on 16F876A. Ported the same `DEVICE_EMIT_CONFIG_WORD`
     pattern into lc-meter's `lib/device.h`/`src/config-bits.h`.
     **General lesson**: a fix already made in one project under this
     skill (`pictest`) does not automatically apply to another project
     that happens to share the same file by name (`lib/device.h`) — the
     two projects' copies had diverged, and only actually building the
     second project surfaced that the fix hadn't traveled with it.
  5. `lib/format.c`'s `format_double()` (a double-precision variant only
     meant to compile outside SDCC) was guarded `#ifndef SDCC` — but
     `SDCC` (no underscore) is never defined anywhere in this codebase;
     the project's real convention throughout is `__SDCC`. Because the
     guard's macro name was simply wrong, `format_double` always
     compiled, including under SDCC, where it (along with the unrelated
     `format_float`, once MATH_SOURCES/log10f above stopped masking it)
     was part of what overflowed 16F876A's flash. Fixed by correcting
     the guard to `__SDCC`; unrelated to the genuine flash-overflow in
     point above, which remains after this fix.
- **Prescaler/timer sub-tick readout technique** (`lib/timer.c`'s
  `timer0_read_ps()`, used by `src/measure.c`'s `measure_freq()` to
  extend Timer0's resolution beyond its own raw 8-bit-plus-prescaler
  count) — generalizable to any low/mid-range PIC frequency-counting
  design that gates an external signal into a timer for a fixed window
  and needs more resolution than that timer's raw increment count
  alone gives:
  1. During the gate window, the timer counts real external clock edges
     (here: the comparator output, wired into `T0CKI`) at whatever
     prescaler is configured — this gives a coarse count, one LSB per
     prescaled input edge.
  2. The instant the gate window ends, before doing anything else,
     re-point the timer's clock source at itself: switch it to
     external-clock mode and then rapidly toggle the edge-select bit
     (`T0SE`) in a tight NOP-delimited loop. Each toggle is itself a
     software-generated clock edge as far as the timer's increment
     logic is concerned.
  3. Count how many toggle-loop iterations run before the timer's count
     register visibly increments by one more. That iteration count is a
     direct, cheap measurement of *where in the current (partially
     elapsed) input period* the gate window actually ended — a phase
     reading with resolution equal to one loop iteration, far finer
     than one full prescaled input period.
  4. Combine coarse and fine: `final_count = (coarse_count << 8) +
     (max_loop_iterations - measured_iterations)` — the coarse count
     supplies the high bits, the fine phase measurement fills in a
     sub-LSB correction, all from one free-running 8-bit hardware timer
     and no extra peripheral.
  - Why it matters generically: this turns an 8-bit timer/prescaler
    combination into an effective ADC for *phase within the current
    tick*, at the cost of only a handful of instructions and no
    additional hardware — the same shape as the free-running-tick-
    counter timebase technique in `hard-won-lessons.md`, but applied to
    extracting sub-LSB timing resolution instead of scheduling. Worth
    reaching for whenever a design needs finer frequency/period
    resolution than a single hardware timer's raw count gives, before
    reaching for a bigger/faster timer or an external peripheral.
- **Design-verification pattern: `tests/` with three parallel numeric
  implementations, cross-checked host-side, then round-tripped through
  a real simulator** — built while migrating `LC_meter_HD44780`'s
  Thomson-formula (frequency → capacitance/inductance) math off
  `double` (too big for 16F876A's flash under SDCC, per the flash-
  overflow bullet above) toward fixed-point. Generalizes to any
  numerically-nontrivial piece of PIC firmware logic that needs
  verifying for both *correctness* and *code size/precision trade-off*
  before committing to one implementation:
  1. Write each candidate implementation (here: plain `double` as the
     oracle, a pure `uint32_t` fixed-point version using only
     widening-multiply + restoring-division primitives — no 64-bit
     type, since SDCC has none on `pic14`/`pic16` — and a byte-accurate
     model of the vendor's own AN575 24-bit software-float library) as
     a small, independent, pointer/output-param-style module under
     `lib/` (never struct-by-value/struct-return across a multi-call
     chain — see the Toolchains section's SDCC struct notes).
  2. Give each implementation a **dual-target test file** under
     `tests/`: the *same* source builds two ways — as a no-stdio
     embedded `main()` (for the real target) that computes into
     `volatile` global result variables and halts in an infinite loop,
     or, gated by one build-time macro (e.g. `-DHOST_TEST=1`), as a
     host `main()` with `printf` that runs the identical computation
     through a synthetic sweep against a `double`-oracle reference and
     reports precision statistics. This means one source file is both
     the embedded test AND its own host-side correctness check — no
     drift between what's verified on the host and what actually ships.
  3. **Host round-trip first, with two independent compilers** (`gcc`
     and `tcc`) — cheap, fast, no simulator/hardware dependency, and a
     two-compiler cross-check catches an implementation silently
     depending on one compiler's handling of unspecified/
     implementation-defined behavior. A shared `common.h` (trial
     generator + error-stats accumulator, host-only) keeps the sweep
     logic out of each test file.
  4. **Then the real-target round-trip via a simulator** — `mdb`'s
     built-in simulator (see the `mdb` section in `simulate-debug.md` for the full
     command pattern and its three gotchas — the `dist/` staging
     requirement, disabling the watchdog, and preferring `Wait N` over
     a source-line breakpoint) for an XC8 build, or gpsim (see the
     `gpsim.md` — needs SDCC+gputils instead, produces
     a `.cod` not a `.cof`, and has its own set of gotchas around
     multi-byte symbol reads and SDCC pic14's RAM-bank placement
     limits) for an SDCC build: build the embedded variant for the
     actual target chip with debug symbols, run it in the simulator,
     and read the result globals back — confirming the firmware
     doesn't just compile but actually computes the right answer once
     linked and running as real target code, not host-compiled test
     code. **Pick the simulator by which compiler produced the
     binary being verified**, not by habit — `mdb` cannot load an
     SDCC/gputils `.cod`, and gpsim cannot load an XC8 `.cof`.
  5. Only after both rounds agree, wire the winning implementation into
     the real firmware behind a compile-time selector macro (kept
     alongside the retained original as a fallback/comparison path, not
     deleted outright, until the new path has itself been through the
     same verification).
  - Concrete numbers from this pass (see lc-meter's own `TODO.md` for
    the full derivation): all three implementations converge on the
    same known test case to within the method's own near-cancellation
    precision floor (not a representation bug in any one of them); the
    `mdb` simulator round-trip reproduced the host build's result
    exactly, bit-for-bit. The gpsim/SDCC round-trip mechanism itself
    was separately proven correct (byte-exact) with a minimal
    standalone demonstrator, but the real `lib/fixedmath.c`/
    `lib/float24.c` libraries don't yet link/run cleanly under SDCC
    pic14 on this specific chip (16F876A) — see the SDCC pic14
    gotchas in `gpsim.md`; this is real, load-bearing
    context for step 4 above whenever the target compiler is SDCC
    rather than XC8, not a solved problem to assume away.

- **Verified end to end 2026-11-03 (fixed-point display path, PIC16F876A,
  XC8 v1.43):**
  - `lib` is a git submodule (libpicp). A fresh checkout pins an old 2023
    commit that lacks the portability fixes, `fixedmath`/`float24` and
    `DEVICE_EMIT_CONFIG_WORD`; the working lib is `~/Sources/libpicp`
    (4eee869 at that time). Check `git -C lib log` before trusting a build.
  - **`build/targets.mk` is NOT dead for SDCC**: `build/sdcc.mk` includes
    it after `vars.mk`, so its `LC_meter_HD44780_SOURCES`/`_DEFS` win.
    `build/xc8.mk` only includes `vars.mk`. Add new sources/defines
    (e.g. `fixedmath.c`, `-DUSE_FIXED=1`) to both files.
  - `USE_FIXED=1` (uint32 fixed point via `lib/fixedmath`) fits the 16F876A
    under XC8: 84.9% flash, 81.8% RAM. SDCC pic14 still fails: raising
    `--stack-size 32` fixes "Out of stack Space" but then the link fails
    with `Missing definition for symbol "STK13"` (muldiv_u32 passes too
    many argument bytes for the runtime's STK registers).
  - `lib/format.c` `format_number` printed digits reversed and padded via
    `buffer_putch`; fixed (generate LSB first, print MSB first, pad via
    `fn`). Float formatters are gated out under `USE_FIXED`.
  - Display layout (16x2): label cols 0-7, reading `ppp.ff` right-aligned
    cols 8-13, unit cols 14-15. Reading is uint16 x100, so max 655.35 per
    unit.
  - **mdb display test**: `tests/run_mdb_display.sh` links the real
    `measure.c`/`print.c` against a stub LCD and reads the RAM shadow back.
    mdb gotchas: mdb is at `/mnt/data/opt/microchip/mplabx/<v>/mplab_platform/bin/mdb.sh`;
    `Print arr[i]` returns `null`, use `Print arr` (whole array as
    `{67, 97, ...}`); disable the watchdog with `#pragma config WDTE = OFF`
    in the test file or the sim resets endlessly; an array over one RAM
    bank (96 bytes) fails with "could not find space", split into several
    arrays; mdb exits nonzero, so use `|| true` under `set -e`; a run with
    ~100 `Print` commands takes minutes, print whole arrays instead.

- **XC8 v1.x float size is chosen at LINK time (verified 2026-11-03).**
  `--double=N --float=N` given only to the compile (pass 1) step does not
  change the linked float library: without the flags on the link line XC8
  v1.43 silently links its default 24-bit library (PIC18F2550 test:
  12,132 bytes at 24-bit, 16,636 at `--double=32`). Pass the same
  `--double`/`--float` to both stages. **lc-meter rule (user, 2026-11-03):
  never use 24-bit float there, precision matters most** - use the
  `USE_FIXED` fixed-point path or genuine 32-bit. `build/xc8.mk` now sets
  `FLOAT_FLAGS = --double=32 --float=32` for compile and link.
- `format_float` in libpicp pulled in `log10`/`pow`/`floor` just to print
  digits; rewritten with integer conversion + one multiply per decimal
  (about 10% of the 16F876A flash instead of overflowing it).

- **Derive test ranges from the hardware, not from the examples (lc-meter,
  2026-11-04).** The first fixed-point Thomson code rejected counts above 46340
  (F*F < 2^31) because the host sweep only covered 20000-40000 counts, while
  the real tank (100 uH + 1 nF) rings at about 500 kHz = 50000 counts: every
  reading would have been a range error. `lib/fixedmath.c` now handles divisors
  up to 2^32-1 (carry bit in the restoring division). Inductance above 42.9 mH
  overflows nH x 100 in a uint32 and is computed in uH instead.
- **Perfboard photo review (2026-11-04)**: see `lc-meter/doc/PERFBOARD-REVIEW.md`.
  Method that worked: compare the photos with the schematic jpg in `doc/`, read
  resistor/inductor colour bands (the 100 uH choke looked like 1 mH), look for a
  missing relay flyback diode, electrolytic polarity, flux corrosion and bridges,
  then list continuity checks. Photos cannot verify solder-side connectivity.
- Details of the whole lc-meter repair: `lc-meter/doc/LESSONS.md`,
  `lc-meter/doc/FIXES.md` §8-§10.
