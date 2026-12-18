"use client";

import { formatEuro } from "@dimsum/domain";
import type { AdminModifierGroupDTO, AdminOrderDetailDTO, AdminProductDTO } from "@dimsum/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/cn";
import { kitchenKey } from "@/lib/admin/orders";
import { ApiError, api } from "@/lib/api";

const MAX_QTY = 30;

interface AddedDish {
  key: string;
  productId: string;
  name: string;
  variantId: string | null;
  variantName: string | null;
  quantity: number;
  modifiers: { modifierId: string; name: string; quantity: number; priceDeltaCents: number }[];
  unitCents: number;
}

function errorMessage(e: unknown) {
  return e instanceof ApiError ? e.message : "Modifica non riuscita.";
}

function Stepper({
  value,
  min = 0,
  max = MAX_QTY,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-surface-2 p-0.5">
      <button
        type="button"
        aria-label={`Meno ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="grid size-9 tap place-items-center rounded-full hover:bg-surface-3 disabled:opacity-40"
      >
        <Minus className="size-4" />
      </button>
      <span className="w-7 text-center font-bold tabular-nums">{value}</span>
      <button
        type="button"
        aria-label={`Più ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="grid size-9 tap place-items-center rounded-full hover:bg-surface-3 disabled:opacity-40"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

/** Inline chooser: variant, modifier groups (min/max rules) and quantity of one dish to add. */
function DishChooser({
  product,
  groups,
  onAdd,
  onCancel,
}: {
  product: AdminProductDTO;
  groups: AdminModifierGroupDTO[];
  onAdd: (dish: AddedDish) => void;
  onCancel: () => void;
}) {
  const variants = product.variants.filter((v) => v.isAvailable);
  const [variantId, setVariantId] = useState<string | null>(
    variants.length ? (variants.find((v) => v.isDefault) ?? variants[0]!).id : null,
  );
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);

  const toggle = (g: AdminModifierGroupDTO, optionId: string) =>
    setPicked((prev) => {
      const cur = prev[g.id] ?? [];
      if (g.maxSelect === 1) return { ...prev, [g.id]: [optionId] };
      if (cur.includes(optionId)) return { ...prev, [g.id]: cur.filter((x) => x !== optionId) };
      if (cur.length >= g.maxSelect) return prev;
      return { ...prev, [g.id]: [...cur, optionId] };
    });

  const missing = groups.filter((g) => (picked[g.id]?.length ?? 0) < g.minSelect);
  const variant = variants.find((v) => v.id === variantId) ?? null;
  const modifiers = groups.flatMap((g) =>
    (picked[g.id] ?? []).flatMap((id) => {
      const o = g.options.find((x) => x.id === id);
      return o ? [{ modifierId: o.id, name: o.name, quantity: 1, priceDeltaCents: o.priceDeltaCents }] : [];
    }),
  );
  const unitCents =
    (variant ? variant.priceCents : product.priceCents) +
    modifiers.reduce((s, m) => s + m.priceDeltaCents * m.quantity, 0);

  return (
    <div className="space-y-4 rounded-2xl bg-surface-2 p-4 ring-1 ring-line">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{product.name}</p>
        <p className="text-body-sm font-semibold tabular-nums">{formatEuro(unitCents)}</p>
      </div>
      {variants.length ? (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-caption font-semibold text-fg-muted">Formato</legend>
          {variants.map((v) => (
            <label key={v.id} className="flex cursor-pointer items-center gap-2.5 py-1 text-body-sm">
              <input
                type="radio"
                name="variant"
                checked={variantId === v.id}
                onChange={() => setVariantId(v.id)}
                className="size-4 accent-[var(--color-brand)]"
              />
              <span className="flex-1">{v.name}</span>
              <span className="text-fg-muted tabular-nums">{formatEuro(v.priceCents)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {groups.map((g) => {
        const single = g.maxSelect === 1;
        const cur = picked[g.id] ?? [];
        return (
          <fieldset key={g.id} className="space-y-1.5">
            <legend className="mb-1 text-caption font-semibold text-fg-muted">
              {g.name}
              {g.minSelect > 0 ? " · obbligatorio" : g.maxSelect > 1 ? ` · fino a ${g.maxSelect}` : ""}
            </legend>
            {g.options
              .filter((o) => o.isAvailable)
              .map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-2.5 py-1 text-body-sm">
                  <input
                    type={single ? "radio" : "checkbox"}
                    name={`g-${g.id}`}
                    checked={cur.includes(o.id)}
                    onChange={() => toggle(g, o.id)}
                    className="size-4 accent-[var(--color-brand)]"
                  />
                  <span className="flex-1">{o.name}</span>
                  {o.priceDeltaCents ? (
                    <span className="text-fg-muted tabular-nums">+{formatEuro(o.priceDeltaCents)}</span>
                  ) : null}
                </label>
              ))}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Stepper
          value={quantity}
          min={1}
          max={Math.min(MAX_QTY, product.maxQuantityPerLine || MAX_QTY)}
          onChange={setQuantity}
          label={product.name}
        />
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Annulla
          </Button>
          <Button
            size="sm"
            disabled={missing.length > 0}
            onClick={() =>
              onAdd({
                key: crypto.randomUUID(),
                productId: product.id,
                name: product.name,
                variantId: variant?.id ?? null,
                variantName: variant?.name ?? null,
                quantity,
                modifiers,
                unitCents,
              })
            }
          >
            <Check className="size-4" /> Aggiungi
          </Button>
        </div>
      </div>
      {missing.length ? (
        <p className="text-caption text-fg-muted">Scegli: {missing.map((g) => g.name).join(", ")}.</p>
      ) : null}
    </div>
  );
}

function EditForm({ order, onClose }: { order: AdminOrderDetailDTO; onClose: () => void }) {
  const qc = useQueryClient();
  const catalog = useQuery({ queryKey: ["admin", "catalog"], queryFn: () => api.admin.catalog.get() });
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.lines.map((l) => [l.id, l.quantity])),
  );
  const [soldOut, setSoldOut] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<AddedDish[]>([]);
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState<AdminProductDTO | null>(null);

  const products = useMemo(() => {
    const all = Object.values(catalog.data?.products ?? {}).filter((p) => p.isVisible);
    const q = search.trim().toLowerCase();
    return all
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.posCode?.toLowerCase() === q)
      .toSorted((a, b) => a.name.localeCompare(b.name, "it"))
      .slice(0, 30);
  }, [catalog.data, search]);

  const changed = order.lines.some((l) => qty[l.id] !== l.quantity) || added.length > 0 || soldOut.size > 0;
  const remaining =
    order.lines.reduce((s, l) => s + (qty[l.id] ?? 0), 0) + added.reduce((s, a) => s + a.quantity, 0);

  const lineSum = order.lines.reduce((s, l) => s + l.unitPriceCents * (qty[l.id] ?? 0), 0);
  const addedSum = added.reduce((s, a) => s + a.unitCents * a.quantity, 0);
  const oldSum = order.lines.reduce((s, l) => s + l.lineTotalCents, 0);
  const diff = lineSum + addedSum - oldSum;

  const save = useMutation({
    mutationFn: () =>
      api.admin.orders.edit(order.id, {
        keep: order.lines.map((l) => ({ itemId: l.id, quantity: qty[l.id] ?? 0 })),
        add: added.map((a) => ({
          productId: a.productId,
          variantId: a.variantId,
          quantity: a.quantity,
          modifiers: a.modifiers.map((m) => ({ modifierId: m.modifierId, quantity: m.quantity })),
          notes: null,
        })),
        soldOut: [...soldOut],
        note: note.trim() || null,
        expectedUpdatedAt: order.updatedAt,
      }),
    onSuccess: (dto) => {
      qc.setQueryData(["admin", "order", dto.id], dto);
      void qc.invalidateQueries({ queryKey: ["admin", "order", dto.id] });
      void qc.invalidateQueries({ queryKey: kitchenKey });
      if (soldOut.size) void qc.invalidateQueries({ queryKey: ["admin", "catalog"] });
      toast.success(`Ordine modificato · nuovo totale ${formatEuro(dto.totals.totalCents)}`);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggleSoldOut = (id: string, on: boolean) =>
    setSoldOut((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={`Modifica ordine #${order.number}`}
      description="Cambia i piatti, per esempio se uno è finito e hai concordato un'alternativa al telefono."
      footer={
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto text-body-sm">
            <p className="text-fg-muted">
              Piatti{" "}
              <span className="font-semibold text-fg tabular-nums">{formatEuro(lineSum + addedSum)}</span>{" "}
              (indicativo)
            </p>
            {diff !== 0 ? (
              <p className="text-caption font-semibold text-fg-muted tabular-nums">
                {diff > 0 ? "+" : "−"}
                {formatEuro(Math.abs(diff))} rispetto a prima
              </p>
            ) : null}
          </div>
          <Button variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button
            loading={save.isPending}
            disabled={!changed || remaining === 0}
            onClick={() => save.mutate()}
          >
            Salva modifiche
          </Button>
        </div>
      }
    >
      <div className="space-y-6 px-5 pb-6 sm:px-6">
        <section aria-label="Piatti attuali">
          <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
            {order.lines.map((l) => {
              const q = qty[l.id] ?? 0;
              const removed = q === 0;
              const reduced = q < l.quantity;
              return (
                <li key={l.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className={cn("min-w-0 flex-1", removed && "text-fg-muted line-through")}>
                      <p className="font-semibold">
                        {l.name}
                        {l.variantName ? (
                          <span className="font-normal text-fg-muted"> · {l.variantName}</span>
                        ) : null}
                      </p>
                      {l.modifiers.map((m, i) => (
                        <p key={i} className="text-caption text-fg-muted">
                          + {m.quantity > 1 ? `${m.quantity}× ` : ""}
                          {m.name}
                        </p>
                      ))}
                      <p className="text-caption text-fg-muted tabular-nums">
                        {formatEuro(l.unitPriceCents)} cad.
                      </p>
                    </div>
                    {removed ? (
                      <>
                        <span className="rounded-full bg-danger-soft px-2.5 py-1 text-caption font-bold text-danger">
                          Tolto
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setQty({ ...qty, [l.id]: l.quantity })}
                        >
                          <Undo2 className="size-4" /> Rimetti
                        </Button>
                      </>
                    ) : (
                      <Stepper value={q} onChange={(n) => setQty({ ...qty, [l.id]: n })} label={l.name} />
                    )}
                  </div>
                  {reduced && l.product ? (
                    <label className="flex cursor-pointer items-center gap-2 text-body-sm">
                      <input
                        type="checkbox"
                        checked={soldOut.has(l.product.id)}
                        onChange={(e) => toggleSoldOut(l.product!.id, e.target.checked)}
                        className="size-4 accent-[var(--color-brand)]"
                      />
                      Segna come esaurito
                    </label>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Piatti aggiunti" className="space-y-3">
          <h3 className="text-body font-bold">Aggiungi un piatto</h3>
          {added.length ? (
            <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
              {added.map((a) => (
                <li key={a.key} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {a.quantity}× {a.name}
                      {a.variantName ? (
                        <span className="font-normal text-fg-muted"> · {a.variantName}</span>
                      ) : null}
                    </p>
                    {a.modifiers.length ? (
                      <p className="text-caption text-fg-muted">
                        + {a.modifiers.map((m) => m.name).join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-body-sm font-semibold tabular-nums">
                    {formatEuro(a.unitCents * a.quantity)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Togli ${a.name}`}
                    onClick={() => setAdded(added.filter((x) => x.key !== a.key))}
                    className="grid size-9 tap place-items-center rounded-full text-danger hover:bg-danger-soft"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {choosing ? (
            <DishChooser
              key={choosing.id}
              product={choosing}
              groups={choosing.modifierGroupIds
                .map((id) => catalog.data?.modifierGroups.find((g) => g.id === id))
                .filter((g): g is AdminModifierGroupDTO => !!g && g.isActive)}
              onCancel={() => setChoosing(null)}
              onAdd={(dish) => {
                setAdded([...added, dish]);
                setChoosing(null);
                setSearch("");
              }}
            />
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-muted" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cerca un piatto"
                  aria-label="Cerca un piatto"
                  className="pl-11"
                />
              </div>
              {catalog.isPending ? (
                <p className="text-body-sm text-fg-muted">Carico il menù…</p>
              ) : catalog.isError ? (
                <p className="text-body-sm text-danger">Non riesco a caricare il menù.</p>
              ) : search.trim() && products.length === 0 ? (
                <p className="text-body-sm text-fg-muted">Nessun piatto trovato.</p>
              ) : search.trim() ? (
                <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-2xl ring-1 ring-line">
                  {products.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={!p.isAvailable}
                        onClick={() => setChoosing(p)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2 disabled:opacity-50 disabled:hover:bg-transparent"
                      >
                        <span className="min-w-0 flex-1 font-medium">{p.name}</span>
                        {p.isAvailable ? (
                          <span className="text-body-sm text-fg-muted tabular-nums">
                            {formatEuro(p.priceCents)}
                          </span>
                        ) : (
                          <span className="rounded-full bg-surface-3 px-2.5 py-1 text-caption font-bold text-fg-muted">
                            esaurito
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </section>

        <Field label="Motivo" optional hint="Lo vedono il cliente e la cucina.">
          {(f) => (
            <Textarea
              {...f}
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. ravioli finiti, sentito il cliente al telefono"
            />
          )}
        </Field>

        <p className="rounded-xl bg-info-soft px-4 py-3 text-body-sm text-info">
          {order.status === "RECEIVED"
            ? "Quando accetti l'ordine, la comanda esce già corretta."
            : "Alla cucina esce una comanda «ORDINE MODIFICATO» con le differenze."}
        </p>
      </div>
    </Dialog>
  );
}

/** «Modifica ordine»: loads the order itself, so it works from the kitchen and from the order page. */
export function EditOrderDialog({
  orderId,
  open,
  onOpenChange,
}: {
  orderId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ["admin", "order", orderId],
    queryFn: ({ signal }) => api.admin.orders.get(orderId, signal),
    enabled: open,
    // Edited as loaded: a background refetch must not swap the base under the open form.
    refetchOnWindowFocus: false,
  });
  if (!open) return null;
  if (!query.data) {
    return (
      <Dialog open onOpenChange={onOpenChange} title="Modifica ordine">
        <p className="px-5 pb-8 text-body-sm text-fg-muted sm:px-6">
          {query.isError ? "Non riesco a caricare l'ordine." : "Carico l'ordine…"}
        </p>
      </Dialog>
    );
  }
  return <EditForm key={query.data.updatedAt} order={query.data} onClose={() => onOpenChange(false)} />;
}
