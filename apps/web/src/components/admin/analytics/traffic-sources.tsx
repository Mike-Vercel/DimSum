"use client";

import { formatEuro } from "@dimsum/domain";
import type { AnalyticsDTO } from "@dimsum/types";
import { Globe, QrCode } from "lucide-react";
import type { ReactNode } from "react";
import { InstagramIcon, TikTokIcon } from "@/components/brand/provider-icons";
import { cn } from "@/lib/cn";
import { groupOf, TRAFFIC_GROUPS, type TrafficGroup } from "@/lib/traffic";
import { Panel } from "../ui";

type Row = AnalyticsDTO["traffic"][number];

const GROUPS: Record<TrafficGroup, { label: string; icon: ReactNode; tile: string }> = {
  qr: { label: "Locandina", icon: <QrCode className="size-5" />, tile: "bg-fg text-white" },
  instagram: {
    label: "Instagram",
    icon: <InstagramIcon className="size-5" />,
    tile: "bg-gradient-to-br from-[#feda75] via-[#d62976] to-[#4f5bd5] text-white",
  },
  tiktok: { label: "TikTok", icon: <TikTokIcon className="size-5" />, tile: "bg-black text-white" },
  web: { label: "Sito web", icon: <Globe className="size-5" />, tile: "bg-brand text-white" },
};

const pct = (orders: number, people: number) =>
  people ? `${Math.round(Math.min(1, orders / people) * 100)}%` : "—";

function sum(rows: Row[]) {
  return rows.reduce(
    (t, r) => ({
      visits: t.visits + r.visits,
      visitors: t.visitors + r.visitors,
      orders: t.orders + r.orders,
      revenueCents: t.revenueCents + r.revenueCents,
      newCustomers: t.newCustomers + r.newCustomers,
    }),
    { visits: 0, visitors: 0, orders: 0, revenueCents: 0, newCustomers: 0 },
  );
}

/** Statistiche: the four ways people reach the site, with the orders and takings they bring. */
export function TrafficSources({ rows }: { rows: Row[] }) {
  return (
    <Panel
      title="Da dove arrivano"
      description="Ogni ordine va a chi ha portato la persona: anche se apre il link da Instagram o TikTok e poi ordina da Chrome o Safari dallo stesso telefono."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {TRAFFIC_GROUPS.map((g) => {
          const mine = rows.filter((r) => groupOf(r.source) === g);
          const t = sum(mine);
          // Campaign names (…/qr/natale) for the poster and the socials, origins for the website.
          const details =
            g === "web"
              ? mine
                  .filter((r) => r.visits || r.orders)
                  .map((r) => ({
                    key: r.source + (r.campaign ?? ""),
                    name: r.campaign ? `${r.label} · ${r.campaign}` : r.label,
                    r,
                  }))
              : mine
                  .filter((r) => r.campaign)
                  .map((r) => ({ key: r.campaign ?? "", name: r.campaign ?? "", r }));
          return (
            <section key={g} className="rounded-2xl bg-surface p-4 ring-1 ring-line">
              <header className="flex items-center gap-3">
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", GROUPS[g].tile)}>
                  {GROUPS[g].icon}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold">{GROUPS[g].label}</h3>
                  <p className="text-caption text-fg-muted">
                    {t.visits} {t.visits === 1 ? "visita" : "visite"} · {t.visitors}{" "}
                    {t.visitors === 1 ? "persona" : "persone"}
                  </p>
                </div>
              </header>
              <div className="mt-3 flex items-end justify-between gap-3">
                <div>
                  <p className="text-title leading-none font-extrabold tabular-nums">{t.orders}</p>
                  <p className="mt-1 text-caption text-fg-muted">{t.orders === 1 ? "ordine" : "ordini"}</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold tabular-nums">{formatEuro(t.revenueCents)}</p>
                  <p className="text-caption text-fg-muted">
                    conversione {pct(t.orders, t.visitors)} · {t.newCustomers}{" "}
                    {t.newCustomers === 1 ? "cliente nuovo" : "clienti nuovi"}
                  </p>
                </div>
              </div>
              {details.length > 0 ? (
                <ul className="mt-3 space-y-1 border-t border-line pt-2 text-caption">
                  {details.map(({ key, name, r }) => (
                    <li key={key} className="flex justify-between gap-3">
                      <span className="truncate">{name}</span>
                      <span className="shrink-0 text-fg-muted tabular-nums">
                        {r.visits} {r.visits === 1 ? "visita" : "visite"} · {r.orders}{" "}
                        {r.orders === 1 ? "ordine" : "ordini"} · {formatEuro(r.revenueCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}
