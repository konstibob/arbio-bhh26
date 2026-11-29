import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { useI18n } from "@/domain/store";

/** Popup auf Basis von `<dialog>`: Escape und Klick neben das Fenster schließen es. */
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Der Rand gehört zum <dialog> selbst, der Inhalt nicht: so erkennt man Klicks auf den Hintergrund.
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-2xl bg-sa-card p-0 text-sa-ink shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] backdrop:bg-[#14352a]/20 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="p-6">
          <div className="flex items-center">
            <h2 className="text-[19px] tracking-tight">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              title={t("Schließen", "Close")}
              className="ml-auto rounded-full p-1.5 text-sa-muted hover:bg-sa-chip hover:text-sa-ink"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
