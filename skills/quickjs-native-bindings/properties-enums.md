# Exotic classes and enums

Part of the `quickjs-native-bindings` skill (§10, §11). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 10. Exotic classes: live/computed properties, not ahead-of-time

`JSClassExoticMethods` (a field on `JSClassDef`) lets a class implement
its own `[[GetOwnProperty]]`/`[[OwnPropertyKeys]]` (and, more rarely,
`[[HasProperty]]`/`[[DefineOwnProperty]]`/`[[Delete]]`/`[[Get]]`/`[[Set]]`)
traps instead of relying on a fixed, ahead-of-time
`JSCFunctionListEntry[]` table. **Reach for this only when a real
property list is impractical**, an unbounded or externally-owned index
space (a live device list, a dynamic collection with no fixed size known
at class-registration time), not merely because a class has "a lot" of
properties.

```c
typedef struct JSClassExoticMethods {
  int (*get_own_property)(JSContext *ctx, JSPropertyDescriptor *desc, JSValueConst obj, JSAtom prop);
  int (*get_own_property_names)(JSContext *ctx, JSPropertyEnum **ptab, uint32_t *plen, JSValueConst obj);
  int (*delete_property)(JSContext *ctx, JSValueConst obj, JSAtom prop);
  int (*define_own_property)(JSContext *ctx, JSValueConst this_obj, JSAtom prop, JSValueConst val, JSValueConst getter, JSValueConst setter, int flags);
  /* the rest can usually be emulated by the above, and are usually left NULL */
  int (*has_property)(JSContext *ctx, JSValueConst obj, JSAtom atom);
  JSValue (*get_property)(JSContext *ctx, JSValueConst obj, JSAtom atom, JSValueConst receiver);
  int (*set_property)(JSContext *ctx, JSValueConst obj, JSAtom atom, JSValueConst value, JSValueConst receiver, int flags);
} JSClassExoticMethods;
```

Worked example (`qjs-sound`'s `PaDevices`, a live array-like view over
`Pa_GetDeviceInfo()`, no materialized properties, no opaque data at all,
a fresh wrapper object is built on every read):

```c
static BOOL
js_padevices_get_own_property(JSContext *ctx, JSPropertyDescriptor *pdesc, JSValueConst obj, JSAtom prop) {
  if (prop & (1 << 31)) {   // QuickJS's convention: integer atoms carry the sign bit set
    int32_t index = prop & ~(1 << 31);
    PaDeviceInfo *info = Pa_GetDeviceInfo(index);
    if (info && pdesc) {
      pdesc->flags = JS_PROP_ENUMERABLE;
      pdesc->value = js_padeviceinfo_wrap(ctx, padeviceinfo_proto, *info);
      pdesc->getter = JS_UNDEFINED;
      pdesc->setter = JS_UNDEFINED;
    }
    return info != NULL;
  }
  const char *key = JS_AtomToCString(ctx, prop);
  BOOL ret = FALSE;
  if (key && !strcmp(key, "length")) {
    if (pdesc) {
      pdesc->flags = JS_PROP_ENUMERABLE;
      pdesc->value = JS_NewUint32(ctx, Pa_GetDeviceCount());
    }
    ret = TRUE;
  }
  JS_FreeCString(ctx, key);
  return ret;
}

static int
js_padevices_get_own_property_names(JSContext *ctx, JSPropertyEnum **ptab, uint32_t *plen, JSValueConst obj) {
  uint32_t len = Pa_GetDeviceCount();
  JSPropertyEnum *props = js_malloc(ctx, sizeof(JSPropertyEnum) * len);
  if (props) {
    for (uint32_t i = 0; i < len; i++) {
      props[i].is_enumerable = TRUE;
      props[i].atom = JS_NewAtomUInt32(ctx, i);
    }
    *ptab = props;
    *plen = len;
  }
  return 0;
}

static JSClassExoticMethods js_padevices_exotic_methods = {
  .get_own_property = js_padevices_get_own_property,
  .get_own_property_names = js_padevices_get_own_property_names,
};

static JSClassDef js_padevices_class = {
  .class_name = "PaDevices",
  .finalizer = js_padevices_finalizer,
  .exotic = &js_padevices_exotic_methods,
};
```
Only implement the traps you actually need, leave the rest NULL (QuickJS
falls back to default behavior). This is a narrow, special-purpose tool;
even codebases with plenty of "expose a live external collection"
opportunities (LabSound's own node list) mostly reach for a plain mutable
JS array instead, that's the right default. Exotic methods earn their
complexity only for a genuinely dynamic/external index space.

## 11. Enum/constant export at scale

**A module export list takes only functions, strings, numbers and `JS_OBJECT_DEF`**: `JS_SetModuleExportList`
calls `abort()` on any other entry, e.g. `JS_PROP_UNDEFINED_DEF` (a property list on an object accepts it). A
constant that only some platforms define still needs a value when JS imports it by name
(`import { F_GETPATH } from 'misc'` is a SyntaxError if it is missing): export a sentinel like `-1` in the
`#else` branch.

For a handful of constants, `JS_PROP_INT32_DEF(name, value, flags)` /
`JS_PROP_INT64_DEF` / `JS_PROP_DOUBLE_DEF` as rows in the same
`JSCFunctionListEntry[]` table as your functions is enough. Wrap it in a
one-line macro so each constant is a single declarative row:
```c
#define MY_FLAG(name) JS_PROP_INT32_DEF(#name, MYLIB_##name, JS_PROP_CONFIGURABLE | JS_PROP_ENUMERABLE)
/* ... */
MY_FLAG(ANTIALIAS),
MY_FLAG(STENCIL_STROKES),
```

**Class constants go on the constructor**: rows in the prototype list only make `obj.SINE` work, while
`Class.SINE` is `undefined`. Set the list on both (`JS_SetPropertyFunctionList` on the constructor too) and test
`Class.NAME`.

For **hundreds** of constants that naturally group into namespaces (e.g.
ImGui's `WindowFlags`, `InputTextFlags`, `TreeNodeFlags`, dozens of such
groups), don't hand-write a `JS_NewObject` + loop per group. QuickJS's
`JS_OBJECT_DEF` entry type builds and populates a sub-object declaratively,
right inside the top-level function list:
```c
#define JS_PROP_CONSTANT(name, value) JS_PROP_INT64_DEF(name, value, JS_PROP_ENUMERABLE)

static const JSCFunctionListEntry js_window_flags[] = {
  JS_PROP_CONSTANT("NoTitleBar", ImGuiWindowFlags_NoTitleBar),
  /* ... */
};

/* in the module's own top-level function list: */
JS_OBJECT_DEF("WindowFlags", js_window_flags, countof(js_window_flags), JS_PROP_ENUMERABLE),
```
A single `JS_SetPropertyFunctionList` call at module-init time
recursively creates and populates every `JS_OBJECT_DEF` sub-object.
Result: `mylib.WindowFlags.NoTitleBar` etc, all "just work" with zero
custom object-building code. Reach for `JS_OBJECT_DEF` before writing a
manual per-namespace loop.
