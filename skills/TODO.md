# skills todo

open work on the skills themselves, newest first. tool improvements live in tool-registry/PROPOSALS.md until approved
into a tool project's TODO.md. when an item is done, delete it and note it in the ChangeLog of the skill it touched.

- cmake-scripting: add an install-time helper that copies a script and rewrites its relative imports for the installed layout (asked 2026-12-04, qjs-ort `tools/dump-nnw.js`: `'../nn/nn.js'` becomes `'../share/qjs-ort/nn/nn.js'` in bin/); qjs-ort's own convention (script under share/qjs-ort/tools, launcher in bin) needs none. Also reconcile the names defined in two files (`scripts/cmake-index dups`) and decide where the quickjs-native-bindings MANIFEST entries Functions/Checks/Compat point now
- run qtool --check after every qjs-modules reinstall and update status/verified dates in tool-registry/tools.yaml
- decide between runtime-diff and qjs-ffi-describe (overlap), see tool-registry/PROPOSALS.md
- ChangeLog files exist for tool-registry, diet-coding, quickjs-native-bindings, quickjs-scripting, github-pages, release-management, remote-targets; create one in any other skill the first time it is changed
- try the remote-targets tool ideas on a real device (describe dump on the target runtime, debugger attach) and move their skill-uses entries to tried
- quickjs-native-bindings/cmake/BuildQuickJS.cmake:150 forwards CMAKE_SYSTEM_NAME to the nested quickjs configure, which makes CMake treat a native Termux build as cross compiling (qjsc not found, found 2026-11-15); fix in the canonical copy only when the user agrees, then cmake-sync.sh apply. Same for check_cflag() (fixed cache result name RESULT) in the Checks.cmake copies, see the BUGS of qjs-modules
- binding helper roadmap in quickjs-native-bindings/helpers.md section 4 (nanovg spec, qjs-sound C and C++ helpers, qjs-opencv cleanup, qjs-modules dedup); first the user decides the strict InputOutputArray question (helpers.md section 2 point 3); the qjs-sound class registry (helpers.md section 3b) comes before the shared_ptr helpers

- quickjs-native-bindings: canonical `cmake/FindQuickJS.cmake` loads `Compat.cmake` only when `addprefix` is missing, but
  `message_table` lives in Compat.cmake; a project with `Functions.cmake` and no `Compat.cmake` include fails with
  "Unknown CMake command message_table" (qjs-opencv, 2026-11-24). Test for `message_table` instead, then `cmake-sync.sh status`.
