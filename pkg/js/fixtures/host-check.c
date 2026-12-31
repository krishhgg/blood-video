/* Drives the host from C under the address, leak and undefined behaviour sanitizers.
 * check-memory.sh builds and runs it. `blood test --asan` does not look for leaks.
 *
 * Each bundle runs once with enough memory. Then it runs again and again: with every
 * allocation after parsing failing in turn, and with a little more memory each time, MEMORY_STEP bytes. A call may then
 * fail, but if it returns BVJS_OK its output must be the same as in the first run. Compiling is
 * checked in the same way, with every allocation after parsing and with every 16 bytes of memory. */
#include <limits.h>
#include <malloc.h>
#include <math.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../c/bv_test.h"
#include "../c/host.h"
#include "../vendor/quickjs-ng/quickjs.h"

static int failures;

/* Every allocation is a multiple of 8 bytes. -DMEMORY_STEP=8 tries every limit that can matter. */
#ifndef MEMORY_STEP
#define MEMORY_STEP 64
#endif

#define CHECK(condition) \
    do { \
        if (!(condition)) { \
            fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #condition); \
            failures++; \
        } \
    } while (0)

static BvjsConfig defaults(void) {
    return (BvjsConfig){.max_stack_bytes = 1 << 20, .random_seed = 7, .epoch_ms = 1767225600000.0,
                        .wait_limit_ms = 1000, .run_limit_ms = 60000};
}

static const uint8_t *bytes(const char *text) {
    return (const uint8_t *)text;
}

static int32_t load(uint64_t host, const char *source) {
    return bvjs_load_source(host, bytes("t.js"), 4, bytes(source), strlen(source));
}

static int32_t compile_source(uint64_t host, const char *source, uint64_t *cache) {
    return bvjs_compile(host, bytes("t.js"), 4, bytes(source), strlen(source), cache);
}

/* ---- allocations that fail ---- */

static long allocations;
static long fail_at; /* 0 = never */
static bool fail_after; /* also every later one */
static bool fail_smaller; /* every realloc that makes a block smaller */
static long smaller_failed;
static long compile_allocations; /* since the parser was done */
static long fail_when_writing; /* what fail_at becomes when the parser is done, 0 = nothing */

static bool fails(void) {
    allocations++;
    return fail_at > 0 && (allocations == fail_at || (fail_after && allocations > fail_at));
}

void *__real_malloc(size_t size);
void *__real_calloc(size_t count, size_t size);
void *__real_realloc(void *old, size_t size);

/* check-memory.sh links with --wrap, so that the host and QuickJS-ng call these. */
void *__wrap_malloc(size_t size) {
    return fails() ? NULL : __real_malloc(size);
}

void *__wrap_calloc(size_t count, size_t size) {
    return fails() ? NULL : __real_calloc(count, size);
}

void *__wrap_realloc(void *old, size_t size) {
    if (fail_smaller && old && size > 0 && size < malloc_usable_size(old)) {
        smaller_failed++;
        return NULL;
    }
    return fails() ? NULL : __real_realloc(old, size);
}

uint8_t *__real_JS_WriteObject(JSContext *ctx, size_t *len, JSValueConst value, int flags);

/* bvjs_compile calls this right after parsing. */
uint8_t *__wrap_JS_WriteObject(JSContext *ctx, size_t *len, JSValueConst value, int flags) {
    if (fail_when_writing > 0) {
        allocations = 0;
        fail_at = fail_when_writing;
    }
    return __real_JS_WriteObject(ctx, len, value, flags);
}

/* ---- bundles ---- */

/* QuickJS-ng leaves out an error's own stack text if there is no memory for it, so no bundle that
 * goes on after an error prints one. */
static const char *const BUNDLES[] = {
    "bloodVideo.onFrame((f) => { setTimeout(() => {}, 0, [f], 'argument'); Promise.resolve().then(() => {}); return new Uint8Array([f]) })",
    "bloodVideo.onFrame(async (f) => { await new Promise((r) => setTimeout(r, 20, 'x')); const i = setInterval((a) => { if (++n === 3) clearInterval(i) }, 5, 1); let n = 0; await new Promise((r) => setTimeout(r, 40)); return new Uint8Array([f, n]) })",
    "bloodVideo.onFrame((f) => { console.log('a', { f, list: [1, 2] }, Object.assign(new Error('b'), { stack: 'its stack' })); console.warn('wide \\u4e2d', Symbol('s')); const o = {}; o.o = o; console.error(o); return new Uint8Array(1) })",
    "bloodVideo.onFrame(() => { throw new Error('wide \\u4e2d text') })",
    "bloodVideo.onFrame(() => { setTimeout(() => { throw 'timer' }, 0); setTimeout(() => {}, 5); return new Uint8Array(1) })",
    "bloodVideo.onFrame(() => { Promise.reject(new Error('nobody looks')); return new Uint8Array(1) })",
    "bloodVideo.onFrame(async () => { await new Promise(() => {}) })",
    "bloodVideo.onFrame(async () => { await new Promise((r) => setTimeout(r, 5000)) })",
    "bloodVideo.onFrame(() => [1])",
    "bloodVideo.onFrame(() => { Promise.reject('nobody looks'); return new Promise(() => {}) })",
    "bloodVideo.onFrame(() => { Promise.reject('nobody looks'); return new Promise((r) => setTimeout(r, 5000)) })",
    "bloodVideo.onFrame(() => { const e = new Error('no stack'); Object.defineProperty(e, 'stack', { get() { throw 1 } }); throw e })",
    "bloodVideo.onFrame(() => { throw { toString() { throw 1 } } })",
    "bloodVideo.onFrame((f) => { bloodVideo.onFrame(() => new Uint8Array(2)); return new Uint8Array(1) })",
    "const words = /\\p{L}+|[^\\p{Lu}]/iu; class Shape { #side = 5; get area() { return this.#side ** 2 } static { this.many = `a${1}b` } } bloodVideo.onFrame((frame) => { const [first, ...rest] = [frame, 2.5, 10n, 'wide \u4e2d']; return new Uint8Array([first, new Shape().area, words.test(rest[2])]) })",
    "setTimeout(() => { bloodVideo.onFrame(() => new Uint8Array([ready])) }, 100); setInterval(() => {}, 10); let ready = 7",
    "bloodVideo.connect({ compositions: async ({ props }) => [{ id: 'a', title: props.title }], evaluate: ({ composition, frame, props }) => ({ made: true, ops: new Uint8Array([frame, composition.length]), diagnostics: [{ message: props.title + ' \\u4e2d' }], fonts: [{ family: 'F' }], stack: 'at \\u4e2d' }), waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => [{ toJSON() { Promise.reject('late'); return 1 } }], evaluate: () => ({ get ops() { setTimeout(() => { throw 'late' }, 0); return new Uint8Array(1) }, diagnostics: [] }), waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => { const a = []; a.toJSON = () => undefined; return a }, evaluate: async () => { await new Promise(() => {}) }, waitingFor: () => ['\\u4e2d'.repeat(400)] })",
    "bloodVideo.connect({ compositions: () => { throw 1 }, evaluate: () => 1, waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => ['x'.repeat(30000)], evaluate: () => ({ made: true, ops: new Uint8Array(30000), diagnostics: ['y'.repeat(30000)], fonts: ['z'.repeat(30000)], stack: null }), waitingFor: () => [] })",
    "const project = { compositions: () => [], evaluate: () => new Promise(() => {}), waitingFor: () => [] }; bloodVideo.connect(project); delete project.waitingFor",
    "bloodVideo.onFrame((f) => { const out = new Uint8Array(3); const p = Promise.resolve(); p.then(() => { out[0] = 1 }); p.then(() => { out[1] = 2 }).then(() => { out[2] = 3 }); queueMicrotask(() => { out[f]++ }); try { null.x } catch {} return out })",
    "bloodVideo.onFrame(async (f) => { const out = new Uint8Array(2); let go; new Promise((r) => { go = r }).then(() => { out[0] = 1 }); setTimeout(() => { go(); try { null.x } catch {} }, 5); await new Promise((r) => setTimeout(r, 9)); return out })",
    "const seen = new FinalizationRegistry(() => { throw 'called' }); bloodVideo.onFrame((f) => { const token = {}; seen.register({}, f, token); const weak = new WeakRef({ f }); return new Uint8Array([seen.unregister(token), seen.unregister(token), weak.deref().f]) })",
    "bloodVideo.onFrame(async (f) => { const out = new Uint8Array(2); const first = import('./a.js').catch(() => { out[0] = 1 }); import('./b.js').catch(() => { out[1] = 2 }); try { null.x } catch {} await first; return out })",
    "bloodVideo.onFrame((f) => { queueMicrotask(() => { throw 'job' }); return new Uint8Array(1) })",
    "bloodVideo.onFrame(async (f) => { const seen = []; const slow = async (n) => { for (let i = 0; i < n; i++) await null; seen.push(n); return n }; const all = await Promise.all([3, 1, 2].map(slow)); const raced = await Promise.race([slow(2), slow(1)]); for await (const n of (async function* () { yield 7; yield 8 })()) seen.push(n); return new Uint8Array([...all, raced, ...seen]) })",
    "bloodVideo.onFrame((f) => { const w = new bloodVideo.SceneWriter(f); const at = { file: 'a/\\u4e2d.tsx', line: 1, column: 2 }; w.create(1, 'div', at); w.createText(2, 'half \\ud83d pair'); w.insert(2, 1, 0); w.setSource(1, null); w.setStyle(1, 'left', `${f}px`); w.setAttribute(1, 'alt', ''); w.setText(2, 'x'.repeat(9000)); w.removeStyle(1, 'left'); w.removeAttribute(1, 'alt'); w.setClass(1, 'c'); w.remove(2); const shapes = new Float64Array(2000).fill(1); for (let i = 0; i < 400; i++) shapes[5 * i] = 0; w.setDrawing(1, 3, 2, Uint32Array.of(f), shapes, ['a', 'half \\ud83d']); for (const bad of [[new Uint32Array(0), shapes, ['a']], [Uint32Array.of(f), shapes, ['a', 'b'.repeat(9000), 5]]]) try { w.setDrawing(1, 3, 2, ...bad) } catch {} return w.finish() })",
    "bloodVideo.onFrame((f) => { const w = new bloodVideo.SceneWriter(f); w.createText(1, 'x'.repeat(5000)); let ops; try { ops = w.finish() } catch { try { w.remove(1) } catch { return new Uint8Array(1) } } return ops })",
    "const unused = new bloodVideo.SceneWriter(0); bloodVideo.onFrame((f) => { const lost = new bloodVideo.SceneWriter(f); lost.o = lost; lost.createText(1, 'never finished'); const w = new bloodVideo.SceneWriter(f); for (const bad of [() => w.insert(1, 1, 0), () => w.setSource(1, { file: '/a' }), () => w.setSource(1, { file: 'a', line: 1, get column() { throw 1 } }), () => w.setStyle(1, 'a', 5)]) try { bad() } catch {} return w.finish() })",
    "bloodVideo.onFrame(async (f) => { const all = await Array.fromAsync([f]); for (const [n] of Iterator.zip([[1]])) all.push(n); for (const { a } of Iterator.zipKeyed({ a: [2] })) all.push(a); return new Uint8Array(all) })",
    "bloodVideo.onFrame((f) => { const o = {}; const much = 'x'.repeat(400000); for (let i = 0; i < 40; i++) o['k' + i] = i; return new Uint8Array([Object.keys(o).length, much.length]) })",
    "class A { x = 1 } bloodVideo.onFrame((f) => { const p = { f }; const twins = [{ a: 1 }, { a: 1 }]; Object.setPrototypeOf(twins[0], p); class B extends A {} return new Uint8Array([twins[0].f, new B().x]) })",
    "class K { toJSON(key) { return [key, new String('s'), Object(true)] } } bloodVideo.connect({ compositions: () => [new K(), { k: new K() }, new Date(0), new Proxy([1], {})], evaluate: ({ frame }) => ({ made: true, ops: new Uint8Array([frame]), diagnostics: [{ list: [new K()], big: frame ? Object(1n) : 0 }], fonts: [], stack: null }), waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => [{ id: 'a', list: [1, undefined, [], {}], none: undefined, date: new Date(0) }], evaluate: ({ frame }) => { Array.prototype.toJSON = () => []; return { made: true, ops: new Uint8Array([frame]), diagnostics: [{ code: 'x'.repeat(300), at: null }], fonts: [], stack: null } }, waitingFor: () => [] })",
    "globalThis.Map = class extends Map {}; globalThis.FontFace = class {}; Array.prototype.last = () => 1; bloodVideo.connect({ compositions: () => [], evaluate: () => { delete Array.prototype.last; Map.prototype['\\ud800'] = 1; delete globalThis.Set; Object.freeze(Object.getPrototypeOf([].values())); FontFace.prototype.x = {}; Error.stackTraceLimit = 1; return { made: true, ops: new Uint8Array(1), diagnostics: [], fonts: [], stack: null } }, waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => [], evaluate: () => ({ get made() { return 'a'.length === 1 }, ops: new Uint8Array(1), diagnostics: [], fonts: [], stack: null }), waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => [], evaluate: () => ({ get made() { throw 1 }, ops: new Uint8Array(1), diagnostics: [], fonts: [], stack: null }), waitingFor: () => [] })",
    "bloodVideo.connect({ compositions: () => [], evaluate: () => ({ made: { toJSON: () => true }, ops: new Uint8Array(1), diagnostics: [], fonts: [], stack: null }), waitingFor: () => [] })",
    "try { atLoad } catch {} bloodVideo.onFrame((f) => { try { localStorage } catch {} const all = bloodVideo.takeUndefinedNames(); try { kept } catch {} return Uint8Array.from(all, (n) => n.length) })",
    "bloodVideo.onFailedLoad((e) => ({ diagnostics: [{ message: e.message + ' \\u4e2d' }], explained: e instanceof TypeError })); Promise.reject(1); setTimeout(() => {}, 5); throw new TypeError('at the top')",
    "bloodVideo.onFailedLoad(async (e) => { throw e }); queueMicrotask(() => { throw 'in a job' })",
    "bloodVideo.onFailedLoad(() => { throw 1 }); throw undefined",
    "const given = bloodVideo.inputProps; delete globalThis.bloodVideo.inputProps; bloodVideo.onFrame(() => Uint8Array.from(given, (c) => c.charCodeAt(0)))",
    "const text = bloodVideo.metadata; bloodVideo.connect({ compositions: async ({ props, composition, overrides }) => [composition, overrides, props, text], evaluate: () => 1, waitingFor: () => [] })",
    "syntax error",
    "",
    "class A { static s = () => 1; get g() { return 1 } }; bloodVideo.onFrame(function outer() { const all = [outer, A, A.s, () => outer].map(String).join(); return Uint8Array.from(all, (c) => c.charCodeAt(0)) })",
};
#define BUNDLE_COUNT (sizeof BUNDLES / sizeof BUNDLES[0])
static const char PROPS[] = "{\"title\": \"T \xe4\xb8\xad\"}";

/* ---- what a run gave ---- */

#define MAX_CALLS 8

typedef struct Call {
    int32_t rc;
    size_t len;
    uint8_t *bytes; /* output, diagnostics, details and console */
} Call;

typedef struct Run {
    Call calls[MAX_CALLS];
    int count;
    uint64_t memory;  /* in use after the last call */
    long allocations; /* after parsing, or to open the runtime */
} Run;

static bool ran_the_bundle(int32_t rc) {
    return rc != BVJS_BAD_INPUT && rc != BVJS_BAD_CACHE && rc != BVJS_NO_FRAME_HANDLER && rc != BVJS_NOT_CONNECTED;
}

/* Buffers have their exact size, so that the address sanitizer sees a read past the end. */
static void record(Run *run, uint64_t host, int32_t rc) {
    long pause = fail_at;
    fail_at = 0;
    long before = allocations;
    size_t output = bvjs_output_len(host);
    size_t diagnostics = bvjs_diagnostics_len(host);
    size_t details = bvjs_details_len(host);
    size_t log = bvjs_log_len(host);
    Call *call = &run->calls[run->count++];
    *call = (Call){.rc = rc, .len = output + diagnostics + details + log};
    call->bytes = malloc(call->len ? call->len : 1);
    CHECK(bvjs_output_read(host, call->bytes, output) == output);
    CHECK(bvjs_diagnostics_read(host, call->bytes + output, diagnostics) == diagnostics);
    CHECK(bvjs_details_read(host, call->bytes + output + diagnostics, details) == details);
    CHECK(bvjs_log_read(host, call->bytes + output + diagnostics + details, log) == log);
    bvjs_log_clear(host);
    allocations = before;
    fail_at = pause;
}

static void free_run(Run *run) {
    for (int i = 0; i < run->count; i++) {
        free(run->calls[i].bytes);
    }
}

/* False if the runtime did not open. */
static bool run_bundle(const char *source, uint64_t memory_limit, long failing, Run *run) {
    *run = (Run){0};
    BvjsConfig config = defaults();
    config.memory_limit_bytes = memory_limit;
    uint64_t host = bvjs_open(&config);
    if (host == 0) {
        return false;
    }
    uint64_t cache;
    int32_t compiled = compile_source(host, source, &cache);
    CHECK((compiled == BVJS_OK) == (cache != 0));
    /* The parser cannot stand a failed allocation, see engine.c, so fail them from here on. Without
     * a cache the bundle has a syntax error or no memory. */
    allocations = 0;
    if (cache) {
        fail_at = failing;
    }
    const uint8_t *props = bytes(PROPS);
    size_t props_len = sizeof PROPS - 1;
    int32_t rc = bvjs_set_input_props(host, props, props_len);
    if (rc == BVJS_OK) {
        rc = bvjs_set_metadata(host, props, props_len);
    }
    if (rc != BVJS_OK && !(cache == 0 && rc == BVJS_FAILED)) { /* If compiling has failed, loading says so too. */
        record(run, host, rc);
        CHECK(rc == BVJS_OUT_OF_MEMORY || rc == BVJS_EXCEPTION); /* for lack of memory */
        bvjs_cache_close(cache);
        fail_at = 0;
        bvjs_close(host);
        return true;
    }
    rc = cache ? bvjs_load(host, cache) : load(host, source);
    bvjs_cache_close(cache); /* The runtime goes on without it. */
    record(run, host, rc);
    if (rc != BVJS_OK) {
        record(run, host, bvjs_load_problems(host));
    }
    CHECK(bvjs_load_problems(host) == BVJS_FAILED); /* only once, and only after a failed load */
    for (uint32_t frame = 0; frame < 2 && rc == BVJS_OK; frame++) {
        rc = bvjs_render(host, frame, frame * 1000.0 / 30.0);
        record(run, host, rc);
    }
    if (rc == BVJS_NO_FRAME_HANDLER) {
        rc = bvjs_compositions(host, NULL, 0, NULL, 0, props, props_len);
        record(run, host, rc);
        if (rc == BVJS_OK) {
            rc = bvjs_compositions(host, bytes("name"), 4, props, props_len, props, props_len);
            record(run, host, rc);
        }
        /* Its own runtime would have to be opened to look at evaluate() after a failure. */
        if (rc == BVJS_OK) {
            rc = bvjs_evaluate(host, bytes("name"), 4, props, props_len, 3, 100);
            record(run, host, rc);
        }
    }
    fail_at = 0;
    run->allocations = allocations;
    if (rc != BVJS_OK && ran_the_bundle(rc)) {
        CHECK(bvjs_render(host, 0, 0) == BVJS_FAILED);
        CHECK(bvjs_compositions(host, NULL, 0, NULL, 0, props, props_len) == BVJS_FAILED);
        CHECK(load(host, "") == BVJS_FAILED);
    }
    BvjsStats stats;
    bvjs_stats(host, &stats);
    run->memory = stats.heap_allocated_bytes;
    bvjs_close(host);
    return true;
}

/* A call that fails for lack of memory is fine. One that says OK must be right, and one that
 * fails with enough memory must fail with less too. */
static void compare(const char *what, size_t bundle, uint64_t amount, const Run *full, const Run *run) {
    for (int i = 0; i < run->count && i < full->count; i++) {
        const Call *a = &full->calls[i];
        const Call *b = &run->calls[i];
        /* Too little memory must not look like a frame that waits for ever. */
        bool waits = (b->rc == BVJS_STALLED || b->rc == BVJS_WAIT_LIMIT) && b->rc != a->rc;
        if (b->rc != BVJS_OK && ran_the_bundle(b->rc) && !waits) {
            if (a->rc == b->rc) {
                continue; /* What a failed load is asked for comes after it. */
            }
            return;
        }
        if (a->rc != b->rc || a->len != b->len || memcmp(a->bytes, b->bytes, a->len) != 0) {
            fprintf(stderr, "bundle %zu, %s %llu: call %d gave %d, not %d, or other bytes\n", bundle, what,
                    (unsigned long long)amount, i, b->rc, a->rc);
            failures++;
            return;
        }
    }
}

static uint64_t memory_to_open(void) {
    uint64_t host = bvjs_open(&(BvjsConfig){.max_stack_bytes = 1 << 20});
    BvjsStats stats;
    bvjs_stats(host, &stats);
    bvjs_close(host);
    return stats.heap_allocated_bytes;
}

/* A runtime that could not get all its memory may lack built-ins, so it must not open. */
static void check_opening(void) {
    BvjsConfig config = defaults();
    long count = 0;
    for (long n = 0; n <= count; n++) {
        allocations = 0;
        fail_at = n;
        uint64_t host = bvjs_open(&config);
        fail_at = 0;
        if (n == 0) {
            count = allocations;
            CHECK(count > 1000);
        }
        if ((host != 0) != (n == 0)) {
            fprintf(stderr, "opening gave %s with failed allocation %ld\n", host ? "a runtime" : "none", n);
            failures++;
        }
        if (host) {
            bvjs_close(host);
        }
    }
}

static void check_bundle(size_t i) {
    Run full;
    Run run;
    CHECK(run_bundle(BUNDLES[i], 0, 0, &full));
    for (long n = 1; n <= full.allocations; n++) {
        if (run_bundle(BUNDLES[i], 0, n, &run)) {
            compare("failed allocation", i, (uint64_t)n, &full, &run);
            free_run(&run);
        }
    }
    for (uint64_t limit = memory_to_open(); limit < full.memory + 8192; limit += MEMORY_STEP) {
        if (run_bundle(BUNDLES[i], limit, 0, &run)) {
            compare("memory limit", i, limit, &full, &run);
            free_run(&run);
        }
    }
    free_run(&full);
}

/* The content of a cache, which the caller frees. */
static Call compile(const char *source, uint64_t memory_limit, long failing) {
    BvjsConfig config = defaults();
    config.memory_limit_bytes = memory_limit;
    uint64_t host = bvjs_open(&config);
    Call call = {.rc = BVJS_OUT_OF_MEMORY};
    if (host != 0) {
        fail_when_writing = failing;
        uint64_t cache;
        call.rc = compile_source(host, source, &cache);
        compile_allocations = allocations;
        fail_when_writing = 0;
        fail_at = 0;
        CHECK((call.rc == BVJS_OK) == (cache != 0));
        CHECK((call.rc == BVJS_OK) == (bvjs_output_len(host) == 0)); /* every error has a text */
        call.len = bvjs_cache_read(cache, NULL, 0);
        call.bytes = __real_malloc(call.len ? call.len : 1);
        CHECK(bvjs_cache_read(cache, call.bytes, call.len) == call.len);
        bvjs_cache_close(cache);
        if (failing > 0) {
            /* Nothing ran, so the runtime is still good. */
            CHECK(load(host, "bloodVideo.onFrame(() => new Uint8Array(1))") == BVJS_OK);
            CHECK(bvjs_render(host, 0, 0) == BVJS_OK);
        }
        bvjs_close(host);
    }
    return call;
}

/* An error, or the same bytes as without a limit. */
static void compare_code(const char *what, size_t bundle, uint64_t amount, const Call *full, Call part) {
    if (part.rc == BVJS_OK && (part.len != full->len || memcmp(part.bytes, full->bytes, full->len) != 0)) {
        fprintf(stderr, "bundle %zu, compiled with %s %llu: other bytes\n", bundle, what, (unsigned long long)amount);
        failures++;
    }
    free(part.bytes);
}

static void check_compiling(size_t i) {
    Call full = compile(BUNDLES[i], 0, 0);
    if (full.rc != BVJS_OK) {
        free(full.bytes);
        return; /* a syntax error */
    }
    free(compile(BUNDLES[i], 0, LONG_MAX).bytes);
    long count = compile_allocations;
    CHECK(count > 5);
    for (int all = 0; all < 2; all++) {
        fail_after = all;
        for (long n = 1; n <= count; n++) {
            Call part = compile(BUNDLES[i], 0, n);
            CHECK(part.rc != BVJS_OK || !all);
            compare_code(all ? "no memory from allocation" : "failed allocation", i, (uint64_t)n, &full, part);
        }
    }
    fail_after = false;
    /* From too little up to enough. */
    int enough = 0;
    for (uint64_t limit = memory_to_open(); enough < 64; limit += 16) {
        Call part = compile(BUNDLES[i], limit, 0);
        enough += part.rc == BVJS_OK;
        compare_code("memory limit", i, limit, &full, part);
    }
    free(full.bytes);
}

/* ---- threads ---- */

static void *recurse(void *config) {
    static const char source[] =
        "let deep = 0; function down() { deep++; down() }"
        "const shapes = [down, () => JSON.parse('['.repeat(1e5)),"
        " () => { [1, 2].sort(function again() { return [1, 2].sort(again) }) },"
        " () => new RegExp('(?:'.repeat(1e5) + ')'.repeat(1e5)), () => eval('['.repeat(1e5)),"
        " () => 'a'.replace(/a/, function again() { return 'a'.replace(/a/, again) })];"
        "for (const shape of shapes) { try { shape(); throw 'no end' } catch (e) {"
        " if (!(e instanceof RangeError || e instanceof SyntaxError)) throw e } }"
        "if (deep < 20) throw 'only ' + deep;"
        "bloodVideo.onFrame(() => new Uint8Array(1))";
    uint64_t host = bvjs_open(config);
    CHECK(host != 0);
    int32_t rc = load(host, source);
    if (rc != BVJS_OK) {
        uint8_t text[512];
        fwrite(text, 1, bvjs_output_read(host, text, sizeof text), stderr);
        failures++;
    }
    bvjs_close(host);
    return NULL;
}

/* Calls the host with 48 KiB of a 256 KiB stack left. */
static void *recurse_near_the_end(void *host) {
    static const char source[] = "function down() { down() } down()";
    volatile char used[208 << 10];
    used[0] = 1;
    CHECK(load(*(uint64_t *)host, source) == BVJS_EXCEPTION);
    CHECK(used[0] == 1);
    return NULL;
}

static void run_thread(void *(*body)(void *), void *argument, size_t stack_kib) {
    pthread_attr_t attr;
    pthread_t thread;
    CHECK(pthread_attr_init(&attr) == 0);
    CHECK(pthread_attr_setstacksize(&attr, stack_kib << 10) == 0);
    CHECK(pthread_create(&thread, &attr, body, argument) == 0);
    pthread_join(thread, NULL);
    pthread_attr_destroy(&attr);
}

/* Threads other than the first have 512 KiB on macOS. Endless recursion must throw there and not
 * crash, also with a limit far above the thread's stack. */
static void small_stacks_do_not_overflow(void) {
    BvjsConfig config = defaults();
    config.max_stack_bytes = UINT64_MAX;
    /* Smallest first: the C library may give a thread a larger stack that an earlier one had. */
    const size_t sizes[] = {192, 256, 512, 1024, 8192};
    for (size_t i = 0; i < sizeof sizes / sizeof sizes[0]; i++) {
        run_thread(recurse, &config, sizes[i]);
    }
    uint64_t host = bvjs_open(&config);
    run_thread(recurse_near_the_end, &host, 256);
    bvjs_close(host);
}

static void empty_strings_may_be_null(void) {
    BvjsConfig config = defaults();
    uint64_t host = bvjs_open(&config);
    uint64_t cache;
    CHECK(bvjs_load_source(host, NULL, 0, NULL, 0) == BVJS_OK);
    CHECK(bvjs_compile(host, NULL, 0, NULL, 0, &cache) == BVJS_OK);
    CHECK(bvjs_load(host, cache) == BVJS_OK);
    bvjs_cache_close(cache);
    bvjs_close(host);
}

static void refuses_times_out_of_range(void) {
    const double epochs[] = {1e14, -1e14, 1e300, NAN, INFINITY, -INFINITY};
    for (size_t i = 0; i < sizeof epochs / sizeof epochs[0]; i++) {
        BvjsConfig config = defaults();
        config.epoch_ms = epochs[i];
        CHECK(bvjs_config_problem(&config) == BVJS_BAD_EPOCH);
        CHECK(bvjs_open(&config) == 0);
    }
    const double edges[] = {BVJS_MAX_EPOCH_MS, -BVJS_MAX_EPOCH_MS};
    for (size_t i = 0; i < 2; i++) {
        BvjsConfig config = defaults();
        config.epoch_ms = edges[i];
        uint64_t host = bvjs_open(&config);
        CHECK(host != 0);
        CHECK(load(host, "bloodVideo.onFrame(() => { Date.now(); return new Uint8Array(1) })") == BVJS_OK);
        CHECK(bvjs_render(host, 0, BVJS_MAX_TIME_MS) == BVJS_OK);
        CHECK(bvjs_render(host, 0, -BVJS_MAX_TIME_MS) == BVJS_OK);
        CHECK(bvjs_render(host, 0, NAN) == BVJS_BAD_INPUT);
        bvjs_close(host);
    }
}

static void refuses_limits_out_of_range(void) {
    const double limits[] = {NAN, INFINITY, 1e20, -1};
    for (size_t i = 0; i < sizeof limits / sizeof limits[0]; i++) {
        BvjsConfig config = defaults();
        config.wait_limit_ms = limits[i];
        CHECK(bvjs_config_problem(&config) == BVJS_BAD_WAIT_LIMIT);
        CHECK(bvjs_open(&config) == 0);
        config = defaults();
        config.run_limit_ms = limits[i];
        CHECK(bvjs_config_problem(&config) == BVJS_BAD_RUN_LIMIT);
        CHECK(bvjs_open(&config) == 0);
    }
}

/* With an argument, only that bundle: check-memory.sh runs them side by side. */
/* The old block is still there and large enough, so nothing may fail or change. */
static void blocks_that_stay_large_do_no_harm(void) {
    static const char source[] =
        "bloodVideo.onFrame((f) => { const w = new bloodVideo.SceneWriter(f); w.createText(1, 'x'.repeat(5000));"
        " return new Uint8Array(w.finish().buffer.transfer(100)) })";
    Run full;
    Run run;
    CHECK(run_bundle(source, 0, 0, &full));
    CHECK(full.count == 3 && full.calls[2].rc == BVJS_OK && full.calls[2].len == 100);
    fail_smaller = true;
    CHECK(run_bundle(source, 0, 0, &run));
    fail_smaller = false;
    CHECK(smaller_failed >= 4); /* finish() and transfer() in two frames */
    CHECK(run.count == full.count && run.calls[2].rc == BVJS_OK);
    compare("smaller blocks", 0, 0, &full, &run);
    free_run(&full);
    free_run(&run);
}

/* After a failed allocation, host.c collects no garbage until the call is over. The next one must collect again. */
static void collects_again(void) {
    BvjsConfig config = defaults();
    uint64_t host = bvjs_open(&config);
    fail_when_writing = 1;
    uint64_t cache;
    CHECK(compile_source(host, "1", &cache) != BVJS_OK);
    fail_when_writing = 0;
    fail_at = 0;
    CHECK(load(host, "bloodVideo.onFrame(() => { for (let i = 0; i < 30000; i++) { const a = {}; a.a = a } return new Uint8Array(1) })") == BVJS_OK);
    CHECK(bvjs_render(host, 0, 0) == BVJS_OK);
    BvjsStats stats;
    bvjs_stats(host, &stats);
    CHECK(stats.heap_allocated_bytes < 1000000); /* all of them take over 3 MB */
    bvjs_close(host);
}

int main(int argc, char **argv) {
    if (argc > 1) {
        size_t bundle = (size_t)atoi(argv[1]);
        if (bundle >= BUNDLE_COUNT) {
            return 0;
        }
        check_bundle(bundle);
        check_compiling(bundle);
        printf("bundle %zu: %d failures\n", bundle, failures);
        return failures != 0;
    }
    empty_strings_may_be_null();
    refuses_times_out_of_range();
    refuses_limits_out_of_range();
    small_stacks_do_not_overflow();
    check_opening();
    blocks_that_stay_large_do_no_harm();
    collects_again();
    printf("host: %d failures\n", failures);
    return failures != 0;
}
