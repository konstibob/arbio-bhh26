import { cn } from "@my-better-t-app/ui/lib/utils";

import { cityLabel } from "@/domain/i18n";
import type { UnitRow } from "@/domain/live";
import { useI18n } from "@/domain/store";

/** Wohnungsauswahl, gruppiert nach Stadt und Gebäude. Leerer Wert = keine Wohnung. */
export function UnitSelect({
  units,
  value,
  onChange,
  disabled,
  className,
}: {
  units: UnitRow[] | undefined;
  value: string | undefined;
  onChange: (externalId: string | undefined) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { lang, t } = useI18n();
  const groups = new Map<string, UnitRow[]>();
  for (const u of units ?? []) {
    const key = `${cityLabel(u.city, lang)} · ${u.building}`;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      disabled={disabled || units === undefined}
      className={cn(
        "min-w-0 rounded-full border border-sa-line bg-sa-bg px-4 py-2 text-[14px] outline-none focus:border-sa-ink/40",
        className,
      )}
    >
      <option value="">{t("Keine Wohnung", "No apartment")}</option>
      {[...groups].map(([label, list]) => (
        <optgroup key={label} label={label}>
          {list.map((u) => (
            <option key={u.externalId} value={u.externalId}>
              {u.name} ({u.ref})
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
