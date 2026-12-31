// The part of libopus that src/opus.blood calls. The settings of libopus are macros with a type
// check, which only C can use.
#if !__has_include(<opus/opus.h>)
#error "The Opus library is missing. Build it once with: bash pkg/codecs/build.sh"
#endif
#include <opus/opus.h>
#include <stddef.h>
#include <stdint.h>

const char *bvopus_version(void) { return opus_get_version_string(); }

const char *bvopus_reason(int32_t status) { return opus_strerror(status); }

void bvopus_close(OpusEncoder *e) { opus_encoder_destroy(e); }

// Gives NULL and a status if libopus refuses the settings. `skip` is how many samples at the start
// of the decoded sound come before the first real one.
OpusEncoder *bvopus_open(int32_t channels, int32_t bitrate, int32_t *skip, int32_t *status) {
    OpusEncoder *e = opus_encoder_create(48000, channels, OPUS_APPLICATION_AUDIO, status);
    if (*status != OPUS_OK) return NULL;
    if ((*status = opus_encoder_ctl(e, OPUS_SET_BITRATE(bitrate))) || (*status = opus_encoder_ctl(e, OPUS_SET_COMPLEXITY(10))) ||
        (*status = opus_encoder_ctl(e, OPUS_GET_LOOKAHEAD(skip)))) {
        opus_encoder_destroy(e);
        return NULL;
    }
    return e;
}

// Encodes 20 ms, which are 960 samples of each channel. Gives the number of bytes, or a status below 0.
int32_t bvopus_encode(OpusEncoder *e, const float *samples, uint8_t *out, uint64_t room) { return opus_encode_float(e, samples, 960, out, (opus_int32)room); }

void bvopus_close_decoder(OpusDecoder *d) { opus_decoder_destroy(d); }

// Gives NULL and a status if libopus refuses the number of channels.
OpusDecoder *bvopus_open_decoder(int32_t channels, int32_t *status) { return opus_decoder_create(48000, channels, status); }

// Decodes a packet of at least one byte. `room` is in samples of each channel. Gives how many there are, or a status below 0.
int32_t bvopus_decode(OpusDecoder *d, const uint8_t *packet, uint64_t size, float *out, int32_t room) { return opus_decode_float(d, packet, (opus_int32)size, out, room, 0); }
