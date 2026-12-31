/* bloodVideo.SceneWriter: writes SceneOps, version 0, as docs/contracts/scene-ops.md defines it.
 * Only setVideo writes floats. It refuses NaN and what is not finite, and writes negative zero as zero. */
#include "bv_limits.h"
#include "scene_writer.h"

#include <float.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#define MAX_BYTES ((size_t)64 << 20)
#define MAX_OPS 1048576u
#define MAX_VIDEO_TIME 500000.0
#define VIDEO_BYTES 35 /* four f64 and three u8 */
#define HEADER 20 /* magic, version, reserved, length, frame, operation count */
#define AUDIO_LIST 4 /* the length of the list at the end, always 0 */

enum { CREATE = 1, CREATE_TEXT = 2, INSERT = 3, REMOVE = 4, SET_TEXT = 32, SET_CLASS = 33, SET_STYLE = 34,
       REMOVE_STYLE = 35, SET_ATTRIBUTE = 36, REMOVE_ATTRIBUTE = 37, SET_SOURCE = 38,
       SET_VIDEO = 64 };

typedef struct Writer {
    uint8_t *bytes;
    size_t len;
    size_t cap;
    uint32_t ops;
    bool too_large;
    bool finished;
} Writer;

typedef struct Source {
    const char *file; /* NULL = no source */
    size_t file_len;
    uint32_t line;
    uint32_t column;
} Source;

/* ---- arguments ---- */

static int to_u32(JSContext *ctx, JSValueConst value, double low, const char *what, uint32_t *out) {
    double number = -1;
    if (JS_IsNumber(value)) {
        JS_ToFloat64(ctx, &number, value);
    }
    /* False for NaN too. */
    if (!(number >= low && number <= UINT32_MAX) || number != (double)(uint32_t)number) {
        JS_ThrowTypeError(ctx, "SceneWriter: %s must be a whole number from %d to 4294967295", what, (int)low);
        return -1;
    }
    *out = (uint32_t)number;
    return 0;
}

/* Finite, from 0 to `high`. */
static int to_f64(JSContext *ctx, JSValueConst value, double high, const char *what, double *out) {
    double number = -1;
    if (JS_IsNumber(value)) {
        JS_ToFloat64(ctx, &number, value);
    }
    /* False for NaN too. */
    if (!(number >= 0 && number <= high)) {
        JS_ThrowTypeError(ctx, "SceneWriter: %s must be a number from 0 to %g", what, high);
        return -1;
    }
    *out = number == 0 ? 0 : number; /* without a sign */
    return 0;
}

/* The caller frees the text. */
static const char *to_text(JSContext *ctx, JSValueConst value, bool may_be_empty, const char *what, size_t *len) {
    if (!JS_IsString(value)) {
        JS_ThrowTypeError(ctx, "SceneWriter: %s must be a string", what);
        return NULL;
    }
    const char *text = JS_ToCStringLen(ctx, len, value);
    if (text && *len == 0 && !may_be_empty) {
        JS_FreeCString(ctx, text);
        JS_ThrowTypeError(ctx, "SceneWriter: %s must not be empty", what);
        return NULL;
    }
    return text;
}

static int read_position(JSContext *ctx, JSValueConst source, const char *name, uint32_t *out) {
    JSValue value = JS_GetPropertyStr(ctx, source, name);
    if (JS_IsException(value)) {
        return -1;
    }
    int rc = to_u32(ctx, value, 1, name, out);
    JS_FreeValue(ctx, value);
    return rc;
}

/* The caller frees `file`, also after a failure. */
static int read_source(JSContext *ctx, JSValueConst value, Source *out) {
    *out = (Source){0};
    if (JS_IsNull(value) || JS_IsUndefined(value)) {
        return 0;
    }
    if (!JS_IsObject(value)) {
        JS_ThrowTypeError(ctx, "SceneWriter: a source must be an object or null");
        return -1;
    }
    JSValue file = JS_GetPropertyStr(ctx, value, "file");
    if (JS_IsException(file)) {
        return -1;
    }
    out->file = to_text(ctx, file, false, "file", &out->file_len);
    JS_FreeValue(ctx, file);
    if (!out->file) {
        return -1;
    }
    if (out->file[0] == '/' || memchr(out->file, '\\', out->file_len)) {
        JS_ThrowTypeError(ctx, "SceneWriter: file must be relative to the project and use /");
        return -1;
    }
    return read_position(ctx, value, "line", &out->line) < 0 ? -1 : read_position(ctx, value, "column", &out->column);
}

/* ---- bytes ---- */

/* The caller makes sure that the message stays within MAX_BYTES. False with an exception if there is no memory. */
static bool grow(JSContext *ctx, Writer *w, size_t count) {
    if (w->len + count > w->cap) {
        size_t cap = w->cap * 2 < MAX_BYTES ? w->cap * 2 : MAX_BYTES;
        if (cap < w->len + count) {
            cap = w->len + count;
        }
        uint8_t *bytes = js_realloc(ctx, w->bytes, cap);
        if (!bytes) {
            return false;
        }
        w->bytes = bytes;
        w->cap = cap;
    }
    return true;
}

static void put_u32(uint8_t *at, uint32_t value) {
    for (int i = 0; i < 4; i++) {
        at[i] = (uint8_t)(value >> (8 * i));
    }
}

static void add_u32(Writer *w, uint32_t value) {
    put_u32(w->bytes + w->len, value);
    w->len += 4;
}

static void put_f64(uint8_t *at, double value) {
    uint64_t bits;
    memcpy(&bits, &value, sizeof bits);
    put_u32(at, (uint32_t)bits);
    put_u32(at + 4, (uint32_t)(bits >> 32));
}

static void add_text(Writer *w, const char *text, size_t len) {
    add_u32(w, (uint32_t)len);
    uint8_t *at = w->bytes + w->len;
    memcpy(at, text, len);
    /* QuickJS writes half of a surrogate pair as three bytes that are not UTF-8. */
    for (const uint8_t *end = at + len; (at = memchr(at, 0xed, (size_t)(end - at))) != NULL; at++) {
        if (end - at >= 3 && at[1] >= 0xa0) {
            memcpy(at, "\xef\xbf\xbd", 3);
        }
    }
    w->len += len;
}

/* ---- methods ---- */

static Writer *writer_of(JSContext *ctx, JSValueConst value) {
    Writer *w = JS_GetOpaque2(ctx, value, bv_scene_writer_class(ctx));
    if (w && w->finished) {
        JS_ThrowTypeError(ctx, "SceneWriter: finish() was already called");
        return NULL;
    }
    return w;
}

/* One operation: its number, a node, then up to two texts, or whatever `source`, `ids` and `video` add.
 * Everything that can fail or run JavaScript comes before the first byte. */
static JSValue write_op(JSContext *ctx, JSValueConst this_val, int code, uint32_t id, const uint32_t ids[2],
                        const char *const texts[2], const size_t lens[2], const Source *source, const uint8_t *video) {
    Writer *w = writer_of(ctx, this_val);
    if (!w) {
        return JS_EXCEPTION;
    }
    size_t need = 6 + (ids ? 8 : 0) + (video ? VIDEO_BYTES : 0) + (source ? 1 + (source->file ? 12 + source->file_len : 0) : 0);
    for (int i = 0; i < 2; i++) {
        need += texts[i] ? 4 + lens[i] : 0;
    }
    if (w->ops == MAX_OPS || w->len + need + AUDIO_LIST > MAX_BYTES) {
        w->too_large = true;
    }
    if (w->too_large) {
        return JS_UNDEFINED;
    }
    if (!grow(ctx, w, need)) {
        return JS_EXCEPTION;
    }
    w->bytes[w->len] = (uint8_t)code;
    w->bytes[w->len + 1] = 0;
    w->len += 2;
    add_u32(w, id);
    if (ids) {
        add_u32(w, ids[0]);
        add_u32(w, ids[1]);
    }
    if (video) {
        memcpy(w->bytes + w->len, video, VIDEO_BYTES);
        w->len += VIDEO_BYTES;
    }
    for (int i = 0; i < 2; i++) {
        if (texts[i]) {
            add_text(w, texts[i], lens[i]);
        }
    }
    if (source) {
        w->bytes[w->len++] = source->file != NULL;
        if (source->file) {
            add_text(w, source->file, source->file_len);
            add_u32(w, source->line);
            add_u32(w, source->column);
        }
    }
    w->ops++;
    return JS_UNDEFINED;
}

static const char *const NO_TEXT[2];
static const size_t NO_LEN[2];

/* QuickJS fills missing arguments with undefined, up to the length each method declares. */
static JSValue js_insert(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)argc;
    uint32_t id;
    uint32_t ids[2];
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0 || to_u32(ctx, argv[1], 0, "parent", &ids[0]) < 0 ||
        to_u32(ctx, argv[2], 0, "before", &ids[1]) < 0) {
        return JS_EXCEPTION;
    }
    if (id == ids[0] || id == ids[1] || (ids[0] == ids[1] && ids[0] != 0)) {
        return JS_ThrowTypeError(ctx, "SceneWriter: id, parent and before must be different nodes");
    }
    return write_op(ctx, this_val, INSERT, id, ids, NO_TEXT, NO_LEN, NULL, NULL);
}

static JSValue js_remove(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)argc;
    uint32_t id;
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0) {
        return JS_EXCEPTION;
    }
    return write_op(ctx, this_val, REMOVE, id, NULL, NO_TEXT, NO_LEN, NULL, NULL);
}

/* id and one text, which only names must fill. */
static JSValue js_one_text(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int code) {
    (void)argc;
    uint32_t id;
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0) {
        return JS_EXCEPTION;
    }
    bool is_name = code == REMOVE_STYLE || code == REMOVE_ATTRIBUTE;
    size_t lens[2] = {0, 0};
    const char *texts[2] = {to_text(ctx, argv[1], !is_name, is_name ? "name" : "text", &lens[0]), NULL};
    if (!texts[0]) {
        return JS_EXCEPTION;
    }
    JSValue result = write_op(ctx, this_val, code, id, NULL, texts, lens, NULL, NULL);
    JS_FreeCString(ctx, texts[0]);
    return result;
}

/* id, name and value. */
static JSValue js_two_texts(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int code) {
    (void)argc;
    uint32_t id;
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0) {
        return JS_EXCEPTION;
    }
    JSValue result = JS_EXCEPTION;
    size_t lens[2] = {0, 0};
    const char *texts[2] = {to_text(ctx, argv[1], false, "name", &lens[0]), NULL};
    if (texts[0]) {
        texts[1] = to_text(ctx, argv[2], true, "value", &lens[1]);
        if (texts[1]) {
            result = write_op(ctx, this_val, code, id, NULL, texts, lens, NULL, NULL);
            JS_FreeCString(ctx, texts[1]);
        }
        JS_FreeCString(ctx, texts[0]);
    }
    return result;
}

/* create(id, tag, source) and setSource(id, source) */
static JSValue js_with_source(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv, int code) {
    (void)argc;
    /* Before a getter of the source runs. write_op looks again, because a getter can finish the writer. */
    if (!writer_of(ctx, this_val)) {
        return JS_EXCEPTION;
    }
    uint32_t id;
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0) {
        return JS_EXCEPTION;
    }
    JSValue result = JS_EXCEPTION;
    size_t lens[2] = {0, 0};
    const char *texts[2] = {NULL, NULL};
    if (code == CREATE) {
        texts[0] = to_text(ctx, argv[1], false, "tag", &lens[0]);
        if (!texts[0]) {
            return result;
        }
    }
    Source source;
    if (read_source(ctx, argv[code == CREATE ? 2 : 1], &source) == 0) {
        result = write_op(ctx, this_val, code, id, NULL, texts, lens, &source, NULL);
    }
    if (source.file) {
        JS_FreeCString(ctx, source.file);
    }
    if (texts[0]) {
        JS_FreeCString(ctx, texts[0]);
    }
    return result;
}

/* setVideo(id, time, rule, loop, roundFrom, roundLength, fit, fps). The rules are those of video_is_valid in
 * pkg/contract/src/scene.blood. */
static JSValue js_set_video(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)argc;
    uint32_t id, rule, loop, fit;
    double time, from, length, fps;
    if (to_u32(ctx, argv[0], 1, "id", &id) < 0 || to_f64(ctx, argv[1], MAX_VIDEO_TIME, "time", &time) < 0 ||
        to_u32(ctx, argv[2], 1, "rule", &rule) < 0 || to_u32(ctx, argv[3], 0, "loop", &loop) < 0 ||
        to_f64(ctx, argv[4], MAX_VIDEO_TIME, "roundFrom", &from) < 0 ||
        to_f64(ctx, argv[5], DBL_MAX, "roundLength", &length) < 0 || to_u32(ctx, argv[6], 0, "fit", &fit) < 0 ||
        to_f64(ctx, argv[7], DBL_MAX, "fps", &fps) < 0) {
        return JS_EXCEPTION;
    }
    bool round_fits = loop == 0   ? from == 0 && length == 0
                      : loop == 1 ? length > 0 && from <= time && time < from + length
                                  : loop == 2 && length == 0 && from <= time;
    bool rule_fits = rule == 1   ? fit >= 1 && fit <= 5 && fps == 0
                     : rule == 2 ? fit == 0 && fps == 0 && loop == 0
                                 : rule == 3 && fit == 0 && fps > 0;
    if (!round_fits || !rule_fits) {
        return JS_ThrowTypeError(ctx, "SceneWriter: the values of a video do not fit together");
    }
    uint8_t video[VIDEO_BYTES];
    put_f64(video, time);
    video[8] = (uint8_t)rule;
    video[9] = (uint8_t)loop;
    put_f64(video + 10, from);
    put_f64(video + 18, length);
    video[26] = (uint8_t)fit;
    put_f64(video + 27, fps);
    return write_op(ctx, this_val, SET_VIDEO, id, NULL, NO_TEXT, NO_LEN, NULL, video);
}

static void *resize_bytes(JSRuntime *rt, void *opaque, void *bytes, size_t size) {
    (void)opaque;
    return bv_resize(rt, bytes, size); /* 0 frees them */
}

/* A Uint8Array that takes over the block, made as small as the message. A copy would need both at once. */
static JSValue give_bytes(JSContext *ctx, Writer *w) {
    uint8_t *exact = js_realloc(ctx, w->bytes, w->len);
    if (!exact) {
        return JS_EXCEPTION;
    }
    w->bytes = exact;
    w->cap = w->len;
    JSValue buffer = JS_NewArrayBuffer(ctx, exact, w->len, 0, resize_bytes, NULL, false);
    if (JS_IsException(buffer)) {
        return buffer;
    }
    w->bytes = NULL;
    w->cap = 0;
    w->finished = true;
    JSValue array = JS_NewTypedArray(ctx, 1, &buffer, JS_TYPED_ARRAY_UINT8);
    JS_FreeValue(ctx, buffer);
    return array;
}

static JSValue js_finish(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)argc;
    (void)argv;
    Writer *w = writer_of(ctx, this_val);
    if (!w) {
        return JS_EXCEPTION;
    }
    JSValue result = JS_NULL;
    if (!w->too_large) {
        result = JS_EXCEPTION;
        if (grow(ctx, w, AUDIO_LIST)) {
            add_u32(w, 0);
            put_u32(w->bytes + 8, (uint32_t)w->len);
            put_u32(w->bytes + 16, w->ops);
            result = give_bytes(ctx, w);
        }
    }
    w->finished = true;
    js_free(ctx, w->bytes);
    w->bytes = NULL;
    return result;
}

static JSValue js_new_writer(JSContext *ctx, JSValueConst new_target, int argc, JSValueConst *argv) {
    (void)argc;
    uint32_t frame;
    if (to_u32(ctx, argv[0], 0, "frame", &frame) < 0) {
        return JS_EXCEPTION;
    }
    JSValue prototype = JS_GetPropertyStr(ctx, new_target, "prototype");
    if (JS_IsException(prototype)) {
        return prototype;
    }
    if (!JS_IsObject(prototype)) { /* as the language does it */
        JS_FreeValue(ctx, prototype);
        prototype = JS_GetClassProto(ctx, bv_scene_writer_class(ctx));
    }
    JSValue object = JS_NewObjectProtoClass(ctx, prototype, bv_scene_writer_class(ctx));
    JS_FreeValue(ctx, prototype);
    if (JS_IsException(object)) {
        return object;
    }
    Writer *w = js_mallocz(ctx, sizeof *w);
    if (!w) {
        JS_FreeValue(ctx, object);
        return JS_EXCEPTION;
    }
    JS_SetOpaque(object, w);
    if (!grow(ctx, w, 4096)) {
        JS_FreeValue(ctx, object);
        return JS_EXCEPTION;
    }
    memcpy(w->bytes, "BVSO\0\0\0\0", 8);
    put_u32(w->bytes + 12, frame);
    w->len = HEADER;
    return object;
}

static void free_writer(JSRuntime *rt, JSValueConst value) {
    JSClassID any;
    Writer *w = JS_GetAnyOpaque(value, &any);
    if (w) {
        js_free_rt(rt, w->bytes);
        js_free_rt(rt, w);
    }
}

int bv_add_scene_writer(JSContext *ctx, JSValueConst api, JSClassID *class_id) {
    static const JSClassDef definition = {.class_name = "SceneWriter", .finalizer = free_writer};
    static const JSCFunctionListEntry methods[] = {
        JS_CFUNC_MAGIC_DEF("create", 3, js_with_source, CREATE),
        JS_CFUNC_MAGIC_DEF("createText", 2, js_one_text, CREATE_TEXT),
        JS_CFUNC_DEF("insert", 3, js_insert),
        JS_CFUNC_DEF("remove", 1, js_remove),
        JS_CFUNC_MAGIC_DEF("setText", 2, js_one_text, SET_TEXT),
        JS_CFUNC_MAGIC_DEF("setClass", 2, js_one_text, SET_CLASS),
        JS_CFUNC_MAGIC_DEF("setStyle", 3, js_two_texts, SET_STYLE),
        JS_CFUNC_MAGIC_DEF("removeStyle", 2, js_one_text, REMOVE_STYLE),
        JS_CFUNC_MAGIC_DEF("setAttribute", 3, js_two_texts, SET_ATTRIBUTE),
        JS_CFUNC_MAGIC_DEF("removeAttribute", 2, js_one_text, REMOVE_ATTRIBUTE),
        JS_CFUNC_MAGIC_DEF("setSource", 2, js_with_source, SET_SOURCE),
        JS_CFUNC_DEF("setVideo", 8, js_set_video),
        JS_CFUNC_DEF("finish", 0, js_finish),
    };
    JSRuntime *rt = JS_GetRuntime(ctx);
    *class_id = 0;
    JS_NewClassID(rt, class_id);
    if (JS_NewClass(rt, *class_id, &definition) < 0) {
        return -1;
    }
    JSValue prototype = JS_NewObject(ctx);
    if (JS_IsException(prototype)) {
        return -1;
    }
    JSValue constructor = JS_NewCFunction2(ctx, js_new_writer, "SceneWriter", 1, JS_CFUNC_constructor, 0);
    if (JS_IsException(constructor) ||
        JS_SetPropertyFunctionList(ctx, prototype, methods, sizeof methods / sizeof methods[0]) < 0 ||
        JS_SetConstructor(ctx, constructor, prototype) < 0 ||
        /* Or a project could change what the writing API writes, and nobody would notice. */
        JS_FreezeObject(ctx, prototype) < 0 || JS_FreezeObject(ctx, constructor) < 0) {
        JS_FreeValue(ctx, constructor);
        JS_FreeValue(ctx, prototype);
        return -1;
    }
    JS_SetClassProto(ctx, *class_id, prototype);
    return JS_SetPropertyStr(ctx, api, "SceneWriter", constructor) < 0 ? -1 : 0;
}
