# Host tests for the parts of the firmware that don't need the ESP32.
# Needs only a C compiler:  make -C firmware/test

CFLAGS ?= -std=c11 -Wall -Wextra -Werror -g -fsanitize=address,undefined
BUILD  := build
TESTS  := test_protocol test_watchdog test_stream test_oi test_link

.PHONY: test clean
test: $(addprefix $(BUILD)/,$(TESTS))
	@set -e; for t in $(TESTS); do echo "== $$t"; ./$(BUILD)/$$t; done

$(BUILD)/test_%: test_%.c ../main/%.c ../main/%.h
	@mkdir -p $(BUILD)
	$(CC) $(CFLAGS) -I../main -o $@ $< ../main/$*.c

clean:
	rm -rf $(BUILD)
