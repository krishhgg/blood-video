// The guided search for faults in the MP3 decoder. It needs Clang with libFuzzer:
//
//   clang -std=c11 -g -O1 -fsanitize=fuzzer,address,undefined -fno-sanitize-recover=all -Wno-unused-function -I pkg/mp3/vendor/minimp3 pkg/mp3/fuzz.c -lm -o fuzz
//   ./fuzz -seed=1 -max_len=8192 FOLDER
//
// FOLDER holds small MP3 files to start from. With -DREPLAY it is a program that reads the files named after it.
#include <stdlib.h>
#include "c/mp3.c"

// Every block has exactly the size that the decoder is told, so one byte too far is seen.
static void *exactly(const void *from, size_t size) {
    void *block = malloc(size);
    if (!block) abort();
    memcpy(block, from, size);
    return block;
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) {
    mp3dec_t *plain = calloc(1, sizeof *plain);
    uint64_t *state = calloc(STATE_WORDS, sizeof *state);
    float *out = malloc(MINIMP3_MAX_SAMPLES_PER_FRAME * sizeof *out), *own = malloc(MINIMP3_MAX_SAMPLES_PER_FRAME * sizeof *own);
    if (!plain || !state || !out || !own) abort();
    for (size_t at = 0; at + HDR_SIZE < size;) {
        const uint8_t *h = data + at;
        size_t length = 0;
        if (hdr_valid(h) && HDR_GET_LAYER(h) == 1 && !HDR_IS_FREE_FORMAT(h)) length = (size_t)(hdr_frame_bytes(h, 0) + hdr_padding(h));
        if (length <= HDR_SIZE || length > size - at) {
            at++;
            continue;
        }
        uint8_t *frame = exactly(h, length);
        mp3dec_frame_info_t info;
        // The decoder alone, and then as our package calls it. Both have to say the same.
        int count = mp3dec_decode_frame(plain, frame, (int)length, out, &info);
        int again = bvmp3_frame(state, STATE_WORDS, frame, length, own, MINIMP3_MAX_SAMPLES_PER_FRAME);
        int samples = HDR_IS_FRAME_576(frame) ? 576 : 1152;
        if (count != again || (count != 0 && count != samples)) abort();
        if (memcmp(out, own, (size_t)count * (size_t)info.channels * sizeof *out)) abort();
        free(frame);
        at += length;
    }
    free(plain);
    free(state);
    free(out);
    free(own);
    return 0;
}

#ifdef REPLAY
#include <stdio.h>
int main(int count, char **names) {
    for (int i = 1; i < count; i++) {
        FILE *file = fopen(names[i], "rb");
        static uint8_t data[1 << 20];
        if (!file) return 2;
        LLVMFuzzerTestOneInput(data, fread(data, 1, sizeof data, file));
        fclose(file);
    }
}
#endif
