# Modules and native classes

Part of the `quickjs-native-bindings` skill (§1, §3, §5, §6). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 1. The absolute minimum: a function-only module

Every native module needs this two-phase export dance, no matter how big
it grows. Copy this template (from `quickjs/examples/fib.c`) for a
brand-new module:

```c
#include <quickjs-compat.h>   // quickjs.h for vanilla and quickjs-ng, section 25
#include <cutils.h>          // for countof, if not defining it locally

static JSValue
js_myfunc(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst argv[]) {
  int n;
  if (JS_ToInt32(ctx, &n, argv[0]))
    return JS_EXCEPTION;
  return JS_NewInt32(ctx, n * 2);
}

static const JSCFunctionListEntry js_mymod_funcs[] = {
  JS_CFUNC_DEF("myfunc", 1, js_myfunc),
};

static int
js_mymod_init(JSContext *ctx, JSModuleDef *m) {
  return JS_SetModuleExportList(ctx, m, js_mymod_funcs, countof(js_mymod_funcs));
}

#ifdef JS_SHARED_LIBRARY
#define JS_INIT_MODULE js_init_module
#else
#define JS_INIT_MODULE js_init_module_mymod
#endif

JSModuleDef *
JS_INIT_MODULE(JSContext *ctx, const char *module_name) {
  JSModuleDef *m;
  if (!(m = JS_NewCModule(ctx, module_name, js_mymod_init)))
    return NULL;
  JS_AddModuleExportList(ctx, m, js_mymod_funcs, countof(js_mymod_funcs));
  return m;
}
```

**The two-phase protocol, memorize it:**
- `JS_NewCModule(ctx, name, init_cb)` creates the `JSModuleDef` and
  registers `init_cb` to run later, at *instantiation* time.
- Right after `JS_NewCModule` returns, **declare** every export name with
  `JS_AddModuleExport`/`JS_AddModuleExportList` (this must happen before
  `JS_INIT_MODULE` returns).
- Inside `init_cb` (called later), **bind** values to those declared
  names with `JS_SetModuleExport`/`JS_SetModuleExportList`.
- The declared names and the bound names must match exactly, or module
  resolution fails.

**With `-fvisibility=hidden` (the CMake files add it) the init function needs a `VISIBLE` prefix**
(`__attribute__((visibility("default")))`, `__declspec(dllexport)` on Windows, empty for the static build), or the
`.so` builds fine and `import` fails with `js_init_module not found`. `scripts/cmake-sync.sh apply <project> <files>`
needs the project's `cmake/` directory to exist; UseMultiArch, Functions and Compat have no canonical copy yet, take
them from qjs-nanovg.

**The `#ifdef JS_SHARED_LIBRARY` block is boilerplate, copy it
verbatim**, substituting your module's own suffix. `-DJS_SHARED_LIBRARY`
is what the build passes when compiling for a loadable `.so` (see the
build section, §20); it switches the exported C symbol to the fixed
name `js_init_module`, which is the exact symbol QuickJS's `dlopen()`-based
module loader looks up at runtime. Without the `#ifdef`, a module built
both statically-linked and as a `.so` would clash on the symbol name.

`JS_CFUNC_DEF(name, length, func)` registers a plain function: `name` is
the JS-visible name, `length` is the function's declared `.length` (JS
arity, independent of how many `argv[]` slots the C function actually
reads), `func` is the C function pointer. The canonical `JSCFunction`
signature is:

```c
static JSValue
js_myfunc(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst argv[])
```

**Prefer `JSValueConst argv[]` over `JSValueConst *argv` in every
signature that declares it** - identical types, but the array-syntax
form documents at the declaration site that `argv` is indexed, fixed-size
(for this call, `argc` elements), and not a pointer meant to be
walked/incremented, which is how it's used everywhere in this skill.
Match whichever form a given codebase already uses when editing existing
code (see section 0's "match the codebase you're adding to" rule), but
default to `argv[]` for anything new.

**Strings that may hold lone surrogates**: `JS_ToCStringLen(ctx, &len, v)` turns a lone surrogate into U+FFFD, so
the original is lost. `JS_ToCStringLen2(ctx, &len, v, 1)` (cesu8 = TRUE) keeps every UTF-16 unit as a 3-byte
sequence (`ED A0..BF xx`; a pair is two of them), which a JSON writer can pair up or escape as `\udXXX`.
`JS_ToObject` is not public: box a primitive with `JS_Call(Object, undefined, 1, &prim)` and `JS_GetClassID(obj)`.

**Argument-conversion idiom, used everywhere**: every `JS_To*` conversion
function returns nonzero (and has already thrown internally) on failure,
so the standard one-liner is:

```c
if (JS_ToInt32(ctx, &n, argv[0]))
  return JS_EXCEPTION;
```

Same pattern for `JS_ToFloat64`, `JS_ToInt64`, `JS_ToIndex` (use this one,
not `JS_ToInt32`/`JS_ToInt64`, for anything meant as an array/buffer
index or length; it does spec `ToIndex` semantics, rejecting negative or
unsafe-integer values), `JS_ToUint32`. `JS_ToBool` is different: it never
fails (a direct spec `ToBoolean`), so it's used directly in `if (...)`,
no error check needed.

For a pointer- or `JSValue`-returning API (`JS_GetArrayBuffer`,
`JS_ReadObject`, `JS_WriteObject`, ...), the equivalent idiom is "NULL or
`JS_EXCEPTION` means it already threw, propagate it":

```c
uint8_t *buf = JS_GetArrayBuffer(ctx, &size, argv[0]);
if (!buf)
  return JS_EXCEPTION;
```

Add your own domain-specific validation (bounds checks, etc) with
`JS_ThrowRangeError`/`JS_ThrowTypeError`/`JS_ThrowInternalError` (all
`printf`-style, and themselves return `JS_EXCEPTION`, so
`return JS_ThrowRangeError(ctx, "bad index %d", i);` is the idiomatic
one-liner) where the lower-level API doesn't already check what you need.

## 3. A native class: constructor, finalizer, opaque data

This is the canonical minimal class, from `quickjs/examples/point.c`
(a 2D point with `x`/`y` and a `norm()` method). Read this section closely
before writing any real binding, everything else in this skill builds on
it.

**Native data lives in a malloc'd struct**, attached to the JSObject as
its *opaque pointer*, not embedded inline:

```c
typedef struct {
  int x;
  int y;
} JSPointData;

static JSClassID js_point_class_id;   // one process-global ID per class
```

**Finalizer** (exact signature, note it takes the *runtime*, not a
context, since finalizers run during GC with no guaranteed live context;
it must tolerate a NULL opaque pointer, which happens if the constructor
failed before reaching `JS_SetOpaque`):

```c
static void
js_point_finalizer(JSRuntime *rt, JSValue val) {
  JSPointData *s = JS_GetOpaque(val, js_point_class_id);
  /* s can be NULL if JS_SetOpaque() was never called */
  js_free_rt(rt, s);
}
```

**Constructor** (note the second parameter is `JSValueConst new_target`,
*not* `this_val`, that's what distinguishes a constructor signature from
a plain `JSCFunction`):

```c
static JSValue
js_point_ctor(JSContext *ctx, JSValueConst new_target, int argc, JSValueConst argv[]) {
  JSPointData *s;
  JSValue obj = JS_UNDEFINED;
  JSValue proto;

  if (!(s = js_mallocz(ctx, sizeof(*s))))
    return JS_EXCEPTION;
  if (JS_ToInt32(ctx, &s->x, argv[0]))
    goto fail;
  if (JS_ToInt32(ctx, &s->y, argv[1]))
    goto fail;

  /* using new_target to get the prototype is necessary when the class is extended */
  proto = JS_GetPropertyStr(ctx, new_target, "prototype");
  if (JS_IsException(proto))
    goto fail;

  obj = JS_NewObjectProtoClass(ctx, proto, js_point_class_id);
  JS_FreeValue(ctx, proto);
  if (JS_IsException(obj))
    goto fail;

  JS_SetOpaque(obj, s);
  return obj;

fail:
  js_free(ctx, s);
  JS_FreeValue(ctx, obj);
  return JS_EXCEPTION;
}
```

**Why `new_target.prototype`, always, not a hardcoded module-level
prototype value**: this is what makes `class MyPoint extends Point {}`
work. When called via `super(...)`, `new_target` is the *derived*
constructor, so its `.prototype` (not the base class's) becomes the new
object's prototype. Every constructor in every binding surveyed follows
this pattern; treat "read `new_target.prototype`, fall back to the
module's own proto only if that lookup fails or isn't an object" as
mandatory unless you have a specific reason a class must never be
subclassed (see `qjs-nanovg`'s `Context`/`Framebuffer`, a legitimate
exception, below).

The `goto fail` pattern (malloc first, free-on-every-exit-path via one
label) is universal because the native allocation happens *before* the
JS object exists to own it via the finalizer, so every failure path after
the `js_mallocz` needs manual cleanup.

**Registration sequence** inside the module's init callback, memorize
this order:

```c
static JSClassDef js_point_class = {
  "Point",
  .finalizer = js_point_finalizer,
};

static const JSCFunctionListEntry js_point_proto_funcs[] = {
  JS_CGETSET_MAGIC_DEF("x", js_point_get_xy, js_point_set_xy, 0),
  JS_CGETSET_MAGIC_DEF("y", js_point_get_xy, js_point_set_xy, 1),
  JS_CFUNC_DEF("norm", 0, js_point_norm),
};

static int
js_point_init(JSContext *ctx, JSModuleDef *m) {
  JSValue point_proto, point_class;

  JS_NewClassID(JS_GetRuntime(ctx), &js_point_class_id);
  JS_NewClass(JS_GetRuntime(ctx), js_point_class_id, &js_point_class);

  point_proto = JS_NewObject(ctx);
  JS_SetPropertyFunctionList(ctx, point_proto, js_point_proto_funcs, countof(js_point_proto_funcs));

  point_class = JS_NewCFunction2(ctx, js_point_ctor, "Point", 2, JS_CFUNC_constructor, 0);
  JS_SetConstructor(ctx, point_class, point_proto);   // proto.constructor = ctor; ctor.prototype = proto
  JS_SetClassProto(ctx, js_point_class_id, point_proto);

  JS_SetModuleExport(ctx, m, "Point", point_class);
  return 0;
}
```

1. `JS_NewClassID` (once) then `JS_NewClass` register the class with the
   runtime.
2. Build a plain `JS_NewObject(ctx)` as the prototype, attach
   methods/getters via `JS_SetPropertyFunctionList`.
3. Build the constructor function object with `JS_NewCFunction2(ctx,
   ctor_fn, "Name", arity, JS_CFUNC_constructor, magic)`, the
   `JS_CFUNC_constructor` cproto is what marks it `new`-callable.
4. `JS_SetConstructor(ctx, ctor, proto)` wires `proto.constructor = ctor`
   and `ctor.prototype = proto`.
5. `JS_SetClassProto(ctx, class_id, proto)` registers the default
   prototype for the class ID globally (used when nothing better is
   supplied).
6. Export the constructor value.

Class-level (module-namespace) functions use the batch helpers
`JS_SetModuleExportList`/`JS_AddModuleExportList` over a
`JSCFunctionListEntry[]` table; a single dynamically-built value (like a
constructor) uses the singular `JS_SetModuleExport`/`JS_AddModuleExport`
instead.

**`JS_GetOpaque` vs `JS_GetOpaque2`**: use plain `JS_GetOpaque` only where
you already know the class/object are correct (e.g. inside a finalizer,
which is invoked by the GC on a known instance, and takes no `ctx` so it
can't throw anyway). Use `JS_GetOpaque2(ctx, val, class_id)` everywhere
else, including every getter/setter/method: it additionally checks the
class ID matches and throws a `TypeError` + returns NULL on mismatch,
which matters because a method can technically be called with the wrong
`this`.

### Class registration and constructors: do not repeat them per class

When a module has several classes, the registration (`JS_NewClassID`, `JS_NewClass`, prototype with its function list,
constructor, `JS_SetConstructor`, `JS_SetClassProto`) and the "object with the prototype of new_target" tail of every
constructor are the same code each time. qjs-modules has them in `utils.h`:

```c
JSValue ctor = js_class_define(ctx, &class_id, &class_def, js_foo_ctor, 1, proto_funcs, countof(proto_funcs), &proto);
obj = js_object_from_target(ctx, new_target, class_id);   /* JS_EXCEPTION: free what the constructor owns */
```

No static proto or ctor variables are needed: the fallback prototype is `JS_GetClassProto(ctx, id)`.

### Static state: a second context or runtime (`os.Worker`) uses the same `.so`

- **Lazy class registration tests the runtime, not the id**: `JS_NewClassID` always, then
  `if(!JS_IsRegisteredClass(rt, id)) JS_NewClass(...)`. `if(id == 0)` registers in the first runtime only; the
  others silently get non-callable objects (qjs-lws closure class, 2026-12-24: a second runtime's server was dead). Enough on vanilla only: on ng
  another module may already hold that id in the second runtime (see the last-but-one bullet).
- **No static `JSValue` protos or ctors**: the last context to import wins and the references are never freed.
  `JS_SetClassProto`/`JS_GetClassProto` is per context.
- **A static `JSContext*` or callback `JSValue` (log handler) belongs to one runtime**: keep it per runtime.
- **quickjs-ng allocates class ids per runtime**: a preassigned static id does not advance the allocator of a
  second runtime, so another module can be handed the same id (seen 2026-12-24).
- **A per-context teardown hook without a visible property**: put an object of a private class in that class's
  prototype slot (`JS_SetClassProto`/`JS_GetClassProto`); it is finalized with the context and may mark JSValues.
- **A record keyed by `JSRuntime*` can outlive its runtime** (leaked objects) and a new runtime often gets the same
  address: the first import finds no class of the module registered there, drop the old record then.
- **quickjs-ng: tell an own class from another module's by name** (`JS_GetClassName`), `JS_IsRegisteredClass` alone
  says yes for a stranger holding the same id. Advance the allocator past the highest preassigned id first.
- Test with an `os.Worker` that imports the module after the main thread used it.

The full pattern for a C++ binding (process/runtime/context scopes, the anchor object, reference-counted
`RuntimeData`, a compilable skeleton, what to verify) is in [per-runtime.md](per-runtime.md): **read it before adding
any static, class id or stored callback to a `quickjs-*.cpp` file**. Use the `js-runtime.[ch]` helper of qjs-sound
named there instead of writing your own.

## 5. Magic-indexed dispatch: collapsing N accessors into one function

`JS_CGETSET_MAGIC_DEF(name, getter, setter, magic)` and
`JS_CFUNC_MAGIC_DEF(name, length, func, magic)` let one C function serve
many JS-visible properties/methods, dispatched on an `int magic` passed
alongside the normal arguments:

```c
static JSValue
js_point_get_xy(JSContext *ctx, JSValueConst this_val, int magic) {
  JSPointData *s = JS_GetOpaque2(ctx, this_val, js_point_class_id);
  if (!s) return JS_EXCEPTION;
  return JS_NewInt32(ctx, magic == 0 ? s->x : s->y);
}
```

This is the dominant idiom across every binding surveyed, not just for
trivial x/y pairs. `qjs-nanovg`'s `Transform` (a 6-float matrix) maps
**two different naming conventions** (canvas-style `a,b,c,d,e,f` and
matrix-style `xx,yx,xy,yy,x0,y0`) onto the *same* magic values, so
callers can use either vocabulary against identical underlying slots.
`qjs-nanovg`'s `Transform.Translate`/`Scale`/`Rotate`/... mutator methods
are all one function switching on a `TRANSFORM_*` enum magic. Prefer this
over N separate near-identical functions whenever properties/methods
share a body shape; it's both less code and (for a `switch`-based body)
lets the compiler emit a jump table.

`qjs-sound`'s STK binding pushes magic dispatch further: an entire
**constructor** can be shared across many JS-visible class names via
`JS_CFUNC_constructor_magic` (see section 9), one C switch-case per
concrete C++ type.

## 6. Lightweight struct-by-value "classes": don't always reach for JSClassID

Not everything needs an opaque-pointer class. Two different, both
legitimate, lighter alternatives, pick based on what the native data
actually needs:

**Duck-typed array-or-object conversion at the call boundary** (best for
a struct passed *by value* into/out of many C calls per frame, e.g.
`ImVec2`/`ImVec4` in `qjs-imgui`): no class, no finalizer, no allocation
beyond a temporary. Accept whichever shape the caller naturally reaches
for:

```c
static ImVec2
js_imgui_getimvec2(JSContext *ctx, JSValueConst value) {
  JSValue xval = JS_UNDEFINED, yval = JS_UNDEFINED;
  double x, y;
  if (JS_IsArray(ctx, value)) {
    xval = JS_GetPropertyUint32(ctx, value, 0);
    yval = JS_GetPropertyUint32(ctx, value, 1);
  } else if (JS_IsObject(value)) {
    xval = JS_GetPropertyStr(ctx, value, "x");
    yval = JS_GetPropertyStr(ctx, value, "y");
  }
  JS_ToFloat64(ctx, &x, xval);
  JS_ToFloat64(ctx, &y, yval);
  return ImVec2(x, y);
}
```
Return the same struct as a plain `[x, y]` array on the way back out.
(`qjs-imgui`'s own name for this predates the convention below; for new
code, name this direction `js_<typename>_fromobj` per section 17.)
`qjs-imgui`'s color helper goes further, accepting an `{r,g,b,a}`-shaped
object/array, a packed `0xRRGGBBAA` number, *or* a hex string, in one
function. A heavyweight `JSClassDef` wrapper for something copied by
value dozens of times per frame just adds GC pressure for no benefit.

**Splice the prototype onto a real `Float32Array`** (best for a small,
fixed-size POD float vector that needs elementwise numeric access *and*
zero-copy interop as a native `float[]` argument, e.g. `qjs-nanovg`'s
`Color`/`Transform`): no `JSClassID`/`JS_NewClass` at all, just a plain
object whose prototype chain is spliced onto `Float32Array.prototype`:

```c
JSValue global = JS_GetGlobalObject(ctx);
JSValue f32_ctor = JS_GetPropertyStr(ctx, global, "Float32Array");
JSValue f32_proto = JS_GetPropertyStr(ctx, f32_ctor, "prototype");
JS_FreeValue(ctx, global);

color_proto = JS_NewObjectProto(ctx, f32_proto);
JS_SetPropertyFunctionList(ctx, color_proto, nvgjs_color_methods, countof(nvgjs_color_methods));
color_ctor = JS_NewObjectProto(ctx, JS_NULL);
JS_SetConstructor(ctx, color_ctor, color_proto);
```
with named accessors that are trivial forwards to indexed access, since
`magic` is literally the typed-array slot:
```c
static JSValue
nvgjs_color_get(JSContext *ctx, JSValueConst this_val, int magic) {
  return JS_GetPropertyUint32(ctx, this_val, magic);
}
```
Nothing to finalize either, the real `ArrayBuffer` backing the
`Float32Array` is GC'd normally.

**Rule of thumb**: reach for a real `JSClassID`/opaque-pointer class only
when the native data is a resource (a handle, a native pointer with
identity/lifetime, something that must not be silently copied). For a
small POD value type, prefer one of the two lighter patterns above.
