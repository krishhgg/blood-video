// Encodes a few pictures and a little sound with the two libraries, decodes the pictures, and checks the versions.
#include <math.h>
#include <opus/opus.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vpx/vp8cx.h>
#include <vpx/vp8dx.h>
#include <vpx/vpx_decoder.h>
#include <vpx/vpx_encoder.h>

static int fail(const char *what) {
    fprintf(stderr, "check.c: %s\n", what);
    return 1;
}

// The light of row `y` in picture `n`, and the colours of the row of the same number in their smaller planes.
static int value(int n, int y) { return (y + n * 8) & 255; }

// Whether a decoded picture has the size and nearly the values of picture `n`. The encoder may change them a little.
static int is_picture(const vpx_image_t *p, int n) {
    if (p->fmt != VPX_IMG_FMT_I420 || p->d_w != 320 || p->d_h != 180) return 0;
    long off = 0;
    for (int y = 0; y < 180; y++) for (int x = 0; x < 320; x++) off += labs((long)p->planes[0][y * p->stride[0] + x] - value(n, y));
    return off < 320L * 180 * 4;
}

int main(int argc, char **argv) {
    if (argc != 3) return fail("give the versions of libvpx and libopus");
    if (strcmp(vpx_codec_version_str(), argv[1]) != 0) return fail(vpx_codec_version_str());
    if (strcmp(opus_get_version_string(), argv[2]) != 0) return fail(opus_get_version_string());

    vpx_codec_enc_cfg_t config;
    vpx_codec_ctx_t video;
    if (vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &config, 0)) return fail("no default settings for VP9");
    config.g_w = 320;
    config.g_h = 180;
    config.g_threads = 2;
    if (vpx_codec_enc_init(&video, vpx_codec_vp9_cx(), &config, 0)) return fail("cannot start VP9");
    vpx_codec_ctx_t reader;
    if (vpx_codec_dec_init(&reader, vpx_codec_vp9_dx(), NULL, 0)) return fail("cannot start the decoder of VP9");
    vpx_image_t picture;
    if (!vpx_img_alloc(&picture, VPX_IMG_FMT_I420, 320, 180, 16)) return fail("no memory");
    int packets = 0, pictures = 0;
    for (int n = 0; n <= 5; n++) {
        for (int plane = 0; plane < 3; plane++) {
            int rows = plane == 0 ? 180 : 90;
            for (int y = 0; y < rows; y++) memset(picture.planes[plane] + y * picture.stride[plane], value(n, y), plane == 0 ? 320 : 160);
        }
        int more;
        do {
            // After the last picture, ask until nothing more comes.
            if (vpx_codec_encode(&video, n < 5 ? &picture : NULL, n, 1, 0, VPX_DL_GOOD_QUALITY)) return fail("VP9 cannot encode a picture");
            vpx_codec_iter_t at = NULL;
            const vpx_codec_cx_pkt_t *packet;
            more = 0;
            while ((packet = vpx_codec_get_cx_data(&video, &at))) {
                if (packet->kind != VPX_CODEC_CX_FRAME_PKT) continue;
                if (packets == 0 && !(packet->data.frame.flags & VPX_FRAME_IS_KEY)) return fail("the first picture is not a key picture");
                packets++;
                if (vpx_codec_decode(&reader, packet->data.frame.buf, (unsigned int)packet->data.frame.sz, NULL, 0)) return fail("VP9 cannot decode its own packet");
                vpx_codec_iter_t next = NULL;
                const vpx_image_t *shown;
                while ((shown = vpx_codec_get_frame(&reader, &next))) {
                    if (!is_picture(shown, pictures)) return fail("a decoded picture is not the one that was encoded");
                    pictures++;
                }
                more = 1;
            }
        } while (n == 5 && more);
    }
    vpx_img_free(&picture);
    if (vpx_codec_destroy(&video)) return fail("cannot stop VP9");
    if (vpx_codec_destroy(&reader)) return fail("cannot stop the decoder of VP9");
    if (pictures != 5) return fail("VP9 did not decode five pictures");
    if (packets != 5) return fail("VP9 did not give one packet for each picture");

    int error;
    OpusEncoder *sound = opus_encoder_create(48000, 2, OPUS_APPLICATION_AUDIO, &error);
    if (error != OPUS_OK) return fail(opus_strerror(error));
    float samples[960 * 2];
    for (int i = 0; i < 960; i++) samples[2 * i] = samples[2 * i + 1] = 0.5f * sinf((float)i * 0.0576f);
    unsigned char out[4000];
    int size = opus_encode_float(sound, samples, 960, out, sizeof out);
    opus_encoder_destroy(sound);
    if (size < 3) return fail("Opus did not encode the sound");
    printf("%s and %s work.\n", argv[1], argv[2]);
    return 0;
}
