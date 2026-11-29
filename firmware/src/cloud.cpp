#include "cloud.h"
#include "temperature_offset.h"
#include <atomic>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_timer.h>
#include <mbedtls/sha256.h>
#include <time.h>
#if __has_include("site.h")
#include "site.h"
#endif
#ifndef ARBIO_SITE
#define ARBIO_SITE "https://adamant-chipmunk-515.eu-west-1.convex.site"
#endif

namespace {
extern const char roots[] asm("_binary_certs_roots_pem_start");
constexpr size_t probeBytes = 32768;
constexpr uint32_t intervalMs = 180000;
constexpr size_t capacity = 12;
String id, secret, fingerprint, key;
portMUX_TYPE climateLock = portMUX_INITIALIZER_UNLOCKED;
float temp = NAN, rh = NAN;
std::atomic<float> displayOffset{0.0f};
const char* const offsetHeader = "X-Arbio-Temperature-Offset-C";

struct Sample {
  int64_t bootSeconds;
  time_t measuredAt;
  bool internetKnown;
  bool internetOk;
  float temperature, humidity;
  int rssi;
  uint32_t elapsedMs;
};
Sample queue[capacity];
size_t count;

String hex(const uint8_t* bytes, size_t size) {
  const char digits[] = "0123456789abcdef";
  String result;
  result.reserve(2 * size);
  for (size_t i = 0; i < size; ++i) {
    result += digits[bytes[i] >> 4];
    result += digits[bytes[i] & 15];
  }
  return result;
}

class ByteCounter : public Stream {
 public:
  size_t write(uint8_t) override { return 1; }
  size_t write(const uint8_t*, size_t n) override { return n; }
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
};

bool beginRequest(HTTPClient& http, WiFiClientSecure& transport, const String& path) {
  transport.setCACert(roots);
  transport.setHandshakeTimeout(5);
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  return http.begin(transport, String(ARBIO_SITE) + path);
}

bool claim() {
  WiFiClientSecure transport;
  HTTPClient http;
  if (!beginRequest(http, transport, "/device/claim")) return false;
  http.addHeader("Authorization", String("Bearer ") + secret);
  http.addHeader("X-Arbio-Device", id);
  if (http.POST("") != 200) return false;
  const String candidate = http.getString();
  if (candidate.length() != 32) return false;
  for (size_t i = 0; i < 32; ++i) if (!isxdigit(candidate[i])) return false;
  key = candidate;
  return true;
}

bool probe(uint32_t& elapsed) {
  WiFiClientSecure transport;
  HTTPClient http;
  if (!beginRequest(http, transport, "/device/probe")) return false;
  const char* headers[] = {"X-Arbio-Probe"};
  http.collectHeaders(headers, 1);
  // Keep the timed download comparable to earlier tests with the radio fully awake.
  const auto idleMode = WiFi.getSleep();
  WiFi.setSleep(WIFI_PS_NONE);
  const uint32_t started = millis();
  ByteCounter sink;
  const bool ok = http.GET() == 200 && http.header("X-Arbio-Probe") == "wifi-v1" &&
                  http.writeToStream(&sink) == static_cast<int>(probeBytes);
  elapsed = millis() - started;
  WiFi.setSleep(idleMode);
  return ok;
}

void record(bool online, time_t now) {
  Sample s{};
  s.bootSeconds = esp_timer_get_time() / 1000000;
  s.measuredAt = now;
  s.rssi = online ? WiFi.RSSI() : 0;
  portENTER_CRITICAL(&climateLock);
  s.temperature = temp;
  s.humidity = rh;
  portEXIT_CRITICAL(&climateLock);
  s.internetKnown = !online || now > 0;
  s.internetOk = online && s.internetKnown && probe(s.elapsedMs);
  if (count == capacity) {
    memmove(queue, queue + 1, (capacity - 1) * sizeof(Sample));
    --count;
  }
  queue[count++] = s;
}

void upload(time_t now) {
  const int64_t currentBootSeconds = esp_timer_get_time() / 1000000;
  String body = "[";
  for (size_t i = 0; i < count; ++i) {
    const Sample& s = queue[i];
    if (i) body += ',';
    body += "{\"measuredAt\":";
    body += static_cast<uint32_t>(s.measuredAt > 0 ? s.measuredAt : now - (currentBootSeconds - s.bootSeconds));
    if (s.internetKnown) body += s.internetOk ? ",\"internetOk\":true" : ",\"internetOk\":false";
    if (isfinite(s.temperature)) body += ",\"temperatureC\":" + String(s.temperature, 1);
    if (isfinite(s.humidity)) body += ",\"humidityPct\":" + String(s.humidity, 1);
    if (s.rssi) body += ",\"rssi\":" + String(s.rssi);
    if (s.elapsedMs) body += ",\"probeMs\":" + String(s.elapsedMs);
    if (s.internetOk && s.elapsedMs) body += ",\"mbps\":" + String(probeBytes * 8.0 / (1000.0 * s.elapsedMs), 3);
    body += '}';
  }
  body += ']';
  WiFiClientSecure transport;
  HTTPClient http;
  if (!beginRequest(http, transport, "/sensors/" + key)) return;
  const char* headers[] = {offsetHeader};
  http.collectHeaders(headers, 1);
  http.addHeader("Content-Type", "application/json");
  const int status = http.POST(body);
  if (status == 200) {
    count = 0;
    const String value = http.header(offsetHeader);
    char* end;
    const float offset = strtof(value.c_str(), &end);
    if (end != value.c_str() && *end == '\0' && isfinite(offset) && offset != displayOffset.load()) {
      Preferences prefs;
      if (prefs.begin("arbio-test", false)) {
        prefs.putFloat("temp-offset", offset);
        prefs.end();
      }
      displayOffset.store(offset);
    }
  }
  if (status == 404) key = "";
  Serial.printf("Convex HTTP %d\n", status);
}

void report(void*) {
  bool first = true;
  uint32_t last = 0;
  for (;;) {
    const bool online = WiFi.status() == WL_CONNECTED;
    const time_t now = time(nullptr);
    const bool synced = now >= 1700000000;
    // A verified HTTPS probe needs wall time. Keep climate data while NTP is pending.
    const bool firstTimedProbe = online && synced && count && !queue[count - 1].internetKnown;
    if (first || firstTimedProbe || millis() - last >= intervalMs) {
      last = millis();
      first = false;
      record(online, synced ? now : 0);
    }
    if (online && synced && count && (key.length() || claim())) upload(time(nullptr));
    vTaskDelay(pdMS_TO_TICKS(10000));
  }
}
}  // namespace

const String& hardwareId() { return id; }
const String& publicFingerprint() { return fingerprint; }
float displayTemperatureOffset() { return displayOffset.load(); }

void startSensorIdentity() {
  uint8_t mac[6];
  WiFi.macAddress(mac);
  id = hex(mac, sizeof(mac));
  displayOffset.store(temperatureOffset(id));
  Preferences prefs;
  if (!prefs.begin("arbio-test", false)) return;
  displayOffset.store(prefs.getFloat("temp-offset", displayOffset.load()));
  secret = prefs.getString("device-key", "");
  if (secret.length() != 64) {
    uint8_t random[32];
    esp_fill_random(random, sizeof(random));
    secret = hex(random, sizeof(random));
    if (!prefs.putString("device-key", secret)) secret = "";
  }
  prefs.end();
  if (secret.length() != 64) return;
  uint8_t hash[32];
  mbedtls_sha256_ret(reinterpret_cast<const uint8_t*>(secret.c_str()), secret.length(), hash, 0);
  fingerprint = hex(hash, sizeof(hash));
}

void updateClimate(float temperature, float humidity) {
  portENTER_CRITICAL(&climateLock);
  temp = temperature;
  rh = humidity;
  portEXIT_CRITICAL(&climateLock);
}

void startCloudReporter() {
  if (!fingerprint.length()) return;
  configTime(0, 0, "time.cloudflare.com", "pool.ntp.org");
  xTaskCreate(report, "sensor-upload", 12288, nullptr, 1, nullptr);
}
