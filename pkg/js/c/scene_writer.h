#ifndef BV_SCENE_WRITER_H
#define BV_SCENE_WRITER_H

#include "../vendor/quickjs-ng/quickjs.h"

/* Adds the class SceneWriter to `api`, and stores its class number. Returns -1 with an exception. */
int bv_add_scene_writer(JSContext *ctx, JSValueConst api, JSClassID *class_id);

/* host.c. Each runtime has its own numbers. */
JSClassID bv_scene_writer_class(JSContext *ctx);

#endif
