/* C side of bvideo.sysfont: the installed fonts, as the computer's own fontconfig library lists and sorts them.
 * The library is loaded while the program runs, so the program also starts without it. One lock guards every call. */
#ifndef BVSF_FONTS_H
#define BVSF_FONTS_H

#include <stddef.h>
#include <stdint.h>

/* What bvsf_open can say. */
#define BVSF_OK 0
#define BVSF_NOT_LINUX 1   /* The rules for choosing a font are only known for Linux. */
#define BVSF_NO_LIBRARY 2  /* libfontconfig.so.1 cannot be loaded. */
#define BVSF_OLD_LIBRARY 3 /* It lacks a function. */
#define BVSF_BAD_CONFIG 4  /* It cannot read its settings. */
#define BVSF_OUT_OF_MEMORY 5
#define BVSF_BAD_LIST 6 /* Its list is broken as a whole, or has more fonts than we take. */

/* What a question for one font can return instead of its number. */
#define BVSF_NONE (-1) /* No font is installed. */
#define BVSF_FAILED (-2)

/* Why a single font cannot be used. The others still can. */
#define BVSF_NO_FILE 1
#define BVSF_NO_FAMILY 2
#define BVSF_LONG_TEXT 3
#define BVSF_MANY_FAMILIES 4 /* bvsf_text has only the first ones */

typedef struct BvsfFont {
    double weight; /* fontconfig's scale, -1 for a variable font without a weight of its own */
    int32_t slant;
    int32_t index; /* in the file. Above 0xffff it is a named instance of a variable font. */
    int32_t color;
    int32_t variable;
    uint64_t text_len; /* of bvsf_text */
    int32_t problem;   /* 0, or one of the above */
} BvsfFont;

/* `config` is the path of a settings file, or empty for the computer's own settings. Returns 0 if it fails, and the reason in `problem`.
 * Reads the list of fonts once. Fonts that are installed later are not seen. */
uint64_t bvsf_open(const uint8_t *config, size_t config_len, int32_t *problem);
void bvsf_close(uint64_t handle);
/* Version of the library, as 21500 for 2.15.0. */
int32_t bvsf_version(uint64_t handle);

/* Fonts have the numbers from 0 to count - 1. */
uint32_t bvsf_count(uint64_t handle);
int32_t bvsf_font(uint64_t handle, uint32_t font, BvsfFont *out);
/* PostScript name, format, file and all family names, each with a zero byte after it. A missing or too long one is empty, or left out if it is not
 * the first family. The bytes can be anything but zero, so check them. Returns the bytes written. */
uint64_t bvsf_text(uint64_t handle, uint32_t font, uint8_t *out, size_t out_len);
int32_t bvsf_has(uint64_t handle, uint32_t font, uint32_t character);

/* The best font for a family, as `fc-match FAMILY:weight=W:slant=S:scalable=true` finds it. A negative weight is not asked for, nor its slant. */
int64_t bvsf_match(uint64_t handle, const uint8_t *family, size_t family_len, int32_t weight, int32_t slant, int32_t color);
/* The fonts sorted for a family, without those that add no character, as `fc-match -s FAMILY:scalable=true` prints them. The family may be empty.
 * Returns how many there are. bvsf_sorted has their numbers until the next bvsf_sort. */
int64_t bvsf_sort(uint64_t handle, const uint8_t *family, size_t family_len);
int64_t bvsf_sorted(uint64_t handle, uint64_t place);

#endif
