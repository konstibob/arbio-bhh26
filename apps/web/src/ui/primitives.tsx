import { cn } from "@my-better-t-app/ui/lib/utils";
import type { ReactNode } from "react";

import { CURRENT_USER } from "@/domain/demo-data";
import type { Tone } from "@/features/apartments/condition";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl bg-sa-card", className)}>{children}</div>;
}

/** Kleines Mono-Label wie "Portfolio context" in der Arbio-App. */
export function MonoLabel({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("font-mono text-[11px] tracking-wide text-sa-muted uppercase", className)}>{children}</span>;
}

const DOT: Record<Tone, string> = {
  bad: "bg-sa-red",
  warn: "bg-sa-amber",
  idle: "bg-sa-grey",
  ok: "bg-sa-green",
};

const TEXT: Record<Tone, string> = {
  bad: "text-sa-red",
  warn: "text-[#b07f1c]",
  idle: "text-sa-muted",
  ok: "text-sa-ink",
};

export function toneText(tone: Tone) {
  return TEXT[tone];
}

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", DOT[tone], className)} />;
}

/** Pillen-Gruppe wie "All · L2L · New" in der Arbio-App. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-full border border-sa-line bg-sa-card/70 p-0.5 text-[13px]", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-3 py-1 transition-colors",
            o.value === value ? "bg-sa-chip text-sa-ink" : "text-sa-muted hover:text-sa-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 24-Std.-Streifen: halbstündige Zellen, grau = zu wenig Messungen. */
export function DayStrip({ cells, className }: { cells: Tone[]; className?: string }) {
  return (
    <div className={cn("flex h-1.5 overflow-hidden rounded-full", className)}>
      {cells.map((tone, i) => (
        <span
          key={i}
          className={cn(
            "flex-1",
            tone === "ok" && "bg-sa-green/45",
            tone === "bad" && "bg-sa-red",
            tone === "warn" && "bg-sa-amber",
            tone === "idle" && "bg-sa-chip",
          )}
        />
      ))}
    </div>
  );
}

export function KeyValue({ rows }: { rows: { label: string; value: ReactNode; hidden?: boolean }[] }) {
  return (
    <dl className="grid grid-cols-[132px_1fr] gap-x-6 gap-y-3 text-[14px]">
      {rows
        .filter((r) => !r.hidden)
        .map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-sa-muted">{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Button({
  variant = "primary",
  className,
  ...props
}: React.ComponentProps<"button"> & { variant?: "primary" | "ghost" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-35",
        variant === "primary" ? "bg-sa-brand text-white hover:bg-sa-brand/90" : "border border-sa-line bg-sa-card text-sa-ink hover:bg-sa-bg",
        className,
      )}
      {...props}
    />
  );
}

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Initialen-Avatar; die eigene Person in Lime, ohne Namen ein gestrichelter Platzhalter. */
export function Avatar({ name, className }: { name?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid size-[22px] shrink-0 place-items-center rounded-full text-[9px] font-semibold tracking-wide",
        !name
          ? "border border-dashed border-sa-grey bg-white"
          : name === CURRENT_USER.name
            ? "bg-sa-accent text-sa-brand"
            : "bg-sa-chip text-sa-ink/70",
        className,
      )}
    >
      {name ? initials(name) : null}
    </span>
  );
}
