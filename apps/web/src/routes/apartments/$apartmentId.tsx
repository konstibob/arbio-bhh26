import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { measurementsFor } from "@/domain/demo-data";
import { DAY, HOUR, formatTemp } from "@/domain/format";
import { originLabel } from "@/domain/i18n";
import { toMeasurements } from "@/domain/live";
import { parseDetailSearch, type DetailSearch } from "@/domain/search";
import { useApartments, useI18n, useSensarbio } from "@/domain/store";
import type { Measurement } from "@/domain/types";
import { ApartmentHealth } from "@/features/apartments/apartment-tile";
import { useRequestReading } from "@/features/devices/request-reading";
import { ApartmentTickets } from "@/features/tickets/apartment-tickets";
import { isOpen } from "@/features/tickets/rules";
import { ClimatePanel, type ClimateReading } from "@/features/wlan/climate-panel";
import { ProviderAgentControl } from "@/features/wlan/provider-agent";
import { receivedBy } from "@/features/wlan/wlan";
import { WlanPanel } from "@/features/wlan/wlan-panel";
import { Button } from "@/ui/primitives";

export const Route = createFileRoute("/apartments/$apartmentId")({
  validateSearch: parseDetailSearch,
  component: ApartmentDetailPage,
});

function ApartmentDetailPage() {
  const { apartmentId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state } = useSensarbio();
  const { lang, t } = useI18n();
  const apartment = useApartments().find((a) => a.id === apartmentId);
  const units = useQuery(api.units.list);
  const removeUnit = useMutation(api.units.remove);
  const { request: requestLiveReading, busy: liveRefreshing } = useRequestReading();
  const [pingingMock, setPingingMock] = useState(false);
  const [mockPings, setMockPings] = useState<{ wlan: Measurement; climate: ClimateReading }[]>([]);
  const [since] = useState(() => Math.floor((Date.now() - 30 * DAY) / HOUR) * HOUR);
  const liveHistory = useQuery(api.sensors.byUnit, apartment?.live ? { since, unitExternalId: apartmentId } : "skip");
  const now = apartment?.live?.now ?? state.now;
  const range = search.range ?? "24h";

  useEffect(() => {
    setMockPings([]);
  }, [apartmentId]);

  const measurements = useMemo(() => {
    if (!apartment?.live) {
      return [...receivedBy(measurementsFor(apartmentId), state.now), ...mockPings.map((p) => p.wlan)];
    }
    const unit = liveHistory?.[0];
    return unit ? toMeasurements(unit) : [];
  }, [apartment?.live, apartmentId, liveHistory, state.now, mockPings]);

  const climateReadings = useMemo<ClimateReading[]>(() => {
    const unit = liveHistory?.[0];
    const base = unit
      ? unit.readings.map((r) => ({
          measuredAt: r.measuredAt,
          temperatureC: r.temperatureC,
          humidityPct: r.humidityPct,
        }))
      : [];
    return [...base, ...mockPings.map((p) => p.climate)];
  }, [liveHistory, mockPings]);

  if (!apartment) {
    if (units === undefined) return <LiveLoader />;
    return (
      <>
        <BackLink search={search} />
        <p className="mt-10 text-[14px] text-sa-muted">{t("Apartment nicht gefunden.", "Apartment not found.")}</p>
      </>
    );
  }

  const unitMeta = units?.find((u) => u.externalId === apartment.id);
  const tickets = state.tickets.filter((t) => t.apartmentId === apartmentId);
  const setSearch = (patch: Partial<DetailSearch>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const hardwareId = apartment.healthRows.find((r) => r.hardwareId)?.hardwareId;
  const canRefreshLive = !!hardwareId && import.meta.env.DEV;
  const isMockApartment = !apartment.live;
  const refreshing = liveRefreshing || pingingMock;

  const refreshOrPing = async () => {
    if (refreshing) return;
    if (canRefreshLive && hardwareId) {
      await requestLiveReading(hardwareId);
      return;
    }
    if (isMockApartment) {
      setPingingMock(true);
      await new Promise((r) => setTimeout(r, 550));
      setPingingMock(false);
      const ok = apartment.condition.tone === "ok";
      const jitter = Math.round((Math.random() - 0.5) * 6) / 10;
      const baseTemp = Number.isFinite(apartment.temperatureC) ? apartment.temperatureC : 21;
      const freshTemp = Math.round((baseTemp + jitter) * 10) / 10;
      const freshHum = Math.round(48 + Math.random() * 10);
      const ts = now;
      setMockPings((prev) => [
        ...prev,
        {
          wlan: {
            id: `ping-${Date.now()}`,
            apartmentId: apartment.id,
            deviceId: apartment.deviceId,
            measuredAt: ts,
            receivedAt: ts,
            internetOk: ok,
            heartbeatAt: ts,
          },
          climate: {
            measuredAt: ts,
            temperatureC: freshTemp,
            humidityPct: freshHum,
          },
        },
      ]);
      if (ok) {
        toast.success(
          t(
            `Neuer Messwert empfangen · WLAN OK · ${formatTemp(freshTemp, lang)} °C · ${freshHum} %`,
            `New reading received · Wi-Fi OK · ${formatTemp(freshTemp, lang)} °C · ${freshHum}%`,
          ),
        );
      } else {
        toast.error(
          t(
            `Neuer Messwert empfangen · ${apartment.condition.label} · ${formatTemp(freshTemp, lang)} °C · ${freshHum} %`,
            `New reading received · ${apartment.condition.label} · ${formatTemp(freshTemp, lang)} °C · ${freshHum}%`,
          ),
        );
      }
    }
  };

  const confirmRemove = async () => {
    if (
      !window.confirm(
        t(
          `„${apartment.name}“ löschen? Zugeordnete Geräte werden frei.`,
          `Delete "${apartment.name}"? Assigned devices will be unassigned.`,
        ),
      )
    )
      return;
    await removeUnit({ externalId: apartment.id });
    toast.success(t(`${apartment.name} gelöscht`, `${apartment.name} deleted`));
    void navigate({ to: "/apartments", search: { city: search.city, zustand: search.zustand } });
  };

  return (
    <>
      <div className="flex items-center gap-3">
        <BackLink search={search} />
        <div className="ml-auto flex items-center gap-2">
          {(canRefreshLive || isMockApartment) && (
            <Button variant="ghost" onClick={refreshOrPing} disabled={refreshing} className="px-4 py-2 text-[13px]">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              {canRefreshLive ? t("Daten aktualisieren", "Refresh data") : t("Gerät anpingen", "Ping device")}
            </Button>
          )}
          {apartment.createdInApp && (
            <button
              type="button"
              onClick={confirmRemove}
              title={t("Apartment löschen", "Delete apartment")}
              className="rounded-full p-2 text-sa-muted hover:bg-sa-chip hover:text-sa-red"
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      <h1 className="mt-6 text-[30px] font-normal tracking-tight">{apartment.name}</h1>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="max-w-md">
          <ApartmentHealth apartment={apartment} hideRefresh />
        </div>
        <ProviderAgentControl
          apartment={apartment}
          address={unitMeta?.address}
          internetProvider={unitMeta?.internetProvider}
        />
      </div>

      <div className="mt-7 space-y-5">
        <WlanPanel
          apartment={apartment}
          measurements={measurements}
          now={now}
          range={range}
          view={search.view ?? "verlauf"}
          highlightIds={tickets.filter(isOpen).flatMap((t) => t.triggeringMeasurementIds)}
          onChange={setSearch}
        />
        <ClimatePanel
          apartmentId={apartment.id}
          baseTempC={apartment.temperatureC}
          readings={climateReadings}
          now={now}
          range={range}
        />
        <ApartmentTickets tickets={tickets} tab={search.tickets ?? "offen"} onTabChange={(tab) => setSearch({ tickets: tab })} />
      </div>
    </>
  );
}

/** Zurück zur Herkunftsliste, mit den dort gesetzten Filtern. */
function BackLink({ search }: { search: DetailSearch }) {
  const { lang } = useI18n();
  const from = search.from ?? "uebersicht";
  const className = "inline-flex items-center gap-1.5 text-[13px] text-sa-muted hover:text-sa-ink";
  const label = (
    <>
      <ArrowLeft className="size-3.5" /> {originLabel(from, lang)}
    </>
  );
  if (from === "tickets")
    return (
      <Link to="/tickets" className={className}>
        {label}
      </Link>
    );
  if (from === "apartments")
    return (
      <Link to="/apartments" search={{ city: search.city, zustand: search.zustand }} className={className}>
        {label}
      </Link>
    );
  return (
    <Link to="/" search={{ city: search.city }} className={className}>
      {label}
    </Link>
  );
}
