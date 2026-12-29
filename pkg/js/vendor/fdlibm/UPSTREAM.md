# FDLIBM from FreeBSD msun

- **Source:** https://github.com/freebsd/freebsd-src, tag `release/14.2.0`, commit `c8918d6c7412fce87922e9bd7e4f5c7d7ca96eb7`, folder `lib/msun/src`
- **Licence:** Sun Microsystems' permissive FDLIBM notice, at the top of each file. `k_exp.c` is BSD-2-Clause. `s_scalbn.c` is MIT, from musl.
- **Changes:** `k_exp.c` leaves out the complex function `__ldexp_cexp`, with its include and its mention in a comment. Nothing here calls it, and it needs `sincos`, which macOS does not have. `../../c/scalbn.c` compiles `s_scalbn.c` under our name. `e_pow.c` and `e_rem_pio2.c` each shift one possibly negative number left; they now shift it as unsigned, which gives the same bits and is defined in C. The other `.c` files and `k_log.h` are unmodified. `math_private.h` is ours. It replaces FreeBSD's, turns off fused multiply-add and renames every function to `bv_*`.
