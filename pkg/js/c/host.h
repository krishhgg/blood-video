/* C side of bvideo.js. One host owns one QuickJS-ng runtime and context. It
 * creates no threads and takes no locks: any thread may call it, one at a time. */
#ifndef BVJS_HOST_H
#define BVJS_HOST_H

#include <stddef.h>
#include <stdint.h>

#define BVJS_OK 0
#define BVJS_BAD_INPUT 1
#define BVJS_OUT_OF_MEMORY 2
#define BVJS_EXCEPTION 3
#define BVJS_BAD_CACHE 4
#define BVJS_NO_FRAME_HANDLER 5
#define BVJS_BAD_FRAME_RESULT 6

typedef struct BvjsConfig {
    uint64_t max_stack_bytes;
    uint64_t memory_limit_bytes; /* 0 = no limit. The parser may take more, see README.md. */
    uint64_t max_source_bytes;   /* also for eval() and new Function(), 0 = BVJS_MAX_SOURCE */
    uint64_t random_seed;
    double epoch_ms;
} BvjsConfig;

#define BVJS_MAX_SOURCE (UINT64_C(8) << 20)

typedef struct BvjsStats {
    uint64_t heap_used_bytes;
    uint64_t heap_allocated_bytes;
    uint64_t object_count;
    uint64_t stack_limit_bytes;
} BvjsStats;

/* Clocks count nanoseconds in 64 bits, so times outside these bounds are refused, NaN included. */
#define BVJS_MAX_EPOCH_MS 8e12 /* either side of 1970: the years 1716 to 2223 */
#define BVJS_MAX_TIME_MS 1e11  /* three years */

/* 0 if bvjs_open accepts the config, else BVJS_BAD_EPOCH. */
#define BVJS_BAD_EPOCH 1
int32_t bvjs_config_problem(const BvjsConfig *config);
/* 0 if memory ran out or the config has a problem. */
uint64_t bvjs_open(const BvjsConfig *config);
void bvjs_close(uint64_t host);

/* Runs a bundle. `cache` comes from bvjs_compile for the same name and source, or is empty. */
int32_t bvjs_load(uint64_t host, const uint8_t *name, size_t name_len,
                  const uint8_t *source, size_t source_len,
                  const uint8_t *cache, size_t cache_len);
int32_t bvjs_compile(uint64_t host, const uint8_t *name, size_t name_len,
                     const uint8_t *source, size_t source_len);
int32_t bvjs_render(uint64_t host, uint32_t frame, double time_ms);

/* Bytes of the last call: the frame or cache if it returned BVJS_OK, else the error text. */
uint64_t bvjs_output_len(uint64_t host);
uint64_t bvjs_output_read(uint64_t host, uint8_t *out, size_t out_len);

void bvjs_stats(uint64_t host, BvjsStats *out);

#endif
