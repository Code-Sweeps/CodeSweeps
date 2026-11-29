// When a drive command from the tab may re-enter Safe mode. See link.h.

#include "link.h"

void link_init(link_t *link) {
    link->driving = false;
    link->left = 0;
    link->right = 0;
}

bool link_drive(link_t *link, int left, int right) {
    const bool new_move = left != link->left || right != link->right;
    link->driving = left != 0 || right != 0;
    link->left = left;
    link->right = right;
    return new_move;
}

void link_stop(link_t *link) {
    link_init(link);
}

void link_halt(link_t *link) {
    link->driving = false;  // left and right stay: the move is not over
}
