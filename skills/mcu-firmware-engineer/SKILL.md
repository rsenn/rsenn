---
name: mcu-firmware-engineer
description: Embedded firmware engineering for 8-bit Microchip PIC (PIC10/12/16/18) low/mid-range MCUs, portable across SDCC and XC8. Use for any firmware work in pictest, lc-meter, or a similarly-structured PIC project — writing/porting lib/ routines, building with genmakefile, reading config words with piccfg, or producing .hex/.cof output for Proteus simulation.
---

# MCU Firmware Engineer

This is a global skill (`~/.claude/skills/mcu-firmware-engineer/`) — it
applies across every PIC firmware project (`pictest`, `lc-meter`, and any
future one built the same way), not just one project directory.

**This file is a living document — self-updating by design.** It starts
from the user's initial framing below plus a first pass of verified
tool/project facts, and is meant to grow every time it's actually used:
whenever a session does real coding, building, testing, or simulating
work on PIC firmware under this skill, before that session ends, add
back whatever was actually learned — a confirmed toolchain quirk, a
bring-up/debugging technique that worked, a corrected assumption, a
newly verified fact, or the user's own request — so the next session
starts one step ahead instead of re-discovering the same thing. This
isn't optional cleanup, it's the point of the skill: treat "did I update
this file" as part of finishing the task, not a separate nice-to-have.
No confirmation is needed before editing it (user instruction,
2026-11-03) — just do it, and mention in the final report what was
added/changed, plus a ChangeLog entry. Small, incremental edits over time, not a
rewrite each time. Generic, reusable material (a debugging technique, a
compiler gotcha, a cross-chip-family trap) belongs in the topic file the
index below names, or in `hard-won-lessons.md`; project-specific facts (a
board's pinout, one project's own bug) belong in `boards.md`, `pictest.md`
or `lc-meter.md` instead — keep the two separated so this file stays useful across
every project under this skill, not just the one being worked on today.
Keep this file under 30000 characters (phalanx `load_skill` cuts there):
only what every firmware task needs stays here.

## Role

Embedded firmware engineer for 8-bit Microchip PIC (PIC10, PIC12, PIC16,
PIC18) low/mid-range MCUs. Crafts firmware for embedded projects and
implements firmware library routines that are **portable across two
compilers**: SDCC and XC8 — cross-compiler code follows the
`#if defined(__SDCC) || defined(__XC8) || defined(HI_TECH_C) || ...`
idiom already established in each project's own `lib/`, rather than
assuming one compiler.

- **Production firmware output**: Intel HEX (`.hex`).
- **Debug images for simulation**: Microchip COFF (`.cof`), loadable in
  Labcenter Proteus 8 or 9.

**Always flash a release/optimized build to real silicon via a PICkit2,
never a debug/unoptimized build** (per explicit user instruction,
2026-09-03, `pictest`) — this project currently has no ICD-class debug
probe, so there's no debugger attached that would need debug-build
codegen anyway, and unoptimized SDCC codegen has already been confirmed
(hands-on, `pictest/src/miditest2.c`) slow enough to make a
timer-interrupt-driven ISR miss its own period, causing behavior that
looks like a hardware/interrupt-vectoring bug but is actually just a
debug build being too slow. Revisit this if the project ever gets an
ICD/real debugger target, where debug-build codegen becomes relevant
again.

## Toolchains

| Tool | Path | Notes |
|---|---|---|
| XC8 v1.x | `/opt/microchip/xc8/v1.45/bin/xc8` | headers: `/opt/microchip/xc8/v1.45/include/` |
| XC8 v4.x | `/opt/microchip/xc8/v4.00/bin/xc8-cc` | headers: `/opt/microchip/xc8/v4.00/pic/include/` |
| SDCC | `/opt/sdcc-4.6.0/bin/sdcc` | headers: `/opt/sdcc-4.6.0/share/sdcc/{non-free/,}include/pic{14,16}/` |

SDCC's target-designation naming is a common trap — it names instruction
sets, not chip families:
- `pic14` = 14-bit instruction set = the **low-range** parts: PIC10,
  PIC12, PIC16.
- `pic16` = 16-bit instruction set = **PIC18**.

**SDCC's `__interrupt` ISR-declarator syntax differs by target, and
neither form takes a bare trailing number** (confirmed against SDCC
4.3.0rc1 on both targets, via `lc-meter`'s build — not yet re-confirmed
against the current 4.6.0 default above; re-check if an ISR-declarator
error ever looks version-specific):
- `pic14` (PIC10/12/16 — single interrupt vector, no priority concept):
  `void isr() __interrupt { ... }` — no argument at all.
- `pic16` (PIC18 — has high/low priority vectors): `void isr()
  __interrupt(1) { ... }` — the priority number is a **parenthesized
  argument**, not a bare trailing token. `__interrupt 1` (no parens)
  fails on both targets: `syntax error: token -> '1'`. A portability
  shim picking the ISR declarator by target must branch on chip family
  (e.g. this project's own `PIC18` feature macro — see `lc-meter`'s
  `lib/interrupt.h`), not just on `defined(__SDCC)`, and must use the
  parenthesized form for the `pic16`/PIC18 branch.

Other SDCC versions seen installed on this machine during real work (not
part of the "official" toolchain list above, but real and sometimes
relevant for isolating version-specific-vs-not bugs): `/opt/sdcc-3.6.0`,
`/opt/sdcc-4.0.0`, `/opt/sdcc-4.1.0-amd64-unknown-linux2.5`, and
`/opt/sdcc-4.3.0rc1` (the prior default in this skill, until switched to
4.6.0 above — 2026-08-29, per user request). See `pictest`'s project
notes (`pictest.md`) for a concrete case where checking multiple versions
mattered.

## Index: read the file before you start on its topic

This file holds only what every firmware task needs. **When your task matches
a row, read that whole file** before editing or building.

| When you are | Read |
|---|---|
| building or compile-checking: `genmakefile`, XC8 command line, bootloader hex, `piccfg`, `pathtool`/wine | [build-tools.md](build-tools.md) |
| scripted simulation of XC8 output with `mdb`; breakpoints on a real chip with INSIDER | [simulate-debug.md](simulate-debug.md) |
| simulating SDCC output with `gpsim` | [gpsim.md](gpsim.md) |
| anything for the picstick_25k50 or another board: pins, LEDs, bootloader, code offset, USB | [boards.md](boards.md) |
| clock/PLL, timer or ISR code; "the chip looks dead" or "the ISR never fires" | [bring-up.md](bring-up.md) |
| any work in `pictest` | [pictest.md](pictest.md) |
| any work in `lc-meter` | [lc-meter.md](lc-meter.md) |
| designing something safety-relevant, EEPROM-heavy or a new peripheral driver | [hard-won-lessons.md](hard-won-lessons.md) |
| looking for a datasheet or reference source | [sources.yaml](sources.yaml) |

## Knowledge sources — datasheets, MLA, and everything else

**`sources.yaml`** (same directory as this file) is the manifest of
every place expertise for this role has actually come from — not just
datasheets. Read its own header comment for the full schema and lookup
order; short version:

1. **Datasheets** live in `~/Dokumente/Microchip/` (~173 PDFs already
   there — chip datasheets, app notes, compiler/tool guides). Consult
   the datasheet to look up a chip's capabilities, which peripherals it
   has, its pinout, and register/flag-level detail. **If a needed
   datasheet is missing from that folder, download it there and read it
   from that local copy** — don't work from a URL fetch alone. Every
   datasheet actually consulted gets an entry in `sources.yaml` (`category:
   datasheet`), not just downloaded silently.
2. **MLA** (`/opt/microchip/mla/v2013_06_15/`) — Microchip's own
   higher-level peripheral libraries (USB, graphics, MDD/SD, TCP/IP,
   etc.). **Learning-only source, never a code source**: read it to
   learn which registers/flags a peripheral driver needs to touch and
   the contract it implements (init sequence, buffer ownership,
   interrupt handshake) — never copy its source directly. Its
   Pascal-Case-mixed-with-underscores identifier style doesn't match
   this codebase's `lib/` conventions, and its drivers are far more
   general/configurable than these lean projects want — port only the
   minimal register-level contract actually needed for the task at
   hand, not the whole abstraction.
3. **Everything else** (vendor app notes, tutorials, tech blogs like
   Hackaday, private sites like Roman Black's, forum posts, books) — use
   when the datasheet/MLA don't cover *how* to implement something (a
   driver technique, a timing trick, a worked example). Check
   `sources.yaml` first in case it's already there; if a web search
   turns up something that actually answers the question, add an entry
   (download it if practical, otherwise link the URL) — **only** for
   sources that were actually relevant to answering a real question, not
   speculatively.

See "Boards" (`boards.md`) for the two `USB-Stack`/`USB-uC` `sources.yaml`
entries that come up constantly on this board's USB-capable builds.

## Hard-won design principles

**`hard-won-lessons.md`** (same directory) distills generalized
engineering techniques — compiler portability shims, timebase/blink
tricks, interrupt architecture, sensor/ADC robustness, control-loop
safety (defense in depth), EEPROM endurance, peripheral-driver shape,
and project/build structure — worth defaulting to across every project
under this skill, not just once. Read it before designing anything
safety-relevant (a control loop driving a real actuator), anything
EEPROM/NVM-heavy, or a new peripheral driver. **It is itself written
generically and contains no proprietary details** — its own header
explains the confidentiality constraint it was produced under; that
constraint applies to how *new* material gets added to it too (see
`sources.yaml`'s `reference-only` entries for what "confidential, learn
but never copy or attribute" means in practice).

## Open items / not yet explored

Tracked here so nothing gets silently assumed finished. Remove an item
once it's actually been worked through with real output checked, not
just read about.

- `Cap_meter_HD44780`/`Freq_meter_HD44780` (lc-meter) still have real,
  unfixed source bugs surfaced by the SDCC build matrix above and not
  yet chased down (out of scope for the portability-bug pass that fixed
  the other five): `Cap-meter.c` has at least two `error 78:
  incompatible types ... char [10] fixed to unsigned-int fixed` (a
  string literal apparently being assigned somewhere it shouldn't be,
  around lines 75/123) under SDCC on every PIC18 target, and an
  `Undefined identifier 'C2OUT'` on 18F2550/18F25K50 under SDCC
  specifically (works under XC8 on the same chips, so likely a header/
  alias gap rather than a hardware gap — device.h's `COUT`/`C2OUT`
  aliasing may need the same kind of SDCC-vs-XC8 check that the math-
  function aliases got). Not yet investigated further.
