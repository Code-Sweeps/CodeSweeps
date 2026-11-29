// Host tests for main/stream.c. Run from the repo root:  make -C firmware/test
#include <stdio.h>
#include <string.h>
#include "stream.h"

static int failures;
static int checks;

static void check(bool ok, const char *what) {
    checks++;
    if (!ok) {
        failures++;
        printf("FAIL %s\n", what);
    }
}

// Feeds bytes one at a time. Returns how many frames were decoded; `last`
// holds the newest one.
static int feed(oi_stream_t *s, const uint8_t *bytes, size_t len, oi_sensors_t *last) {
    int decoded = 0;
    for (size_t i = 0; i < len; i++) {
        if (oi_stream_feed(s, bytes[i], last)) decoded++;
    }
    return decoded;
}

// Builds the 13-byte frame the firmware asks for: packets 7, 35, 43, 44.
#define FRAME_LEN 13
static void make_frame(uint8_t *f, uint8_t bumps, uint8_t mode, uint16_t enc_left, uint16_t enc_right) {
    const uint8_t body[FRAME_LEN - 1] = {
        19, 10, 7, bumps, 35, mode,
        43, (uint8_t)(enc_left >> 8), (uint8_t)enc_left,
        44, (uint8_t)(enc_right >> 8), (uint8_t)enc_right,
    };
    unsigned sum = 0;
    for (size_t i = 0; i < sizeof(body); i++) sum += body[i];
    memcpy(f, body, sizeof(body));
    f[FRAME_LEN - 1] = (uint8_t)(0u - sum);
}

static bool same(const oi_sensors_t *a, const oi_sensors_t *b) {
    return a->bump_left == b->bump_left && a->bump_right == b->bump_right &&
           a->wheel_drop_left == b->wheel_drop_left && a->wheel_drop_right == b->wheel_drop_right &&
           a->oi_mode == b->oi_mode && a->enc_left == b->enc_left && a->enc_right == b->enc_right;
}

// A frame written out by hand, checksum worked out on paper:
// bump left, Safe mode, encoders 1234 and 1250. The bytes before the
// checksum add up to 606 = 2 * 256 + 94, and 256 - 94 = 162.
static const uint8_t GOOD[] = {19, 10, 7, 0x02, 35, 2, 43, 0x04, 0xD2, 44, 0x04, 0xE2, 162};
static const oi_sensors_t GOOD_VALUES = {
    .bump_left = true, .oi_mode = 2, .enc_left = 1234, .enc_right = 1250,
};

static void test_valid_frame(void) {
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1, "valid frame: decoded once");
    check(same(&got, &GOOD_VALUES), "valid frame: bump left, mode 2, encoders 1234 and 1250");
    check(s.bad_frames == 0, "valid frame: nothing counted as bad");
}

static void test_only_last_byte_completes(void) {
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, GOOD, sizeof(GOOD) - 1, &got) == 0, "no result before the checksum arrives");
    check(feed(&s, GOOD + sizeof(GOOD) - 1, 1, &got) == 1, "the checksum byte completes the frame");
}

// The frame from issue #21: packets 7, 43 and 44 only, 8 payload bytes.
// Bump right, encoders 65535 and 0. Sum before the checksum is 632 =
// 2 * 256 + 120, and 256 - 120 = 136.
static void test_frame_without_mode(void) {
    static const uint8_t frame[] = {19, 8, 7, 0x01, 43, 0xFF, 0xFF, 44, 0x00, 0x00, 136};
    const oi_sensors_t want = {.bump_right = true, .oi_mode = OI_MODE_UNKNOWN, .enc_left = 65535, .enc_right = 0};
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, frame, sizeof(frame), &got) == 1, "frame without packet 35: decoded");
    check(same(&got, &want), "frame without packet 35: bump right, mode unknown, encoders 65535 and 0");
}

static void test_wheel_drops_are_not_bumps(void) {
    uint8_t frame[FRAME_LEN];
    oi_stream_t s;
    oi_sensors_t got = {0};

    make_frame(frame, 0x0C, 1, 0, 0);  // bits 2 and 3: both wheels dropped
    oi_stream_init(&s);
    check(feed(&s, frame, sizeof(frame), &got) == 1, "wheel drops: decoded");
    check(!got.bump_left && !got.bump_right, "wheel drops are not reported as bumps");
    check(got.wheel_drop_left && got.wheel_drop_right, "both wheel drops reported");

    make_frame(frame, 0x04, 1, 0, 0);  // bit 2: right wheel
    check(feed(&s, frame, sizeof(frame), &got) == 1, "right wheel drop: decoded");
    check(got.wheel_drop_right && !got.wheel_drop_left, "bit 2 is the right wheel drop");

    make_frame(frame, 0x03, 2, 0, 0);  // bits 0 and 1: both bumpers
    check(feed(&s, frame, sizeof(frame), &got) == 1, "both bumpers: decoded");
    check(got.bump_left && got.bump_right && !got.wheel_drop_left && !got.wheel_drop_right,
          "bits 0 and 1 are the bumpers");
}

static void test_garbage_then_bad_then_good(void) {
    static const uint8_t garbage[] = {0x00, 0xFF, 0x80, 7, 43, 200, 0x55};
    uint8_t bad[sizeof(GOOD)];
    memcpy(bad, GOOD, sizeof(GOOD));
    bad[7] ^= 0x10;  // one flipped bit in the left encoder

    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, garbage, sizeof(garbage), &got) == 0, "garbage decodes nothing");
    check(feed(&s, bad, sizeof(bad), &got) == 0, "a frame with a bad checksum is not decoded");
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1, "the good frame after it is decoded");
    check(same(&got, &GOOD_VALUES), "and has the good frame's values");
    check(s.bad_frames >= 1, "the bad frame was counted");
}

static void test_split_across_two_reads(void) {
    oi_stream_t s;
    oi_sensors_t got = {0};
    for (size_t cut = 1; cut < sizeof(GOOD); cut++) {
        oi_stream_init(&s);
        const int first = feed(&s, GOOD, cut, &got);
        const int second = feed(&s, GOOD + cut, sizeof(GOOD) - cut, &got);
        if (first != 0 || second != 1 || !same(&got, &GOOD_VALUES)) {
            check(false, "frame split across two reads");
            printf("  cut after %zu bytes: first=%d second=%d\n", cut, first, second);
            return;
        }
    }
    check(true, "frame split across two reads, at every cut");
}

static void test_back_to_back_frames(void) {
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    int decoded = 0;
    bool right_values = true;
    for (uint16_t i = 0; i < 100; i++) {
        uint8_t frame[FRAME_LEN];
        make_frame(frame, 0, 2, (uint16_t)(i * 700), (uint16_t)(65535 - i * 700));
        decoded += feed(&s, frame, sizeof(frame), &got);
        right_values &= got.enc_left == (uint16_t)(i * 700) && got.enc_right == (uint16_t)(65535 - i * 700);
    }
    check(decoded == 100, "100 frames in a row: all decoded");
    check(right_values, "100 frames in a row: each has its own encoder values");
    check(s.bad_frames == 0, "100 frames in a row: none counted as bad");
}

// A stationary robot sends the same frame over and over. If a data byte in
// it is 19, a reader that joins mid-stream can take it for the header. It
// must still find the real frames, wherever it joins and whatever follows
// the false header.
static void test_false_header_in_data(void) {
    int worst_decoded = 10;
    bool right_values = true;
    for (unsigned low = 0; low < 256; low++) {
        const uint16_t enc_left = (uint16_t)(19u << 8 | low);  // high byte looks like a header
        const oi_sensors_t want = {.oi_mode = 2, .enc_left = enc_left, .enc_right = 19};
        uint8_t stream[10 * FRAME_LEN];
        for (int i = 0; i < 10; i++) make_frame(stream + i * FRAME_LEN, 0, 2, enc_left, 19);

        for (size_t start = 0; start < FRAME_LEN; start++) {
            oi_stream_t s;
            oi_sensors_t got = {0};
            oi_stream_init(&s);
            int decoded = 0;
            for (size_t i = start; i < sizeof(stream); i++) {
                if (oi_stream_feed(&s, stream[i], &got)) {
                    decoded++;
                    right_values &= same(&got, &want);
                }
            }
            if (decoded < worst_decoded) worst_decoded = decoded;
        }
    }
    // Joining mid-frame loses that frame. Allow one more for getting in step.
    check(worst_decoded >= 8, "a 19 in the data: at least 8 of 10 frames decoded from any starting point");
    check(right_values, "a 19 in the data: every decoded frame has the right values");
    if (worst_decoded < 8) printf("  worst case decoded %d of 10\n", worst_decoded);
}

static void test_bad_length_does_not_swallow_the_next_frame(void) {
    static const uint8_t zero_length[] = {19, 0};
    static const uint8_t too_long[] = {19, 200};
    oi_stream_t s;
    oi_sensors_t got = {0};

    oi_stream_init(&s);
    feed(&s, zero_length, sizeof(zero_length), &got);
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1, "after a header with length 0, the next frame is decoded");

    oi_stream_init(&s);
    feed(&s, too_long, sizeof(too_long), &got);
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1, "after a header with length 200, the next frame is decoded");
}

// The example in the OI spec (Stream, opcode 148): packets 29 and 13, which
// this parser does not read. The checksum is right, but there is nothing to
// decode, and the frame after it must still come through.
static void test_spec_example_frame(void) {
    static const uint8_t spec[] = {19, 5, 29, 2, 25, 13, 0, 163};
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, spec, sizeof(spec), &got) == 0, "spec example (packets 29 and 13) is not decoded");
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1, "the frame after the spec example is decoded");
}

// Frames whose checksum is right but whose contents are not what we asked
// for. Each must be thrown out, and the frame after it must come through.
static void rejected(const uint8_t *frame, size_t len, const char *what) {
    oi_stream_t s;
    oi_sensors_t got = {0};
    oi_stream_init(&s);
    check(feed(&s, frame, len, &got) == 0, what);
    check(feed(&s, GOOD, sizeof(GOOD), &got) == 1 && same(&got, &GOOD_VALUES), "  and the frame after it is decoded");
}

static void test_right_checksum_wrong_contents(void) {
    // Packet 44 cut short: one of its two bytes. Before the checksum the
    // bytes add up to 19+7+7+0+43+0+5+44+9 = 134, and 256-134 = 122.
    static const uint8_t cut_short[] = {19, 7, 7, 0, 43, 0, 5, 44, 9, 122};
    rejected(cut_short, sizeof(cut_short), "a packet cut short is not decoded");

    // No packet 7. 19+6+43+0+5+44+0+6 = 123, 256-123 = 133.
    static const uint8_t no_bumps[] = {19, 6, 43, 0, 5, 44, 0, 6, 133};
    rejected(no_bumps, sizeof(no_bumps), "a frame without packet 7 is not decoded");

    // No packet 43. 19+5+7+0+44+0+6 = 81, 256-81 = 175.
    static const uint8_t no_left_encoder[] = {19, 5, 7, 0, 44, 0, 6, 175};
    rejected(no_left_encoder, sizeof(no_left_encoder), "a frame without packet 43 is not decoded");

    // No packet 44. 19+5+7+0+43+0+5 = 79, 256-79 = 177.
    static const uint8_t no_right_encoder[] = {19, 5, 7, 0, 43, 0, 5, 177};
    rejected(no_right_encoder, sizeof(no_right_encoder), "a frame without packet 44 is not decoded");

    // Packet 8 (wall, 1 byte) among ours. We never ask for it and don't know
    // every packet's size, so the frame can't be trusted.
    // 19+10+7+0+8+0+43+0+5+44+0+6 = 142, 256-142 = 114.
    static const uint8_t unknown_packet[] = {19, 10, 7, 0, 8, 0, 43, 0, 5, 44, 0, 6, 114};
    rejected(unknown_packet, sizeof(unknown_packet), "a frame with a packet we don't read is not decoded");
}

int main(void) {
    test_valid_frame();
    test_only_last_byte_completes();
    test_frame_without_mode();
    test_wheel_drops_are_not_bumps();
    test_garbage_then_bad_then_good();
    test_split_across_two_reads();
    test_back_to_back_frames();
    test_false_header_in_data();
    test_bad_length_does_not_swallow_the_next_frame();
    test_spec_example_frame();
    test_right_checksum_wrong_contents();

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
