# Bringing up clock/PLL, timers and interrupts

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

## Bringing up clock/PLL, timers, and interrupts on new hardware

A "the chip looks dead" or "the ISR never fires" bug report is almost
never one bug — it's a stack of independent, easy-to-conflate problems
(power/reset, clock/PLL, timer configuration, interrupt vectoring,
compiler codegen, build-type speed, a library bug) that all produce the
*same* visible symptom (an LED that never lights). Chasing it by editing
the real firmware and re-flashing is slow and confounds variables. The
technique below — developed and repeatedly validated hands-on against
real PIC18F25K50 silicon — resolved exactly such a case where five
distinct real bugs were stacked on top of each other; each individual
fix alone still left the symptom unchanged until the last one landed.

### Bisection methodology

1. **Rule out power/reset first**, cheaply and non-programmatically if
   possible (does removing/reseating an LED's current-limit resistor
   make it light via board power alone? does the programmer's own
   "identify device" command see the chip at all?).
2. **Write a maximally isolated bare-metal test** — a single `.c` file
   with NO project `lib/`/shared-header code at all, just raw SFR
   writes and `#pragma config` lines copied from a known-working
   reference. This is the single highest-leverage move in the whole
   technique: it eliminates the entire shared codebase as a suspect in
   one step, so every subsequent finding is attributable to something
   in the *isolated test* alone, not "somewhere in lib/".
3. **Verify the clock/PLL by polling a hardware ready-flag, never by a
   timed delay.** A chip with a firmware-enabled PLL (see below) takes
   a real, silicon-specific number of cycles to lock — a
   `_XTAL_FREQ`-derived `__delay_ms()` called *before* the PLL has
   locked computes its delay assuming the wrong (not-yet-reached) clock
   speed, so the actual elapsed real time is wrong in an unintuitive
   direction. Poll the ready bit (`while(!OSCCON2bits.PLLRDY) continue;`
   on PIC18 K-series parts) instead — it needs no timing assumption at
   all and is strictly more correct.
4. **Prefer a *continuous, ongoing* signal over a one-shot "reached
   threshold" test when checking whether an ISR fires at all.** A test
   like `while(ticks < N) continue; LED = ON;` only ever shows success
   once, at the very end — if anything periodically interrupts forward
   progress (a watchdog reset restarting `main()`, a starved main loop),
   the test looks identical to "the ISR never fires" even though it
   actually fires constantly. A free-running toggle (e.g. a Bresenham-
   accumulated 1-second LED toggle, see below) instead shows *any*
   forward progress immediately and continuously, and — because a reset
   restarting `main()` from scratch still resumes toggling at roughly
   the right rate — is far more robust evidence than it might seem.
   Use the one-shot form only after the continuous form has already
   confirmed the ISR fires at all, to pin down a specific numeric
   threshold or timing detail.
5. **Change exactly one variable per flash-and-observe cycle**, and keep
   every prior test's `.c` file around under a scratch directory rather
   than overwriting it — the working sequence of small diffs is itself
   the debugging record, and stepping back to compare two adjacent
   variants (`diff old.c new.c`) is often what actually reveals the
   real distinguishing factor once a fix is found (see "Timer0 needs an
   explicit enable bit" below for a case where this diffing directly
   found a library bug that random guessing would have missed).
6. **Once the isolated test works, re-introduce real project code in
   stages** (bare peripheral drivers first, then the real ISR content,
   then the real build type/optimization flags) rather than jumping
   straight back to the full original firmware — each stage re-confirms
   nothing new broke, and a regression at any stage narrows the search
   to just what changed in that step.

### Clock / PLL bring-up (INTOSC + firmware-controlled PLL parts)

On PIC18 parts with an internal-oscillator-driven PLL path (e.g. the
K-series, `FOSC=INTOSCIO`-style config), the PLL itself is
**firmware-enabled, not config-fuse-enabled** — the config fuses only
select which multiplier/divider chain is *available*. The actual
sequence (verified against PIC18F25K50, likely the same shape on
sibling K-series parts — check the specific chip's datasheet's
oscillator block diagram, e.g. "Simplified Oscillator System Block
Diagram" and its PLL-select truth table, before assuming identical bit
names on a different part):

```c
OSCCONbits.IRCF = 7;       // select the HFINTOSC frequency that feeds the PLL (e.g. 16MHz)
OSCTUNEbits.SPLLMULT = 1;  // select the PLL multiplier (e.g. 3x: 16MHz -> 48MHz)
OSCCON2bits.PLLEN = 1;     // engage the PLL
while (!OSCCON2bits.PLLRDY) continue; // poll, don't assume a fixed delay (see bisection step 3)
```

**A known real compiler-generation bug**: this exact sequence, byte-
identical, was confirmed (via reading `PLLRDY` directly on real
hardware, independent of any software timing assumption) to lock
correctly under XC8 v2.x/v4.x but to *never* actually lock under legacy
XC8 v1.45 — `PLLRDY` simply stayed 0 forever with the v1.45-compiled
binary. This is a genuine codegen-generation difference, not a source
bug — if a PLL refuses to lock and the enable sequence above looks
correct, recompiling with a different compiler *generation* (not just a
different chip header) is a legitimate, cheap thing to try before
assuming the sequence itself is wrong.

### Interrupt Service Routine declarator syntax across compilers

See "SDCC's `__interrupt` ISR-declarator syntax differs by target"
in `SKILL.md` for the SDCC pic14-vs-pic16 argument-count rule. Modern XC8
(v2.x+/v4.x, detectable via `__XC8_VERSION`, distinct from legacy v1.x
which has no such macro) uses an attribute-style specifier instead of
the legacy `interrupt` keyword:

```c
void __interrupt() isr(void) { ... }             // single-vector (compatibility-mode) form
void __interrupt(high_priority) isr_hi(void) { ... }  // dual-priority: high
void __interrupt(low_priority)  isr_lo(void) { ... }  // dual-priority: low
```

**Placement matters and fails silently if wrong**: `__interrupt(...)`
MUST appear *before* the function name, matching every example in the
XC8 PIC C Compiler User Guide (`xc8-v4-user-guide-pic` in
`sources.yaml`). Writing it *after* the parameter list instead
(`void isr(void) __interrupt()`) compiles with no error or warning at
all, but the function is never actually wired to the interrupt vector —
confirmed hands-on on real hardware. This is exactly the kind of bug
bisection step 2's isolated test is built to catch cheaply.

SDCC's pic16 (PIC18) port places `__interrupt(1)` at vector 0x0008 and
`__interrupt(2)` at vector 0x0018 — confirmed directly by compiling a
two-ISR test file and reading the generated `.asm`'s vector-table
entries (`grep` for `0x000008`/`0x000018` in the `.asm`; each should
show a `GOTO` to the corresponding ISR), which is a reliable, fast way
to confirm vector placement for *any* new compiler/target combination
before trusting it on hardware.

**A real SDCC pic16 CLI gotcha**: invoking `sdcc file.c -o out.hex` as
one combined compile+link step can fail opaquely
(`out.hex.o: No such file or directory`) even though the source compiles
fine. The reliable two-step form is `sdcc -c file.c` (produces
`file.o`) then `sdcc file.o -o out.hex` (links using the actual `.o`,
not `.rel` — despite `.rel` being the traditionally-documented SDCC
intermediate format name, `-c` on this port's toolchain actually emits
`.o`). This project's own `build/sdcc.mk` already does the two-step
form correctly via `gplink`; only hand/ad-hoc SDCC invocations outside
that build system hit this.

### Dual-priority interrupts (PIC18)

`RCONbits.IPEN` must be set to `1` **before** `GIE`/`PEIE` are enabled
— with `IPEN=0` (POR default), PIC18 hardware routes every interrupt
through the single 0x0008 vector regardless of any peripheral's own
priority bit, so enabling `IPEN` after interrupts are already live does
nothing useful. Each peripheral's own priority bit (`TMR0IP`/`IOCIP` in
`INTCON2`, `RCIP`/`TMR1IP`/... in `IPRx` — names vary by peripheral,
grep the chip header for `*IP` fields) steers that specific source to
the high (0x0008) or low (0x0018) vector; the dual `__interrupt()`
declarations above only place the two ISR *bodies* at the right
addresses, they don't touch `IPEN` or any peripheral's priority bit —
that division of responsibility is deliberate and needs both halves
done for dual-priority to actually take effect.

**When splitting pays off**: a single shared-vector ISR that calls
several peripherals' self-guarding "check my own flag, bail if clear"
service macros unconditionally is correct, but the per-call overhead of
each check is paid on *every* interrupt regardless of source — this is
free when all sources fire at similar, low rates, but becomes real,
measurable overhead once one source (typically a fast free-running
timer) fires far more often than the others. Splitting the fast
source's servicing into a high-priority ISR and moving the
infrequent-but-heavier peripherals to a separate low-priority ISR means
those low-priority handlers only actually run when their own interrupt
fires, instead of being polled at the fast source's rate — confirmed to
matter in practice (see "debug vs release build speed" below for the
concrete case this was diagnosed from).

**A serious, reproducible SDCC pic16 bug: calling a non-trivial function
before dual-priority interrupts are configured can silently corrupt
something**, breaking every ISR that runs afterward (symptom: a
main-loop `while(shared_var != X) continue;`-style wait hangs forever —
looks exactly like "the ISR never fires" even though the interrupt
mechanism itself is fine). Confirmed via careful bisection against real
PIC18F25K50 silicon (2026-09-03): with `RCONbits.IPEN=1` and dual
`__interrupt(1)`/`__interrupt(2)` ISRs declared, calling a ~5-local/
temporary-byte function (a real driver init routine) before interrupts
are enabled broke the whole mechanism, while an otherwise-identical
trivial 1-local-byte function call at the same point did not — isolated
by swapping only that one function call between an already-confirmed-
working raw-register test and the failing one, and independently
confirmed by reading the correct-looking generated `.asm` for the
"breaking" function in isolation (its own codegen was fine on its own;
the corruption only manifested in combination with the dual-priority
interrupt declarations elsewhere in the same program). The leading
suspect is SDCC pic16's default argument-passing "stack" — gplink links
in a fixed `_stack` section (`sdcc -mpic16 --help` documents
`--stack-size` for it, default 16 bytes, minimum 4) that a deeper call
can plausibly overflow — but neither `--stack-size=N` (rejected as an
"unknown compiler option" at both compile and link stages on this
build) nor gplink's own `-t SIZE`/`--stack SIZE` (`gplink --help`;
errors with `The "_stack" symbol already exists` — it collides with the
one SDCC's own runtime startup already links in) actually fixed it, so
the root cause and a proper fix remain unconfirmed. **The practical
workaround that DID work**: inline the offending function's register
writes directly at the call site instead of calling it, avoiding
whatever the corruption mechanism is rather than fixing it. If this is
ever hit again, the fully-isolated bisection method above (swap one
function call at a time between a minimal working dual-priority test
and the suspect code, holding declarations/priority-bit setup fixed) is
the fast way to confirm/deny the same cause; if a real fix is ever
found (a working stack-size override, a linker script edit, an SDCC
version where this is fixed), replace the inlining workaround and
update this note.

### Timer0 needs an explicit enable bit on PIC18 (not on baseline/mid-range parts)

A cross-chip-family porting trap, found via bisection-step-5 diffing
between a working isolated test and a broken one: **PIC18's Timer0 has
an explicit `TMR0ON` enable bit (`T0CON` bit 7)** that must be set for
the timer to run at all. Baseline/mid-range parts (PIC10/12/16) have no
such bit — Timer0 there is always running whenever its clock source is
selected, so driver code written against/ported from a baseline/mid-
range Timer0 init routine can compile cleanly for a PIC18 target, run
with no errors, configure every *mode* bit correctly, and yet Timer0
simply never starts — no ticks, no overflow interrupt, ever. Always
verify a `TMR0ON`-equivalent (or the target family's own timer-enable
mechanism) is explicitly set when porting a timer driver across PIC
families; don't assume "no error, no crash" means the peripheral is
actually enabled.

**A further, more subtle finding, confirmed via careful bisection**
(isolate this specifically if a timer configures correctly per the
above but still doesn't visibly run): writing `TMR0ON` in the *same*
instruction/statement as other `T0CON` mode bits (e.g.
`T0CON = 0x88;` setting `TMR0ON` and `T08BIT` together) was observed to
silently fail to actually start the timer on real PIC18F25K50 silicon,
while writing the mode bits first and setting `TMR0ON` in a separate,
later statement worked reliably in both 8-bit and 16-bit Timer0 modes.
This wasn't cross-checked against the chip's errata sheet, so the exact
mechanism (a real silicon quirk vs. some other coincidental factor in
the specific tests that isolated it) isn't fully confirmed — but the
two-statement form (mode bits first, `TMR0ON` set separately afterward)
is now the safe default to use, and worth deliberately re-testing (with
the errata sheet checked first) if it's ever suspected not to generalize
to a different PIC18 part or Timer0 mode.

### Debug vs. release build speed can look exactly like "the ISR is broken"

An ISR that must keep up with a fast, frequent interrupt source (e.g. a
free-running timer with no prescaler) can take measurably longer to
execute under an unoptimized/debug build than under a release/optimized
one. If that ISR's own execution time exceeds its interrupt's period,
the interrupt effectively re-fires back-to-back, starving the main loop
of almost all its CPU time — main-loop-driven behavior (an LED sequence,
a boot indicator) then runs in extreme slow motion instead of stalling
outright, which reads exactly like "nothing is happening" over a short
observation window and only reveals itself as "it's just very slow" if
watched for tens of seconds rather than a few. Two independent
takeaways from this: (1) **always flash a release/optimized build to
real silicon via a programmer with no attached debugger** — see the
note under Role in `SKILL.md`; a debug build is for a debugger-attached target,
not for judging whether real firmware works — and (2) if a slow-but-
real signal is ever observed on what looked like completely dead
hardware, don't dismiss it as noise; extend the observation window
before concluding the interrupt truly never fires.

### Defensive default: don't trust a config-bit's POR default for a firmware-gated feature

When a config fuse selects "firmware-controlled" for some feature (e.g.
`WDTEN = SWON`, meaning the watchdog's actual on/off state is gated by
the runtime `SWDTEN` bit rather than fixed by the fuse), explicitly
write that runtime bit to the desired state early in `main()` rather
than assuming its Power-On-Reset default — the POR default for this
class of bit isn't necessarily 0 on every device/silicon revision, and
getting it wrong (e.g. the watchdog turning out to be enabled when the
firmware assumed it was off) produces a periodic-reset symptom that
looks exactly like other timing/interrupt bugs in this same section.
Cheap to add, and rules out a whole class of "looks like it resets
itself" reports in one line.
