CC = gcc
CPPFLAGS += -Icore/include -D_GNU_SOURCE
CFLAGS += -std=c17 -Wall -Wextra -Wpedantic -Werror -O2 -g
ENGINE_DIR ?= .
POLICY_DIR ?= .
POOL_DIR ?= .
ENGINE = $(addprefix $(ENGINE_DIR)/core/src/,compiler.c runner.c)
POLICY = $(addprefix $(POLICY_DIR)/core/src/,limits.c verdict.c)
POOL = $(addprefix $(POOL_DIR)/core/src/,queue.c worker.c)
MODULES = $(ENGINE) $(POLICY) $(POOL)
HEADER = core/include/judge.h
LOCAL = core/src/transport.h
SERVER = core/src/sandbox.c core/src/submission.c core/src/server.c core/src/main.c core/src/fixture.c
FULL = $(if $(filter-out $(wildcard $(MODULES)),$(MODULES)),,yes)
.PHONY: all clean test test-protocol test-compiler test-queue test-limits test-system test-integration memcheck memcheck-system demo check-headers

all: build/contracts build/judge-client build/server.o build/main.o
ifeq ($(FULL),yes)
all: build/judged build/engine-demo
endif

build:
	mkdir -p $@

build/contracts: tests/contracts.c $(HEADER) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $< -o $@

build/judge-client: core/src/client.c core/src/socket.c $(HEADER) $(LOCAL) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(filter %.c,$^) -o $@

build/%.o: core/src/%.c $(HEADER) $(LOCAL) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@

check-headers:
	cmp $(HEADER) $(ENGINE_DIR)/$(HEADER)
	cmp $(HEADER) $(POLICY_DIR)/$(HEADER)
	cmp $(HEADER) $(POOL_DIR)/$(HEADER)

build/judged: $(SERVER) core/src/socket.c $(MODULES) $(HEADER) $(LOCAL) $(ENGINE_DIR)/core/src/engine_internal.h | build check-headers
	$(CC) $(CPPFLAGS) $(CFLAGS) -I"$(ENGINE_DIR)/core/src" $(filter %.c,$^) -o $@ -pthread

build/engine-demo: $(ENGINE_DIR)/tests/compiler_runner/demo.c $(ENGINE) $(HEADER) $(ENGINE_DIR)/core/src/engine_internal.h | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(filter %.c,$^) -o $@

build/test-compiler: $(ENGINE_DIR)/tests/compiler_runner/test_engine.c $(ENGINE) $(HEADER) $(ENGINE_DIR)/core/src/engine_internal.h | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(filter %.c,$^) -o $@

test-compiler: build/test-compiler
	cd "$(ENGINE_DIR)" && timeout -k 2 90 "$(abspath $<)"

test-queue:
	bash "$(POOL_DIR)/tests/queue_workers/run.sh" "$(ENGINE_DIR)" "$(POLICY_DIR)"

test-limits:
	bash "$(POLICY_DIR)/tests/limits_verdict/run.sh" --engine-dir "$(ENGINE_DIR)"

build/protocol-peer: tests/protocol/peer.c core/src/socket.c $(HEADER) $(LOCAL) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(filter %.c,$^) -o $@

test-protocol: build/judge-client build/protocol-peer
	bash tests/protocol/run.sh

test-integration: build/judged build/judge-client
	timeout -k 3 120 python3 tests/integration/run.py

test-system: all test-compiler test-queue test-limits test-integration build/engine-demo
	./build/engine-demo c
	./build/engine-demo cpp

test: all test-protocol
	./build/contracts
ifeq ($(FULL),yes)
test: test-system
else
	@echo "Foundation checkout: standalone contract and transport tests. Full suite requires the three owner checkouts (see docs/sprint-demo.md)."
endif

memcheck: build/judge-client build/protocol-peer
	MEMCHECK=1 bash tests/protocol/run.sh
ifeq ($(FULL),yes)
memcheck: memcheck-system
endif

memcheck-system: build/judged build/judge-client
	MEMCHECK=1 timeout -k 3 180 python3 tests/integration/run.py

demo: build/judged build/judge-client
	timeout -k 3 90 python3 tests/integration/run.py --demo

clean:
	@if mountpoint -q build; then find build -mindepth 1 -delete; else rm -rf build; fi
