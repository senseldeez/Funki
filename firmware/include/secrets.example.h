// Vorlage für die Zugangsdaten. NICHT die echten Daten hier eintragen!
// So geht's: diese Datei nach "secrets.h" kopieren und dort ausfüllen.
// secrets.h steht in .gitignore und landet nie im (öffentlichen) Repo.
//
// Ohne secrets.h baut die Firmware mit diesen Testwerten: öffentlicher
// HiveMQ-Testbroker (jeder kann mitlesen!) – nur zum Ausprobieren.
#pragma once

#define MQTT_HOST      "broker.hivemq.com"   // HiveMQ Cloud: z. B. "abc123.s1.eu.hivemq.cloud"
#define MQTT_PORT      8883                  // TLS
#define MQTT_USER      ""                    // HiveMQ Cloud: Benutzer für die Geräte
#define MQTT_PASS      ""
#define MQTT_TLS_CHECK 0                     // 1 = Serverzertifikat prüfen (für HiveMQ Cloud einschalten)
#define TOPIC_PREFIX   "funki-test-c4e19a"   // muss genauso in docs/config.js stehen
