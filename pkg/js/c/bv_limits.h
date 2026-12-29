/* What host.c and engine.c share about the limits of one runtime. */
#ifndef BV_LIMITS_H
#define BV_LIMITS_H

#include <stdbool.h>
#include <stddef.h>

#include "../vendor/quickjs-ng/quickjs.h"

typedef struct BvLimits {
    size_t memory; /* 0 = none */
    size_t source;
    bool passed; /* code took more than `memory`. The runtime must not be used again. */
    bool ran_out; /* an allocation failed since the call began */
} BvLimits;

/* host.c */
BvLimits *bv_limits(JSContext *ctx);
void bv_note_out_of_memory(JSRuntime *rt);
#define BV_SOURCE_TOO_LARGE "the source has %zu bytes, more than the limit of %zu (max_source_bytes)"

/* engine.c. Applies the limits to everything that is parsed, also by eval() and new Function(). */
void bv_protect_parser(JSContext *ctx);

#endif
