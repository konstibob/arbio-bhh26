import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { APARTMENTS } from "@/domain/demo-data";
import { OCCUPANCY_LABEL } from "@/domain/format";
import { ORIGIN_LABEL, parseDetailSearch, type DetailSearch } from "@/domain/search";
import { useApartments, useSensarbio } from "@/domain/store";
import { ApartmentTickets } from "@/features/tickets/apartment-tickets";
import { isOpen } from "@/features/tickets/rules";
import { WlanPanel } from "@/features/wlan/wlan-panel";
import { Dot, MonoLabel, toneText } from "@/ui/primitives";

export const Route = createFileRoute("/apartments/$apartmentId")({
  validateSearch: parseDetailSearch,
  loader: ({ params }) => {
    if (!APARTMENTS.some((a) => a.id === params.apartmentId)) throw notFound();
  },
  component: ApartmentDetailPage,
});

function ApartmentDetailPage() {
  const { apartmentId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state } = useSensarbio();
  const apartment = useApartments().find((a) => a.id === apartmentId)!;
  const { condition } = apartment;
  const tickets = state.tickets.filter((t) => t.apartmentId === apartmentId);
  const setSearch = (patch: Partial<DetailSearch>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  return (
    <>
      <div className="flex items-center">
        <BackLink search={search} />
        <MonoLabel className="ml-auto rounded-full bg-sa-chip px-2.5 py-1">Demo</MonoLabel>
      </div>

      <h1 className="mt-6 text-[30px] font-normal tracking-tight">{apartment.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
        <Dot tone={condition.tone} />
        <span className={toneText(condition.tone)}>{condition.label}</span>
        <span className="text-sa-muted">· {condition.detail}</span>
      </div>
      <div className="mt-1 text-[13px] text-sa-muted">
        {apartment.building}, {apartment.city} · {OCCUPANCY_LABEL[apartment.occupancy]} · {apartment.ref}
      </div>

      <div className="mt-8 grid items-start gap-4 2xl:grid-cols-[minmax(0,1.4fr)_minmax(480px,1fr)]">
        <WlanPanel
          apartment={apartment}
          now={state.now}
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
