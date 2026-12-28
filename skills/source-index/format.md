# Index templates

Leave out any section that would be empty. `fix` maintains a line count written as
`path 123 - text` or `| path | 123 | text |`.

## Root INDEX.md

```
# NAME index (read this first; paths relative to repo root)
Sub-indexes: src/INDEX.md (what), lib/INDEX.md (what), ...

Jump targets (open directly, no search needed):
- symbol or topic: path
- main(): path

Task -> files:
- configure and build: paths
- tests: paths
- known defects, roadmap, history: paths

dir/ (directories without their own index):
dir/file 123 - one line
```

## DIR/INDEX.md

```
# DIR/ index (read this first; paths relative to DIR/)
What lives here, and the naming convention, in one or two lines.

Task -> files:
- task: paths

Key files:
file 123 - one line
```

Where an index replaces reading the files (small tool directories), add what a user of them needs:
exports, command line, data flow.

## README.md pointers and catalog

```
## How it fits together

    main() -> read input -> parse -> tree -> evaluate -> builtins (table)

- State: `struct app` in [`src/app.h`](src/app.h), owned by `main()`, changed by evaluate only.
- Pure (no globals, no I/O): [`lib/str/`](lib/str/), [`lib/fmt/`](lib/fmt/).
- Everything that touches the system: [`src/io/`](src/io/).

## Where things are

| Part | Start at |
|---|---|
| main loop | [`src/main.c`](src/main.c) `main()` |
| rendering | [`src/render/`](src/render/) |
| input handling | [`src/input.c`](src/input.c) `input_dispatch()` |

## Source layout

[`INDEX.md`](INDEX.md) says which files to read for a task.

| | |
|---|---|
| [`src/INDEX.md`](src/INDEX.md) | one line |
```
