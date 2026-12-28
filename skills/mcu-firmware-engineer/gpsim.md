# gpsim simulator

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

### gpsim — the GNUPIC simulator, for SDCC-targeted scripted simulator round-trips

`/usr/bin/gpsim` (Debian package `gpsim`, confirmed v0.32.1 on this
machine; full source also present at `/mnt/data/Projects/gpsim-0.32.1`
— `gpsim-source` in `sources.yaml`). Unlike `mdb` (which pairs with
XC8's `.cof`), gpsim's `load` command only accepts **gputil's own
`.cod` symbol format** — that comes from **SDCC's pic14/pic16 backend
+ `gputils`** (the `gpasm`/`gplink`/`gputil`/`gpdasm` package,
confirmed installed here), never from XC8. Pick the toolchain by which
simulator you're targeting, not just by habit.

**The invocation pattern** — compile with SDCC, link with `gplink`
directly (not just via `sdcc`'s own linker invocation — see the SDCC
pic14 gotchas below for why), then drive gpsim with a command file:

```sh
sdcc -mpic14 -p16f876a --use-non-free -c firmware.c
gplink -I<sdcc-share>/lib/pic14 -I<sdcc-share>/non-free/lib/pic14 \
    -m -w -r -o firmware.hex firmware.o libsdcc.lib pic16f876a.lib
# -> firmware.cod, the file gpsim's `load` wants
gpsim -i -c commands.stc
```

where `commands.stc` (a `.stc` **command file**, not the assembler
`.asm` — gpsim's own naming, don't confuse the two) looks like:

```
load firmware.cod
step 500
x _result_a
quit
```

Three non-obvious gpsim CLI gotchas, all confirmed hands-on (see
lc-meter's `tests/run_gpsim_sim.sh`/`tests/README.md`/`TODO.md` for
the worked example this was extracted from):
- **Symbols from a loaded `.cod` carry a leading underscore** (C name
  mangling) — `_result_a`, not `result_a`. Use the `symbol` command
  (no arguments) after `load` to list every symbol gpsim actually
  picked up if a name doesn't resolve.
- **`x <symbol>` shows only ONE byte** (the symbol's base address) —
  fine for a `uint8_t`, not enough for a multi-byte type like
  `uint32_t`. There is no multi-byte-aware `print`/`x` equivalent for
  a `.cod`-loaded symbol in this gpsim version's CLI; read a plain
  `dump` (the whole GPR address space) instead and reassemble the
  bytes little-endian by hand/script from the symbol's known base
  address (get that address from the `x`/`symbol` output, or the
  `gplink -m` map file).
- **An `.stc` command file passed via `gpsim -c` must live in the same
  directory as the `.cod` it loads.** gpsim changes its own working
  directory to match wherever that command file sits before executing
  `load` — a command file written to `/tmp` (e.g. via `mktemp`, the
  usual shell-scripting instinct) causes `load firmware.cod` to look
  in `/tmp` instead of wherever `firmware.cod` actually is. Write the
  command file into the same directory as the build output instead.

**Command reference, batch-mode gotchas, and gpsim's own regression
harness** (2026-08-29 pass, via a fork studying `/mnt/data/Projects/
gpsim-0.32.2/` — a newer source checkout than the `gpsim-0.32.1` tree
the notes above were written against; the installed binary is still
0.32.1, and everything below was cross-checked hands-on against that
actual binary, so the version gap doesn't matter here. `/mnt/data/
Projects/gpsim-code/` is an empty, uninitialized git checkout — not a
real source, don't waste time on it):

`gpsim --help`'s real flags worth knowing: `-i/--cli` (CLI mode —
**does not mean "exit when the script ends," see gotcha below**),
`-c/--command=FILE` (startup command file, changes cwd to match — this
is the existing "`.stc` must live next to its `.cod`" gotcha above),
`-I/--include=FILE` (startup command file that does **not** change
cwd — usually the better choice for a test harness), `-D/--define=SYM`
(repeatable, define a gpsim symbol — the mechanism `regression/
make.regression` uses to pass which `.cod` to load into a shared
`startup.stc`), `-p/--processor=NAME` (needed only when loading a bare
symbol-less `.hex`), `-S/--source=disable` (skips source-line loading —
documented as faster for regression runs, see the verbosity gotcha
below), `-E/--echo` (echo command-file lines to the console).

Command-language equivalents of `mdb`'s `Device`/`Program`/`Break`/
`Run`/`Print`/`Quit` (full table in `cli/cmd_*.cc`, one file per
command):

| mdb | gpsim | notes |
|---|---|---|
| `Device`+`Hwtool SIM` | (implicit) | processor comes from the `.cod`, or `-p <type>` for a bare `.hex` |
| `Program` | `load s <file.cod>` (or `load h <type> <file.hex>`) | |
| `Break` | `break e\|r\|w ADDR[,expr][,"msg"]`, plus register-value/change, cycle-count (`break c N`), stack over/underflow, WDT-timeout breaks | richer than mdb — conditional expressions, not just addresses |
| `Wait N` | `break c <cycle>` then `run` | halts at an exact cycle, not mdb's heuristic |
| `Print <sym>` | bare `<sym>` (or `reg(SFR)`) | no dedicated print command — gpsim's expression parser resolves any known symbol directly; can also assign (`myvar = 10`) while stopped |
| `Quit` | `quit` | |

**gpsim's own `regression/` directory is a real, working precedent for
"orchestrate gpsim from a shell script"** — not a design guess, gpsim's
own test suite does exactly this. Full detail in `gpsim-regression-
harness` in `sources.yaml`; the load-bearing pattern:
- Pass/fail signal is an unconditional `.assert "'*** PASSED <msg>'"`
  (or `FAILED`) placed at the program point that means success —
  halts the sim the instant that instruction executes and prints the
  message. `.assert`/`.sim`/`.print`/`.log` are four macros in
  `/usr/share/gputils/header/coff.inc` wrapping a generic `.direct`
  COD directive — assembly-only (or SDCC inline-asm), not usable from
  a `.stc` script alone.
  **Correction (2026-08-29, verified by reading `gpsim-0.32.2/src/
  cod.cc:483-530` directly, not just the macro names/comments in
  `coff.inc`)**: of the four `coff.inc` macros, only `.assert` (the
  `'a'`/`'A'` directive type) is actually implemented as advertised —
  it becomes a `break asrt <addr>, <msg>` breakpoint. **`.print`/`.log`
  (`'f'`/`'l'`) are unimplemented stubs — parsed and accepted, but
  their switch-case bodies are empty; they silently do nothing.**
  `.sim` (`'e'`) does NOT run its command "when this PC is reached" —
  it **ignores its address entirely and runs once, unconditionally,
  right when the `.cod` file loads** (`cpu->add_command(...)` called
  directly at load time, same call gpasm's own startup-script handling
  uses) — so `.sim "quit"` at a firmware "done" point does NOT work as
  a self-terminating checkpoint; it would just quit immediately at
  load. The directive type that DOES run an arbitrary gpsim command
  exactly when a specific instruction executes, without halting —
  genuinely a "printf checkpoint" primitive, and the closest thing to
  "firmware pushes a live value out mid-run" — is `'c'`/`'C'`
  (`CommandAssertion`, `src/breakpoints.cc:2166-2210`: runs the given
  command through the CLI, then executes the replaced instruction).
  **It has no macro in `coff.inc`**, but reaching it from assembly IS
  confirmed to work: `.direct`'s first argument (gputils-1.5.2's
  `gpasm/directive.c:_do_direct`, `Value = 2643`) is parsed via
  `coerce_str1()` (`gpasm/util.c:587`), which coerces ANY single-
  character string literal to its raw byte value — there is no
  whitelist restricting it to the four letters `coff.inc`'s own macros
  happen to use. So a hand-written macro works:
  ```asm
  .checkpoint macro x
    .direct "c", x
    endm
  ```
  placed right after an instruction, e.g. `.checkpoint "myvar"`, prints
  `myvar`'s live value at that exact point without halting the run
  (lowercase `'c'` → `bPost=true`, i.e. the command runs AFTER the
  instruction at that address executes — use uppercase `'C'` instead
  for a pre-execution checkpoint). **This is the real, confirmed
  firmware-push mechanism** for round-tripping a value mid-run without
  stopping the simulation — genuinely new territory, not yet exercised
  end-to-end (no real test has driven a `.checkpoint`-instrumented
  build through gpsim yet; do that before depending on it for real
  pictest/lc-meter tests). Until it's been run for real, the proven
  fallback for round-tripping a live value remains the host-pull
  approach both simulators already support: write to a plain global,
  halt, and read it back via mdb's `Print <symbol>` or gpsim's
  bare-symbol evaluation (see the `mdb` section in `simulate-debug.md` and the command
  table below) — not a
  firmware-push mechanism, but the one with real mileage in this
  project (lc-meter's `tests/run_mdb_sim.sh`).
- The driver (`regression/rt.sh`) determines pass/fail by **grepping
  stdout text** (`grep -e "FAILED" -e "PASSED" LOGFILE`), not exit
  code — match this convention rather than inventing an exit-code
  scheme.
- Confirms independently (matching the `build/sdcc.mk` `.cod`-tracking
  work done the same session) that `gplink` writes `.cod` as a side
  effect of every link, no extra flag needed.

**Real gotchas found by actually RUNNING gpsim, not just reading
source — treat these as open, not solved:**
- **`-i` does not mean "exit when the script ends."** gpsim always
  drops to its interactive `gpsim>` prompt (reading stdin) after a
  startup command file finishes, success or failure, unless that file
  itself runs `quit`.
- **A failed `load` aborts the rest of that command file** (gpsim's
  parser sets `quit_parse`/`YYABORT`) and falls straight to the
  interactive prompt — any `run`/`quit` lines after a bad `load` never
  execute. Always confirm the `.cod` exists before invoking gpsim.
- **Closing stdin (`</dev/null`) does NOT make gpsim exit cleanly on
  EOF** — empirically observed busy-looping printing the prompt (4.9MB
  in 15s) until `timeout` killed it. **Any test-harness invocation of
  gpsim MUST be wrapped in `timeout`** as a hard safety net — don't
  rely on stdin redirection or an expected `quit` alone.
- **Default verbosity is very high once any breakpoint/trace fires**
  (full per-instruction register read/write logging). A same-session
  `sim.verbosity = 0` assignment did NOT visibly suppress the flood in
  limited testing; `-S disable` is the more likely correct lever
  (documented as speeding up regression runs) but is **untested** —
  don't treat verbosity control as solved.
- **A minimal hand-written single-`.assert` test file (no `GLOBAL`
  declarations, no separate `UDATA`/`CODE` sections) built/loaded
  cleanly but did not visibly print `PASSED`**, while gpsim's own
  `regression/breakpoints/breakpoints.asm` (properly `GLOBAL`-declared,
  real sections, `errorlevel -302`) registered the assert correctly per
  the `break` listing but then hit the verbosity flood above and never
  exited in 15s. The discrepancy between the two files is
  **unresolved**. Before trusting this pattern for real pictest/
  lc-meter test firmware: isolate a minimal `GLOBAL`-declared
  single-assert file, and separately confirm SDCC's own `.o`/`.cod`
  output (not just hand-written `gpasm`-assembled `.asm`, which is all
  that was tested here) round-trips through `gplink` the same way.

Recommended shell pattern (mirrors gpsim's own `rt.sh`, plus the
`timeout` safety net `rt.sh` itself doesn't need since its own test
`.asm` files are known-good):

```sh
gpasm -c test.asm                                  # -> test.o (needs `include <coff.inc>` for .assert — .sim/.print/.log don't do what their names suggest, see above)
gplink --map -s "$LKR" -o test.hex test.o           # -> test.cod (symbols) + test.hex
cat > run.stc <<EOF
load s test.cod
run
quit
EOF
timeout 15 gpsim -i -c run.stc </dev/null > gpsim.log 2>&1 || true
grep -q '\*\*\* PASSED' gpsim.log && echo PASS || { echo FAIL; cat gpsim.log; exit 1; }
```

**SDCC pic14 toolchain gotchas surfaced getting this far** (distinct
from — and in addition to — the `--interrupt`-syntax and
`__config_word` gotchas in the Toolchains section of `SKILL.md`):
- **SDCC's pic14/pic16 backend compiles exactly one source file per
  invocation** (`sdcc -c a.c b.c` errors: "cannot compile more than
  one source file"). Compile each `.c` separately with `-c`, producing
  a gputils-format `.o` (not `.rel` — passing `-o foo.rel` to force
  that extension causes `error 119: don't know what to do with file`
  at the link step; let SDCC choose `.o` on its own).
- **The config-word idiom for SDCC pic14 is NOT `__CONFIG(...)`** (that
  macro is HI-TECH-C-only, and doesn't exist in SDCC's own headers —
  using it gives `syntax error: token -> '&'`). SDCC's own convention:
  declare a variable at the fixed config-word address instead, using
  SDCC's own underscore-prefixed bit constants (from
  `<pic16f876a.h>`, distinct from the non-underscore HI-TECH-style
  names like `FOSC_HS` used elsewhere in this codebase for
  `HI_TECH_C`):
  ```c
  #include <pic16f876a.h>
  __code unsigned int __at(_CONFIG) __config_word =
      (_FOSC_HS & _WDTE_OFF & _PWRTE_ON & _BOREN_ON & _LVP_OFF & _CPD_OFF & _DEBUG_ON & _CP_OFF);
  ```
  This matches the `__code unsigned int __at(_CONFIG) __config_word`
  pattern lc-meter's own `lib/device.h`/`DEVICE_EMIT_CONFIG_WORD`
  already uses for real firmware builds — reuse that convention rather
  than reinventing one.
- **A register-heavy function (many live 32-bit locals in a loop, e.g.
  a bit-serial long-division routine) can fail SDCC pic14's default
  register allocator outright**: `error 8: Out of stack Space.
  'Register' not allocated`. Worked around by raising
  `--stack-size` from its default of 16 to 32 (`sdcc ... --stack-size
  32 -c file.c`) — confirmed this alone resolves the error for a
  64-iteration restoring-division loop with several live `uint32_t`
  temporaries.
- **A pointer/output-param-style C API (the exact style this skill
  recommends elsewhere to dodge SDCC's pic16 struct-by-value crash —
  see `lc-meter.md`) has a real cost on pic14 that
  doesn't show up on pic16/XC8**: SDCC's pic14 backend lumps every
  address-taken local variable across a whole translation unit into
  ONE non-splittable `udata` section, and `gplink` was observed
  failing to place even a 72-byte such section (well under
  PIC16F876A's largest 96-byte GPR bank) — `error: No target memory
  available for section "UDL_<name>_0"`, with `gplink` only trying a
  tiny 16-byte shared-memory fallback, never retrying the chip's other
  GPR banks. Splitting the address-taking C API back into scalar
  return values (where the struct-by-value crash isn't a concern —
  e.g. code that will only ever target pic14, not pic16) avoids this;
  there's no known compiler flag workaround yet. Root cause not fully
  isolated — see lc-meter's `tests/sdcc-pic14-bank-overflow.md` for
  the full standalone writeup (data table of every build's exact byte
  count, every workaround tried, the two root-cause hypotheses) before
  re-deriving it from scratch; `TODO.md`'s "Second simulator
  investigated: gpsim" entry has the short version.
- Even a function that DOES compile and link cleanly under this can
  still fail to *run* correctly: a trimmed-down division routine (48
  bytes of locals, well within one bank) linked fine but never
  completed when actually stepped in gpsim — the program counter
  wrapped at the chip's memory-size boundary
  (`increment PC=0x2000 == memory size 0x2000`) after ~15-20k
  simulated instructions and stayed wedged there through 200,000
  steps. Not yet root-caused (candidates: an SDCC pic14 codegen bug
  specific to that loop shape, or a gpsim simulation bug) — treat a
  gpsim round-trip that never sets its own "done" flag as a real
  signal worth investigating, not just "needs more `step`s."

**gpsim's LCD support**: real source exists
(`gpsim-lcd-module` in `sources.yaml`) — an HD44780-style character
LCD module (`extras/lcd/lcd.cc`), a genuine match for lc-meter's own
LCD hardware (`LC_meter_HD44780`) — but the installed Debian package
does **not** ship it (confirmed: `module list` after loading both
`libgpsim_modules` and `libgpsim_extras` shows no `lcd` type, only
`DS1307`/`DS1820`/`DS18B20`/`DS18S20`/`Solar`/`dht11` from `extras/`).
Using it would require building gpsim from the local source tree with
`extras/lcd` enabled — not yet done; a real option if a future project
needs to verify actual LCD *output* (not just a result variable) in
simulation.

**uCsim** (SDCC's own bundled simulator, `sdcc-4.6.0/sim/ucsim`) —
checked and ruled out: it has **no PIC support at all** (its target
list is MCS51/8051, 8080/8085, XA, Z80, Rabbit, SM83, TLCS90, ST7,
STM8, PDK, MC6800/6809, M68HC08/11/12, MOS6502, PicoBlaze, F8,
p1516/p2223, AVR — confirmed by listing `src/sims/` directly, not
inferred from its README's prose). Don't reach for it on a PIC
project under this skill; see `ucsim-no-pic-support` in
`sources.yaml`.
