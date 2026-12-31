#include "fonts.h"

#if defined(__linux__)

#include <dlfcn.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

/* Declared from the public "Fontconfig Developers Reference", Version 2.15.0. Only what is called here. */
typedef struct FcConfig FcConfig;
typedef struct FcPattern FcPattern;
typedef struct FcCharSet FcCharSet;
typedef struct FcObjectSet FcObjectSet;
typedef struct FcFontSet {
    int nfont;
    int sfont;
    FcPattern **fonts;
} FcFontSet;
/* The first value of each enumeration in the reference. */
#define FC_MATCH_PATTERN 0
#define FC_RESULT_MATCH 0

typedef struct Library {
    int (*GetVersion)(void);
    FcConfig *(*InitLoadConfigAndFonts)(void);
    FcConfig *(*ConfigCreate)(void);
    int (*ConfigParseAndLoad)(FcConfig *, const unsigned char *, int);
    int (*ConfigBuildFonts)(FcConfig *);
    void (*ConfigDestroy)(FcConfig *);
    int (*ConfigSubstitute)(FcConfig *, FcPattern *, int);
    void (*DefaultSubstitute)(FcPattern *);
    FcPattern *(*PatternCreate)(void);
    void (*PatternDestroy)(FcPattern *);
    int (*PatternAddString)(FcPattern *, const char *, const unsigned char *);
    int (*PatternAddInteger)(FcPattern *, const char *, int);
    int (*PatternAddBool)(FcPattern *, const char *, int);
    int (*PatternGetString)(FcPattern *, const char *, int, unsigned char **);
    int (*PatternGetInteger)(FcPattern *, const char *, int, int *);
    int (*PatternGetDouble)(FcPattern *, const char *, int, double *);
    int (*PatternGetBool)(FcPattern *, const char *, int, int *);
    int (*PatternGetCharSet)(FcPattern *, const char *, int, FcCharSet **);
    int (*CharSetHasChar)(const FcCharSet *, unsigned int);
    FcObjectSet *(*ObjectSetCreate)(void);
    int (*ObjectSetAdd)(FcObjectSet *, const char *);
    void (*ObjectSetDestroy)(FcObjectSet *);
    FcFontSet *(*FontList)(FcConfig *, FcPattern *, FcObjectSet *);
    FcPattern *(*FontMatch)(FcConfig *, FcPattern *, int *);
    FcFontSet *(*FontSort)(FcConfig *, FcPattern *, int, FcCharSet **, int *);
    void (*FontSetDestroy)(FcFontSet *);
} Library;

#define NAME(field) {"Fc" #field, offsetof(Library, field)}
static const struct {
    const char *name;
    size_t at;
} FUNCTIONS[] = {
    NAME(GetVersion), NAME(InitLoadConfigAndFonts), NAME(ConfigCreate), NAME(ConfigParseAndLoad), NAME(ConfigBuildFonts), NAME(ConfigDestroy),
    NAME(ConfigSubstitute), NAME(DefaultSubstitute), NAME(PatternCreate), NAME(PatternDestroy), NAME(PatternAddString), NAME(PatternAddInteger),
    NAME(PatternAddBool), NAME(PatternGetString), NAME(PatternGetInteger), NAME(PatternGetDouble), NAME(PatternGetBool), NAME(PatternGetCharSet),
    NAME(CharSetHasChar), NAME(ObjectSetCreate), NAME(ObjectSetAdd), NAME(ObjectSetDestroy), NAME(FontList), NAME(FontMatch), NAME(FontSort),
    NAME(FontSetDestroy),
};

/* A computer with every font of a distribution has some thousands. */
#define MAX_FONTS 100000
/* A font with a longer name or path, or with more families, cannot be used. */
#define MAX_TEXT 4096
#define MAX_FAMILIES 64

typedef struct Fonts {
    FcConfig *config;
    FcFontSet *all;
    int32_t *sorted;
    size_t sorted_len;
} Fonts;

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
/* Loaded once and never unloaded. */
static Library fc;
static bool is_loaded;

static int32_t load_library(void) {
    if (is_loaded) {
        return BVSF_OK;
    }
    void *library = dlopen("libfontconfig.so.1", RTLD_NOW | RTLD_LOCAL);
    if (library == NULL) {
        return BVSF_NO_LIBRARY;
    }
    for (size_t i = 0; i < sizeof FUNCTIONS / sizeof *FUNCTIONS; i++) {
        void *function = dlsym(library, FUNCTIONS[i].name);
        if (function == NULL) {
            dlclose(library);
            return BVSF_OLD_LIBRARY;
        }
        memcpy((char *)&fc + FUNCTIONS[i].at, &function, sizeof function);
    }
    is_loaded = true;
    return BVSF_OK;
}

/* NULL if the font has no such text. It can have any length and any bytes. */
static const char *raw_text(FcPattern *font, const char *property, int n) {
    unsigned char *text = NULL;
    return fc.PatternGetString(font, property, n, &text) == FC_RESULT_MATCH ? (char *)text : NULL;
}

static bool is_long(const char *text) { return text != NULL && strnlen(text, MAX_TEXT + 1) > MAX_TEXT; }

/* NULL also if it is too long. */
static const char *text_of(FcPattern *font, const char *property, int n) {
    const char *text = raw_text(font, property, n);
    return is_long(text) ? NULL : text;
}

static int32_t problem_of(FcPattern *font) {
    if (raw_text(font, "file", 0) == NULL) {
        return BVSF_NO_FILE;
    }
    if (raw_text(font, "family", 0) == NULL) {
        return BVSF_NO_FAMILY;
    }
    bool has_long = is_long(raw_text(font, "file", 0)) || is_long(raw_text(font, "postscriptname", 0)) || is_long(raw_text(font, "fontformat", 0));
    for (int i = 0; i < MAX_FAMILIES; i++) {
        has_long = has_long || is_long(raw_text(font, "family", i));
    }
    if (has_long) {
        return BVSF_LONG_TEXT;
    }
    return raw_text(font, "family", MAX_FAMILIES) == NULL ? 0 : BVSF_MANY_FAMILIES;
}

static int32_t number_of(FcPattern *font, const char *property, int32_t otherwise) {
    int value = otherwise;
    return fc.PatternGetInteger(font, property, 0, &value) == FC_RESULT_MATCH ? value : otherwise;
}

static int32_t is_set(FcPattern *font, const char *property) {
    int value = 0;
    return fc.PatternGetBool(font, property, 0, &value) == FC_RESULT_MATCH && value != 0;
}

static FcFontSet *list_fonts(FcConfig *config) {
    static const char *const PROPERTIES[] = {"family", "postscriptname", "file", "index", "weight", "slant", "color", "variable", "fontformat", "charset"};
    FcPattern *any = fc.PatternCreate();
    FcObjectSet *properties = fc.ObjectSetCreate();
    bool ok = any != NULL && properties != NULL;
    for (size_t i = 0; ok && i < sizeof PROPERTIES / sizeof *PROPERTIES; i++) {
        ok = fc.ObjectSetAdd(properties, PROPERTIES[i]) != 0;
    }
    FcFontSet *fonts = ok ? fc.FontList(config, any, properties) : NULL;
    if (properties != NULL) {
        fc.ObjectSetDestroy(properties);
    }
    if (any != NULL) {
        fc.PatternDestroy(any);
    }
    return fonts;
}

static bool is_sound(const FcFontSet *fonts) {
    if (fonts->nfont < 0 || fonts->nfont > MAX_FONTS || (fonts->nfont > 0 && fonts->fonts == NULL)) {
        return false;
    }
    for (int i = 0; i < fonts->nfont; i++) {
        if (fonts->fonts[i] == NULL) {
            return false;
        }
    }
    return true;
}

static void free_fonts(Fonts *f) {
    if (f->all != NULL) {
        fc.FontSetDestroy(f->all);
    }
    if (f->config != NULL) {
        fc.ConfigDestroy(f->config);
    }
    free(f->sorted);
    free(f);
}

/* A copy with a zero byte after it. NULL if it is too long, has a zero byte itself, or if memory is out. */
static unsigned char *copy_text(const uint8_t *text, size_t len) {
    if (len > MAX_TEXT || (len > 0 && memchr(text, 0, len) != NULL)) {
        return NULL;
    }
    unsigned char *copy = malloc(len + 1);
    if (copy != NULL) {
        if (len > 0) {
            memcpy(copy, text, len);
        }
        copy[len] = 0;
    }
    return copy;
}

static FcConfig *load_config(const uint8_t *path, size_t path_len) {
    if (path_len == 0) {
        return fc.InitLoadConfigAndFonts();
    }
    unsigned char *file = copy_text(path, path_len);
    FcConfig *config = file == NULL ? NULL : fc.ConfigCreate();
    if (config != NULL && (!fc.ConfigParseAndLoad(config, file, 1) || !fc.ConfigBuildFonts(config))) {
        fc.ConfigDestroy(config);
        config = NULL;
    }
    free(file);
    return config;
}

static Fonts *open_fonts(const uint8_t *path, size_t path_len, int32_t *problem) {
    *problem = load_library();
    if (*problem != BVSF_OK) {
        return NULL;
    }
    Fonts *f = calloc(1, sizeof *f);
    if (f == NULL) {
        *problem = BVSF_OUT_OF_MEMORY;
        return NULL;
    }
    f->config = load_config(path, path_len);
    if (f->config == NULL) {
        *problem = BVSF_BAD_CONFIG;
    } else if ((f->all = list_fonts(f->config)) == NULL) {
        *problem = BVSF_OUT_OF_MEMORY;
    } else if (!is_sound(f->all)) {
        *problem = BVSF_BAD_LIST;
    }
    if (*problem != BVSF_OK) {
        free_fonts(f);
        return NULL;
    }
    return f;
}

uint64_t bvsf_open(const uint8_t *config, size_t config_len, int32_t *problem) {
    pthread_mutex_lock(&lock);
    Fonts *f = open_fonts(config, config_len, problem);
    pthread_mutex_unlock(&lock);
    return (uint64_t)(uintptr_t)f;
}

static Fonts *fonts_of(uint64_t handle) { return (Fonts *)(uintptr_t)handle; }

void bvsf_close(uint64_t handle) {
    pthread_mutex_lock(&lock);
    free_fonts(fonts_of(handle));
    pthread_mutex_unlock(&lock);
}

int32_t bvsf_version(uint64_t handle) {
    (void)handle;
    pthread_mutex_lock(&lock);
    int32_t version = fc.GetVersion();
    pthread_mutex_unlock(&lock);
    return version;
}

/* The list does not change after bvsf_open. */
uint32_t bvsf_count(uint64_t handle) { return (uint32_t)fonts_of(handle)->all->nfont; }

static FcPattern *font_at(uint64_t handle, uint32_t font) {
    const FcFontSet *all = fonts_of(handle)->all;
    return font < (uint32_t)all->nfont ? all->fonts[font] : NULL;
}

/* Writes the text of a font, or only counts its bytes if `out` is NULL. */
static uint64_t put_text(FcPattern *font, uint8_t *out, size_t out_len) {
    uint64_t at = 0;
    for (int i = 0; i < 3 + MAX_FAMILIES; i++) {
        const char *text = i == 0 ? text_of(font, "postscriptname", 0) : i == 1 ? text_of(font, "fontformat", 0) : i == 2 ? text_of(font, "file", 0) : text_of(font, "family", i - 3);
        if (text == NULL) {
            if (i > 3) {
                continue;
            }
            text = "";
        }
        size_t len = strlen(text) + 1;
        if (out != NULL) {
            if (len > out_len - at) {
                break;
            }
            memcpy(out + at, text, len);
        }
        at += len;
    }
    return at;
}

int32_t bvsf_font(uint64_t handle, uint32_t font, BvsfFont *out) {
    int32_t found = 0;
    pthread_mutex_lock(&lock);
    FcPattern *p = font_at(handle, font);
    if (p != NULL) {
        found = 1;
        double weight = -1;
        /* A variable font can have a range here. */
        if (fc.PatternGetDouble(p, "weight", 0, &weight) != FC_RESULT_MATCH) {
            weight = number_of(p, "weight", -1);
        }
        *out = (BvsfFont){weight, number_of(p, "slant", 0), number_of(p, "index", 0), is_set(p, "color"), is_set(p, "variable"), put_text(p, NULL, 0), problem_of(p)};
    }
    pthread_mutex_unlock(&lock);
    return found;
}

uint64_t bvsf_text(uint64_t handle, uint32_t font, uint8_t *out, size_t out_len) {
    pthread_mutex_lock(&lock);
    FcPattern *p = font_at(handle, font);
    uint64_t len = p == NULL ? 0 : put_text(p, out, out_len);
    pthread_mutex_unlock(&lock);
    return len;
}

int32_t bvsf_has(uint64_t handle, uint32_t font, uint32_t character) {
    pthread_mutex_lock(&lock);
    FcPattern *p = font_at(handle, font);
    FcCharSet *set = NULL;
    int32_t has = p != NULL && fc.PatternGetCharSet(p, "charset", 0, &set) == FC_RESULT_MATCH && set != NULL && fc.CharSetHasChar(set, character) != 0;
    pthread_mutex_unlock(&lock);
    return has;
}

/* The number of a font that a question returned. BVSF_FAILED if the list does not have it. Fonts without a file count as one: none can be used. */
static int64_t number_in(const FcFontSet *all, FcPattern *font) {
    const char *file = raw_text(font, "file", 0);
    int32_t index = number_of(font, "index", 0);
    for (int i = 0; i < all->nfont; i++) {
        const char *other = raw_text(all->fonts[i], "file", 0);
        if (file == NULL || other == NULL ? file == other : number_of(all->fonts[i], "index", 0) == index && strcmp(other, file) == 0) {
            return i;
        }
    }
    return BVSF_FAILED;
}

static FcPattern *question(FcConfig *config, const uint8_t *family, size_t family_len, int32_t weight, int32_t slant, int32_t color) {
    unsigned char *name = copy_text(family, family_len);
    FcPattern *p = name == NULL ? NULL : fc.PatternCreate();
    if (p != NULL) {
        bool ok = (family_len == 0 || fc.PatternAddString(p, "family", name)) && fc.PatternAddBool(p, "scalable", 1) && (!color || fc.PatternAddBool(p, "color", 1)) &&
                  (weight < 0 || (fc.PatternAddInteger(p, "weight", weight) && fc.PatternAddInteger(p, "slant", slant))) && fc.ConfigSubstitute(config, p, FC_MATCH_PATTERN);
        if (ok) {
            fc.DefaultSubstitute(p);
        } else {
            fc.PatternDestroy(p);
            p = NULL;
        }
    }
    free(name);
    return p;
}

int64_t bvsf_match(uint64_t handle, const uint8_t *family, size_t family_len, int32_t weight, int32_t slant, int32_t color) {
    int64_t found = BVSF_FAILED;
    pthread_mutex_lock(&lock);
    Fonts *f = fonts_of(handle);
    FcPattern *p = question(f->config, family, family_len, weight, slant, color);
    if (p != NULL) {
        int result = FC_RESULT_MATCH;
        FcPattern *font = fc.FontMatch(f->config, p, &result);
        /* If there is any font, fontconfig always has a best one. Without it, something failed, such as its memory. */
        found = font != NULL ? number_in(f->all, font) : f->all->nfont == 0 ? BVSF_NONE : BVSF_FAILED;
        if (font != NULL) {
            fc.PatternDestroy(font);
        }
        fc.PatternDestroy(p);
    }
    pthread_mutex_unlock(&lock);
    return found;
}

static int64_t sort_fonts(Fonts *f, const uint8_t *family, size_t family_len) {
    f->sorted_len = 0;
    FcPattern *p = question(f->config, family, family_len, -1, 0, 0);
    if (p == NULL) {
        return BVSF_FAILED;
    }
    int result = FC_RESULT_MATCH;
    FcFontSet *set = fc.FontSort(f->config, p, 1, NULL, &result);
    fc.PatternDestroy(p);
    if (set == NULL) {
        return f->all->nfont == 0 ? 0 : BVSF_FAILED;
    }
    int64_t count = BVSF_FAILED;
    if (set->nfont >= 0 && set->nfont <= MAX_FONTS && (set->nfont == 0 || set->fonts != NULL)) {
        int32_t *numbers = realloc(f->sorted, ((size_t)set->nfont + 1) * sizeof *numbers);
        if (numbers != NULL) {
            f->sorted = numbers;
            count = set->nfont;
            for (int i = 0; count >= 0 && i < set->nfont; i++) {
                int64_t number = set->fonts[i] == NULL ? BVSF_FAILED : number_in(f->all, set->fonts[i]);
                if (number < 0) {
                    count = BVSF_FAILED;
                } else {
                    numbers[i] = (int32_t)number;
                }
            }
        }
    }
    fc.FontSetDestroy(set);
    f->sorted_len = count > 0 ? (size_t)count : 0;
    return count;
}

int64_t bvsf_sort(uint64_t handle, const uint8_t *family, size_t family_len) {
    pthread_mutex_lock(&lock);
    int64_t count = sort_fonts(fonts_of(handle), family, family_len);
    pthread_mutex_unlock(&lock);
    return count;
}

int64_t bvsf_sorted(uint64_t handle, uint64_t place) {
    pthread_mutex_lock(&lock);
    const Fonts *f = fonts_of(handle);
    int64_t number = place < f->sorted_len ? f->sorted[place] : BVSF_NONE;
    pthread_mutex_unlock(&lock);
    return number;
}

#else

uint64_t bvsf_open(const uint8_t *config, size_t config_len, int32_t *problem) {
    (void)config;
    (void)config_len;
    *problem = BVSF_NOT_LINUX;
    return 0;
}
/* Nothing can call these, because bvsf_open gives no handle. */
void bvsf_close(uint64_t handle) { (void)handle; }
int32_t bvsf_version(uint64_t handle) { return (void)handle, 0; }
uint32_t bvsf_count(uint64_t handle) { return (void)handle, 0; }
int32_t bvsf_font(uint64_t handle, uint32_t font, BvsfFont *out) { return (void)handle, (void)font, (void)out, 0; }
uint64_t bvsf_text(uint64_t handle, uint32_t font, uint8_t *out, size_t out_len) { return (void)handle, (void)font, (void)out, (void)out_len, 0; }
int32_t bvsf_has(uint64_t handle, uint32_t font, uint32_t character) { return (void)handle, (void)font, (void)character, 0; }
int64_t bvsf_match(uint64_t handle, const uint8_t *family, size_t family_len, int32_t weight, int32_t slant, int32_t color) {
    return (void)handle, (void)family, (void)family_len, (void)weight, (void)slant, (void)color, BVSF_FAILED;
}
int64_t bvsf_sort(uint64_t handle, const uint8_t *family, size_t family_len) { return (void)handle, (void)family, (void)family_len, BVSF_FAILED; }
int64_t bvsf_sorted(uint64_t handle, uint64_t place) { return (void)handle, (void)place, BVSF_NONE; }

#endif
