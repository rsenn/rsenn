---
name: c++-coding
description: How rsenn writes C++ - declare then assign and test, declarations at the top of the block, naming, error returns, templates and ownership in binding helpers, layout and C++ comment form. Use whenever writing, editing or reviewing C++ (.cpp, .cc, .cxx, .hpp, .hh, or C++ code in a .h), including quickjs-*.cpp bindings.
---

# C++ coding rules

Apply them to the code you write and to the lines you touch. Do not restyle the rest of a file
unless asked. A project's CLAUDE.md, its `.clang-format` and the style of the surrounding file win
over these rules. Rules 1 and 2 are stated by the user; the rest is derived from the `*.hpp` files of
qjs-sound (mainly `js-utils.hpp`).

## 1. Declare, then assign and test (`decl.assign-in-condition`)

Do not initialize or assign a variable and test it in a following statement. Declare it, then
assign inside the condition. A later `r = f(); if(r < 0)` becomes `if((r = f()) < 0)`.

Not this:

```c++
JsAudioParam* w = qjsx::self<JsAudioParam>(ctx, this_val, js_audioparam_class_id);
if(!w)
  return JS_EXCEPTION;
```

But this:

```c++
JsAudioParam* w;

if(!(w = qjsx::self<JsAudioParam>(ctx, this_val, js_audioparam_class_id)))
  return JS_EXCEPTION;
```

To convert existing files, run `scripts/assign-in-condition.py FILE...` (path relative to this skill).
It only reports by default, `-w` rewrites, `-f` runs `clang-format` on the changed lines and `-r`
names a header from another directory that declares reference out parameters. It leaves `static`,
`auto`, `const`, reference, constructor and `apart` cases for you. It matches text, so compile and
run the tests afterwards. `tests/test-assign-in-condition.py` tests it.

## 2. Declarations at the top of the block (`decl.top-of-block`)

Every declaration goes at the top of the current block (brace group), before the first statement.

Not this:

```c++
{
  check(ctx);
  int n = 0;
  n = count(ctx);
}
```

But this:

```c++
{
  int n;

  check(ctx);
  n = count(ctx);
}
```

`scripts/top-of-block.py FILE...` does this for existing files. It only reports by default, `-w`
rewrites and `-p TYPE` adds a plain type. It moves pointers, numbers and plain types such as
`JSValue` only, the rest it reports, since moving a class object changes when it is destroyed. Run it
after `assign-in-condition.py`, then compile and test. `tests/test-top-of-block.py` tests it.

If a type cannot be declared without a value (reference, `const`, no default constructor, `auto`),
declare it with its initializer, still at the top of the block, or open a new block.

A pointer used only inside one `if` may be declared in the condition:

```c++
if(T* p = static_cast<T*>(JS_GetOpaque(val, Id)))
  p->~T();
```

## 3. Layout

Format with the project's `.clang-format` (LLVM base, 2 spaces, 128 columns). What it gives:

- return type on its own line in definitions
- `if(x)`, `for(;;)`, `switch(x)`, no space before the parenthesis
- opening brace on the same line, `T* p` and `T& r`
- no braces around a single statement
- `template <class T> struct name {` on one line, a function template header on its own line
- include guard `#ifndef NAME_HPP`, closers `} // namespace x` and `#endif /* NAME_HPP */`

## 4. Names

- helpers: `snake_case` functions and types (`get_array`, `array_view`, `class_group`)
- private data members end in `_` (`ids_`, `state_`)
- template parameters: `T`, `Base`, `Derived`, `Args`, `Ts`
- constants: `enum` values with an upper case prefix (`DRIVE_TANH`), class constants `kName`
- subclasses of a library class follow that library's casing (`setDecay`, `RePluck`)
- internals go in `namespace detail` inside the module namespace

## 5. Errors and control flow

- guard clauses with early `return`, no `else` after it
- `int` results: 0 ok, -1 with a JS exception thrown; document any other value
- `JSValue` results return `JS_EXCEPTION`, pointer results `nullptr`
- say in the comment whether a failing function throws
- no C++ exception may reach QuickJS, catch it and throw a JS one:

```c++
try {
  tmp.resize(len);
} catch(const std::bad_alloc&) {
  JS_ThrowOutOfMemory(ctx);
  return -1;
}
```

## 6. Paradigms

- replace repetition with a template: a trait specialised per type (`element<T>`), a class id as
  template argument (`finalize<T, id>`), an array size deduced (`const ctor_def (&defs)[N]`)
- replace `dynamic_cast` ladders and `JS_GetOpaque` chains (`dispatch<A, B, C>`, `class_group<T>`)
- variadic templates with fold expressions instead of recursion
- table driven registration: one `static const` table is the only source of the names
- `static_assert` with a message that says what to use instead
- lambdas for callbacks and finalizers
- named casts (`static_cast`, `reinterpret_cast`, `dynamic_cast`), no C casts in new code
- explicit types, `auto` only where the type is generic or spelled on the same line
- ownership: `std::shared_ptr` and `std::vector`, object opaques are `js_mallocz` plus placement
  `new`, freed by the finalizer
- build a result in a temporary and `swap` it into `out`, so failure leaves `out` alone
- range `for` over containers and tables, postfix `i++` in index loops

## 7. Comments

Wording, width and length come from the `comment-style` skill. C++ form:

- `/* ... */` for explanations, `//` only for short trailing notes and namespace closers
- public helpers: `/** @brief ... */` with `@tparam`, `@param`, `@return` and an `@code` example
- the older plain form is also in use, keep it where the file has it:

```c++
/* wrap_proto: like wrap, with an explicit prototype instead of new_target.
 *
 * `wrap_proto<JsAudioNode>(ctx, proto, id, std::move(node), std::move(ac))`
 *
 *   JSValueConst  proto     prototype of the new object
 *   JSClassID     class_id  class whose finalizer destroys the T
 *
 *   returns  the object, or JS_EXCEPTION
 */
```

- struct members: trailing `/**< ... */`
- section banner above a class: `/* ---- Name: what it is ---- */`
