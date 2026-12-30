#if !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif
#include "desk.h"
#include "host.h"

/* The clocks must round alike on every platform. See engine.c. */
#pragma STDC FP_CONTRACT OFF

#if defined(__GLIBC__)
#include <malloc.h>
#endif
#include <math.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "../vendor/quickjs-ng/quickjs.h"
#include "bv_limits.h"
#include "bv_test.h"
#include "bv_watch.h"
#include "scene_writer.h"

/* Stack kept free below the JS limit for the C frames that run when it is hit. */
#define STACK_RESERVE (128u * 1024u)
#define MIN_JS_STACK (64u * 1024u)
/* Timers that may wait at once, and that may run in a row while virtual time stands still. */
#define MAX_TIMERS 10000
/* Different names that bloodVideo.takeUndefinedNames() can return at once. */
#define MAX_NAMES 256

typedef struct Timer {
    struct Timer *next;
    int64_t id;
    double due_ms;
    double repeat_ms; /* < 0 = once */
    JSValue callback;
    int argc;
    JSValue argv[];
} Timer;

typedef struct Rejection {
    struct Rejection *next;
    JSValue promise;
    JSValue reason;
} Rejection;

/* A turn is one load, frame or list of compositions. Nothing that the host keeps
 * passes from one turn to the next, so a turn cannot depend on earlier ones. */
typedef struct Host {
    JSRuntime *rt;
    JSContext *ctx;
    JSValue on_frame;
    JSValue project; /* the object given to bloodVideo.connect */
    JSClassID scene_writer;
    JSValue on_failed_load;
    JSValue load_error; /* what the bundle threw, for on_failed_load */
    JSValue frame_result; /* keeps `view` alive until the next call */
    const uint8_t *view;
    uint8_t *owned;
    size_t output_len;
    BvLimits limits;
    size_t gc_threshold; /* to go back to after limits.ran_out */
    JSAtom undefined_names[MAX_NAMES]; /* that code used and nobody defined, in the order of their first use */
    int undefined_count;
    bool more_undefined; /* than MAX_NAMES, since the list was last taken */
    bool names_taken; /* once, so the names from loading are gone */
    BvWatch *watch; /* the built-in objects as they were after loading */
    char text[128]; /* an error that must not need memory */
    /* These three are from QuickJS, so memory_limit_bytes covers them. */
    char *compositions; /* JSON, which `view` shows */
    char *diagnostics;  /* JSON from the last evaluate */
    size_t diagnostics_len;
    char *details;      /* JSON { made, fonts, stack } from the last evaluate */
    size_t details_len;
    uint64_t max_stack;
    uint64_t stack_limit;
    uint64_t random_state;
    double epoch_ms;
    double frame_ms;   /* time the caller gave for this turn */
    double elapsed_ms; /* virtual time since the turn started; timers use it */
    Timer *timers;     /* ordered by due_ms, then by creation */
    int timer_count;
    int timers_in_a_row; /* run since virtual time last moved */
    int64_t next_timer_id;
    Rejection *rejections; /* rejected promises nobody handles yet, oldest first */
    double wait_limit_ms;
    double run_limit_ms;
    int64_t run_deadline_ns; /* 0 = none */
    bool ran_too_long;
    bool timers_spin;
    bool compiled; /* so the parser has used memory */
    bool failed; /* a turn failed, so the project's state is unknown */
    uint64_t time; /* BVJS_TIME_* */
    bool only_fixed;
    bool uses_time;
    BvDesk *desk; /* NULL if sizes are not answered */
    bool load_began; /* so it is too late for bvjs_set_input_props and bvjs_set_metadata */
    bool loading; /* so an error is kept for on_failed_load */
    bool may_explain; /* the load failed in a way after which on_failed_load can run, and it has not run yet */
    uint64_t seed;
    uint64_t random_before; /* Math.random() state when this turn started */
    uint64_t used_inputs;
    uint8_t *log;
    size_t log_len;
    size_t log_cap;
    bool log_full;
} Host;

/* engine.c */
void bv_set_random_state(JSContext *ctx, uint64_t state);
uint64_t bv_random_state(const JSContext *ctx);

static Host *host_of(uint64_t handle) {
    return (Host *)(uintptr_t)handle;
}

BvLimits *bv_limits(JSContext *ctx) {
    return &((Host *)JS_GetContextOpaque(ctx))->limits;
}

void bv_note_out_of_memory(JSRuntime *rt) {
    Host *h = JS_GetRuntimeOpaque(rt);
    if (h && !h->limits.ran_out) { /* NULL while the runtime is made */
        h->limits.ran_out = true;
        /* The call fails anyway, so no garbage is collected until it is over. */
        h->gc_threshold = JS_GetGCThreshold(rt);
        JS_SetGCThreshold(rt, SIZE_MAX);
    }
}

void bv_note_over_limit(JSRuntime *rt, size_t over, size_t rounding) {
    Host *h = JS_GetRuntimeOpaque(rt); /* there before there is a limit */
    if (over > h->limits.over) {
        h->limits.over = over;
        h->limits.rounding = rounding;
    }
}

void bv_note_undefined(JSContext *ctx, JSAtom name) {
    Host *h = JS_GetContextOpaque(ctx);
    for (int i = 0; i < h->undefined_count; i++) {
        if (h->undefined_names[i] == name) {
            return;
        }
    }
    if (h->undefined_count < MAX_NAMES) {
        h->undefined_names[h->undefined_count++] = JS_DupAtom(ctx, name);
    } else {
        h->more_undefined = true;
    }
}

static void forget_names(Host *h) {
    while (h->undefined_count > 0) {
        JS_FreeAtom(h->ctx, h->undefined_names[--h->undefined_count]);
    }
}

JSClassID bv_scene_writer_class(JSContext *ctx) {
    return ((Host *)JS_GetContextOpaque(ctx))->scene_writer;
}

/* ---- deterministic inputs ---- */

static uint64_t splitmix64(uint64_t *state) {
    uint64_t z = (*state += UINT64_C(0x9e3779b97f4a7c15));
    z = (z ^ (z >> 30)) * UINT64_C(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)) * UINT64_C(0x94d049bb133111eb);
    return z ^ (z >> 31);
}

static int seeded_bytes(void *opaque, uint8_t *buf, size_t len) {
    Host *h = opaque;
    for (size_t i = 0; i < len; i++) {
        buf[i] = (uint8_t)(splitmix64(&h->random_state) >> 56);
    }
    return 0;
}

/* Restarts Math.random() from the seed and `stream` alone. */
static void restart_random(Host *h, uint64_t stream) {
    uint64_t state = h->seed;
    state = splitmix64(&state) + stream;
    bv_set_random_state(h->ctx, splitmix64(&state));
    h->random_before = bv_random_state(h->ctx);
}

static double now_ms(const Host *h) {
    return h->frame_ms + h->elapsed_ms;
}

/* Whole and part milliseconds apart: together they need more digits than a double has. */
static int64_t to_ns(double ms) {
    double whole = floor(ms);
    return (int64_t)whole * 1000000 + (int64_t)((ms - whole) * 1e6 + 0.5);
}

static int64_t epoch_clock(void *opaque) {
    Host *h = opaque;
    h->used_inputs |= BVJS_USED_DATE;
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
    js_free(h->ctx, h->compositions);
    h->compositions = NULL;
    js_free(h->ctx, h->diagnostics);
    h->diagnostics = NULL;
    h->diagnostics_len = 0;
    js_free(h->ctx, h->details);
    h->details = NULL;
    h->details_len = 0;
}

/* Fails with a text that stays valid. Needs no memory, so no error is lost for lack of it. */
static int32_t set_error(Host *h, int32_t code, const char *text) {
    clear_output(h);
    h->view = (const uint8_t *)text;
    h->output_len = strlen(text);
    return code;
}

static int32_t passed_limit(Host *h) {
    return set_error(h, BVJS_OUT_OF_MEMORY, "the bundle takes more memory than memory_limit_bytes");
}

/* JavaScript strings can hold half of a surrogate pair, which QuickJS writes as three
 * bytes that are not UTF-8. Puts U+FFFD there, which has three bytes too. */
static void make_utf8(uint8_t *text, size_t len) {
    for (size_t i = 0; i + 2 < len; i++) {
        if (text[i] == 0xed && text[i + 1] >= 0xa0) {
            memcpy(text + i, "\xef\xbf\xbd", 3);
        }
    }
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
    int32_t code = h->ran_too_long ? BVJS_RUN_LIMIT : h->timers_spin ? BVJS_WAIT_LIMIT : BVJS_EXCEPTION;
    /* Without memory, QuickJS-ng may throw something that came of it, such as "not a function", or nothing. */
    bool no_memory = h->limits.ran_out && code == BVJS_EXCEPTION && (!message || !strstr(message, "out of memory"));
    set_error(h, code, no_memory ? "out of memory" : no_text);
    const char *shown = message;
    if (message && no_memory) {
        shown = "InternalError: out of memory";
        message_len = strlen(shown);
    }
    char *text = message ? malloc(message_len + 1 + stack_len) : NULL;
    if (text) {
        memcpy(text, shown, message_len);
        text[message_len] = '\n';
        if (stack_len > 0) {
            memcpy(text + message_len + 1, stack, stack_len);
        }
        h->owned = (uint8_t *)text;
        h->view = h->owned;
        h->output_len = stack_len > 0 ? message_len + 1 + stack_len : message_len;
        make_utf8(h->owned, h->output_len);
    }
    if (stack) {
        JS_FreeCString(ctx, stack);
    }
    if (message) {
        JS_FreeCString(ctx, message);
    }
    JS_FreeValue(ctx, stack_value);
    if (h->loading && code == BVJS_EXCEPTION && !h->limits.ran_out && !JS_IsUndefined(h->on_failed_load)) {
        h->load_error = exc;
        h->may_explain = true;
    } else {
        JS_FreeValue(ctx, exc);
    }
    return code;
}

/* ---- limits ---- */

static int64_t real_ns(void) {
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return (int64_t)now.tv_sec * 1000000000 + now.tv_nsec;
}

/* QuickJS calls this regularly while it runs JavaScript. */
static int on_interrupt(JSContext *ctx, void *opaque) {
    (void)ctx;
    Host *h = opaque;
    if (h->run_deadline_ns != 0 && real_ns() > h->run_deadline_ns) {
        h->ran_too_long = true;
        return 1;
    }
    return 0;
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
    h->ran_too_long = false;
    h->run_deadline_ns = h->run_limit_ms > 0 ? real_ns() + (int64_t)(h->run_limit_ms * 1e6) : 0;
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

/* bloodVideo.connect({ compositions, evaluate, waitingFor }) */
static JSValue js_connect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    static const char *const names[] = {"compositions", "evaluate", "waitingFor"};
    Host *h = JS_GetContextOpaque(ctx);
    for (size_t i = 0; i < sizeof names / sizeof names[0]; i++) {
        JSValue method = JS_IsObject(argv[0]) ? JS_GetPropertyStr(ctx, argv[0], names[i]) : JS_UNDEFINED;
        if (JS_IsException(method)) {
            return method;
        }
        bool ok = JS_IsFunction(ctx, method);
        JS_FreeValue(ctx, method);
        if (!ok) {
            return JS_ThrowTypeError(ctx, "bloodVideo.connect needs an object with a %s function", names[i]);
        }
    }
    JS_FreeValue(ctx, h->project);
    h->project = JS_DupValue(ctx, argv[0]);
    return JS_UNDEFINED;
}

static void free_timer(JSContext *ctx, Timer *t) {
    JS_FreeValue(ctx, t->callback);
    for (int i = 0; i < t->argc; i++) {
        JS_FreeValue(ctx, t->argv[i]);
    }
    js_free(ctx, t);
}

static void insert_timer(Host *h, Timer *t) {
    Timer **at = &h->timers;
    while (*at && (*at)->due_ms <= t->due_ms) {
        at = &(*at)->next;
    }
    t->next = *at;
    *at = t;
    h->timer_count++;
}

/* Takes the timer that `at` points to out of the queue. */
static Timer *take_timer(Host *h, Timer **at) {
    Timer *t = *at;
    *at = t->next;
    h->timer_count--;
    return t;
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
    if (h->timer_count >= MAX_TIMERS) {
        return JS_ThrowRangeError(ctx, "more than %d timers are waiting", MAX_TIMERS);
    }
    int extra = argc > 2 ? argc - 2 : 0;
    Timer *t = js_malloc(ctx, sizeof *t + (size_t)extra * sizeof t->argv[0]);
    if (!t) {
        return JS_EXCEPTION;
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
    return JS_NewInt64(ctx, t->id);
}

static JSValue js_clear_timer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    Host *h = JS_GetContextOpaque(ctx);
    double id = 0;
    if (argc < 1 || JS_IsUndefined(argv[0]) || JS_IsNull(argv[0])) {
        return JS_UNDEFINED;
    }
    if (JS_ToFloat64(ctx, &id, argv[0]) < 0) {
        return JS_EXCEPTION;
    }
    for (Timer **at = &h->timers; *at; at = &(*at)->next) {
        if ((double)(*at)->id == id) {
            free_timer(ctx, take_timer(h, at));
            break;
        }
    }
    return JS_UNDEFINED;
}

/* ---- console ---- */

#define MAX_LOG (1u << 20)

/* Returns -1 if there is no memory. The log itself never grows past MAX_LOG and is not
 * part of the runtime's memory limit. */
static int push_log(Host *h, uint8_t level, const char *text, size_t len) {
    if (len > MAX_LOG || h->log_len + len + 5 > MAX_LOG) {
        static const char dropped[] = "console output passed 1 MiB; the rest is dropped";
        h->log_full = true;
        level = 2;
        text = dropped;
        len = sizeof dropped - 1;
    }
    size_t need = h->log_len + 5 + len;
    if (need > h->log_cap) {
        size_t cap = need * 2;
        uint8_t *bigger = realloc(h->log, cap);
        if (!bigger) {
            return -1;
        }
        h->log = bigger;
        h->log_cap = cap;
    }
    uint8_t *p = h->log + h->log_len;
    p[0] = level;
    for (int i = 0; i < 4; i++) {
        p[1 + i] = (uint8_t)(len >> (8 * i));
    }
    if (len > 0) {
        memcpy(p + 5, text, len);
        make_utf8(p + 5, len);
    }
    h->log_len = need;
    return 0;
}

/* Frees both values. */
static JSValue join_lines(JSContext *ctx, JSValue head, JSValue tail) {
    JSValue out = JS_EXCEPTION;
    const char *a = JS_ToCString(ctx, head);
    const char *b = a ? JS_ToCString(ctx, tail) : NULL;
    if (b) {
        size_t a_len = strlen(a);
        size_t b_len = strlen(b);
        char *text = js_malloc(ctx, a_len + 1 + b_len);
        if (text) {
            memcpy(text, a, a_len);
            text[a_len] = '\n';
            memcpy(text + a_len + 1, b, b_len);
            out = JS_NewStringLen(ctx, text, a_len + 1 + b_len);
            js_free(ctx, text);
        }
        JS_FreeCString(ctx, b);
    }
    if (a) {
        JS_FreeCString(ctx, a);
    }
    JS_FreeValue(ctx, head);
    JS_FreeValue(ctx, tail);
    return out;
}

static bool is_type_error(JSContext *ctx, JSValueConst value) {
    JSValue name = JS_IsError(value) ? JS_GetPropertyStr(ctx, value, "name") : JS_UNDEFINED;
    const char *text = JS_IsString(name) ? JS_ToCString(ctx, name) : NULL;
    bool same = text && strcmp(text, "TypeError") == 0;
    if (text) {
        JS_FreeCString(ctx, text);
    }
    JS_FreeValue(ctx, name);
    if (JS_HasException(ctx)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    return same;
}

/* Text of one console argument: errors with their stack, plain objects as JSON. */
static JSValue console_text(JSContext *ctx, JSValueConst value) {
    if (JS_IsError(value)) {
        JSValue stack = JS_GetPropertyStr(ctx, value, "stack");
        if (JS_IsException(stack)) {
            return stack;
        }
        JSValue head = JS_ToString(ctx, value);
        if (JS_IsString(stack) && JS_IsString(head)) {
            return join_lines(ctx, head, stack);
        }
        JS_FreeValue(ctx, stack);
        return head;
    }
    if (JS_IsObject(value) && !JS_IsFunction(ctx, value)) {
        JSValue json = JS_JSONStringify(ctx, value, JS_UNDEFINED, JS_UNDEFINED);
        if (JS_IsString(json)) {
            return json;
        }
        if (JS_IsException(json)) {
            /* A cycle or a BigInt is a TypeError: fall back to String(value). Anything else, such as
             * the end of the run limit or of the memory, must reach the caller. */
            JSValue error = JS_GetException(ctx);
            if (!is_type_error(ctx, error)) {
                return JS_Throw(ctx, error);
            }
            JS_FreeValue(ctx, error);
        }
        JS_FreeValue(ctx, json);
    }
    if (JS_IsSymbol(value)) {
        return JS_NewString(ctx, "[symbol]");
    }
    return JS_ToString(ctx, value);
}

static JSValue js_console(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int level) {
    (void)this_val;
    Host *h = JS_GetContextOpaque(ctx);
    char *line = NULL;
    size_t line_len = 0;
    for (int i = 0; i < argc && !h->log_full; i++) {
        JSValue value = console_text(ctx, argv[i]);
        size_t len = 0;
        const char *text = JS_IsException(value) ? NULL : JS_ToCStringLen(ctx, &len, value);
        JS_FreeValue(ctx, value);
        if (!text) {
            js_free(ctx, line);
            return JS_EXCEPTION;
        }
        if (len > MAX_LOG || line_len + len + 1 > MAX_LOG) {
            JS_FreeCString(ctx, text);
            line_len = MAX_LOG + 1; /* push_log says that it is dropped */
            break;
        }
        char *longer = js_realloc(ctx, line, line_len + len + 1);
        if (!longer) {
            JS_FreeCString(ctx, text);
            js_free(ctx, line);
            return JS_EXCEPTION;
        }
        line = longer;
        if (i > 0) {
            line[line_len++] = ' ';
        }
        memcpy(line + line_len, text, len);
        line_len += len;
        JS_FreeCString(ctx, text);
    }
    int rc = h->log_full ? 0 : push_log(h, (uint8_t)level, line, line_len);
    js_free(ctx, line);
    return rc < 0 ? JS_ThrowOutOfMemory(ctx) : JS_UNDEFINED;
}

/* ---- globals ---- */

/* Always makes an own property. JS_SetPropertyStr would call a setter that a project put on Object.prototype, and would
 * store a value that could not be made. Consumes `value`. */
static int set_property(JSContext *ctx, JSValueConst object, const char *name, JSValue value) {
    if (JS_IsException(object) || JS_IsException(value)) {
        JS_FreeValue(ctx, value);
        return -1;
    }
    return JS_DefinePropertyValueStr(ctx, object, name, value, JS_PROP_C_W_E) < 0 ? -1 : 0;
}

static int install_console(JSContext *ctx, JSValueConst global) {
    static const struct { const char *name; int level; } methods[] = {
        {"debug", 0}, {"log", 0}, {"info", 0}, {"warn", 1}, {"error", 2},
    };
    JSValue console = JS_NewObject(ctx);
    for (size_t i = 0; i < sizeof methods / sizeof methods[0]; i++) {
        JSValue fn = JS_NewCFunctionMagic(ctx, js_console, methods[i].name, 0, JS_CFUNC_generic_magic, methods[i].level);
        if (set_property(ctx, console, methods[i].name, fn) < 0) {
            JS_FreeValue(ctx, console);
            return -1;
        }
    }
    return set_property(ctx, global, "console", console);
}

/* Many packages read process.env.NODE_ENV while they load. Without `versions`, because the writing
 * API would take the engine for Node. */
static int install_process(JSContext *ctx, JSValueConst global) {
    JSValue process = JS_NewObject(ctx);
    JSValue env = JS_NewObject(ctx);
    if (set_property(ctx, env, "NODE_ENV", JS_NewString(ctx, "production")) < 0) {
        JS_FreeValue(ctx, env);
        JS_FreeValue(ctx, process);
        return -1;
    }
    if (set_property(ctx, process, "env", env) < 0) {
        JS_FreeValue(ctx, process);
        return -1;
    }
    return set_property(ctx, global, "process", process);
}

/* Takes the built-in objects as they are now for right. -1 with an exception, and then the runtime must not be used again. */
static int accept_builtins(Host *h) {
    if (bv_watch_accept(h->ctx, h->watch) == 0) {
        return 0;
    }
    h->limits.passed = true;
    if (!JS_HasException(h->ctx)) {
        JS_ThrowOutOfMemory(h->ctx);
    }
    return -1;
}

static JSValue js_on_failed_load(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    Host *h = JS_GetContextOpaque(ctx);
    if (!JS_IsFunction(ctx, argv[0])) {
        return JS_ThrowTypeError(ctx, "bloodVideo.onFailedLoad needs a function");
    }
    JS_FreeValue(ctx, h->on_failed_load);
    h->on_failed_load = JS_DupValue(ctx, argv[0]);
    return JS_UNDEFINED;
}

/* bloodVideo.loaded(), for a bundle that goes on loading after bvjs_load. */
static JSValue js_loaded(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    (void)argv;
    return accept_builtins(JS_GetContextOpaque(ctx)) < 0 ? JS_EXCEPTION : JS_UNDEFINED;
}

static bool may_wait(void *opaque) {
    Host *h = opaque;
    return on_interrupt(h->ctx, h) == 0;
}

static const char *const ASK_NAMES[] = {
    [BVJS_ABOUT_SIZES] = "sizes",           [BVJS_ABOUT_VISIBLE_PART] = "visiblePart", [BVJS_ABOUT_COMPUTED] = "computed",
    [BVJS_ABOUT_SOUND_LENGTH] = "soundLength", [BVJS_ABOUT_FETCH] = "fetch",           [BVJS_ABOUT_BODY] = "body",
    [BVJS_ABOUT_SOUND_RANGE] = "soundRange", [BVJS_ABOUT_SOUND_SAMPLES] = "soundSamples",
    [BVJS_ABOUT_RULE] = "rule",
};

/* The questions whose answer depends on no frame, no element and no other computer. A new question is not one of them until it is put here. */
static const bool IS_FIXED[sizeof ASK_NAMES / sizeof *ASK_NAMES] = {
    [BVJS_ABOUT_SOUND_LENGTH] = true, [BVJS_ABOUT_SOUND_RANGE] = true, [BVJS_ABOUT_SOUND_SAMPLES] = true,
};

/* A text of a question, which JS_FreeCString must free, or NULL with an exception. */
static const char *text_of(JSContext *ctx, JSValueConst value, const char *name, const char *what, const uint8_t **text, size_t *len) {
    if (!JS_IsString(value)) {
        JS_ThrowTypeError(ctx, "bloodVideo.%s needs %s", name, what);
        return NULL;
    }
    const char *made = JS_ToCStringLen(ctx, len, value);
    *text = (const uint8_t *)made;
    return made;
}

/* A whole number from 0 to `most`. False with an exception if it is none. */
static bool whole_number(JSContext *ctx, JSValueConst value, uint64_t most, const char *name, const char *what, uint64_t *number) {
    double given = -1;
    if (JS_IsNumber(value)) {
        JS_ToFloat64(ctx, &given, value);
    }
    if (!(given >= 0 && given <= (double)most) || given != (double)(uint64_t)given) {
        JS_ThrowTypeError(ctx, "bloodVideo.%s needs %s", name, what);
        return false;
    }
    *number = (uint64_t)given;
    return true;
}

/* The first three arguments of a question about an element. False with an exception if one is wrong. */
static bool read_element(JSContext *ctx, JSValueConst *argv, const char *name, BvQuestion *question) {
    if (!JS_IsNull(argv[0])) {
        if (JS_GetTypedArrayType(argv[0]) != JS_TYPED_ARRAY_UINT8) {
            JS_ThrowTypeError(ctx, "bloodVideo.%s needs a Uint8Array or null", name);
            return false;
        }
        question->ops = JS_GetUint8Array(ctx, &question->ops_len, argv[0]);
        if (!question->ops) {
            if (!JS_HasException(ctx)) {
                JS_ThrowTypeError(ctx, "bloodVideo.%s got an empty message", name);
            }
            return false;
        }
    }
    if (!JS_IsNumber(argv[1]) || !JS_IsString(argv[2])) {
        JS_ThrowTypeError(ctx, "bloodVideo.%s needs the number of a node and the fonts as text", name);
        return false;
    }
    JS_ToUint32(ctx, &question->node, argv[1]);
    return true;
}

/* Turns bytes into UTF-8 as browsers do: without a BOM at the start, and with U+FFFD for each wrong part, see
 * https://encoding.spec.whatwg.org/#utf-8-decoder. QuickJS puts one for each wrong byte. Returns the length, and writes only if `to` is given. */
static size_t web_text(const uint8_t *from, size_t len, uint8_t *to) {
    size_t made = 0;
    size_t at = len >= 3 && memcmp(from, "\xef\xbb\xbf", 3) == 0 ? 3 : 0;
    while (at < len) {
        uint8_t first = from[at];
        int missing = first < 0x80 ? 0 : first < 0xc2 ? -1 : first < 0xe0 ? 1 : first < 0xf0 ? 2 : first < 0xf5 ? 3 : -1;
        uint8_t least = first == 0xe0 ? 0xa0 : first == 0xf0 ? 0x90 : 0x80, most = first == 0xed ? 0x9f : first == 0xf4 ? 0x8f : 0xbf;
        size_t size = 1;
        for (; missing > 0 && at + size < len && from[at + size] >= least && from[at + size] <= most; size++, missing--) {
            least = 0x80;
            most = 0xbf;
        }
        const uint8_t *part = missing == 0 ? from + at : (const uint8_t *)"\xef\xbf\xbd";
        size_t part_len = missing == 0 ? size : 3;
        if (to) {
            memcpy(to + made, part, part_len);
        }
        made += part_len;
        at += size;
    }
    return made;
}

static JSValue new_web_text(JSContext *ctx, const uint8_t *bytes, size_t len) {
    size_t made_len = web_text(bytes, len, NULL);
    uint8_t *made = js_malloc(ctx, made_len + 1);
    if (!made) {
        return JS_EXCEPTION;
    }
    web_text(bytes, len, made);
    JSValue text = JS_NewStringLen(ctx, (const char *)made, made_len);
    js_free(ctx, made);
    return text;
}

/* Asks the thread at the desk and waits:
 * - bloodVideo.sizes(ops, node, fonts), bloodVideo.visiblePart(ops, node, fonts) and bloodVideo.computed(ops, node, fonts, name). `ops` is a
 *   Uint8Array, or null if nothing has changed since the last question, and `fonts` is text. The others have nothing to do with the
 *   elements, so the operations wait for the next question of this kind or the end of the frame.
 * - bloodVideo.soundLength(asset), bloodVideo.soundRange(asset, channel) and bloodVideo.soundSamples(asset, channel, start, count)
 * - bloodVideo.fetch(requests) and bloodVideo.body(number, asText)
 * - bloodVideo.rule(text)
 * None of it is looked at. Returns the numbers of the answer, its text for `computed`, `fetch` and `rule`, for `body` an ArrayBuffer or a text, and for
 * `soundSamples` an ArrayBuffer. */
static JSValue js_ask(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int about) {
    (void)this_val;
    (void)argc; /* QuickJS fills up to four */
    Host *h = JS_GetContextOpaque(ctx);
    const char *name = ASK_NAMES[about];
    BvQuestion question = {.about = about, .fonts = (const uint8_t *)"[]", .fonts_len = 2};
    const char *fonts = NULL, *asked = NULL;
    uint64_t number = 0, samples = 0;
    /* QuickJS looks at the clock only after many steps, and a loop that asks takes few of them for each question. */
    if (on_interrupt(ctx, h)) {
        return JS_ThrowInternalError(ctx, "interrupted");
    }
    switch (about) {
    case BVJS_ABOUT_SOUND_SAMPLES:
        if (!whole_number(ctx, argv[2], (1ull << 53) - 1, name, "the first sample", &question.start)
            || !whole_number(ctx, argv[3], UINT32_MAX, name, "how many samples", &samples)) {
            return JS_EXCEPTION;
        }
        question.count = (uint32_t)samples;
        /* fall through */
    case BVJS_ABOUT_SOUND_RANGE:
        if (!whole_number(ctx, argv[1], UINT32_MAX, name, "the number of a channel", &number)) {
            return JS_EXCEPTION;
        }
        question.node = (uint32_t)number;
        /* fall through */
    case BVJS_ABOUT_SOUND_LENGTH:
        asked = text_of(ctx, argv[0], name, "the asset as text", &question.name, &question.name_len);
        break;
    case BVJS_ABOUT_FETCH:
        asked = text_of(ctx, argv[0], name, "the requests as text", &question.name, &question.name_len);
        break;
    case BVJS_ABOUT_RULE:
        asked = text_of(ctx, argv[0], name, "the rule as text", &question.name, &question.name_len);
        break;
    case BVJS_ABOUT_BODY:
        if (!whole_number(ctx, argv[0], UINT32_MAX, name, "the number of a body", &number)) {
            return JS_EXCEPTION;
        }
        question.node = (uint32_t)number;
        break;
    default:
        if (!read_element(ctx, argv, name, &question)) {
            return JS_EXCEPTION;
        }
        if (about == BVJS_ABOUT_COMPUTED) {
            asked = text_of(ctx, argv[3], name, "the name of a property", &question.name, &question.name_len);
            if (!asked) {
                return JS_EXCEPTION;
            }
        }
        fonts = JS_ToCStringLen(ctx, &question.fonts_len, argv[2]);
        question.fonts = (const uint8_t *)fonts;
    }
    if (JS_HasException(ctx)) {
        JS_FreeCString(ctx, asked);
        return JS_EXCEPTION;
    }
    double numbers[BVJS_MAX_NUMBERS];
    size_t count = 0;
    char *text = NULL;
    size_t text_len = 0;
    /* Loading from the web has a limit of its own, and it is not the script that takes this time. */
    const int64_t deadline = h->run_deadline_ns, began = real_ns();
    if (about == BVJS_ABOUT_FETCH) {
        h->run_deadline_ns = 0;
    }
    BvReply reply = bv_desk_ask(h->desk, &question, may_wait, h, numbers, &count, &text, &text_len);
    if (about == BVJS_ABOUT_FETCH && deadline != 0) {
        h->run_deadline_ns = deadline + (real_ns() - began);
    }
    JS_FreeCString(ctx, fonts);
    JS_FreeCString(ctx, asked);
    switch (reply) {
    case BV_ANSWERED:
        if (text) {
            const bool is_bytes = about == BVJS_ABOUT_SOUND_SAMPLES || (about == BVJS_ABOUT_BODY && !JS_ToBool(ctx, argv[1]));
            JSValue answer = is_bytes                  ? JS_NewArrayBufferCopy(ctx, (const uint8_t *)text, text_len)
                             : about == BVJS_ABOUT_BODY ? new_web_text(ctx, (const uint8_t *)text, text_len)
                                                        : JS_NewStringLen(ctx, text, text_len);
            free(text);
            return answer;
        }
        break;
    case BV_REFUSED: {
        JSValue error = JS_NewError(ctx);
        JSValue message = text ? JS_NewStringLen(ctx, text, text_len) : JS_NewString(ctx, "the renderer did not say why");
        free(text);
        if (JS_IsException(error) || JS_IsException(message)
            || JS_DefinePropertyValueStr(ctx, error, "message", message, JS_PROP_C_W_E) < 0) {
            JS_FreeValue(ctx, error);
            return JS_EXCEPTION;
        }
        return JS_Throw(ctx, error);
    }
    case BV_NOBODY: /* Ends the call: neither `try` nor a promise catches an InternalError in QuickJS-ng. */
        return JS_ThrowInternalError(ctx, "the renderer has stopped answering questions");
    case BV_TOO_LATE: /* may_wait has noted it, and `finish` reports it */
        return JS_ThrowInternalError(ctx, "interrupted");
    case BV_NO_MEMORY:
        h->limits.ran_out = true;
        return JS_ThrowOutOfMemory(ctx);
    }
    JSValue answer = JS_NewArray(ctx);
    for (size_t i = 0; i < count && !JS_IsException(answer); i++) {
        if (JS_DefinePropertyValueUint32(ctx, answer, (uint32_t)i, JS_NewFloat64(ctx, numbers[i]), JS_PROP_C_W_E) < 0) {
            JS_FreeValue(ctx, answer);
            answer = JS_EXCEPTION;
        }
    }
    return answer;
}

/* bloodVideo.usesTime(), for a bundle whose project has asked for the time or for something that runs by it. */
static JSValue js_uses_time(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    (void)argv;
    ((Host *)JS_GetContextOpaque(ctx))->uses_time = true;
    return JS_UNDEFINED;
}

/* bloodVideo.takeUndefinedNames(), an array of strings. Its `more` says whether names are missing. */
static JSValue js_take_names(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    (void)argc;
    (void)argv;
    Host *h = JS_GetContextOpaque(ctx);
    JSValue names = JS_NewArray(ctx);
    for (int i = 0; i < h->undefined_count && !JS_IsException(names); i++) {
        JSValue name = JS_AtomToString(ctx, h->undefined_names[i]);
        if (JS_IsException(name) || JS_DefinePropertyValueUint32(ctx, names, (uint32_t)i, name, JS_PROP_C_W_E) < 0) {
            JS_FreeValue(ctx, names);
            names = JS_EXCEPTION;
        }
    }
    if (!JS_IsException(names) && JS_DefinePropertyValueStr(ctx, names, "more", JS_NewBool(ctx, h->more_undefined), JS_PROP_C_W_E) < 0) {
        JS_FreeValue(ctx, names);
        names = JS_EXCEPTION;
    }
    forget_names(h);
    h->more_undefined = false;
    h->names_taken = true;
    return names;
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
    failed |= set_property(ctx, api, "onFailedLoad", JS_NewCFunction(ctx, js_on_failed_load, "onFailedLoad", 1)) < 0;
    failed |= set_property(ctx, api, "connect", JS_NewCFunction(ctx, js_connect, "connect", 1)) < 0;
    failed |= set_property(ctx, api, "loaded", JS_NewCFunction(ctx, js_loaded, "loaded", 0)) < 0;
    failed |= set_property(ctx, api, "takeUndefinedNames", JS_NewCFunction(ctx, js_take_names, "takeUndefinedNames", 0)) < 0;
    failed |= set_property(ctx, api, "usesTime", JS_NewCFunction(ctx, js_uses_time, "usesTime", 0)) < 0;
    if (h->time == BVJS_TIME_ASKS || h->time == BVJS_TIME_FOLLOWS_VIDEO) {
        failed |= set_property(ctx, api, "time", JS_NewString(ctx, h->time == BVJS_TIME_ASKS ? "asks" : "video")) < 0;
    }
    if (h->desk) {
        for (int about = 0; about < (int)(sizeof ASK_NAMES / sizeof *ASK_NAMES); about++) {
            if (h->only_fixed && !IS_FIXED[about]) {
                continue;
            }
            const char *name = ASK_NAMES[about];
            failed |= set_property(ctx, api, name, JS_NewCFunctionMagic(ctx, js_ask, name, 4, JS_CFUNC_generic_magic, about)) < 0;
        }
    }
    failed |= bv_add_scene_writer(ctx, api, &h->scene_writer) < 0;
    failed |= set_property(ctx, global, "bloodVideo", api) < 0;
    failed |= set_property(ctx, global, "setTimeout",
        JS_NewCFunctionMagic(ctx, js_set_timer, "setTimeout", 2, JS_CFUNC_generic_magic, 0)) < 0;
    failed |= set_property(ctx, global, "setInterval",
        JS_NewCFunctionMagic(ctx, js_set_timer, "setInterval", 2, JS_CFUNC_generic_magic, 1)) < 0;
    failed |= set_property(ctx, global, "clearTimeout",
        JS_NewCFunction(ctx, js_clear_timer, "clearTimeout", 1)) < 0;
    failed |= set_property(ctx, global, "clearInterval",
        JS_NewCFunction(ctx, js_clear_timer, "clearInterval", 1)) < 0;
    failed |= install_console(ctx, global) < 0;
    failed |= install_process(ctx, global) < 0;
    JS_FreeValue(ctx, global);
    return failed ? -1 : 0;
}

/* ---- event loop ---- */

/* Runs every queued promise job. On an exception, leaves it pending and returns -1. */
static int run_jobs(Host *h) {
    JSContext *ctx;
    int rc;
    for (unsigned n = 1; (rc = JS_ExecutePendingJob(h->rt, &ctx)) > 0; n++) {
        /* Short jobs that queue each other may never reach QuickJS's own check. */
        if (n % 1024 == 0 && on_interrupt(h->ctx, h)) {
            JS_ThrowInternalError(h->ctx, "interrupted");
            return -1;
        }
    }
    return rc;
}

/* Runs the first timer and the promise jobs it leaves. Virtual time jumps to its due time. */
static int run_first_timer(Host *h) {
    JSContext *ctx = h->ctx;
    Timer *t = take_timer(h, &h->timers);
    if (t->due_ms > h->elapsed_ms) {
        h->elapsed_ms = t->due_ms;
        h->timers_in_a_row = 0;
    }
    if (++h->timers_in_a_row > MAX_TIMERS) {
        free_timer(ctx, t);
        h->timers_spin = true;
        JS_ThrowInternalError(ctx, "%d timers ran in a row without any time passing", MAX_TIMERS);
        return -1;
    }
    if (t->repeat_ms >= 0) {
        /* Put it back first, so that the callback can clear it. */
        Timer *again = js_malloc(ctx, sizeof *again + (size_t)t->argc * sizeof t->argv[0]);
        if (!again) {
            free_timer(ctx, t);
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
    return run_jobs(h);
}

/* Runs promise jobs and every timer that is due without moving time. */
static int run_due_work(Host *h) {
    int rc = run_jobs(h);
    while (rc >= 0 && h->timers && h->timers->due_ms <= h->elapsed_ms) {
        rc = run_first_timer(h);
    }
    return rc;
}

static bool one_shot_waits(const Host *h) {
    const Timer *t = h->timers;
    while (t && t->repeat_ms >= 0) {
        t = t->next;
    }
    return t != NULL;
}

/* A frame cannot wait for timers from the load, because then the first frame would differ from the
 * others. So they run now, in virtual time, up to the wait limit. Intervals alone would never end. */
static int run_load_timers(Host *h) {
    int rc = run_due_work(h);
    while (rc >= 0 && one_shot_waits(h) && h->timers->due_ms <= h->wait_limit_ms) {
        rc = run_first_timer(h);
    }
    return rc;
}

/* ---- unhandled rejections ---- */

static void free_rejection(JSContext *ctx, Rejection *r) {
    JS_FreeValue(ctx, r->promise);
    JS_FreeValue(ctx, r->reason);
    js_free(ctx, r);
}

static void forget_rejections(Host *h) {
    while (h->rejections) {
        Rejection *r = h->rejections;
        h->rejections = r->next;
        free_rejection(h->ctx, r);
    }
}

/* QuickJS calls this when a promise is rejected without a handler, and again if one is added later. */
static void on_rejection(JSContext *ctx, JSValueConst promise, JSValueConst reason, bool is_handled, void *opaque) {
    Host *h = opaque;
    Rejection **at = &h->rejections;
    while (*at && !(is_handled && JS_IsStrictEqual(ctx, (*at)->promise, promise))) {
        at = &(*at)->next;
    }
    if (is_handled) {
        if (*at) {
            Rejection *r = *at;
            *at = r->next;
            free_rejection(ctx, r);
        }
        return;
    }
    Rejection *r = js_malloc(ctx, sizeof *r);
    if (!r) {
        JS_FreeValue(ctx, JS_GetException(ctx)); /* limits.ran_out fails the call */
    } else {
        r->next = NULL;
        r->promise = JS_DupValue(ctx, promise);
        r->reason = JS_DupValue(ctx, reason);
        *at = r;
    }
}

/* ---- turns ---- */

/* Reports the pending exception if `rc` is negative, else anything that went wrong without one. */
static int32_t finish(Host *h, int rc) {
    JSContext *ctx = h->ctx;
    if (rc >= 0 && h->ran_too_long) {
        JS_ThrowInternalError(ctx, "interrupted");
        rc = -1;
    }
    if (rc >= 0 && h->rejections) {
        JS_Throw(ctx, JS_DupValue(ctx, h->rejections->reason));
        rc = -1;
    }
    if (rc >= 0 && h->limits.ran_out) { /* QuickJS-ng ignored it, or JavaScript caught what came of it */
        JS_ThrowOutOfMemory(ctx);
        rc = -1;
    }
    return rc < 0 ? take_exception(h) : BVJS_OK;
}

#define LOAD_TURN 0
#define FRAME_TURN(frame) ((uint64_t)(frame) + 1)
#define COMPOSITIONS_TURN ((UINT64_C(1) << 32) + 1)

/* Prepares the host for a call and clears the last output. If an earlier turn failed, refuses the call. */
static int32_t begin_call(Host *h) {
    enter(h);
    clear_output(h);
    if (h->limits.ran_out) {
        h->limits.ran_out = false;
        JS_SetGCThreshold(h->rt, h->gc_threshold);
    }
    return h->failed || h->limits.passed ? set_error(h, BVJS_FAILED, "an earlier call failed") : BVJS_OK;
}

/* Time, Math.random() and timer numbers depend on nothing but the turn. The numbers of two turns
 * differ, so clearing an old timer late cannot hit a new one. */
static void begin_turn(Host *h, uint64_t turn, double time_ms) {
    h->frame_ms = time_ms;
    h->elapsed_ms = 0;
    h->timers_in_a_row = 0;
    h->next_timer_id = (int64_t)(turn << 20);
    if (h->names_taken) {
        forget_names(h);
    }
    restart_random(h, turn);
}

/* Drops what the turn left behind. Returns `rc`. */
static int32_t end_turn(Host *h, int32_t rc) {
    if (bv_random_state(h->ctx) != h->random_before) {
        h->used_inputs |= BVJS_USED_RANDOM;
    }
    if (h->timers && rc == BVJS_OK) {
        h->used_inputs |= BVJS_LEFT_TIMERS;
    }
    while (h->timers) {
        free_timer(h->ctx, take_timer(h, &h->timers));
    }
    forget_rejections(h);
    h->failed = rc != BVJS_OK;
    return rc;
}

/* The empty string may come as a null pointer, which memcpy does not accept. */
static void copy_bytes(void *to, const uint8_t *from, size_t len) {
    if (len > 0) {
        memcpy(to, from, len);
    }
}

/* ---- caches ---- */

/* A compiled bundle, once for the process: this, the functions, the code and the source. It never changes after
 * bvjs_compile, so any number of threads may read it at once. It is there until bvjs_cache_close was called and no
 * runtime that loaded it is left, because fn.toString() reads the source.
 *
 * QuickJS trusts the code completely. So nothing here takes one from outside of this process. */
typedef struct BvCache {
    struct BvCache *next;
    uint64_t id; /* never used again, so a handle that was closed finds nothing */
    size_t users;
    bool closed;
    size_t count;
    size_t code_len;
    size_t source_len;
    BvFunctionText functions[];
} BvCache;

static pthread_mutex_t caches_lock = PTHREAD_MUTEX_INITIALIZER;
static BvCache *all_caches;
static uint64_t newest_cache;

static uint8_t *code_of(BvCache *cache) {
    return (uint8_t *)(cache->functions + cache->count);
}

static char *source_of(BvCache *cache) {
    return (char *)code_of(cache) + cache->code_len;
}

/* Needs the lock. NULL if there is none, or if it was closed. */
static BvCache *find_cache(uint64_t id) {
    BvCache *cache = all_caches;
    while (cache && cache->id != id) {
        cache = cache->next;
    }
    return cache && !cache->closed ? cache : NULL;
}

/* Needs the lock. */
static void release_cache(BvCache *cache) {
    if (--cache->users > 0) {
        return;
    }
    BvCache **at = &all_caches;
    while (*at != cache) {
        at = &(*at)->next;
    }
    *at = cache->next;
    free(cache);
}

/* The caller must drop what it gets. */
static BvCache *use_cache(uint64_t id) {
    pthread_mutex_lock(&caches_lock);
    BvCache *cache = find_cache(id);
    if (cache) {
        cache->users++;
    }
    pthread_mutex_unlock(&caches_lock);
    return cache;
}

static void drop_cache(BvCache *cache) {
    pthread_mutex_lock(&caches_lock);
    release_cache(cache);
    pthread_mutex_unlock(&caches_lock);
}

/* From now on bvjs_cache_close can be called for its number. */
static uint64_t publish_cache(BvCache *cache) {
    pthread_mutex_lock(&caches_lock);
    cache->id = ++newest_cache;
    cache->users = 1;
    cache->next = all_caches;
    all_caches = cache;
    uint64_t id = cache->id;
    pthread_mutex_unlock(&caches_lock);
    return id;
}

void bvjs_cache_close(uint64_t id) {
    pthread_mutex_lock(&caches_lock);
    BvCache *cache = find_cache(id);
    if (cache) {
        cache->closed = true;
        release_cache(cache);
    }
    pthread_mutex_unlock(&caches_lock);
}

uint64_t bvjs_cache_read(uint64_t id, uint8_t *out, size_t out_len) {
    BvCache *cache = use_cache(id);
    if (!cache) {
        return 0;
    }
    size_t len = cache->count * sizeof(BvFunctionText) + cache->code_len + cache->source_len;
    copy_bytes(out, (const uint8_t *)cache->functions, out_len < len ? out_len : len);
    drop_cache(cache);
    return len;
}

static void drop_newest_texts(Host *h) {
    BvLoadedTexts *loaded = h->limits.texts;
    h->limits.texts = loaded->next;
    drop_cache(loaded->cache);
    free(loaded);
}

/* ---- lifetime ---- */

int32_t bvjs_config_problem(const BvjsConfig *config) {
    if (!within(config->epoch_ms, -BVJS_MAX_EPOCH_MS, BVJS_MAX_EPOCH_MS)) {
        return BVJS_BAD_EPOCH;
    }
    if (!within(config->wait_limit_ms, 0, BVJS_MAX_TIME_MS)) {
        return BVJS_BAD_WAIT_LIMIT;
    }
    if (!within(config->run_limit_ms, 0, BVJS_MAX_TIME_MS)) {
        return BVJS_BAD_RUN_LIMIT;
    }
    return 0;
}

static void leave_desk(Host *h) {
    if (h->desk) {
        bv_desk_drop(h->desk);
    }
}

static uint64_t open_host(const BvjsConfig *config, uint64_t desk) {
    if (bvjs_config_problem(config) != 0) {
        return 0;
    }
    Host *h = calloc(1, sizeof *h);
    if (!h) {
        return 0;
    }
    h->on_frame = JS_UNDEFINED;
    h->project = JS_UNDEFINED;
    h->on_failed_load = JS_UNDEFINED;
    h->load_error = JS_UNDEFINED;
    h->frame_result = JS_UNDEFINED;
    h->max_stack = config->max_stack_bytes;
    h->random_state = config->random_seed;
    h->seed = config->random_seed;
    h->wait_limit_ms = config->wait_limit_ms;
    h->run_limit_ms = config->run_limit_ms;
    h->epoch_ms = config->epoch_ms;
    h->time = config->time;
    h->only_fixed = config->only_fixed != 0;
    if (desk != 0) {
        h->desk = bv_desk_use(desk);
        if (!h->desk) {
            free(h);
            return 0;
        }
    }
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
        leave_desk(h);
        free(h);
        return 0;
    }
    JS_SetRuntimeOpaque(h->rt, h);
    enter(h);
    if (config->memory_limit_bytes > 0) {
        JS_SetMemoryLimit(h->rt, (size_t)config->memory_limit_bytes);
    }
    h->ctx = JS_NewContext(h->rt);
    if (h->ctx) {
        JS_SetContextOpaque(h->ctx, h);
        bv_protect_parser(h->ctx);
        h->watch = bv_watch_open(h->ctx); /* before our own globals, which are no built-ins */
    }
    /* QuickJS-ng ignores some failures here, and a built-in such as Array.prototype.with is then missing. */
    if (!h->watch || install_globals(h) != 0 || h->limits.ran_out) {
        if (h->watch) {
            bv_watch_close(h->ctx, h->watch);
        }
        if (h->ctx) {
            JS_FreeContext(h->ctx);
        }
        JS_FreeRuntime(h->rt);
        leave_desk(h);
        free(h);
        return 0;
    }
    JS_SetInterruptHandler(h->rt, on_interrupt, h);
    JS_SetHostPromiseRejectionTracker(h->rt, on_rejection, h);
    begin_turn(h, LOAD_TURN, 0);
    h->used_inputs = 0;
    return (uint64_t)(uintptr_t)h;
}

uint64_t bvjs_open(const BvjsConfig *config) {
    return open_host(config, 0);
}

uint64_t bvjs_open_at(const BvjsConfig *config, uint64_t desk) {
    uint64_t host = bvjs_desk_is_open(desk) ? open_host(config, desk) : 0;
    if (host == 0) {
        bvjs_desk_leave(desk); /* so that nobody waits there */
    }
    return host;
}

int32_t bvjs_uses_time(uint64_t handle) {
    return host_of(handle)->uses_time;
}

void bvjs_close(uint64_t handle) {
    Host *h = host_of(handle);
    enter(h);
    clear_output(h);
    forget_names(h);
    JS_FreeValue(h->ctx, h->on_frame);
    JS_FreeValue(h->ctx, h->project);
    JS_FreeValue(h->ctx, h->on_failed_load);
    JS_FreeValue(h->ctx, h->load_error);
    bv_watch_close(h->ctx, h->watch);
    JS_FreeContext(h->ctx);
    JS_FreeRuntime(h->rt);
    while (h->limits.texts) {
        drop_newest_texts(h);
    }
#if defined(__GLIBC__)
    if (h->compiled) {
        /* The parser needs several times the size of the source, and glibc would keep it for this thread. */
        malloc_trim(0);
    }
#endif
    free(h->log);
    leave_desk(h);
    free(h);
}

/* ---- loading ---- */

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

/* Takes over the caller's use of `cache`, and numbers the functions of its code. */
static JSValue read_cache(Host *h, BvCache *cache) {
    BvLoadedTexts *loaded = malloc(sizeof *loaded);
    if (!loaded) {
        drop_cache(cache);
        return JS_ThrowOutOfMemory(h->ctx);
    }
    const BvLoadedTexts *before = h->limits.texts;
    *loaded = (BvLoadedTexts){
        .next = h->limits.texts, .cache = cache, .source = source_of(cache), .functions = cache->functions,
        .count = (uint32_t)cache->count, .first = before ? before->first + before->count : 1, /* 0 is "no text" */
    };
    h->limits.texts = loaded;
    JSValue result = JS_ReadObject(h->ctx, code_of(cache), cache->code_len, JS_READ_OBJ_BYTECODE);
    if (!JS_IsException(result)) {
        bv_number_functions(result, loaded);
    }
    return result;
}

static int32_t end_load(Host *h, JSValue result) {
    bool failed = JS_IsException(result);
    JS_FreeValue(h->ctx, result);
    int done = failed ? -1 : run_load_timers(h);
    h->loading = true;
    int32_t rc = finish(h, done < 0 ? done : accept_builtins(h));
    h->loading = false;
    return end_turn(h, rc);
}

/* A text for the bundle to read while it loads. */
static int32_t give_text(uint64_t handle, const char *name, const uint8_t *text, size_t len, const char *too_late) {
    Host *h = host_of(handle);
    int32_t rc = begin_call(h);
    if (rc != BVJS_OK) {
        return rc;
    }
    if (h->load_began) {
        return set_error(h, BVJS_BAD_INPUT, too_late);
    }
    JSContext *ctx = h->ctx;
    JSValue global = JS_GetGlobalObject(ctx);
    JSValue api = JS_GetPropertyStr(ctx, global, "bloodVideo"); /* No bundle has run yet, so it is ours. */
    JS_FreeValue(ctx, global);
    int done = set_property(ctx, api, name, JS_NewStringLen(ctx, len > 0 ? (const char *)text : "", len));
    JS_FreeValue(ctx, api);
    return finish(h, done);
}

int32_t bvjs_set_input_props(uint64_t handle, const uint8_t *props, size_t props_len) {
    return give_text(handle, "inputProps", props, props_len, "the input props must be given before the bundle is loaded");
}

int32_t bvjs_set_metadata(uint64_t handle, const uint8_t *metadata, size_t metadata_len) {
    return give_text(handle, "metadata", metadata, metadata_len, "the metadata must be given before the bundle is loaded");
}

int32_t bvjs_load(uint64_t handle, uint64_t id) {
    Host *h = host_of(handle);
    int32_t rc = begin_call(h);
    if (rc != BVJS_OK) {
        return rc;
    }
    BvCache *cache = use_cache(id);
    if (!cache) {
        return set_error(h, BVJS_BAD_CACHE, "the cache was closed");
    }
    h->load_began = true;
    /* max_source_bytes bounds the parser, and nothing is parsed here. */
    begin_turn(h, LOAD_TURN, 0);
    JSValue result = read_cache(h, cache);
    if (!JS_IsException(result)) {
        result = JS_EvalFunction(h->ctx, result);
    }
    return end_load(h, result);
}

int32_t bvjs_load_source(uint64_t handle, const uint8_t *name, size_t name_len, const uint8_t *source, size_t source_len) {
    Host *h = host_of(handle);
    int32_t rc = begin_call(h);
    if (rc != BVJS_OK) {
        return rc;
    }
    if (source_len > h->limits.source) {
        return refuse_source(h, source_len);
    }
    h->load_began = true;
    begin_turn(h, LOAD_TURN, 0);
    return end_load(h, eval_source(h, name, name_len, source, source_len, 0));
}

static int32_t write_cache(Host *h, JSValueConst compiled, const uint8_t *source, size_t source_len, const uint8_t *code,
                           size_t code_len, uint64_t *id) {
    size_t count = bv_count_functions(compiled);
    BvCache *cache = malloc(sizeof *cache + count * sizeof(BvFunctionText) + code_len + source_len);
    if (!cache) {
        return set_error(h, BVJS_OUT_OF_MEMORY, "no memory for the cache");
    }
    *cache = (BvCache){.count = count, .code_len = code_len, .source_len = source_len};
    if (!bv_find_function_texts(compiled, (const char *)source, source_len, cache->functions)) {
        free(cache);
        return set_error(h, BVJS_TEXT_NOT_FOUND, "a function is not in the source");
    }
    memcpy(code_of(cache), code, code_len);
    copy_bytes(source_of(cache), source, source_len);
    *id = publish_cache(cache);
    return BVJS_OK;
}

int32_t bvjs_compile(uint64_t handle, const uint8_t *name, size_t name_len,
                     const uint8_t *source, size_t source_len, uint64_t *id) {
    *id = 0;
    Host *h = host_of(handle);
    JSContext *ctx = h->ctx;
    int32_t rc = begin_call(h);
    if (rc != BVJS_OK) {
        return rc;
    }
    if (source_len > h->limits.source) {
        return refuse_source(h, source_len);
    }
    h->compiled = true;
    JSValue compiled = eval_source(h, name, name_len, source, source_len, JS_EVAL_FLAG_COMPILE_ONLY);
    if (JS_IsException(compiled)) {
        return take_exception(h);
    }
    size_t code_len = 0;
    uint8_t *code = JS_WriteObject(ctx, &code_len, compiled, JS_WRITE_OBJ_BYTECODE | JS_WRITE_OBJ_STRIP_SOURCE);
    /* JS_WriteObject also returns code that lacks what it had no memory for. */
    if (!code || JS_HasException(ctx) || h->limits.ran_out) {
        JS_FreeValue(ctx, compiled);
        js_free(ctx, code);
        if (!JS_HasException(ctx)) {
            JS_ThrowOutOfMemory(ctx);
        }
        return take_exception(h);
    }
    rc = write_cache(h, compiled, source, source_len, code, code_len, id);
    JS_FreeValue(ctx, compiled);
    js_free(ctx, code);
    return rc;
}

/* ---- JSON that a project cannot change ---- */

/* JSON.stringify asks every object for toJSON, also those that inherit it. After `Array.prototype.toJSON = () => []` in a
 * project, the reports of a frame and the fonts it needs would be gone. So this does the same steps without those of the two
 * prototypes that every array and plain object has. */
typedef struct Text {
    char *bytes; /* from QuickJS, so memory_limit_bytes covers it. Freed with js_free. */
    size_t len;
    size_t cap;
} Text;

static bool add_bytes(JSContext *ctx, Text *text, const char *bytes, size_t len) {
    if (text->len + len + 1 > text->cap) {
        size_t cap = (text->len + len + 1) * 2;
        char *longer = bv_resize(JS_GetRuntime(ctx), text->bytes, cap);
        if (!longer) {
            JS_ThrowOutOfMemory(ctx);
            return false;
        }
        text->bytes = longer;
        text->cap = cap;
    }
    memcpy(text->bytes + text->len, bytes, len);
    text->len += len;
    text->bytes[text->len] = '\0';
    return true;
}

/* What JSON.stringify gives. *absent if it gives nothing, as for undefined. */
static bool add_json_of(JSContext *ctx, Text *text, JSValueConst value, bool *absent) {
    JSValue json = JS_JSONStringify(ctx, value, JS_UNDEFINED, JS_UNDEFINED);
    if (JS_IsException(json)) {
        return false;
    }
    *absent = JS_IsUndefined(json);
    if (*absent) {
        return true;
    }
    size_t len;
    const char *bytes = JS_ToCStringLen(ctx, &len, json);
    JS_FreeValue(ctx, json);
    bool added = bytes && add_bytes(ctx, text, bytes, len);
    JS_FreeCString(ctx, bytes);
    return added;
}

#define MAX_JSON_DEPTH 100

/* QuickJS does not look at the time while this file walks through a value. */
static bool may_go_on(JSContext *ctx) {
    if (!on_interrupt(ctx, JS_GetContextOpaque(ctx))) {
        return true;
    }
    JS_ThrowInternalError(ctx, "interrupted");
    return false;
}

/* Where a value is, which its toJSON gets as text. */
typedef struct Place {
    JSAtom name; /* JS_ATOM_NULL in an array, and for the outermost value */
    int64_t index;
} Place;

static const Place OUTERMOST = {JS_ATOM_NULL, -1};

static bool add_json(JSContext *ctx, Text *text, JSValueConst value, Place place, int depth, bool *absent);

static bool add_array(JSContext *ctx, Text *text, JSValueConst array, int depth) {
    int64_t count;
    if (JS_GetLength(ctx, array, &count) < 0 || !add_bytes(ctx, text, "[", 1)) {
        return false;
    }
    for (int64_t i = 0; i < count; i++) {
        JSValue item = JS_GetPropertyInt64(ctx, array, i);
        bool absent = false;
        bool added = !JS_IsException(item) && may_go_on(ctx) && (i == 0 || add_bytes(ctx, text, ",", 1)) &&
                     add_json(ctx, text, item, (Place){JS_ATOM_NULL, i}, depth, &absent) && (!absent || add_bytes(ctx, text, "null", 4));
        JS_FreeValue(ctx, item);
        if (!added) {
            return false;
        }
    }
    return add_bytes(ctx, text, "]", 1);
}

static bool add_property(JSContext *ctx, Text *text, JSValueConst object, JSAtom name, int depth, bool *first) {
    size_t before = text->len;
    JSValue key = JS_AtomToString(ctx, name);
    JSValue value = JS_IsException(key) ? JS_EXCEPTION : JS_GetProperty(ctx, object, name);
    bool absent = false;
    bool added = !JS_IsException(value) && (*first || add_bytes(ctx, text, ",", 1)) &&
                 add_json_of(ctx, text, key, &absent) && add_bytes(ctx, text, ":", 1) &&
                 add_json(ctx, text, value, (Place){name, 0}, depth, &absent);
    JS_FreeValue(ctx, key);
    JS_FreeValue(ctx, value);
    if (added && absent) {
        text->len = before;
    } else {
        *first = false;
    }
    return added;
}

static bool add_object(JSContext *ctx, Text *text, JSValueConst object, int depth) {
    JSPropertyEnum *names;
    uint32_t count;
    if (JS_GetOwnPropertyNames(ctx, &names, &count, object, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) < 0) {
        return false;
    }
    bool first = true;
    bool added = add_bytes(ctx, text, "{", 1);
    for (uint32_t i = 0; i < count && added; i++) {
        added = may_go_on(ctx) && add_property(ctx, text, object, names[i].atom, depth, &first);
    }
    JS_FreePropertyEnum(ctx, names, count);
    return added && add_bytes(ctx, text, "}", 1);
}

static JSValue key_of(JSContext *ctx, Place place) {
    if (place.name != JS_ATOM_NULL) {
        return JS_AtomToString(ctx, place.name);
    }
    if (place.index < 0) {
        return JS_NewString(ctx, "");
    }
    return JS_ToString(ctx, JS_NewInt64(ctx, place.index)); /* a number, so there is nothing to free */
}

/* What stands for `value` in the JSON: the result of its toJSON, or itself. */
static JSValue json_value(JSContext *ctx, JSValueConst value, Place place) {
    JSValue to_json = bv_to_json(ctx, value);
    if (JS_IsException(to_json)) {
        return JS_EXCEPTION;
    }
    if (JS_IsUndefined(to_json)) {
        return bv_unboxed(ctx, JS_DupValue(ctx, value));
    }
    JSValue key = key_of(ctx, place);
    JSValue result = JS_IsException(key) ? JS_EXCEPTION : JS_Call(ctx, to_json, value, 1, (JSValueConst *)&key);
    JS_FreeValue(ctx, key);
    JS_FreeValue(ctx, to_json);
    return JS_IsException(result) ? JS_EXCEPTION : bv_unboxed(ctx, result);
}

/* After toJSON. */
static bool add_value(JSContext *ctx, Text *text, JSValueConst value, int depth, bool *absent) {
    if (JS_IsBigInt(value)) {
        JS_ThrowTypeError(ctx, "a BigInt has no JSON");
        return false;
    }
    if (!JS_IsObject(value) || bv_is_raw_json(value)) {
        return add_json_of(ctx, text, value, absent);
    }
    if (JS_IsFunction(ctx, value)) {
        *absent = true;
        return true;
    }
    if (depth == MAX_JSON_DEPTH) {
        JS_ThrowTypeError(ctx, "a result holds more than %d objects inside each other, or itself", MAX_JSON_DEPTH);
        return false;
    }
    int array = bv_is_array(ctx, value);
    return array >= 0 && (array ? add_array(ctx, text, value, depth + 1) : add_object(ctx, text, value, depth + 1));
}

static bool add_json(JSContext *ctx, Text *text, JSValueConst value, Place place, int depth, bool *absent) {
    *absent = false;
    if (!JS_IsObject(value) && !JS_IsBigInt(value)) {
        return add_json_of(ctx, text, value, absent);
    }
    JSValue result = json_value(ctx, value, place);
    bool added = !JS_IsException(result) && add_value(ctx, text, result, depth, absent);
    JS_FreeValue(ctx, result);
    return added;
}

/* JSON text, which the caller frees with js_free. Consumes `value`. Fails with `otherwise` if it has no JSON. */
static int32_t json_text(Host *h, JSValue value, const char *otherwise, char **out, size_t *len) {
    JSContext *ctx = h->ctx;
    Text text = {0};
    bool absent;
    bool added = add_json(ctx, &text, value, OUTERMOST, 0, &absent);
    JS_FreeValue(ctx, value);
    if (!added || absent) {
        js_free(ctx, text.bytes);
        return added ? set_error(h, BVJS_BAD_FRAME_RESULT, otherwise) : finish(h, -1);
    }
    *out = text.bytes;
    *len = text.len;
    return BVJS_OK;
}

/* The same, but it must be an array. */
static int32_t array_json(Host *h, JSValue value, const char *otherwise, char **out, size_t *len) {
    if (!JS_IsArray(value)) {
        JS_FreeValue(h->ctx, value);
        return set_error(h, BVJS_BAD_FRAME_RESULT, otherwise);
    }
    return json_text(h, value, otherwise, out, len);
}

/* ---- frames ---- */

#define MAX_LABELS 800

/* Fails with `reason` and, for a connected bundle, the labels it says it waits for. */
static int32_t set_waiting_error(Host *h, int32_t code, const char *reason) {
    JSContext *ctx = h->ctx;
    char *text = NULL;
    if (!JS_IsUndefined(h->project)) {
        JSAtom name = JS_NewAtom(ctx, "waitingFor");
        JSValue labels = name == JS_ATOM_NULL ? JS_EXCEPTION : JS_Invoke(ctx, h->project, name, 0, NULL);
        JS_FreeAtom(ctx, name);
        Text list = {0};
        bool absent = false;
        if (!JS_IsException(labels) && add_json(ctx, &list, labels, OUTERMOST, 0, &absent) && !absent) {
            size_t shown = list.len;
            if (shown > MAX_LABELS) {
                shown = MAX_LABELS;
                while (((uint8_t)list.bytes[shown] & 0xc0) == 0x80) {
                    shown--; /* do not cut a character in two */
                }
            }
            size_t size = strlen(reason) + shown + 32;
            text = malloc(size);
            if (text) {
                snprintf(text, size, "%s; waiting for %.*s%s", reason, (int)shown, list.bytes, shown < list.len ? "..." : "");
            }
        } else {
            JS_FreeValue(ctx, JS_GetException(ctx)); /* the wait is the error worth reporting */
        }
        js_free(ctx, list.bytes);
        JS_FreeValue(ctx, labels);
    }
    set_error(h, code, text ? text : reason);
    h->owned = (uint8_t *)text;
    return code;
}

/* Runs jobs and timers until `promise` settles. Nothing sleeps: waiting for a
 * timer moves virtual time to it. */
static int32_t wait_for(Host *h, JSValueConst promise) {
    int rc = run_jobs(h);
    while (rc >= 0 && JS_PromiseState(h->ctx, promise) == JS_PROMISE_PENDING) {
        /* An unhandled rejection explains a wait that can never end. */
        if (!h->timers) {
            return h->rejections || h->limits.ran_out ? finish(h, 0)
                                                      : set_waiting_error(h, BVJS_STALLED, "no timer or promise job is left");
        }
        if (h->timers->due_ms > h->wait_limit_ms) {
            return h->rejections || h->limits.ran_out ? finish(h, 0)
                                                      : set_waiting_error(h, BVJS_WAIT_LIMIT, "the wait limit passed");
        }
        rc = run_first_timer(h);
    }
    return rc < 0 ? finish(h, -1) : BVJS_OK;
}

/* Waits if `*result` is a promise, then runs what is due. Consumes the value and,
 * on BVJS_OK, replaces it with the settled one. */
static int32_t settle(Host *h, JSValue *result) {
    JSContext *ctx = h->ctx;
    if (JS_IsException(*result)) {
        return finish(h, -1);
    }
    if (JS_IsPromise(*result)) {
        JSValue promise = *result;
        int32_t rc = wait_for(h, promise);
        if (rc != BVJS_OK) {
            JS_FreeValue(ctx, promise);
            return rc;
        }
        *result = JS_PromiseResult(ctx, promise);
        bool rejected = JS_PromiseState(ctx, promise) == JS_PROMISE_REJECTED;
        JS_FreeValue(ctx, promise);
        if (rejected) {
            JS_Throw(ctx, *result);
            return finish(h, -1);
        }
    }
    if (run_due_work(h) < 0) {
        JS_FreeValue(ctx, *result);
        return finish(h, -1);
    }
    return BVJS_OK;
}

/* The end of a turn that has read its result. Reading may have run getters or toJSON, so work can
 * be due again. */
static int32_t settle_reading(Host *h) {
    return finish(h, run_due_work(h));
}

/* Makes a Uint8Array the output. Consumes `bytes`. */
static int32_t output_bytes(Host *h, JSValue bytes, const char *otherwise) {
    JSContext *ctx = h->ctx;
    if (JS_GetTypedArrayType(bytes) != JS_TYPED_ARRAY_UINT8) {
        JS_FreeValue(ctx, bytes);
        return set_error(h, BVJS_BAD_FRAME_RESULT, otherwise);
    }
    size_t len = 0;
    const uint8_t *view = JS_GetUint8Array(ctx, &len, bytes);
    if (!view && JS_HasException(ctx)) {
        JS_FreeValue(ctx, bytes);
        return take_exception(h);
    }
    h->frame_result = bytes;
    h->view = view;
    h->output_len = len;
    return BVJS_OK;
}

static int32_t render(Host *h, uint32_t frame, double time_ms) {
    JSContext *ctx = h->ctx;
    JSValue args[2] = {JS_NewUint32(ctx, frame), JS_NewFloat64(ctx, time_ms)};
    /* The handler may call onFrame again, which would free the running function. */
    JSValue handler = JS_DupValue(ctx, h->on_frame);
    JSValue result = JS_Call(ctx, handler, JS_UNDEFINED, 2, args);
    JS_FreeValue(ctx, handler);
    int32_t rc = settle(h, &result);
    if (rc != BVJS_OK) {
        return rc;
    }
    rc = finish(h, 0);
    if (rc != BVJS_OK) {
        JS_FreeValue(ctx, result);
        return rc;
    }
    return output_bytes(h, result, "the frame handler must return a Uint8Array or a promise of one");
}

static int32_t check_time(Host *h, double time_ms) {
    return good_time(time_ms) ? BVJS_OK
                              : set_error(h, BVJS_BAD_INPUT, "the frame's time is not a number of ms within 1e11");
}

int32_t bvjs_render(uint64_t handle, uint32_t frame, double time_ms) {
    Host *h = host_of(handle);
    int32_t rc = begin_call(h);
    if (rc == BVJS_OK) {
        rc = check_time(h, time_ms);
    }
    if (rc != BVJS_OK) {
        return rc;
    }
    if (JS_IsUndefined(h->on_frame)) {
        return set_error(h, BVJS_NO_FRAME_HANDLER, "the bundle never called bloodVideo.onFrame");
    }
    begin_turn(h, FRAME_TURN(frame), time_ms);
    return end_turn(h, render(h, frame, time_ms));
}

/* ---- connected projects ---- */

/* Calls a method of the connected object with one argument, which it consumes. The bundle may connect
 * another object meanwhile. */
static JSValue call_project(Host *h, const char *method, JSValue argument) {
    JSContext *ctx = h->ctx;
    if (JS_IsException(argument)) {
        return argument;
    }
    JSValue project = JS_DupValue(ctx, h->project);
    JSAtom name = JS_NewAtom(ctx, method);
    JSValue result = name == JS_ATOM_NULL ? JS_EXCEPTION : JS_Invoke(ctx, project, name, 1, &argument);
    JS_FreeAtom(ctx, name);
    JS_FreeValue(ctx, project);
    JS_FreeValue(ctx, argument);
    return result;
}

static JSValue parse_json(JSContext *ctx, const uint8_t *json, size_t len, const char *name) {
    /* JS_ParseJSON needs a NUL after the text. */
    char *text = js_malloc(ctx, len + 1);
    if (!text) {
        return JS_EXCEPTION;
    }
    copy_bytes(text, json, len);
    text[len] = '\0';
    JSValue parsed = JS_ParseJSON(ctx, text, len, name);
    js_free(ctx, text);
    return parsed;
}

/* { props }, from JSON text. */
static JSValue new_request(Host *h, const uint8_t *props, size_t props_len) {
    JSContext *ctx = h->ctx;
    JSValue parsed = parse_json(ctx, props, props_len, "<props>");
    JSValue request = JS_IsException(parsed) ? JS_EXCEPTION : JS_NewObject(ctx);
    if (set_property(ctx, request, "props", parsed) < 0) {
        JS_FreeValue(ctx, request);
        return JS_EXCEPTION;
    }
    return request;
}

/* What a request for the list has besides the props. A length of 0 means that it is not there. */
typedef struct Asked {
    const uint8_t *composition;
    size_t composition_len;
    const uint8_t *overrides; /* JSON */
    size_t overrides_len;
} Asked;

/* { props }, with `composition` and `overrides` if they are there. */
static JSValue new_list_request(Host *h, const Asked *asked, const uint8_t *props, size_t props_len) {
    JSContext *ctx = h->ctx;
    JSValue request = new_request(h, props, props_len);
    if (!JS_IsException(request)
        && ((asked->composition_len > 0
             && set_property(ctx, request, "composition", JS_NewStringLen(ctx, (const char *)asked->composition, asked->composition_len)) < 0)
            || (asked->overrides_len > 0
                && set_property(ctx, request, "overrides", parse_json(ctx, asked->overrides, asked->overrides_len, "<overrides>")) < 0))) {
        JS_FreeValue(ctx, request);
        return JS_EXCEPTION;
    }
    return request;
}

static int32_t compositions(Host *h, const Asked *asked, const uint8_t *props, size_t props_len) {
    JSValue result = call_project(h, "compositions", new_list_request(h, asked, props, props_len));
    int32_t rc = settle(h, &result);
    if (rc != BVJS_OK) {
        return rc;
    }
    char *text = NULL;
    size_t len = 0;
    rc = array_json(h, result, "compositions() must return an array that JSON can hold", &text, &len);
    if (rc == BVJS_OK) {
        rc = settle_reading(h);
    }
    if (rc != BVJS_OK) {
        js_free(h->ctx, text);
        return rc;
    }
    h->compositions = text;
    h->view = (const uint8_t *)text;
    h->output_len = len;
    return BVJS_OK;
}

static int32_t load_problems(Host *h) {
    JSValue error = h->load_error;
    h->load_error = JS_UNDEFINED;
    JSValue result = JS_Call(h->ctx, h->on_failed_load, JS_UNDEFINED, 1, &error);
    JS_FreeValue(h->ctx, error);
    if (JS_IsException(result)) {
        return finish(h, -1);
    }
    char *text = NULL;
    size_t len = 0;
    int32_t rc = json_text(h, result, "the handler of a failed load must return something that JSON can hold", &text, &len);
    if (rc == BVJS_OK) {
        rc = finish(h, 0);
    }
    if (rc != BVJS_OK) {
        js_free(h->ctx, text);
        return rc;
    }
    h->compositions = text;
    h->view = (const uint8_t *)text;
    h->output_len = len;
    return BVJS_OK;
}

/* Runs no promise job and no timer, because those would be the project's. */
int32_t bvjs_load_problems(uint64_t handle) {
    Host *h = host_of(handle);
    if (!h->may_explain) {
        clear_output(h);
        return set_error(h, BVJS_FAILED, "there is no failed load that can be asked about");
    }
    h->may_explain = false;
    (void)begin_call(h); /* It refuses, because the load failed. The state for the next lines is ready. */
    begin_turn(h, LOAD_TURN, 0);
    int32_t rc = end_turn(h, load_problems(h));
    h->failed = true;
    return rc;
}

/* The thread that answers waits for this after each of the two calls, however it ended. */
static int32_t tell_desk(Host *h, int32_t rc) {
    if (h->desk) {
        bv_desk_call_ended(h->desk);
    }
    return rc;
}

static int32_t call_compositions(Host *h, const Asked *asked, const uint8_t *props, size_t props_len) {
    int32_t rc = begin_call(h);
    if (rc != BVJS_OK) {
        return rc;
    }
    if (JS_IsUndefined(h->project)) {
        return set_error(h, BVJS_NOT_CONNECTED, "the bundle never called bloodVideo.connect");
    }
    begin_turn(h, COMPOSITIONS_TURN, 0);
    return end_turn(h, compositions(h, asked, props, props_len));
}

int32_t bvjs_compositions(uint64_t handle, const uint8_t *composition, size_t composition_len, const uint8_t *overrides, size_t overrides_len,
                          const uint8_t *props, size_t props_len) {
    const Asked asked = {composition, composition_len, overrides, overrides_len};
    Host *h = host_of(handle);
    return tell_desk(h, call_compositions(h, &asked, props, props_len));
}

/* { composition, frame, props } */
static JSValue new_frame_request(Host *h, const uint8_t *composition, size_t composition_len,
                                 const uint8_t *props, size_t props_len, uint32_t frame) {
    JSContext *ctx = h->ctx;
    JSValue request = new_request(h, props, props_len);
    if (!JS_IsException(request) &&
        (set_property(ctx, request, "frame", JS_NewUint32(ctx, frame)) < 0 ||
         set_property(ctx, request, "composition",
                      JS_NewStringLen(ctx, composition_len > 0 ? (const char *)composition : "", composition_len)) < 0)) {
        JS_FreeValue(ctx, request);
        return JS_EXCEPTION;
    }
    return request;
}

enum { MADE_NO, MADE_YES, MADE_ABSENT, MADE_WRONG };

/* Whether the evaluation itself says that the frame was made. What it inherits does not count, because another version of
 * the writing API does not say it. MADE_ABSENT stands for null too, and MADE_WRONG for all else that is no boolean.
 * -1 with an exception. */
static int read_made(JSContext *ctx, JSValueConst result) {
    JSAtom name = JS_NewAtom(ctx, "made");
    if (name == JS_ATOM_NULL) {
        return -1;
    }
    int found = JS_GetOwnProperty(ctx, NULL, result, name);
    JSValue made = found > 0 ? JS_GetProperty(ctx, result, name) : JS_NULL;
    JS_FreeAtom(ctx, name);
    if (found < 0 || JS_IsException(made)) {
        return -1;
    }
    int answer = JS_IsNull(made) ? MADE_ABSENT : !JS_IsBool(made) ? MADE_WRONG : JS_VALUE_GET_BOOL(made) ? MADE_YES : MADE_NO;
    JS_FreeValue(ctx, made);
    return answer;
}

/* { made, fonts, stack } of an evaluation, where `made` is null if it is absent. */
static JSValue read_details(JSContext *ctx, JSValueConst result, int made) {
    JSValue details = JS_NewObject(ctx);
    if (set_property(ctx, details, "made", made == MADE_ABSENT ? JS_NULL : JS_NewBool(ctx, made == MADE_YES)) < 0 ||
        set_property(ctx, details, "fonts", JS_GetPropertyStr(ctx, result, "fonts")) < 0 ||
        set_property(ctx, details, "stack", JS_GetPropertyStr(ctx, result, "stack")) < 0) {
        JS_FreeValue(ctx, details);
        return JS_EXCEPTION;
    }
    return details;
}

#define MAX_CHANGES 8

static bool add_text_member(JSContext *ctx, Text *json, const char *before, char *text) {
    make_utf8((uint8_t *)text, strlen(text));
    bool absent;
    JSValue value = JS_NewString(ctx, text);
    bool added = !JS_IsException(value) && add_bytes(ctx, json, before, strlen(before)) && add_json_of(ctx, json, value, &absent);
    JS_FreeValue(ctx, value);
    return added;
}

/* Adds an error to the diagnostics for each built-in object that is not as it was after loading. Another runtime, which made
 * other frames before, does not have the change and could give another picture. -1 with an exception. */
static int add_changes(Host *h, char **diagnostics, size_t *len) {
    static const char fix[] = ",\"source\":null,\"fix\":\"Change built-in objects only at the top of a module, before the first frame.\"}";
    JSContext *ctx = h->ctx;
    BvChange changes[MAX_CHANGES];
    int count = bv_watch_check(ctx, h->watch, changes, MAX_CHANGES);
    if (count == 0) {
        return 0;
    }
    Text json = {*diagnostics, *len - 1, *len + 1}; /* without the ] */
    bool added = true;
    for (int i = 0; i < count && added; i++) {
        char message[256];
        snprintf(message, sizeof message, "%s while a frame was made or the compositions were listed, so a picture could depend on the frames before it",
                 changes[i].what);
        added = (json.len == 1 || add_bytes(ctx, &json, ",", 1)) &&
                add_text_member(ctx, &json, "{\"code\":\"BV3015\",\"severity\":\"error\",\"feature\":", changes[i].name) &&
                add_text_member(ctx, &json, ",\"message\":", message) && add_bytes(ctx, &json, fix, sizeof fix - 1);
    }
    added = added && add_bytes(ctx, &json, "]", 1);
    *diagnostics = json.bytes;
    *len = json.len;
    return added ? 0 : -1;
}

/* `request` is consumed. */
static int32_t evaluate(Host *h, JSValue request) {
    JSContext *ctx = h->ctx;
    JSValue result = call_project(h, "evaluate", request);
    int32_t rc = settle(h, &result);
    if (rc != BVJS_OK) {
        return rc;
    }
    if (!JS_IsObject(result)) {
        JS_FreeValue(ctx, result);
        return set_error(h, BVJS_BAD_FRAME_RESULT, "evaluate() must return { made, ops, diagnostics, fonts, stack }");
    }
    int made = read_made(ctx, result);
    if (made < 0 || made == MADE_WRONG) {
        JS_FreeValue(ctx, result);
        return made < 0 ? finish(h, -1) : set_error(h, BVJS_BAD_FRAME_RESULT, "evaluate() must return made as true or false");
    }
    JSValue diagnostics = JS_GetPropertyStr(ctx, result, "diagnostics");
    JSValue details = JS_IsException(diagnostics) ? JS_EXCEPTION : read_details(ctx, result, made);
    JSValue ops = JS_IsException(details) ? JS_EXCEPTION : JS_GetPropertyStr(ctx, result, "ops");
    JS_FreeValue(ctx, result);
    if (JS_IsException(ops)) {
        JS_FreeValue(ctx, diagnostics);
        JS_FreeValue(ctx, details);
        return finish(h, -1);
    }
    char *json = NULL;
    char *details_json = NULL;
    size_t len = 0;
    size_t details_len = 0;
    rc = array_json(h, diagnostics, "evaluate() must return diagnostics as an array that JSON can hold", &json, &len);
    if (rc == BVJS_OK) {
        rc = json_text(h, details, "evaluate() must return fonts and stack that JSON can hold", &details_json, &details_len);
    } else {
        JS_FreeValue(ctx, details);
    }
    if (rc == BVJS_OK) {
        rc = settle_reading(h);
    }
    if (rc != BVJS_OK) {
        JS_FreeValue(ctx, ops);
        js_free(ctx, json);
        js_free(ctx, details_json);
        return rc;
    }
    /* Last, because everything before could run code that changes the bytes. */
    rc = output_bytes(h, ops, "evaluate() must return ops as a Uint8Array");
    if (rc == BVJS_OK) {
        rc = finish(h, add_changes(h, &json, &len));
    }
    if (rc != BVJS_OK) {
        js_free(ctx, json);
        js_free(ctx, details_json);
        return rc;
    }
    h->diagnostics = json;
    h->diagnostics_len = len;
    h->details = details_json;
    h->details_len = details_len;
    return BVJS_OK;
}

static int32_t call_evaluate(Host *h, const uint8_t *composition, size_t composition_len,
                      const uint8_t *props, size_t props_len, uint32_t frame, double time_ms) {
    int32_t rc = begin_call(h);
    if (rc == BVJS_OK) {
        rc = check_time(h, time_ms);
    }
    if (rc != BVJS_OK) {
        return rc;
    }
    if (JS_IsUndefined(h->project)) {
        return set_error(h, BVJS_NOT_CONNECTED, "the bundle never called bloodVideo.connect");
    }
    begin_turn(h, FRAME_TURN(frame), time_ms);
    return end_turn(h, evaluate(h, new_frame_request(h, composition, composition_len, props, props_len, frame)));
}

int32_t bvjs_evaluate(uint64_t handle, const uint8_t *composition, size_t composition_len,
                      const uint8_t *props, size_t props_len, uint32_t frame, double time_ms) {
    Host *h = host_of(handle);
    return tell_desk(h, call_evaluate(h, composition, composition_len, props, props_len, frame, time_ms));
}

uint64_t bvjs_diagnostics_len(uint64_t handle) {
    return host_of(handle)->diagnostics_len;
}

uint64_t bvjs_diagnostics_read(uint64_t handle, uint8_t *out, size_t out_len) {
    Host *h = host_of(handle);
    size_t n = out_len < h->diagnostics_len ? out_len : h->diagnostics_len;
    if (n > 0) {
        memcpy(out, h->diagnostics, n);
    }
    return n;
}

uint64_t bvjs_details_len(uint64_t handle) {
    return host_of(handle)->details_len;
}

uint64_t bvjs_details_read(uint64_t handle, uint8_t *out, size_t out_len) {
    Host *h = host_of(handle);
    size_t n = out_len < h->details_len ? out_len : h->details_len;
    if (n > 0) {
        memcpy(out, h->details, n);
    }
    return n;
}

void bvjs_mark_failed(uint64_t handle) {
    host_of(handle)->failed = true;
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

uint64_t bvjs_log_len(uint64_t handle) {
    return host_of(handle)->log_len;
}

uint64_t bvjs_log_read(uint64_t handle, uint8_t *out, size_t out_len) {
    Host *h = host_of(handle);
    size_t n = out_len < h->log_len ? out_len : h->log_len;
    if (n > 0) {
        memcpy(out, h->log, n);
    }
    return n;
}

void bvjs_log_clear(uint64_t handle) {
    Host *h = host_of(handle);
    h->log_len = 0;
    h->log_full = false;
}

void bvjs_stats(uint64_t handle, BvjsStats *out) {
    Host *h = host_of(handle);
    JSMemoryUsage usage;
    JS_ComputeMemoryUsage(h->rt, &usage);
    out->heap_used_bytes = (uint64_t)usage.memory_used_size - bv_text_not_held(h->rt);
    out->heap_allocated_bytes = (uint64_t)usage.malloc_size;
    out->object_count = (uint64_t)usage.obj_count;
    out->stack_limit_bytes = h->stack_limit;
    out->used_inputs = h->used_inputs;
    out->over_limit_bytes = h->limits.over;
    out->block_rounding_bytes = h->limits.rounding;
}
