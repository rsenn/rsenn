# mdb simulator and INSIDER debugger

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

### mdb — MPLAB X's command-line debugger, for scripted simulator round-trips

`/opt/microchip/mplabx/<version>/mplab_platform/bin/mdb.sh` (confirmed
present at `v5.35`, `v5.50`, `v6.35` on this machine). Full reference:
`mdb-user-guide` in `sources.yaml` (a copy of Microchip's own MDB
User's Guide PDF ships with every MPLAB X install at
`<version>/docs/MDBUserGuide.pdf` — read that local copy rather than
fetching the online doc page, which has timed out via WebFetch more
than once).

**What it's for here**: driving MPLAB X's *built-in software
simulator* (`Hwtool SIM` — no physical debug probe or board needed)
from a script, to answer "does this firmware actually compute the
right answer on the real target" — not just "does it compile." This
is the load-bearing capability: `Print <symbol>` reads live simulated
device memory by name once a debug-symbol-bearing image (`.cof`/
`.elf`) has been programmed and run, so a test firmware can compute a
result into a plain global variable and a host-side script can read
that variable back after running the simulation — a full round-trip
with zero UART/serial-output code needed in the firmware itself.

**The invocation pattern** (a `.txt` command file passed as `mdb`'s
sole argument — the "running a command file" mode, not the
interactive REPL):

```
Device <DEVICE_NAME>       # e.g. PIC16F876A
Hwtool SIM                 # built-in simulator, not real hardware
Program "dist/<name>.cof"  # NOTE: must live under a dist/ subdirectory
Reset MCLR
Run
Wait 5000                  # simulated instructions/cycles — halts on its own
Print <global_var_name>    # reads live simulated memory by symbol name
Quit
```

```sh
mdb.sh commandfile.txt
```

Three non-obvious gotchas, all confirmed hands-on (see lc-meter's
`tests/run_mdb_sim.sh`/`tests/README.md` for the worked example this
was extracted from):
- **`Program`'s `.cof`/`.elf` must sit in a directory literally named
  `dist/`, one level below the source directory** — undocumented in
  the User's Guide; discovered by triggering and reading
  `ProgramFileProcessingException`'s own message
  ("...the parser expects a COFF debug file to be located in a
  sub-directory called 'dist'..."). Stage a copy there rather than
  fighting it.
- **Disable the watchdog on the test firmware** (`#pragma config ...
  WDTE = OFF` for XC8, or the matching `__CONFIG(... & WDTE_OFF & ...)`
  for SDCC/HI-TECH-style) if the computation under test takes more
  than a few hundred cycles. Without it, the simulator silently resets
  the chip mid-computation (`W0004-CORE: Watchdog Timer has caused a
  Reset.` spam in the output) and any result-readback variable is left
  at its stale/zero value with no error — this looks exactly like a
  real bug in the firmware being tested if you don't know to check for
  it.
- **Prefer `Run` + `Wait N` over a source-line `Break`** for reaching a
  firmware's halt point. A breakpoint on a bodyless `for(;;){}` loop
  (a common "done, sit here" pattern for this style of test firmware)
  did not reliably resolve to an address in XC8's own debug info
  across otherwise-identical rebuilds — `Wait N` (simulated
  instructions/cycles) has no such dependency and halts on its own
  once elapsed.

**General pattern this establishes for future projects**: to
numerically verify a piece of PIC firmware logic (not just that it
compiles) without real hardware, write a small test `main()` that
computes into `volatile` global result variables and then halts in an
infinite loop — build it for the real target with debug symbols
(`-G --opt="default,+asm,+debug"` for XC8), then drive it through
`mdb`'s `Hwtool SIM` exactly as above. This is strictly better than
trying to decode a bit-banged/hardware-UART serial output from inside
the simulator (also possible — gpsim has a built-in `usart` module
type for this — but adds baud-rate/timing/pin-wiring complexity that
buys nothing when `Print`/`x` can just read the memory directly).
Reach for `mdb`/XC8 by default; reach for gpsim (`gpsim.md`) instead when
targeting SDCC specifically, or when MPLAB X isn't available — it's a
legitimate alternative simulator, but needs a different toolchain
(SDCC+gputils, not XC8) to get the `.cod` symbol file it requires; see
`gpsim.md` for the working pattern and its
real, current limits.

### INSIDER — 1-bit hardware in-circuit debugger, real-chip breakpoints

Full detail: `insider-debug-tool` in `sources.yaml`. Local copies:
`/mnt/data/Projects/pictest/insider/` and (git-tracked, same author's
files under lowercase-renamed paths) `/mnt/data/Projects/rsenn/insider/`.

A third-party (E.E. Atanasios Melimopoulos) DIY ICD alternative: a
separate PIC16F628 debug pod talks to the target over **one** spare I/O
pin (any port/pin, even shared with a low-importance LED/pushbutton) via
a self-clocking 512/256-cycle pulse-width 1-bit link, instead of ICD's
fixed RB6/RB7 2-bit interface — useful when those pins are needed for
something else, or the target runs at a clock speed ICD's UART-multiple
constraint doesn't like. PC side is plain Hyperterminal at 38400bps (no
MPLAB plug-in); up to 256 breakpoints (enable/disable/trace by group),
view/edit DATA/SFR RAM, read/write ports, EEPROM dump, W/STATUS edit,
rerun from breakpoint. **This debugs real silicon on real hardware** —
complementary to, not a replacement for, the `mdb`/`Hwtool SIM` round-trip
above (which never touches a physical chip).

Target-side integration is a small assembly bootstrap placed at the end
of program memory (~160 words 12F6xx / ~170 16Fxx / ~400 18Fxx) plus two
macros dropped into the user program: `INSIDER` (call once after
reset/init — halts until the PC issues `G`) and `BREAK nn` at each
breakpoint site.

**Portability into an SDCC/XC8 project — investigated 2026-08-29, not
attempted, and not straightforward:**

- **Not a candidate for a literal C conversion.** The 1-bit link's timing
  (512cyc/256cyc pulses, scaled by a `DBN` speed-multiplier `EQU`) is
  bit-banged using fixed, hand-counted instruction-delay loops that only
  work because MPASM gives deterministic per-instruction cycle counts.
  Neither SDCC's nor XC8's C codegen guarantees that, so a C port would
  just have to re-become hand-tuned inline-asm delay primitives anyway —
  there's no real simplification to be had by "converting" it.
- **Assembly inclusion is the realistic path, but only confirmed
  compatible with XC8 v1.x so far.** The bootstrap and the `Source/
  DEMO1_*.asm` integration examples are genuine **MPASMX** syntax
  (`LIST P=<chip>`, vendor `#include <P18Fxxxx.INC>` headers, `CONFIG`
  directives) — the assembler XC8 v1.x still bundles/supports per this
  skill's Toolchains table (`SKILL.md`). **XC8 v2.x/v4.x's `pic-as`** is a
  different, GNU/LLVM-MC-syntax assembler with incompatible directives —
  linking the bootstrap into a `pictest`-style v4.x XC8 build would need
  real syntax translation, not just a drop-in. Compatibility with SDCC's
  own pic14/pic16 (gpasm-flavored) assembler backend hasn't been checked
  at all yet — gpasm is MPASM-*like* but not guaranteed identical,
  particularly around macro-local-label and conditional-assembly
  directives this bootstrap uses (`MACRO`/`ENDM`, `IF DBRK==1`/`ENDIF`,
  `IFDEF EEADRH`/`ELSE`/`ENDIF`).
- **The raw `Bootstrap/*.asm`/`Source/*.asm` files are not directly
  assemblable as they sit.** They're CRLF text that's been flattened/
  rewrapped at some point — multiple MPASM statements and their trailing
  `;` comments run together onto one text line with no reliable
  code/comment boundary. Where a matching `.lst` file exists (confirmed
  for the 18F bootstrap: `Bootstrap/18FDBUG_v1r1.lst`), it shows the
  true one-instruction-per-line source and is the right reference to
  restore correct formatting from before assembling anything — the
  `.lst` wasn't generated from a mis-flowed file, the flattening
  happened to the `.asm` afterward.
- **Net recommendation, if this is ever actually wired into a project
  under this skill**: pick a single target family/chip, reflow that
  one bootstrap `.asm` back to proper MPASM (using its `.lst` as ground
  truth where available), assemble+link it as a standalone object under
  XC8 v1.x first (the only toolchain confirmed syntax-compatible without
  translation), call its `DBUG`/breakpoint entry point via `extern` from
  the C `main()`, and only then evaluate porting the assembled object
  (or the reflowed source) to SDCC/XC8-v2+ if that chip/toolchain
  combination is actually needed. Don't attempt a general "SDCC+XC8
  portable inline-asm" version up front — verify one real path end to
  end first, same pattern as the still-open `genmakefile` item in "Open
  items" in `SKILL.md`.
