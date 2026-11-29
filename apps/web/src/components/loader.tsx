import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { useI18n } from "@/domain/store";

export default function Loader() {
  return (
    <div className="flex h-full items-center justify-center pt-8">
      <Loader2 className="animate-spin" />
    </div>
  );
}

const TIMEOUT_MS = 8_000;

/**
 * Wartet auf Convex-Daten. Ist das Backend nicht erreichbar, bleibt eine Abfrage für
 * immer leer; der Verbindungsstatus hilft dabei nicht, weil auch eine falsche URL
 * kurz "verbunden" meldet. Daher nach kurzer Zeit erklären, statt endlos zu laden.
 */
export function LiveLoader() {
  const { t } = useI18n();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), TIMEOUT_MS);
    return () => clearTimeout(id);
  }, []);

  if (!timedOut) return <Loader />;
  return (
    <div className="rounded-2xl bg-sa-card px-5 py-4 text-[14px]">
      <div>{t("Live-Daten kommen nicht an.", "Live data is not arriving.")}</div>
      <div className="mt-1 text-[13px] text-sa-muted">
        {t(
          "Geräte und angelegte Apartments kommen aus Convex. Internetverbindung und ",
          "Devices and created apartments load from Convex. Check your internet connection and ",
        )}
        <code>VITE_CONVEX_URL</code>
        {t(
          " prüfen, die Seite lädt automatisch nach, sobald das Backend antwortet.",
          "; the page will reload automatically once the backend responds.",
        )}
      </div>
    </div>
  );
}
