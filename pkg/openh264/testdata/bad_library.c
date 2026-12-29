/* A library with the function names of OpenH264 that does one thing wrong. The tests build it with
 * -DBAD=n and check that the encoder reports the fault. The table of functions and the positions in
 * the result struct are described in src/encoder.blood. Number 0 has no fault. */
#include <stdint.h>
#include <string.h>

static void *table[9];
static struct { void **functions; } encoder = {table};
static unsigned char units[] = {0, 0, 0, 1, 0x67, 100, 0, 40, 0, 0, 0, 1, 0x68, 9, 0, 0, 0, 1, 0x65, 1, 2, 3};
static int32_t sizes[] = {8, 6, 8};
/* Two units that are each small enough, but not together. */
static unsigned char large[120000];

static void put32(unsigned char *at, int32_t value) { memcpy(at, &value, 4); }
static void put_address(unsigned char *at, const void *value) { memcpy(at, &value, 8); }

static int initialize(void *e, const void *settings) { return BAD == 7 ? -7 : 0; }
static int defaults(void *e, void *settings) { return BAD == 6 ? -6 : 0; }
static int uninitialize(void *e) { return 0; }
static int set_option(void *e, int option, void *value) { return 0; }
static int encode(void *e, const void *picture, unsigned char *result) {
    unsigned char *layer = result + 8;
    put32(result, BAD == 10 ? 129 : BAD == 11 ? -1 : BAD == 12 ? 0 : 1);
    put32(layer + 16, BAD == 13 ? 129 : BAD == 14 ? -1 : 3);
    put_address(layer + 24, BAD == 15 ? 0 : sizes);
    put_address(layer + 32, BAD == 16 ? 0 : units);
    if (BAD == 17) sizes[2] = INT32_MAX;
    if (BAD == 18) sizes[2] = -1;
    if (BAD == 21) {
        large[2] = large[60002] = 1;
        sizes[0] = sizes[1] = 60000;
        put32(layer + 16, 2);
        put_address(layer + 32, large);
    }
    put32(result + 7176, 1);
    return BAD == 19 ? -19 : 0;
}

void WelsGetCodecVersionEx(uint32_t *version) {
    version[0] = BAD == 1 ? 3 : 2;
    version[1] = BAD == 2 ? 6 : 7;
    version[2] = BAD == 3 ? 1 : 0;
}

int WelsCreateSVCEncoder(void **made) {
    table[1] = (void *)initialize;
    table[2] = (void *)defaults;
    table[3] = (void *)uninitialize;
    table[4] = BAD == 9 ? 0 : (void *)encode;
    table[7] = (void *)set_option;
    if (BAD == 8) encoder.functions = 0;
    *made = BAD == 5 ? 0 : &encoder;
    return BAD == 4 ? -42 : 0;
}

#if BAD != 20
void WelsDestroySVCEncoder(void *e) {}
#endif
