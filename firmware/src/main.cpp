#include <Arduino.h>
#include "cloud.h"
#include <DHT.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <esp_wifi.h>

namespace {
constexpr uint8_t dhtPin = 20;
constexpr uint32_t samplePeriodMs = 60000;
constexpr uint32_t stationRetryMs = 30000;
constexpr unsigned long setupRetrySeconds = 120;
constexpr size_t probeSize = 32768;
extern const char dashboard[] asm("_binary_bench_dashboard_html_start");

DHT dht(dhtPin, DHT11);
WebServer server(80);
uint32_t lastSampleMs;
uint32_t lastStationAttemptMs;
float humidity = NAN;
float temperature = NAN;

String setupPassword() {
  Preferences store;
  const bool available = store.begin("arbio-test", false);
  String key = available ? store.getString("setup-key", "") : String();
  if (key.isEmpty()) {
    char value[17];
    snprintf(value, sizeof(value), "%08lX%08lX", static_cast<unsigned long>(esp_random()),
             static_cast<unsigned long>(esp_random()));
    key = value;
    if (available) store.putString("setup-key", key);
  }
  if (available) store.end();
  return key;
}

void configureRadio() {
  WiFi.setSleep(false);
  WiFi.setTxPower(WIFI_POWER_8_5dBm);
}

void configureSetupRadio(WiFiManager*) {
  configureRadio();
  wifi_config_t config{};
  if (esp_wifi_get_config(WIFI_IF_AP, &config) == ESP_OK) {
    Serial.printf("Setup-Funk: Kanal %u, sichtbar %s, TX %.1f dBm\n", config.ap.channel,
                  config.ap.ssid_hidden ? "nein" : "ja", WiFi.getTxPower() / 4.0);
  }
}

void sample() {
  humidity = dht.readHumidity();
  temperature = dht.readTemperature();
  updateClimate(temperature, humidity);
  lastSampleMs = millis();
}

void readings() {
  String body;
  body.reserve(130);
  body = "{\"temperature_c\":";
  body += isfinite(temperature) ? String(temperature + displayTemperatureOffset(), 1) : String("null");
  body += ",\"temperature_raw_c\":";
  body += isfinite(temperature) ? String(temperature, 1) : String("null");
  body += ",\"humidity_pct\":";
  body += isfinite(humidity) ? String(humidity, 1) : String("null");
  body += ",\"rssi_dbm\":";
  body += WiFi.RSSI();
  body += "}";
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", body);
}

void sendProbe() {
  static const char block[1024] = {};
  server.sendHeader("Cache-Control", "no-store");
  server.setContentLength(probeSize);
  server.send(200, "application/octet-stream", "");
  for (size_t sent = 0; sent < probeSize; sent += sizeof(block)) {
    server.sendContent(block, sizeof(block));
    if (!server.client().connected()) break;
  }
}
}  // namespace

void setup() {
  Serial.begin(115200);
  delay(1500);  // Allow the on-chip USB serial console to enumerate.
  dht.begin();

  WiFi.setHostname("arbio-test");
  WiFi.mode(WIFI_STA);
  configureRadio();
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) {
    Serial.printf("WLAN-Trennung: Grund %u\n", info.wifi_sta_disconnected.reason);
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFiManager setupWifi;
  char apName[24];
  const String apPassword = setupPassword();
  snprintf(apName, sizeof(apName), "Arbio-Test-%06lX",
           static_cast<unsigned long>(ESP.getEfuseMac() >> 24) & 0xffffffUL);
  Serial.printf("\nWLAN-Einrichtung bei Bedarf: %s / Passwort %s / http://192.168.4.1\n",
                apName, apPassword.c_str());
  setupWifi.setConnectTimeout(15);
  setupWifi.setSaveConnectTimeout(15);
  setupWifi.setWiFiAPChannel(6);
  setupWifi.setAPCallback(configureSetupRadio);
  if (setupWifi.getWiFiIsSaved()) {
    setupWifi.setConfigPortalTimeout(setupRetrySeconds);
    setupWifi.setAPClientCheck(true);
  }
  if (!setupWifi.autoConnect(apName, apPassword.c_str())) {
    ESP.restart();
    return;
  }
  // Stay associated and reachable for dashboard requests while the radio naps.
  WiFi.setSleep(WIFI_PS_MIN_MODEM);
  WiFi.setAutoReconnect(true);
  lastStationAttemptMs = millis();
  startSensorIdentity();
  sample();
  server.on("/", HTTP_GET, [] { server.send_P(200, "text/html; charset=utf-8", dashboard); });
  server.on("/api/live", HTTP_GET, readings);
  server.on("/api/identity", HTTP_GET, [] {
    if (publicFingerprint().length() != 64) { server.send(503); return; }
    server.send(200, "application/json", String("{\"protocol\":\"arbio-sensor/1\",\"hardwareId\":\"") +
        hardwareId() + "\",\"fingerprint\":\"" + publicFingerprint() + "\"}");
  });
  server.on("/probe", HTTP_GET, sendProbe);
  server.begin();
  const String hostname = "arbio-" + hardwareId().substring(6);
  if (MDNS.begin(hostname.c_str())) {
    MDNS.addService("http", "tcp", 80);
    MDNS.addService("arbio-sensor", "tcp", 80);
    Serial.printf("Dashboard: http://%s.local\n", hostname.c_str());
  }
  Serial.print("Dashboard-IP: http://");
  Serial.println(WiFi.localIP());
  startCloudReporter();
}

void loop() {
  const uint32_t now = millis();
  if (WiFi.status() == WL_CONNECTED) {
    lastStationAttemptMs = now;
  } else if (now - lastStationAttemptMs >= stationRetryMs) {
    // Some disconnect reasons leave the Arduino driver idle until another connect request.
    lastStationAttemptMs = now;
    esp_wifi_connect();
  }
  if (millis() - lastSampleMs >= samplePeriodMs) sample();
  server.handleClient();
  delay(2);
}
