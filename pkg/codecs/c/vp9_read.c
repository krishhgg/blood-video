// The part of libvpx that src/vp9_read.blood calls to decode.
#if !__has_include(<vpx/vpx_decoder.h>)
#error "The VP9 library is missing. Build it once with: bash pkg/codecs/build.sh"
#endif
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <vpx/vp8dx.h>
#include <vpx/vpx_decoder.h>

enum { MOST_BUFFERS = VP9_MAXIMUM_REF_BUFFERS + VPX_MAXIMUM_WORK_BUFFERS };

struct bvvp9_reader {
    vpx_codec_ctx_t codec;
    uint32_t width, height;
    // The memory for its pictures is ours: at most one buffer for each frame, and none larger than `most`.
    uint8_t *buffers[MOST_BUFFERS];
    uint64_t most;
    uint32_t taken, given;
    // The buffer of the frame that is decoded now.
    uint8_t *current;
    int may_take;
    int32_t refused;
};

// What bvvp9_read gives besides the numbers of libvpx, which are not negative.
enum { NO_PICTURE = -1, EXTRA_PICTURE = -2, OTHER_PICTURE = -3, CORRUPTED = -4, SECOND_FRAME = -5, TOO_MUCH = -6 };

// libvpx asks for the memory of the next frame, and wants it filled with zeros.
static int take_buffer(void *reader, size_t size, vpx_codec_frame_buffer_t *out) {
    struct bvvp9_reader *d = reader;
    int i = 0;
    while (i < MOST_BUFFERS && d->buffers[i]) i++;
    if (d->refused) return -1;
    if (!d->may_take) {
        d->refused = SECOND_FRAME;
        return -1;
    }
    if (size > d->most || i == MOST_BUFFERS) {
        d->refused = TOO_MUCH;
        return -1;
    }
    if (!(d->buffers[i] = calloc(1, size))) {
        d->refused = VPX_CODEC_MEM_ERROR;
        return -1;
    }
    d->taken++;
    d->may_take = 0;
    d->current = out->data = d->buffers[i];
    out->size = size;
    out->priv = d->buffers[i];
    return 0;
}

// No later frame needs the picture.
static int give_buffer_back(void *reader, vpx_codec_frame_buffer_t *buffer) {
    struct bvvp9_reader *d = reader;
    for (int i = 0; i < MOST_BUFFERS; i++) {
        if (!buffer->priv || d->buffers[i] != buffer->priv) continue;
        free(d->buffers[i]);
        d->given++;
        d->buffers[i] = NULL;
        buffer->data = NULL;
        buffer->priv = NULL;
        return 0;
    }
    return -1;
}

// Gives the number of buffers that were taken and are not free again, so 0.
uint32_t bvvp9_read_close(struct bvvp9_reader *d) {
    vpx_codec_destroy(&d->codec);
    for (int i = 0; i < MOST_BUFFERS; i++) {
        if (!d->buffers[i]) continue;
        free(d->buffers[i]);
        d->given++;
    }
    uint32_t left = d->taken - d->given;
    free(d);
    return left;
}

// Gives NULL and a status if libvpx refuses. The caller counts with `buffers` buffers of at most `most` bytes.
struct bvvp9_reader *bvvp9_read_open(uint32_t width, uint32_t height, uint32_t threads, uint32_t buffers, uint64_t most, int32_t *status) {
    if (buffers != MOST_BUFFERS) {
        *status = VPX_CODEC_INVALID_PARAM;
        return NULL;
    }
    struct bvvp9_reader *d = calloc(1, sizeof *d);
    if (!d) {
        *status = VPX_CODEC_MEM_ERROR;
        return NULL;
    }
    d->width = width;
    d->height = height;
    d->most = most;
    vpx_codec_dec_cfg_t c = {.threads = threads, .w = width, .h = height};
    *status = vpx_codec_dec_init(&d->codec, vpx_codec_vp9_dx(), &c, 0);
    if (*status) {
        free(d);
        return NULL;
    }
    if ((*status = vpx_codec_set_frame_buffer_functions(&d->codec, take_buffer, give_buffer_back, d))) {
        bvvp9_read_close(d);
        return NULL;
    }
    return d;
}

static uint8_t *copy_plane(uint8_t *to, const uint8_t *from, int stride, uint32_t width, uint32_t rows) {
    for (uint32_t y = 0; y < rows; y++, to += width, from += stride) memcpy(to, from, width);
    return to;
}

// Decodes one frame. libvpx skips zeros after its end, and takes other bytes for a next frame. Nobody has checked
// that one, so it is refused. `again` says that the frame only shows an earlier one. If it is shown, its picture goes to `out` as I420 without padding. `room` is the
// size of `out`: that of the picture, or 0 if nobody wants it.
int32_t bvvp9_read(struct bvvp9_reader *d, const uint8_t *data, uint32_t size, uint32_t shown, uint32_t again, uint8_t *out, uint64_t room) {
    d->current = NULL;
    d->may_take = !again;
    int32_t status = vpx_codec_decode(&d->codec, data, size, NULL, 0);
    if (d->refused) return d->refused;
    if (status) return status;
    int corrupted = 0;
    status = vpx_codec_control(&d->codec, VP8D_GET_FRAME_CORRUPTED, &corrupted);
    if (status) return status;
    if (corrupted) return CORRUPTED;

    vpx_codec_iter_t next = NULL;
    const vpx_image_t *p = vpx_codec_get_frame(&d->codec, &next);
    if (!p) return shown ? NO_PICTURE : 0;
    if (!shown) return EXTRA_PICTURE;
    // Bytes at the end can also ask for an earlier picture, which takes no buffer.
    if (!again && p->fb_priv != d->current) return SECOND_FRAME;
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
