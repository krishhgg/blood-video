/* Scripts that ask at a desk while other threads answer, refuse, stop answering or close it. For the sanitizers of check-memory.sh:
 * nothing may leak, no two threads may use the same memory without the lock, and nobody may wait for ever. */
#include "../c/desk.h"
#include "../c/host.h"

#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum { PAIRS = 8, FRAMES = 40 };

static const char BUNDLE[] =
    "const { sizes, visiblePart, computed, fetch, body } = bloodVideo;"
    "const ask = (kind, ...args) => kind === 2 ? computed(...args, 'n'.repeat(args[1])).split(' ').map(Number) : (kind % 2 ? visiblePart : sizes)(...args);"
    "const load = (n) => { const [a, b] = [body(Number(fetch('r'.repeat(n))), n % 2), body(n, true)]; if ((a.byteLength ?? a.length) !== 5000 * n || b !== 'b'.repeat(5000 * n)) throw new Error('wrong bytes'); };"
    "bloodVideo.connect({ waitingFor: () => [], compositions: () => [], async evaluate({ frame }) {"
    "  const ops = await Promise.resolve().then(() => { if (frame % 5 === 0) load(frame); const [a, b] = ask(frame % 4, frame % 3 ? new Uint8Array(1000).fill(frame) : null, frame, 'x'.repeat(frame)); return new Uint8Array([a, b]); })"
    "  .catch((error) => new Uint8Array([255, error.message.length]));"
    "  return { made: true, ops, diagnostics: [], fonts: [], stack: null }; } })";

/* What the thread that answers does with the last question. */
typedef enum Way { ANSWERS, REFUSES, SAYS_NOTHING, CLOSES, WAYS } Way;

typedef struct Pair {
    Way way;
    uint64_t desk;
    int good;
    int32_t last;
} Pair;

static void *ask(void *opaque) {
    Pair *pair = opaque;
    BvjsConfig config = {.max_stack_bytes = 1 << 18, .wait_limit_ms = 1000, .run_limit_ms = 60000};
    uint64_t host = bvjs_open_at(&config, pair->desk);
    if (host == 0) {
        return NULL;
    }
    pair->last = bvjs_load_source(host, (const uint8_t *)"b.js", 4, (const uint8_t *)BUNDLE, strlen(BUNDLE));
    for (uint32_t frame = 0; frame < FRAMES && pair->last == BVJS_OK; frame++) {
        pair->last = bvjs_evaluate(host, (const uint8_t *)"A", 1, (const uint8_t *)"{}", 2, frame, 0, 1);
        uint8_t got[2] = {0};
        if (pair->last == BVJS_OK && bvjs_output_len(host) == 2) {
            bvjs_output_read(host, got, 2);
            pair->good += got[0] == frame && got[1] == (frame % 3 ? frame : 200);
        }
    }
    bvjs_close(host);
    return NULL;
}

/* False if the desk was closed. */
static bool reply(Pair *pair) {
    uint32_t node = bvjs_desk_node(pair->desk);
    size_t len = bvjs_desk_ops_len(pair->desk), fonts_len = bvjs_desk_fonts_len(pair->desk), name_len = bvjs_desk_name_len(pair->desk);
    uint8_t *ops = malloc(len + 1), *fonts = malloc(fonts_len + 1), *name = malloc(name_len + 1);
    bvjs_desk_ops_read(pair->desk, ops, len);
    bvjs_desk_fonts_read(pair->desk, fonts, fonts_len);
    bvjs_desk_name_read(pair->desk, name, name_len);
    bool is_text = node % 4 == 2;
    int32_t about = bvjs_desk_about(pair->desk);
    if (about == BVJS_ABOUT_FETCH || about == BVJS_ABOUT_BODY) {
        size_t body_len = 5000 * (size_t)node;
        uint8_t *body = malloc(body_len + 1);
        memset(body, 'b', body_len);
        char number[32];
        int number_len = snprintf(number, sizeof number, "%zu", name_len);
        if (about == BVJS_ABOUT_FETCH) {
            bvjs_desk_answer_text(pair->desk, (const uint8_t *)number, (size_t)number_len);
        } else {
            bvjs_desk_answer_bytes(pair->desk, body, body_len);
        }
        free(body);
        free(ops);
        free(fonts);
        free(name);
        return true;
    }
    double numbers[] = {node, bvjs_desk_has_ops(pair->desk) ? ops[len - 1] : 200};
    bool right = about == (is_text ? BVJS_ABOUT_COMPUTED : node % 2 ? BVJS_ABOUT_VISIBLE_PART : BVJS_ABOUT_SIZES)
                 && fonts_len == node && name_len == (is_text ? node : 0) && (name_len == 0 || name[name_len - 1] == 'n') && len == (node % 3 ? 1000 : 0);
    free(ops);
    free(fonts);
    free(name);
    if (node + 1 == FRAMES && pair->way == CLOSES) {
        bvjs_desk_close(pair->desk);
        return false;
    }
    if (node + 1 == FRAMES && pair->way == REFUSES) {
        bvjs_desk_refuse(pair->desk, (const uint8_t *)"no", 2);
    } else if (right && !(node + 1 == FRAMES && pair->way == SAYS_NOTHING)) {
        char text[32];
        int text_len = snprintf(text, sizeof text, "%.0f %.0f", numbers[0], numbers[1]);
        if (is_text) {
            bvjs_desk_answer_text(pair->desk, (const uint8_t *)text, (size_t)text_len);
        } else {
            bvjs_desk_answer(pair->desk, numbers, 2);
        }
    }
    return true;
}

static void *work(void *opaque) {
    Pair *pair = opaque;
    pair->desk = bvjs_desk_open();
    pthread_t script;
    if (pair->desk == 0 || pthread_create(&script, NULL, ask, pair) != 0) {
        return NULL;
    }
    int32_t what;
    int ended = 0;
    while ((what = bvjs_desk_next(pair->desk)) != BVJS_DESK_LEFT) {
        ended += what == BVJS_DESK_CALL_ENDED;
        if (what == BVJS_DESK_QUESTION && !reply(pair)) {
            break;
        }
    }
    pthread_join(script, NULL);
    if (pair->way != CLOSES) {
        bvjs_desk_close(pair->desk);
        pair->good += ended == FRAMES ? 0 : -1000;
    }
    return NULL;
}

/* The second frame runs for ever after its answer. */
static void *fetch_slowly(void *opaque) {
    static const char SLOW[] = "bloodVideo.connect({ waitingFor: () => [], compositions: () => [], evaluate({ frame }) { bloodVideo.fetch('');"
                               "  while (frame === 1); return { made: true, ops: new Uint8Array(1), diagnostics: [], fonts: [], stack: null }; } })";
    Pair *pair = opaque;
    BvjsConfig config = {.max_stack_bytes = 1 << 18, .wait_limit_ms = 1000, .run_limit_ms = 1000};
    uint64_t host = bvjs_open_at(&config, pair->desk);
    if (host != 0) {
        pair->good = bvjs_load_source(host, (const uint8_t *)"b.js", 4, (const uint8_t *)SLOW, strlen(SLOW)) == BVJS_OK
                     && bvjs_evaluate(host, (const uint8_t *)"A", 1, (const uint8_t *)"{}", 2, 0, 0, 1) == BVJS_OK;
        pair->last = bvjs_evaluate(host, (const uint8_t *)"A", 1, (const uint8_t *)"{}", 2, 1, 0, 1);
        bvjs_close(host);
    }
    return NULL;
}

/* The time of a fetch does not count toward run_limit_ms, and the limit holds after it. */
static int check_slow_fetch(void) {
    Pair pair = {.desk = bvjs_desk_open()};
    pthread_t script;
    if (pair.desk == 0 || pthread_create(&script, NULL, fetch_slowly, &pair) != 0) {
        return 1;
    }
    for (int32_t what; (what = bvjs_desk_next(pair.desk)) != BVJS_DESK_LEFT;) {
        if (what == BVJS_DESK_QUESTION) {
            nanosleep(&(struct timespec){.tv_sec = 1, .tv_nsec = 500000000}, NULL);
            bvjs_desk_answer_text(pair.desk, (const uint8_t *)"", 0);
        }
    }
    pthread_join(script, NULL);
    bvjs_desk_close(pair.desk);
    if (pair.good != 1 || pair.last != BVJS_RUN_LIMIT) {
        fprintf(stderr, "a slow fetch: %d good, last %d\n", pair.good, (int)pair.last);
        return 1;
    }
    return 0;
}

int main(void) {
    int failures = check_slow_fetch();
    for (int round = 0; round < 5; round++) {
        pthread_t threads[PAIRS];
        Pair pairs[PAIRS] = {0};
        for (int i = 0; i < PAIRS; i++) {
            pairs[i].way = (Way)(i % WAYS);
            if (pthread_create(&threads[i], NULL, work, &pairs[i]) != 0) {
                return 1;
            }
        }
        for (int i = 0; i < PAIRS; i++) {
            pthread_join(threads[i], NULL);
            int good = pairs[i].way == ANSWERS ? FRAMES : FRAMES - 1;
            int32_t last = pairs[i].way == CLOSES ? BVJS_EXCEPTION : BVJS_OK;
            if (pairs[i].good != good || pairs[i].last != last) {
                fprintf(stderr, "way %d: %d good frames, last %d\n", (int)pairs[i].way, pairs[i].good, (int)pairs[i].last);
                failures++;
            }
        }
    }
    printf("desk-check: %d failures\n", failures);
    return failures != 0;
}
