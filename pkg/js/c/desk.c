#include "desk.h"

#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

typedef enum State { IDLE, ASKED, TAKEN, ANSWERED, REFUSED } State;

struct BvDesk {
    struct BvDesk *next;
    uint64_t id; /* never used again */
    size_t users; /* the desk itself until it is closed, and every host that has it */
    bool closed;
    bool left;
    uint64_t calls_ended; /* that bvjs_desk_next has not told yet */
    State state;
    int32_t about;
    uint32_t node;
    uint8_t *ops;
    size_t ops_len;
    uint8_t *fonts;
    size_t fonts_len;
    double numbers[BVJS_MAX_NUMBERS];
    size_t count;
    char *text;
    size_t text_len;
    pthread_cond_t changed;
};

/* One lock for all desks. It is held for a few instructions or for the copy of one message. */
static pthread_mutex_t desks_lock = PTHREAD_MUTEX_INITIALIZER;
static BvDesk *all_desks;
static uint64_t newest_desk;

/* All static functions here need the lock. */
static BvDesk *find(uint64_t id) {
    BvDesk *desk = all_desks;
    while (desk && desk->id != id) {
        desk = desk->next;
    }
    return desk && !desk->closed ? desk : NULL;
}

static void release(BvDesk *desk) {
    if (--desk->users > 0) {
        return;
    }
    BvDesk **at = &all_desks;
    while (*at != desk) {
        at = &(*at)->next;
    }
    *at = desk->next;
    pthread_cond_destroy(&desk->changed);
    free(desk->ops);
    free(desk->fonts);
    free(desk->text);
    free(desk);
}

/* False if memory ran out. Keeps the old text then. */
static bool copy(uint8_t **to, size_t *to_len, const uint8_t *from, size_t len) {
    uint8_t *made = malloc(len > 0 ? len : 1);
    if (!made) {
        return false;
    }
    if (len > 0) {
        memcpy(made, from, len);
    }
    free(*to);
    *to = made;
    *to_len = len;
    return true;
}

static void refuse(BvDesk *desk, const char *text, size_t len) {
    if (desk->state != ASKED && desk->state != TAKEN) {
        return;
    }
    if (!copy((uint8_t **)&desk->text, &desk->text_len, (const uint8_t *)text, len)) {
        free(desk->text);
        desk->text = NULL;
        desk->text_len = 0;
    }
    desk->state = REFUSED;
    pthread_cond_broadcast(&desk->changed);
}

uint64_t bvjs_desk_open(void) {
    BvDesk *desk = calloc(1, sizeof *desk);
    if (!desk) {
        return 0;
    }
    if (pthread_cond_init(&desk->changed, NULL) != 0) {
        free(desk);
        return 0;
    }
    desk->users = 1;
    pthread_mutex_lock(&desks_lock);
    uint64_t id = desk->id = ++newest_desk;
    desk->next = all_desks;
    all_desks = desk;
    pthread_mutex_unlock(&desks_lock);
    return id;
}

void bvjs_desk_close(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk) {
        desk->closed = true;
        pthread_cond_broadcast(&desk->changed);
        release(desk);
    }
    pthread_mutex_unlock(&desks_lock);
}

int32_t bvjs_desk_next(uint64_t id) {
    static const char UNANSWERED[] = "the renderer gave no answer";
    int32_t what = BVJS_DESK_LEFT;
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk) {
        if (desk->state == TAKEN) {
            refuse(desk, UNANSWERED, sizeof UNANSWERED - 1);
        }
        desk->users++; /* so that it is still there after the wait */
        while (!desk->closed && !desk->left && desk->calls_ended == 0 && desk->state != ASKED) {
            pthread_cond_wait(&desk->changed, &desks_lock);
        }
        if (!desk->closed && desk->calls_ended > 0) {
            desk->calls_ended--;
            what = BVJS_DESK_CALL_ENDED;
        } else if (!desk->closed && desk->state == ASKED) {
            desk->state = TAKEN;
            what = BVJS_DESK_QUESTION;
        }
        release(desk);
    }
    pthread_mutex_unlock(&desks_lock);
    return what;
}

int32_t bvjs_desk_about(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    int32_t about = desk ? desk->about : BVJS_ABOUT_SIZES;
    pthread_mutex_unlock(&desks_lock);
    return about;
}

uint32_t bvjs_desk_node(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    uint32_t node = desk ? desk->node : 0;
    pthread_mutex_unlock(&desks_lock);
    return node;
}

bool bvjs_desk_has_ops(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    bool has = desk && desk->ops;
    pthread_mutex_unlock(&desks_lock);
    return has;
}

/* The length of one of the two texts. Copies it too if it fits into `out`. */
static uint64_t read_text(uint64_t id, bool fonts, uint8_t *out, size_t out_len) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    const uint8_t *text = !desk ? NULL : fonts ? desk->fonts : desk->ops;
    size_t len = !text ? 0 : fonts ? desk->fonts_len : desk->ops_len;
    if (out && len > 0 && len <= out_len) {
        memcpy(out, text, len);
    }
    pthread_mutex_unlock(&desks_lock);
    return len;
}

uint64_t bvjs_desk_ops_len(uint64_t id) {
    return read_text(id, false, NULL, 0);
}

uint64_t bvjs_desk_ops_read(uint64_t id, uint8_t *out, size_t out_len) {
    return read_text(id, false, out, out_len);
}

uint64_t bvjs_desk_fonts_len(uint64_t id) {
    return read_text(id, true, NULL, 0);
}

uint64_t bvjs_desk_fonts_read(uint64_t id, uint8_t *out, size_t out_len) {
    return read_text(id, true, out, out_len);
}

void bvjs_desk_answer(uint64_t id, const double *numbers, size_t count) {
    static const char TOO_MANY[] = "the renderer answered with too many numbers";
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk && desk->state == TAKEN) {
        if (count > BVJS_MAX_NUMBERS) {
            refuse(desk, TOO_MANY, sizeof TOO_MANY - 1);
        } else {
            if (count > 0) {
                memcpy(desk->numbers, numbers, count * sizeof *numbers);
            }
            desk->count = count;
            desk->state = ANSWERED;
            pthread_cond_broadcast(&desk->changed);
        }
    }
    pthread_mutex_unlock(&desks_lock);
}

void bvjs_desk_refuse(uint64_t id, const uint8_t *text, size_t text_len) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk && desk->state == TAKEN) {
        refuse(desk, (const char *)text, text_len);
    }
    pthread_mutex_unlock(&desks_lock);
}

void bvjs_desk_leave(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk) {
        desk->left = true;
        pthread_cond_broadcast(&desk->changed);
    }
    pthread_mutex_unlock(&desks_lock);
}

bool bvjs_desk_is_open(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    bool is_open = find(id) != NULL;
    pthread_mutex_unlock(&desks_lock);
    return is_open;
}

BvDesk *bv_desk_use(uint64_t id) {
    pthread_mutex_lock(&desks_lock);
    BvDesk *desk = find(id);
    if (desk) {
        desk->users++;
    }
    pthread_mutex_unlock(&desks_lock);
    return desk;
}

void bv_desk_drop(BvDesk *desk) {
    pthread_mutex_lock(&desks_lock);
    desk->left = true;
    pthread_cond_broadcast(&desk->changed);
    release(desk);
    pthread_mutex_unlock(&desks_lock);
}

void bv_desk_call_ended(BvDesk *desk) {
    pthread_mutex_lock(&desks_lock);
    desk->calls_ended++;
    pthread_cond_broadcast(&desk->changed);
    pthread_mutex_unlock(&desks_lock);
}

/* A tenth of a second from now. macOS can only wait by this clock. If somebody sets it, a wait is shorter or longer, and no answer is lost. */
static struct timespec soon(void) {
    struct timespec at;
    clock_gettime(CLOCK_REALTIME, &at);
    at.tv_nsec += 100000000;
    if (at.tv_nsec >= 1000000000) {
        at.tv_nsec -= 1000000000;
        at.tv_sec++;
    }
    return at;
}

BvReply bv_desk_ask(BvDesk *desk, const BvQuestion *question, bool (*go_on)(void *), void *opaque, double *numbers, size_t *count,
                    char **text, size_t *text_len) {
    BvReply reply;
    pthread_mutex_lock(&desks_lock);
    if (!question->ops) {
        free(desk->ops);
        desk->ops = NULL;
        desk->ops_len = 0;
    }
    if (desk->closed) {
        reply = BV_NOBODY;
    } else if ((question->ops && !copy(&desk->ops, &desk->ops_len, question->ops, question->ops_len))
               || !copy(&desk->fonts, &desk->fonts_len, question->fonts, question->fonts_len)) {
        reply = BV_NO_MEMORY;
    } else {
        desk->about = question->about;
        desk->node = question->node;
        desk->state = ASKED;
        pthread_cond_broadcast(&desk->changed);
        bool in_time = true;
        while (!desk->closed && in_time && desk->state != ANSWERED && desk->state != REFUSED) {
            struct timespec at = soon();
            pthread_cond_timedwait(&desk->changed, &desks_lock, &at);
            in_time = go_on(opaque);
        }
        if (desk->state == ANSWERED) {
            memcpy(numbers, desk->numbers, desk->count * sizeof *numbers);
            *count = desk->count;
            reply = BV_ANSWERED;
        } else if (desk->state == REFUSED) {
            *text = desk->text;
            *text_len = desk->text_len;
            desk->text = NULL;
            desk->text_len = 0;
            reply = BV_REFUSED;
        } else {
            reply = desk->closed ? BV_NOBODY : BV_TOO_LATE;
        }
        desk->state = IDLE;
    }
    pthread_mutex_unlock(&desks_lock);
    return reply;
}
