/* Profiles a bundle in the native engine. profile.sh builds and runs it.
 *
 * A timer interrupts the program about a thousand times a second and notes both stacks: the C
 * functions and the JavaScript functions. Only the time inside bvjs_evaluate counts. This file
 * contains the engine, because the JavaScript stack is private to quickjs.c. */
#define JS_NewRuntime3 bv_new_runtime3
#include "../../../pkg/js/c/engine.c"
#undef JS_NewRuntime3
#include "../../../pkg/js/c/host.h"

#include <setjmp.h>
#include <signal.h>
#include <stdio.h>
#include <sys/resource.h>
#include <sys/time.h>
#include <time.h>
#include <ucontext.h>
#include <unistd.h>

#define MAX_SAMPLES 120000
#define MAX_C 48
#define MAX_JS 64

typedef struct Sample {
    uint8_t c_count, js_count;
    uintptr_t c[MAX_C];
    /* A JSFunctionBytecode, or 1 for a function written in C. */
    uintptr_t js[MAX_JS];
} Sample;

static JSRuntime *runtime;
static Sample *samples;
static volatile sig_atomic_t sample_count, lost, inside;
static uintptr_t stack_top;
static uintptr_t *codes; /* every JSFunctionBytecode of the bundle, in order */
static int code_count;
static sigjmp_buf bad_read, bad_function;
static volatile sig_atomic_t reading, bad_code, unreadable;

JSRuntime *JS_NewRuntime3(const JSRuntimeOptions *options) {
    return runtime = bv_new_runtime3(options);
}

static int by_address(const void *a, const void *b) {
    uintptr_t x = *(const uintptr_t *)a, y = *(const uintptr_t *)b;
    return (x > y) - (x < y);
}

static void find_codes(void) {
    struct list_head *at;
    list_for_each(at, &runtime->gc_obj_list) {
        code_count += JS_GC_TYPE(list_entry(at, JSGCObjectHeader, link)) == JS_GC_OBJ_TYPE_FUNCTION_BYTECODE;
    }
    codes = calloc(code_count + 1, sizeof *codes);
    int count = 0;
    list_for_each(at, &runtime->gc_obj_list) {
        JSGCObjectHeader *header = list_entry(at, JSGCObjectHeader, link);
        if (JS_GC_TYPE(header) == JS_GC_OBJ_TYPE_FUNCTION_BYTECODE) {
            codes[count++] = (uintptr_t)header;
        }
    }
    qsort(codes, code_count, sizeof *codes, by_address);
}

static void on_bad_read(int signal) {
    if (bad_code) {
        siglongjmp(bad_function, 1);
    }
    if (reading) {
        siglongjmp(bad_read, 1);
    }
    (void)!write(2, "crash outside the sampler\n", 26);
    _exit(128 + signal);
}

/* quickjs.c publishes the frame of a C function before it fills it in, so cur_func may be anything.
 * Whatever is not a function of the bundle is a function written in C. False if the frames
 * cannot be read. */
static bool read_js_stack(Sample *s) {
    bool ok = false;
    s->js_count = 0;
    reading = 1;
    if (sigsetjmp(bad_read, 0) == 0) {
        for (const JSStackFrame *f = runtime->current_stack_frame; f && s->js_count < MAX_JS; f = f->prev_frame) {
            s->js[s->js_count] = 1;
            s->js_count++;
            if (JS_VALUE_GET_TAG(f->cur_func) != JS_TAG_OBJECT) {
                continue;
            }
            bad_code = 1;
            if (sigsetjmp(bad_function, 0) == 0) {
                uintptr_t code = (uintptr_t)JS_VALUE_GET_OBJ(f->cur_func)->u.func.function_bytecode;
                if (bsearch(&code, codes, code_count, sizeof *codes, by_address)) {
                    s->js[s->js_count - 1] = code;
                }
            }
            bad_code = 0;
        }
        ok = true;
    }
    reading = 0;
    return ok;
}

static void on_tick(int signal, siginfo_t *info, void *context) {
    (void)signal, (void)info;
    if (!inside) {
        return;
    }
    if (sample_count == MAX_SAMPLES) {
        lost++;
        return;
    }
    const ucontext_t *uc = context;
    uintptr_t pc, fp;
#if defined(__APPLE__) && defined(__aarch64__)
    pc = uc->uc_mcontext->__ss.__pc, fp = uc->uc_mcontext->__ss.__fp;
#elif defined(__APPLE__)
    pc = uc->uc_mcontext->__ss.__rip, fp = uc->uc_mcontext->__ss.__rbp;
#elif defined(__aarch64__)
    pc = uc->uc_mcontext.pc, fp = uc->uc_mcontext.regs[29];
#else
    pc = uc->uc_mcontext.gregs[REG_RIP], fp = uc->uc_mcontext.gregs[REG_RBP];
#endif
    Sample *s = &samples[sample_count];
    s->c_count = 0;
    s->c[s->c_count++] = pc;
    /* Frame records on this thread's stack, each above the one before. */
    uintptr_t low = (uintptr_t)&s;
    while (s->c_count < MAX_C && fp > low && fp < stack_top && fp % sizeof(void *) == 0) {
        const uintptr_t *record = (const uintptr_t *)fp;
        s->c[s->c_count++] = record[1];
        low = fp;
        fp = record[0];
    }
    if (!read_js_stack(s)) {
        bad_code = 0;
        unreadable++;
        return;
    }
    sample_count++;
}

/* The names of private methods are not text. */
static bool is_plain(const char *name) {
    if (!name || !*name) {
        return false;
    }
    for (; *name; name++) {
        if (*name <= ' ' || *name > '~') {
            return false;
        }
    }
    return true;
}

static double now_ms(clockid_t clock) {
    struct timespec t;
    clock_gettime(clock, &t);
    return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static int by_size(const void *a, const void *b) {
    double x = *(const double *)a, y = *(const double *)b;
    return (x > y) - (x < y);
}

static void print_stats(FILE *out, const char *name, double *values, int count) {
    double sum = 0;
    for (int i = 0; i < count; i++) {
        sum += values[i];
    }
    qsort(values, count, sizeof *values, by_size);
    fprintf(out, "T %s %.3f %.3f %.3f\n", name, sum / count, values[count / 2], values[(count * 95 + 99) / 100 - 1]);
}

int main(int argc, char **argv) {
    if (argc != 6) {
        fprintf(stderr, "usage: profile BUNDLE COMPOSITION FRAMES sample|time OUT\n");
        return 2;
    }
    int frames = atoi(argv[3]);
    bool sampling = strcmp(argv[4], "sample") == 0;
    FILE *in = fopen(argv[1], "rb"), *out = fopen(argv[5], "w");
    if (!in || !out || frames < 1) {
        fprintf(stderr, "cannot open the files, or no frames\n");
        return 2;
    }
    fseek(in, 0, SEEK_END);
    size_t len = ftell(in);
    rewind(in);
    uint8_t *source = malloc(len);
    if (fread(source, 1, len, in) != len) {
        return 2;
    }
    fclose(in);
    stack_top = (uintptr_t)__builtin_frame_address(0) + 1;
    BvjsConfig config = {.max_stack_bytes = 1 << 20, .random_seed = 0, .epoch_ms = 0, .wait_limit_ms = 30000};
    uint64_t host = bvjs_open(&config);
    if (!host || bvjs_load(host, (const uint8_t *)"bundle.js", 9, source, len, NULL, 0) != BVJS_OK) {
        fprintf(stderr, "the bundle does not load\n");
        return 1;
    }
    double *wall = calloc(frames, sizeof *wall), *cpu = calloc(frames, sizeof *cpu);
    uint64_t hash = UINT64_C(14695981039346656037);
    uint8_t *bytes = NULL;
    if (sampling) {
        samples = malloc(MAX_SAMPLES * sizeof *samples);
        memset(samples, 0, MAX_SAMPLES * sizeof *samples);
        struct sigaction action = {.sa_sigaction = on_tick, .sa_flags = SA_SIGINFO | SA_RESTART};
        sigaction(SIGALRM, &action, NULL);
        find_codes();
        /* SA_NODEFER, because siglongjmp leaves the handler without unblocking the signal. */
        struct sigaction bad = {.sa_handler = on_bad_read, .sa_flags = SA_NODEFER};
        sigaction(SIGSEGV, &bad, NULL);
        sigaction(SIGBUS, &bad, NULL);
        struct itimerval every = {{0, 997}, {0, 997}};
        setitimer(ITIMER_REAL, &every, NULL);
    }
    for (int i = 0; i < frames; i++) {
        double w = now_ms(CLOCK_MONOTONIC), c = now_ms(CLOCK_THREAD_CPUTIME_ID);
        inside = 1;
        int32_t rc = bvjs_evaluate(host, (const uint8_t *)argv[2], strlen(argv[2]), (const uint8_t *)"{}", 2, i, i * 1000.0 / 30.0);
        size_t size = bvjs_output_len(host);
        if (rc == BVJS_OK) {
            bytes = realloc(bytes, size + 1);
            bvjs_output_read(host, bytes, size);
        }
        inside = 0;
        cpu[i] = now_ms(CLOCK_THREAD_CPUTIME_ID) - c;
        wall[i] = now_ms(CLOCK_MONOTONIC) - w;
        if (rc != BVJS_OK) {
            fprintf(stderr, "frame %d: error %d\n", i, rc);
            return 1;
        }
        for (size_t b = 0; b < size; b++) {
            hash = (hash ^ bytes[b]) * UINT64_C(1099511628211);
        }
    }
    struct itimerval never = {{0, 0}, {0, 0}};
    setitimer(ITIMER_REAL, &never, NULL);

    fprintf(out, "H %016llx\nF %d\nA %llx\nL %d\nU %d\n", (unsigned long long)hash, frames,
            (unsigned long long)(uintptr_t)&bvjs_evaluate, (int)lost, (int)unreadable);
    print_stats(out, "wall", wall, frames);
    print_stats(out, "cpu", cpu, frames);
    JSContext *ctx = runtime ? list_entry(runtime->context_list.next, JSContext, link) : NULL;
    for (int i = 0; i < sample_count; i++) {
        Sample *s = &samples[i];
        fputs("S", out);
        for (int j = 0; j < s->c_count; j++) {
            fprintf(out, " %llx", (unsigned long long)s->c[j]);
        }
        fprintf(out, " |");
        for (int j = 0; j < s->js_count; j++) {
            if (s->js[j] == 1) {
                fprintf(out, " C");
                continue;
            }
            JSFunctionBytecode *b = (JSFunctionBytecode *)s->js[j];
            const char *name = JS_AtomToCString(ctx, b->func_name);
            fprintf(out, " %s:%d", is_plain(name) ? name : "(anonymous)", b->line_num);
            JS_FreeCString(ctx, name);
        }
        fprintf(out, "\n");
    }
    fclose(out);
    bvjs_close(host);
    return 0;
}
