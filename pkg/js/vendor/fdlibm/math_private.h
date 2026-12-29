/*
 * Blood Video's replacement for FreeBSD's math_private.h. The msun .c files next
 * to this one are unmodified; this header gives them what they need on any
 * 64-bit little-endian target and renames every public function to bv_*, so
 * nothing here can bind to the platform's own math library.
 */
#ifndef BV_MATH_PRIVATE_H
#define BV_MATH_PRIVATE_H

/* arm64 compilers may fuse a * b + c, which rounds once instead of twice. This is
 * -ffp-contract=off for the rest of the file; Blood does not accept that flag. */
#pragma STDC FP_CONTRACT OFF

#include <float.h>
#include <math.h>
#include <stdint.h>
#include <string.h>

#if FLT_EVAL_METHOD != 0
#error "deterministic math needs doubles evaluated as doubles (FLT_EVAL_METHOD == 0)"
#endif

#define acos bv_acos
#define acosh bv_acosh
#define asin bv_asin
#define asinh bv_asinh
#define atan bv_atan
#define atan2 bv_atan2
#define atanh bv_atanh
#define cbrt bv_cbrt
#define cos bv_cos
#define cosh bv_cosh
#define exp bv_exp
#define expm1 bv_expm1
#define hypot bv_hypot
#define log bv_log
#define log10 bv_log10
#define log1p bv_log1p
#define log2 bv_log2
#define pow bv_pow
#define sin bv_sin
#define sinh bv_sinh
#define tan bv_tan
#define tanh bv_tanh
#define __kernel_cos bv_kernel_cos
#define __kernel_rem_pio2 bv_kernel_rem_pio2
#define __kernel_sin bv_kernel_sin
#define __kernel_tan bv_kernel_tan
#define __ldexp_exp bv_ldexp_exp
#define __ldexp_cexp bv_ldexp_cexp

typedef uint32_t bv_u_int32_t;
#define u_int32_t bv_u_int32_t

#undef __weak_reference
#define __weak_reference(sym, alias) _Static_assert(1, "no long double aliases")
/* The one use is `static __inline __always_inline`, so the attribute must not repeat `inline`. */
#undef __always_inline
#define __always_inline __attribute__((__always_inline__))

/* Only the unused complex helper in k_exp.c needs this. */
#ifndef CMPLX
#define CMPLX(re, im) __builtin_complex((double)(re), (double)(im))
#endif

static inline uint64_t bv_bits(double d) {
    uint64_t u;
    memcpy(&u, &d, sizeof u);
    return u;
}

static inline double bv_from_bits(uint64_t u) {
    double d;
    memcpy(&d, &u, sizeof d);
    return d;
}

#define EXTRACT_WORDS(hi, lo, d) \
    do { uint64_t bv_w = bv_bits(d); (hi) = (int32_t)(bv_w >> 32); (lo) = (uint32_t)bv_w; } while (0)
#define EXTRACT_WORD64(w, d) do { (w) = bv_bits(d); } while (0)
#define GET_HIGH_WORD(hi, d) do { (hi) = (int32_t)(bv_bits(d) >> 32); } while (0)
#define GET_LOW_WORD(lo, d) do { (lo) = (uint32_t)bv_bits(d); } while (0)
#define INSERT_WORDS(d, hi, lo) \
    do { (d) = bv_from_bits(((uint64_t)(uint32_t)(hi) << 32) | (uint32_t)(lo)); } while (0)
#define INSERT_WORD64(d, w) do { (d) = bv_from_bits(w); } while (0)
#define SET_HIGH_WORD(d, hi) \
    do { (d) = bv_from_bits((bv_bits(d) & 0xffffffffu) | ((uint64_t)(uint32_t)(hi) << 32)); } while (0)
#define SET_LOW_WORD(d, lo) \
    do { (d) = bv_from_bits((bv_bits(d) & ~(uint64_t)0xffffffffu) | (uint32_t)(lo)); } while (0)

#define STRICT_ASSIGN(type, lval, rval) ((lval) = (type)(rval))
/* NaN payloads are replaced with one canonical NaN in engine.c. */
#define nan_mix(x, y) ((x) + (y))

/* Nearest integer, ties to even, for |x| < 2^51. */
static inline double rnint(double x) {
    return (x + 0x1.8p52) - 0x1.8p52;
}
#define irint(x) ((int)(x))

double acos(double);
double acosh(double);
double asin(double);
double asinh(double);
double atan(double);
double atan2(double, double);
double atanh(double);
double cbrt(double);
double cos(double);
double cosh(double);
double exp(double);
double expm1(double);
double hypot(double, double);
double log(double);
double log10(double);
double log1p(double);
double log2(double);
double pow(double, double);
double sin(double);
double sinh(double);
double tan(double);
double tanh(double);

int __kernel_rem_pio2(double *, double *, int, int, int);
double __kernel_sin(double, double, int);
double __kernel_cos(double, double);
double __kernel_tan(double, double, int);
double __ldexp_exp(double, int);

#endif /* BV_MATH_PRIVATE_H */
