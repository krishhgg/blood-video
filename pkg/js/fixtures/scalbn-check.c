/* Compares bv_scalbn with the same scaling done in integers. check-determinism.sh builds and runs it. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>

double bv_scalbn(double x, int n);

/* |x| * 2^n for a finite x, rounded once to the nearest double, ties to even. */
static uint64_t exact(uint64_t bits, int n) {
    uint64_t fraction = bits & 0xfffffffffffff;
    int exponent = (int)(bits >> 52 & 0x7ff);
    if (exponent == 0 && fraction == 0) return 0;
    if (exponent == 0) {
        exponent = 1;
        while (fraction >> 52 == 0) fraction <<= 1, exponent--;
    } else {
        fraction |= UINT64_C(1) << 52;
    }
    exponent += n;
    if (exponent >= 0x7ff) return UINT64_C(0x7ff) << 52;
    if (exponent > 0) return (uint64_t)exponent << 52 | (fraction & 0xfffffffffffff);
    int drop = 1 - exponent;
    if (drop > 54) return 0;
    uint64_t kept = fraction >> drop;
    uint64_t rest = fraction & ((UINT64_C(1) << drop) - 1);
    uint64_t half = UINT64_C(1) << (drop - 1);
    return kept + (rest > half || (rest == half && (kept & 1)));
}

static long cases, failures;

static void check(uint64_t bits, int n) {
    double x, y;
    uint64_t got;
    memcpy(&x, &bits, sizeof x);
    y = bv_scalbn(x, n);
    memcpy(&got, &y, sizeof got);
    uint64_t want = exact(bits & INT64_MAX, n) | (bits & ~(uint64_t)INT64_MAX);
    cases++;
    if (got != want && failures++ < 5) {
        fprintf(stderr, "scalbn(%a, %d) gives %016" PRIx64 ", not %016" PRIx64 "\n", x, n, got, want);
    }
}

static uint64_t state = 88172645463325252u;

static uint64_t next(void) {
    state ^= state << 13;
    state ^= state >> 7;
    state ^= state << 17;
    return state;
}

int main(void) {
    check(UINT64_C(0x3fe954c42a9b003b), -1024); /* macOS 26.2's own scalbn rounds this one twice */
    for (int i = 0; i < 1000000; i++) {
        uint64_t bits = next();
        if ((bits >> 52 & 0x7ff) == 0x7ff) continue;
        if (i % 8 == 0) bits &= ~(UINT64_C(0x7ff) << 52);              /* subnormal input */
        if (i % 4 == 1) bits &= ~UINT64_C(0) << (next() % 52);         /* few bits, so that ties happen */
        int exponent = (int)(bits >> 52 & 0x7ff);
        check(bits, (int)(next() % 4400) - 2200);
        check(bits, -exponent - (int)(next() % 56) + 1);               /* subnormal result */
    }
    printf("scalbn: %ld of %ld cases differ from the exact result\n", failures, cases);
    return failures != 0;
}
