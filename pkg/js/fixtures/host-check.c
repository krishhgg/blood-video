/* Drives the host from C under the address, leak and undefined behaviour sanitizers.
 * check-memory.sh builds and runs it. `blood test --asan` does not look for leaks.
 *
 * Each bundle runs without a memory limit, then again and again with a little more
 * memory each time, so that nearly every allocation gets its turn to fail. */
#include <math.h>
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

/* Reads the output of the last call into a new buffer of its exact size. */
static uint8_t *take(uint64_t host, size_t *len) {
    *len = bvjs_output_len(host);
    uint8_t *copy = malloc(*len ? *len : 1);
    if (!copy) {
        abort();
    }
    CHECK(bvjs_output_read(host, copy, *len) == *len);
    return copy;
}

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

/* Returns the memory in use at the end, or 0 if the limit was too small to open a runtime. */
static uint64_t run(const char *source, uint64_t memory_limit) {
    BvjsConfig config = defaults();
    config.memory_limit_bytes = memory_limit;
    uint64_t host = bvjs_open(&config);
    if (host == 0) {
        return 0;
    }
    size_t len;
    uint8_t *cache = NULL;
    size_t cache_len = 0;
    if (bvjs_compile(host, bytes("t.js"), 4, bytes(source), strlen(source)) == BVJS_OK) {
        cache = take(host, &cache_len);
    }
    int32_t rc = load(host, source, cache, cache_len);
    free(cache);
    for (uint32_t frame = 0; frame < 3 && rc == BVJS_OK; frame++) {
        bvjs_render(host, frame, frame * 1000.0 / 30.0);
        free(take(host, &len));
    }
    BvjsStats stats;
    bvjs_stats(host, &stats);
    bvjs_close(host);
    return stats.heap_allocated_bytes;
}

static void with_every_memory_limit(void) {
    for (size_t i = 0; i < BUNDLE_COUNT; i++) {
        uint64_t enough = run(BUNDLES[i], 0);
        CHECK(enough > 0);
        /* Opening takes most of the memory and is the same each time, so step finely only above it. */
        BvjsConfig config = defaults();
        uint64_t host = bvjs_open(&config);
        BvjsStats stats;
        bvjs_stats(host, &stats);
        bvjs_close(host);
        for (uint64_t limit = 1024; i == 0 && limit < stats.heap_allocated_bytes; limit += 499) {
            run(BUNDLES[i], limit);
        }
        for (uint64_t limit = stats.heap_allocated_bytes; limit < enough + 8192; limit += 48) {
            run(BUNDLES[i], limit);
        }
    }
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

int main(void) {
    empty_strings_may_be_null();
    refuses_times_out_of_range();
    with_every_memory_limit();
    printf("host: %d failures\n", failures);
    return failures != 0;
}
