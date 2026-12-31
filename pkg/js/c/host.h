/* C side of bvideo.js. One host owns one QuickJS-ng runtime and context. Any
 * thread may call it, one at a time. Caches belong to the process: any number of threads may use them at once,
 * and one lock guards the list of them. Nothing here creates threads. */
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
#define BVJS_STALLED 7
#define BVJS_WAIT_LIMIT 8
#define BVJS_RUN_LIMIT 9
#define BVJS_NOT_CONNECTED 10
#define BVJS_FAILED 11
#define BVJS_TEXT_NOT_FOUND 12 /* a fault of ours: bvjs_compile did not find a function in the source */

#define BVJS_USED_RANDOM 1u
#define BVJS_USED_DATE 2u
#define BVJS_LEFT_TIMERS 4u

/* What bloodVideo.time says to the bundle: nothing, "asks" or "video". */
#define BVJS_TIME_STOPS 0u
#define BVJS_TIME_ASKS 1u
#define BVJS_TIME_FOLLOWS_VIDEO 2u

typedef struct BvjsConfig {
    uint64_t max_stack_bytes;
    uint64_t memory_limit_bytes; /* 0 = no limit. The parser may take more, and one block may go over by its rounding, see README.md. */
    uint64_t max_source_bytes;   /* also for eval() and new Function(), but not for a cache, 0 = BVJS_MAX_SOURCE */
    uint64_t random_seed;
    double epoch_ms;
    double wait_limit_ms; /* virtual time one frame may wait for */
    double run_limit_ms;  /* real time one call may run for, 0 = no limit */
    uint64_t time;        /* BVJS_TIME_*, any other value counts as BVJS_TIME_STOPS */
    uint64_t only_fixed;  /* not 0: of the questions at a desk, there are only those whose answer is the same in every frame */
} BvjsConfig;

#define BVJS_MAX_SOURCE (UINT64_C(8) << 20)

typedef struct BvjsStats {
    uint64_t heap_used_bytes;
    uint64_t heap_allocated_bytes;
    uint64_t object_count;
    uint64_t stack_limit_bytes;
    uint64_t used_inputs; /* BVJS_USED_* and BVJS_LEFT_* since open */
    /* The most that was in use beyond memory_limit_bytes after a block was made, and what that block took beyond its size.
     * The first is never larger. For tests. */
    uint64_t over_limit_bytes;
    uint64_t block_rounding_bytes;
} BvjsStats;

/* Clocks count nanoseconds in 64 bits, so times outside these bounds are refused, NaN included. */
#define BVJS_MAX_EPOCH_MS 8e12 /* either side of 1970: the years 1716 to 2223 */
#define BVJS_MAX_TIME_MS 1e11  /* three years */

/* 0 if bvjs_open accepts the config, else one of these. */
#define BVJS_BAD_EPOCH 1
#define BVJS_BAD_WAIT_LIMIT 2
#define BVJS_BAD_RUN_LIMIT 3
int32_t bvjs_config_problem(const BvjsConfig *config);
/* 0 if memory ran out or the config has a problem. */
uint64_t bvjs_open(const BvjsConfig *config);
/* The same, and bloodVideo.sizes() asks at this desk of desk.h. 0 also if the desk is closed. */
uint64_t bvjs_open_at(const BvjsConfig *config, uint64_t desk);
/* 1 if the bundle has called bloodVideo.usesTime() since bvjs_open, else 0. Also after a call that failed. */
int32_t bvjs_uses_time(uint64_t host);
void bvjs_close(uint64_t host);

/* After BVJS_OUT_OF_MEMORY, _EXCEPTION, _BAD_FRAME_RESULT, _STALLED, _WAIT_LIMIT or _RUN_LIMIT from a
 * call that ran the bundle, every later call returns BVJS_FAILED. */

/* Compiles a bundle without running it, and gives the number of a cache, or 0 with an error. Every number that was given
 * needs one bvjs_cache_close. */
int32_t bvjs_compile(uint64_t host, const uint8_t *name, size_t name_len,
                     const uint8_t *source, size_t source_len, uint64_t *cache);
/* Puts the text, which must be UTF-8, into bloodVideo.inputProps. It does not look at it. BVJS_BAD_INPUT after a load has
 * begun. After any error, what was there before stays, so do not load the bundle then. */
int32_t bvjs_set_input_props(uint64_t host, const uint8_t *props, size_t props_len);
/* The same for bloodVideo.metadata. */
int32_t bvjs_set_metadata(uint64_t host, const uint8_t *metadata, size_t metadata_len);
/* Runs a bundle from a cache. Several threads may do this with the same cache at once. BVJS_BAD_CACHE if it was closed. */
int32_t bvjs_load(uint64_t host, uint64_t cache);
int32_t bvjs_load_source(uint64_t host, const uint8_t *name, size_t name_len,
                         const uint8_t *source, size_t source_len);
/* Runtimes that have loaded the cache go on. Does nothing for a number that was closed. */
void bvjs_cache_close(uint64_t cache);
/* Once after a failed load: what the handler of bloodVideo.onFailedLoad returns, as JSON in the output. An error if there is none,
 * if the load failed for lack of memory or time, or if the handler fails. Every other call still returns BVJS_FAILED. */
int32_t bvjs_load_problems(uint64_t host);
int32_t bvjs_render(uint64_t host, uint32_t frame, double time_ms);

/* The frame handler may return a promise. Rendering then runs timers in virtual time until it settles. */

/* JSON list of compositions in the output. The request has a composition and overrides, which are JSON, if their lengths are not 0. */
int32_t bvjs_compositions(uint64_t host, const uint8_t *composition, size_t composition_len,
                          const uint8_t *overrides_json, size_t overrides_len, const uint8_t *props_json, size_t props_len);
/* SceneOps bytes in the output, a JSON list in the diagnostics, and { made, fonts, stack } as JSON in the details. */
int32_t bvjs_evaluate(uint64_t host, const uint8_t *composition, size_t composition_len,
                      const uint8_t *props_json, size_t props_len, uint32_t frame, double time_ms);
uint64_t bvjs_diagnostics_len(uint64_t host);
uint64_t bvjs_diagnostics_read(uint64_t host, uint8_t *out, size_t out_len);
uint64_t bvjs_details_len(uint64_t host);
uint64_t bvjs_details_read(uint64_t host, uint8_t *out, size_t out_len);

/* Bytes of the last call: the frame or list if it returned BVJS_OK, else the error text. */
/* For a caller that finds the result of a call wrong. Every later call then returns BVJS_FAILED. */
void bvjs_mark_failed(uint64_t host);

uint64_t bvjs_output_len(uint64_t host);
uint64_t bvjs_output_read(uint64_t host, uint8_t *out, size_t out_len);

/* Console lines since the last bvjs_log_clear: u8 level, u32 length (little endian), UTF-8 text. */
uint64_t bvjs_log_len(uint64_t host);
uint64_t bvjs_log_read(uint64_t host, uint8_t *out, size_t out_len);
void bvjs_log_clear(uint64_t host);

void bvjs_stats(uint64_t host, BvjsStats *out);

#endif
