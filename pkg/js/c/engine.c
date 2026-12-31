/*
 * Compiles the unmodified vendored QuickJS-ng with its math routed to the
 * vendored FDLIBM.
 *
 * quickjs.c calls libm by plain name: once per Math function, in Math.hypot,
 * and in js_math_pow, which serves both Math.pow and the ** operator. The
 * macros below redirect exactly those calls. floor, ceil, trunc, sqrt, fabs,
 * fmod, modf, frexp and lrint stay with the platform: the C standard or
 * IEEE 754 allows one result only. check-determinism.sh fails if anything else appears.
 */
/* -ffp-contract=off for this whole file; Blood does not accept the flag itself. */
#pragma STDC FP_CONTRACT OFF

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

/* Before cutils.h, whose Float16 conversions call it. macOS's own rounds some subnormal results twice. */
double bv_scalbn(double, int);
#define scalbn(x, n) bv_scalbn(x, n)

#include "../vendor/quickjs-ng/cutils.h"
#include "../vendor/quickjs-ng/dtoa.h"
#include "bv_limits.h"
#include "bv_watch.h"

/* One NaN for every platform: x86-64 and arm64 generate different sign bits. */
static inline double bv_canon(double r) {
    if (r != r) {
        uint64_t bits = UINT64_C(0x7ff8000000000000);
        memcpy(&r, &bits, sizeof r);
    }
    return r;
}

#define BV_MATH1(name) \
    double bv_##name(double); \
    static inline double bv_js_##name(double x) { return bv_canon(bv_##name(x)); }
#define BV_MATH2(name) \
    double bv_##name(double, double); \
    static inline double bv_js_##name(double x, double y) { return bv_canon(bv_##name(x, y)); }

BV_MATH1(sin) BV_MATH1(cos) BV_MATH1(tan)
BV_MATH1(asin) BV_MATH1(acos) BV_MATH1(atan)
BV_MATH1(sinh) BV_MATH1(cosh) BV_MATH1(tanh)
BV_MATH1(asinh) BV_MATH1(acosh) BV_MATH1(atanh)
BV_MATH1(exp) BV_MATH1(expm1)
BV_MATH1(log) BV_MATH1(log1p) BV_MATH1(log2) BV_MATH1(log10)
BV_MATH1(cbrt)
BV_MATH2(atan2) BV_MATH2(pow) BV_MATH2(hypot)

/*
 * JSON.parse is the one place that reads a number with the C library, whose
 * rounding is not guaranteed and which follows the locale. Use the parser that
 * reads number literals instead. The caller has already checked the syntax.
 */
static double bv_js_strtod(const char *str) {
    JSATODTempMem tmp;
    return js_atod(str, NULL, 10, 0, &tmp);
}

#define strtod(str, end) bv_js_strtod(str)
#define sin(x) bv_js_sin(x)
#define cos(x) bv_js_cos(x)
#define tan(x) bv_js_tan(x)
#define asin(x) bv_js_asin(x)
#define acos(x) bv_js_acos(x)
#define atan(x) bv_js_atan(x)
#define sinh(x) bv_js_sinh(x)
#define cosh(x) bv_js_cosh(x)
#define tanh(x) bv_js_tanh(x)
#define asinh(x) bv_js_asinh(x)
#define acosh(x) bv_js_acosh(x)
#define atanh(x) bv_js_atanh(x)
#define exp(x) bv_js_exp(x)
#define expm1(x) bv_js_expm1(x)
#define log(x) bv_js_log(x)
#define log1p(x) bv_js_log1p(x)
#define log2(x) bv_js_log2(x)
#define log10(x) bv_js_log10(x)
#define cbrt(x) bv_js_cbrt(x)
#define atan2(y, x) bv_js_atan2(y, x)
#define pow(x, y) bv_js_pow(x, y)
#define hypot(x, y) bv_js_hypot(x, y)

/* Where an allocation failed, quickjs.c copies zero bytes from a null pointer. C does not allow that. */
static inline void *bv_copy(void *to, const void *from, size_t len) {
    return len > 0 ? memcpy(to, from, len) : to;
}
#undef memcpy
#define memcpy(to, from, len) bv_copy(to, from, len)

/*
 * QuickJS-ng ignores some failed allocations. It then drops a promise job, for example, and the frame
 * looks complete without it. So note every one, and let the host fail the call.
 *
 * All its memory comes from three functions. These macros redirect the calls, which start with
 * (rt, (ctx->rt or (s->ctx->rt. They leave the functions themselves alone, which start with
 * (JSRuntime *rt. Any other form does not compile.
 */
static inline size_t bv_in_use(const JSRuntime *rt);
static inline void bv_note_rounding(JSRuntime *rt, size_t before, size_t wanted);
/* `wanted` is what would be in use if the system gave exactly the size that was asked for. */
static void *bv_checked(JSRuntime *rt, void *memory, size_t size, size_t before, size_t wanted) {
    if (memory) {
        bv_note_rounding(rt, before, wanted);
    } else if (size > 0) {
        bv_note_out_of_memory(rt);
    }
    return memory;
}
static void *bv_malloc_rt(JSRuntime *rt, size_t size) {
    size_t before = bv_in_use(rt);
    return bv_checked(rt, js_malloc_rt(rt, size), size, before, before + size);
}
static void *bv_calloc_rt(JSRuntime *rt, size_t count, size_t size) {
    size_t before = bv_in_use(rt);
    return bv_checked(rt, js_calloc_rt(rt, count, size), count && size, before, before + count * size);
}
static void *bv_realloc_rt(JSRuntime *rt, void *old, size_t size) {
    size_t before = bv_in_use(rt);
    size_t old_size = js_malloc_usable_size_rt(rt, old);
    void *memory = js_realloc_rt(rt, old, size);
    /* js_array_constructor makes the block of `length` smaller and does not expect that to fail.
     * The old block is still valid and large enough. */
    if (!memory && size > 0 && old && size <= old_size) {
        return old;
    }
    return bv_checked(rt, memory, size, before, before - old_size + size);
}
void *bv_resize(JSRuntime *rt, void *memory, size_t size) {
    return bv_realloc_rt(rt, memory, size);
}
#define js_malloc_rt(first, ...) BV_MALLOC_##first, __VA_ARGS__)
#define BV_MALLOC_JSRuntime js_malloc_rt(JSRuntime
#define BV_MALLOC_rt bv_malloc_rt(rt
#define BV_MALLOC_ctx bv_malloc_rt(ctx
#define js_calloc_rt(first, ...) BV_CALLOC_##first, __VA_ARGS__)
#define BV_CALLOC_JSRuntime js_calloc_rt(JSRuntime
#define BV_CALLOC_rt bv_calloc_rt(rt
#define BV_CALLOC_ctx bv_calloc_rt(ctx
#define js_realloc_rt(first, ...) BV_REALLOC_##first, __VA_ARGS__)
#define BV_REALLOC_JSRuntime js_realloc_rt(JSRuntime
#define BV_REALLOC_rt bv_realloc_rt(rt
#define BV_REALLOC_ctx bv_realloc_rt(ctx
#define BV_REALLOC_s bv_realloc_rt(s

/* JS_NewContext adds our WeakRef and FinalizationRegistry instead of the engine's. */
static int bv_add_weak_classes(JSContext *ctx);
#define JS_AddIntrinsicWeakRef(first) BV_WEAK_##first)
#define BV_WEAK_JSContext JS_AddIntrinsicWeakRef(JSContext
#define BV_WEAK_ctx bv_add_weak_classes(ctx

/* Frees its arguments in every case, also if there is no memory. */
static JSValue bv_bytecode_eval(JSContext *ctx, const uint8_t *code, size_t len, int argc, JSValue *argv);
#define js_bytecode_eval(first, ...) BV_BYTECODE_##first, __VA_ARGS__)
#define BV_BYTECODE_JSContext js_bytecode_eval(JSContext
#define BV_BYTECODE_ctx bv_bytecode_eval(ctx

/* Reserves the memory before it takes a reference to the new prototype. */
static int bv_set_prototype(JSContext *ctx, JSValueConst v, JSValueConst proto, bool throws);
#define JS_SetPrototypeInternal(first, ...) BV_PROTOTYPE_##first, __VA_ARGS__)
#define BV_PROTOTYPE_JSContext JS_SetPrototypeInternal(JSContext
#define BV_PROTOTYPE_ctx bv_set_prototype(ctx

/* Notes the name before "x is not defined" is thrown, because the project may catch that error. */
static JSValue bv_not_defined(JSContext *ctx, JSAtom name);
#define JS_ThrowReferenceErrorNotDefined(first, name) BV_NOT_DEFINED_##first, name)
#define BV_NOT_DEFINED_JSContext JS_ThrowReferenceErrorNotDefined(JSContext
#define BV_NOT_DEFINED_ctx bv_not_defined(ctx

/* A getter of a global can then tell x from typeof x, and x can stay an error. */
static JSValue bv_get_global(JSContext *ctx, JSAtom name, bool plain);
#define JS_GetGlobalVar(first, ...) BV_GET_GLOBAL_##first, __VA_ARGS__)
#define BV_GET_GLOBAL_JSContext JS_GetGlobalVar(JSContext
#define BV_GET_GLOBAL_ctx bv_get_global(ctx

/* Renames the engine's function where it is defined. Its method table then uses ours, at the end of this file. */
static JSValue js_function_toString(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv);
#define js_function_toString(...) bv_own_text_to_string(__VA_ARGS__)

#include "../vendor/quickjs-ng/quickjs.c"
#undef js_function_toString
#undef js_bytecode_eval
#undef JS_SetPrototypeInternal
#undef JS_ThrowReferenceErrorNotDefined
#undef JS_GetGlobalVar
#undef JS_AddIntrinsicWeakRef
#undef js_malloc_rt
#undef js_calloc_rt
#undef js_realloc_rt

static JSValue bv_not_defined(JSContext *ctx, JSAtom name) {
    bv_note_undefined(ctx, name);
    return JS_ThrowReferenceErrorNotDefined(ctx, name);
}

/* One for each thread, because a read ends on the thread on which it began. Faster than the Host, and this runs for every read of a global. */
static _Thread_local JSAtom bv_plain_read; /* JS_ATOM_NULL for typeof x */
static _Thread_local bool bv_missing;

static JSValue bv_get_global(JSContext *ctx, JSAtom name, bool plain) {
    /* A getter can read other globals, before and after it says that its own stays missing. */
    JSAtom read_around = bv_plain_read;
    bool missing_around = bv_missing;
    bv_plain_read = plain ? name : JS_ATOM_NULL;
    bv_missing = false;
    JSValue value = JS_GetGlobalVar(ctx, name, plain);
    bool missing = bv_missing;
    bv_plain_read = read_around;
    bv_missing = missing_around;
    if (unlikely(missing) && !JS_IsException(value)) {
        JS_FreeValue(ctx, value);
        return bv_not_defined(ctx, name);
    }
    return value;
}

bool bv_stays_missing(JSAtom name) {
    bool plain = name != JS_ATOM_NULL && name == bv_plain_read;
    bv_missing |= plain;
    return plain;
}

/* Does the step that needs memory first, so that nothing after it can fail. */
static int bv_set_prototype(JSContext *ctx, JSValueConst v, JSValueConst proto, bool throws) {
    if (JS_IsObject(v)) {
        JSObject *p = JS_VALUE_GET_OBJ(v);
        JSObject *next = JS_IsObject(proto) ? JS_VALUE_GET_OBJ(proto) : NULL;
        if (p->extensible && p->shape->proto != next && js_shape_prepare_update(ctx, p, NULL) < 0) {
            return -1;
        }
    }
    return JS_SetPrototypeInternal(ctx, v, proto, throws);
}

/* Makes Array.fromAsync, Iterator.zip or Iterator.zipKeyed. Consumes the arguments. */
static JSValue bv_bytecode_eval(JSContext *ctx, const uint8_t *code, size_t len, int argc, JSValue *argv) {
    bool complete = true;
    for (int i = 0; i < argc; i++) {
        complete = complete && !JS_IsException(argv[i]);
    }
    JSValue result = complete ? JS_ReadObject(ctx, code, len, JS_READ_OBJ_BYTECODE) : JS_EXCEPTION;
    if (!JS_IsException(result)) {
        result = JS_EvalFunction(ctx, result);
    }
    if (!JS_IsException(result)) {
        JSValue make = result;
        result = JS_Call(ctx, make, JS_UNDEFINED, argc, (JSValueConst *)argv);
        JS_FreeValue(ctx, make);
    }
    for (int i = 0; i < argc; i++) {
        JS_FreeValue(ctx, argv[i]);
    }
    if (!JS_IsException(result) && JS_SetPrototype(ctx, result, ctx->function_proto) < 0) {
        JS_FreeValue(ctx, result);
        return JS_EXCEPTION;
    }
    return result;
}

static inline size_t bv_in_use(const JSRuntime *rt) {
    return rt->malloc_state.malloc_size;
}

/* QuickJS-ng compares the limit with the size that is asked for, and then counts the size that the system gave. So one block
 * can go over the limit by its rounding, and nothing fits after it. */
static inline void bv_note_rounding(JSRuntime *rt, size_t before, size_t wanted) {
    const JSMallocState *memory = &rt->malloc_state;
    if (unlikely(memory->malloc_size > memory->malloc_limit - 1) && memory->malloc_size > before) { /* no limit is 0 */
        bv_note_over_limit(rt, memory->malloc_size - memory->malloc_limit, memory->malloc_size - wanted);
    }
}

/* QuickJS seeds Math.random() once per context and has no call to seed it again. */
void bv_set_random_state(JSContext *ctx, uint64_t state) {
    ctx->random_state = state ? state : 1; /* xorshift never leaves 0 */
}

uint64_t bv_random_state(const JSContext *ctx) {
    return ctx->random_state;
}

/*
 * The memory limit does not apply while the parser runs. What it can take beyond the limit depends on
 * the size of the source, which is limited instead. README.md has the numbers.
 */
static JSValue bv_eval(JSContext *ctx, JSValueConst this_obj, const char *input, size_t input_len,
                       const char *filename, int line, int flags, int scope_idx) {
    JSMallocState *memory = &ctx->rt->malloc_state;
    BvLimits *limits = bv_limits(ctx);
    if (input_len > limits->source) {
        return JS_ThrowRangeError(ctx, BV_SOURCE_TOO_LARGE, input_len, limits->source);
    }
    memory->malloc_limit = 0; /* none */
    JSValue code = __JS_EvalInternal(ctx, this_obj, input, input_len, filename, line,
                                     flags | JS_EVAL_FLAG_COMPILE_ONLY, scope_idx);
    if (limits->memory > 0 && memory->malloc_size > limits->memory) {
        limits->passed = true;
        limits->ran_out = true;
        JS_FreeValue(ctx, code);
        code = JS_ThrowOutOfMemory(ctx); /* JavaScript cannot catch this error */
    }
    memory->malloc_limit = limits->memory;
    if (JS_IsException(code) || (flags & JS_EVAL_FLAG_COMPILE_ONLY)) {
        return code;
    }
    JSStackFrame *frame = NULL;
    JSVarRef **outer = NULL;
    if ((flags & JS_EVAL_TYPE_MASK) == JS_EVAL_TYPE_DIRECT) {
        /* eval(...) sees the variables of the function that calls it. */
        frame = ctx->rt->current_stack_frame;
        outer = JS_VALUE_GET_OBJ(frame->cur_func)->u.func.var_refs;
    }
    return JS_EvalFunctionInternal(ctx, code, this_obj, outer, frame);
}

/* A regular expression of ten bytes can need more than 100 KiB. Its compiler does check every
 * allocation, so the memory limit applies to it, also inside the parser. */
static JSValue bv_compile_regexp(JSContext *ctx, JSValueConst pattern, JSValueConst flags) {
    JSMallocState *memory = &ctx->rt->malloc_state;
    size_t limit = memory->malloc_limit;
    memory->malloc_limit = bv_limits(ctx)->memory;
    JSValue code = js_compile_regexp(ctx, pattern, flags);
    memory->malloc_limit = limit;
    return code;
}

void bv_protect_parser(JSContext *ctx) {
    ctx->eval_internal = bv_eval;
    ctx->compile_regexp = bv_compile_regexp;
}

/*
 * When the engine frees an object can depend on earlier frames, and a frame must not. The language
 * does not require an engine to free anything or to call a FinalizationRegistry back. So these never
 * show it: a WeakRef keeps its target, and a registry only remembers its unregister tokens.
 */

/* An object of `class_id` that owns `value`. Consumes `value`. */
static JSValue bv_new_owner(JSContext *ctx, JSValueConst new_target, JSClassID class_id, JSValue value) {
    if (JS_IsException(value)) {
        return value;
    }
    JSValue object = js_create_from_ctor(ctx, new_target, class_id);
    JSValue *owned = JS_IsException(object) ? NULL : js_malloc(ctx, sizeof *owned);
    if (!owned) {
        JS_FreeValue(ctx, value);
        JS_FreeValue(ctx, object);
        return JS_EXCEPTION;
    }
    *owned = value;
    JS_SetOpaqueInternal(object, owned);
    return object;
}

static void bv_free_owned(JSRuntime *rt, JSValueConst object) {
    JSClassID any;
    JSValue *owned = JS_GetAnyOpaque(object, &any);
    if (owned) {
        JS_FreeValueRT(rt, *owned);
        js_free_rt(rt, owned);
    }
}

static void bv_mark_owned(JSRuntime *rt, JSValueConst object, JS_MarkFunc *mark) {
    JSClassID any;
    JSValue *owned = JS_GetAnyOpaque(object, &any);
    if (owned) {
        JS_MarkValue(rt, *owned, mark);
    }
}

static JSValue bv_new_weak_ref(JSContext *ctx, JSValueConst new_target, int argc, JSValueConst *argv) {
    if (!is_valid_weakref_target(argv[0])) {
        return JS_ThrowTypeError(ctx, "invalid target");
    }
    return bv_new_owner(ctx, new_target, JS_CLASS_WEAK_REF, js_dup(argv[0]));
}

static JSValue bv_deref(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    JSValue *target = JS_GetOpaque2(ctx, this_val, JS_CLASS_WEAK_REF);
    return target ? js_dup(*target) : JS_EXCEPTION;
}

/* The tokens are in a WeakSet, so they can be freed: nobody can ask for one that is gone. */
#define BV_WEAK_SET (MAGIC_WEAK | MAGIC_SET)

static JSValue bv_new_registry(JSContext *ctx, JSValueConst new_target, int argc, JSValueConst *argv) {
    if (check_function(ctx, argv[0])) {
        return JS_EXCEPTION;
    }
    JSValue tokens = js_map_constructor(ctx, JS_UNDEFINED, 0, NULL, BV_WEAK_SET);
    return bv_new_owner(ctx, new_target, JS_CLASS_FINALIZATION_REGISTRY, tokens);
}

static JSValue bv_register(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    JSValue *tokens = JS_GetOpaque2(ctx, this_val, JS_CLASS_FINALIZATION_REGISTRY);
    if (!tokens) {
        return JS_EXCEPTION;
    }
    JSValueConst token = argc > 2 ? argv[2] : JS_UNDEFINED; /* `length` is 2, so it can be missing */
    if (!is_valid_weakref_target(argv[0])) {
        return JS_ThrowTypeError(ctx, "invalid target");
    }
    if (js_same_value(ctx, argv[0], argv[1])) {
        return JS_ThrowTypeError(ctx, "held value cannot be the target");
    }
    if (JS_IsUndefined(token)) {
        return JS_UNDEFINED;
    }
    if (!is_valid_weakref_target(token)) {
        return JS_ThrowTypeError(ctx, "invalid unregister token");
    }
    JSValue added = js_map_set(ctx, *tokens, 1, &token, BV_WEAK_SET);
    JS_FreeValue(ctx, added);
    return JS_IsException(added) ? JS_EXCEPTION : JS_UNDEFINED;
}

static JSValue bv_unregister(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    JSValue *tokens = JS_GetOpaque2(ctx, this_val, JS_CLASS_FINALIZATION_REGISTRY);
    if (!tokens) {
        return JS_EXCEPTION;
    }
    if (!is_valid_weakref_target(argv[0])) {
        return JS_ThrowTypeError(ctx, "invalid unregister token");
    }
    return js_map_delete(ctx, *tokens, 1, argv, BV_WEAK_SET);
}

static int bv_add_weak_class(JSContext *ctx, JSClassID class_id, const char *name, JSCFunction *constructor,
                             const JSCFunctionListEntry *methods, int method_count) {
    const JSClassDef definition = {name, .finalizer = bv_free_owned, .gc_mark = bv_mark_owned};
    if (JS_NewClass(ctx->rt, class_id, &definition) < 0) {
        return -1;
    }
    JSValue made = JS_NewCConstructor(ctx, (int)class_id, name, constructor, 1, JS_CFUNC_constructor, 0,
                                      JS_UNDEFINED, NULL, 0, methods, method_count, 0);
    JS_FreeValue(ctx, made);
    return JS_IsException(made) ? -1 : 0;
}

static int bv_add_weak_classes(JSContext *ctx) {
    static const JSCFunctionListEntry weak_ref[] = {
        JS_CFUNC_DEF("deref", 0, bv_deref),
        JS_PROP_STRING_DEF("[Symbol.toStringTag]", "WeakRef", JS_PROP_CONFIGURABLE),
    };
    static const JSCFunctionListEntry registry[] = {
        JS_CFUNC_DEF("register", 2, bv_register),
        JS_CFUNC_DEF("unregister", 1, bv_unregister),
        JS_PROP_STRING_DEF("[Symbol.toStringTag]", "FinalizationRegistry", JS_PROP_CONFIGURABLE),
    };
    if (bv_add_weak_class(ctx, JS_CLASS_WEAK_REF, "WeakRef", bv_new_weak_ref, weak_ref, countof(weak_ref)) < 0) {
        return -1;
    }
    return bv_add_weak_class(ctx, JS_CLASS_FINALIZATION_REGISTRY, "FinalizationRegistry", bv_new_registry, registry,
                             countof(registry));
}

/*
 * Source text. The engine copies it into each function, and again into the function around it. A cache
 * leaves it out, and fn.toString() would then return something else than without a cache. So a function
 * from a cache has a number in `source_len`, and `source` stays NULL. The number leads to the text in one
 * copy of the bundle that all runtimes share.
 */

static JSFunctionBytecode *bv_code_of(JSValueConst value) {
    return JS_VALUE_GET_TAG(value) == JS_TAG_FUNCTION_BYTECODE ? JS_VALUE_GET_PTR(value) : NULL;
}

uint32_t bv_count_functions(JSValueConst code) {
    JSFunctionBytecode *b = bv_code_of(code);
    uint32_t count = b != NULL;
    for (int i = 0; b && i < b->cpool_count; i++) {
        count += bv_count_functions(b->cpool[i]);
    }
    return count;
}

static const char *bv_find(const char *from, const char *end, const char *text, size_t len) {
    while ((size_t)(end - from) >= len && (from = memchr(from, text[0], (size_t)(end - from) - len + 1))) {
        if (memcmp(from, text, len) == 0) {
            return from;
        }
        from++;
    }
    return NULL;
}

/* `around` is the text of the function around it. Returns the next free place, or NULL. */
static BvFunctionText *bv_find_texts(JSFunctionBytecode *b, const char *source, BvFunctionText around,
                                     uint32_t *from, BvFunctionText *out) {
    BvFunctionText *own = out++;
    *own = (BvFunctionText){0};
    if (b->source && b->source_len > 0) {
        const char *end = source + around.start + around.len;
        size_t len = (size_t)b->source_len;
        /* Functions mostly come in the order of the source. If the same text is there twice, either will do. */
        const char *found = bv_find(source + *from, end, b->source, len);
        if (!found) {
            found = bv_find(source + around.start, end, b->source, len);
        }
        if (!found) {
            return NULL;
        }
        *own = (BvFunctionText){(uint32_t)(found - source), (uint32_t)len};
        *from = own->start;
        around = *own;
    }
    uint32_t inside = around.start;
    for (int i = 0; i < b->cpool_count; i++) {
        JSFunctionBytecode *inner = bv_code_of(b->cpool[i]);
        if (inner && !(out = bv_find_texts(inner, source, around, &inside, out))) {
            return NULL;
        }
    }
    return out;
}

bool bv_find_function_texts(JSValueConst code, const char *source, size_t source_len, BvFunctionText *out) {
    uint32_t from = 0;
    return bv_find_texts(bv_code_of(code), source, (BvFunctionText){0, (uint32_t)source_len}, &from, out) != NULL;
}

static uint32_t bv_number_from(JSFunctionBytecode *b, const BvLoadedTexts *texts, uint32_t at) {
    if (texts->functions[at].len > 0) {
        b->source_len = (int)(texts->first + at);
    }
    at++;
    for (int i = 0; i < b->cpool_count; i++) {
        JSFunctionBytecode *inner = bv_code_of(b->cpool[i]);
        if (inner) {
            at = bv_number_from(inner, texts, at);
        }
    }
    return at;
}

void bv_number_functions(JSValueConst code, const BvLoadedTexts *texts) {
    bv_number_from(bv_code_of(code), texts, 0);
}

static JSValue js_function_toString(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    JSObject *p = JS_IsObject(this_val) ? JS_VALUE_GET_OBJ(this_val) : NULL;
    if (p && js_class_has_bytecode(p->class_id)) {
        const JSFunctionBytecode *b = p->u.func.function_bytecode;
        uint32_t number = (uint32_t)b->source_len;
        if (!b->source && number > 0) {
            const BvLoadedTexts *texts = bv_limits(ctx)->texts;
            while (texts->first > number) {
                texts = texts->next;
            }
            const BvFunctionText *text = &texts->functions[number - texts->first];
            return JS_NewStringLen(ctx, texts->source + text->start, text->len);
        }
    }
    return bv_own_text_to_string(ctx, this_val, argc, argv);
}

uint64_t bv_text_not_held(JSRuntime *rt) {
    uint64_t bytes = 0;
    struct list_head *el;
    list_for_each(el, &rt->gc_obj_list) {
        JSGCObjectHeader *header = list_entry(el, JSGCObjectHeader, link);
        if (JS_GC_TYPE(header) == JS_GC_OBJ_TYPE_FUNCTION_BYTECODE) {
            const JSFunctionBytecode *b = (JSFunctionBytecode *)header;
            bytes += b->source ? 0 : (uint64_t)b->source_len;
        }
    }
    return bytes;
}

/* ---- JSON ---- */

JSValue bv_to_json(JSContext *ctx, JSValueConst value) {
    const JSObject *object = JS_VALUE_GET_OBJ(JS_IsObject(value) ? value : ctx->class_proto[JS_CLASS_BIG_INT]);
    /* A Proxy decides by itself. */
    while (object && object->class_id != JS_CLASS_PROXY) {
        if (object == JS_VALUE_GET_OBJ(ctx->class_proto[JS_CLASS_ARRAY]) ||
            object == JS_VALUE_GET_OBJ(ctx->class_proto[JS_CLASS_OBJECT])) {
            return JS_UNDEFINED;
        }
        JSProperty *property;
        if (find_own_property(&property, (JSObject *)object, JS_ATOM_toJSON)) {
            break;
        }
        object = object->shape->proto;
    }
    JSValue function = object ? JS_GetProperty(ctx, value, JS_ATOM_toJSON) : JS_UNDEFINED;
    if (JS_IsException(function) || JS_IsFunction(ctx, function)) {
        return function;
    }
    JS_FreeValue(ctx, function);
    return JS_UNDEFINED;
}

JSValue bv_unboxed(JSContext *ctx, JSValue value) {
    switch (JS_GetClassID(value)) {
    case JS_CLASS_STRING:
        return JS_ToStringFree(ctx, value);
    case JS_CLASS_NUMBER:
        return JS_ToNumberFree(ctx, value);
    case JS_CLASS_BOOLEAN:
    case JS_CLASS_BIG_INT: {
        JSValue inside = js_dup(JS_VALUE_GET_OBJ(value)->u.object_data);
        JS_FreeValue(ctx, value);
        return inside;
    }
    default:
        return value;
    }
}

int bv_is_array(JSContext *ctx, JSValueConst value) {
    return js_is_array(ctx, value);
}

bool bv_is_raw_json(JSValueConst value) {
    return JS_GetClassID(value) == JS_CLASS_RAWJSON;
}

#include "bv_watch.c"
