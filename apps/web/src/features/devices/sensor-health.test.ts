import { describe, expect, test } from "bun:test";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";
import { humidityDrops, sensorHealth, temperatureBand } from "./sensor-health";

const now = 2_000_000;
const cloud = {
  hardwareId: "aca704c1ed30", lastSeenAt: now,
  latest: { measuredAt: now, internetOk: false, temperatureC: 22.5, extra: { rssi: -69, humidityPct: 62 } },
};

describe("Sensoranzeige", () => {
  test("Temperaturgrenzen und Feuchtestufen", () => {
    expect([14.9, 15, 17.9, 18, 25, 25.1].map((c) => temperatureBand(c)))
      .toEqual(["cold-alert", "cold", "cold", "normal", "normal", "hot"]);
    expect([0, 59.9, 60, 69.9, 70, 100].map((p) => humidityDrops(p))).toEqual([1, 1, 2, 2, 3, 3]);
    expect(temperatureBand(19, { coldAlertTempC: 16, minTempStayC: 20, hotAlertTempC: 24 })).toBe("cold");
    expect(humidityDrops(65, { humidityWarnPct: 55, humidityAlertPct: 65 })).toBe(3);
  });
  test("Ein fehlgeschlagener Internettest lässt den Empfang und den Sensorstatus intakt", () => {
    expect(sensorHealth(cloud, now)).toMatchObject({ sending: true, wifi: "good", humidity: 62, temperature: 22.5 });
    const noWifi = { ...cloud, latest: { ...cloud.latest!, extra: { wifiConnected: false } } };
    expect(sensorHealth(noWifi, now)).toMatchObject({ sending: true, wifi: "off" });
  });
  test("Ein verspäteter Upload bestätigt den Sensor, alte Messwerte bleiben unbekannt", () => {
    const old = { ...cloud, latest: { ...cloud.latest!, measuredAt: now - HEARTBEAT_TIMEOUT - 1 } };
    expect(sensorHealth(old, now)).toEqual({ sending: true, wifi: "unknown" });
    expect(sensorHealth(cloud, now + HEARTBEAT_TIMEOUT + 1)).toEqual({ sending: false, wifi: "unknown" });
  });
  test("Der jüngere LAN-Abruf liefert seine eigenen Werte, auch bei 0 Grad und 0 %", () => {
    const lan = { ...cloud, discoveredAt: now + 1, lanTemperatureC: 0, lanHumidityPct: 0, lanRssi: -70 };
    expect(sensorHealth(lan, now + 1)).toEqual({ sending: true, wifi: "weak", rssi: -70, temperature: 0, humidity: 0 });
  });
});
