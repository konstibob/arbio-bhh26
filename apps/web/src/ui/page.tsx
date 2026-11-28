import type { ReactNode } from "react";

import { MonoLabel } from "./primitives";

/** Gemeinsamer Seitenkopf: Steuerelemente links, Demo- oder Live-Hinweis rechts, darunter der Titel. */
export function PageHeader({
  controls,
  title,
  subtitle,
  live = false,
}: {
  controls?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Seite zeigt echte Daten aus Convex statt der Demo-Daten. */
  live?: boolean | null;
}) {
  return (
    <header className="mb-8">
      <div className="flex min-h-8 items-center gap-3">
        {controls}
        {live !== null && <MonoLabel className="ml-auto rounded-full bg-sa-chip px-2.5 py-1">{live ? "Live" : "Demo"}</MonoLabel>}
      </div>
      <h1 className="mt-8 text-[30px] font-normal tracking-tight">{title}</h1>
      {subtitle && <div className="mt-1 text-[14px] text-sa-muted">{subtitle}</div>}
    </header>
  );
}
