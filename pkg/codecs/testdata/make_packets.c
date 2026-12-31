// Makes the packets in opus/, from sounds that are only sums here: make_packets FOLDER. They were made once, with the
// libopus of build.sh. A file has the number of channels in a byte, then each packet after its size in two bytes, the
// lower one first. The sounds are chosen so that the packets use all three ways of Opus to code a sound (RFC 6716,
// section 2) and every length of a frame. check.sh prints which kinds there are.
#include <math.h>
#include <opus/opus.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define TURN 6.283185307179586

static uint32_t state = 9;
static double noise(void) {
    state = state * 1664525u + 1013904223u;
    return (double)(state >> 8) / 8388608.0 - 1.0;
}
static double music(double t, int c) {
    return 0.3 * sin(TURN * (220 + 110 * c) * t) + 0.2 * sin(TURN * 3000 * t * (1 + t / 9)) + (fmod(t, 0.25) < 0.002 ? 0.45 : 0);
}
static double hiss(double t, int c) { return (void)t, (void)c, 0.4 * noise(); }
static double loud(double t, int c) { return 1.3 * sin(TURN * (400 + 50 * c) * t); }
static double voice(double t, int c) {
    double open = sin(TURN * 2.5 * t);
    return (void)c, 0.5 * (open > 0 ? open : 0) * (sin(TURN * 140 * t) + 0.5 * sin(TURN * 280 * t) + 0.3 * sin(TURN * 1100 * t) + 0.1 * noise());
}

static const struct { const char *name; double (*sound)(double, int); int channels, rate, kind, band, size; } FILES[] = {
    {"music", music, 2, 128000, OPUS_APPLICATION_AUDIO, 0, 960},
    {"music-mono", music, 1, 48000, OPUS_APPLICATION_AUDIO, 0, 960},
    {"hiss", hiss, 2, 96000, OPUS_APPLICATION_AUDIO, 0, 960},
    {"loud", loud, 2, 128000, OPUS_APPLICATION_AUDIO, 0, 960},
    {"short-120", music, 2, 128000, OPUS_APPLICATION_RESTRICTED_LOWDELAY, 0, 120},
    {"short-240", music, 1, 96000, OPUS_APPLICATION_RESTRICTED_LOWDELAY, 0, 240},
    {"short-480", music, 2, 96000, OPUS_APPLICATION_RESTRICTED_LOWDELAY, 0, 480},
    {"voice-narrow", voice, 1, 8000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_NARROWBAND, 960},
    {"voice-medium", voice, 1, 11000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_MEDIUMBAND, 2880},
    {"voice-wide", voice, 2, 20000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_WIDEBAND, 1920},
    {"voice-wide-short", voice, 1, 16000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_WIDEBAND, 480},
    {"voice-full", voice, 1, 32000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_FULLBAND, 960},
    {"voice-super", voice, 2, 40000, OPUS_APPLICATION_VOIP, OPUS_BANDWIDTH_SUPERWIDEBAND, 480},
};

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    for (size_t f = 0; f < sizeof FILES / sizeof FILES[0]; f++) {
        char path[4096];
        snprintf(path, sizeof path, "%s/%s.packets", argv[1], FILES[f].name);
        FILE *out = fopen(path, "wb");
        int error, channels = FILES[f].channels, size = FILES[f].size;
        OpusEncoder *e = opus_encoder_create(48000, channels, FILES[f].kind, &error);
        if (!out || error != OPUS_OK) return 1;
        opus_encoder_ctl(e, OPUS_SET_BITRATE(FILES[f].rate));
        if (FILES[f].band) opus_encoder_ctl(e, OPUS_SET_BANDWIDTH(FILES[f].band));
        if (FILES[f].kind == OPUS_APPLICATION_VOIP) opus_encoder_ctl(e, OPUS_SET_SIGNAL(OPUS_SIGNAL_VOICE));
        fputc(channels, out);
        float in[2880 * 2];
        unsigned char packet[4000];
        // Half a second.
        for (int at = 0; at + size <= 24000; at += size) {
            for (int i = 0; i < size; i++) for (int c = 0; c < channels; c++) in[i * channels + c] = (float)FILES[f].sound((at + i) / 48000.0, c);
            int n = opus_encode_float(e, in, size, packet, sizeof packet);
            if (n < 1) return 1;
            fputc(n & 255, out);
            fputc(n >> 8, out);
            fwrite(packet, 1, (size_t)n, out);
        }
        opus_encoder_destroy(e);
        fclose(out);
    }
    return 0;
}
