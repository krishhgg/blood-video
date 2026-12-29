/* Times the scene in the system JavaScriptCore, one thread and one JSContextGroup per runtime.
 * Prints the same JSON report as the QuickJS-ng and V8 runners. Built by run-jsc.sh. */
#include <JavaScriptCore/JavaScriptCore.h>
#include <math.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>

#define FRAMES 150

/* A bare JSContext has no timers. React only needs one that runs after the frame. */
static const char *PRELUDE =
    "(() => {"
    "  let timers = [], handler;"
    "  globalThis.setTimeout = (fn, ms = 0, ...args) => {"
    "    if (ms > 0) throw new Error('this benchmark only supports zero-delay timers');"
    "    return timers.push(() => fn(...args));"
    "  };"
    "  globalThis.clearTimeout = (id) => { timers[id - 1] = undefined; };"
    "  globalThis.bloodVideo = { onFrame: (fn) => { handler = fn; } };"
    "  const drain = () => { for (let i = 0; i < timers.length; i++) timers[i]?.(); timers = []; };"
    "  return (frame, ms) => { const bytes = handler(frame, ms); drain(); return bytes; };"
    "})()";

typedef struct Lane {
    pthread_t thread;
    const char *bundle;
    const char *source;
    const int *frames;
    int count;
    uint64_t open_ns, load_ns, bytes, operations;
    uint64_t *frame_ns;
    char *error;
} Lane;

static uint64_t now_ns(void) {
    return clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
}

static char *copy_string(JSContextRef ctx, JSValueRef value) {
    JSStringRef s = JSValueToStringCopy(ctx, value, NULL);
    if (!s) {
        return strdup("exception without text");
    }
    size_t cap = JSStringGetMaximumUTF8CStringSize(s);
    char *out = malloc(cap);
    JSStringGetUTF8CString(s, out, cap);
    JSStringRelease(s);
    return out;
}

static JSValueRef evaluate(JSContextRef ctx, const char *source, const char *name, JSValueRef *exception) {
    JSStringRef code = JSStringCreateWithUTF8CString(source);
    JSStringRef file = JSStringCreateWithUTF8CString(name);
    JSValueRef result = JSEvaluateScript(ctx, code, NULL, file, 1, exception);
    JSStringRelease(code);
    JSStringRelease(file);
    return result;
}

static void run_frames(Lane *lane, JSContextRef ctx, JSObjectRef render) {
    JSValueRef exception = NULL;
    for (int i = 0; i < lane->count; i++) {
        uint64_t start = now_ns();
        JSValueRef args[2] = {JSValueMakeNumber(ctx, lane->frames[i]),
                              JSValueMakeNumber(ctx, lane->frames[i] * 1000.0 / 30.0)};
        JSValueRef value = JSObjectCallAsFunction(ctx, render, NULL, 2, args, &exception);
        if (exception) {
            lane->error = copy_string(ctx, exception);
            return;
        }
        if (JSValueGetTypedArrayType(ctx, value, &exception) != kJSTypedArrayTypeUint8Array) {
            lane->error = strdup("the frame handler must return a Uint8Array");
            return;
        }
        JSObjectRef array = (JSObjectRef)value;
        const uint8_t *base = JSObjectGetTypedArrayBytesPtr(ctx, array, &exception);
        size_t offset = JSObjectGetTypedArrayByteOffset(ctx, array, &exception);
        size_t len = JSObjectGetTypedArrayByteLength(ctx, array, &exception);
        if (exception) {
            lane->error = copy_string(ctx, exception);
            return;
        }
        if (!base || len < 12) {
            lane->error = strdup("the frame has no header");
            return;
        }
        uint8_t *copy = malloc(len);
        if (!copy) {
            lane->error = strdup("out of memory");
            return;
        }
        memcpy(copy, base + offset, len);
        lane->frame_ns[i] = now_ns() - start;
        uint32_t operations;
        memcpy(&operations, copy + 8, sizeof operations);
        lane->operations += operations;
        lane->bytes += len;
        free(copy);
    }
}

static void *run_lane(void *arg) {
    Lane *lane = arg;
    JSValueRef exception = NULL;
    uint64_t start = now_ns();
    JSContextGroupRef group = JSContextGroupCreate();
    JSGlobalContextRef ctx = JSGlobalContextCreateInGroup(group, NULL);
    uint64_t opened = now_ns();
    JSValueRef render = evaluate(ctx, PRELUDE, "prelude.js", &exception);
    if (!exception) {
        evaluate(ctx, lane->source, lane->bundle, &exception);
    }
    lane->open_ns = opened - start;
    lane->load_ns = now_ns() - opened;
    if (exception) {
        lane->error = copy_string(ctx, exception);
    } else {
        run_frames(lane, ctx, (JSObjectRef)render);
    }
    JSGlobalContextRelease(ctx);
    JSContextGroupRelease(group);
    return NULL;
}

static char *read_file(const char *path) {
    FILE *f = fopen(path, "rb");
    if (!f) {
        perror(path);
        exit(1);
    }
    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    rewind(f);
    char *text = malloc((size_t)size + 1);
    if (fread(text, 1, (size_t)size, f) != (size_t)size) {
        perror(path);
        exit(1);
    }
    text[size] = '\0';
    fclose(f);
    return text;
}

int main(int argc, char **argv) {
    bool split = argc == 4 && strcmp(argv[1], "split") == 0;
    if (!split && !(argc == 4 && strcmp(argv[1], "jump") == 0)) {
        fprintf(stderr, "usage: jsc split BUNDLE RUNTIMES | jsc jump BUNDLE COUNT\n");
        return 2;
    }
    int number = atoi(argv[3]);
    if (number < 1 || (split && number > FRAMES)) {
        fprintf(stderr, "count out of range\n");
        return 2;
    }
    int runtimes = split ? number : 1;
    int total = split ? FRAMES : number;
    int *frames = malloc((size_t)total * sizeof *frames);
    uint64_t state = 1;
    for (int i = 0; i < total; i++) {
        state = state * 48271 % 2147483647;
        frames[i] = split ? i : (int)(state % FRAMES);
    }
    char *source = read_file(argv[2]);
    Lane *lanes = calloc((size_t)runtimes, sizeof *lanes);

    uint64_t start = now_ns();
    for (int i = 0; i < runtimes; i++) {
        int first = total * i / runtimes;
        lanes[i].bundle = argv[2];
        lanes[i].source = source;
        lanes[i].frames = frames + first;
        lanes[i].count = total * (i + 1) / runtimes - first;
        lanes[i].frame_ns = calloc((size_t)lanes[i].count, sizeof(uint64_t));
        pthread_attr_t attr;
        pthread_attr_init(&attr);
        pthread_attr_setstacksize(&attr, 4u << 20);
        if (pthread_create(&lanes[i].thread, &attr, run_lane, &lanes[i]) != 0) {
            fprintf(stderr, "cannot start thread\n");
            return 1;
        }
    }
    for (int i = 0; i < runtimes; i++) {
        pthread_join(lanes[i].thread, NULL);
    }
    uint64_t wall = now_ns() - start;

    struct rusage usage;
    getrusage(RUSAGE_SELF, &usage);
    printf("{\"engine\":\"javascriptcore\",\"runtimes\":%d,\"wall_ns\":%llu,\"peak_rss_bytes\":%ld,\"lanes\":[",
           runtimes, (unsigned long long)wall, usage.ru_maxrss);
    int failed = 0;
    for (int i = 0; i < runtimes; i++) {
        Lane *l = &lanes[i];
        printf("%s{\"first_frame\":%d,\"open_ns\":%llu,\"load_ns\":%llu,\"output_bytes\":%llu,\"operations\":%llu,\"frame_ns\":[",
               i ? "," : "", l->frames[0], (unsigned long long)l->open_ns, (unsigned long long)l->load_ns,
               (unsigned long long)l->bytes, (unsigned long long)l->operations);
        for (int f = 0; f < l->count; f++) {
            printf("%s%llu", f ? "," : "", (unsigned long long)l->frame_ns[f]);
        }
        printf("],\"error\":\"%s\"}", l->error ? "see stderr" : "");
        if (l->error) {
            fprintf(stderr, "runtime %d: %s\n", i, l->error);
            failed = 1;
        }
    }
    printf("]}\n");
    return failed;
}
