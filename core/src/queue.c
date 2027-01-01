#include "judge.h"

#include <stdlib.h>

struct jb_queue {
    size_t capacity;
    size_t head;
    size_t size;
    jb_job jobs[];
};

jb_error jb_queue_create(size_t capacity, jb_queue **out)
{
    if (!out)
        return JB_INVALID;
    *out = NULL;
    if (capacity == 0 || capacity > JB_QUEUE_MAX)
        return JB_INVALID;

    jb_queue *queue = malloc(sizeof(*queue) + capacity * sizeof(queue->jobs[0]));
    if (!queue)
        return JB_SYSTEM;
    *queue = (jb_queue){.capacity = capacity};
    *out = queue;
    return JB_OK;
}

jb_error jb_queue_push(jb_queue *queue, const jb_job *job)
{
    if (!queue || !job || job->fixture_id == 0 ||
        (job->language != JB_C && job->language != JB_CPP) || job->input_len > JB_INPUT_MAX ||
        job->source_len > JB_SOURCE_MAX)
        return JB_INVALID;
    if (queue->size == queue->capacity)
        return JB_FULL;

    size_t tail = (queue->head + queue->size) % queue->capacity;
    queue->jobs[tail] = *job;
    ++queue->size;
    return JB_OK;
}

jb_error jb_queue_pop(jb_queue *queue, jb_job *job)
{
    if (!queue || !job)
        return JB_INVALID;
    if (queue->size == 0)
        return JB_EMPTY;

    *job = queue->jobs[queue->head];
    queue->head = (queue->head + 1) % queue->capacity;
    --queue->size;
    return JB_OK;
}

void jb_queue_destroy(jb_queue *queue)
{
    free(queue);
}
