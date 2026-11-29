import { Download } from "lucide-react";
import { useMemo } from "react";

import { rangeLabel } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import type { Apartment, Measurement } from "@/domain/types";
import { Button, Card, Segmented } from "@/ui/primitives";

import { MeasurementsTable } from "./measurements-table";
import { RANGES, bucketize, countOutages, measurementsToCsv, type RangeKey } from "./wlan";
import { WlanChart } from "./wlan-chart";

export type WlanView = "verlauf" | "messwerte";

/** WLAN-Verlauf eines Apartments: Diagramm oder Rohmessungen, Zeitraum, CSV-Export. */
export function WlanPanel({
  apartment,
  measurements,
  now,
  range,
  view,
  highlightIds,
  onChange,
}: {
  apartment: Apartment;
  measurements: Measurement[];
  now: number;
  range: RangeKey;
  view: WlanView;
  highlightIds: string[];
  onChange: (patch: { range?: RangeKey; view?: WlanView }) => void;
}) {
  const { lang, t } = useI18n();
  const inRange = useMemo(() => measurements.filter((m) => m.measuredAt > now - RANGES[range].span), [measurements, range, now]);
  const outages = useMemo(() => countOutages(bucketize(measurements, now, range)), [measurements, range, now]);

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
          <div className="text-[15px]">{t("WLAN-Verlauf", "Wi-Fi history")}</div>
          <div className="text-[12px] text-sa-muted">
            {outages} {outages === 1 ? t("Störung", "outage") : t("Störungen", "outages")} {t("in", "in")} {rangeLabel(range, lang)}
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmented
            value={view}
            options={[
              { value: "verlauf", label: t("Verlauf", "Chart") },
              { value: "messwerte", label: t("Messwerte", "Readings") },
            ]}
            onChange={(v) => onChange({ view: v })}
          />
          <Segmented
            value={range}
            options={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ value: k, label: rangeLabel(k, lang) }))}
            onChange={(v) => onChange({ range: v })}
          />
          <Button variant="ghost" className="px-3 py-1" onClick={downloadCsv}>
            CSV <Download className="size-3.5" />
          </Button>
        </div>
      </div>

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
