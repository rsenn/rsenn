# rsenn skills - index and load rules

Skills live in `~/Sources/rsenn/skills/<name>/SKILL.md` and are symlinked into `~/.claude/skills/`.
Reference this file from `~/.claude/CLAUDE.md` with `@/home/roman/Sources/rsenn/skills/CLAUDE.md`.

## How to apply this index

- **AUTO** = invoke the skill (Skill tool) *before* the first edit/command of the task; no need to ask.
- **SUGGEST** = the skill would help but the task is not clearly in scope; say in one line which skill
  and why, and load it on a yes.
- Several skills can apply at once; load all AUTO ones. A skill's own rules (confirmations for
  publishing, remote destructive actions) always stay in force.
- If a task touches a skill's domain while you are already deep in it, load it then; do not wait.
- Skills that "learn" (`release-management`, `remote-targets`, `phalanx-drive`) are loaded at the start **and**
  update themselves at the end of the task; do not skip the learning step.

## Index

| Skill | Domain | AUTO-load when | SUGGEST when |
|---|---|---|---|
| [`diet-coding`](diet-coding/SKILL.md) | lean C: one function per file, `lib/<module>/` primitives, explicit lengths, static linking, size measuring | writing/reviewing C in a project that has `lib/` primitives (c-utils, shish, chaosircd-style); adding a function/module/header to `lib/` or `../c-utils/lib/`; replacing a libc call (`strlen`, `printf`, `memcpy`, `str*`) with a primitive; the user says "diet", "small", "bloat", "binary size" | any new C code where binary size or startup time was mentioned; before adding a libc dependency to a size-sensitive tool |
| [`c++-coding`](c++-coding/SKILL.md) | C++ coding rules: declare then assign+test, declarations at the top of the block, naming, error returns, templates, layout, C++ comment form | writing/editing/reviewing C++ (`.cpp`, `.cc`, `.cxx`, `.hpp`, `.hh`, C++ in a `.h`), `quickjs-*.cpp` included | the user states a C++ style preference (add it to the skill) |
| [`quickjs-native-bindings`](quickjs-native-bindings/SKILL.md) | C/C++ bindings that wrap a library as a QuickJS module | creating/editing a `quickjs-*.c`/`.cpp` file; designing a binding's JS API; adding a class/method/getter/enum/callback/Promise-returning function to a binding; wrapping a C++ class hierarchy; editing `cmake/{FindQuickJS,BuildQuickJS,QuickJSModule,qjsm}.cmake` or syncing cmake files across qjs-* projects; `BUILD_QUICKJS` | the user wants to "expose X to JS/qjs" and the route (binding vs script) is not decided; porting a library for qjsm |
| [`quickjs-scripting`](quickjs-scripting/SKILL.md) | JS scripts for qjsm, portable to node/bun/deno/browser | creating/editing a standalone `.js`/`.mjs` script meant for qjsm; choosing which qjs-* module to import; checking cross-runtime portability; debugging with qjsm-debugger | any small automation/tooling script in a QuickJS-using repo; the user asks to "script" something in JS without naming a runtime |
| [`github-pages`](github-pages/SKILL.md) | project landing/doc sites via `tools/site`, `sites/<name>` | creating or restyling a site under `sites/`; adding a doc page to a site's nav; syncing/publishing a site to a `gh-pages` branch; editing `base.css` or site themes | a project is released/changed in a way that makes its landing page numbers stale; the user asks for "docs", "a demo page" or "a playground" for a project |
| [`release-management`](release-management/SKILL.md) | version bump, changelog, build+package for many targets, tag, GitHub release | the user says release, bump version, changelog, release notes, tag, publish, "ready to release?"; building packages for several targets (cpack, cross toolchains) | the work is clearly the end of a feature cycle (`TODO`/`BUGS` empty, tests green) and no release was mentioned; before pushing a tag |
| [`remote-targets`](remote-targets/SKILL.md) | build/test/debug/deploy on other machines: Pi, Android/Termux, Windows (MinGW/MSYS2/Cygwin/MSVC), musl, dietlibc, Cosmopolitan/cosmocc (APE), emscripten, WASI; over ssh/sshfs/adb/serial/rdp/vnc/remote debugger | any task that must run, cross-compile for, deploy to or debug on a machine other than this one; "try it on the pi/phone/windows box"; adb, termux, gdbserver, sshfs, serial console, qemu-user, wine, cosmocc/APE/`.com` portable binaries; adding a site to `sites.yaml` | a build is requested for a non-host target (`cfg-musl`, `cfg-cosmo`, `cfg-mingw*`, `cfg-aarch64`, `cfg-termux`, `cfg-diet`, `cfg-emscripten`, `cfg-wasi`) even if only compiling; a test passes only under emulation and device confirmation would be valuable |
| [`comment-style`](comment-style/SKILL.md) | comment formatting for C, C++, JS: YAML rule database (`rules.yaml`) and rulesets per context (`C \| quickjs \| prototype`, `JS \| script \| function`, ...) | writing, rewriting or reviewing any comment, doc block, file banner or prototype comment in a `.c/.h/.cpp/.js/.mjs` file | the user complains about comment wording, width or format |
| [`tool-registry`](tool-registry/SKILL.md) | registry + learning loop for the qjs-* CLI tools (qjs-modules, qjs-ffi, qjs-debugger, qjs-lws tools: extract-c, source-scanner, nm-symbols, runtime-diff, qjs-ffi-describe/genbindings/genstructs, qjsm-debugger, ...); run via `tool-registry/scripts/qtool` | analysing C/JS sources (function/type/identifier index, dead code, struct layout, comments), comparing APIs across qjsm/node/bun/deno, auditing JS imports/exports, highlighting or converting docs; any of these skills active: `diet-coding`, `quickjs-native-bindings`, `quickjs-scripting`, `github-pages`, `release-management`, `remote-targets`; the user suggests a way to use a tool | a tool misbehaved or lacked an option (log it in PROPOSALS.md); a bulk mechanical job (per-function comments, renames, summaries) could be offloaded to a local model via phalanx |
| [`cmake-scripting`](cmake-scripting/SKILL.md) | CMake build scripts from a repository of patterns: list/set/string/path helpers, flag and feature checks, option macros, ccache, ApplyPatches, install-time code | creating/editing a `CMakeLists.txt` or `.cmake` file; adding a `check_*`/`option_*` helper; an `install(CODE)`/`install(SCRIPT)` rule; the user asks whether a generic cmake function/macro exists | a project grows a helper that looks reusable (add it to the skill's `cmake/`); a configure error about an unknown cmake command from a shared file |
| [`mcu-firmware-engineer`](mcu-firmware-engineer/SKILL.md) | 8-bit PIC (PIC10/12/16/18) firmware, SDCC and XC8 portable | any work in `pictest`, `lc-meter`, or a PIC project: lib/ routines, `genmakefile`, `piccfg` config words, `.hex`/`.cof` for Proteus | the user mentions a PIC part number, a Microchip MCU, SDCC/XC8, or a breadboard/firmware idea on a small MCU |
| [`eagle-circuit`](eagle-circuit/SKILL.md) | design a circuit and emit an EAGLE `.scr` script | asked to design a circuit, schematic, breakout, harness or wiring for EAGLE; turning a circuit idea into something EAGLE loads | a firmware task needs a board/wiring description that does not exist yet |
| [`phalanx-drive`](phalanx-drive/SKILL.md) | drive a running phalanx session to finish a task: phalanx-ctl, /planner over chat-bridge, local worker, approvals, triage, drive modes step/steer/handoff, task files from TODO ids | `/phalanx-drive SESSION GOAL`; asked to have phalanx / the harness / a planner / a named phalanx session do, resume or finish a task; unblocking or diagnosing a planner or chat-bridge run; "write a prompt file for tasks N2,N3" for a phalanx run | a bulk or slow job that a phalanx session could do instead (see also tool-registry delegation) |
| [`source-index`](source-index/SKILL.md) | source tree index: README.md as entry point, `INDEX.md` and `*/INDEX.md` catalogs, condensing an oversized README | asked to index, catalog or map a source tree; creating or updating an `INDEX.md`; making a project explorable for LLMs | files were added, moved or removed in a project that has `INDEX.md` files |

## Combos (load together)

- Cross-build + release: `release-management` + `remote-targets` (target builds, device smoke tests).
- Size-sensitive tool for a foreign libc: `diet-coding` + `remote-targets` (`dietlibc`, `musl`).
- Phone/Pi deployment of a QuickJS thing: `quickjs-native-bindings` or `quickjs-scripting` + `remote-targets`.
- Landing page after a release: `release-management` then `github-pages`.
- Any development skill + tools: `tool-registry` rides along with `diet-coding`, `quickjs-native-bindings`, `quickjs-scripting`, `github-pages`, `release-management`, `remote-targets` (read `skill-uses.yaml` under that skill's key; modify the skill only with the user's approval).
- C++ bindings: `c++-coding` rides along with `quickjs-native-bindings`.
- Any C/C++/JS code: `comment-style` rides along with `diet-coding`, `quickjs-native-bindings`, `quickjs-scripting` (they name the context to use).
- CMake in a qjs-* binding: `cmake-scripting` rides along with `quickjs-native-bindings` (the shared qjs-* layer is in that skill, the generic helpers are in this one).
- PIC project with a new board: `mcu-firmware-engineer` + `eagle-circuit`.

## Skill employment

Per-project minimum activation (beyond the AUTO/SUGGEST rules above):

- **qjs-\* projects with C native modules**: `quickjs-native-bindings` is always active.
- **qjs-\* projects that are JS modules or programs** (e.g. qjs-debugger): `quickjs-scripting` is active.
- `quickjs-scripting` is also active in qjs-\* C-native-module projects, but only when working on
  demo, example or library code there (not when merely writing unit tests for the C native module API).

Skills and the projects in which they must be active at least:

| Skill | Projects |
|---|---|
| `diet-coding` | shish, c-utils, chaosircd |
| `mcu-firmware-engineer` | libpicp, pictest, lc-meter, USB-uC, USB-Stack |
| `eagle-circuit` | an-tronics, lc-meter, pictest |
| `release-management` | every project with a site in `~/Sources/rsenn/sites/*`, or with a `./tools/site/` |

## Maintaining this index

- When a skill is added, renamed or its `description` changes, update its row here (domain, AUTO,
  SUGGEST) in the same change, and add its symlink in `~/.claude/skills/`.
- Keep AUTO conditions concrete (file names, verbs, tool names) so they are checkable; move vague
  ones to SUGGEST.
- Do not put project or site specifics here; they belong inside the skill (`remote-targets/sites.yaml`
  for machines, `release-management/LESSONS.md` for release lessons).

## TODO and ChangeLog

- `skills/TODO.md` lists open work on the skills themselves. Add an item when you find work you are not doing now;
  delete it when done.
- Every skill dir has a `ChangeLog` (create it the first time you change that skill). One entry per change you made:
  a hyphen bullet with the date, then the text on the next line indented by 2 spaces. Lowercase text, punctuation
  and parentheses only where really needed. Newest entry last. Example:

  ```
  - 2026-10-14
    added a Tools section pointing at tool-registry
  ```
- Log changes to a skill's own files (SKILL.md, yaml, scripts, knowledge) in the same task you make them. Leave
  committing to the user.
