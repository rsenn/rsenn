# Callbacks, threads, async and finalizers

Part of the `quickjs-native-bindings` skill (§12, §13, §14, §15, §16). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 12. Calling JS from a C callback

The C library calling back into your binding asynchronously (a key
callback, a resize callback, an async I/O completion) is the pattern
requiring the most care around object lifetime.

**Register/unregister the real C callback as a side effect of a JS
property setter**, and skip the trampoline entirely when nobody is
listening (`qjs-glfw`):

```c
static JSValue
glfw_window_set_callback(JSContext *ctx, JSValueConst this_val, JSValueConst value, int magic) {
  WindowContext *wc = glfwGetWindowUserPointer(window);
  if (!JS_IsUndefined(wc->handlers.list[magic]))
    JS_FreeValue(ctx, wc->handlers.list[magic]);
  wc->handlers.list[magic] = JS_DupValue(ctx, value);
  BOOL enable = JS_IsFunction(ctx, wc->handlers.list[magic]);
  switch (magic) {
    case CALLBACK_KEY:
      glfwSetKeyCallback(window, enable ? &glfw_handle_key : NULL);
      break;
    /* ... */
  }
  return JS_NewBool(ctx, enable);
}
```
Setting the property to `null`/a non-function unregisters the C-level
callback (`enable ? &fn : NULL`), rather than leaving a dead trampoline
installed and paying per-event dispatch overhead for nothing.

The trampoline itself looks the stored `JSValue` back up (via whatever
user-pointer mechanism the C library provides) and calls it:
```c
static void
glfw_handle_key(GLFWwindow *w, int key, int scancode, int action, int mods) {
  WindowContext *wc = glfwGetWindowUserPointer(w);
  JSValueConst args[] = {
    JS_NewInt32(wc->ctx, key), JS_NewInt32(wc->ctx, scancode),
    JS_NewInt32(wc->ctx, action), JS_NewInt32(wc->ctx, mods),
  };
  JS_Call(wc->ctx, wc->handlers.list[CALLBACK_KEY], wc->this_val, 4, args);
}
```

**Gotcha, confirmed as a real bug in the codebase this was drawn from**:
if a struct owned by the C library (not by QuickJS's GC) holds a
`JS_DupValue`'d reference back to the very JS object it's attached to
(`wc->this_val = JS_DupValue(ctx, obj)`, so the trampoline has a `this`
to call with), and the class has **no finalizer that drops that
reference**, the JS object can never reach refcount 0 through normal GC.
This is a real reference-cycle-through-native-memory leak. **Any
`this_val`/callback `JSValue` stashed in a struct external to QuickJS's
own object graph must be dropped somewhere**: in `JSClassDef.finalizer`,
or in the owning C object's own explicit destroy path, or it pins the JS
object forever.

If the C library supports polling instead of callbacks (check first),
skip the whole callback-bridge machinery, `qjs-rgfw` never calls
`JS_Call`/`JS_DupValue` anywhere, it's purely "JS calls in to check
events."

## 13. Realtime/audio-thread callbacks: never call into JS from another OS thread

**Everything in section 12 assumes the C library's callback fires on the
same OS thread that's running the `JSContext`.** That's true for GLFW's
event callbacks (they only fire during `glfwPollEvents()`, called from
JS). It is **not** true for every C library with a callback API - a
realtime audio callback (PortAudio's stream callback, an ALSA/JACK
process callback, a hardware IRQ handler, any library-owned worker
thread) typically fires on a **separate thread the library itself
created and controls**. QuickJS is not thread-safe: calling `JS_Call`,
`JS_NewXxx`, or `JS_FreeValue` from any thread other than the one
driving that `JSContext` races with the interpreter and can corrupt GC
state, even if it "seems to work" in casual testing.

**The rule: a callback that fires on a library-owned thread must never
touch the `JSContext`/any `JSValue` directly.** It may only write into a
lock-free structure (an atomic flag, a single-producer/single-consumer
ring buffer of plain data) that a JS-thread-side function later drains.
The actual `JS_Call` happens from that JS-thread-side function - a
`.poll()`/`.read()` method the JS side calls periodically or in response
to its own event loop - never from inside the realtime callback itself.

**How to tell which case you're in, before writing a single line of
callback-bridging code**: read the C library's own docs/header comments
for whether the callback is documented to run on the caller's thread or
a library-managed one. Two real examples from directly investigating
this exact question (see `doc/portmidi.md` in this project for the full
writeup): PortMidi's Linux/ALSA backend runs **no internal thread at
all** - `Pm_Read`/`Pm_Poll` are non-blocking calls the JS side must
invoke itself, so `JS_Call` from inside them is on the right thread by
construction; PortAudio's stream callback, by contrast, genuinely runs
on a separate realtime audio thread the library creates, and would need
the ring-buffer pattern above if a binding ever wired `JS_Call` into it
directly (this project's own `quickjs-portaudio.c` avoids the whole
problem by only exposing blocking-I/O `read()`/`write()` methods called
from the JS thread, opening the stream with a NULL native callback -
worth noting as a third valid strategy: **sidestep the realtime callback
entirely** if the library offers a synchronous/blocking alternative,
rather than bridging it).

**Reaching `os.setReadHandler` from C without running pending jobs**: eval the
module `export { setReadHandler } from 'os';` (`JS_EVAL_FLAG_COMPILE_ONLY`,
then `JS_EvalFunction`, then `JS_GetModuleNamespace`); it is synchronous.
Cache the function per context, because every evaluated module stays loaded.
quickjs-ng ends the event loop when a read handler throws; vanilla prints the
exception and goes on. A registered handler keeps the loop alive: to unref,
set it to `null`, and register it again to ref.

**A binding that only needs to hand a call from a foreign thread to JS**
(no deadline, return value not needed) can use qjs-ffi's `JSCallback` with
`threadsafe: true` instead of writing the queue: it copies the arguments
(ints, floats, pointer, cstring) under a mutex and wakes the loop through a
pipe registered with `os.setReadHandler`. The recipe for a C binding is the
same (`js-callback-thread.c` in qjs-ffi): libc-only `post()` on the foreign
side, a drain function on the JS side, `os.setReadHandler` as wake-up and
keep-alive, `close()` clearing the open flag under the same mutex.

## 14. Async native calls: bridging into a Promise

The complete template for "wrap a fire-once native async operation as a
`Promise`" (from `qjs-lws`'s async DNS resolve):

```c
typedef struct {
  JSContext *ctx;
  JSValue resolving_funcs[2];   // [0] = resolve, [1] = reject
} MyAsyncQuery;

/* creation site */
MyAsyncQuery *q = js_mallocz(ctx, sizeof(MyAsyncQuery));
JSValue promise = JS_NewPromiseCapability(ctx, q->resolving_funcs);
q->ctx = ctx;
start_native_async_op(..., my_native_callback, q);
return promise;

/* the C library's own callback, guaranteed to fire exactly once */
static void
my_native_callback(void *opaque, int ok, /* ... */) {
  MyAsyncQuery *q = opaque;
  JSContext *ctx = q->ctx;
  JSValue ret;
  if (ok) {
    JSValue result = /* build the result value */;
    ret = JS_Call(ctx, q->resolving_funcs[0], JS_UNDEFINED, 1, (JSValueConst*)&result);
    JS_FreeValue(ctx, result);
  } else {
    JSValue err = JS_NewError(ctx);
    JS_SetPropertyStr(ctx, err, "message", JS_NewString(ctx, "operation failed"));
    ret = JS_Call(ctx, q->resolving_funcs[1], JS_UNDEFINED, 1, (JSValueConst*)&err);
    JS_FreeValue(ctx, err);
  }
  JS_FreeValue(ctx, ret);
  JS_FreeValue(ctx, q->resolving_funcs[0]);
  JS_FreeValue(ctx, q->resolving_funcs[1]);
  js_free_rt(JS_GetRuntime(ctx), q);
}
```
Both `resolving_funcs[0]`/`[1]` come pre-owned from
`JS_NewPromiseCapability`. Free both, and the closure struct itself,
unconditionally in whichever of resolve/reject the callback takes, never
both, never neither. **The C library may call the callback synchronously
(a cache hit) or later from an event loop, so the resolving funcs must
already be stashed in the closure before starting the operation, not
after.**

If your binding does this in more than one place, factor it into a
reusable 2-field struct + three tiny functions (as `qjs-net` does with
its `ResolveFunctions`), rather than hand-rolling the same 15 lines at
every call site:
```c
typedef struct { JSValue resolve, reject; } ResolveFunctions;
JSValue js_async_create(JSContext *ctx, ResolveFunctions *f) { return JS_NewPromiseCapability(ctx, &f->resolve); }
void js_async_free(JSRuntime *rt, ResolveFunctions *f) { JS_FreeValueRT(rt, f->resolve); JS_FreeValueRT(rt, f->reject); }
BOOL js_async_resolve(JSContext *ctx, ResolveFunctions *f, JSValueConst value) { /* call + free */ }
```

**Track ownership of every long-lived `JSValue` explicitly.** A common,
easy-to-miss rule: a `JSValue` obtained from `JS_GetPropertyStr` (or
similar) is already an owned +1 reference, don't `JS_DupValue` it again;
a `JSValue` you were merely handed as an argument (`argv[i]`, `this_val`)
is *not* owned, and must be `JS_DupValue`'d before storing it anywhere
that outlives the current call. Know, for every `JSValue` you stash
long-term, exactly which call produced the reference you're now holding.

## 15. Turning a JS closure into a raw C function pointer (generic FFI)

The reverse direction: a native API wants a bare `void (*)(void*)`-style
function pointer, and you have a JS closure. Since a bare function
pointer has no room for per-call context, the standard trick is: one
fixed trampoline whose address never changes, plus a `void*` the calling
convention is expected to pass through as userdata:
```c
static int64_t
opaque_call(void *arg) {
  CallClosure *call = arg;
  JSValue ret = JS_Call(call->ctx, call->func, call->this_val, 0, NULL);
  int64_t result;
  JS_ToInt64(call->ctx, &result, ret);
  JS_FreeValue(call->ctx, ret);
  return result;
}
```
**This only works cleanly when the native API's calling convention
actually threads a userdata pointer through to the callback**, and the
fixed trampoline signature matches what the native side expects to call.
For truly arbitrary native callback signatures the general-purpose tool
is libffi's `ffi_closure`/`ffi_prep_closure_loc`, which synthesizes a
unique, real function pointer (unique code+data) per closure at runtime.
Reach for that only when the fixed-trampoline trick doesn't fit; it's
meaningfully more machinery.

## 16. Finalizer patterns worth knowing

- **Defensive NULL check, always** (constructor may have failed before
  `JS_SetOpaque` ran): `if (!(s = JS_GetOpaque(val, class_id))) return;`
- **A deliberately empty, no-op finalizer with an explanatory comment**
  is the right call for a resource whose lifetime is entangled with
  another native subsystem you can't be sure is still alive during GC
  (e.g. a GL-backed resource, when the owning GL context might belong to
  a different module and be torn down in an unknown order relative to
  this finalizer):
  ```c
  static void
  my_context_finalizer(JSRuntime *rt, JSValue val) {
    /* Intentionally do NOT tear down GL resources here: this finalizer
     * may run after the owning GL context (owned by a different module)
     * has already been destroyed, which would crash. Callers that need
     * deterministic cleanup must call an explicit Delete/Close API
     * before the GL context goes away. */
    (void)rt; (void)val;
  }
  ```
  Pair this with an explicit `Delete*`/`Close*` method that does the real
  teardown *and* clears the opaque slot (`JS_SetOpaque(obj, NULL)`), so
  any later use-after-delete is caught by the ordinary opaque-NULL check,
  and the (no-op) finalizer has nothing left to double-free even in
  principle.
- **A JS object for a sub-object its C++ parent owns (SndObj `Hilb::real`/`imag`)**: do not wrap the raw pointer in
  the class's owning pointer. Give the opaque a `unique_ptr<T, D>` whose deleter has an `owns` flag
  (`struct D { bool owns = true; void operator()(T* p) const { if(owns) delete p; } }`; the constructors keep
  `reset(new X)`, the sub-object is made with `D{false}`), and keep the parent alive from the child through a hidden
  property (`__owner`), so the child never outlives it.
- **For a C++ object placement-constructed into raw `js_mallocz` memory,
  always call its destructor explicitly before `js_free_rt`** (see
  section 9). `js_free_rt` alone never runs a C++ destructor.

- **State freed in a finalizer must not hold a `JSContext`.** A finalizer gets only the `JSRuntime`, and the
  context may already be freed. Init such state with the runtime-bound allocators: `vector_init_rt(&v, rt)`,
  `jwrite_init(&wr, (DynBufReallocFunc*)&js_realloc_rt, rt)`, `dbuf_init_ctx` (runtime-bound already), and free
  with `JS_FreeValueRT`/`JS_FreeAtomRT`/`js_free_rt` (`walk_close_rt`). `vector_init(&v, ctx)` and libc
  `realloc(p, 0)` as `NULL, NULL` allocator are the wrong choice here; valgrind also flags the latter
  ("realloc() with size 0").
- **A `JS_ToCString` result cannot be kept past the call that made it into a finalizer**: there is no
  `JS_FreeCStringRT`, only `JS_FreeCString(ctx, ...)`. Copy the bytes into `js_malloc` memory instead (Blob
  string parts). A native object holding refs to other JS objects (`JSValue` in its opaque) adds a `.gc_mark`
  that `JS_MarkValue`s them.
- **An accessor must not read or write its own property name through `JS_GetPropertyStr`/`JS_SetPropertyStr`
  (or a `property<T>()` helper) on `this_val`**: the getter/setter on the prototype is hit again and recurses
  until the stack limit. A helper that swallows the failure leaves a pending exception, which surfaces as an
  unrelated error at the end of the script, and the value is never stored (qjs-sound `AudioBufferSourceNode.loop`).
  Keep the state in a differently named hidden property (`JS_DefinePropertyValueStr`, not enumerable) or in the
  opaque struct, and read it with `JS_GetPropertyStr` + `JS_ToBool`, which does not throw on `undefined`.
- **Leak check per operation without valgrind**: qjsm's at-exit pool is "possibly lost" noise even for
  `console.log(1)`. Run the same script twice with N and 25·N rounds under `qjsm -d` (dumps
  `JS_ComputeMemoryUsage` at exit) and `diff` the dumps: equal counts mean nothing leaks per round. A script
  run as `qjsm -d script.mjs` with the count passed on the command line did not run (the count was loaded as a
  script, and without it qjsm sat in its REPL): pass N through the environment and check that a dump was
  printed. Fallback that worked: `N=2000` vs `N=40000` under `/usr/bin/time -f %M`, flat max RSS (error paths
  included) means no per-call leak.
- **A native function that stores into a JS array or object with `JS_SetPropertyUint32/Str` has given the
  reference away even when the call fails**: clear your pointer to it unconditionally after the call, and run
  every Set of a group before testing the results (`bad |= ...`), or an early `||` exit leaks the later values.
- **This QuickJS's `cutils.h` has no `dbuf_realloc`**: reserve with `dbuf_claim(&db, len)` before `dbuf_put`s.
- **A pull/step machine that calls user JS (`toJSON`, replacers, getters) must never re-run a step.** The old
  "step again after the sink blocked, skipping what was delivered" design runs the JS twice. Write each step into
  an unbounded `DynBuf` and let `read(n)` serve from it (JsonSerializer).
