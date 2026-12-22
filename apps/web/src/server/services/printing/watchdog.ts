import "server-only";
import type { Role } from "@dimsum/types";
import { db } from "../../db";
import { brandContext, printAgentAlertEmail, sendEmail } from "../../email";
import { appUrl } from "../../env";
import { logger } from "../../logger";
import { pushTo } from "../push";
import { isServiceTime } from "./agent";

/**
 * Print watchdog (cron every 5 minutes): during service a print computer that stops answering is
 * reported to the owners on their phone and by e-mail, once per outage, and again when it is back.
 * Without it nobody notices until a comanda is missing (the in-app alert needs the back office open).
 */

/** During service, a print computer silent this long is reported. */
export const WATCHDOG_SILENCE_MS = 5 * 60_000;
/** At opening time the service may still be waking from standby (it checks every 15 minutes). */
export const WATCHDOG_GRACE_MS = 3 * 60_000;
/** Who is told: the owners and whoever maintains the system. */
const OWNER_ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "DEVELOPER"];

export type WatchdogAction = "alert" | "recover" | null;

/** Pure decision for one print computer. */
export function watchdogAction(input: {
  silenceMs: number;
  alerted: boolean;
  live: boolean;
}): WatchdogAction {
  if (input.silenceMs > WATCHDOG_SILENCE_MS) return !input.alerted && input.live ? "alert" : null;
  return input.alerted ? "recover" : null;
}

const timeLabel = (d: Date) =>
  new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(d);

export async function checkPrintAgents(now = new Date()) {
  const agents = await db.printAgent.findMany({
    where: { revokedAt: null, lastSeenAt: { not: null }, printers: { some: { autoPrint: true } } },
    select: { id: true, name: true, lastSeenAt: true, offlineAlertAt: true },
  });
  let live: boolean | null = null;
  const serviceLive = async () =>
    (live ??=
      (await isServiceTime(now)).live &&
      (await isServiceTime(new Date(now.getTime() - WATCHDOG_GRACE_MS))).live);

  let alerted = 0;
  let recovered = 0;
  for (const a of agents) {
    const silenceMs = now.getTime() - a.lastSeenAt!.getTime();
    const silent = silenceMs > WATCHDOG_SILENCE_MS;
    const action = watchdogAction({
      silenceMs,
      alerted: !!a.offlineAlertAt,
      // Service hours are read only when they matter.
      live: silent && !a.offlineAlertAt ? await serviceLive() : false,
    });
    if (!action) continue;
    // Claimed first: two overlapping runs never send the same notice twice.
    const claimed = await db.printAgent.updateMany({
      where: { id: a.id, offlineAlertAt: action === "alert" ? null : { not: null } },
      data: { offlineAlertAt: action === "alert" ? now : null },
    });
    if (claimed.count === 0) continue;
    await notifyOwners({
      offline: action === "alert",
      agentId: a.id,
      agentName: a.name,
      since: a.lastSeenAt!,
    });
    if (action === "alert") alerted++;
    else recovered++;
  }
  return { checked: agents.length, alerted, recovered };
}

async function notifyOwners(input: { offline: boolean; agentId: string; agentName: string; since: Date }) {
  const sinceLabel = timeLabel(input.since);
  const url = "/admin/stampanti";
  try {
    await pushTo(
      { user: { is: { role: { in: OWNER_ROLES } } } },
      input.offline
        ? {
            title: "Stampa ferma: le comande non escono",
            body: `"${input.agentName}" non risponde dalle ${sinceLabel}. Controlla che il computer del locale sia acceso e collegato a internet.`,
            url,
            tag: `print-agent-${input.agentId}`,
            requireInteraction: true,
          }
        : {
            title: "Stampa di nuovo attiva",
            body: `"${input.agentName}" è di nuovo collegato: le comande riprendono a uscire.`,
            url,
            tag: `print-agent-${input.agentId}`,
          },
    );
  } catch (error) {
    logger.error("print watchdog push failed", { error, agentId: input.agentId });
  }
  try {
    const [brand, owners] = await Promise.all([
      brandContext(),
      db.user.findMany({ where: { role: { in: OWNER_ROLES } }, select: { email: true } }),
    ]);
    const emails = [...new Set(owners.flatMap((o) => (o.email ? [o.email] : [])))];
    for (const to of emails) {
      await sendEmail({
        to,
        email: printAgentAlertEmail(brand, {
          offline: input.offline,
          agentName: input.agentName,
          sinceLabel,
          adminUrl: appUrl(url),
        }),
      });
    }
  } catch (error) {
    logger.error("print watchdog e-mail failed", { error, agentId: input.agentId });
  }
  logger.warn(input.offline ? "print agent silent during service" : "print agent back", {
    agentId: input.agentId,
    since: input.since.toISOString(),
  });
}
