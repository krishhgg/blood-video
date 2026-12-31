#include <stdint.h>
#include <stdlib.h>

#if defined(__GLIBC__)
#include <malloc.h>
#endif

// Tells the C library of Linux to give large blocks back to the system as soon as they are freed. Gives 1 if it took
// both values, and 0 where there is nothing to set.
//
// Without this, the library raises the first value by itself when a mapped block is freed, up to 32 MiB (mallopt(3),
// M_MMAP_THRESHOLD). Then freed pictures stay with the threads that made them. 10 MiB is above a picture of 1920x1080
// in RGBA, 7.9 MiB, and below one of 3840x2160. Setting the first value also stops the library from raising the second
// one, so the second is set too. With the first alone, the ends of the heaps go back and forth all the time.
int32_t bvrender_free_large_blocks(void) {
#if defined(__GLIBC__)
    return mallopt(M_MMAP_THRESHOLD, 10 * 1024 * 1024) == 1 && mallopt(M_TRIM_THRESHOLD, 64 * 1024 * 1024) == 1;
#else
    return 0;
#endif
}
