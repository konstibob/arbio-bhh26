import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { useNow, type UnitRow } from "@/domain/live";
import { useI18n } from "@/domain/store";
import { AddApartmentDialog } from "@/features/apartments/add-apartment-form";
import { SensorCard } from "@/features/devices/sensor-card";
import { UnitSelect } from "@/features/devices/unit-select";
import { PageHeader } from "@/ui/page";
import { Button, Card, MonoLabel } from "@/ui/primitives";
import { ENV } from "../env";

type Sensor = FunctionReturnType<typeof api.sensors.list>[number];

interface NearbyHit {
  hardwareId: string;
  fingerprint?: string;
  lanTemperatureC?: number;
  lanHumidityPct?: number;
  lanRssi?: number;
}

export const Route = createFileRoute("/devices")({
  component: DevicesPage,
});

function RegisterForm({ units }: { units: UnitRow[] | undefined }) {
  const { t } = useI18n();
  const register = useMutation(api.sensors.register);
  const [name, setName] = useState("");
  const [unitExternalId, setUnitExternalId] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await register({ name, unitExternalId });
      toast.success(
        t(
          `${name.trim()} registriert. URL kopieren und auf das Gerät spielen.`,
          `${name.trim()} registered. Copy the URL and flash it onto the device.`,
        ),
      );
      setName("");
      setUnitExternalId(undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Registrieren fehlgeschlagen", "Registration failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6 p-5">
      <form onSubmit={submit} className="flex items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("Gerätename, z. B. ESP Lindenhof Loft 31", "Device name, e.g. ESP Lindenhof Loft 31")}
          maxLength={80}
          className="min-w-0 flex-1 rounded-full border border-sa-line bg-sa-bg px-4 py-2 text-[14px] outline-none focus:border-sa-ink/40"
        />
        <UnitSelect units={units} value={unitExternalId} onChange={setUnitExternalId} className="w-[300px]" />
        <Button type="submit" disabled={busy || !name.trim()}>
          {t("Gerät registrieren", "Register device")}
        </Button>
      </form>
    </Card>
  );
}

function DiscoveredSensorRow({
  hit,
  existing,
  units,
  onAddApartment,
}: {
  hit: NearbyHit;
  existing: Sensor | undefined;
  units: UnitRow[] | undefined;
  onAddApartment: (onCreated: (unitExternalId: string) => void) => void;
}) {
  const { t } = useI18n();
  const addNearby = useMutation(api.sensors.foundNearby);
  const assign = useMutation(api.sensors.assign);
  const [draftUnit, setDraftUnit] = useState<string | undefined | null>(null);
  const [saving, setSaving] = useState(false);

  const displayName = existing?.name ?? `Arbio ESP · ${hit.hardwareId.slice(-6).toUpperCase()}`;
  const selectedUnit = draftUnit === null ? existing?.unitExternalId : draftUnit;
  const unchanged = existing !== undefined && selectedUnit === existing.unitExternalId;
  const needsFirmwareSync = existing !== undefined && !!hit.fingerprint && !existing.fingerprint;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (!existing) {
        await addNearby({ ...hit, unitExternalId: selectedUnit });
        setDraftUnit(null);
        toast.success(
          selectedUnit
            ? t(`${displayName} hinzugefügt und Wohnung zugeordnet`, `${displayName} added and assigned to apartment`)
            : t(`${displayName} zur Datenbank hinzugefügt`, `${displayName} added to database`),
        );
      } else {
        if (needsFirmwareSync) await addNearby(hit);
        if (!unchanged) await assign({ sensorId: existing._id, unitExternalId: selectedUnit });
        setDraftUnit(null);
        toast.success(
          !unchanged
            ? selectedUnit
              ? t(`${displayName} zur Wohnung hinzugefügt`, `${displayName} assigned to apartment`)
              : t("Zuordnung entfernt", "Assignment removed")
            : t(`${displayName} aktualisiert`, `${displayName} updated`),
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Speichern fehlgeschlagen", "Failed to save"));
    } finally {
      setSaving(false);
    }
  };

  const buttonLabel = saving
    ? t("Speichert …", "Saving …")
    : !existing
      ? selectedUnit
        ? t("Hinzufügen & zuordnen", "Add & assign")
        : t("Zur Datenbank hinzufügen", "Add to database")
      : needsFirmwareSync && unchanged
        ? t("Mit Cloud koppeln", "Pair with cloud")
        : unchanged && existing.unitExternalId
          ? t("Zugeordnet", "Assigned")
          : selectedUnit === undefined && existing.unitExternalId !== undefined
            ? t("Zuordnung entfernen", "Unassign")
            : existing.unitExternalId
              ? t("Wohnung ändern", "Change apartment")
              : t("Zu Wohnung hinzufügen", "Assign to apartment");

  const metrics = [
    hit.lanTemperatureC != null ? `${hit.lanTemperatureC} °C` : null,
    hit.lanHumidityPct != null ? `${hit.lanHumidityPct} %` : null,
    hit.lanRssi != null ? `${hit.lanRssi} dBm` : null,
  ].filter(Boolean);

  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-3 border-t border-sa-line/70 pt-3 first:border-t-0 first:pt-0">
      <div className="min-w-[220px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{displayName}</span>
          <MonoLabel className="rounded-full bg-sa-chip px-2 py-0.5">
            {existing ? t("In Datenbank", "In database") : t("Neu im WLAN", "New on Wi-Fi")}
          </MonoLabel>
        </div>
        {metrics.length > 0 && <div className="mt-0.5 text-[12px] text-sa-muted">{metrics.join(" · ")}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UnitSelect
          units={units}
          value={selectedUnit}
          onChange={(next) => setDraftUnit(next)}
          disabled={saving}
          className="w-[260px] py-1.5 text-[13px]"
        />
        {units !== undefined && units.length === 0 && (
          <Button
            type="button"
            variant="ghost"
            className="py-1.5 text-[13px]"
            onClick={() => onAddApartment((externalId) => setDraftUnit(externalId))}
          >
            <Plus className="size-3.5" /> {t("Apartment anlegen", "Create apartment")}
          </Button>
        )}
        <Button type="submit" disabled={saving || (existing !== undefined && unchanged && !needsFirmwareSync)} className="py-1.5 text-[13px]">
          {buttonLabel}
        </Button>
        {existing?.unit && unchanged && (
          <Link
            to="/apartments/$apartmentId"
            params={{ apartmentId: existing.unit.externalId }}
            search={{ from: "apartments" }}
            className="text-[13px] text-sa-muted hover:text-sa-ink"
          >
            {t("Öffnen", "Open")}
          </Link>
        )}
      </div>
    </form>
  );
}

function DiscoverSensors({
  sensors,
  units,
  onAddApartment,
}: {
  sensors: Sensor[] | undefined;
  units: UnitRow[] | undefined;
  onAddApartment: (onCreated: (unitExternalId: string) => void) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showCommand, setShowCommand] = useState(false);
  const [hits, setHits] = useState<NearbyHit[]>([]);
  const command = `bun run devices:discover ${ENV.VITE_CONVEX_URL}`;

  const search = async () => {
    if (!import.meta.env.DEV) {
      setShowCommand(!showCommand);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/__arbio/discover", { method: "POST", headers: { "X-Arbio-Search": "1" } });
      if (!response.ok) throw Error(t("Lokale Suche fehlgeschlagen.", "Local scan failed."));
      const found = (await response.json()) as NearbyHit[];
      setHits(found);
      setMessage(
        found.length === 1
          ? t("1 Gerät im WLAN gefunden.", "1 device found on Wi-Fi.")
          : found.length > 1
            ? t(`${found.length} Geräte im WLAN gefunden.`, `${found.length} devices found on Wi-Fi.`)
            : t("Keine Arbio-Sensoren im lokalen WLAN gefunden.", "No Arbio sensors found on local Wi-Fi."),
      );
    } catch {
      setShowCommand(true);
      setMessage(t("Die lokale Suche ist hier nicht erreichbar.", "Local scan is not available here."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy} onClick={search}>
          {busy ? t("Suche läuft …", "Scanning …") : t("Im WLAN suchen", "Scan local Wi-Fi")}
        </Button>
        {message && (
          <p role="status" className="text-sm text-sa-muted">
            {message}
          </p>
        )}
      </div>
      {hits.length > 0 && (
        <Card className="grid gap-3 p-4">
          {hits.map((hit) => (
            <DiscoveredSensorRow
              key={hit.hardwareId}
              hit={hit}
              existing={sensors?.find((s) => s.hardwareId === hit.hardwareId)}
              units={units}
              onAddApartment={onAddApartment}
            />
          ))}
        </Card>
      )}
      {showCommand && (
        <div className="text-sm text-sa-muted">
          {t(
            "Auf einem Rechner im Sensor-WLAN im Projektordner ausführen:",
            "Run in the project folder on a machine connected to the sensor Wi-Fi:",
          )}
          <code className="mt-1 block select-all break-all">{command}</code>
        </div>
      )}
    </div>
  );
}

function DevicesPage() {
  const { t } = useI18n();
  const sensors = useQuery(api.sensors.list);
  const units = useQuery(api.units.list);
  const ensureDemoUnits = useMutation(api.units.ensureDemoUnits);
  const seededUnitsRef = useRef(false);
  const now = useNow();
  const [addingApartment, setAddingApartment] = useState(false);
  const [onApartmentCreated, setOnApartmentCreated] = useState<((unitExternalId: string) => void) | null>(null);

  useEffect(() => {
    if (seededUnitsRef.current || units === undefined) return;
    if (units.some((u) => !u.createdInApp)) {
      seededUnitsRef.current = true;
      return;
    }
    seededUnitsRef.current = true;
    void ensureDemoUnits().catch(() => {
      seededUnitsRef.current = false;
    });
  }, [units, ensureDemoUnits]);

  const openAddApartment = (callback?: (unitExternalId: string) => void) => {
    setOnApartmentCreated(() => callback ?? null);
    setAddingApartment(true);
  };

  return (
    <>
      <PageHeader
        live
        controls={
          <Button variant="ghost" className="py-1" onClick={() => openAddApartment()}>
            <Plus className="size-3.5" /> {t("Apartment hinzufügen", "Add apartment")}
          </Button>
        }
        title={t("Geräte", "Devices")}
        subtitle={t("Arbio-Sensoren finden und einer Wohnung zuordnen.", "Discover Arbio sensors and assign them to an apartment.")}
      />
      <AddApartmentDialog
        open={addingApartment}
        onClose={() => {
          setAddingApartment(false);
          setOnApartmentCreated(null);
        }}
        onCreated={(unit) => onApartmentCreated?.(unit.externalId)}
      />
      <DiscoverSensors sensors={sensors} units={units} onAddApartment={(cb) => openAddApartment(cb)} />
      <RegisterForm units={units} />
      {sensors === undefined ? (
        <LiveLoader />
      ) : sensors.length === 0 ? (
        <p className="text-[14px] text-sa-muted">{t("Noch kein Gerät registriert.", "No devices registered yet.")}</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {sensors.map((s) => (
            <SensorCard key={s._id} sensor={s} units={units} now={now} />
          ))}
        </div>
      )}
    </>
  );
}
