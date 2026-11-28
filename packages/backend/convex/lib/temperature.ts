import offsets from "./temperatureOffsets.json";

const offsetByDevice: Readonly<Record<string, number>> = offsets;

export function temperatureForDisplay(raw: number | undefined, hardwareId?: string) {
  if (raw === undefined) return undefined;
  const offset = hardwareId && offsetByDevice[hardwareId];
  return offset ? Math.round((raw + offset) * 10) / 10 : raw;
}
