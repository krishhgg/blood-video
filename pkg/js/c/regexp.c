/*
 * Compiles the unmodified vendored libregexp.c with one fault corrected.
 *
 * With the flag v, some characters must be escaped inside of [...], such as - and /, or && and ::. libregexp.c also
 * refuses them outside, so /::/v is a SyntaxError there. The specification allows them: they are PatternCharacters.
 *
 * get_class_atom reads one character, inside and outside. The macros below redirect its calls, which start with (s. They
 * leave the function itself alone, which starts with (REParseState *s. Any other form does not compile.
 */
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

static inline bool bv_is_plain(uint8_t c) {
    static const char plain[] = "!#%&,-/:;<=>@`~";
    return memchr(plain, c, sizeof plain - 1) != NULL;
}

#define get_class_atom(first, ...) BV_ATOM_##first, __VA_ARGS__)
#define BV_ATOM_REParseState get_class_atom(REParseState
#define BV_ATOM_s BV_ATOM(s
#define BV_ATOM(s, cr, pp, inclass) \
    (!(inclass) && (s)->unicode_sets && bv_is_plain(**(pp)) ? *(*(pp))++ : get_class_atom(s, cr, pp, inclass))

#include "../vendor/quickjs-ng/libregexp.c"
