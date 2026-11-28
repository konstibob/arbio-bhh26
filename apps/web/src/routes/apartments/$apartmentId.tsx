import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { measurementsFor } from "@/domain/demo-data";
import { DAY, HOUR, OCCUPANCY_LABEL } from "@/domain/format";
import { toMeasurements } from "@/domain/live";
import { ORIGIN_LABEL, parseDetailSearch, type DetailSearch } from "@/domain/search";
import { useApartments, useSensarbio } from "@/domain/store";
import { ApartmentTickets } from "@/features/tickets/apartment-tickets";
import { isOpen } from "@/features/tickets/rules";
import { receivedBy } from "@/features/wlan/wlan";
import { WlanPanel } from "@/features/wlan/wlan-panel";
import { Dot, MonoLabel, toneText } from "@/ui/primitives";

export const Route = createFileRoute("/apartments/$apartmentId")({
  validateSearch: parseDetailSearch,
  component: ApartmentDetailPage,
});

function ApartmentDetailPage() {
  const { apartmentId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state } = useSensarbio();
  const apartment = useApartments().find((a) => a.id === apartmentId);
  // In der App angelegte Apartments kommen aus Convex und sind beim ersten Render evtl. noch nicht da.
  const units = useQuery(api.units.list);
  const removeUnit = useMutation(api.units.remove);
  const [since] = useState(() => Math.floor((Date.now() - 30 * DAY) / HOUR) * HOUR);
  const liveHistory = useQuery(api.sensors.byUnit, apartment?.live ? { since, unitExternalId: apartmentId } : "skip");
  const now = apartment?.live?.now ?? state.now;
  const measurements = useMemo(() => {
    if (!apartment?.live) return receivedBy(measurementsFor(apartmentId), state.now);
    const unit = liveHistory?.[0];
    return unit ? toMeasurements(unit) : [];
  }, [apartment?.live, apartmentId, liveHistory, state.now]);

  if (!apartment) {
    if (units === undefined) return <LiveLoader />;
    return (
      <>
        <BackLink search={search} />
        <p className="mt-10 text-[14px] text-sa-muted">Apartment nicht gefunden.</p>
      </>
    );
  }

  const { condition } = apartment;
  const tickets = state.tickets.filter((t) => t.apartmentId === apartmentId);
  const setSearch = (patch: Partial<DetailSearch>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const confirmRemove = async () => {
    if (!window.confirm(`„${apartment.name}“ löschen? Zugeordnete Geräte werden frei.`)) return;
    await removeUnit({ externalId: apartment.id });
    toast.success(`${apartment.name} gelöscht`);
    void navigate({ to: "/apartments", search: { city: search.city, zustand: search.zustand } });
  };

  return (
    <>
      <div className="flex items-center gap-3">
        <BackLink search={search} />
        {apartment.createdInApp && (
          <button
            type="button"
            onClick={confirmRemove}
            title="Apartment löschen"
            className="ml-auto rounded-full p-1.5 text-sa-muted hover:bg-sa-chip hover:text-sa-red"
          >
            <Trash2 className="size-4" />
          </button>
        )}
        <MonoLabel className={`${apartment.createdInApp ? "" : "ml-auto "}rounded-full bg-sa-chip px-2.5 py-1`}>
          {apartment.live ? "Live" : "Demo"}
        </MonoLabel>
      </div>

      <h1 className="mt-6 text-[30px] font-normal tracking-tight">{apartment.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
        <Dot tone={condition.tone} />
        <span className={toneText(condition.tone)}>{condition.label}</span>
        <span className="text-sa-muted">· {condition.detail}</span>
      </div>
      <div className="mt-1 text-[13px] text-sa-muted">
        {apartment.building}, {apartment.city} · {!apartment.createdInApp && `${OCCUPANCY_LABEL[apartment.occupancy]} · `}
        {apartment.ref} ·{" "}
        <Link to="/devices" className="hover:text-sa-ink">
          {apartment.live ? `Gerät: ${apartment.live.sensors.map((s) => s.name).join(", ")}` : apartment.createdInApp ? "Gerät zuordnen" : "Demo-Sensor"}
        </Link>
      </div>

      <div className="mt-8 grid items-start gap-4 2xl:grid-cols-[minmax(0,1.4fr)_minmax(480px,1fr)]">
        <WlanPanel
          apartment={apartment}
          measurements={measurements}
          now={now}
          range={search.range ?? "24h"}
          view={search.view ?? "verlauf"}
          highlightIds={tickets.filter(isOpen).flatMap((t) => t.triggeringMeasurementIds)}
          onChange={setSearch}
        />
        <ApartmentTickets tickets={tickets} tab={search.tickets ?? "offen"} onTabChange={(tab) => setSearch({ tickets: tab })} />
      </div>
    </>
  );
}

/** Zurück zur Herkunftsliste, mit den dort gesetzten Filtern. */
function BackLink({ search }: { search: DetailSearch }) {
  const from = search.from ?? "uebersicht";
  const className = "inline-flex items-center gap-1.5 text-[13px] text-sa-muted hover:text-sa-ink";
  const label = (
    <>
      <ArrowLeft className="size-3.5" /> {ORIGIN_LABEL[from]}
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
