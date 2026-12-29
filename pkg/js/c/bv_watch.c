/* Part of engine.c, because it reads the objects of quickjs.c directly.
 *
 * It keeps a number for each property of each built-in object, and compares after every frame. QuickJS-ng makes many
 * built-in functions only when they are first used. That is no change, so a function of the engine counts by what it
 * runs. Other objects that are made late are made before the numbers are taken. */

typedef struct BvWatched {
    JSObject *object;
    int parent;  /* where it was found, for its name: an index, or one of the values below */
    JSAtom atom; /* the property of `parent` that holds it, or JS_ATOM_NULL for its prototype */
    JSObject *proto;
    uint32_t elements;
    bool extensible;
    uint32_t first; /* in `properties` */
    uint32_t count;
} BvWatched;
#define BV_PARENT_GLOBAL (-1)
#define BV_PARENT_NONE (-2)

typedef struct BvProperty {
    JSAtom atom;
    uint32_t hash; /* 0 = there is none */
} BvProperty;

struct BvWatch {
    BvWatched *objects;
    uint32_t object_count, object_cap;
    BvProperty *properties; /* of the objects, then the globals */
    uint32_t property_count, property_cap;
    JSAtom *globals;
    uint32_t global_count, global_cap;
    JSValue *held; /* so that no new object gets the address of an old one */
    uint32_t held_count, held_cap;
    JSObject *global_proto;
    bool global_extensible;
    uint64_t stack_traces;
};

/* Makes room for one more. */
static bool bv_grow(JSContext *ctx, void *list, uint32_t count, uint32_t *cap, size_t size) {
    if (count < *cap) {
        return true;
    }
    uint32_t larger = *cap ? *cap * 2 : 64;
    void *old;
    memcpy(&old, list, sizeof old);
    void *new = bv_realloc_rt(ctx->rt, old, larger * size);
    if (!new) {
        return false;
    }
    memcpy(list, &new, sizeof new);
    *cap = larger;
    return true;
}

/* Gives back the room that bv_grow made and nobody needs. */
static void bv_trim(JSContext *ctx, void *list, uint32_t count, uint32_t *cap, size_t size) {
    void *old;
    memcpy(&old, list, sizeof old);
    void *new = count > 0 && count < *cap ? js_realloc_rt(ctx->rt, old, count * size) : NULL;
    if (new) {
        memcpy(list, &new, sizeof new);
        *cap = count;
    }
}

/* ---- numbers for values ---- */

static uint64_t bv_mix(uint64_t a, uint64_t b) {
    a = (a ^ b) * UINT64_C(0x9E3779B97F4A7C15);
    return a ^ (a >> 29);
}

static uint64_t bv_function_hash(JSCFunctionType function, int magic) {
    uintptr_t address;
    memcpy(&address, &function, sizeof address);
    return bv_mix(bv_mix(1, address), (uint64_t)(int64_t)magic);
}

/* The engine has three functions in JavaScript: Array.fromAsync, Iterator.zip and Iterator.zipKeyed. All have this number, so
 * one in the place of another is not found. They are not made early, because making one leaks if there is no memory. */
#define BV_OWN_BYTECODE 2

/* Only the engine's own bytecode names no file. */
static bool bv_is_own_bytecode(const JSObject *p) {
    return js_class_has_bytecode(p->class_id) && p->u.func.function_bytecode->filename == JS_ATOM_NULL;
}

static uint64_t bv_value_hash(JSValueConst v) {
    uint64_t bits = 0;
    int tag = JS_VALUE_GET_NORM_TAG(v);
    if (tag == JS_TAG_OBJECT) {
        JSObject *p = JS_VALUE_GET_OBJ(v);
        if (p->class_id == JS_CLASS_C_FUNCTION) {
            return bv_function_hash(p->u.cfunc.c_function, p->u.cfunc.magic);
        }
        if (bv_is_own_bytecode(p)) {
            return BV_OWN_BYTECODE;
        }
        bits = (uintptr_t)p;
    } else if (tag == JS_TAG_STRING) {
        JSString *s = JS_VALUE_GET_STRING(v);
        bits = s->len;
        for (uint32_t i = 0; i < s->len; i++) {
            bits = bv_mix(bits, s->is_wide_char ? str16(s)[i] : str8(s)[i]);
        }
    } else if (tag == JS_TAG_FLOAT64) {
        double d = JS_VALUE_GET_FLOAT64(v);
        memcpy(&bits, &d, sizeof bits);
    } else if (JS_VALUE_HAS_REF_COUNT(v)) {
        bits = (uintptr_t)JS_VALUE_GET_PTR(v);
    } else {
        bits = (uint32_t)JS_VALUE_GET_INT(v);
    }
    return bv_mix(bits, (uint64_t)(int64_t)tag);
}

static uint64_t bv_accessor_hash(JSObject *function) {
    return function ? bv_value_hash(JS_MKPTR(JS_TAG_OBJECT, function)) : 0;
}

/* What bv_value_hash will give when the engine has made the value. */
static uint64_t bv_late_hash(JSProperty *pr) {
    if (js_autoinit_get_id(pr) == JS_AUTOINIT_ID_BYTECODE) {
        return BV_OWN_BYTECODE;
    }
    const JSCFunctionListEntry *e = pr->u.init.opaque;
    if (e->def_type == JS_DEF_CFUNC) {
        return bv_function_hash(e->u.func.cfunc, e->magic);
    }
    /* JS_DEF_PROP_STRING */
    uint64_t bits = strlen(e->u.str);
    for (const char *c = e->u.str; *c; c++) {
        bits = bv_mix(bits, (uint8_t)*c);
    }
    return bv_mix(bits, (uint64_t)(int64_t)JS_TAG_STRING);
}

static uint32_t bv_property_hash(const JSShapeProperty *prs, JSProperty *pr) {
    int kind = prs->flags & JS_PROP_TMASK;
    uint64_t h;
    if (kind == JS_PROP_GETSET) {
        h = bv_mix(bv_accessor_hash(pr->u.getset.getter), bv_accessor_hash(pr->u.getset.setter));
    } else if (kind == JS_PROP_VARREF) {
        h = bv_value_hash(*pr->u.var_ref->pvalue);
    } else if (kind == JS_PROP_AUTOINIT) {
        h = bv_late_hash(pr);
    } else {
        h = bv_value_hash(pr->u.value);
    }
    h = bv_mix(h, (uint64_t)(prs->flags & JS_PROP_C_W_E) | (uint64_t)(kind == JS_PROP_GETSET) << 8);
    uint32_t hash = (uint32_t)(bv_mix(h, prs->atom) >> 32);
    return hash ? hash : 1;
}

static uint64_t bv_stack_trace_hash(JSContext *ctx) {
    return bv_mix(bv_value_hash(ctx->error_prepare_stack), bv_value_hash(ctx->error_stack_trace_limit));
}

static uint32_t bv_elements(const JSObject *p) {
    return p->class_id != JS_CLASS_ARRAY ? 0 : p->fast_array ? p->u.array.count : UINT32_MAX;
}

/* ---- which objects ---- */

/* The value of a property that holds one, else undefined. */
static JSValueConst bv_plain_value(const JSShapeProperty *prs, const JSProperty *pr) {
    int kind = prs->flags & JS_PROP_TMASK;
    return kind == JS_PROP_NORMAL ? pr->u.value : kind == JS_PROP_VARREF ? *pr->u.var_ref->pvalue : JS_UNDEFINED;
}

/* Makes what the engine would make at the first use, unless bv_late_hash knows it. Runs no code of a project. */
static bool bv_make_late(JSContext *ctx, JSObject *p) {
    for (int i = 0; i < p->shape->prop_count; i++) {
        const JSShapeProperty *prs = &get_shape_prop(p->shape)[i];
        if (prs->atom == JS_ATOM_NULL || (prs->flags & JS_PROP_TMASK) != JS_PROP_AUTOINIT) {
            continue;
        }
        JSProperty *pr = &p->prop[i];
        if (js_autoinit_get_id(pr) == JS_AUTOINIT_ID_BYTECODE) {
            continue;
        }
        if (js_autoinit_get_id(pr) == JS_AUTOINIT_ID_PROP) {
            const JSCFunctionListEntry *e = pr->u.init.opaque;
            if (e->def_type == JS_DEF_CFUNC || e->def_type == JS_DEF_PROP_STRING) {
                continue;
            }
        }
        JSValue made = JS_GetProperty(ctx, JS_MKPTR(JS_TAG_OBJECT, p), prs->atom);
        if (JS_IsException(made)) {
            return false;
        }
        JS_FreeValue(ctx, made);
    }
    return true;
}

static bool bv_add_object(JSContext *ctx, BvWatch *w, JSValueConst v, int parent, JSAtom atom) {
    if (!JS_IsObject(v) || JS_VALUE_GET_OBJ(v) == JS_VALUE_GET_OBJ(ctx->global_obj)) {
        return true;
    }
    for (uint32_t i = 0; i < w->object_count; i++) {
        if (w->objects[i].object == JS_VALUE_GET_OBJ(v)) {
            return true;
        }
    }
    if (!bv_grow(ctx, &w->objects, w->object_count, &w->object_cap, sizeof *w->objects)) {
        return false;
    }
    w->objects[w->object_count++] = (BvWatched){
        .object = JS_VALUE_GET_OBJ(JS_DupValue(ctx, v)), .parent = parent, .atom = JS_DupAtom(ctx, atom)};
    return true;
}

/* Everything that an object holds. */
static bool bv_add_inside(JSContext *ctx, BvWatch *w, uint32_t at) {
    JSObject *p = w->objects[at].object;
    if (!bv_make_late(ctx, p)) {
        return false;
    }
    for (int i = 0; i < p->shape->prop_count; i++) {
        const JSShapeProperty *prs = &get_shape_prop(p->shape)[i];
        const JSProperty *pr = &p->prop[i];
        if (prs->atom != JS_ATOM_NULL && !bv_add_object(ctx, w, bv_plain_value(prs, pr), (int)at, prs->atom)) {
            return false;
        }
    }
    JSObject *proto = p->shape->proto;
    return !proto || bv_add_object(ctx, w, JS_MKPTR(JS_TAG_OBJECT, proto), (int)at, JS_ATOM_NULL);
}

/* The objects in the global names, and then the prototype of each. In this order they get the names that people use. */
static bool bv_add_globals(JSContext *ctx, BvWatch *w) {
    JSObject *global = JS_VALUE_GET_OBJ(ctx->global_obj);
    JSProperty *pr;
    if (!bv_make_late(ctx, global)) {
        return false;
    }
    for (uint32_t i = 0; i < w->global_count; i++) {
        const JSShapeProperty *prs = find_own_property(&pr, global, w->globals[i]);
        if (prs && !bv_add_object(ctx, w, bv_plain_value(prs, pr), BV_PARENT_GLOBAL, w->globals[i])) {
            return false;
        }
    }
    uint32_t count = w->object_count;
    for (uint32_t i = 0; i < count; i++) {
        JSObject *p = w->objects[i].object;
        if (w->objects[i].parent != BV_PARENT_GLOBAL) {
            continue;
        }
        if (!bv_make_late(ctx, p)) {
            return false;
        }
        const JSShapeProperty *prs = find_own_property(&pr, p, JS_ATOM_prototype);
        if (prs && !bv_add_object(ctx, w, bv_plain_value(prs, pr), (int)i, JS_ATOM_prototype)) {
            return false;
        }
    }
    return true;
}

/* Takes over `atom`. */
static bool bv_add_global_name(JSContext *ctx, BvWatch *w, JSAtom atom) {
    if (atom == JS_ATOM_NULL || !bv_grow(ctx, &w->globals, w->global_count, &w->global_cap, sizeof *w->globals)) {
        JS_FreeAtom(ctx, atom);
        return false;
    }
    w->globals[w->global_count++] = atom;
    return true;
}

static bool bv_add_all(JSContext *ctx, BvWatch *w) {
    JSObject *global = JS_VALUE_GET_OBJ(ctx->global_obj);
    for (int i = 0; i < global->shape->prop_count; i++) {
        JSAtom atom = get_shape_prop(global->shape)[i].atom;
        if (atom != JS_ATOM_NULL && !bv_add_global_name(ctx, w, JS_DupAtom(ctx, atom))) {
            return false;
        }
    }
    /* Not there yet: the writing API brings it, and a project can change its methods. */
    if (!bv_add_global_name(ctx, w, JS_NewAtom(ctx, "FontFace")) || !bv_add_globals(ctx, w)) {
        return false;
    }
    bool added = true;
    for (int i = 0; i < ctx->rt->class_count && added; i++) {
        added = bv_add_object(ctx, w, ctx->class_proto[i], BV_PARENT_NONE, JS_ATOM_NULL);
    }
    for (int i = 0; i < JS_NATIVE_ERROR_COUNT && added; i++) {
        added = bv_add_object(ctx, w, ctx->native_error_proto[i], BV_PARENT_NONE, JS_ATOM_NULL);
    }
    added = added && bv_add_object(ctx, w, ctx->iterator_proto, BV_PARENT_NONE, JS_ATOM_NULL) &&
            bv_add_object(ctx, w, ctx->async_iterator_proto, BV_PARENT_NONE, JS_ATOM_NULL);
    for (uint32_t i = 0; i < w->object_count && added; i++) {
        added = bv_add_inside(ctx, w, i);
    }
    return added;
}

BvWatch *bv_watch_open(JSContext *ctx) {
    BvWatch *w = bv_calloc_rt(ctx->rt, 1, sizeof *w);
    if (w && !bv_add_all(ctx, w)) {
        bv_watch_close(ctx, w);
        return NULL;
    }
    return w;
}

/* ---- the state that is right ---- */

static void bv_forget(JSContext *ctx, BvWatch *w) {
    for (uint32_t i = 0; i < w->property_count; i++) {
        JS_FreeAtom(ctx, w->properties[i].atom);
    }
    for (uint32_t i = 0; i < w->held_count; i++) {
        JS_FreeValue(ctx, w->held[i]);
    }
    w->property_count = 0;
    w->held_count = 0;
}

void bv_watch_close(JSContext *ctx, BvWatch *w) {
    bv_forget(ctx, w);
    for (uint32_t i = 0; i < w->object_count; i++) {
        JS_FreeValue(ctx, JS_MKPTR(JS_TAG_OBJECT, w->objects[i].object));
        JS_FreeAtom(ctx, w->objects[i].atom);
    }
    for (uint32_t i = 0; i < w->global_count; i++) {
        JS_FreeAtom(ctx, w->globals[i]);
    }
    js_free_rt(ctx->rt, w->objects);
    js_free_rt(ctx->rt, w->properties);
    js_free_rt(ctx->rt, w->globals);
    js_free_rt(ctx->rt, w->held);
    js_free_rt(ctx->rt, w);
}

static bool bv_hold(JSContext *ctx, BvWatch *w, JSValueConst v) {
    if (!JS_VALUE_HAS_REF_COUNT(v)) {
        return true;
    }
    if (!bv_grow(ctx, &w->held, w->held_count, &w->held_cap, sizeof *w->held)) {
        return false;
    }
    w->held[w->held_count++] = JS_DupValue(ctx, v);
    return true;
}

static bool bv_hold_object(JSContext *ctx, BvWatch *w, JSObject *p) {
    if (!p || p->class_id == JS_CLASS_C_FUNCTION) {
        return true;
    }
    for (uint32_t i = 0; i < w->object_count; i++) {
        if (w->objects[i].object == p) { /* the list holds it */
            return true;
        }
    }
    return bv_hold(ctx, w, JS_MKPTR(JS_TAG_OBJECT, p));
}

/* `prs` is NULL for a global that is not there. */
static bool bv_accept_property(JSContext *ctx, BvWatch *w, JSAtom atom, const JSShapeProperty *prs, JSProperty *pr) {
    if (!bv_grow(ctx, &w->properties, w->property_count, &w->property_cap, sizeof *w->properties)) {
        return false;
    }
    w->properties[w->property_count++] = (BvProperty){JS_DupAtom(ctx, atom), prs ? bv_property_hash(prs, pr) : 0};
    if (prs && (prs->flags & JS_PROP_TMASK) == JS_PROP_GETSET) {
        return bv_hold_object(ctx, w, pr->u.getset.getter) && bv_hold_object(ctx, w, pr->u.getset.setter);
    }
    JSValueConst v = prs ? bv_plain_value(prs, pr) : JS_UNDEFINED;
    return JS_IsObject(v) ? bv_hold_object(ctx, w, JS_VALUE_GET_OBJ(v)) : bv_hold(ctx, w, v);
}

static bool bv_accept_object(JSContext *ctx, BvWatch *w, BvWatched *o) {
    JSObject *p = o->object;
    o->proto = p->shape->proto;
    o->extensible = p->extensible;
    o->elements = bv_elements(p);
    o->first = w->property_count;
    if (!bv_make_late(ctx, p) || !bv_hold_object(ctx, w, o->proto)) {
        return false;
    }
    for (int i = 0; i < p->shape->prop_count; i++) {
        const JSShapeProperty *prs = &get_shape_prop(p->shape)[i];
        if (prs->atom != JS_ATOM_NULL && !bv_accept_property(ctx, w, prs->atom, prs, &p->prop[i])) {
            return false;
        }
    }
    o->count = w->property_count - o->first;
    return true;
}

int bv_watch_accept(JSContext *ctx, BvWatch *w) {
    bv_forget(ctx, w);
    if (!bv_add_globals(ctx, w)) { /* the writing API replaces some, such as Date */
        return -1;
    }
    for (uint32_t i = 0; i < w->object_count; i++) {
        if (!bv_accept_object(ctx, w, &w->objects[i])) {
            return -1;
        }
    }
    for (uint32_t i = 0; i < w->global_count; i++) {
        JSProperty *pr = NULL;
        const JSShapeProperty *prs = find_own_property(&pr, JS_VALUE_GET_OBJ(ctx->global_obj), w->globals[i]);
        if (!bv_accept_property(ctx, w, w->globals[i], prs, pr)) {
            return -1;
        }
    }
    const JSObject *global = JS_VALUE_GET_OBJ(ctx->global_obj);
    w->global_proto = global->shape->proto;
    w->global_extensible = global->extensible;
    w->stack_traces = bv_stack_trace_hash(ctx);
    if (!bv_hold_object(ctx, w, w->global_proto) || !bv_hold(ctx, w, ctx->error_prepare_stack) ||
        !bv_hold(ctx, w, ctx->error_stack_trace_limit)) {
        return -1;
    }
    bv_trim(ctx, &w->objects, w->object_count, &w->object_cap, sizeof *w->objects);
    bv_trim(ctx, &w->properties, w->property_count, &w->property_cap, sizeof *w->properties);
    bv_trim(ctx, &w->globals, w->global_count, &w->global_cap, sizeof *w->globals);
    bv_trim(ctx, &w->held, w->held_count, &w->held_cap, sizeof *w->held);
    return 0;
}

/* ---- names ---- */

static void bv_add_text(BvChange *out, const char *before, const char *text, const char *after) {
    size_t len = strlen(out->name);
    snprintf(out->name + len, sizeof out->name - len, "%s%s%s", before, text, after);
}

static void bv_add_key(JSContext *ctx, BvChange *out, JSAtom atom) {
    char text[ATOM_GET_STR_BUF_SIZE];
    JS_AtomGetStr(ctx, text, sizeof text, atom);
    if (__JS_AtomIsTaggedInt(atom) || JS_AtomGetKind(ctx, atom) == JS_ATOM_KIND_SYMBOL) {
        bv_add_text(out, "[", text, "]");
    } else {
        bv_add_text(out, out->name[0] ? "." : "", text, "");
    }
}

/* The text at Symbol.toStringTag. */
static void bv_tag(JSObject *p, char *out, size_t size) {
    JSProperty *pr;
    const JSShapeProperty *prs = find_own_property(&pr, p, JS_ATOM_Symbol_toStringTag);
    if (prs && (prs->flags & JS_PROP_TMASK) == JS_PROP_AUTOINIT) { /* bv_make_late left it, and it is no function */
        snprintf(out, size, "%s", ((const JSCFunctionListEntry *)pr->u.init.opaque)->u.str);
        return;
    }
    JSValueConst tag = prs ? bv_plain_value(prs, pr) : JS_UNDEFINED;
    if (JS_VALUE_GET_TAG(tag) == JS_TAG_STRING && !JS_VALUE_GET_STRING(tag)->is_wide_char) {
        utf8_encode_buf8(out, size, str8(JS_VALUE_GET_STRING(tag)), JS_VALUE_GET_STRING(tag)->len);
    }
}

static void bv_add_object_name(JSContext *ctx, const BvWatch *w, const BvWatched *o, BvChange *out) {
    if (o->parent == BV_PARENT_NONE) {
        /* Such as the prototype of all array iterators, which has no name but this. */
        char text[64] = "";
        bv_tag(o->object, text, sizeof text);
        bv_add_text(out, text[0] ? "(prototype of " : "(a built-in object", text, ")");
        return;
    }
    if (o->parent >= 0) {
        BvChange parent = {0};
        bv_add_object_name(ctx, w, &w->objects[o->parent], &parent);
        bool proto = o->atom == JS_ATOM_NULL;
        bv_add_text(out, proto ? "(prototype of " : "", parent.name, proto ? ")" : "");
    }
    if (o->atom != JS_ATOM_NULL) {
        bv_add_key(ctx, out, o->atom);
    }
}

/* ---- the check ---- */

static bool bv_same_properties(const BvWatch *w, const BvWatched *o) {
    const JSObject *p = o->object;
    const BvProperty *right = &w->properties[o->first];
    uint32_t at = 0;
    for (int i = 0; i < p->shape->prop_count; i++) {
        const JSShapeProperty *prs = &get_shape_prop(p->shape)[i];
        if (prs->atom != JS_ATOM_NULL && (at == o->count || bv_property_hash(prs, &p->prop[i]) != right[at++].hash)) {
            return false;
        }
    }
    return at == o->count;
}

static const char *bv_compare(const BvProperty *right, JSObject *p) {
    JSProperty *pr;
    const JSShapeProperty *prs = find_own_property(&pr, p, right->atom);
    if (!prs) {
        return right->hash ? "it was deleted" : NULL;
    }
    return !right->hash ? "it was added" : bv_property_hash(prs, pr) != right->hash ? "it was changed" : NULL;
}

static const char *bv_compare_whole(const JSObject *p, const JSObject *proto, bool extensible) {
    return p->shape->proto != proto      ? "its prototype was changed"
           : p->extensible != extensible ? "it was frozen, sealed or closed to new properties"
                                         : NULL;
}

static const char *bv_find_change(JSContext *ctx, const BvWatch *w, const BvWatched *o, JSAtom *key) {
    JSObject *p = o->object;
    *key = JS_ATOM_NULL;
    const char *whole = bv_compare_whole(p, o->proto, o->extensible);
    if (whole) {
        return whole;
    }
    if (bv_elements(p) != o->elements) {
        return "its elements were changed";
    }
    if (bv_same_properties(w, o)) {
        return NULL;
    }
    const BvProperty *right = &w->properties[o->first];
    for (uint32_t i = 0; i < o->count; i++) {
        const char *what = bv_compare(&right[i], p);
        if (what) {
            *key = right[i].atom;
            return what;
        }
    }
    for (int i = 0; i < p->shape->prop_count; i++) {
        JSAtom atom = get_shape_prop(p->shape)[i].atom;
        uint32_t at = 0;
        while (at < o->count && right[at].atom != atom) {
            at++;
        }
        if (atom != JS_ATOM_NULL && at == o->count) {
            *key = atom;
            return "it was added";
        }
    }
    return "the order of its properties was changed";
}

int bv_watch_check(JSContext *ctx, const BvWatch *w, BvChange *out, int max) {
    int found = 0;
    for (uint32_t i = 0; i < w->object_count && found < max; i++) {
        JSAtom key;
        const char *what = bv_find_change(ctx, w, &w->objects[i], &key);
        if (what) {
            BvChange *change = &out[found++];
            *change = (BvChange){.what = what};
            bv_add_object_name(ctx, w, &w->objects[i], change);
            if (key != JS_ATOM_NULL) {
                bv_add_key(ctx, change, key);
            }
        }
    }
    const char *whole = bv_compare_whole(JS_VALUE_GET_OBJ(ctx->global_obj), w->global_proto, w->global_extensible);
    if (found < max && whole) {
        out[found++] = (BvChange){"globalThis", whole};
    }
    const BvProperty *globals = &w->properties[w->property_count - w->global_count];
    for (uint32_t i = 0; i < w->global_count && found < max; i++) {
        const char *what = bv_compare(&globals[i], JS_VALUE_GET_OBJ(ctx->global_obj));
        if (what) {
            BvChange *change = &out[found++];
            *change = (BvChange){.what = what};
            bv_add_key(ctx, change, globals[i].atom);
        }
    }
    if (found < max && bv_stack_trace_hash(ctx) != w->stack_traces) {
        out[found++] = (BvChange){"Error.prepareStackTrace or Error.stackTraceLimit", "it was changed"};
    }
    return found;
}
