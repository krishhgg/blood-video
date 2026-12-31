// One frame of MPEG audio layer III to samples, with minimp3. Everything that comes from the file is checked here
// before the decoder sees it. Nothing is allocated: the caller holds the state.
#include <stddef.h>
#include <stdint.h>

// Without this, a processor with fused multiply-add could give other bits than one without. GCC does not know the line,
// and needs none with -std=c11.
#ifdef __clang__
#pragma STDC FP_CONTRACT OFF
#endif

#define MINIMP3_IMPLEMENTATION
#define MINIMP3_FLOAT_OUTPUT
#define MINIMP3_NO_SIMD
#define MINIMP3_ONLY_MP3
#include "minimp3.h"

// The longest frame: 1152 samples with 320 kbit/s at 32000 a second, or 576 with 160 at 8000, and a byte of padding.
#define LONGEST 1441
// Zeros behind the frame, so that a decoder that reads a little too far reads no foreign memory.
#define BEHIND 64
#define STATE_WORDS 1024

_Static_assert(sizeof(mp3dec_t) <= STATE_WORDS * sizeof(uint64_t), "the state has no room for the decoder");
_Static_assert(_Alignof(mp3dec_t) <= _Alignof(uint64_t), "the state is not aligned for the decoder");

// Decodes `frame`, which has to be exactly one frame. `state` is all zeros before the first one, and `out` gets left and
// right in turn. Returns the samples of each channel, 0 if the frame holds no sound that can be decoded, or -1 if this
// is not one frame of layer III or there is not enough room. Then nothing was written.
int32_t bvmp3_frame(uint64_t *state, size_t words, const uint8_t *frame, size_t length, float *out, size_t room) {
    if (words != STATE_WORDS || room < MINIMP3_MAX_SAMPLES_PER_FRAME || length <= HDR_SIZE || length > LONGEST) return -1;
    if (!hdr_valid(frame) || HDR_GET_LAYER(frame) != 1 || HDR_IS_FREE_FORMAT(frame)) return -1;
    if ((size_t)(hdr_frame_bytes(frame, 0) + hdr_padding(frame)) != length) return -1;
    uint8_t whole[LONGEST + BEHIND] = {0};
    memcpy(whole, frame, length);
    mp3dec_frame_info_t info;
    return mp3dec_decode_frame((mp3dec_t *)state, whole, (int)length, out, &info);
}
