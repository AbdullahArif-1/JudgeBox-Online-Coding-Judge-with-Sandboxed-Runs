/* Linux x86-64. Both policies are installed in the forked child before exec. */
#include "transport.h"
#include <errno.h>
#include <fcntl.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/landlock.h>
#include <linux/seccomp.h>
#include <stdlib.h>
#include <sys/prctl.h>
#include <sys/ptrace.h>
#include <sys/resource.h>
#include <sys/syscall.h>
#include <unistd.h>

static int permit(int rules, const char *path, uint64_t rights)
{
    int fd = open(path, O_PATH | O_CLOEXEC);
    if (fd < 0) return -1;
    struct landlock_path_beneath_attr rule = {.parent_fd = fd, .allowed_access = rights};
    int rc = syscall(SYS_landlock_add_rule, rules, LANDLOCK_RULE_PATH_BENEATH, &rule, 0);
    close(fd);
    return rc;
}

static int filesystem(const char *path, int compiler)
{
    /* ABI 3 covers all filesystem actions through TRUNCATE. */
    uint64_t all = (LANDLOCK_ACCESS_FS_TRUNCATE << 1) - 1;
    struct landlock_ruleset_attr attr = {.handled_access_fs = all};
    int rules = syscall(SYS_landlock_create_ruleset, &attr, sizeof(attr), 0);
    if (rules < 0) return -1;
    if (compiler) {
        uint64_t read = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR;
        uint64_t tools = read | LANDLOCK_ACCESS_FS_EXECUTE;
        uint64_t scratch = read | LANDLOCK_ACCESS_FS_MAKE_REG | LANDLOCK_ACCESS_FS_REMOVE_FILE |
                           LANDLOCK_ACCESS_FS_WRITE_FILE | LANDLOCK_ACCESS_FS_TRUNCATE;
        if (permit(rules, "/usr/bin", tools) || permit(rules, "/usr/lib", tools) ||
            permit(rules, "/usr/libexec", tools) || permit(rules, "/usr/include", read) ||
            permit(rules, "/usr/lib64", tools) || permit(rules, path, scratch) ||
            permit(rules, "/dev/null", LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_WRITE_FILE))
            return -1;
    } else if (permit(rules, path, LANDLOCK_ACCESS_FS_EXECUTE | LANDLOCK_ACCESS_FS_READ_FILE)) return -1;
    if (syscall(SYS_landlock_restrict_self, rules, 0)) return -1;
    return close(rules);
}

#define RETURN(x) BPF_STMT(BPF_RET | BPF_K, (x))
#define ON(name, action) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_##name, 0, 1), RETURN(action)
#define ALLOW(name) ON(name, SECCOMP_RET_ALLOW)
#define DENY(name) ON(name, SECCOMP_RET_ERRNO | EPERM)
#define COMMON \
    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, arch)), \
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_X86_64, 1, 0), \
    RETURN(SECCOMP_RET_KILL_PROCESS), \
    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)), \
    ALLOW(read), ALLOW(write), ALLOW(readv), ALLOW(writev), ALLOW(close), \
    ALLOW(exit), ALLOW(exit_group), ALLOW(execve), ALLOW(fstat), ALLOW(lseek), \
    ALLOW(mprotect), ALLOW(munmap), ALLOW(madvise), ALLOW(arch_prctl), \
    ALLOW(set_tid_address), ALLOW(set_robust_list), ALLOW(rseq), ALLOW(futex), \
    ALLOW(rt_sigaction), ALLOW(rt_sigprocmask), ALLOW(rt_sigreturn), ALLOW(sigaltstack), \
    ALLOW(clock_gettime), ALLOW(clock_nanosleep), ALLOW(nanosleep), ALLOW(gettimeofday), \
    ALLOW(getrandom), ALLOW(getpid), ALLOW(gettid), ALLOW(getuid), ALLOW(geteuid), \
    ALLOW(getgid), ALLOW(getegid), ALLOW(sched_yield), ALLOW(getrusage), ALLOW(time)

static int filter(int compiler)
{
    /* The static program needs no loader or files. libc probes may fail.
       No fork, clone, sockets, signalling, ptrace or descriptor creation. */
    struct sock_filter run[] = {
        COMMON, DENY(prlimit64), DENY(readlink), DENY(newfstatat), DENY(ioctl),
        DENY(openat), DENY(access), DENY(sched_getaffinity),
        ON(mmap, SECCOMP_RET_TRACE), ON(mremap, SECCOMP_RET_TRACE), ON(brk, SECCOMP_RET_TRACE),
        DENY(readlinkat), RETURN(SECCOMP_RET_KILL_PROCESS)
    };
    /* GCC must start cc1, as and ld. Only the trusted toolchain is executable. */
    struct sock_filter build[] = {
        COMMON, ALLOW(brk), ALLOW(mmap), ALLOW(mremap), ALLOW(prlimit64), ALLOW(getrlimit),
        ALLOW(pread64), ALLOW(pwrite64), ALLOW(ftruncate), ALLOW(fchmod), ALLOW(chmod),
        ALLOW(getcwd), ALLOW(getdents64), ALLOW(openat), ALLOW(open), ALLOW(access),
        ALLOW(faccessat), ALLOW(faccessat2), ALLOW(newfstatat), ALLOW(statx), ALLOW(stat),
        ALLOW(lstat), ALLOW(readlink), ALLOW(readlinkat), ALLOW(unlink), ALLOW(unlinkat),
        ALLOW(rename), ALLOW(dup), ALLOW(dup2), ALLOW(dup3), ALLOW(pipe), ALLOW(pipe2),
        ALLOW(fcntl), ALLOW(ioctl), ALLOW(umask), ALLOW(sysinfo), ALLOW(uname),
        ALLOW(getppid), ALLOW(clone), ALLOW(vfork), ALLOW(fork), ALLOW(wait4),
        ON(clone3, SECCOMP_RET_ERRNO | ENOSYS), ALLOW(poll), ALLOW(times),
        RETURN(SECCOMP_RET_ERRNO | EPERM)
    };
    struct sock_fprog program = {
        .len = compiler ? sizeof(build)/sizeof(*build) : sizeof(run)/sizeof(*run),
        .filter = compiler ? build : run
    };
    return prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &program);
}

static int limit(int resource, rlim_t value)
{
    return setrlimit(resource, &(struct rlimit){value, value});
}

static int isolate(const char *path, int compiler)
{
    if (!getuid() || !geteuid()) return EPERM;
    if (prctl(PR_SET_NO_NEW_PRIVS, 1L, 0L, 0L, 0L) ||
        limit(RLIMIT_CORE, 0) || limit(RLIMIT_NOFILE, compiler ? 64 : 8) ||
        limit(RLIMIT_FSIZE, compiler ? 16 * 1024 * 1024 : 0) ||
        limit(RLIMIT_NPROC, compiler ? 48 : 0) ||
        clearenv() || setenv("LANG", "C", 1)) return errno;
    if (compiler && (chdir(path) || setenv("TMPDIR", path, 1) || setenv("PATH", "/usr/bin", 1)))
        return errno;
    if (filesystem(path, compiler)) return errno;
    if (!compiler && ptrace(PTRACE_TRACEME, 0, NULL, NULL) < 0) return errno;
    return filter(compiler) ? errno : 0;
}

int jb_isolate_build(const char *directory) { return isolate(directory, 1); }
int jb_isolate_run(const char *program) { return isolate(program, 0); }
