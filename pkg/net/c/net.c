#include "net.h"

#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

/* Declared from the public manual of libcurl, https://curl.se/libcurl/c/. Only what is called here. The manual gives no numbers for the
 * options. So curl_easy_option_by_name() asks the library for them, which it can since 7.73.0. */
typedef void CURL;
typedef void CURLM;
struct curl_slist;
struct curl_easyoption {
    const char *name;
    int id;
    int type;
    unsigned int flags;
};
struct CURLMsg {
    int msg;
    CURL *easy_handle;
    union {
        void *whatever;
        int result;
    } data;
};
struct curl_sockaddr {
    int family;
    int socktype;
    int protocol;
    unsigned int addrlen;
    struct sockaddr addr;
};
/* https://curl.se/libcurl/c/libcurl-errors.html */
#define CURLE_OK 0
#define CURLE_COULDNT_RESOLVE_HOST 6
#define CURLE_COULDNT_CONNECT 7
#define CURLE_OPERATION_TIMEDOUT 28
#define CURLE_PEER_FAILED_VERIFICATION 60
#define CURLE_SSL_CACERT_BADFILE 77
#define CURLM_OK 0

typedef struct Library {
    CURL *(*easy_init)(void);
    int (*easy_setopt)(CURL *, int, ...);
    void (*easy_cleanup)(CURL *);
    const char *(*easy_strerror)(int);
    const struct curl_easyoption *(*easy_option_by_name)(const char *);
    struct curl_slist *(*slist_append)(struct curl_slist *, const char *);
    void (*slist_free_all)(struct curl_slist *);
    CURLM *(*multi_init)(void);
    int (*multi_add_handle)(CURLM *, CURL *);
    int (*multi_remove_handle)(CURLM *, CURL *);
    int (*multi_perform)(CURLM *, int *);
    int (*multi_poll)(CURLM *, void *, unsigned int, int, int *);
    struct CURLMsg *(*multi_info_read)(CURLM *, int *);
    int (*multi_cleanup)(CURLM *);
} Library;

#define NAME(field) {"curl_" #field, offsetof(Library, field)}
static const struct {
    const char *name;
    size_t at;
} FUNCTIONS[] = {
    NAME(easy_init), NAME(easy_setopt), NAME(easy_cleanup), NAME(easy_strerror), NAME(easy_option_by_name), NAME(slist_append), NAME(slist_free_all),
    NAME(multi_init), NAME(multi_add_handle), NAME(multi_remove_handle), NAME(multi_perform), NAME(multi_poll), NAME(multi_info_read), NAME(multi_cleanup),
};

enum { URL, HTTPHEADER, USERAGENT, ACCEPT_ENCODING, PROXY, CAINFO, NOSIGNAL, CONNECTTIMEOUT_MS, TIMEOUT_MS, WRITEFUNCTION, WRITEDATA, HEADERFUNCTION, HEADERDATA, OPENSOCKETFUNCTION, OPENSOCKETDATA, OPTIONS };
static const char *const OPTION_NAMES[OPTIONS] = {"URL", "HTTPHEADER", "USERAGENT", "ACCEPT_ENCODING", "PROXY", "CAINFO", "NOSIGNAL", "CONNECTTIMEOUT_MS", "TIMEOUT_MS", "WRITEFUNCTION", "WRITEDATA", "HEADERFUNCTION", "HEADERDATA", "OPENSOCKETFUNCTION", "OPENSOCKETDATA"};

#if defined(__APPLE__)
static const char *const FILES[] = {"libcurl.4.dylib"};
#else
/* Debian and Ubuntu have the second one for Git. */
static const char *const FILES[] = {"libcurl.so.4", "libcurl-gnutls.so.4"};
#endif

/* Requests at the same time, over all hosts. */
#define MOST_AT_ONCE 6
#define MOST_HEADER_BYTES 262144
#define TICK_MS 100

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
/* Loaded once and never unloaded. */
static Library curl;
static int options[OPTIONS];
static bool is_loaded;

static int32_t load_file(const char *file) {
    void *library = dlopen(file, RTLD_NOW | RTLD_LOCAL);
    if (library == NULL) {
        return BVNET_NO_LIBRARY;
    }
    for (size_t i = 0; i < sizeof FUNCTIONS / sizeof *FUNCTIONS; i++) {
        void *function = dlsym(library, FUNCTIONS[i].name);
        if (function == NULL) {
            dlclose(library);
            return BVNET_OLD_LIBRARY;
        }
        memcpy((char *)&curl + FUNCTIONS[i].at, &function, sizeof function);
    }
    for (int i = 0; i < OPTIONS; i++) {
        const struct curl_easyoption *option = curl.easy_option_by_name(OPTION_NAMES[i]);
        if (option == NULL) {
            dlclose(library);
            return BVNET_OLD_LIBRARY;
        }
        options[i] = option->id;
    }
    /* Manual, curl_easy_init: the first call sets up the whole library, which not every version can do in two threads at once. */
    CURL *first = curl.easy_init();
    if (first == NULL) {
        dlclose(library);
        return BVNET_OUT_OF_MEMORY;
    }
    curl.easy_cleanup(first);
    is_loaded = true;
    return BVNET_OK;
}

static int32_t load_library(void) {
    int32_t problem = is_loaded ? BVNET_OK : BVNET_NO_LIBRARY;
    for (size_t i = 0; problem != BVNET_OK && i < sizeof FILES / sizeof *FILES; i++) {
        int32_t found = load_file(FILES[i]);
        /* An old one says more than none. */
        if (found != BVNET_NO_LIBRARY) {
            problem = found;
        }
    }
    return problem;
}

/* The system sends SIGPIPE to a thread that writes to a connection which the other end has closed, and that ends the whole program.
 * NOSIGNAL has to be 1 in a program with threads, and then libcurl leaves this signal to us (manual, CURLOPT_NOSIGNAL and "Signals" in
 * threadsafe). So every function that can write or close a connection keeps it away from its own thread. The write fails all the same. */
typedef struct Quiet {
    sigset_t before;
    bool was_pending;
} Quiet;

#if defined(__APPLE__)
/* open_socket switches the signal off for each connection. */
static void begin_quiet(Quiet *quiet) { (void)quiet; }
static void end_quiet(const Quiet *quiet) { (void)quiet; }
#else
static void begin_quiet(Quiet *quiet) {
    sigset_t pipe;
    sigset_t pending;
    sigemptyset(&pipe);
    sigaddset(&pipe, SIGPIPE);
    sigemptyset(&pending);
    (void)sigpending(&pending);
    quiet->was_pending = sigismember(&pending, SIGPIPE) == 1;
    pthread_sigmask(SIG_BLOCK, &pipe, &quiet->before);
}

static void end_quiet(const Quiet *quiet) {
    /* One that waited before is not ours. */
    if (!quiet->was_pending) {
        sigset_t pipe;
        const struct timespec now = {0};
        sigemptyset(&pipe);
        sigaddset(&pipe, SIGPIPE);
        while (sigtimedwait(&pipe, NULL, &now) == -1 && errno == EINTR) {
        }
    }
    pthread_sigmask(SIG_SETMASK, &quiet->before, NULL);
}
#endif

typedef struct Text {
    uint8_t *bytes;
    size_t len;
    size_t room;
} Text;

static bool add_bytes(Text *text, const void *bytes, size_t len) {
    if (len > text->room - text->len) {
        size_t room = text->room < 4096 ? 4096 : text->room;
        while (room - text->len < len) {
            if (room > SIZE_MAX / 2) {
                return false;
            }
            room *= 2;
        }
        uint8_t *larger = realloc(text->bytes, room);
        if (larger == NULL) {
            return false;
        }
        text->bytes = larger;
        text->room = room;
    }
    if (len > 0) {
        memcpy(text->bytes + text->len, bytes, len);
    }
    text->len += len;
    return true;
}

typedef struct Net Net;
/* What bvnet_limit says. */
typedef struct Asked {
    int64_t connect_ms;
    int64_t answer_ms;
    uint64_t most_bytes;
    bool may_be_private;
} Asked;
typedef struct Request {
    Net *net;
    CURL *easy;
    struct curl_slist *lines;
    Asked asked;
    bool runs;
    bool has_private;
    bool has_body;
    /* 0 while the request runs. */
    int32_t problem;
    /* Why a callback has ended it, or 0. */
    int32_t own;
    int result;
    int32_t status;
    Text headers;
    Text body;
} Request;

struct Net {
    CURLM *multi;
    char *ca_file;
    Request **requests;
    size_t count;
    size_t room;
    /* For the requests that are added next. */
    Asked asked;
    /* Bytes that all bodies of this run may still have. */
    uint64_t left;
    /* The first request that has not begun, and how many are running. */
    size_t next;
    int active;
};

/* A copy with a zero byte after it. NULL if it has a zero byte itself, or if memory is out. */
static char *copy_text(const uint8_t *text, size_t len) {
    if (len == SIZE_MAX || (len > 0 && memchr(text, 0, len) != NULL)) {
        return NULL;
    }
    char *copy = malloc(len + 1);
    if (copy != NULL) {
        if (len > 0) {
            memcpy(copy, text, len);
        }
        copy[len] = 0;
    }
    return copy;
}

uint64_t bvnet_open(const uint8_t *ca_file, size_t ca_file_len, int32_t *problem) {
    pthread_mutex_lock(&lock);
    *problem = load_library();
    pthread_mutex_unlock(&lock);
    if (*problem != BVNET_OK) {
        return 0;
    }
    Net *net = calloc(1, sizeof *net);
    if (net != NULL) {
        net->multi = curl.multi_init();
        net->ca_file = ca_file_len == 0 ? NULL : copy_text(ca_file, ca_file_len);
        if (net->multi != NULL && (ca_file_len == 0 || net->ca_file != NULL)) {
            return (uint64_t)(uintptr_t)net;
        }
        bvnet_close((uint64_t)(uintptr_t)net);
    }
    *problem = BVNET_OUT_OF_MEMORY;
    return 0;
}

static void free_request(Request *r) {
    if (r->easy != NULL) {
        if (r->runs) {
            curl.multi_remove_handle(r->net->multi, r->easy);
        }
        curl.easy_cleanup(r->easy);
    }
    curl.slist_free_all(r->lines);
    free(r->headers.bytes);
    free(r->body.bytes);
    free(r);
}

void bvnet_clear(uint64_t handle) {
    Net *net = (Net *)(uintptr_t)handle;
    Quiet quiet;
    begin_quiet(&quiet);
    for (size_t i = 0; i < net->count; i++) {
        free_request(net->requests[i]);
    }
    net->count = 0;
    end_quiet(&quiet);
}

void bvnet_close(uint64_t handle) {
    Net *net = (Net *)(uintptr_t)handle;
    if (net == NULL) {
        return;
    }
    bvnet_clear(handle);
    if (net->multi != NULL) {
        Quiet quiet;
        begin_quiet(&quiet);
        curl.multi_cleanup(net->multi);
        end_quiet(&quiet);
    }
    free(net->requests);
    free(net->ca_file);
    free(net);
}

/* The networks that are no public internet, from IANA's lists:
 * https://www.iana.org/assignments/iana-ipv4-special-registry and https://www.iana.org/assignments/iana-ipv6-special-registry */
typedef struct Block {
    uint8_t start[16];
    int bits;
} Block;
static const Block NOT_PUBLIC_4[] = {
    {{0}, 8}, {{10}, 8}, {{100, 64}, 10}, {{127}, 8}, {{169, 254}, 16}, {{172, 16}, 12}, {{192, 0, 0}, 24}, {{192, 0, 2}, 24},
    {{192, 88, 99}, 24}, {{192, 168}, 16}, {{198, 18}, 15}, {{198, 51, 100}, 24}, {{203, 0, 113}, 24},
    /* Many receivers, and what is kept back. */
    {{224}, 4}, {{240}, 4},
};
static const Block PUBLIC_6 = {{0x20}, 3};
/* 2002:: carries an IPv4 address that nobody would check. */
static const Block NOT_PUBLIC_6[] = {{{0x20, 0x01}, 23}, {{0x20, 0x01, 0x0d, 0xb8}, 32}, {{0x20, 0x02}, 16}, {{0x3f, 0xff}, 20}};
/* Two forms of an IPv4 address: ::ffff:a.b.c.d, and 64:ff9b::a.b.c.d in networks that have only IPv6. */
static const Block MAPPED_4 = {{0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff}, 96};
static const Block TRANSLATED_4 = {{0x00, 0x64, 0xff, 0x9b}, 96};

static bool is_in(const uint8_t *address, const Block *block) {
    int whole = block->bits / 8;
    int rest = block->bits % 8;
    if (memcmp(address, block->start, (size_t)whole) != 0) {
        return false;
    }
    return rest == 0 || ((address[whole] ^ block->start[whole]) >> (8 - rest)) == 0;
}

int32_t bvnet_is_public(const uint8_t *address, size_t len) {
    if (len == 4) {
        for (size_t i = 0; i < sizeof NOT_PUBLIC_4 / sizeof *NOT_PUBLIC_4; i++) {
            if (is_in(address, &NOT_PUBLIC_4[i])) {
                return 0;
            }
        }
        return 1;
    }
    if (len != 16) {
        return 0;
    }
    if (is_in(address, &MAPPED_4) || is_in(address, &TRANSLATED_4)) {
        return bvnet_is_public(address + 12, 4);
    }
    if (!is_in(address, &PUBLIC_6)) {
        return 0;
    }
    for (size_t i = 0; i < sizeof NOT_PUBLIC_6 / sizeof *NOT_PUBLIC_6; i++) {
        if (is_in(address, &NOT_PUBLIC_6[i])) {
            return 0;
        }
    }
    return 1;
}

/* libcurl asks for every address that it is about to use. So a name that points into the user's own network is caught too. */
static int open_socket(void *user, int purpose, struct curl_sockaddr *to) {
    Request *r = user;
    (void)purpose;
    bool is_public = false;
    if (to->family == AF_INET && to->addrlen >= sizeof(struct sockaddr_in)) {
        struct sockaddr_in in;
        memcpy(&in, &to->addr, sizeof in);
        is_public = bvnet_is_public((const uint8_t *)&in.sin_addr, 4) != 0;
    } else if (to->family == AF_INET6 && to->addrlen >= sizeof(struct sockaddr_in6)) {
        struct sockaddr_in6 in;
        memcpy(&in, &to->addr, sizeof in);
        is_public = bvnet_is_public((const uint8_t *)&in.sin6_addr, 16) != 0;
    } else {
        return -1;
    }
    if (!is_public && !r->asked.may_be_private) {
        r->has_private = true;
        return -1;
    }
    int fd = socket(to->family, to->socktype, to->protocol);
    if (fd >= 0) {
        (void)fcntl(fd, F_SETFD, FD_CLOEXEC);
#if defined(__APPLE__)
        const int on = 1;
        if (setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on) != 0) {
            close(fd);
            return -1;
        }
#endif
    }
    return fd;
}

static size_t take_header(char *line, size_t size, size_t count, void *user) {
    Request *r = user;
    size_t len = size * count;
    /* Lines after the body are of no use here. */
    if (r->has_body) {
        return len;
    }
    if (len >= 5 && memcmp(line, "HTTP/", 5) == 0) {
        /* The line of the status, which stays as the first one. There can be more than one answer, such as "100 Continue" before the
         * real one. */
        r->headers.len = 0;
        r->status = 0;
        const char *space = memchr(line, ' ', len);
        for (size_t i = 1; space != NULL && i <= 3 && space + i < line + len && space[i] >= '0' && space[i] <= '9'; i++) {
            r->status = r->status * 10 + (space[i] - '0');
        }
    }
    if (len > MOST_HEADER_BYTES - r->headers.len) {
        r->own = BVNET_BAD_ANSWER;
        return 0;
    }
    if (!add_bytes(&r->headers, line, len)) {
        r->own = BVNET_OUT_OF_MEMORY;
        return 0;
    }
    return len;
}

static size_t take_body(char *bytes, size_t size, size_t count, void *user) {
    Request *r = user;
    size_t len = size * count;
    r->has_body = true;
    if (len > r->asked.most_bytes - r->body.len) {
        r->own = BVNET_TOO_LARGE;
    } else if (len > r->net->left) {
        r->own = BVNET_FILM_TOO_LARGE;
    } else if (!add_bytes(&r->body, bytes, len)) {
        r->own = BVNET_OUT_OF_MEMORY;
    } else {
        r->net->left -= len;
        return len;
    }
    return 0;
}

static bool set_up(Request *r, const char *url, char *headers) {
    for (char *line = headers; *line != 0;) {
        char *end = strchr(line, '\n');
        if (end != NULL) {
            *end = 0;
        }
        struct curl_slist *lines = curl.slist_append(r->lines, line);
        if (lines == NULL) {
            return false;
        }
        r->lines = lines;
        if (end == NULL) {
            break;
        }
        line = end + 1;
    }
    const char *ca_file = r->net->ca_file;
#define SET(option, value) (curl.easy_setopt(r->easy, options[option], value) == CURLE_OK)
    return SET(URL, url) && SET(HTTPHEADER, r->lines) && SET(USERAGENT, "blood-video")
           /* All that it can unpack. */
           && SET(ACCEPT_ENCODING, "")
           /* Not from the environment: open_socket would then only see the address of the proxy. */
           && SET(PROXY, "") && (ca_file == NULL || SET(CAINFO, ca_file)) && SET(NOSIGNAL, 1L)
           && SET(CONNECTTIMEOUT_MS, (long)r->asked.connect_ms) && SET(TIMEOUT_MS, (long)r->asked.answer_ms)
           && SET(WRITEFUNCTION, take_body) && SET(WRITEDATA, r) && SET(HEADERFUNCTION, take_header) && SET(HEADERDATA, r)
           && SET(OPENSOCKETFUNCTION, open_socket) && SET(OPENSOCKETDATA, r);
#undef SET
}

void bvnet_limit(uint64_t handle, int64_t connect_ms, int64_t answer_ms, uint64_t most_bytes, int32_t may_be_private) {
    Net *net = (Net *)(uintptr_t)handle;
    net->asked = (Asked){connect_ms, answer_ms, most_bytes, may_be_private != 0};
}

int32_t bvnet_add(uint64_t handle, const uint8_t *url, size_t url_len, const uint8_t *headers, size_t headers_len) {
    Net *net = (Net *)(uintptr_t)handle;
    if (net->count == net->room) {
        size_t room = net->room == 0 ? 16 : net->room * 2;
        Request **larger = realloc(net->requests, room * sizeof *larger);
        if (larger == NULL) {
            return 0;
        }
        net->requests = larger;
        net->room = room;
    }
    Request *r = calloc(1, sizeof *r);
    if (r == NULL) {
        return 0;
    }
    r->net = net;
    r->asked = net->asked;
    r->easy = curl.easy_init();
    char *address = copy_text(url, url_len);
    char *lines = copy_text(headers, headers_len);
    bool ok = r->easy != NULL && address != NULL && lines != NULL && set_up(r, address, lines);
    free(address);
    free(lines);
    if (!ok) {
        free_request(r);
        return 0;
    }
    net->requests[net->count++] = r;
    return 1;
}

static int32_t problem_of(const Request *r) {
    if (r->own != 0) {
        return r->own;
    }
    switch (r->result) {
    case CURLE_OK:
        return r->status >= 100 ? BVNET_OK : BVNET_BAD_ANSWER;
    case CURLE_COULDNT_RESOLVE_HOST:
        return BVNET_NO_HOST;
    case CURLE_COULDNT_CONNECT:
        return r->has_private ? BVNET_PRIVATE : BVNET_NO_CONNECTION;
    case CURLE_OPERATION_TIMEDOUT:
        return BVNET_TIMEOUT;
    case CURLE_PEER_FAILED_VERIFICATION:
        return BVNET_CERTIFICATE;
    case CURLE_SSL_CACERT_BADFILE:
        return BVNET_NO_TRUST;
    default:
        return BVNET_BROKEN;
    }
}

static void end_request(Request *r, int32_t problem) {
    if (r->runs) {
        curl.multi_remove_handle(r->net->multi, r->easy);
        r->runs = false;
    }
    r->problem = problem;
    if (problem != BVNET_OK) {
        /* What was not finished frees its part again. */
        r->net->left += r->body.len;
        r->body.len = 0;
    }
}

static void end_all(Net *net, int32_t problem) {
    for (size_t i = 0; i < net->count; i++) {
        if (net->requests[i]->runs || i >= net->next) {
            end_request(net->requests[i], problem);
        }
    }
    net->next = net->count;
    net->active = 0;
}

void bvnet_start(uint64_t handle, uint64_t most_bytes) {
    Net *net = (Net *)(uintptr_t)handle;
    net->left = most_bytes;
    net->next = 0;
    net->active = 0;
}

static int32_t step(Net *net) {
    for (; net->next < net->count && net->active < MOST_AT_ONCE; net->next++) {
        Request *r = net->requests[net->next];
        if (curl.multi_add_handle(net->multi, r->easy) == CURLM_OK) {
            r->runs = true;
            net->active++;
        } else {
            end_request(r, BVNET_OUT_OF_MEMORY);
        }
    }
    int running = 0;
    bool ok = curl.multi_perform(net->multi, &running) == CURLM_OK;
    int waiting = 0;
    /* Manual, curl_multi_info_read: there is only one kind of message, that a request is done. */
    for (struct CURLMsg *message; (message = curl.multi_info_read(net->multi, &waiting)) != NULL;) {
        CURL *easy = message->easy_handle;
        int result = message->data.result;
        for (size_t i = 0; i < net->next; i++) {
            Request *r = net->requests[i];
            if (r->easy == easy && r->runs) {
                r->result = result;
                end_request(r, problem_of(r));
                net->active--;
                break;
            }
        }
    }
    if (ok && net->active > 0 && net->active == running) {
        ok = curl.multi_poll(net->multi, NULL, 0, TICK_MS, NULL) == CURLM_OK;
    }
    if (!ok) {
        end_all(net, BVNET_BROKEN);
    }
    return net->next < net->count || net->active > 0;
}

int32_t bvnet_step(uint64_t handle) {
    Quiet quiet;
    begin_quiet(&quiet);
    int32_t goes_on = step((Net *)(uintptr_t)handle);
    end_quiet(&quiet);
    return goes_on;
}

void bvnet_stop(uint64_t handle) {
    Quiet quiet;
    begin_quiet(&quiet);
    end_all((Net *)(uintptr_t)handle, BVNET_STOPPED);
    end_quiet(&quiet);
}

static Request *request_of(uint64_t handle, uint64_t request) {
    Net *net = (Net *)(uintptr_t)handle;
    return request < net->count ? net->requests[request] : NULL;
}

void bvnet_answer(uint64_t handle, uint64_t request, BvnetAnswer *out) {
    const Request *r = request_of(handle, request);
    if (r == NULL) {
        *out = (BvnetAnswer){.problem = BVNET_BROKEN};
        return;
    }
    *out = (BvnetAnswer){.problem = r->problem, .status = r->status, .headers_len = r->headers.len, .body_len = r->body.len};
}

static uint64_t copy_out(const void *bytes, size_t len, uint8_t *out, size_t out_len) {
    size_t n = len < out_len ? len : out_len;
    if (n > 0) {
        memcpy(out, bytes, n);
    }
    return n;
}

uint64_t bvnet_headers(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len) {
    const Request *r = request_of(handle, request);
    return r == NULL ? 0 : copy_out(r->headers.bytes, r->headers.len, out, out_len);
}

uint64_t bvnet_body(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len) {
    const Request *r = request_of(handle, request);
    return r == NULL ? 0 : copy_out(r->body.bytes, r->body.len, out, out_len);
}

uint64_t bvnet_reason(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len) {
    const Request *r = request_of(handle, request);
    const char *text = r == NULL || r->result == CURLE_OK ? NULL : curl.easy_strerror(r->result);
    return text == NULL ? 0 : copy_out(text, strlen(text), out, out_len);
}

void bvnet_wait(void) {
    const struct timespec tick = {.tv_nsec = TICK_MS * 1000000L};
    nanosleep(&tick, NULL);
}
