FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential make bash coreutils python3 procps psmisc valgrind libc6-dbg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /work
USER 1000:1000
CMD ["make", "test"]
