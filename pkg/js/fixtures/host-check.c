/* Drives the host from C under the address, leak and undefined behaviour sanitizers.
 * check-memory.sh builds and runs it. `blood test --asan` does not look for leaks.
 *
 * Each bundle runs once with enough memory. Then it runs again and again: with every
 * allocation after parsing failing in turn, and with a little more memory each time. A call may then
 * fail, but if it returns BVJS_OK its output must be the same as in the first run. */
#include <math.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../c/host.h"

static int failures;

#define CHECK(condition) \
    do { \
        if (!(condition)) { \
            fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #condition); \
            failures++; \
        } \
    } while (0)

static BvjsConfig defaults(void) {
    return (BvjsConfig){.max_stack_bytes = 1 << 20, .random_seed = 7, .epoch_ms = 1767225600000.0};
}

static const uint8_t *bytes(const char *text) {
    return (const uint8_t *)text;
}

static int32_t load(uint64_t host, const char *source, const uint8_t *cache, size_t cache_len) {
    return bvjs_load(host, bytes("t.js"), 4, bytes(source), strlen(source), cache, cache_len);
}

/* ---- allocations that fail ---- */

static long allocations;
static long fail_at; /* 0 = never */

void *__real_malloc(size_t size);
void *__real_calloc(size_t count, size_t size);
void *__real_realloc(void *old, size_t size);

/* check-memory.sh links with --wrap, so that the host and QuickJS-ng call these. */
void *__wrap_malloc(size_t size) {
    return ++allocations == fail_at ? NULL : __real_malloc(size);
}

void *__wrap_calloc(size_t count, size_t size) {
    return ++allocations == fail_at ? NULL : __real_calloc(count, size);
}

void *__wrap_realloc(void *old, size_t size) {
    return ++allocations == fail_at ? NULL : __real_realloc(old, size);
}

/* ---- bundles ---- */

static const char *const BUNDLES[] = {
    "bloodVideo.onFrame((f) => { setTimeout(() => {}, 0, [f], 'argument'); Promise.resolve().then(() => {}); return new Uint8Array([f]) })",
    "bloodVideo.onFrame(() => { throw new Error('wide \\u4e2d text') })",
    "bloodVideo.onFrame(() => { setTimeout(() => { throw 'timer' }, 0); setTimeout(() => {}, 5); return new Uint8Array(1) })",
    "bloodVideo.onFrame(() => [1])",
    "bloodVideo.onFrame(() => { const e = new Error('no stack'); Object.defineProperty(e, 'stack', { get() { throw 1 } }); throw e })",
    "bloodVideo.onFrame(() => { throw { toString() { throw 1 } } })",
    "bloodVideo.onFrame((f) => { bloodVideo.onFrame(() => new Uint8Array(2)); return new Uint8Array(1) })",
    "syntax error",
    "",
};
#define BUNDLE_COUNT (sizeof BUNDLES / sizeof BUNDLES[0])

/* ---- what a run gave ---- */

#define MAX_CALLS 8

typedef struct Call {
    int32_t rc;
    size_t len;
    uint8_t *bytes; /* output */
} Call;

typedef struct Run {
    Call calls[MAX_CALLS];
    int count;
    uint64_t memory;  /* in use after the last call */
    long allocations; /* after parsing, or to open the runtime */
} Run;

/* Buffers have their exact size, so that the address sanitizer sees a read past the end. */
static void record(Run *run, uint64_t host, int32_t rc) {
    long pause = fail_at;
    fail_at = 0;
    long before = allocations;
    size_t output = bvjs_output_len(host);
    Call *call = &run->calls[run->count++];
    *call = (Call){.rc = rc, .len = output};
    call->bytes = malloc(call->len ? call->len : 1);
    CHECK(bvjs_output_read(host, call->bytes, output) == output);
    allocations = before;
    fail_at = pause;
}

static void free_run(Run *run) {
    for (int i = 0; i < run->count; i++) {
        free(run->calls[i].bytes);
    }
}

/* False if the runtime did not open. */
static bool run_bundle(const char *source, uint64_t memory_limit, long failing, bool failing_open, Run *run) {
    *run = (Run){0};
    BvjsConfig config = defaults();
    config.memory_limit_bytes = memory_limit;
    allocations = 0;
    fail_at = failing_open ? failing : 0;
    uint64_t host = bvjs_open(&config);
    if (host == 0) {
        fail_at = 0;
        return false;
    }
    if (failing_open) {
        run->allocations = allocations;
        fail_at = 0;
    }
    uint8_t *cache = NULL;
    size_t cache_len = 0;
    if (bvjs_compile(host, bytes("t.js"), 4, bytes(source), strlen(source)) == BVJS_OK) {
        cache_len = bvjs_output_len(host);
        cache = __real_malloc(cache_len);
        bvjs_output_read(host, cache, cache_len);
    }
    /* The parser cannot stand a failed allocation, see engine.c, so fail them from here on. Without
     * a cache the bundle has a syntax error or no memory. */
    allocations = 0;
    if (cache && !failing_open) {
        fail_at = failing;
    }
    int32_t rc = load(host, source, cache, cache_len);
    free(cache);
    record(run, host, rc);
    for (uint32_t frame = 0; frame < 3 && rc == BVJS_OK; frame++) {
        rc = bvjs_render(host, frame, frame * 1000.0 / 30.0);
        record(run, host, rc);
    }
    fail_at = 0;
    if (!failing_open) {
        run->allocations = allocations;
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
        if (b->rc == BVJS_OUT_OF_MEMORY || b->rc == BVJS_EXCEPTION) {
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

static void check_bundle(size_t i) {
    Run full;
    Run run;
    CHECK(run_bundle(BUNDLES[i], 0, 0, false, &full));
    for (long n = 1; n <= full.allocations; n++) {
        if (run_bundle(BUNDLES[i], 0, n, false, &run)) {
            compare("failed allocation", i, (uint64_t)n, &full, &run);
            free_run(&run);
        }
    }
    /* Opening is the same for every bundle, so one is enough. */
    for (long n = 1; i == 0; n++) {
        if (run_bundle(BUNDLES[i], 0, n, true, &run)) {
            compare("failed allocation from the start", i, (uint64_t)n, &full, &run);
            bool past_the_end = run.allocations < n;
            free_run(&run);
            if (past_the_end) {
                break;
            }
        }
    }
    uint64_t host = bvjs_open(&(BvjsConfig){.max_stack_bytes = 1 << 20});
    BvjsStats stats;
    bvjs_stats(host, &stats);
    bvjs_close(host);
    for (uint64_t limit = stats.heap_allocated_bytes; limit < full.memory + 8192; limit += 480) {
        if (run_bundle(BUNDLES[i], limit, 0, false, &run)) {
            compare("memory limit", i, limit, &full, &run);
            free_run(&run);
        }
    }
    free_run(&full);
}

/* ---- threads ---- */

static void *recurse(void *config) {
    static const char source[] =
        "let deep = 0; function down() { deep++; down() }"
        "const shapes = [down, () => JSON.parse('['.repeat(1e5)),"
        " () => { [1, 2].sort(function again() { return [1, 2].sort(again) }) },"
        " () => new RegExp('('.repeat(1e5) + ')'.repeat(1e5)), () => eval('['.repeat(1e5)),"
        " () => 'a'.replace(/a/, function again() { return 'a'.replace(/a/, again) })];"
        "for (const shape of shapes) { try { shape(); throw 'no end' } catch (e) {"
        " if (!(e instanceof RangeError || e instanceof SyntaxError)) throw e } }"
        "if (deep < 20) throw 'only ' + deep;"
        "bloodVideo.onFrame(() => new Uint8Array(1))";
    uint64_t host = bvjs_open(config);
    CHECK(host != 0);
    int32_t rc = load(host, source, NULL, 0);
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
    CHECK(load(*(uint64_t *)host, source, NULL, 0) == BVJS_EXCEPTION);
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
    CHECK(bvjs_load(host, NULL, 0, NULL, 0, NULL, 0) == BVJS_OK);
    CHECK(bvjs_compile(host, NULL, 0, NULL, 0) == BVJS_OK);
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
        CHECK(load(host, "bloodVideo.onFrame(() => { Date.now(); return new Uint8Array(1) })", NULL, 0) == BVJS_OK);
        CHECK(bvjs_render(host, 0, BVJS_MAX_TIME_MS) == BVJS_OK);
        CHECK(bvjs_render(host, 0, -BVJS_MAX_TIME_MS) == BVJS_OK);
        CHECK(bvjs_render(host, 0, NAN) == BVJS_BAD_INPUT);
        bvjs_close(host);
    }
}

/* With an argument, only that bundle: check-memory.sh runs them side by side. */
int main(int argc, char **argv) {
    if (argc > 1) {
        size_t bundle = (size_t)atoi(argv[1]);
        if (bundle >= BUNDLE_COUNT) {
            return 0;
        }
        check_bundle(bundle);
        printf("bundle %zu: %d failures\n", bundle, failures);
        return failures != 0;
    }
    empty_strings_may_be_null();
    refuses_times_out_of_range();
    small_stacks_do_not_overflow();
    printf("host: %d failures\n", failures);
    return failures != 0;
}
