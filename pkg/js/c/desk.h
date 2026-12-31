/* A place where a waiting script asks and another thread answers. A desk has a number, like a cache, and any thread may use it at any
 * time. So neither side can hang when the other one is gone. */
#ifndef BVJS_DESK_H
#define BVJS_DESK_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* As many numbers as one answer can have. */
#define BVJS_MAX_NUMBERS 32

/* ---- for the thread that answers ---- */

/* 0 if memory ran out. Every number that was given needs one bvjs_desk_close. */
uint64_t bvjs_desk_open(void);
bool bvjs_desk_is_open(uint64_t desk);
/* From now on every question is an error, also one that waits now. */
void bvjs_desk_close(uint64_t desk);
#define BVJS_DESK_CALL_ENDED 0
#define BVJS_DESK_QUESTION 1
#define BVJS_DESK_LEFT 2 /* nobody will ask any more */
/* Waits. Gives BVJS_DESK_CALL_ENDED once for each bvjs_compositions and bvjs_evaluate of a runtime with this desk, also if it
 * failed. A question that is still open is refused. */
int32_t bvjs_desk_next(uint64_t desk);
/* Of the last question. They stay until the next one. */
#define BVJS_ABOUT_SIZES 0
#define BVJS_ABOUT_VISIBLE_PART 1
int32_t bvjs_desk_about(uint64_t desk);
uint32_t bvjs_desk_node(uint64_t desk);
bool bvjs_desk_has_ops(uint64_t desk);
uint64_t bvjs_desk_ops_len(uint64_t desk);
uint64_t bvjs_desk_ops_read(uint64_t desk, uint8_t *out, size_t out_len);
uint64_t bvjs_desk_fonts_len(uint64_t desk);
uint64_t bvjs_desk_fonts_read(uint64_t desk, uint8_t *out, size_t out_len);
/* Both do nothing if no question is open, for example because the script has waited for too long. */
void bvjs_desk_answer(uint64_t desk, const double *numbers, size_t count);
void bvjs_desk_refuse(uint64_t desk, const uint8_t *text, size_t text_len);

/* ---- for the thread that asks ---- */

/* Says that nobody will ask any more. bvjs_close does this, and bvjs_open_at if it fails. */
void bvjs_desk_leave(uint64_t desk);

typedef struct BvDesk BvDesk;
/* NULL if it is closed or if there is none. */
BvDesk *bv_desk_use(uint64_t id);
void bv_desk_drop(BvDesk *desk);
void bv_desk_call_ended(BvDesk *desk);

typedef struct BvQuestion {
    int32_t about; /* BVJS_ABOUT_* */
    uint32_t node;
    const uint8_t *ops; /* NULL if nothing has changed since the last question */
    size_t ops_len;
    const uint8_t *fonts;
    size_t fonts_len;
} BvQuestion;
typedef enum BvReply { BV_ANSWERED, BV_REFUSED, BV_NOBODY, BV_TOO_LATE, BV_NO_MEMORY } BvReply;
/* `go_on` is asked from time to time, and false ends the waiting. After BV_REFUSED, `text` has the reason, which the caller must free. */
BvReply bv_desk_ask(BvDesk *desk, const BvQuestion *question, bool (*go_on)(void *), void *opaque, double *numbers, size_t *count,
                    char **text, size_t *text_len);

#endif
