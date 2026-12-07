#include "judge.h"
#include <limits.h>

_Static_assert(CHAR_BIT == 8, "wire protocol requires octets");
_Static_assert(sizeof(((jb_job *)0)->input) == JB_INPUT_MAX, "job input capacity");
_Static_assert(sizeof(((jb_execution *)0)->err.data) == JB_CAPTURE_MAX, "capture capacity");
_Static_assert(JB_INPUT_MAX <= UINT32_MAX && JB_CAPTURE_MAX <= UINT32_MAX, "wire lengths");
_Static_assert(JB_C == 1 && JB_CPP == 2 && JB_INTERNAL_ERROR == 7, "wire enum values");

int main(void)
{
    jb_job job = {.id = 17, .fixture_id = 1, .language = JB_C};
    return job.id == 17 && job.input_len == 0 && job.limits.wall_ms == 0 ? 0 : 1;
}
