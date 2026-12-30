// The part of libvpx that src/vp9_read.blood calls to decode.
#if !__has_include(<vpx/vpx_decoder.h>)
#error "The VP9 library is missing. Build it once with: bash pkg/codecs/build.sh"
#endif
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <vpx/vp8dx.h>
#include <vpx/vpx_decoder.h>

struct bvvp9_reader {
    vpx_codec_ctx_t codec;
    uint32_t width, height;
};

// What bvvp9_read gives besides the numbers of libvpx, which are not negative.
enum { NO_PICTURE = -1, EXTRA_PICTURE = -2, OTHER_PICTURE = -3, CORRUPTED = -4 };

void bvvp9_read_close(struct bvvp9_reader *d) {
    vpx_codec_destroy(&d->codec);
    free(d);
}

// Gives NULL and a status if libvpx refuses.
struct bvvp9_reader *bvvp9_read_open(uint32_t width, uint32_t height, uint32_t threads, int32_t *status) {
    struct bvvp9_reader *d = calloc(1, sizeof *d);
    if (!d) {
        *status = VPX_CODEC_MEM_ERROR;
        return NULL;
    }
    d->width = width;
    d->height = height;
    vpx_codec_dec_cfg_t c = {.threads = threads, .w = width, .h = height};
    *status = vpx_codec_dec_init(&d->codec, vpx_codec_vp9_dx(), &c, 0);
    if (*status) {
        free(d);
        return NULL;
    }
    return d;
}

static uint8_t *copy_plane(uint8_t *to, const uint8_t *from, int stride, uint32_t width, uint32_t rows) {
    for (uint32_t y = 0; y < rows; y++, to += width, from += stride) memcpy(to, from, width);
    return to;
}

// Decodes one frame. If it is shown, its picture goes to `out` as I420 without padding. `room` is the
// size of `out`: that of the picture, or 0 if nobody wants it.
int32_t bvvp9_read(struct bvvp9_reader *d, const uint8_t *data, uint32_t size, uint32_t shown, uint8_t *out, uint64_t room) {
    int32_t status = vpx_codec_decode(&d->codec, data, size, NULL, 0);
    if (status) return status;
    int corrupted = 0;
    status = vpx_codec_control(&d->codec, VP8D_GET_FRAME_CORRUPTED, &corrupted);
    if (status) return status;
    if (corrupted) return CORRUPTED;

    vpx_codec_iter_t next = NULL;
    const vpx_image_t *p = vpx_codec_get_frame(&d->codec, &next);
    if (!p) return shown ? NO_PICTURE : 0;
    if (!shown) return EXTRA_PICTURE;
    if (p->fmt != VPX_IMG_FMT_I420 || p->bit_depth != 8 || p->d_w != d->width || p->d_h != d->height) return OTHER_PICTURE;
    if (room) {
        uint32_t half_width = (d->width + 1) / 2, half_height = (d->height + 1) / 2;
        if (room != (uint64_t)d->width * d->height + 2 * (uint64_t)half_width * half_height) return VPX_CODEC_INVALID_PARAM;
        out = copy_plane(out, p->planes[VPX_PLANE_Y], p->stride[VPX_PLANE_Y], d->width, d->height);
        out = copy_plane(out, p->planes[VPX_PLANE_U], p->stride[VPX_PLANE_U], half_width, half_height);
        copy_plane(out, p->planes[VPX_PLANE_V], p->stride[VPX_PLANE_V], half_width, half_height);
    }
    return vpx_codec_get_frame(&d->codec, &next) ? EXTRA_PICTURE : 0;
}
