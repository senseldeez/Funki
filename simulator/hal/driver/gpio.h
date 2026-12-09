#pragma once
typedef int gpio_num_t;
typedef int gpio_drive_cap_t;
#define GPIO_DRIVE_CAP_1 1
inline int gpio_set_drive_capability(gpio_num_t, gpio_drive_cap_t) { return 0; }
