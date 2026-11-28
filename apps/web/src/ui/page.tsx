import type { ReactNode } from "react";

import { MonoLabel } from "./primitives";

/** Gemeinsamer Seitenkopf: Steuerelemente links, Demo-Hinweis rechts, darunter der Titel. */
export function PageHeader({ controls, title, subtitle }: { controls?: ReactNode; title: ReactNode; subtitle?: ReactNode }) {
  return (
    <header className="mb-8">
      <div className="flex min-h-8 items-center gap-3">
        {controls}
        <MonoLabel className="ml-auto rounded-full bg-sa-chip px-2.5 py-1">Demo</MonoLabel>
      </div>
      <h1 className="mt-8 text-[30px] font-normal tracking-tight">{title}</h1>
      {subtitle && <div className="mt-1 text-[14px] text-sa-muted">{subtitle}</div>}
    </header>
  );
}
