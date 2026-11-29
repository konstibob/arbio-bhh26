import { Download } from "lucide-react";
import { useMemo } from "react";

import type { Apartment, Measurement } from "@/domain/types";
import { Button, Card, Segmented } from "@/ui/primitives";

import { MeasurementsTable } from "./measurements-table";
import { useProviderAgent } from "./provider-agent";
import { RANGES, bucketize, countOutages, measurementsToCsv, type RangeKey } from "./wlan";
import { WlanChart } from "./wlan-chart";

export type WlanView = "verlauf" | "messwerte";

/** WLAN-Verlauf eines Apartments: Diagramm oder Rohmessungen, Zeitraum, Provider-Check, CSV-Export. */
export function WlanPanel({
  apartment,
  address,
  internetProvider,
  measurements,
  now,
  range,
  view,
  highlightIds,
  onChange,
}: {
  apartment: Apartment;
  address?: string;
  internetProvider?: string;
  /** Bis `now` empfangene Messungen: Demo-Daten oder die eines echten Geräts. */
  measurements: Measurement[];
  now: number;
  range: RangeKey;
  view: WlanView;
  highlightIds: string[];
  onChange: (patch: { range?: RangeKey; view?: WlanView }) => void;
}) {
  const inRange = useMemo(() => measurements.filter((m) => m.measuredAt > now - RANGES[range].span), [measurements, range, now]);
  const outages = useMemo(() => countOutages(bucketize(measurements, now, range)), [measurements, range, now]);
  const providerAgent = useProviderAgent({ apartment, address, internetProvider });

  const downloadCsv = () => {
    const blob = new Blob([measurementsToCsv(inRange)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${apartment.ref}-wlan-${range}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <div className="text-[15px]">WLAN-Verlauf</div>
          <div className="text-[12px] text-sa-muted">
            {outages} {outages === 1 ? "Störung" : "Störungen"} in {RANGES[range].label}
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {providerAgent.control}
          <Segmented
            value={view}
            options={[
              { value: "verlauf", label: "Verlauf" },
              { value: "messwerte", label: "Messwerte" },
            ]}
            onChange={(v) => onChange({ view: v })}
          />
          <Segmented
            value={range}
            options={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ value: k, label: RANGES[k].label }))}
            onChange={(v) => onChange({ range: v })}
          />
          <Button variant="ghost" className="px-3 py-1" onClick={downloadCsv}>
            CSV <Download className="size-3.5" />
          </Button>
        </div>
      </div>

      {providerAgent.details}

      <div className="mt-6">
        {view === "verlauf" ? (
          <WlanChart measurements={measurements} now={now} range={range} />
        ) : (
          <MeasurementsTable measurements={inRange} now={now} highlightIds={highlightIds} />
        )}
      </div>
    </Card>
  );
}
