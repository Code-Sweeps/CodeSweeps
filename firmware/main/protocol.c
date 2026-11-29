// Strict parser for the three command messages, and the writer for sensor
// updates. See protocol.h.
//
// This reads only flat JSON objects whose values are short strings or
// integers, which is all the command messages use. Anything else (nested
// values, true/false/null, decimals, escapes) makes the message invalid, so
// there is no need to skip over values we don't understand.

#include "protocol.h"

#include <stdbool.h>
#include <stdio.h>
#include <string.h>

#define MAX_TOKEN    15  // longest key or string value we accept ("drive" is 5)
#define MAX_DIGITS   6   // enough for any valid value, small enough to never overflow

typedef struct {
    const char *p;
    const char *end;
} cursor_t;

static void skip_ws(cursor_t *c) {
    while (c->p < c->end && (*c->p == ' ' || *c->p == '\t' || *c->p == '\n' || *c->p == '\r')) c->p++;
}

static bool eat(cursor_t *c, char ch) {
    skip_ws(c);
    if (c->p < c->end && *c->p == ch) {
        c->p++;
        return true;
    }
    return false;
}

// A string with no escapes or control characters, at most MAX_TOKEN long.
static bool read_string(cursor_t *c, char out[MAX_TOKEN + 1]) {
    if (!eat(c, '"')) return false;
    size_t n = 0;
    while (c->p < c->end) {
        const unsigned char ch = (unsigned char)*c->p++;
        if (ch == '"') {
            out[n] = '\0';
            return true;
        }
        if (ch == '\\' || ch < 0x20 || n == MAX_TOKEN) return false;
        out[n++] = (char)ch;
    }
    return false;  // ran out before the closing quote
}

// A JSON integer: optional '-', then 0 or a digit 1-9 followed by digits.
// Rejects fractions and exponents (150.0, 1e2), which JSON would allow.
static bool read_int(cursor_t *c, int *out) {
    skip_ws(c);
    bool neg = false;
    if (c->p < c->end && *c->p == '-') {
        neg = true;
        c->p++;
    }
    if (c->p >= c->end || *c->p < '0' || *c->p > '9') return false;

    long value = 0;
    int digits = 0;
    if (*c->p == '0') {
        c->p++;
        digits = 1;
    } else {
        while (c->p < c->end && *c->p >= '0' && *c->p <= '9') {
            if (++digits > MAX_DIGITS) return false;
            value = value * 10 + (*c->p++ - '0');
        }
    }
    if (c->p < c->end && (*c->p == '.' || *c->p == 'e' || *c->p == 'E' || (*c->p >= '0' && *c->p <= '9'))) {
        return false;  // a fraction, an exponent, or a leading zero such as 015
    }
    *out = (int)(neg ? -value : value);
    return true;
}

command_t parse_command(const char *text, size_t len) {
    const command_t invalid = {0};
    if (!text) return invalid;

    cursor_t c = {text, text + len};
    char cmd[MAX_TOKEN + 1] = "";
    bool has_cmd = false, has_left = false, has_right = false, has_id = false;
    int left = 0, right = 0, id = 0;

    if (!eat(&c, '{')) return invalid;
    do {
        char key[MAX_TOKEN + 1];
        if (!read_string(&c, key) || !eat(&c, ':')) return invalid;

        bool ok;
        if (strcmp(key, "cmd") == 0) {
            ok = !has_cmd && read_string(&c, cmd);
            has_cmd = true;
        } else if (strcmp(key, "left") == 0) {
            ok = !has_left && read_int(&c, &left);
            has_left = true;
        } else if (strcmp(key, "right") == 0) {
            ok = !has_right && read_int(&c, &right);
            has_right = true;
        } else if (strcmp(key, "id") == 0) {
            ok = !has_id && read_int(&c, &id);
            has_id = true;
        } else {
            ok = false;  // unknown field
        }
        if (!ok) return invalid;
    } while (eat(&c, ','));
    if (!eat(&c, '}')) return invalid;
    skip_ws(&c);
    if (c.p != c.end || !has_cmd) return invalid;

    command_t out = {0};
    if (strcmp(cmd, "drive") == 0) {
        if (!has_left || !has_right || has_id) return invalid;
        if (left < -PROTOCOL_MAX_SPEED || left > PROTOCOL_MAX_SPEED) return invalid;
        if (right < -PROTOCOL_MAX_SPEED || right > PROTOCOL_MAX_SPEED) return invalid;
        out.kind = CMD_DRIVE;
        out.left = left;
        out.right = right;
    } else if (strcmp(cmd, "stop") == 0) {
        if (has_left || has_right || has_id) return invalid;
        out.kind = CMD_STOP;
    } else if (strcmp(cmd, "sound") == 0) {
        if (!has_id || has_left || has_right) return invalid;
        if (id < 0 || id > PROTOCOL_MAX_SOUND_ID) return invalid;
        out.kind = CMD_SOUND;
        out.sound_id = id;
    } else {
        return invalid;
    }
    return out;
}

size_t format_sensor_update(char *buf, size_t size, bool bump_left, bool bump_right,
                            uint16_t enc_left, uint16_t enc_right) {
    const int n = snprintf(buf, size, "{\"bumpLeft\":%s,\"bumpRight\":%s,\"encLeft\":%u,\"encRight\":%u}",
                           bump_left ? "true" : "false", bump_right ? "true" : "false",
                           (unsigned)enc_left, (unsigned)enc_right);
    return n > 0 && (size_t)n < size ? (size_t)n : 0;
}
