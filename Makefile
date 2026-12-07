CC = gcc
CPPFLAGS += -Icore/include -D_GNU_SOURCE
CFLAGS += -std=c17 -Wall -Wextra -Wpedantic -Werror -O2 -g
ENGINE = core/src/compiler.c core/src/runner.c
.PHONY: all test test-compiler clean
all: build/contracts build/engine-demo

build:
	mkdir -p $@

build/contracts: tests/contracts.c core/include/judge.h | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $< -o $@

build/engine-demo: tests/compiler_runner/demo.c $(ENGINE) core/include/judge.h core/src/engine_internal.h | build
	$(CC) $(CPPFLAGS) $(CFLAGS) tests/compiler_runner/demo.c $(ENGINE) -o $@

test: all test-compiler
	./build/contracts
	./build/engine-demo c
	./build/engine-demo cpp

build/test-compiler: tests/compiler_runner/test_engine.c $(ENGINE) core/include/judge.h core/src/engine_internal.h | build
	$(CC) $(CPPFLAGS) $(CFLAGS) tests/compiler_runner/test_engine.c $(ENGINE) -o $@

test-compiler: build/test-compiler
	timeout 90s ./build/test-compiler

clean:
	rm -rf build
