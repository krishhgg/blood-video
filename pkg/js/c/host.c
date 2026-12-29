#if !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif
#include "host.h"

/* The clocks must round alike on every platform. See engine.c. */
#pragma STDC FP_CONTRACT OFF

#include <math.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../vendor/quickjs-ng/quickjs.h"
#include "bv_limits.h"

/* Stack kept free below the JS limit for the C frames that run when it is hit. */
#define STACK_RESERVE (128u * 1024u)
#define MIN_JS_STACK (64u * 1024u)

typedef struct Timer {
    struct Timer *next;
    int32_t id;
    double due_ms;
    double repeat_ms; /* < 0 = once */
    JSValue callback;
    int argc;
    JSValue argv[];
} Timer;

typedef struct Host {
    JSRuntime *rt;
    JSContext *ctx;
    JSValue on_frame;
    JSValue frame_result; /* keeps `view` alive until the next call */
    const uint8_t *view;
    uint8_t *owned;
    size_t output_len;
    BvLimits limits;
    char text[128]; /* an error that must not need memory */
    uint64_t max_stack;
    uint64_t stack_limit;
    uint64_t random_state;
    double epoch_ms;
    double frame_ms;       /* time the caller gave for this frame */
    double elapsed_ms;     /* virtual time, only moves forward; timers use it */
    double frame_start_ms; /* elapsed_ms when this frame started */
    Timer *timers;         /* ordered by due_ms, then by creation */
    int32_t next_timer_id;
} Host;

static Host *host_of(uint64_t handle) {
    return (Host *)(uintptr_t)handle;
}

BvLimits *bv_limits(JSContext *ctx) {
    return &((Host *)JS_GetContextOpaque(ctx))->limits;
}

/* ---- deterministic inputs ---- */

static int seeded_bytes(void *opaque, uint8_t *buf, size_t len) {
    Host *h = opaque;
    for (size_t i = 0; i < len; i++) {
        /* splitmix64 */
        uint64_t z = (h->random_state += UINT64_C(0x9e3779b97f4a7c15));
        z = (z ^ (z >> 30)) * UINT64_C(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)) * UINT64_C(0x94d049bb133111eb);
        buf[i] = (uint8_t)((z ^ (z >> 31)) >> 56);
    }
    return 0;
}

static double now_ms(const Host *h) {
    return h->frame_ms + (h->elapsed_ms - h->frame_start_ms);
}

/* Whole and part milliseconds apart: together they need more digits than a double has. */
static int64_t to_ns(double ms) {
    double whole = floor(ms);
    return (int64_t)whole * 1000000 + (int64_t)((ms - whole) * 1e6 + 0.5);
}

static int64_t epoch_clock(void *opaque) {
    Host *h = opaque;
    return to_ns(h->epoch_ms) + to_ns(now_ms(h));
}

static int64_t frame_clock(void *opaque) {
    return to_ns(now_ms(opaque));
}

/* False for NaN too. */
static bool within(double value, double low, double high) {
    return value >= low && value <= high;
}

static bool good_time(double ms) {
    return within(ms, -BVJS_MAX_TIME_MS, BVJS_MAX_TIME_MS);
}

static int utc_offset(void *opaque, int64_t time) {
    (void)opaque;
    (void)time;
    return 0;
}

/* ---- output ---- */

static void clear_output(Host *h) {
    JS_FreeValue(h->ctx, h->frame_result);
    h->frame_result = JS_UNDEFINED;
    free(h->owned);
    h->owned = NULL;
    h->view = NULL;
    h->output_len = 0;
}

/* Fails with a text that stays valid. Needs no memory, so no error is lost for lack of it. */
static int32_t set_error(Host *h, int32_t code, const char *text) {
    clear_output(h);
    h->view = (const uint8_t *)text;
    h->output_len = strlen(text);
    return code;
}

static int32_t passed_limit(Host *h) {
    return set_error(h, BVJS_OUT_OF_MEMORY, "the code of the bundle takes more memory than memory_limit_bytes");
}

/* Writes "message\nstack" for the pending exception to the output. */
static int32_t take_exception(Host *h) {
    JSContext *ctx = h->ctx;
    if (h->limits.passed) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return passed_limit(h);
    }
    JSValue exc = JS_GetException(ctx);
    JSValue stack_value = JS_UNDEFINED;
    const char *stack = NULL;
    size_t message_len = 0;
    size_t stack_len = 0;
    const char *message = JS_ToCStringLen(ctx, &message_len, exc);
    if (!message) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    if (JS_IsError(exc)) {
        stack_value = JS_GetPropertyStr(ctx, exc, "stack");
        if (JS_IsString(stack_value)) {
            stack = JS_ToCStringLen(ctx, &stack_len, stack_value);
            if (!stack) {
                JS_FreeValue(ctx, JS_GetException(ctx));
            }
        } else if (JS_IsException(stack_value)) {
            JS_FreeValue(ctx, JS_GetException(ctx));
        }
    }
    static const char no_text[] = "exception value could not be converted to a string";
    int32_t code = BVJS_EXCEPTION;
    set_error(h, code, no_text);
    char *text = message ? malloc(message_len + 1 + stack_len) : NULL;
    if (text) {
        memcpy(text, message, message_len);
        text[message_len] = '\n';
        if (stack_len > 0) {
            memcpy(text + message_len + 1, stack, stack_len);
        }
        h->owned = (uint8_t *)text;
        h->view = h->owned;
        h->output_len = stack_len > 0 ? message_len + 1 + stack_len : message_len;
    }
    if (stack) {
        JS_FreeCString(ctx, stack);
    }
    if (message) {
        JS_FreeCString(ctx, message);
    }
    JS_FreeValue(ctx, stack_value);
    JS_FreeValue(ctx, exc);
    return code;
}

/* ---- thread stack ---- */

static uint64_t stack_below_here(void) {
    uintptr_t here = (uintptr_t)__builtin_frame_address(0);
#if defined(__APPLE__)
    uintptr_t top = (uintptr_t)pthread_get_stackaddr_np(pthread_self());
    uintptr_t low = top - pthread_get_stacksize_np(pthread_self());
    return here > low ? here - low : 0;
#else
    /* Reading the main thread's bounds parses /proc/self/maps, so cache per thread. */
    static _Thread_local uintptr_t low;
    if (low == 0) {
        pthread_attr_t attr;
        void *addr = NULL;
        size_t size = 0;
        if (pthread_getattr_np(pthread_self(), &attr) != 0) {
            return 0;
        }
        int rc = pthread_attr_getstack(&attr, &addr, &size);
        pthread_attr_destroy(&attr);
        if (rc != 0) {
            return 0;
        }
        low = (uintptr_t)addr;
    }
    return here > low ? here - low : 0;
#endif
}

/* The caller may be on another thread than last time, so set the JS stack limit
 * from this thread's real stack. Too deep recursion then throws RangeError. */
static void enter(Host *h) {
    uint64_t room = stack_below_here();
    /* On a very small stack, or if its size is not known, half is the best that can be done. */
    uint64_t most = room >= MIN_JS_STACK + STACK_RESERVE ? room - STACK_RESERVE : room / 2;
    uint64_t limit = h->max_stack > MIN_JS_STACK ? h->max_stack : MIN_JS_STACK;
    if (limit > most) {
        limit = most > 0 ? most : MIN_JS_STACK; /* QuickJS takes 0 as "no limit" */
    }
    h->stack_limit = limit;
    JS_UpdateStackTop(h->rt);
    JS_SetMaxStackSize(h->rt, (size_t)limit);
}

/* ---- JS surface ---- */

static JSValue js_on_frame(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    Host *h = JS_GetContextOpaque(ctx);
    if (!JS_IsFunction(ctx, argv[0])) {
        return JS_ThrowTypeError(ctx, "bloodVideo.onFrame needs a function");
    }
    JS_FreeValue(ctx, h->on_frame);
    h->on_frame = JS_DupValue(ctx, argv[0]);
    return JS_UNDEFINED;
}

static void free_timer(JSContext *ctx, Timer *t) {
    JS_FreeValue(ctx, t->callback);
    for (int i = 0; i < t->argc; i++) {
        JS_FreeValue(ctx, t->argv[i]);
    }
    free(t);
}

static void insert_timer(Host *h, Timer *t) {
    Timer **at = &h->timers;
    while (*at && (*at)->due_ms <= t->due_ms) {
        at = &(*at)->next;
    }
    t->next = *at;
    *at = t;
}

/* setTimeout (magic 0) and setInterval (magic 1). Time is virtual: nothing here waits. */
static JSValue js_set_timer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int repeats) {
    (void)this_val;
    Host *h = JS_GetContextOpaque(ctx);
    double delay = 0;
    if (argc < 1 || !JS_IsFunction(ctx, argv[0])) {
        return JS_ThrowTypeError(ctx, "a timer needs a function");
    }
    if (argc > 1 && JS_ToFloat64(ctx, &delay, argv[1]) < 0) {
        return JS_EXCEPTION;
    }
    if (!(delay > 0)) {
        delay = 0;
    }
    if (repeats && delay < 1) {
        delay = 1; /* a zero interval would keep virtual time from advancing */
    }
    int extra = argc > 2 ? argc - 2 : 0;
    Timer *t = malloc(sizeof *t + (size_t)extra * sizeof t->argv[0]);
    if (!t) {
        return JS_ThrowOutOfMemory(ctx);
    }
    t->id = ++h->next_timer_id;
    t->due_ms = h->elapsed_ms + delay;
    t->repeat_ms = repeats ? delay : -1;
    t->callback = JS_DupValue(ctx, argv[0]);
    t->argc = extra;
    for (int i = 0; i < extra; i++) {
        t->argv[i] = JS_DupValue(ctx, argv[2 + i]);
    }
    insert_timer(h, t);
    return JS_NewInt32(ctx, t->id);
}

static JSValue js_clear_timer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    Host *h = JS_GetContextOpaque(ctx);
    int32_t id = 0;
    if (argc < 1 || JS_IsUndefined(argv[0]) || JS_IsNull(argv[0])) {
        return JS_UNDEFINED;
    }
    if (JS_ToInt32(ctx, &id, argv[0]) < 0) {
        return JS_EXCEPTION;
    }
    for (Timer **at = &h->timers; *at; at = &(*at)->next) {
        if ((*at)->id == id) {
            Timer *t = *at;
            *at = t->next;
            free_timer(ctx, t);
            break;
        }
    }
    return JS_UNDEFINED;
}

/* JS_SetPropertyStr would store a value that could not be made. Consumes `value`. */
static int set_property(JSContext *ctx, JSValueConst object, const char *name, JSValue value) {
    if (JS_IsException(object) || JS_IsException(value)) {
        JS_FreeValue(ctx, value);
        return -1;
    }
    return JS_SetPropertyStr(ctx, object, name, value) < 0 ? -1 : 0;
}

static int install_globals(Host *h) {
    JSContext *ctx = h->ctx;
    JSValue api = JS_NewObject(ctx);
    if (JS_IsException(api)) {
        return -1;
    }
    JSValue global = JS_GetGlobalObject(ctx);
    int failed = 0;
    failed |= set_property(ctx, api, "onFrame", JS_NewCFunction(ctx, js_on_frame, "onFrame", 1)) < 0;
    failed |= set_property(ctx, global, "bloodVideo", api) < 0;
    failed |= set_property(ctx, global, "setTimeout",
        JS_NewCFunctionMagic(ctx, js_set_timer, "setTimeout", 2, JS_CFUNC_generic_magic, 0)) < 0;
    failed |= set_property(ctx, global, "setInterval",
        JS_NewCFunctionMagic(ctx, js_set_timer, "setInterval", 2, JS_CFUNC_generic_magic, 1)) < 0;
    failed |= set_property(ctx, global, "clearTimeout",
        JS_NewCFunction(ctx, js_clear_timer, "clearTimeout", 1)) < 0;
    failed |= set_property(ctx, global, "clearInterval",
        JS_NewCFunction(ctx, js_clear_timer, "clearInterval", 1)) < 0;
    JS_FreeValue(ctx, global);
    return failed ? -1 : 0;
}

/* ---- event loop ---- */

/* Runs every queued promise job. On an exception, leaves it pending and returns -1. */
static int run_jobs(Host *h) {
    JSContext *ctx;
    int rc;
    while ((rc = JS_ExecutePendingJob(h->rt, &ctx)) > 0) {
    }
    return rc;
}

/* Runs the first timer. Virtual time jumps to its due time. */
static int run_first_timer(Host *h) {
    JSContext *ctx = h->ctx;
    Timer *t = h->timers;
    h->timers = t->next;
    if (t->due_ms > h->elapsed_ms) {
        h->elapsed_ms = t->due_ms;
    }
    if (t->repeat_ms >= 0) {
        /* Put it back first, so that the callback can clear it. */
        Timer *again = malloc(sizeof *again + (size_t)t->argc * sizeof t->argv[0]);
        if (!again) {
            free_timer(ctx, t);
            JS_ThrowOutOfMemory(ctx);
            return -1;
        }
        *again = *t;
        again->due_ms = h->elapsed_ms + t->repeat_ms;
        again->callback = JS_DupValue(ctx, t->callback);
        for (int i = 0; i < t->argc; i++) {
            again->argv[i] = JS_DupValue(ctx, t->argv[i]);
        }
        insert_timer(h, again);
    }
    JSValue result = JS_Call(ctx, t->callback, JS_UNDEFINED, t->argc, t->argv);
    free_timer(ctx, t);
    if (JS_IsException(result)) {
        return -1;
    }
    JS_FreeValue(ctx, result);
    return 0;
}

/* Runs promise jobs and every timer that is due without moving time. */
static int run_due_work(Host *h) {
    if (run_jobs(h) < 0) {
        return -1;
    }
    while (h->timers && h->timers->due_ms <= h->elapsed_ms) {
        if (run_first_timer(h) < 0 || run_jobs(h) < 0) {
            return -1;
        }
    }
    return 0;
}

/* ---- lifetime ---- */

int32_t bvjs_config_problem(const BvjsConfig *config) {
    return within(config->epoch_ms, -BVJS_MAX_EPOCH_MS, BVJS_MAX_EPOCH_MS) ? 0 : BVJS_BAD_EPOCH;
}

uint64_t bvjs_open(const BvjsConfig *config) {
    if (bvjs_config_problem(config) != 0) {
        return 0;
    }
    Host *h = calloc(1, sizeof *h);
    if (!h) {
        return 0;
    }
    h->on_frame = JS_UNDEFINED;
    h->frame_result = JS_UNDEFINED;
    h->max_stack = config->max_stack_bytes;
    h->random_state = config->random_seed;
    h->epoch_ms = config->epoch_ms;
    h->limits.memory = (size_t)config->memory_limit_bytes;
    h->limits.source = (size_t)(config->max_source_bytes > 0 ? config->max_source_bytes : BVJS_MAX_SOURCE);

    JSRuntimeOptions options = {
        .version = JS_RUNTIME_OPTIONS_VERSION,
        .random_bytes = seeded_bytes,
        .random_opaque = h,
        .realtime_clock = epoch_clock,
        .monotonic_clock = frame_clock,
        .timezone_offset = utc_offset,
        .clock_opaque = h,
    };
    h->rt = JS_NewRuntime3(&options);
    if (!h->rt) {
        free(h);
        return 0;
    }
    enter(h);
    if (config->memory_limit_bytes > 0) {
        JS_SetMemoryLimit(h->rt, (size_t)config->memory_limit_bytes);
    }
    h->ctx = JS_NewContext(h->rt);
    if (h->ctx) {
        JS_SetContextOpaque(h->ctx, h);
        bv_protect_parser(h->ctx);
    }
    if (!h->ctx || install_globals(h) != 0) {
        if (h->ctx) {
            JS_FreeContext(h->ctx);
        }
        JS_FreeRuntime(h->rt);
        free(h);
        return 0;
    }
    return (uint64_t)(uintptr_t)h;
}

void bvjs_close(uint64_t handle) {
    Host *h = host_of(handle);
    enter(h);
    clear_output(h);
    while (h->timers) {
        Timer *t = h->timers;
        h->timers = t->next;
        free_timer(h->ctx, t);
    }
    JS_FreeValue(h->ctx, h->on_frame);
    JS_FreeContext(h->ctx);
    JS_FreeRuntime(h->rt);
    free(h);
}

/* ---- loading ---- */

/* The empty string may come as a null pointer, which memcpy does not accept. */
static void copy_bytes(void *to, const uint8_t *from, size_t len) {
    if (len > 0) {
        memcpy(to, from, len);
    }
}

/* Also with a cache, so that a bundle does not depend on having one. */
static int32_t refuse_source(Host *h, size_t len) {
    snprintf(h->text, sizeof h->text, BV_SOURCE_TOO_LARGE, len, h->limits.source);
    return set_error(h, BVJS_BAD_INPUT, h->text);
}

static JSValue eval_source(Host *h, const uint8_t *name, size_t name_len,
                           const uint8_t *source, size_t source_len, int flags) {
    /* JS_Eval needs both strings NUL-terminated. */
    char *text = malloc(name_len + 1 + source_len + 1);
    if (!text) {
        return JS_ThrowOutOfMemory(h->ctx);
    }
    copy_bytes(text, name, name_len);
    text[name_len] = '\0';
    char *body = text + name_len + 1;
    copy_bytes(body, source, source_len);
    body[source_len] = '\0';
    JSValue result = JS_Eval(h->ctx, body, source_len, text, JS_EVAL_TYPE_GLOBAL | flags);
    free(text);
    return result;
}

/* A cache is QuickJS bytecode behind this header: 8 bytes that identify the build,
 * then the hash of the name and source it was made from, the length of the code and
 * its hash. QuickJS trusts bytecode completely. The hashes catch stale and damaged
 * files, not tampering, so only load your own. */
#define CACHE_HEADER 32
#define FNV_START UINT64_C(0xcbf29ce484222325)

static uint64_t fnv1a64(uint64_t hash, const uint8_t *p, size_t n) {
    for (size_t i = 0; i < n; i++) {
        hash = (hash ^ p[i]) * UINT64_C(0x100000001b3);
    }
    return hash;
}

static void put_u64(uint8_t *p, uint64_t v) {
    for (int i = 0; i < 8; i++) {
        p[i] = (uint8_t)(v >> (8 * i));
    }
}

static void cache_header(uint8_t out[CACHE_HEADER], const uint8_t *name, size_t name_len,
                         const uint8_t *source, size_t source_len, const uint8_t *code, size_t len) {
    const uint8_t id[8] = {'B', 'V', 'J', 'S', QJS_VERSION_MAJOR, QJS_VERSION_MINOR,
                           QJS_VERSION_PATCH, sizeof(void *)};
    uint8_t name_end[8];
    put_u64(name_end, name_len);
    memcpy(out, id, sizeof id);
    put_u64(out + 8, fnv1a64(fnv1a64(fnv1a64(FNV_START, name_end, 8), name, name_len), source, source_len));
    put_u64(out + 16, len);
    put_u64(out + 24, fnv1a64(FNV_START, code, len));
}

/* Why the cache cannot be used, or NULL. */
static const char *cache_problem(const uint8_t *cache, size_t cache_len, const uint8_t *name, size_t name_len,
                                 const uint8_t *source, size_t source_len) {
    uint8_t expected[CACHE_HEADER];
    if (cache_len <= CACHE_HEADER) {
        return "too short to be a cache";
    }
    cache_header(expected, name, name_len, source, source_len, cache + CACHE_HEADER, cache_len - CACHE_HEADER);
    if (memcmp(expected, cache, 8) != 0) {
        return "not compiled by this QuickJS-ng version";
    }
    if (memcmp(expected + 8, cache + 8, 8) != 0) {
        return "compiled from another name or source";
    }
    return memcmp(expected, cache, CACHE_HEADER) != 0 ? "length or checksum does not match" : NULL;
}

int32_t bvjs_load(uint64_t handle, const uint8_t *name, size_t name_len, const uint8_t *source, size_t source_len,
                  const uint8_t *cache, size_t cache_len) {
    Host *h = host_of(handle);
    JSContext *ctx = h->ctx;
    enter(h);
    clear_output(h);
    if (h->limits.passed) {
        return passed_limit(h);
    }
    if (source_len > h->limits.source) {
        return refuse_source(h, source_len);
    }
    JSValue result;
    if (cache_len > 0) {
        const char *problem = cache_problem(cache, cache_len, name, name_len, source, source_len);
        if (problem) {
            return set_error(h, BVJS_BAD_CACHE, problem);
        }
        result = JS_ReadObject(ctx, cache + CACHE_HEADER, cache_len - CACHE_HEADER, JS_READ_OBJ_BYTECODE);
        if (!JS_IsException(result)) {
            result = JS_EvalFunction(ctx, result);
        }
    } else {
        result = eval_source(h, name, name_len, source, source_len, 0);
    }
    if (JS_IsException(result)) {
        return take_exception(h);
    }
    JS_FreeValue(ctx, result);
    if (run_due_work(h) < 0) {
        return take_exception(h);
    }
    return h->limits.passed ? passed_limit(h) : BVJS_OK;
}

int32_t bvjs_compile(uint64_t handle, const uint8_t *name, size_t name_len,
                     const uint8_t *source, size_t source_len) {
    Host *h = host_of(handle);
    JSContext *ctx = h->ctx;
    enter(h);
    clear_output(h);
    if (h->limits.passed) {
        return passed_limit(h);
    }
    if (source_len > h->limits.source) {
        return refuse_source(h, source_len);
    }
    JSValue compiled = eval_source(h, name, name_len, source, source_len, JS_EVAL_FLAG_COMPILE_ONLY);
    if (JS_IsException(compiled)) {
        return take_exception(h);
    }
    size_t len = 0;
    uint8_t *code = JS_WriteObject(ctx, &len, compiled, JS_WRITE_OBJ_BYTECODE | JS_WRITE_OBJ_STRIP_SOURCE);
    JS_FreeValue(ctx, compiled);
    /* JS_WriteObject also returns code that lacks what it had no memory for. */
    if (!code || JS_HasException(ctx)) {
        js_free(ctx, code);
        return take_exception(h);
    }
    int32_t rc = BVJS_OUT_OF_MEMORY;
    h->owned = malloc(CACHE_HEADER + len);
    if (h->owned) {
        cache_header(h->owned, name, name_len, source, source_len, code, len);
        memcpy(h->owned + CACHE_HEADER, code, len);
        h->view = h->owned;
        h->output_len = CACHE_HEADER + len;
        rc = BVJS_OK;
    }
    js_free(ctx, code);
    return rc;
}

/* ---- frames ---- */

int32_t bvjs_render(uint64_t handle, uint32_t frame, double time_ms) {
    Host *h = host_of(handle);
    JSContext *ctx = h->ctx;
    enter(h);
    clear_output(h);
    if (h->limits.passed) {
        return passed_limit(h);
    }
    if (!good_time(time_ms)) {
        return set_error(h, BVJS_BAD_INPUT, "the frame's time is not a number of ms within 1e11");
    }
    if (JS_IsUndefined(h->on_frame)) {
        return set_error(h, BVJS_NO_FRAME_HANDLER, "the bundle never called bloodVideo.onFrame");
    }
    h->frame_ms = time_ms;
    h->frame_start_ms = h->elapsed_ms;

    JSValue args[2] = {JS_NewUint32(ctx, frame), JS_NewFloat64(ctx, time_ms)};
    /* The handler may call onFrame again, which would free the running function. */
    JSValue handler = JS_DupValue(ctx, h->on_frame);
    JSValue result = JS_Call(ctx, handler, JS_UNDEFINED, 2, args);
    JS_FreeValue(ctx, handler);
    if (JS_IsException(result)) {
        return take_exception(h);
    }
    if (JS_GetTypedArrayType(result) != JS_TYPED_ARRAY_UINT8) {
        JS_FreeValue(ctx, result);
        return set_error(h, BVJS_BAD_FRAME_RESULT, "the frame handler must return a Uint8Array");
    }
    if (run_due_work(h) < 0) {
        JS_FreeValue(ctx, result);
        return take_exception(h);
    }
    /* Without memory for the error itself, JavaScript can catch what is thrown instead. */
    if (h->limits.passed) {
        JS_FreeValue(ctx, result);
        return passed_limit(h);
    }
    size_t len = 0;
    const uint8_t *bytes = JS_GetUint8Array(ctx, &len, result);
    if (!bytes && JS_HasException(ctx)) {
        JS_FreeValue(ctx, result);
        return take_exception(h);
    }
    h->frame_result = result;
    h->view = bytes;
    h->output_len = len;
    return BVJS_OK;
}

uint64_t bvjs_output_len(uint64_t handle) {
    return host_of(handle)->output_len;
}

uint64_t bvjs_output_read(uint64_t handle, uint8_t *out, size_t out_len) {
    Host *h = host_of(handle);
    size_t n = out_len < h->output_len ? out_len : h->output_len;
    if (n > 0) {
        memcpy(out, h->view, n);
    }
    return n;
}

void bvjs_stats(uint64_t handle, BvjsStats *out) {
    Host *h = host_of(handle);
    JSMemoryUsage usage;
    JS_ComputeMemoryUsage(h->rt, &usage);
    out->heap_used_bytes = (uint64_t)usage.memory_used_size;
    out->heap_allocated_bytes = (uint64_t)usage.malloc_size;
    out->object_count = (uint64_t)usage.obj_count;
    out->stack_limit_bytes = h->stack_limit;
}
