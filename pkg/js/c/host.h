/* C side of bvideo.js. One host owns one QuickJS-ng runtime and context. It
 * creates no threads and takes no locks: any thread may call it, one at a time. */
#ifndef BVJS_HOST_H
#define BVJS_HOST_H

#include <stddef.h>
#include <stdint.h>

#define BVJS_OK 0
#define BVJS_INVALID_ARG 1
#define BVJS_OUT_OF_MEMORY 2
#define BVJS_EXCEPTION 3
#define BVJS_BAD_BYTECODE 4
#define BVJS_NO_FRAME_HANDLER 5
#define BVJS_BAD_FRAME_RESULT 6

typedef struct BvjsConfig {
    uint64_t max_stack_bytes;
    uint64_t memory_limit_bytes; /* 0 = no limit */
    uint64_t random_seed;
    double epoch_ms;
} BvjsConfig;

typedef struct BvjsStats {
    uint64_t heap_used_bytes;
    uint64_t heap_allocated_bytes;
    uint64_t object_count;
    uint64_t stack_limit_bytes;
} BvjsStats;

uint64_t bvjs_open(const BvjsConfig *config);
void bvjs_close(uint64_t host);

int32_t bvjs_load(uint64_t host, const uint8_t *name, size_t name_len,
                  const uint8_t *source, size_t source_len);
int32_t bvjs_compile(uint64_t host, const uint8_t *name, size_t name_len,
                     const uint8_t *source, size_t source_len);
int32_t bvjs_load_bytecode(uint64_t host, const uint8_t *code, size_t code_len);
int32_t bvjs_render(uint64_t host, uint32_t frame, double time_ms);

/* Bytes of the last call: the frame or bytecode if it returned BVJS_OK, else the error text. */
uint64_t bvjs_output_len(uint64_t host);
uint64_t bvjs_output_read(uint64_t host, uint8_t *out, size_t out_len);

void bvjs_stats(uint64_t host, BvjsStats *out);

#endif
