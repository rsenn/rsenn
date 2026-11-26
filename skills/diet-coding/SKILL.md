---
name: diet-coding
description: How to write lean, bloat-free C - one function per source file, a small library of string/byte/buffer primitives in lib/<module>/ instead of libc stdio/printf/string.h, explicit lengths instead of NUL scanning, static linking where unused code never reaches the binary, measuring size with size/nm. Use when writing or reviewing C that must stay small and fast, when adding a module to lib/ (or ../c-utils/lib/), when deciding where a function or header goes, when replacing a libc call with a lib/ primitive, or when asked to "diet" code.
---

# Diet coding: small, fast, nothing you did not ask for

The goal is a binary that contains only what it uses, runs without a runtime to speak of,
and can be read in one sitting. The style descends from the small-library tradition (libowfat, dietlibc),
and from the self-contained single-purpose C of tools like tcc and QuickJS: **few
dependencies, plain data, small functions, no framework.** The rules below are the
consequences, not taste.

Check the repo for its own `CLAUDE.md` first; where it differs, it wins.

## The rules in one screen

1. **One function, one source file.** `foo_bar()` lives in `foo/foo_bar.c`, nothing else does.
2. **One directory per module, one public header per directory:** `lib/foo/`, `lib/foo.h`.
3. **No stdio, no printf, no `<string.h>`, no `<stdlib.h>` in code that wants to be small.**
   Use the module primitives (`byte_*`, `str_*`, `fmt_*`, `scan_*`, `buffer_*`, `stralloc_*`,
   `alloc`) instead. In libowfat, c-utils, shish and any other djb/fefe-style codebase this is
   a prohibition, not advice: a libc function (`strchr`, `strstr`, `strlen`, `memcpy`,
   `malloc`, `free`, `printf`, `atoi`, ...) **must not be called wherever the library has an
   alternative**, in new code and in code you touch. Grep `lib/` and `../c-utils/lib/` first;
   only when no primitive exists, add one (own file) rather than reaching for libc.
4. **A string is a pointer and a length** whenever the length is known or can be kept. Scan for
   the NUL only at the border (argv, the environment, literals).
5. **The caller owns memory.** Functions fill what you hand them; allocation is explicit, and
   the amount is computable before the call.
6. **No hidden state.** No static buffers, no locale, no `errno` games beyond "return -1, errno
   says why". State lives in a struct the caller holds.
7. **Measure.** Size is a test result, not a feeling (see "Measure").
8. **Surgical.** Add the function the task needs, in its own file; do not rework neighbours.
9. **Remove indirection.** No wrapper around a wrapper, no run-time lookup by name where a direct call
   does, no generic routine used for one special case (see "Specific over generic").

## Tools

Tools: see `tool-registry/skill-uses.yaml` key `diet-coding`; run them via `tool-registry/scripts/qtool`.
Facts per tool live in `tool-registry/tools.yaml`; do not copy them here. The ones that pay off here:

- before adding a function: `qtool extract-c -l -p '^<prefix>_' lib src` (does it exist already, where)
- dead code, as an evidence ladder: `extract-c -i -c -C 0 -l lib src` (candidates; zero-reference data
  tables are false positives), then `extract-c -d -m main -l src lib`, then `nm-symbols -d` on a linked
  binary (never a bare `.a`), then human review, then `remove-dead-functions` dry run
- an ABI-relevant struct: `qjs-ffi-genstructs --format=c` emits `_Static_assert(sizeof/offsetof)` checks

Destructive tools (`remove-dead-functions -a`, `deadwood`) only on a clean git tree, after showing the plan.

## 1. One function, one source file

The linker pulls whole object files out of a static archive. If `str_chr` and `str_rchr` share
a `.o`, a program that only needs one of them carries both - multiply by hundreds of helpers
and that is the difference between 20 KB and 400 KB. So:

- The file is named exactly like its public function: `byte_copy.c` defines `byte_copy` and
  nothing else with external linkage. A family member is its own file (`byte_copy.c`,
  `byte_copyr.c`, `byte_ccopy.c`).
- A `static` helper may sit in the same file **only if no other file needs it**. As soon as a
  second function wants it, it becomes a function in its own file and is declared in the
  module's `<name>_internal.h` (below) - or in the public header if callers can use it.
- No file-scope tables or state shared by several functions in one `.c`: a function that pulls
  the table in should be the only thing that does. Shared state is a struct declared in the
  header and defined in the one file that owns it.
- A file's first line is `#include "../<name>.h"`; then the function, with its contract in a
  short comment above it (what it returns in the edge cases: empty input, not found, error).
- Write the function in the plainest loop that is correct. Tricks (word-at-a-time copies,
  unrolling) belong behind `#if`s with the plain loop as the fallback, and only after a
  measurement says they matter.

```c
#include "../str.h"

/* str_chr returns the index of the first needle in in[], or strlen(in) if none. */
size_t
str_chr(const char* in, char needle) {
  const char* t = in;

  for(;;) {
    if(!*t || *t == needle)
      break;
    ++t;
  }
  return (size_t)(t - in);
}
```

## 2. Directory layout of lib/

```
lib/
  Makefile.in              recursive: builds each subdir into its archive, then ../libowfat.a
  typedefs.h               size_t, ssize_t, fixed-width ints: the one place for them
  byte.h                   public header of module byte      } one <name>.h per subdirectory,
  str.h  fmt.h  scan.h  buffer.h  stralloc.h  alloc.h ...    } included by users as "lib/<name>.h"
  arena.h  arena_internal.h        <name>_internal.h exists only when lib/<name>/*.c share
  path.h   path_internal.h         something users of the module must not see
  byte/
    Makefile.in            wildcard *.c -> byte.a (no per-file list to keep in step)
    byte_copy.c  byte_copyr.c  byte_diff.c  byte_chr.c  byte_zero.c ...
  str/   str_len.c  str_chr.c  str_diff.c  str_copy.c ...
  fmt/   fmt_ulong.c  fmt_long.c  fmt_8long.c  fmt_ulong0.c ...
  scan/  scan_ulong.c  scan_int.c  scan_8long.c  scan_xlonglong.c ...
  buffer/  buffer_init.c  buffer_put.c  buffer_putc.c  buffer_flush.c  buffer_get_token.c ...
  stralloc/  stralloc_catb.c  stralloc_cats.c  stralloc_copys.c  stralloc_nul.c ...
```

- **Directory = module = prefix.** Every file in `lib/foo/` is `foo_<verb>.c` and defines
  `foo_<verb>`. The prefix is the module name, so a symbol's origin is readable from its name
  and `nm` output sorts into modules.
- **`lib/<name>.h` is the only header users include.** It declares every public function with
  a comment (the same comment a man page would carry), the structs, and the constants. It
  sits next to the directory, not inside it. It includes only what its declarations need
  (`typedefs.h`, other module headers) and carries an include guard.
- **`lib/<name>_internal.h` is for the module's own `.c` files.** It declares the helpers,
  private structs and macros that several files in `lib/<name>/` share. It is included only
  from `lib/<name>/*.c`, never from outside, and it includes the public `<name>.h` first.
  No `_internal.h` when nothing is shared - most modules have none.
- **Modules depend downwards only:** `byte` and `str` use nothing; `fmt`/`scan` use them;
  `buffer` and `stralloc` use `byte`/`str`/`fmt`; anything bigger builds on those. No cycles,
  and no module reaches into another module's `_internal.h`.
- **Adding a module:** make `lib/<name>/`, put `Makefile.in` there (copy a neighbour's - it
  globs `*.c`), add the directory to the `SUBDIRS` of `lib/Makefile.in`, write `lib/<name>.h`,
  then one `.c` per function. The build globs, so there is no list of files to keep in step.
- **Where the library comes from.** `lib/` here is a libowfat-style library (`byte`/`str`/`fmt`/`scan`/`buffer`/`stralloc`/`alloc`). A sibling collection with
  more modules sits at `../c-utils/lib/` (`array`, `case`, `dir`, `errmsg`, `hashmap`,
  `dlist`, ...): **look there before writing a primitive, and copy a module in whole -
  directory, header, internal header - rather than re-inventing it.** Keep its naming.
- Code that is bigger than a primitive and single-purpose (a regex engine, an archive reader)
  goes in its own top-level directory built *from* `lib/`, with the same one-function-per-file
  layout, and is consumed by a thin wrapper. It does not go into `lib/`, which stays generic.

## 2b. Specific over generic

From Felix von Leitner's "Writing Small And Fast Software" (diet.pdf, 2001), the paper behind
dietlibc and libowfat. Its thesis: indirection induces bloat and kills performance. The causes
are negligence, over-eagerness (the ultimate all-encompassing API), bad merging (the same thing
implemented twice) and layers of wrappers. The rules that follow from it:

- **Write the specific interface first.** The problem is not well known yet, a broad API
  implements unneeded things, and removing them later changes an API someone already relies on.
  Generalize a routine **only if it costs nothing**.
- **The argument test.** Strip the parameter names from the prototype: if it is still obvious
  what each argument does, the interface is specific enough. `fmt_ulong(char*, unsigned long)`
  passes, `__ltostr(char*, int, unsigned long, int, char)` does not (which int is the size,
  which the base, what is the char?).
- **Name the common flag combination instead of passing the flags.** `open_write(name)` beats
  `open(name, O_WRONLY | O_CREAT, 0644)`; libowfat has `open_read`, `open_excl`, `open_append`,
  `open_trunc`, `open_write`, `open_rw`, each one file, with the mode baked in. The same for
  `stralloc_copys`/`copyb`/`copy` and `fmt_ulong`/`fmt_ulong0`/`fmt_xlong`: one function per
  case, never one function with a mode argument.
- **Extending an API: add a new function, never make an existing one more powerful.** Existing
  callers keep their size and meaning; a program that does not need the new case never links it.
  (`fmt_ulong0` is `fmt_ulong` plus zero padding, as its own function.)
- **A variadic or flag-heavy entry point is a wrapper over the specific ones.** If you want it
  for convenience, make it a macro over the specific functions (`stralloc_catm(sa, a, b, c)` is
  a macro that appends a `(char*)0` sentinel and calls `stralloc_catm_internal`), so the specific
  functions stay the primitives.
- **Use the specific call, not the general one, when you only need a subset.** `write(fd, "x\n", 2)`
  for a static string, not `fprintf`; `str_chr` not `strstr` for one character; a stack buffer
  (`char buf[FMT_ULONG]`, or `alloca` where the size is a runtime value and small) for temporary
  storage, not `malloc`.
- **Data structure default: an array.** It resizes with one `realloc`, scans without trashing the
  cache, and is freed in one call. Sort once and `bsearch`; a tree or hash only for sets that are
  very dynamic or huge. Optimize for the common case, not the worst case.
- **Look for the existing code before merging or adding.** Two implementations of the same job
  after a merge (or a second check-in by a teammate) must be reduced to one; search the project
  and `../c-utils/lib/` first (see the tools section).
- **Do not leave debug code behind** (traces, `fprintf(stderr)`, dead `#if 0` blocks).
  A diagnostic that must stay is `buffer_puts` + one flush, behind a macro that vanishes in
  release builds.

## 3. Replace the libc, do not wrap it

In the codebases named in rule 3 the table below is binding: a call on the left is a defect
when the right-hand column exists in the tree (`malloc`/`free` become `alloc`/`alloc_free`,
`stralloc` or an `arena`, depending on the module). Only a missing primitive justifies libc,
and then only at the border (`main`, a syscall wrapper).

| instead of | use | why |
|---|---|---|
| `strlen`, `strchr`, `strcmp`, `memcpy`, `memcmp`, `memset` | `str_len`, `str_chr`, `str_diff`, `byte_copy`, `byte_diff`, `byte_zero` | one object each; `*_equal` returns a truth value, `*_diff` an ordering |
| `printf("%d", n)`, `sprintf`, `snprintf` | `fmt_long(buf, n)` / `fmt_ulong` / `fmt_8long`, `buffer_putlong` | no format interpreter, no varargs, no float, no locale; each conversion is a separate tiny function |
| `atoi`, `strtol`, `sscanf` | `scan_int`, `scan_ulong`, `scan_xlonglong` | return the number of characters consumed (0 = nothing parsed), never touch `errno` |
| `fopen/fgets/fputs/fprintf/fflush` | `buffer_*` over a file descriptor | no `FILE`, no hidden locks, you choose the buffer size and where it lives |
| `malloc/realloc/free` for growing text | `stralloc` (`s`, `len`, `a`), `array` | amortized growth in one place, always length-tracked |
| `strdup`, `strncpy`, `strcat` | `str_dup`, `str_copyn`, `stralloc_cats` | no unbounded writes, no silent truncation |
| `qsort`, `bsearch` | a small purpose-built one or `hashmap` | the generic one costs an indirect call per compare |
| `getenv`, `setenv` | an explicit environment table owned by the program | no libc-internal copy |
| `errno` strings (`strerror`) | `errno` number plus a short fixed table, or `fmt_ulong` | `strerror` drags in the locale and a table |
| `<math.h>`, `double` | integers, fixed point | float printing/parsing is the largest part of a libc |

Conventions to copy exactly, so code reads like the library:

- **`fmt_*(char* dest, value)` returns the length written; `dest == NULL` only measures.**
  Callers size the buffer, then format: `buf[fmt_ulong(buf, n)] = 0;`.
- **`scan_*(const char* src, T* dest)` returns the characters consumed, 0 on failure,** so
  `if(!(n = scan_ulong(s, &v)))` is the error test and `s += n` the advance.
- **`byte_*` take `(ptr, len, ...)`; `str_*` take NUL-terminated strings; `*n` variants take a
  bound.** Argument order is destination first, then length, then source (`byte_copy(out, len, in)`).
- **Copy and concatenation functions return the length written (or an index), never the
  destination pointer.** `str_copy(out, in)` gives the length so the next append knows where to
  go without a `strlen`; a returned pointer only invites `strcat(strcpy(...))` chains.
- **Measure, then format straight into the buffer.** `fmt_*(NULL, v)` gives the size, so
  `stralloc_readyplus(sa, fmt_ulong0(0, v, n))` reserves it and
  `sa->len += fmt_ulong0(sa->s + sa->len, v, n)` writes in place, with no temporary and no
  second pass over the text (that is all of `stralloc_catulong0`).
- **Return `size_t` for an index or length (use `len` for "not found"), `int` for 0/-1/1
  statuses, and a pointer or `NULL` for allocation.** Never `-1` in an unsigned.
- **`buffer` is `{x, p, n, a, op, cookie, deinit, fd}`:** `x` storage, `p` position, `n` fill, `a` size,
  `op` the read/write function, `fd` its first argument. Writes go `buffer_put*` ... `buffer_flush`; reads
  `buffer_get*`/`buffer_feed`. Flush exactly where the output must be visible.
- **`stralloc` is `{s, len, a}`:** `stralloc_ready(sa, n)` guarantees `n` bytes, `stralloc_cat*`
  appends, `stralloc_nul` (or the `stralloc_0` macro) NUL-terminates *without* counting it in `len`.
  Never assume a stralloc is terminated.

## 4. Writing the code

- **Types.** `size_t` for sizes and indices, `unsigned` for bit patterns, fixed-width types from
  `typedefs.h`/`uint*.h` only where the width is part of the contract. In libowfat, c-utils, shish, or any project whose `lib/uint[0-9]*.h` provide `{u,}int{8,16,32,64}`, use those names (`uint8`, `int32`, `uint64`) and never the stdint ones with the `_t` suffix (`uint8_t`, `int32_t`), and do not include `<stdint.h>`. A boolean member of a
  struct is a one-bit field (`unsigned flag : 1;`); an integer member takes the type of the
  value it will hold, not the narrowest that fits.
- **Pointer loops** over arrays are as good as index loops and often smaller; pick whichever
  the compiler turns into the shorter code and keep the other out of the file.
- **Early return, flat control flow.** One level of nesting beats three. Guard clauses at the
  top; the main path runs straight down.
- **No allocation in a loop** you can hoist; grow a `stralloc` once and reuse it (`len = 0`).
- **No `malloc` that can only fail "never".** If failure is real (a user-sized request) check
  it and return; if a tiny fixed request fails the program has no way forward - let the
  allocator wrapper decide, do not scatter handlers.
- **No dead flexibility.** No option, callback or parameter without a caller. A function with
  one call site that is not a primitive is a block in its caller, not a new file.
- **Errors are values.** Return a status and leave `errno` set by the failing syscall; the
  top level prints one short line. No error-stack, no exceptions via `longjmp` except where a
  language runtime truly needs unwinding.
- **Portability goes behind a macro in one header,** not `#ifdef` sprinkled through
  functions. If a platform lacks a call, add one replacement file for that call.
- **Comments** follow the `comment-style` skill: `C | diet | implementation` for a function, `C | diet | prototype` for a declaration in `lib/<name>.h`. History belongs in the commit message.
- **Style of the library:** 2-space indent, `if(` without a space, return type on its own line
  and the function name in column 0 (so `grep '^name('` finds a definition), `{` on the line of
  the `if`/`for`, one statement per line.
  **No braces around a one-statement body** of `if`/`else`/`for`/`while`: `if(remainder)` newline `remainder++;` and `while(cond && (0x03 & j))` newline `out[j++] = c;`. Braces only for two or more statements (or to disambiguate a dangling `else`).
  **Declarations only at the beginning of a block** (a brace group: function body, or the body of an `if`/`for`/`while`/bare `{ }`), before any statement. That is C89, so even Borland C++ 5.5 compiles it; we do not target such compilers, but they make a good test. No `for(size_t i = 0; ...)`, no declaration in the middle of a block; open a `{ }` group when a variable is needed only for a stretch of code.
  **Scope a late variable in an extra block.** When a variable is first needed far from the top of its block (after lots of code), do not hoist it to the top and do not declare it mid-block: open a bare `{ }` at that point, declare it there, and use it only inside. Declare it bare, blank line after the declarations, and the folded test follows. One level of nesting, no more. Instead of `int i, fd;` at the top with `fd` used 40 lines later:
  ```c
  {
    int i;

    ...lots of code...

    {
      int fd;

      if((fd = open_read(path)) == -1) {
        builtin_error(argv, "cannot read /proc/vmstat");
        return 1;
      }
    }
  }
  ```
  **Enums:** if the whole `typedef enum { A = 1, B = 2 } name;` fits in 78 columns, keep it on one line, without a trailing comma. If it does not, write it the way clang-format would, so nobody has to run it: `typedef enum {` on the first line, one enumerator per line indented 2 spaces, a trailing comma after the last one, then `} name;` in column 0.
  Initialize a variable in its declaration when the value is known there; do not declare it and assign it on a later line. A blank line separates the declarations from the statements that follow.
  **Fold an assignment into the test** when the variable is only set to be tested: write `if((i = address_scan(&p[s], &addr))) {` (extra parentheses mark the assignment as intended), not `i = address_scan(&p[s], &addr);` + blank line + `if(i) {`. Same for `while`. Do it whenever the whole `if(<cond>) {` (or `while(<cond>) {`) stays on one line of at most 78 columns; if it would not fit, keep the separate assignment. Do not fold when the variable is also needed between the assignment and the test, or when the condition already has several `&&`/`||` terms and readability suffers.
  **Always fold a result that is tested right away, comparisons included.** This wins over "initialize in the declaration": declare the variable bare, then assign inside the test. Write `int fd;` + blank line + `if((fd = open_read(path)) == -1) {`, never `int fd = open_read(path);` + `if(fd == -1) {`. The extra parentheses stay.
  **A block closing `}` is followed by a blank line,** unless the next line is another closing `}` (or `else`/`while` of the same statement, or a `case`/label). A statement directly after a `}` is wrong: put an empty line between `}` and `return 0;`, and likewise before any following statement.
  **No trailing whitespace:** do not leave trailing whitespace after the closing `)` of a header line (`for(...) ` becomes `for(...)`).
  Example, wrong then right:
  ```c
  while(*p && *p != ' ' && i < sizeof(line) - 1) {
    line[i++] = *p++;
  }
  return 0;
  ```
  ```c
  while(*p && *p != ' ' && i < sizeof(line) - 1)
    line[i++] = *p++;

  return 0;
  ```
  Group declarations of the same base type at one scope into one declaration; pointers to that type join it with their own asterisks. Order within the line: names without an initializer first, then initialized ones from the simplest initializer to the most complex; a variable another initializer depends on comes before its dependant. Keep an initialized variable on its own line when the initializer is a call or expression that does not fit comfortably, when it has side effects whose order matters, when the line would pass about 80 columns, or when the group would hold more than about four names. Never merge types that differ in indirection depth or qualifiers (const, volatile) just to save a line.
  **Pointers and `const`:** the star hugs the type, `const char* in`, not `const char *in`. A pointer parameter that is only read is `const` (all inputs of `byte_*`/`str_*`).
  **Casts:** make signed/unsigned and width changes explicit, `(size_t)(t - in)`, with no space after the cast. Prefer `sizeof(*ptr)` to `sizeof(type)` so the size follows the variable.
  **Literals:** unsigned constants carry a `u`/`ul` suffix. Hex for masks and bit patterns, decimal for counts. No magic numbers: name them with an enum or a `#define` in the header.
  **Macros:** parenthesize every argument and the whole expression, wrap multi-statement macros in `do { ... } while(0)`, and use UPPER_CASE for macros and constants only. A function-like macro that could be a function (and is not a one-line accessor in a header) is a function, in its own file.
  **Includes:** the module's own header first (`#include "../<name>.h"`), then other `lib/` headers, then system headers last. A file includes only what it uses, and a header never pulls in `<stdio.h>`.
  **Line width:** code stays within 78 columns, like the `if(`/`while(` and enum rules above. Break a long expression before the operator and indent the continuation 4 spaces.
  **Truth tests:** `if(!p)` rather than `if(p == NULL)`, `if(n)` rather than `if(n != 0)`, `!*t` for the end of a string. `NULL` is for pointers only and `'\0'` for chars only.

## 5. Build for size

- Compile with `-Os` (and `-ffunction-sections -fdata-sections`), link with `-Wl,--gc-sections`,
  then `strip`. Add `-fno-asynchronous-unwind-tables -fno-unwind-tables -fno-stack-protector`
  where the target allows it. `-flto` last, and only if it measurably shrinks the result.
- **The compiler cannot remove what the linker must keep.** An external function in a `.o` stays
  in that object, and every object named on the link line is linked whole: a lone
  `char magic[] = "bloat";` in `a.c` appears in the binary (`grep bloat prog`) even if nothing
  references it. Only objects *pulled from an archive* are dropped when unreferenced
  (`--gc-sections` helps for the rest). This is the whole reason for one function per file.
- **Shared libraries hide the size, they do not remove it.** The programmer no longer sees what
  they depend on, the disk still holds all of it, demand paging loads in 4 KB granules (a page
  with one used function is a whole page), and the data segments are coalesced. Prefer a static
  link for a lean tool; a `.so` is for plug-ins and for code many processes really share.
- **Link statically against a small libc** (dietlibc, musl) when you can: the one-function-
  one-file rule pays off exactly there, because unused objects never enter the executable.
  Keep a dynamic/glibc build working as the portable reference.
- Avoid what the libc makes expensive: `stdio`, `locale`, `iconv`, `regex`, `getpwnam` and
  friends (they pull in NSS and dlopen), `printf` of floats, `pthread` where a plain process
  will do. Use the system call directly through its thin wrapper (`open`, `read`, `write`,
  `mmap`, `fork`, `execve`, `waitpid`).
- Prefer reading a file with `mmap` over a copy loop when the whole file is wanted; prefer one
  `write` of an assembled buffer over many small ones.
- Avoid `static` initialised tables bigger than a page for something computable in a few
  instructions; avoid large `switch`es that become jump tables in `.rodata` when an `if` chain
  or a lookup in a short string does the job.
- Do not use `inline` for size; use it for one-liners in headers (`byte_equal`) that the
  compiler would otherwise call. A plain `inline` function still emits an out-of-line copy and
  an exported symbol; **`static inline`** leaves no symbol behind when every call is inlined, and
  `static` keeps the name space clean. Check with `nm file.o`.

## 6. Measure

```sh
size prog                      # text/data/bss: the first number to watch
ls -l prog                     # after strip
nm -S --size-sort prog | tail  # the biggest symbols: what did we pull in?
nm prog | grep -E ' (printf|malloc|setlocale|qsort|strerror)'   # unexpected libc
strace -c prog ...             # syscall count; one write per output line is a smell
```

- Compare the numbers **before and after** every change that is meant to reduce size, and write
  them in the commit message. A change that does not move them is not a size change.
- A module is lean when `nm` on an executable that uses *one* of its functions shows *one*
  of its functions. Build a two-line program that calls a single function and check.
- Check that a function you cannot see used is really dropped: put a symbol in a rarely used
  path, link, confirm with `nm` that it is gone when that path is not referenced.
- Also check speed where it is the point: a plain loop that fits the cache beats a clever one
  that does not. Measure with `time` over a large input, not by reading assembly.
- **Treat `malloc` as expensive and count it.** Preload a wrapper that counts calls and prints
  the total at exit (`LD_PRELOAD=./mymalloc.so prog`); thousands of allocations for a small job
  is the smell. Hoist, reuse a `stralloc`, or take the memory from the stack or an arena.
- **Profile, do not speculate.** Trading space for speed is not bad per se, but only where a
  profile (`gprof`, `perf`) says the code is hot: enable the tradeoff options (`-O2`/`-O3`,
  unrolling) per file for those, and keep the rest at `-Os`. Read the result with `nm` and
  `objdump -d`; know what code the compiler really generated.
- **Compare against the obvious baseline.** `string` + `iostream` hello world: ~387 KB static
  C++ vs a few KB with `write`. Build the hello-world of the feature you are about to pull in
  and look at its `size` before committing to it.

## 7. Checklist before you finish

- [ ] Each new function is the only definition in its file, named after it.
- [ ] Its prototype and one-line contract are in the module's public header; helpers shared
      inside the module are in `<name>_internal.h`, nothing else leaked.
- [ ] No `<stdio.h>`, `<string.h>`, `<stdlib.h>` call was added to code on the lean path.
- [ ] Lengths are carried, not rediscovered; no fixed-size buffer without a bound check.
- [ ] A sibling library (`../c-utils/lib/`) was checked before inventing a primitive.
- [ ] `size`/`nm` before and after are recorded; nothing unexpected is linked.
- [ ] A test or one-line demo shows the edge cases named in the function's contract.
