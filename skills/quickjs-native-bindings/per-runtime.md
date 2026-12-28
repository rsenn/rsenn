# Per-runtime and per-context state in a C++ binding

Class ids, variables and lists that behave correctly with several JSRuntimes (one per thread, e.g. `os.Worker`) and
several JSContexts per runtime, using only the `quickjs.h` API. Summary bullets: module-class.md section 3, "Static state".

## Use `js-runtime.[ch]`

Do not write this by hand in a module: take `js-runtime.c` and `js-runtime.h` from `~/Sources/qjs-sound` (plain C on
`quickjs-compat.h`, `extern "C"` guards for C++, plan in `doc/plans/js-runtime.md`, C host test in
`tests/runtime/js-runtime-test.c`). That test passes, valgrind clean, on bellard and quickjs-ng (several contexts,
runtimes and threads); no `os.Worker` test yet (2026-12-28, qjs-sound `094c332`). The rest of this file explains what they do and what stays the module's job.

| call | gives |
|---|---|
| `js_runtime_classes(ctx, classes, n)` | class ids and registration from a `JSRuntimeClass` table of id and def; prototypes stay yours |
| `js_context_values(ctx, &store)` | `store.count` JSValue slots of this context, marked and freed with it |
| `js_runtime_data(ctx, &store)` | zeroed C data of this runtime (no JSValues), one reference per context |
| `js_runtime_ref(data)`, `js_runtime_unref(rt, data)` | a reference for a native object that keeps the pointer |

- `int` results are 0 or -1, pointers may be NULL, both with an exception thrown.
- One holder class per store, and each runtime store drops its own stale record: no call order to keep (rule 4).
- Store names become class names and each module has its own copy of the helper: prefix them with the module
  (`"LabSoundValues"`). With equal names the ng name check
  cannot see a collision.
- The rules for libraries with callbacks (9-12) are not covered by the helper.

## Why plain globals fail
- The module's .so is loaded once per process, but its init function runs once per
  JSContext that imports it. A static is shared by all runtimes and threads.
- A static JSValue belongs to one context: using it from another runtime corrupts
  memory, and nobody frees or marks it.
- JS_SetRuntimeOpaque and JS_SetContextOpaque belong to the host (quickjs-libc uses
  the runtime one). A module must not take them.

## The three scopes
| scope | what lives there | where |
|---|---|---|
| process | class id numbers, the registry, truly global settings | statics, behind a mutex |
| runtime | your variables and lists, no JS values unless owned by a context | RuntimeData, found by JSRuntime* |
| context | JSValues (callbacks, cached constructors), JSContext* | Anchor, one per context |

## Rules
1. Class ids are static variables assigned once. Registration (JS_NewClass) is per
   runtime: guard it with JS_IsRegisteredClass. Prototypes (JS_SetClassProto) are
   per context.
2. Assign ids under the mutex, all of them in one place, before any registration.
   - bellard: JS_NewClassID(&id) uses one process-wide counter.
   - quickjs-ng: JS_NewClassID(rt, &id) counts per runtime, and a nonzero id passed
     in does not advance the counter. In a second runtime another module could get
     your id. So first burn ids until the counter passes your highest one, then
     check by class name that no id is already registered to someone else.
     Burn only when a class is missing in rt, or every later import uses up ids.
     A module that assigns ids in several calls keeps the highest of all of them.
3. The registry maps JSRuntime* to RuntimeData. It is the only thing threads share.
   Never call into JS or allocate JS objects while holding the lock: a finalizer can
   run and take it again. The contents of a record are used by its own thread only,
   so they need no lock (a walk over all runtimes, for a process-wide setting, does,
   and then every change to what it walks must be locked too).
4. quickjs.h has no "context destroyed" hook. Make one: register a private class
   (the anchor), create one object of it per context and store it in that class's
   own prototype slot with JS_SetClassProto. Scripts cannot reach it, and it is
   finalized with its context. JS_GetClassProto + JS_GetOpaque finds it again.
   Call anchor_get before anything else files a record for the runtime: the first
   anchor drops what is filed under that address (rule 7), a record created
   earlier would be lost.
5. Every JSValue held in C++ is owned by an anchor: the anchor's gc_mark marks it
   (otherwise callback <-> context cycles leak and JS_FreeRuntime asserts) and its
   finalizer frees it with JS_FreeValueRT. A finalizer or gc_mark shared by
   several classes gets the opaque with JS_GetAnyOpaque.
6. RuntimeData is reference counted: one ref per anchor and one per live native
   object that points to it. Finalizers run in no particular order, so an object may
   be finalized after its context's anchor. Objects store the RuntimeData* in their
   opaque: finalizers only get a JSRuntime*.
7. A new runtime can be allocated at the address of a dead one. When the anchor
   class is not yet registered in rt, any record filed under rt is stale: unlink it,
   do not free it.
8. C++ exceptions must not cross into QuickJS: catch std::bad_alloc at every entry
   point and turn it into JS_ThrowOutOfMemory. The skeleton leaves this out.

## Libraries with callbacks
9. Tearing down a library object in a finalizer can fire callbacks (close, log).
   Calling JS during garbage collection is unsafe: raise a "quiet" counter in
   RuntimeData around the destroy call and have the callbacks skip JS (print to
   stderr) while it is nonzero. Hold an extra ref on the record meanwhile, so it
   is not freed during the teardown.
10. Route a callback to its runtime through the library's per-object user
    pointer, never through a global. What belongs to no object goes to stderr or
    a C default, not to some runtime's JS handler.
11. Check that the object is yours before trusting that pointer, e.g. compare the
    callback function pointer stored next to it: another user of the library may
    have put its own data there.
12. A callback the library calls between a failing system call and the code
    reading errno (logging) saves and restores errno.

Variants: a process-wide library setting (log level) is written under the lock
into every record and every library object. Instead of the ref count, a record
may keep a list of the library objects and be freed once it has no anchors and
the list is empty.

## Skeleton (syntax-checked against quickjs-ng and bellard 2026-06-04, not run)

It uses `quickjs.h` only. With `quickjs-compat.h` included, `JS_NewClassID` takes `(rt, &id)` on both engines, so
the bellard branch must then be written `JS_NewClassID(JS_GetRuntime(ctx), c.id)`.

```cpp
#include <quickjs.h>
#include <cstring>
#include <mutex>
#include <unordered_map>
#include <vector>

namespace {

struct RuntimeData {
  unsigned refs = 0; /* anchors plus live objects that point here */
  std::vector<void*> items; /* your per-runtime variables and lists */
};

struct Anchor {
  RuntimeData* data;
  JSContext* ctx;
  JSValue callback; /* example of a per-context JSValue */
};

std::mutex lock; /* guards registry and class ids, no JS calls while held */
std::unordered_map<JSRuntime*, RuntimeData*> registry;

JSClassID anchor_id, thing_id;

struct ClassSlot {
  JSClassID* id;
  const char* name;
};

const ClassSlot classes[] = {{&anchor_id, "FooAnchor"}, {&thing_id, "FooThing"}};

#ifdef QUICKJS_NG
bool
id_taken(JSContext* ctx, JSClassID id, const char* name) {
  JSRuntime* rt = JS_GetRuntime(ctx);
  JSAtom atom;
  const char* s;
  bool ret;

  if(!JS_IsRegisteredClass(rt, id))
    return false;

  atom = JS_GetClassName(rt, id);
  s = JS_AtomToCString(ctx, atom);
  ret = !s || std::strcmp(s, name);

  JS_FreeCString(ctx, s);
  JS_FreeAtom(ctx, atom);
  return ret;
}
#endif

int
class_ids(JSContext* ctx) {
  {
    std::lock_guard<std::mutex> guard(lock);
#ifdef QUICKJS_NG
    JSRuntime* rt = JS_GetRuntime(ctx);
    JSClassID highest = 0, scratch = 0;

    bool missing = false;

    for(const ClassSlot& c : classes) {
      if(*c.id > highest)
        highest = *c.id;

      if(!*c.id || !JS_IsRegisteredClass(rt, *c.id))
        missing = true;
    }

    /* move the counter of rt past the ids we already own */
    while(missing && scratch < highest) {
      scratch = 0;
      JS_NewClassID(rt, &scratch);
    }

    for(const ClassSlot& c : classes)
      JS_NewClassID(rt, c.id);
#else
    for(const ClassSlot& c : classes)
      JS_NewClassID(c.id);
#endif
  }

#ifdef QUICKJS_NG
  for(const ClassSlot& c : classes)
    if(id_taken(ctx, *c.id, c.name)) {
      JS_ThrowInternalError(ctx, "foo: class id %u is taken by another module", (unsigned)*c.id);
      return -1;
    }
#endif

  return 0;
}

RuntimeData*
runtime_get(JSRuntime* rt) {
  std::lock_guard<std::mutex> guard(lock);
  RuntimeData*& slot = registry[rt];

  if(!slot)
    slot = new RuntimeData();

  return slot;
}

/* drops a record left by an earlier runtime at the same address, not freed
   because whatever that runtime leaked may still point to it */
void
runtime_forget(JSRuntime* rt) {
  std::lock_guard<std::mutex> guard(lock);

  registry.erase(rt);
}

void
runtime_unref(JSRuntime* rt, RuntimeData* data) {
  if(--data->refs)
    return;

  {
    std::lock_guard<std::mutex> guard(lock);
    auto it = registry.find(rt);

    if(it != registry.end() && it->second == data)
      registry.erase(it);
  }

  delete data;
}

void
anchor_finalizer(JSRuntime* rt, JSValue val) {
  Anchor* a;

  if(!(a = static_cast<Anchor*>(JS_GetOpaque(val, anchor_id))))
    return;

  JS_FreeValueRT(rt, a->callback);
  runtime_unref(rt, a->data);
  delete a;
}

void
anchor_mark(JSRuntime* rt, JSValueConst val, JS_MarkFunc* mark_func) {
  Anchor* a;

  if((a = static_cast<Anchor*>(JS_GetOpaque(val, anchor_id))))
    JS_MarkValue(rt, a->callback, mark_func);
}

const JSClassDef anchor_def = {"FooAnchor", anchor_finalizer, anchor_mark, nullptr, nullptr};

/* the anchor of ctx, created on first use, NULL with an exception on error */
Anchor*
anchor_get(JSContext* ctx) {
  JSRuntime* rt = JS_GetRuntime(ctx);
  JSValue obj;
  Anchor* a;

  if(!JS_IsRegisteredClass(rt, anchor_id)) {
    if(JS_NewClass(rt, anchor_id, &anchor_def)) {
      JS_ThrowOutOfMemory(ctx); /* JS_NewClass does not throw */
      return nullptr;
    }

    runtime_forget(rt);
  }

  obj = JS_GetClassProto(ctx, anchor_id);
  a = static_cast<Anchor*>(JS_GetOpaque(obj, anchor_id));
  JS_FreeValue(ctx, obj);

  if(a)
    return a;

  obj = JS_NewObjectProtoClass(ctx, JS_NULL, anchor_id);

  if(JS_IsException(obj))
    return nullptr;

  a = new Anchor{runtime_get(rt), ctx, JS_UNDEFINED};
  ++a->data->refs;
  JS_SetOpaque(obj, a);
  JS_SetClassProto(ctx, anchor_id, obj); /* takes over the reference */
  return a;
}

}

int
foo_init(JSContext* ctx) {
  if(class_ids(ctx) || !anchor_get(ctx))
    return -1;

  return 0;
}
```

## Using it
- Module init: call class_ids, register each class if not registered, anchor_get,
  then set this context's prototypes.
- A method: data = anchor_get(ctx)->data (test for NULL first).
- A native object: on construction store data in its opaque and ++data->refs, in its
  finalizer call runtime_unref(rt, data).

## Verify
Test with several workers importing the module at once, several contexts, a module
loaded before yours that registers its own classes, and a clean JS_FreeRuntime
(no assertion, clean under valgrind or ASan).

A worker test must reach the values C holds. A constructor with `.prototype` never
takes the fallback from plain `new X()`, so such a test passes on an unported module.
Force it, and check the test fails on the old build:

```js
const target = function() {};
target.prototype = null;
Reflect.construct(X, args, target); // gets the module's own prototype
```
