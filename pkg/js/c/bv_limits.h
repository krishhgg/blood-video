/* What host.c and engine.c share about the limits of one runtime. */
#ifndef BV_LIMITS_H
#define BV_LIMITS_H

#include <stdbool.h>
#include <stddef.h>

#include "../vendor/quickjs-ng/quickjs.h"

/* Where the text of a function is in the source of its bundle. */
typedef struct BvFunctionText {
    uint32_t start;
    uint32_t len; /* 0 = it has none */
} BvFunctionText;

/* The texts for one cache that a runtime has loaded. They are in the cache. */
typedef struct BvLoadedTexts {
    struct BvLoadedTexts *next;
    struct BvCache *cache;
    const char *source;
    const BvFunctionText *functions;
    uint32_t count;
    uint32_t first; /* number of its first function in this runtime */
} BvLoadedTexts;

typedef struct BvLimits {
    size_t memory; /* 0 = none */
    size_t source;
    BvLoadedTexts *texts; /* newest first */
    bool passed; /* code took more than `memory`, or none was left for bv_watch.c. The runtime must not be used again. */
    bool ran_out; /* an allocation failed since the call began */
    size_t over; /* the most bytes in use beyond `memory` after a block was made, see bv_checked */
    size_t rounding; /* what that block took beyond its size */
} BvLimits;

/* host.c */
BvLimits *bv_limits(JSContext *ctx);
void bv_note_out_of_memory(JSRuntime *rt);
void bv_note_over_limit(JSRuntime *rt, size_t over, size_t rounding);
/* Needs no memory and runs no JavaScript. */
void bv_note_undefined(JSContext *ctx, JSAtom name);
/* For the getter of a global. True if the read of `name` that runs now is a plain one, and not typeof x: then the code gets "x is not defined". */
bool bv_stays_missing(JSAtom name);
#define BV_SOURCE_TOO_LARGE "the source has %zu bytes, more than the limit of %zu (max_source_bytes)"

/* engine.c. Applies the limits to everything that is parsed, also by eval() and new Function(). */
void bv_protect_parser(JSContext *ctx);

/* engine.c. As js_realloc_rt, but it notes a failure, and making a block smaller never fails. */
void *bv_resize(JSRuntime *rt, void *memory, size_t size);

/* engine.c. A cache has no source text, so these keep it for fn.toString(). Functions are numbered as they are nested. */
uint32_t bv_count_functions(JSValueConst code);
/* Fills `out`, which has room for all. False if a text is not in the source. */
bool bv_find_function_texts(JSValueConst code, const char *source, size_t source_len, BvFunctionText *out);
void bv_number_functions(JSValueConst code, const BvLoadedTexts *texts);
/* What JS_ComputeMemoryUsage takes for source text in functions that have none of their own. */
uint64_t bv_text_not_held(JSRuntime *rt);

/* engine.c. Steps of JSON.stringify, for host.c. */
/* The toJSON of an object or a BigInt, or undefined. One that comes from Array.prototype or Object.prototype does not count. */
JSValue bv_to_json(JSContext *ctx, JSValueConst value);
/* Consumes `value`. Gives what is in an object made by Number, String, Boolean or Object(1n), and everything else as it is. */
JSValue bv_unboxed(JSContext *ctx, JSValue value);
/* Also true for a Proxy of an array. -1 with an exception. */
int bv_is_array(JSContext *ctx, JSValueConst value);
bool bv_is_raw_json(JSValueConst value);

#endif
