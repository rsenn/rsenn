---
name: cmake-scripting
description: Writing CMake build scripts (CMakeLists.txt, cmake/*.cmake modules, install(CODE), -P scripts) from a repository of proven patterns - list and set helpers, string and path helpers, compiler flag and feature checks, option macros, ccache, applying patches in ExternalProject, config-define generation. Use whenever creating or editing a CMakeLists.txt or a .cmake file, adding a check_*/option_* helper, an install rule that has to rewrite or generate a file at install time, or when asked whether a generic cmake function for a task already exists. The pattern files live in cmake/ and are copied into projects, not rewritten.
---

# CMake build script coding

A global skill: a repository of CMake patterns taken from the author's projects, and the rules for using them.
The files in `cmake/` are the canonical copies. To use one in a project, copy it into the project's `cmake/` and
`include()` it; do not retype a helper that is here.

For the qjs-* QuickJS bindings the shared layer (FindQuickJS, BuildQuickJS, QuickJSModule, qjsm, ...) belongs to the
`quickjs-native-bindings` skill and is kept in step by its `scripts/cmake-sync.sh`. Its MANIFEST lists `Functions`,
`Checks` and `Compat` without a copy: the copies of those three are in this skill.

## This skill is self-modifying: learn as you work

Whenever work under this skill teaches something it does not already say, edit the skill before finishing the task:

- a helper you wrote that was missing here, and would be useful in the next project: add it to the best fitting
  file in `cmake/` (or a new file), add the file to `cmake/MANIFEST`, and a row below
- a mistake and the rule that would have prevented it; an API quirk, a portability difference between CMake
  versions or generators found by running it; a statement here that turned out wrong
- verify before writing (run cmake, `cmake -P`, a scratch project); never record a guess
- one precise line over a paragraph; state the rule and the reason, no session history
- the skill dir is a symlink into the `rsenn` repo; leave committing that repo to the user and say in the reply what
  you changed here. Log every change in `ChangeLog` (hyphen bullet with the date, then the text on the next line
  indented by 2 spaces, lowercase, newest last)

## The work loop (every cmake task under this skill)

1. **Look first.** `scripts/cmake-index where NAME`, `scripts/cmake-index` and `grep -n` over `cmake/*.cmake` find a
   pattern for the chore at hand. A chore that is "set operations on a list", "an identifier from a flag", "check a
   compiler flag and add it", "turn a feature check into a `-DHAVE_X`" is probably here.
2. **Use what exists.** Copy the whole pattern file into the project's `cmake/` and `include()` it; do not copy a
   function out of it (the files stay whole so `diff` and `scripts/cmake-index drift` keep working). If the project
   already has its own copy that is newer or better, bring the improvement back into this skill (`diff` the two,
   merge into the canonical file, update `MANIFEST`) instead of leaving two versions.
3. **Otherwise write it in the project**, as a function or macro with a header comment (below).
4. **Review for reuse before the task ends.** Run the test under "Is it generic enough?". If it passes, add it to
   this skill (see "Where a new helper goes" and "Adding a pattern") in the same task, without asking, and say in the
   reply what went where. If it fails, leave it in the project and say nothing more.

## Is it generic enough?

Add a helper to the repository only if all of these hold:

- no project name, target name, path or variable of the project is in its body (they come in as arguments or are
  found with the standard variables)
- the chore is one that other projects meet: it occurs in more than one of the author's projects, or it is a known
  recurring CMake chore (probing a flag, rewriting a file at install time, generating a launcher, an option with side
  effects, a list operation)
- it does one thing and takes its inputs as arguments; its output goes to a named variable or a named file
- it was run in a scratch project (or with `cmake -P`) and its result checked, including the failure case
- it does not duplicate a name already defined (`scripts/cmake-index where NAME` and `dups`); if it improves one,
  change that one

A helper that is only a glue step of one build (a custom target for one tool, a list of this project's sources)
stays in the project.

## Where a new helper goes

Decide in this order; the first rule that matches wins.

1. **It runs in script mode** (`cmake -P`, `install(SCRIPT)`, `PATCH_COMMAND`): a new file of its own, named
   `<Verb><Noun>.cmake` (`ApplyPatches.cmake`), because a script has no project and cannot share a file that calls
   project commands.
2. **It integrates one external tool or build step** (a compiler cache, a launcher generator, a packager): a file of
   its own named for the tool (`CCache.cmake`). A second helper for the same tool goes in that file.
3. **Otherwise by what it does**, into the file whose scope it matches:

| File | Scope: a helper goes here when it ... | Does not go here |
|---|---|---|
| `Functions.cmake` | works on CMake values only, needs no compiler and no project: list and set operations, string escaping and splitting, path operations, printing, dumping and `message` helpers, environment variables, cache-argument forwarding | anything that probes the compiler or the system |
| `CheckFlags.cmake` | probes one compiler or linker flag and appends it to a variable (`check_*_flag`) | probes for headers, functions, types or libraries |
| `Checks.cmake` | probes the system (headers, functions, types, libraries, platform) and defines a `HAVE_*`-style macro or variable | flag probes that append to a flags variable; user options |
| `Options.cmake` | is an `option_*` macro: an `option()` together with the definitions, flags and variables it switches | a check without an option |
| `Install.cmake` | produces a file at install time, when the prefix is known: rewriting a script's imports, generating a launcher (rule 4) | build-time steps |
| `CCache.cmake` and any tool file | belongs to that one tool (rule 2) | other tools |
| `Compat.cmake` | exists so a project written against another project's function names configures (aliases, case helpers such as `decamelize`, shims for older CMake) | new general helpers: put those in the topical file above |
| `MoreFunctions.cmake` | nothing new: it is an overflow file whose names overlap `Functions.cmake` and `Compat.cmake` (see `dups`); new helpers go to the topical file | everything |

4. **No file fits and the helper belongs to a topic with at least two related helpers** (install-time work, packaging,
   cross-compile setup, test registration): a new topical file in UpperCamel (`Install.cmake`, `Packaging.cmake`).
   Start it with the one helper that triggered it, plus any that obviously belong beside it.
5. **No file fits and it is a single small helper**: put it in `Functions.cmake` if it works on CMake values, else in
   the nearest file by scope, and record the choice in `ChangeLog`. Do not create a file for one helper.
6. `Find<Name>.cmake` modules (a package finder) are their own files by CMake convention and are not a topical file.

When two files fit, take the narrower one. When the choice is still unclear, take the topical file and note in the
ChangeLog entry why, so the next run can move it.

## The files

| File | What it gives | Origin |
|---|---|---|
| `Functions.cmake` | the general toolbox: set operations on lists (`set_union`, `set_difference`, `set_intersection`, `set_symmetric_difference`, `set_add`, `set_remove`, `set_transform`), string escaping, `absolute_paths`, `relative_paths`, `concat`, `basename`, `var2define`, `getenv_default`, printing and dumping (`dump`, `named_dump`, `print_list`, `print_columns`, `message_table`, `init_colors`), `toolchain_cache_args` (the -D options a nested ExternalProject build needs when cross compiling for Android) | qjs-lws |
| `MoreFunctions.cmake` | `DUMP`, `CANONICALIZE`, `unset_all` (variable and cache entry), `check_size`, `find_static_library`, `ADD_UNIQUE`, `CONTAINS` | qjs-opencv |
| `Compat.cmake` | helpers that `Functions.cmake` and `Checks.cmake` do not have: `canonicalize`, `decamelize`, `ucfirst`, `camelize`, `dirname`, `addprefix`, `addsuffix`, `relative_path`, `contains`, `symlink`, `rpath_append`, `try_code`, `run_code`, `check_external`, `libname`, `check_flag(s)`, `add_nowarn_flags`, `message_table` | qjs-ort |
| `CheckFlags.cmake` | compiler flag checks that add the flag to a variable: `check_flag`, `check_flags`, `check_nowarn_flag`, `check_pic_flag`, `check_opt_none_flag`, `check_debug_gdb_flag`, `check_c_standard_flag`, `check_cxx_standard_flag`, `append_vars` | qjs-opencv |
| `Checks.cmake` | feature and platform checks that define `HAVE_*`-style macros: `check_cflag`, `check_ldflag`, `check_include_def`, `check_function_def`, `check_functions_def`, `check_type_exists_def`, `check_posix_types`, `check_windows_native`, `check_winsock2`, `check_socket_library`, `check_crosscompiling`, `check_pointer_size`, `check_alloca`, `check_memory_mapping`, `check_emscripten`, `check_libmath`, `check_fork_function`, `check_termios_winsize`, the `check_*_flags` groups for size, alignment, warnings and debug symbols | shish |
| `Options.cmake` | option macros: `option_link_static`, `option_link_time_optimization`, `option_debug_mode` | qjs-modules |
| `CCache.cmake` | `use_ccache`, `target_enable_ccache`, an `ENABLE_CCACHE` option when ccache exists; keeps the program lookup out of the cross-compile root path | qjs-opencv |
| `Install.cmake` | `install_script_rewrite(SCRIPT DESTINATION [RENAME n] [PERMISSIONS ...] REPLACE FROM TO ...)`: installs a script with plain-text replacements applied at install time (honours `--prefix` and `DESTDIR`, keeps the replacement ASCII and free of `;`, fails when a FROM is not in the script); first user: qjs-ort `tools/dump-nnw.js` into `bin/` with `'../nn/` becoming `'../share/qjs-ort/nn/` | qjs-ort |
| `ApplyPatches.cmake` | a `-P` script for `PATCH_COMMAND` of `ExternalProject_Add`: applies patches in place and skips a patch whose reverse applies (already in the tree); patches arrive `|` separated | qjs-sound |

## Rules and facts

- **CMake command names are case-insensitive**, so `CONTAINS` and `contains`, `DUMP` and `dump` are the same
  function. A later definition replaces the earlier one without a message. `scripts/cmake-index dups` lists the names
  that more than one file defines: today `add_nowarn_flags`, `append_vars`, `canonicalize`, `check_flag`,
  `check_flags`, `contains`, `dump`, `message_table`. The bodies differ between files, so the include order decides
  which one wins. Include one file of a pair, or reconcile them first (then record it in the ChangeLog).
- `Checks.cmake` defines `check_include_def`, `check_includes` and `check_includes_def` twice in the same file
  (once for each branch of a condition); read it before changing either.
- The files are written in the older explicit style (`endfunction(NAME ARGS)`, `endif(COND)`), with upper or lower
  case names; match the file you edit, new files use plain `endfunction()` and `endif()`.
- A script run with `cmake -P` (`ApplyPatches.cmake`) has no project: no `project()`, no targets, no compiler
  variables. Pass everything with `-D` and use only script-mode commands in it.
- Install-time work (writing a launcher, rewriting an import path) goes in `install(CODE ...)` or
  `install(SCRIPT ...)`, never in a build step: the prefix is only known at install time (`--prefix`, `DESTDIR`).
  Use `$ENV{DESTDIR}${CMAKE_INSTALL_PREFIX}` for where a file is written and `${CMAKE_INSTALL_PREFIX}` alone for the
  path stored inside it. Escape `$` in an `install(CODE "...")` string.
- **A nested build of another project is one level deep, never two.** When a project configures a dependency as its
  own separate build (quickjs by a qjs-* project, `execute_process`/`ExternalProject`), that nested build must not in
  turn add or build the sibling projects that include it, neither the parent itself nor others: switch them all off
  with explicit `-D<OPTION>=OFF` (a fixed list, not a glob over directories), else the nested build loops back into
  the parent or drags in the optional dependencies and cross-run host tools of projects nobody asked for. A shared
  helper directory the nested build needs is resolved separately from the option that builds it. Details for the
  qjs-* projects: `quickjs-native-bindings/cmake.md`, section BUILD_QUICKJS.

## Adding a pattern

1. Put the helper where "Where a new helper goes" says. A header comment above each function says what it is for
   and how it is called (`# name <ARGS>`, then a sentence on what it stores or does), as the files do.
2. A new file goes into `cmake/MANIFEST` (file, origin project, date) and gets a row in the table above and in the
   scope table; a helper in an existing file changes nothing in either.
3. Run `scripts/cmake-index dups`: a new name that collides with an existing one is renamed or the two merged.
4. Test it in a scratch project (`cmake -S . -B build`, `cmake -P`) before recording it.
5. Log it in `ChangeLog`: file, helper, the project that needed it.
6. Tell the user in the reply: the helper, the file, and that the skill directory has uncommitted changes.

## Tools

`scripts/cmake-index` (list, `dups`, `where NAME`, `drift`). For the qjs-* shared layer use
`quickjs-native-bindings/scripts/cmake-sync.sh`.
