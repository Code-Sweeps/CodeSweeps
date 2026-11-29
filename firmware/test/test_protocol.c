// Host tests for main/protocol.c. Run from the repo root:  make -C firmware/test
#include <stdio.h>
#include <string.h>
#include "protocol.h"

static int failures;
static int checks;

static void expect(const char *json, command_kind_t kind, int left, int right, int sound_id) {
    checks++;
    const command_t c = parse_command(json, strlen(json));
    if (c.kind != kind || c.left != left || c.right != right || c.sound_id != sound_id) {
        failures++;
        printf("FAIL %s\n  want kind=%d left=%d right=%d id=%d\n  got  kind=%d left=%d right=%d id=%d\n",
               json, kind, left, right, sound_id, c.kind, c.left, c.right, c.sound_id);
    }
}

static void valid_drive(const char *json, int left, int right) { expect(json, CMD_DRIVE, left, right, 0); }
static void valid_stop(const char *json)                       { expect(json, CMD_STOP, 0, 0, 0); }
static void valid_sound(const char *json, int id)              { expect(json, CMD_SOUND, 0, 0, id); }
static void invalid(const char *json)                          { expect(json, CMD_INVALID, 0, 0, 0); }

static void expect_update(bool bump_left, bool bump_right, uint16_t enc_left, uint16_t enc_right,
                          const char *want) {
    char buf[SENSOR_UPDATE_MAX];
    checks++;
    const size_t n = format_sensor_update(buf, sizeof(buf), bump_left, bump_right, enc_left, enc_right);
    if (n != strlen(want) || strcmp(buf, want) != 0) {
        failures++;
        printf("FAIL sensor update\n  want %s\n  got  %.*s (length %zu)\n", want, (int)n, buf, n);
    }
}

int main(void) {
    // The three shapes from OVERVIEW.md, exactly as the web app sends them.
    valid_drive("{\"cmd\":\"drive\",\"left\":150,\"right\":150}", 150, 150);
    valid_stop("{\"cmd\":\"stop\"}");
    valid_sound("{\"cmd\":\"sound\",\"id\":0}", 0);

    // Field order and whitespace don't matter.
    valid_drive("{\"right\":-20,\"left\":30,\"cmd\":\"drive\"}", 30, -20);
    valid_drive(" { \"cmd\" : \"drive\" ,\n\t\"left\" : -500 , \"right\" : 500 } \r\n", -500, 500);
    valid_drive("{\"cmd\":\"drive\",\"left\":0,\"right\":-0}", 0, 0);
    valid_sound("{\"id\":255,\"cmd\":\"sound\"}", 255);

    // Not JSON, or not an object.
    invalid("");
    invalid("   ");
    invalid("stop");
    invalid("\"stop\"");
    invalid("[\"stop\"]");
    invalid("{}");
    invalid("{\"cmd\":\"stop\"");
    invalid("{\"cmd\":\"stop\"}}");
    invalid("{\"cmd\":\"stop\"} x");
    invalid("{\"cmd\":\"stop\",}");
    invalid("{,\"cmd\":\"stop\"}");
    invalid("{\"cmd\" \"stop\"}");
    invalid("{cmd:\"stop\"}");
    invalid("{'cmd':'stop'}");

    // Unknown or misspelt cmd.
    invalid("{\"cmd\":\"fly\"}");
    invalid("{\"cmd\":\"STOP\"}");
    invalid("{\"cmd\":\"stop \"}");
    invalid("{\"cmd\":\"\"}");
    invalid("{\"left\":1,\"right\":1}");
    invalid("{\"cmd\":1}");
    invalid("{\"cmd\":null}");

    // Missing, extra and repeated fields.
    invalid("{\"cmd\":\"drive\",\"left\":150}");
    invalid("{\"cmd\":\"drive\",\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":1,\"right\":1,\"id\":0}");
    invalid("{\"cmd\":\"drive\",\"left\":1,\"right\":1,\"speed\":3}");
    invalid("{\"cmd\":\"stop\",\"left\":0}");
    invalid("{\"cmd\":\"stop\",\"extra\":true}");
    invalid("{\"cmd\":\"sound\"}");
    invalid("{\"cmd\":\"sound\",\"id\":1,\"left\":0}");
    invalid("{\"cmd\":\"stop\",\"cmd\":\"stop\"}");
    invalid("{\"cmd\":\"drive\",\"left\":1,\"left\":2,\"right\":1}");

    // Wheel speeds must be integers in -500..500.
    invalid("{\"cmd\":\"drive\",\"left\":150.0,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":1.5,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":1e2,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":1E2,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":501,\"right\":0}");
    invalid("{\"cmd\":\"drive\",\"left\":0,\"right\":-501}");
    invalid("{\"cmd\":\"drive\",\"left\":99999999999999999999,\"right\":0}");
    invalid("{\"cmd\":\"drive\",\"left\":\"150\",\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":null,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":true,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":[1],\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":{},\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":+5,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":-,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":015,\"right\":150}");
    invalid("{\"cmd\":\"drive\",\"left\":0x10,\"right\":150}");

    // Sound ids must be integers in 0..PROTOCOL_MAX_SOUND_ID.
    invalid("{\"cmd\":\"sound\",\"id\":-1}");
    invalid("{\"cmd\":\"sound\",\"id\":256}");
    invalid("{\"cmd\":\"sound\",\"id\":0.5}");
    invalid("{\"cmd\":\"sound\",\"id\":\"0\"}");

    // Escapes are not needed by any command, so they are rejected rather than decoded.
    invalid("{\"cmd\":\"st\\u006fp\"}");
    invalid("{\"c\\\"md\":\"stop\"}");

    // Only the given length is read, so the buffer need not be NUL-terminated.
    {
        checks++;
        const char buf[] = "{\"cmd\":\"stop\"}GARBAGE";
        const command_t c = parse_command(buf, strlen("{\"cmd\":\"stop\"}"));
        if (c.kind != CMD_STOP) { failures++; printf("FAIL length-limited parse\n"); }
    }
    {
        checks++;
        const char buf[] = "{\"cmd\":\"stop\"}";
        const command_t c = parse_command(buf, sizeof(buf) - 3);  // cut inside the string
        if (c.kind != CMD_INVALID) { failures++; printf("FAIL truncated input accepted\n"); }
    }
    {
        checks++;
        const command_t c = parse_command(NULL, 0);
        if (c.kind != CMD_INVALID) { failures++; printf("FAIL NULL input accepted\n"); }
    }

    // Sensor updates to the tab: the shape from OVERVIEW.md, "ESP32 to runtime".
    expect_update(false, true, 1234, 1250,
                  "{\"bumpLeft\":false,\"bumpRight\":true,\"encLeft\":1234,\"encRight\":1250}");
    expect_update(true, false, 0, 65535,
                  "{\"bumpLeft\":true,\"bumpRight\":false,\"encLeft\":0,\"encRight\":65535}");
    {
        // The longest update there is must fit SENSOR_UPDATE_MAX.
        char buf[SENSOR_UPDATE_MAX];
        checks++;
        const size_t n = format_sensor_update(buf, sizeof(buf), false, false, 65535, 65535);
        if (n == 0 || n != strlen(buf)) { failures++; printf("FAIL longest sensor update does not fit\n"); }
    }
    {
        // Too small a buffer: nothing written past it, and 0 comes back.
        char buf[32];
        memset(buf, 'x', sizeof(buf));
        checks++;
        const size_t n = format_sensor_update(buf, 20, false, true, 1234, 1250);
        if (n != 0 || buf[20] != 'x') { failures++; printf("FAIL sensor update overran a small buffer\n"); }
    }

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
