"use client";

import { Copy, QrCode } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { slug, SOURCE_LABELS, TRACKED_LINKS } from "@/lib/traffic";
import { downloadText } from "../printing/installer";
import { Panel } from "../ui";

function downloadUrl(filename: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** The links to put in the Instagram / TikTok bios and in the QR code of the poster. */
export function TrackedLinks({ siteUrl }: { siteUrl: string }) {
  const [campaign, setCampaign] = useState("");
  const name = slug(campaign, 60);
  const base = siteUrl.replace(/\/+$/, "");
  const linkFor = (path: string) => `${base}${path}${name ? `/${name}` : ""}`;

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiato");
    } catch {
      toast.error("Copia non riuscita: seleziona il link e copialo a mano.");
    }
  };

  const qr = async (url: string, file: string, format: "svg" | "png") => {
    const QRCode = await import("qrcode");
    if (format === "svg") {
      const svg = await QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
      downloadText(`${file}.svg`, svg, "image/svg+xml");
    } else {
      downloadUrl(
        `${file}.png`,
        await QRCode.toDataURL(url, { width: 1600, margin: 2, errorCorrectionLevel: "M" }),
      );
    }
  };

  return (
    <Panel
      title="Link da usare"
      description="Ogni link porta alla home del sito e conta da dove arriva chi lo apre. Anche senza link, chi apre il sito dall'app di Instagram o TikTok viene riconosciuto."
    >
      <Field
        label="Nome campagna"
        optional
        hint="Per distinguere una locandina, una storia o un video: per esempio «natale» diventa …/qr/natale."
      >
        {(field) => (
          <Input
            {...field}
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            placeholder="natale"
            maxLength={60}
          />
        )}
      </Field>
      <ul className="mt-4 divide-y divide-line">
        {TRACKED_LINKS.map((l) => {
          const url = linkFor(l.path);
          const file = `dimsum-qr-${l.path.slice(1)}${name ? `-${name}` : ""}`;
          return (
            <li
              key={l.path}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {SOURCE_LABELS[l.source]} <span className="font-normal text-fg-muted">· {l.where}</span>
                </p>
                <p className="truncate font-mono text-body-sm">{url.replace(/^https?:\/\//, "")}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => void copy(url)}>
                  <Copy className="size-4" /> Copia
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void qr(url, file, "png")}>
                  <QrCode className="size-4" /> QR (PNG)
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void qr(url, file, "svg")}>
                  QR per la stampa (SVG)
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
