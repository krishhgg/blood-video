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
static void *bv_checked(JSRuntime *rt, void *memory, size_t size) {
    if (!memory && size > 0) {
        bv_note_out_of_memory(rt);
    }
    return memory;
}
static void *bv_malloc_rt(JSRuntime *rt, size_t size) {
    return bv_checked(rt, js_malloc_rt(rt, size), size);
}
static void *bv_calloc_rt(JSRuntime *rt, size_t count, size_t size) {
    return bv_checked(rt, js_calloc_rt(rt, count, size), count && size);
}
static void *bv_realloc_rt(JSRuntime *rt, void *old, size_t size) {
    void *memory = js_realloc_rt(rt, old, size);
    /* js_array_constructor makes the block of `length` smaller and does not expect that to fail.
     * The old block is still valid and large enough. */
    if (!memory && size > 0 && old && size <= js_malloc_usable_size_rt(rt, old)) {
        return old;
    }
    return bv_checked(rt, memory, size);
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

#include "../vendor/quickjs-ng/quickjs.c"
#undef js_malloc_rt
#undef js_calloc_rt
#undef js_realloc_rt

/* QuickJS seeds Math.random() once per context and has no call to seed it again. */
void bv_set_random_state(JSContext *ctx, uint64_t state) {
    ctx->random_state = state ? state : 1; /* xorshift never leaves 0 */
}

uint64_t bv_random_state(const JSContext *ctx) {
    return ctx->random_state;
}

/*
 * The parser does not check every allocation: after a failed one it can read past the end of its
 * bytecode buffer. So the memory limit does not apply while it runs. What it can take beyond the
 * limit depends on the size of the source, which is limited instead. README.md has the numbers.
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
