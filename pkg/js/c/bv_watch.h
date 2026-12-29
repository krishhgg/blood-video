/* Finds built-in objects that a project changed after it was loaded. host.c calls it, engine.c includes bv_watch.c. */
#ifndef BV_WATCH_H
#define BV_WATCH_H

#include "../vendor/quickjs-ng/quickjs.h"

typedef struct BvWatch BvWatch;

typedef struct BvChange {
    char name[192];   /* such as Array.prototype.push. Longer names are cut. */
    const char *what; /* such as "it was deleted" */
} BvChange;

/* Lists the built-in objects of a new context. NULL if there is no memory. */
BvWatch *bv_watch_open(JSContext *ctx);
/* Takes the objects as they are now for right. May be called again. -1 without memory, and then only bv_watch_close is allowed. */
int bv_watch_accept(JSContext *ctx, BvWatch *w);
/* Fills `out` with at most `max` changes, one for each object. Returns how many. Runs no JavaScript, needs no memory. */
int bv_watch_check(JSContext *ctx, const BvWatch *w, BvChange *out, int max);
void bv_watch_close(JSContext *ctx, BvWatch *w);

#endif
