/* C side of bvideo.net: loads files with the computer's own libcurl.
 * The library is opened while the program runs, at the first address, so the program also starts without it. */
#ifndef BVNET_NET_H
#define BVNET_NET_H

#include <stddef.h>
#include <stdint.h>

/* What bvnet_open can say. */
#define BVNET_OK 0
#define BVNET_NO_LIBRARY 1  /* There is no libcurl. */
#define BVNET_OLD_LIBRARY 2 /* It lacks a function or an option: older than 7.73.0. */
#define BVNET_OUT_OF_MEMORY 3

/* What can happen to a request. BVNET_OK means that a whole answer came, whatever its status is. */
#define BVNET_NO_HOST 10       /* The name has no address. */
#define BVNET_NO_CONNECTION 11
#define BVNET_PRIVATE 12       /* Every address of the name is in a private network, and that is not allowed. */
#define BVNET_CERTIFICATE 13
#define BVNET_TIMEOUT 14
#define BVNET_TOO_LARGE 15     /* The body is larger than `most_bytes`. */
#define BVNET_FILM_TOO_LARGE 16
#define BVNET_BAD_ANSWER 17    /* Its headers are too large, or it is no HTTP. */
#define BVNET_STOPPED 18
#define BVNET_NO_TRUST 20      /* The computer has no list of certificates that it trusts. */
#define BVNET_BROKEN 19        /* Anything else. bvnet_reason says what. */

typedef struct BvnetAnswer {
    int32_t problem;
    int32_t status;
    uint64_t headers_len; /* of bvnet_headers */
    uint64_t body_len;
} BvnetAnswer;

/* `ca_file` is a file of certificates to trust instead of the computer's own, or empty. Returns 0 if it fails, and the reason in `problem`.
 * One thread at a time may use a handle. */
uint64_t bvnet_open(const uint8_t *ca_file, size_t ca_file_len, int32_t *problem);
void bvnet_close(uint64_t handle);

/* Limits for the requests that are added after this. `may_be_private`: also from hosts in a private network. */
void bvnet_limit(uint64_t handle, int64_t connect_ms, int64_t answer_ms, uint64_t most_bytes, int32_t may_be_private);
/* Adds a request for the next bvnet_start. `headers` has one "name: value" for each line. Returns 0 if memory is out. */
int32_t bvnet_add(uint64_t handle, const uint8_t *url, size_t url_len, const uint8_t *headers, size_t headers_len);
/* Begins to load all that was added. All their bodies together may have `most_bytes`. No redirect is followed. */
void bvnet_start(uint64_t handle, uint64_t most_bytes);
/* Goes on for a tenth of a second at most. Returns 1 until all requests are done. */
int32_t bvnet_step(uint64_t handle);
/* Every request that is not done yet ends with BVNET_STOPPED. */
void bvnet_stop(uint64_t handle);
/* Requests have the numbers from 0, in the order of bvnet_add. */
void bvnet_answer(uint64_t handle, uint64_t request, BvnetAnswer *out);
/* The lines before the body of the answer. The first one is that of the status. */
uint64_t bvnet_headers(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len);
uint64_t bvnet_body(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len);
/* libcurl's own short text for the problem. It has no address in it. */
uint64_t bvnet_reason(uint64_t handle, uint64_t request, uint8_t *out, size_t out_len);
/* Forgets all requests and their answers. */
void bvnet_clear(uint64_t handle);

/* A tenth of a second of real time. */
void bvnet_wait(void);

/* Whether an address is one of the public internet: 4 or 16 bytes. For the tests. */
int32_t bvnet_is_public(const uint8_t *address, size_t len);

#endif
