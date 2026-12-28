# C++ class hierarchies

Part of the `quickjs-native-bindings` skill (§9). A `§N` or "section N"
not found here is listed in the index of [SKILL.md](SKILL.md).

## 9. Wrapping a C++ class hierarchy / virtual base classes

**This is the question `JS_GetOpaque`/`JS_SetOpaque` don't answer for
you**: they take exactly one `void*` and are keyed by exactly one
`JSClassID` per object. A C++ library with real inheritance (an abstract
base, many concrete subclasses) needs a deliberate strategy on top. Three
real, different, all-legitimate strategies were found across the
surveyed codebases. **Pick based on how much JS-visible API/state
diverges between subclasses**, not by default habit:

### Strategy A: one `JSClassID` per hierarchy *level*, magic-dispatched constructor (STK)

Use when subclasses differ **only in behavior through virtual dispatch**,
i.e. every concrete type exposes the exact same JS-visible method set as
the base (e.g. every STK filter just has `tick()`; nothing subclass-specific
leaks into JS). Collapse the whole level to one class ID:

```cpp
typedef std::shared_ptr<stk::Filter> StkFilterPtr;   // one typedef per hierarchy LEVEL, not per leaf

static JSValue
js_stkfilter_constructor(JSContext *ctx, JSValueConst new_target, int argc, JSValueConst argv[], int magic) {
  StkFilterPtr *f = static_cast<StkFilterPtr*>(js_mallocz(ctx, sizeof(StkFilterPtr)));

  switch (magic) {
    case INSTANCE_BIQUAD:   *f = std::make_shared<stk::BiQuad>();  break;
    case INSTANCE_TWO_POLE: *f = std::make_shared<stk::TwoPole>(); break;
    case INSTANCE_TWO_ZERO: *f = std::make_shared<stk::TwoZero>(); break;
    /* ... one line per concrete C++ type ... */
  }

  JSValue proto = JS_GetPropertyStr(ctx, new_target, "prototype");
  /* ... fall back to stkfilter_proto if not an object, same as section 3 ... */
  JSValue obj = JS_NewObjectProtoClass(ctx, proto, js_stkfilter_class_id);  // SAME class id every case
  JS_FreeValue(ctx, proto);
  JS_SetOpaque(obj, f);
  js_set_tostringtag(ctx, obj, name_table[magic]);   // JS-visible identity, without a distinct class
  return obj;
}
```
Registered as N distinct JS constructor *functions* (`BiQuad`, `TwoPole`,
`TwoZero`, ...), each with a different `magic`, all sharing one C function
via `JS_CFUNC_constructor_magic` and one prototype (`stkfilter_proto`).
`instanceof` can't distinguish `BiQuad` from `TwoPole`, only
`[Symbol.toStringTag]` (set per-instance from a magic-indexed name table)
tells them apart on the JS side. Methods on the shared prototype just
call through the base pointer: `(*f)->tick(...)`, virtual dispatch does
the rest, **no per-leaf branching needed in the binding at all**.

Finalizer is per-level (not per-leaf), placement-destroys the
`shared_ptr` before freeing the block, this is what actually runs the
C++ virtual destructor (through the base class's own virtual dtor,
required since STK's classes declare one):
```cpp
static void
js_stkfilter_finalizer(JSRuntime *rt, JSValue val) {
  StkFilterPtr *f = static_cast<StkFilterPtr*>(JS_GetOpaque(val, js_stkfilter_class_id));
  if (f) {
    f->~StkFilterPtr();      // runs shared_ptr's own refcount teardown -> derived dtor -> delete
    js_free_rt(rt, f);
  }
}
```

### Strategy B: one `JSClassID` per concrete leaf, real `JS_SetPrototype` chain (LabSound)

Use when subclasses genuinely **diverge in JS-visible properties/methods**
(e.g. `OscillatorNode.frequency`/`.detune`/`.type` vs `GainNode.gain` vs
`BiquadFilterNode.type`/`.frequency`/`.Q`, real per-type API surface).
Give each leaf type its own class ID and prototype, then wire the
prototypes together with `JS_SetPrototype` to mirror the C++ hierarchy,
so shared base methods (`connect`/`disconnect`/`start`/`stop`) live once
on an intermediate, classless prototype:

```cpp
audionode_proto = JS_NewObject(ctx);   // no JSClassID, not constructible: exists only to hold shared methods
JS_SetPropertyFunctionList(ctx, audionode_proto, js_audionode_funcs, countof(js_audionode_funcs));

audioscheduledsourcenode_proto = JS_NewObject(ctx);
JS_SetPropertyFunctionList(ctx, audioscheduledsourcenode_proto, js_audioscheduledsourcenode_funcs, countof(...));
JS_SetPrototype(ctx, audioscheduledsourcenode_proto, audionode_proto);   // mirrors C++ ancestry

JS_NewClassID(JS_GetRuntime(ctx), &js_oscillatornode_class_id);
JS_NewClass(JS_GetRuntime(ctx), js_oscillatornode_class_id, &js_oscillatornode_class);
oscillatornode_proto = JS_NewObject(ctx);
JS_SetPrototype(ctx, oscillatornode_proto, audioscheduledsourcenode_proto);
JS_SetPropertyFunctionList(ctx, oscillatornode_proto, js_oscillatornode_funcs, countof(js_oscillatornode_funcs));
JS_SetClassProto(ctx, js_oscillatornode_class_id, oscillatornode_proto);
```
Resulting chain: `oscillatornode_proto -> audioscheduledsourcenode_proto
-> audionode_proto -> Object.prototype`. Now `instanceof`/method
inheritance genuinely line up with the C++ hierarchy.

Opaque data is a small wrapper struct, not a bare pointer, because
LabSound's nodes need to keep their owning context alive too:
```cpp
struct JsAudioNode {
  std::shared_ptr<lab::AudioNode> node;
  AudioContextPtr ctx;   // owning ref back to the parent, keeps it alive as long as any node holds it
};
```
Each leaf constructor is its own separate `JS_CFUNC_constructor`
(no magic needed here, since each already has its own class ID and
constructor function), sharing only a small helper that builds the
opaque block and wraps it:
```cpp
static JSValue
make_audio_node_js(JSContext *ctx, JSValueConst proto, JSClassID class_id,
                    std::shared_ptr<lab::AudioNode> node, AudioContextPtr ac) {
  auto *w = static_cast<JsAudioNode*>(js_mallocz(ctx, sizeof(JsAudioNode)));
  new (w) JsAudioNode{std::move(node), std::move(ac)};
  JSValue obj = JS_NewObjectProtoClass(ctx, proto, class_id);
  if (JS_IsException(obj)) { w->~JsAudioNode(); js_free(ctx, w); return obj; }
  JS_SetOpaque(obj, w);
  return obj;
}
```
and finalizers are one-line forwarders to a shared helper parameterized
by class ID:
```cpp
static void js_oscillatornode_finalizer(JSRuntime *rt, JSValue val) {
  js_audionode_finalize_with(rt, val, js_oscillatornode_class_id);
}
```

**The real cost of this strategy**: since each leaf owns a distinct class
ID, `JS_GetOpaque` alone can't fetch "any AudioNode" generically (there's
no class ID for the abstract base to check against). A function that must
accept any node type (e.g. `connect(dest)`) needs a manual linear probe
across every known concrete class ID:
```cpp
static JsAudioNode*
any_audio_node(JSValueConst v) {
  void *p;
  if ((p = JS_GetOpaque(v, js_oscillatornode_class_id))) return (JsAudioNode*)p;
  if ((p = JS_GetOpaque(v, js_gainnode_class_id)))       return (JsAudioNode*)p;
  if ((p = JS_GetOpaque(v, js_biquadfilternode_class_id))) return (JsAudioNode*)p;
  /* ... one line per remaining leaf class id ... */
  return nullptr;
}
```
Strategy A never needs this, since one class ID already covers every
subclass at that level by construction. This probe function is the price
Strategy B pays for genuinely per-leaf JS API surfaces.

### Strategy C: one `JSClassID` per *family*, opaque payload is the smart pointer itself (qjs-opencv)

A third answer, used when the underlying library already has a
type-erasing smart pointer (`cv::Ptr<T>`, OpenCV's `shared_ptr`-alike):
group many unrelated concrete leaf types (ORB, SIFT, AKAZE, BRISK, ...
every `cv::Feature2D` subclass) under **one shared class ID**, but store
`cv::Ptr<Base>` as the opaque payload, constructed through a small
*template* wrap helper parameterized on the real leaf type:

```cpp
typedef cv::Ptr<cv::Feature2D> JSFeature2DData;   // storage type is always the BASE

template<class T>
JSValue
js_feature2d_wrap(JSContext *ctx, const cv::Ptr<T> &f2d) {
  cv::Ptr<T> *s = js_allocate<cv::Ptr<T>>(ctx);   // sized off sizeof(cv::Ptr<T>), same layout for every T
  *s = f2d;
  JSValue ret = JS_NewObjectProtoClass(ctx, feature2d_proto, js_feature2d_class_id);
  JS_SetOpaque(ret, s);
  return ret;
}
```
This works because `cv::Ptr<T>` has an identical, `T`-independent memory
layout (a pointer to `T` plus a pointer to a type-erased control block
that knows how to destroy the real object) for any `T`. The opaque slot
is read back everywhere as `cv::Ptr<Base>*`; C++ virtual dispatch through
the base pointer handles most calls, and `dynamic_cast<T*>` handles the
rare leaf-specific method:
```cpp
template<class T>
T*
js_feature2d_get(JSValueConst val) {
  JSFeature2DData *f2d = static_cast<JSFeature2DData*>(JS_GetOpaque(val, js_feature2d_class_id));
  return f2d ? dynamic_cast<T*>(f2d->get()) : nullptr;
}
```
Finalizer just placement-destroys the smart pointer (`s->~JSFeature2DData()`),
which releases the shared reference and, on last release, invokes the
type-erased deleter, the same "let the smart pointer's own bookkeeping do
it" idea as Strategy A's `shared_ptr` teardown. `instanceof` doesn't
distinguish leaf types here either (no `JS_SetPrototype` chain); leaf
identity is conveyed only via a per-instance `Symbol.toStringTag` set at
construction (`js_object_tostringtag(ctx, ret, "ORB")`), same trick as
Strategy A.

**A finalizer footgun seen in this exact codebase, worth avoiding**: some
finalizers in the same project destroy through a raw/`dynamic_cast`
pointer instead of the smart pointer itself (`(*s)->~ConcreteType()`
instead of `s->~JSFeature2DData()`). That still dispatches virtually to
the right destructor *body*, but skips the smart pointer's own
refcount/release/deallocation bookkeeping entirely, only the two together
are "correct." If you're storing a smart pointer as the opaque payload,
destroy the *smart pointer*, not the pointee. This isn't a one-off: a
full audit of `qjs-opencv`'s 49 finalizers found **9** doing this (filed
as `cvptr-finalizer-bypasses-refcount-release` in that project's `BUGS`)
- always worth a quick grep (`)->~`, plus any `dynamic_cast`-then-destroy
chain) across every finalizer in a `cv::Ptr`-style codebase before
trusting any single one of them as a template.

### Decision table

| Subclasses diverge... | Strategy | Class IDs | `instanceof` matches leaf type? | Extra cost |
|---|---|---|---|---|
| only in virtual-dispatch *behavior*, identical JS API | A (STK) | one per hierarchy level | no, only `toStringTag` | none, `constructor_magic` switch |
| in real JS-visible properties/methods per leaf | B (LabSound) | one per leaf | yes, real prototype chain | linear-probe helper for "any subclass" arguments |
| library already has a type-erasing smart pointer | C (qjs-opencv) | one per family | no, only `toStringTag` | template wrap helper per leaf construction site |

In all three, the opaque block is **placement-constructed in raw
`js_mallocz` memory (never plain C++ `new`)** and torn down with an
**explicit destructor call before `js_free_rt`**. That explicit dtor call
is the actual mechanism that safely runs a C++ (possibly virtual)
destructor without QuickJS needing to know anything about C++ object
layout; never rely on `js_free_rt` alone to destroy a non-POD C++ object.
