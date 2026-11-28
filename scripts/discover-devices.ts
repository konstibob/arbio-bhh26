import { ConvexHttpClient } from "convex/browser";
import { api } from "../packages/backend/convex/_generated/api";
import { temperatureForDisplay } from "../packages/backend/convex/lib/temperature";
import { discoverNearby } from "./lan-discovery";

const [deployment] = process.argv.slice(2);
const found = await discoverNearby();
const client = deployment ? new ConvexHttpClient(deployment) : undefined;
for (const device of found) {
  if (client) await client.mutation(api.sensors.foundNearby, device);
  console.log(`ESP ${device.hardwareId} · ${temperatureForDisplay(device.lanTemperatureC, device.hardwareId) ?? "–"} °C · ${device.lanRssi} dBm · ${device.fingerprint ? "Cloud-Firmware" : "Testfirmware"}`);
}
console.log(`${found.length} Gerät(e) ${client ? "im Dashboard unter Geräte verfügbar" : "im lokalen WLAN gefunden"}.`);
