/* Only for fixtures/host-check.c and fixtures/cache-check.c. */
#ifndef BV_TEST_H
#define BV_TEST_H

#include <stddef.h>
#include <stdint.h>

/* What is in a cache. Returns its length, or 0 if it was closed. There is no call that takes these bytes. */
uint64_t bvjs_cache_read(uint64_t cache, uint8_t *out, size_t out_len);

#endif
