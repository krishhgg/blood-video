// The part of libvpx that src/vp9.blood calls. The settings and results of libvpx are structs that
// only its headers describe, so this file fills and reads them.
#if !__has_include(<vpx/vpx_encoder.h>)
#error "The VP9 library is missing. Build it once with: bash pkg/codecs/build.sh"
#endif
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <vpx/vp8cx.h>
#include <vpx/vpx_encoder.h>

struct bvvp9 {
    vpx_codec_ctx_t codec;
    vpx_codec_iter_t next;
    uint32_t width, height;
};

struct bvvp9_settings {
    uint32_t width, height;
    uint32_t rate_num, rate_den;
    uint32_t quality, speed, key_interval, threads;
};

struct bvvp9_plane {
    uint64_t offset, stride;
};

struct bvvp9_packet {
    const uint8_t *data;
    uint64_t size;
    int64_t number;
    uint32_t key;
    uint32_t unused;
};

const char *bvvp9_version(void) { return vpx_codec_version_str(); }

const char *bvvp9_reason(int32_t status) { return vpx_codec_err_to_string((vpx_codec_err_t)status); }

void bvvp9_close(struct bvvp9 *e) {
    vpx_codec_destroy(&e->codec);
    free(e);
}

// Gives NULL and a status if libvpx refuses the settings.
struct bvvp9 *bvvp9_open(const struct bvvp9_settings *s, int32_t *status) {
    vpx_codec_enc_cfg_t c;
    *status = vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &c, 0);
    if (*status) return NULL;
    c.g_w = s->width;
    c.g_h = s->height;
    // One tick is one picture. Our own times do not go through libvpx.
    c.g_timebase.num = (int)s->rate_den;
    c.g_timebase.den = (int)s->rate_num;
    c.g_threads = s->threads;
    // The picture itself and 24 after it, which libvpx looks at before it encodes the first.
    c.g_lag_in_frames = 25;
    c.rc_end_usage = VPX_Q;
    c.kf_max_dist = s->key_interval;

    struct bvvp9 *e = calloc(1, sizeof *e);
    if (!e) {
        *status = VPX_CODEC_MEM_ERROR;
        return NULL;
    }
    e->width = s->width;
    e->height = s->height;
    *status = vpx_codec_enc_init(&e->codec, vpx_codec_vp9_cx(), &c, 0);
    if (*status) {
        free(e);
        return NULL;
    }
    if ((*status = vpx_codec_control(&e->codec, VP8E_SET_CPUUSED, (int)s->speed)) ||
        (*status = vpx_codec_control(&e->codec, VP8E_SET_CQ_LEVEL, s->quality)) ||
        // Up to 4 columns, which different threads can encode.
        (*status = vpx_codec_control(&e->codec, VP9E_SET_TILE_COLUMNS, 2)) ||
        (*status = vpx_codec_control(&e->codec, VP9E_SET_ROW_MT, 1u)) ||
        (*status = vpx_codec_control(&e->codec, VP9E_SET_COLOR_SPACE, VPX_CS_BT_709)) ||
        (*status = vpx_codec_control(&e->codec, VP9E_SET_COLOR_RANGE, VPX_CR_STUDIO_RANGE))) {
        bvvp9_close(e);
        return NULL;
    }
    return e;
}

// Encodes the I420 picture with this number. libvpx copies it. Without planes it is the end, and
// libvpx gives some of what it held back.
int32_t bvvp9_encode(struct bvvp9 *e, const uint8_t *bytes, const struct bvvp9_plane *planes, int64_t number) {
    e->next = NULL;
    if (!planes) return vpx_codec_encode(&e->codec, NULL, number, 1, 0, VPX_DL_GOOD_QUALITY);
    vpx_image_t picture;
    // The address is replaced below. libvpx does not write to it.
    if (!vpx_img_wrap(&picture, VPX_IMG_FMT_I420, e->width, e->height, 1, (unsigned char *)bytes)) return VPX_CODEC_INVALID_PARAM;
    picture.cs = VPX_CS_BT_709;
    picture.range = VPX_CR_STUDIO_RANGE;
    for (int i = 0; i < 3; i++) {
        picture.planes[i] = (unsigned char *)bytes + planes[i].offset;
        picture.stride[i] = (int)planes[i].stride;
    }
    return vpx_codec_encode(&e->codec, &picture, number, 1, 0, VPX_DL_GOOD_QUALITY);
}

// Whether there is another packet. Its data stays until the next call of bvvp9_encode.
uint32_t bvvp9_next(struct bvvp9 *e, struct bvvp9_packet *out) {
    const vpx_codec_cx_pkt_t *p;
    while ((p = vpx_codec_get_cx_data(&e->codec, &e->next))) {
        if (p->kind != VPX_CODEC_CX_FRAME_PKT) continue;
        out->data = p->data.frame.buf;
        out->size = p->data.frame.sz;
        out->number = p->data.frame.pts;
        out->key = (p->data.frame.flags & VPX_FRAME_IS_KEY) != 0;
        return 1;
    }
    return 0;
}

void bvvp9_copy(uint8_t *to, const struct bvvp9_packet *from) { memcpy(to, from->data, from->size); }
