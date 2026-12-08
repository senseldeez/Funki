// Funki – Einstellungen der Website
// Nach dem Einrichten von HiveMQ Cloud: Block "zugang" mit werkzeug.html erzeugen und hier einfügen.
export default {
  // Gemeinsamer Anfang aller MQTT-Topics. Muss genauso in firmware/include/secrets.h (TOPIC_PREFIX) stehen.
  prefix: 'funki-test-c4e19a',

  // Testbetrieb: öffentlicher HiveMQ-Broker ohne Passwort (jeder könnte mitlesen!).
  // Sobald "zugang" gesetzt ist, wird diese Adresse ignoriert.
  testBroker: 'wss://broker.hivemq.com:8884/mqtt',

  // Verschlüsselte Zugangsdaten (Adresse, Benutzer, Passwort) für HiveMQ Cloud.
  // null = Testbetrieb ohne Familienpasswort.
  zugang: null,

  // Wer gehört dazu? funki: true = hat ein eigenes Gerät (kann Nachrichten empfangen).
  // Der Name muss beim Einrichten des Geräts genauso eingegeben werden.
  familie: [
    { name: 'Daniel', farbe: '#35c27e', funki: true },
    { name: 'Mama', farbe: '#ff5fa2', funki: true },
    { name: 'Papa', farbe: '#4a9dff', funki: true },
    { name: 'Oma', farbe: '#ffb020', funki: true },
    { name: 'Test', farbe: '#9b7bff', funki: true },
  ],
};
