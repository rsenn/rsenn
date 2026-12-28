# Boards

Part of the `mcu-firmware-engineer` skill; toolchain paths and the index of the
other files are in [SKILL.md](SKILL.md).

## Boards

### picstick_25k50 — the main USB-capable target

A small PIC18F25K50 USB-stick board (plugs directly into a USB port,
LeoStick/Arduino form factor) — the primary target for anything doing
USB CDC/HID/MIDI work, and already `pictest`'s most-used board this
session (`miditest`, `rgbtest`).

- **Pin mapping / on-board specialties — `pictest/picstick.md`** (i.e.
  `/mnt/data/Projects/pictest/picstick.md`). This is the load-bearing
  reference: the board is **not** a bare PIC18F25K50 — on-board reset
  button/chain, a User LED on RA4 (JP1-6) with side effects, an
  unlabeled always-on power LED fixed to VDD, an optional crystal
  sharing RA6/RA7, no 5V→3.3V regulator (runs at 5V), and two
  independent, unrelated pin-numbering schemes (JP1/JP2 header pin vs.
  PIC DIP pin) that must both be stated together in any comment/doc
  naming a specific pin. Already the `pictest` project's own required
  reading for this board per its `CLAUDE.md`. **Read this before
  assuming any picstick pin is "free"** — several vendor-pinout-JPEG
  labels are confirmed wrong against the real schematic netlist (see
  its §1).
- **LED colours on OUR boards (user, 2026-11-04)**: the design has two
  identical red LEDs (D1 Power, D2 User LED on RA4); the picsticks built
  here have **D1 Power = red, D2 User LED = green**. "Green LED" = D2 =
  RA4 = JP1-6, active high. Details in `pictest/picstick.md` §3.
- **Design files — `/mnt/data/Projects/rsenn/picstick_25k50/`**:
  `picstick_25k50_v1.sch`/`.brd` (source of truth `picstick.md` was
  cross-checked against directly, not just the vendor pinout JPEG),
  render/pinout images, and a `construction/` subdirectory with a BOM
  (`.csv`/`.txt`/`.xlsx`) and build-order photos — useful for exact part
  values/footprints beyond what `picstick.md` already states.
- **Lineage**: a fork (by GitHub user `kaza007`) of the Pinguino
  project's PIC18F45K50 Pinguino board, shrunk to the 28-pin
  PIC18F25K50. Its own `README.md` says it originally shipped with the
  **Pinguino bootloader** (`Bootloader_v4.14_18f25k50_INTOSC.hex`), a
  *different* bootloader from the Johnny Drazi `USB-uC` one `pictest`'s
  own build matrix targets (see below). **Resolved 2026-11-04 (read from
  `/mnt/data/Projects/pinguino/pinguino-bootloaders` and `pinguino-ide`):
  the offsets differ.** See "Which bootloader is on a picstick" below.
### Which bootloader is on a picstick (Pinguino vs USB-uC)

Facts read from the Pinguino sources (`pinguino-bootloaders/p8/usb/v4.x`,
`Makefile.linux`, `src/main.c`, `src/vectors.c`, `src/hardware.h`;
`pinguino-ide/pinguino/qtgui/pinguino_core/boards.py`, `uploader/uploader8.py`)
and the shipped `hex/Bootloader_v4.14_18f25k50_INTOSC.hex` (decoded with
`ihextool`/`piccfg`). Not checked against a real board (none attached
2026-11-04). **The user's picsticks have no Pinguino bootloader (user, 2026-11-04):
build with the USB-uC offset 0x2000 and the universal hex; the Pinguino rows
are only needed for boards received with the original bootloader.**

| | Pinguino v4.14 (what the design ships with; NOT on our boards) | USB-uC (Drazi; what OUR picsticks have, user 2026-11-04) |
|---|---|---|
| identify | `lsusb`: **04d8:feaa**, custom bulk protocol, no drive | **04d8:eb78**, mass storage drive |
| application starts at | **0x0C00** (`APPSTART=0x0C00`, board table `memstart=0x0C00`, `memend=0x8000`) | 0x2000 |
| bootloader size | 0x0000-0x0A33 | 0x0000-0x1FFF |
| vectors | 0x00 GOTO 0x0A26 (bootloader), 0x08 GOTO 0x0C08, 0x18 GOTO 0x0C18 (in the hex) | 0x08 -> 0x2008, 0x18 -> 0x2018 |
| bootloader mode | **only after the reset button** (`RCON`: NOT_POR && NOT_BOR && IPEN==0); a plug-in (power-on reset) starts the application at once | button / no application |
| upload | host script: pinguino-ide `uploader8.py` (pyusb; commands READ_VERSION/READ_FLASH/WRITE_FLASH/ERASE_FLASH/RESET, 64 byte packets), IDE `pinguino-cmd` | copy the .hex onto the drive |
| config words | the bootloader hex carries them and they stay: INTOSCIO, PLLSEL=PLL3X, CFGPLLEN=ON, CPUDIV=NOCLKDIV, LS48MHZ=SYS24X4, MCLRE=ON, LVP=OFF, WDTEN=SWON, BOREN=SBORDIS, BORV=190, PBADEN=OFF, CCP2MX=RC1, SDOMX=RC7, T3CMX=RC0, XINST=OFF | ignores the config records of the app hex too |

- The uploader only sends hex records with `memstart <= address < memend`; all
  below 0xC00 (including a hex's vector stubs at 0x0000) is silently dropped,
  as with USB-uC. The config words of an application hex are never programmed
  through either bootloader (they only matter when flashed with a programmer).
- **An application built for USB-uC (`-mcodeoffset=0x2000`) does not run
  properly on a Pinguino-bootloader board**: its reset slides over NOPs from
  0x0C00 to 0x2000 and starts, but the interrupt vector forwarded to 0x0C08 does
  the same and restarts the program, so the USB ISR never runs. Build for the
  board that you have: `--code-offset 0xC00` for Pinguino (verified that the
  CDC_Serial_UART_Example.X builds with it: reset at 0x0C00, ISR stub 0x0C08,
  5297 bytes, 0x7400 bytes of flash available), `0x2000` for USB-uC.
- One hex for all three cases (Pinguino, USB-uC, standalone) would need stubs at
  0x0C00/0x0C08/0x0C18 pointing to 0x2000/0x2008/0x2018 as well as at
  0/8/0x18; `ihextool vectors` can only place stubs at `V` with target `V+offset`
  (a `--base` option for the stub location is not there yet; ask the c-utils
  session if wanted).
- Bootloader mode on the Pinguino board needs the picstick reset button (SW1,
  JP2-1) with USB attached; udev rule: `pinguino-extra/rules/99-pinguino.rules`
  (`ATTR{idVendor}=="04d8", ATTR{idProduct}=="feaa", MODE="0666"`).
- Replacing the Pinguino bootloader by USB-uC needs an ICSP programmer (the
  bootloader area is not writable through the bootloader).
- Unverified: whether our USB-Stack application re-enumerates cleanly after the
  Pinguino bootloader hands over (the bootloader leaves the USB module
  running). Check on the first real flash.

- **USB CDC/HID/MIDI work on this board** should reuse `USB-Stack`
  (CDC-ACM, USB-MIDI streaming) per `sources.yaml` — not MLA's USB
  stack, and not written from scratch — and, if it needs to coexist with
  a bootloader, `USB-uC` (see the two entries directly below, already in
  `sources.yaml`). USB-HID hasn't been touched by any project yet;
  check whether `USB-Stack` has an HID example the same way it has
  CDC-ACM/MIDI ones before assuming one needs to be written from
  scratch.

Two non-datasheet projects already in `sources.yaml`, worth knowing
about directly since they come up often in `pictest`'s USB-capable
builds (25K50/2550):
- **`USB-Stack`** (`/mnt/data/Projects/USB-Stack/USB_Stack/`) — Johnny
  Drazi's PIC18 USB device stack (found via Hackaday), used instead of
  MLA's USB stack — CDC-ACM and USB-MIDI streaming class examples.
- **`USB-uC`** (`/mnt/data/Projects/USB-uC/USB_uC.X/`) — the matching
  USB-MSD bootloader, same author. Its app region starts at
  `PROG_REGION_START=0x2000` — this is *why* the build matrix compiles
  each program at both `CODE_OFFSET=0x0000` (bare ICSP/debug) and
  `CODE_OFFSET=0x2000` (bootloader-relocated) in the same run.
