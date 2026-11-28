import offsets from "./temperatureOffsets.json";

const offsetByDevice: Readonly<Record<string, number>> = offsets;

type Calibration = { hardwareId?: string; temperatureOffsetC?: number };

export function effectiveOffset(sensor?: Calibration | null) {
  return sensor?.temperatureOffsetC ?? (sensor?.hardwareId ? offsetByDevice[sensor.hardwareId] : undefined) ?? 0;
}

export function temperatureForDisplay(raw: number | undefined, sensor?: Calibration | null) {
  if (raw === undefined) return undefined;
  const offset = effectiveOffset(sensor);
  return offset ? Math.round((raw + offset) * 10) / 10 : raw;
}
