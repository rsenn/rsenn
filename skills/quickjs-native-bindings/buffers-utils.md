# Buffers and conversion helpers

Part of the `quickjs-native-bindings` skill (§7, §8). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 7. Typed array / ArrayBuffer interop

**Mental model first**: an `ArrayBuffer` is just a raw byte allocation
with no type and no shape. `TypedArray` (`Uint8Array`, `Float32Array`,
...) and `DataView` are both *views* onto one, neither owns memory of its
own. Every view carries the same two extra numbers on top of whichever
`ArrayBuffer` backs it: a byte **offset** (where the view starts inside
that buffer, not necessarily 0) and a **length** (how many
elements/bytes the view spans, not necessarily the whole rest of the
buffer). Treat `TypedArray`/`DataView` as one concept, "a `(buffer,
offset, length)` triple with a type tag," not as two unrelated things,
the binding code for extracting the backing pointer is identical for
both for a `TypedArray`. `JS_GetTypedArrayBuffer` throws for a `DataView` in this
QuickJS (tested), so a `DataView` needs its `buffer`, `byteOffset` and `byteLength` properties read by name.
`JS_NewTypedArray(ctx, 1, &buf, kind)` gives a length 0 array for an ArrayBuffer: pass `(buf, 0, count)`.
The exact kind of a typed array is its class id (probe an empty array of each kind once and compare
`JS_GetClassID`), not `constructor.name`.

This is also why a C API taking buffer arguments comes in one of two
equally common JS-facing shapes, and a binding should pick deliberately,
not by accident:
- **`fn(arrayBuffer, offset, length)`**, three separate JS arguments,
  mirrors a raw-pointer-and-length C signature most directly. Read the
  buffer with `JS_GetArrayBuffer`, then apply the caller-supplied
  offset/length yourself (with bounds checking, see below), since
  `JS_GetArrayBuffer` doesn't know about them at all.
- **`fn(arrayView)`**, one JS argument, a `TypedArray`/`DataView` the
  caller already sliced to the right region. Read it with
  `JS_GetTypedArrayBuffer`, which hands back the view's *own*
  offset/length already resolved, so you don't ask the caller to repeat
  them by hand and can't get them out of sync with the view. Prefer this
  shape for a new binding whenever the underlying C API takes a single
  `(ptr, len)` pair, it's less error-prone for the caller and matches
  how JS code naturally slices buffers (`buf.subarray(a, b)`).

Both shapes end up needing the same underlying calls, just fed from
different arguments:

**Reading a buffer's raw bytes (the `(arrayBuffer, offset, length)` shape):**
```c
uint8_t *buf = JS_GetArrayBuffer(ctx, &size, argv[0]);   // NULL on failure, already thrown
```
**Reading a view's backing store (the `(arrayView)` shape), respecting
its own offset/length** (works identically for a `TypedArray` or a
`DataView`, both are views; a view can point into a larger/shared
`ArrayBuffer`, so it does not necessarily start at byte 0 or span the
whole buffer):
```c
size_t offset, byte_length, bytes_per_element;
JSValue buf = JS_GetTypedArrayBuffer(ctx, obj, &offset, &byte_length, &bytes_per_element);
uint8_t *ptr = JS_GetArrayBuffer(ctx, &byte_length, buf);
if (ptr) ptr += offset;   // the +offset is required, don't skip it
```
**Copying data into a fresh ArrayBuffer:**
```c
JSValue array = JS_NewArrayBufferCopy(ctx, buf, len);
```
**Handing a natively-allocated buffer to JS *without* copying**, so
QuickJS's GC frees the native memory when the ArrayBuffer dies:
```c
void *image = js_malloc(ctx, w * h * 4);
/* ... fill image ... */
return JS_NewArrayBuffer(ctx, image, w * h * 4, my_arraybuffer_free, NULL, FALSE);
```
with a trivial free callback:
```c
static void
my_arraybuffer_free(JSRuntime *rt, void *opaque, void *ptr) {
  js_free_rt(rt, ptr);
}
```

**Manual bounds checking is your job.** None of the `JS_Get*Buffer`
functions bounds-check any offset/length you subsequently apply:
```c
if (pos + len > size)
  return JS_ThrowRangeError(ctx, "array buffer overflow");
```

**The "probe, discard exception, try next" idiom** for accepting several
input shapes from one call site (from `qjs-nanovg`, used pervasively for
"give me N floats from whatever the caller passed", trying a typed array,
then a plain iterable, then a named-property object, in order): call a
strict-typed helper as a probe; if it throws, explicitly clear the
exception before trying the next fallback, so a later *successful*
fallback doesn't leave a stale pending exception:

```c
/* Not a Float32Array, clear the probe TypeError before trying fallbacks */
JS_FreeValue(ctx, JS_GetException(ctx));
```

This isn't documented anywhere in the QuickJS headers, it's inferred
from `JS_GetException`'s side effect of clearing the pending-exception
flag, but it's the cleanest known way to do multi-shape argument coercion
without a maze of manual type checks.

**Serialization (`tests/bjson.c`)**: `JS_ReadObject(ctx, buf, len, flags)`
/ `JS_WriteObject(ctx, &len, value, flags)` do full structured-clone-style
(de)serialization, with `JS_READ_OBJ_REFERENCE`/`JS_WRITE_OBJ_REFERENCE`
flags controlling whether circular/shared references are permitted. Same
NULL/`JS_EXCEPTION`-propagation idiom as everything else.

## 8. When conversion logic outgrows the binding file: an auxiliary `utils.[ch]` pair

Section 7's helpers (typed-array probing, the multi-shape input idiom) are
shown inline above because they're a handful of functions. Once a binding
has to accept *many* different C-visible types through *many* different
JS-visible shapes, that conversion logic stops being a handful of
functions and starts drowning out the actual binding code (the
`JS_CFUNC_DEF` tables, the class registration). Every mature binding
surveyed hits this and responds the same way: split the conversion layer
into its own `utils.c`/`utils.h` (or `js-utils.c`/`js-utils.h`) pair,
kept separate from the file that defines the JS classes/functions
themselves.

**The recurring shape**: a small set of "resolver" functions, each taking
a `JSValueConst` and a `JSContext*`, each trying several JS-visible input
shapes in priority order (typed array/zero-copy alias first, then a
plain array, then an iterable, then a named-property object, ...) and
returning one canonical C/C++ value the rest of the binding can use
without caring which shape the caller actually passed. This is precisely
what OpenCV's own `cv::_InputArray`/`cv::_OutputArray`/`cv::_InputOutputArray`
do on the C++ side (duck-typed sinks that accept a `Mat`, a `vector<T>`,
a `Scalar`, ... uniformly) - a binding's `utils.[ch]` pair is doing the
same job one layer up, at the JS/C boundary instead of the C++ type
boundary. `qjs-opencv` makes the parallel explicit by naming its own
version of this after OpenCV's concept directly:

- **`qjs-opencv/include/js_inputoutputarray.hpp`** - `js_cv_inputarray()`,
  `js_cv_inputoutputarray()`, `js_cv_outputarray()` resolve a JS value
  (a `Mat`/`UMat` wrapper, a `JSVector<T>`, an `ArrayBuffer`, a
  `TypedArray`, or a plain JS array/`Scalar`-shaped array) to a
  `cv::_InputArray`/`_OutputArray`/`_InputOutputArray` with zero-copy
  aliasing wherever the JS-side memory layout allows it, only falling
  back to an owned `std::vector<T>` when it doesn't (`js_argument_array<T,
  ArrayT>`, same file). The output-array side even hands results back
  through three different JS-visible receivers (a raw `TypedArray`, a
  `JSVector<T>`, or a plain array copy) depending what the caller passed
  in and what `T` supports - see `JSOutputArrayOf<T>`'s destructor,
  same file. Other `js*.hpp`/`js*.cpp` files across `qjs-opencv` (not
  just this one) follow the same "helpers live in their own header/source
  pair, separate from the class/function that uses them" split, e.g.
  `js_array.hpp` (plain-JS-array conversions) and `js_typed_array.hpp`
  (`TypedArrayProps`, dtype dispatch) - `js_inputoutputarray.hpp` builds
  directly on both.
- **`qjs-nanovg/nvgjs-utils.{c,h}`** - `nvgjs_inputoutputarray()`,
  `nvgjs_inputarray()`, `nvgjs_inputiterator()`, `nvgjs_inputobject()`,
  `nvgjs_input()` resolve a JS value to a `float[]` the same way: try a
  `Float32Array` (zero-copy pointer into its backing store) first, then a
  plain `Array`, then any iterable, then (if a `prop_map` of names like
  `{"x","y"}` is supplied) named object properties - see
  `nvgjs_inputoutputarray()` and `nvgjs_input()`,
  `qjs-nanovg/nvgjs-utils.c`. `nvgjs_copyobject()`/`nvgjs_copyarray()`
  are the write-back inverse. This is the "probe, discard exception, try
  next" idiom from section 7, factored out of the ~30 call sites in
  `quickjs-nanovg.c` that would otherwise each hand-roll it.
- **`qjs-lws/js-utils.{c,h}`** - a broader grab-bag, still one pair:
  `get_buffer()`/`get_typedarray_buffer()`/`get_offset_length()` do the
  `(TypedArray | DataView | ArrayBuffer, offset?, length?)` resolution
  from section 7 once, centrally, instead of per call site;
  `to_valuearray()`/`to_stringarray()` drain any iterable into a C array;
  `js_has_property()`/`js_get_property()` add a snake_case/camelCase
  fallback (needed because lws's own option structs are field-named in
  snake_case but JS callers commonly write camelCase - see the comment
  above `js_has_property()`, same file, and the `option-key-casing-
  silently-ignored` entry in that project's `BUGS`) so option-object
  parsing across the whole binding stays consistent without every call
  site repeating the fallback by hand.
- **`qjs-modules/{include,src}/*-utils.{h,c}`** - the same pattern taken
  a step further: instead of one grab-bag pair, the conversion/utility
  layer is split into several *themed* `utils.[ch]` pairs living
  alongside each other - `js-utils.{h,c}` (Promise plumbing:
  `promise_create`/`promise_resolve`/`promise_forward`), `buffer-
  utils.{h,c}` (`DynBuf` helpers - growable-buffer building, escaping,
  encoding), `char-utils.{h,c}`, `stream-utils.{h,c}`. Once a single
  `utils.[ch]` pair itself gets large, splitting *by theme* (what the
  helpers are about) rather than leaving one sprawling file is the same
  underlying instinct one level up.

**Helper design convention and live document: [`helpers.md`](helpers.md).** Array/object helpers follow OpenCV's
`_InputArray`/`_OutputArray`/`_InputOutputArray` naming and semantics (spec, comparison with `mat.hpp`, per-project
inventory, roadmap). Read it before writing or changing a helper, and **update it every time this skill is used**
with what the work taught about helpers.

**When to reach for this pattern**: not from the start (a small binding's
few conversion helpers belong right next to the code that uses them, as
in section 7). Split them out once either becomes true:
- the same "accept several JS shapes, resolve to one C value" resolver
  is called from more than a couple of `JS_CFUNC_DEF` bodies, i.e. it's
  genuinely shared, not local to one function; or
- the binding file's line count is dominated by conversion plumbing
  rather than by the actual class/function definitions the module
  exports, making it hard to find the latter.

Name the pair to match the project's existing convention if one already
exists (`<prefix>-utils.c`/`.h`, `js-utils.c`/`.h`, ...); don't invent a
third naming style in a project that already has one. For a from-scratch
module with no established convention, `<module>-utils.c`/`.h` (matching
`qjs-nanovg`'s `nvgjs-utils.{c,h}`) or plain `js-utils.c`/`.h` (matching
`qjs-lws`) are both fine defaults - ask if genuinely unsure which reads
better for the target project.

**A shared static core lib gives every `.so` its own copy of its globals.** `libmodules.a` (qjs-modules) is
linked into each module `.so`, so a `JSClassID` or any global in it is per module, not per process. To let
module A's C code use module B's class natively, B puts a native method on its prototype under
`Symbol.for('qjs.<thing>')` that checks its own class (`JS_GetOpaque2`) and returns the pointer; A calls it once
when it builds the object (e.g. `Writer`), then stays in C. Do not resolve a class id by name with
`js_class_find`/`misc.classId`: it returns -1 for every class against the installed libquickjs. A rebuilt
core lib needs every module rebuilt (`cmake --build`, all targets) and `QUICKJS_MODULE_PATH=<build>`.
