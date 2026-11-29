import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { cityLabel } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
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
  const { lang, t } = useI18n();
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
      toast.success(t(`${name.trim()} angelegt (${created.ref})`, `${name.trim()} created (${created.ref})`));
      onCreated?.(created);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Anlegen fehlgeschlagen", "Failed to create apartment"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Name">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("z. B. Loft 4", "e.g. Loft 4")} maxLength={80} className={INPUT} />
      </Field>
      <Field label={t("Gebäude", "Building")}>
        <input value={building} onChange={(e) => setBuilding(e.target.value)} placeholder={t("z. B. Lindenhof", "e.g. Lindenhof")} maxLength={80} className={INPUT} />
      </Field>
      <Field label={t("Adresse (optional)", "Address (optional)")}>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("z. B. Invalidenstr. 4, 10115 Berlin", "e.g. Invalidenstr. 4, 10115 Berlin")} className={INPUT} />
      </Field>
      <div className="grid gap-1.5">
        <MonoLabel>{t("Stadt", "City")}</MonoLabel>
        <Segmented
          className="justify-self-start"
          value={city}
          options={[
            { value: "Berlin", label: cityLabel("Berlin", lang) },
            { value: "Wien", label: cityLabel("Wien", lang) },
          ]}
          onChange={setCity}
        />
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("Abbrechen", "Cancel")}
        </Button>
        <Button type="submit" disabled={busy || !name.trim() || !building.trim()}>
          {busy ? t("Lege an …", "Creating …") : t("Apartment anlegen", "Create apartment")}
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
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t("Apartment hinzufügen", "Add apartment")}>
      <AddApartmentForm onDone={onClose} onCreated={onCreated} />
    </Modal>
  );
}
