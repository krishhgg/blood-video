// Counts the calls that let the CPU reach pixels, in every library of a process, Apple's included.
// Not part of the package: it checks the claim without the package's own counter.
//
//   clang -O2 -dynamiclib -framework CoreVideo -framework IOSurface -framework Metal \
//       -framework Foundation -o count_reads.dylib count_reads.m
//   DYLD_INSERT_LIBRARIES=./count_reads.dylib ./encode_check encode gpu 1080 150 20 out.h264
//
// This is Objective-C because dyld reads replacements from a Mach-O __interpose section, which
// Blood cannot emit. It sees only this process.
//
// What it does not see:
// - copies that a compiler wrote inline;
// - a Metal blit into a shared MTLBuffer that the CPU then reads through `contents`;
// - reads through IOSurfaceGetBaseAddress or CVPixelBufferGetBaseAddress without a lock.
// It may count one texture read twice, when Metal's short read method calls the long one.
#import <CoreVideo/CoreVideo.h>
#import <IOSurface/IOSurface.h>
#import <Metal/Metal.h>
#import <dlfcn.h>
#import <objc/runtime.h>
#import <stdatomic.h>

#define REPLACE(new, old) \
    __attribute__((used, section("__DATA,__interpose"))) static const void *pair_##old[2] = {(void *)new, (void *)old}

static atomic_ulong buffer_locks, surface_locks, texture_reads, copied, shown;

static void say_caller(const char *what, void *address) {
    Dl_info info;
    if (atomic_fetch_add(&shown, 1) >= 4 || !dladdr(address, &info)) return;
    const char *slash = strrchr(info.dli_fname, '/');
    fprintf(stderr, "count_reads: %s called from %s\n", what, slash ? slash + 1 : info.dli_fname);
}

static CVReturn lock_buffer(CVPixelBufferRef buffer, CVPixelBufferLockFlags flags) {
    atomic_fetch_add(&buffer_locks, 1);
    say_caller("CVPixelBufferLockBaseAddress", __builtin_return_address(0));
    return CVPixelBufferLockBaseAddress(buffer, flags);
}
REPLACE(lock_buffer, CVPixelBufferLockBaseAddress);

static kern_return_t lock_surface(IOSurfaceRef surface, IOSurfaceLockOptions options, uint32_t *seed) {
    atomic_fetch_add(&surface_locks, 1);
    say_caller("IOSurfaceLock", __builtin_return_address(0));
    return IOSurfaceLock(surface, options, seed);
}
REPLACE(lock_surface, IOSurfaceLock);

static void *count_copy(void *to, const void *from, size_t size) {
    atomic_fetch_add_explicit(&copied, size, memory_order_relaxed);
    return memcpy(to, from, size);
}
REPLACE(count_copy, memcpy);

static void *count_move(void *to, const void *from, size_t size) {
    atomic_fetch_add_explicit(&copied, size, memory_order_relaxed);
    return memmove(to, from, size);
}
REPLACE(count_move, memmove);

typedef void (*Read)(id, SEL, void *, NSUInteger, MTLRegion, NSUInteger);
typedef void (*ReadSlice)(id, SEL, void *, NSUInteger, NSUInteger, MTLRegion, NSUInteger, NSUInteger);
static Read read_texture;
static ReadSlice read_slice;

static void count_read(id self, SEL name, void *to, NSUInteger row, MTLRegion region, NSUInteger level) {
    atomic_fetch_add(&texture_reads, 1);
    read_texture(self, name, to, row, region, level);
}
static void count_read_slice(id self, SEL name, void *to, NSUInteger row, NSUInteger image, MTLRegion region, NSUInteger level, NSUInteger slice) {
    atomic_fetch_add(&texture_reads, 1);
    read_slice(self, name, to, row, image, region, level, slice);
}

__attribute__((constructor)) static void start(void) {
    @autoreleasepool {
        id<MTLDevice> device = MTLCreateSystemDefaultDevice();
        MTLTextureDescriptor *d = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm width:1 height:1 mipmapped:NO];
        Class c = [[device newTextureWithDescriptor:d] class];
        Method a = class_getInstanceMethod(c, @selector(getBytes:bytesPerRow:fromRegion:mipmapLevel:));
        Method b = class_getInstanceMethod(c, @selector(getBytes:bytesPerRow:bytesPerImage:fromRegion:mipmapLevel:slice:));
        if (!a || !b) { fprintf(stderr, "count_reads: cannot watch texture reads\n"); exit(1); }
        read_texture = (Read)method_setImplementation(a, (IMP)count_read);
        read_slice = (ReadSlice)method_setImplementation(b, (IMP)count_read_slice);
    }
}

__attribute__((destructor)) static void stop(void) {
    fprintf(stderr, "count_reads: pixel_buffer_locks=%lu surface_locks=%lu texture_reads=%lu bytes_copied=%lu\n",
            atomic_load(&buffer_locks), atomic_load(&surface_locks), atomic_load(&texture_reads), atomic_load(&copied));
}
