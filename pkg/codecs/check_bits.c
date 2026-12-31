// For check.sh. `check_bits decode FILE` decodes the packets of a file from testdata/opus to 32-bit samples on standard
// output. Standard error gets the kind of each packet: its first five bits, as RFC 6716, section 3.1, counts them.
// `check_bits encode CHANNELS` encodes such samples from standard input with the settings of c/opus.c.
#include <opus/opus.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned char packet[65536];
static float samples[5760 * 2];

static int decode(const char *name) {
    FILE *in = fopen(name, "rb");
    int channels = in ? fgetc(in) : 0, error, low;
    OpusDecoder *d = opus_decoder_create(48000, channels, &error);
    if (error != OPUS_OK) return 1;
    while ((low = fgetc(in)) != EOF) {
        size_t size = (size_t)low | (size_t)fgetc(in) << 8;
        if (size > sizeof packet || fread(packet, 1, size, in) != size) return 1;
        fprintf(stderr, "%d\n", packet[0] >> 3);
        int n = opus_decode_float(d, packet, (opus_int32)size, samples, 5760, 0);
        if (n < 0 || fwrite(samples, sizeof(float) * (size_t)channels, (size_t)n, stdout) != (size_t)n) return 1;
    }
    opus_decoder_destroy(d);
    return 0;
}

static int encode(int channels) {
    int error;
    OpusEncoder *e = opus_encoder_create(48000, channels, OPUS_APPLICATION_AUDIO, &error);
    if (error != OPUS_OK || opus_encoder_ctl(e, OPUS_SET_BITRATE(channels * 64000)) || opus_encoder_ctl(e, OPUS_SET_COMPLEXITY(10))) return 1;
    while (fread(samples, sizeof(float) * (size_t)channels, 960, stdin) == 960) {
        int n = opus_encode_float(e, samples, 960, packet, 4000);
        if (n < 1 || fwrite(packet, 1, (size_t)n, stdout) != (size_t)n) return 1;
    }
    opus_encoder_destroy(e);
    return 0;
}

int main(int argc, char **argv) {
    if (argc != 3) return 1;
    return strcmp(argv[1], "decode") == 0 ? decode(argv[2]) : encode(atoi(argv[2]));
}
