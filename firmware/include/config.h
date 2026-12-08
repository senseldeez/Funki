// Funki – feste Einstellungen (Pins, Zeiten, Grenzen)
#pragma once
#include <Arduino.h>

#ifndef SIMULATION
#define SIMULATION 0          // 1 = Wokwi (ILI9341 statt ST7789, festes WLAN "Wokwi-GUEST")
#endif

#define FW_VERSION "1.0.0"

// ---------- Pins (XIAO ESP32C3) ----------
// Bezeichnung auf dem XIAO  ->  GPIO
#define PIN_BTN_A    3    // D1  Taste A -> GND
#define PIN_BTN_B    4    // D2  Taste B -> GND
#define PIN_TFT_DC   5    // D3
#define PIN_TFT_SCK  6    // D4  CLK
#define PIN_TFT_MOSI 7    // D5  DIN
#define PIN_TFT_CS   8    // D8  CS
#define PIN_TFT_BL   10   // D10 Hintergrundlicht (PWM)
#define PIN_GLOW     20   // D7  -> 330 Ohm -> NeoPixel DIN
// frei lassen: D0 (GPIO2), D6 (GPIO21, UART), D9 (GPIO9, Boot)

// ---------- Display ----------
#define DISPLAY_ROTATION 0   // 0..3 = 0/90/180/270 Grad, 4..7 = gespiegelt; am echten Gerät prüfen

// ---------- Glowbar ----------
#define GLOW_COUNT   8
#define GLOW_MAX     40   // von 255, begrenzt den Strom (< 100 mA)

// ---------- Zeiten ----------
#define LONG_PRESS_MS     700     // ab hier ist ein Druck "lang"
#define RESET_HOLD_MS     2000    // A+B so lange halten = WLAN-Reset
#define SLEEP_AFTER_MS    60000   // ohne Tastendruck: Funki schläft ein
#define VIEW_TIMEOUT_MS   90000   // Nachricht/Archiv: zurück zum Gesicht
#define STATUS_TIMEOUT_MS 15000
#define REACT_TIMEOUT_MS  12000
#define SENDER_BAR_MS     2500    // Absenderzeile blendet danach aus

// ---------- Speicher ----------
#define MAX_MESSAGES      80      // ältere werden gelöscht
#define MIN_FS_FREE       (80 * 1024)
#define MQTT_BUFFER       (30 * 1024)   // größte Nachricht (Website begrenzt JPEG auf 24 KB)

// ---------- Farben (RGB888) ----------
#define COL_BG      0x0e1424
#define COL_AMBER   0xffb547
#define COL_CREAM   0xffe3b3
