import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import type { City } from "@/domain/types";
import { Modal } from "@/ui/modal";
import { Button, MonoLabel, Segmented } from "@/ui/primitives";

const INPUT = "w-full rounded-full border border-sa-line bg-sa-bg px-4 py-2 text-[14px] outline-none focus:border-sa-ink/40";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <MonoLabel>{label}</MonoLabel>
      {children}
    </label>
  );
}

/** Neue Wohnung in Convex anlegen. Ein Gerät ordnet man danach auf der Geräte-Seite zu. */
function AddApartmentForm({
  onDone,
  onCreated,
}: {
  onDone: () => void;
  onCreated?: (unit: { externalId: string; ref: string }) => void;
}) {
  const create = useMutation(api.units.create);
  const [name, setName] = useState("");
  const [building, setBuilding] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState<City>("Berlin");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await create({ name, building, city, address: address || undefined });
      toast.success(`${name.trim()} angelegt (${created.ref})`);
      onCreated?.(created);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Anlegen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Name">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Loft 4" maxLength={80} className={INPUT} />
      </Field>
      <Field label="Gebäude">
        <input value={building} onChange={(e) => setBuilding(e.target.value)} placeholder="z. B. Lindenhof" maxLength={80} className={INPUT} />
      </Field>
      <Field label="Adresse (optional)">
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="z. B. Invalidenstr. 4, 10115 Berlin" className={INPUT} />
      </Field>
      <div className="grid gap-1.5">
        <MonoLabel>Stadt</MonoLabel>
        <Segmented
          className="justify-self-start"
          value={city}
          options={[
            { value: "Berlin", label: "Berlin" },
            { value: "Wien", label: "Wien" },
          ]}
          onChange={setCity}
        />
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Abbrechen
        </Button>
        <Button type="submit" disabled={busy || !name.trim() || !building.trim()}>
          {busy ? "Lege an …" : "Apartment anlegen"}
        </Button>
      </div>
    </form>
  );
}

export function AddApartmentDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (unit: { externalId: string; ref: string }) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Apartment hinzufügen">
      <AddApartmentForm onDone={onClose} onCreated={onCreated} />
    </Modal>
  );
}
