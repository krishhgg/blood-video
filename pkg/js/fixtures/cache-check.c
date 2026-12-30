/* Many threads load one cache while another closes it. check-memory.sh runs this under the thread sanitizer, and under the
 * address and leak sanitizers. */
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

#include "../c/bv_test.h"
#include "../c/host.h"

#define THREADS 8
#define ROUNDS 40

static const char SOURCE[] =
    "function shown() { return 'a text that only the cache has' }"
    "bloodVideo.onFrame((f) => Uint8Array.from(f + String(shown), (c) => c.charCodeAt(0)))";
static const char EXPECTED[] = "3function shown() { return 'a text that only the cache has' }";
static const BvjsConfig CONFIG = {.max_stack_bytes = 1 << 18, .wait_limit_ms = 1000};

static int failures; /* with the __atomic built-ins */
static int loaded;   /* the same */
static uint64_t cache;
static pthread_barrier_t start;

#define CHECK(condition) \
    do { \
        if (!(condition)) { \
            fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #condition); \
            __atomic_fetch_add(&failures, 1, __ATOMIC_RELAXED); \
        } \
    } while (0)

/* Without one of the threads, the others would wait at the barrier for ever. So this ends the process at once. */
#define REQUIRE(condition) \
    do { \
        if (!(condition)) { \
            fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #condition); \
            _exit(1); \
        } \
    } while (0)

/* In a runtime of its own, which is gone afterwards. */
static uint64_t compile(void) {
    uint64_t id;
    uint64_t host = bvjs_open(&CONFIG);
    CHECK(bvjs_compile(host, (const uint8_t *)"a.js", 4, (const uint8_t *)SOURCE, sizeof SOURCE - 1, &id) == BVJS_OK);
    bvjs_close(host);
    return id;
}

static void check_frame(uint64_t host) {
    uint8_t out[sizeof EXPECTED];
    CHECK(bvjs_render(host, 3, 100) == BVJS_OK);
    CHECK(bvjs_output_len(host) == sizeof EXPECTED - 1);
    CHECK(bvjs_output_read(host, out, sizeof out) == sizeof EXPECTED - 1 && memcmp(out, EXPECTED, sizeof EXPECTED - 1) == 0);
}

static void *load_and_render(void *unused) {
    (void)unused;
    uint64_t host = bvjs_open(&CONFIG);
    pthread_barrier_wait(&start);
    int32_t rc = bvjs_load(host, cache);
    if (rc == BVJS_OK) {
        __atomic_fetch_add(&loaded, 1, __ATOMIC_RELAXED);
        check_frame(host); /* The cache may be closed by now. */
    } else {
        CHECK(rc == BVJS_BAD_CACHE);
    }
    bvjs_close(host);
    return NULL;
}

static void load_at_once(bool close_meanwhile) {
    pthread_t threads[THREADS];
    cache = compile();
    __atomic_store_n(&loaded, 0, __ATOMIC_RELAXED);
    REQUIRE(pthread_barrier_init(&start, NULL, THREADS + 1) == 0);
    for (int i = 0; i < THREADS; i++) {
        REQUIRE(pthread_create(&threads[i], NULL, load_and_render, NULL) == 0);
    }
    pthread_barrier_wait(&start);
    if (close_meanwhile) {
        bvjs_cache_close(cache);
    }
    for (int i = 0; i < THREADS; i++) {
        pthread_join(threads[i], NULL);
    }
    CHECK(close_meanwhile || loaded == THREADS);
    bvjs_cache_close(cache);
    pthread_barrier_destroy(&start);
}

static void a_closed_number_finds_nothing(void) {
    uint64_t old = compile();
    uint64_t host = bvjs_open(&CONFIG);
    uint64_t other = bvjs_open(&CONFIG);
    CHECK(bvjs_load(host, old) == BVJS_OK);
    bvjs_cache_close(old);
    CHECK(bvjs_load(other, old) == BVJS_BAD_CACHE); /* `host` still uses it. */
    CHECK(bvjs_cache_read(old, NULL, 0) == 0);
    check_frame(host);
    bvjs_close(host);
    uint64_t next = compile();
    CHECK(next != old);
    CHECK(bvjs_load(other, old) == BVJS_BAD_CACHE);
    bvjs_cache_close(old);
    bvjs_cache_close(0);
    bvjs_cache_close(UINT64_MAX);
    CHECK(bvjs_load(other, next) == BVJS_OK); /* Nothing has run before, and `next` is still there. */
    check_frame(other);
    bvjs_cache_close(next);
    bvjs_close(other);
}

int main(void) {
    a_closed_number_finds_nothing();
    for (int i = 0; i < ROUNDS; i++) {
        load_at_once(i % 2 == 1);
    }
    printf("caches: %d failures\n", failures);
    return failures != 0;
}
