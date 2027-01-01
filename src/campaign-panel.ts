import { accessibleCrewActors } from "./actor-policy";
import { getCampaignDate } from "./calendar-date";
import { displayDate } from "./date-format";
import { getIndex, getDowntime } from "./downtime-store";
import { storedDowntimeBalance, activityPage } from "./downtime-records";
import { MODULE_ID } from "./constants";
import { getPayoutJournalData } from "./payout-journal";
import type { ActivityRecord } from "./activity-records";
import { customCycles } from "./custom-downtime-model";
import { nomadRespecDays } from "./nomad-model";
import { characterRent, previewRentBill, hqRent } from "./rent";
import { openPlayerHubForActor } from "./payout-inbox";
import { openRent } from "./rent-form";
import { openDowntime } from "./downtime";
import {
  getHeadquarters,
  headquartersIp,
  openHeadquarters,
} from "./headquarters";
import { getFactions, getFactionReputations } from "./factions";
import { getPayoutLedger } from "./payout-ledger";
import { interruptedTechAttempt } from "./tech-recovery";
import { pendingPharmaOffers } from "./pharma-transfer";
import { crewDialog } from "./crew-dialog";
import { recordEscape as esc } from "./journal-format";
import { report } from "./downtime-service";

const monthName = new Intl.DateTimeFormat("en-US", {
  month: "long",
  timeZone: "UTC",
});

function dashboardDate(iso: string): string {
  const date = new Date(iso + "T00:00:00Z");
  const day = date.getUTCDate();
  const suffix =
    day >= 11 && day <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return monthName.format(date) + " " + day + suffix + " " + date.getUTCFullYear();
}

const pages = [
  "Overview",
  "Pending",
  "Projects",
  "Factions",
  "HQ",
] as const;
type Page = (typeof pages)[number];
type Card = {
  actorId: string;
  acknowledgmentId?: string;
  pendingRollCount: number;
};
type Cell = {
  text: string;
  sort?: number;
  action?: string;
  title?: string;
  tone?: string;
  image?: string;
  online?: boolean;
};
type Row = { id: string; cells: Cell[]; attention: boolean };
type Stat = { value?: number; total?: number; max?: number };
interface Stats {
  derivedStats?: { hp?: Stat; humanity?: Stat };
  stats?: { emp?: Stat; luck?: Stat };
  wealth?: Stat;
  improvementPoints?: Stat;
  reputation?: Stat;
}
const cell = (
  text: string,
  action?: string,
  title?: string,
  tone?: string,
): Cell => ({ text, action, title, tone });
const amount = (value?: number, action?: string, title?: string): Cell => ({
  ...cell(value?.toLocaleString("en-US") ?? "—", action, title),
  sort: value,
});
function gauge(stat: Stat | undefined, health: boolean) {
  const value = stat?.value,
    max = health ? (stat?.total ?? stat?.max) : (stat?.max ?? stat?.total);
  const result = amount(value, "sheet", "Open character sheet");
  if (value === undefined) return result;
  if (max) result.text += "/" + max;
  if (health && max) result.sort = value / max;
  if (health ? value <= 0 : value < 10) result.tone = "danger";
  else if (health ? max && value < max / 2 : value < 30) result.tone = "warn";
  return result;
}

function projects(actorId: string) {
  const state = getDowntime(actorId);
  const list = (state.activities ?? [])
    .filter((p) => p.status === "active")
    .map((p) => {
      const track =
        p.kind === "tech"
          ? state.events.find((e) => e.id === p.id)?.tech?.track === "netrunner"
            ? "Netrunner"
            : "TECH"
          : "Medical";
      return { name: p.name, track, ...p.progress };
    });
  for (const cycle of customCycles(state.events)) {
    const days = cycle.definition.days;
    if (days && cycle.progress < days)
      list.push({
        name: cycle.definition.name,
        track: "Custom",
        value: cycle.progress,
        required: days,
        unit: "days",
      });
  }
  const days = nomadRespecDays(state.events, actorId);
  if (days > 0)
    list.push({
      name: "Vehicle respec",
      track: "Nomad",
      value: days,
      required: 7,
      unit: "days",
    });
  return list;
}

function equipment(actor: FoundryActor) {
  const items = Array.from(actor.items ?? []);
  const injuries = items
    .filter((i) => i.type === "criticalInjury")
    .map((i) => i.name);
  const ammo = items
    .filter((i) => i.type === "ammo")
    .map((i) => ({
      name: i.name,
      count: Number((i.system as { amount?: number }).amount) || 0,
    }));
  function armor(part: "headLocation" | "bodyLocation") {
    let best: number | undefined;
    for (const item of items) {
      if (item.type !== "armor") continue;
      const armor = item.system as {
        equipped?: string;
        isShield?: boolean;
        isBodyLocation?: boolean;
        isHeadLocation?: boolean;
      } & Partial<Record<typeof part, { sp: number; ablation?: number }>>;
      const location = armor[part];
      if (
        armor.equipped !== "equipped" ||
        armor.isShield ||
        !location ||
        armor[part === "bodyLocation" ? "isBodyLocation" : "isHeadLocation"] ===
          false
      )
        continue;
      if (Number.isFinite(location.sp))
        best = Math.max(best ?? 0, location.sp - (location.ablation ?? 0));
    }
    return amount(best, "sheet", "Highest equipped SP after ablation");
  }
  return [
    armor("headLocation"),
    armor("bodyLocation"),
    amount(injuries.length, "sheet", injuries.join(", ")),
    amount(
      ammo.reduce((sum, a) => sum + a.count, 0),
      "sheet",
      ammo.map((a) => a.name + " ×" + a.count).join(", "),
    ),
  ];
}
const overview = [
  "Character",
  "HP",
  "Humanity",
  "Money",
  "IP",
  "REP",
  "DT Days",
  "Rent",
  "Pending",
  "EMP",
  "LUCK",
  "Roles",
  "Head SP",
  "Body SP",
  "Injuries",
  "Ammo items",
  "Last session",
];
const headings: Record<Page, string[]> = {
  Overview: overview,
  Pending: ["Character", "Responsibility", "Action", "Review"],
  Projects: ["Character", "Type", "Project", "Progress", "Status"],
  Factions: ["Character"],
  HQ: [
    "Headquarters",
    "Rooms",
    "Installed improvements",
    "Rent billed",
    "Paid",
    "Outstanding",
  ],
};
const explanations: Partial<Record<Page, string>> = {
  Projects:
    "Active projects and vehicle respec progress. Select progress to open the character’s downtime.",
  Factions:
    "Each column shows the crew members’ reputation with one faction. Select a score for its history.",
  HQ: "Shared rent totals include all retained bills. Select an HQ to manage headquarters.",
};
export class CampaignPanel {
  page: Page = "Overview";
  private sortBy = 0;
  private reverse = false;
  private attention = false;
  private hidden = new Set(overview.slice(9));
  private member = "";
  private settingsOpen = false;

  data(cards: Card[], recoveries: number) {
    if (!game.user?.isGM) throw new Error("GM only");
    const actors = accessibleCrewActors();
    const players = Array.from(game.users).filter((u) => !u.isGM && u.active);
    const page = this.page;
    const rows: Row[] = [];
    const labels = [...headings[page]];
    const issues: string[] = [];
    const hqs = getHeadquarters(false).headquarters;
    const attendance =
      page === "Overview" && !this.hidden.has("Last session")
        ? getPayoutJournalData().attendance
        : [];
    const index = (() => {
      try {
        return getIndex();
      } catch (error) {
        issues.push(String(error));
        return { accounts: [], period: -1 };
      }
    })();
    const accounts = new Map(
      index.accounts.map((a) => [a.actorId, a.characterJournalId]),
    );
    const known = page === "Factions" ? getFactions() : [];
    const factions = known.filter((f) => f.active);
    const scores = page === "Factions" ? getFactionReputations() : [];
    for (const score of scores) {
      if (
        !score.factionId &&
        !known.some((f) => f.name === score.faction) &&
        !factions.some((f) => f.name === score.faction)
      )
        factions.push({ id: "", name: score.faction, active: true });
    }
    labels.push(...factions.map((f) => f.name));
    let wealth = 0,
      shared = 0,
      pending = 0;
    const addIssue = (
      id: string,
      who: Cell,
      owner: string,
      label: string,
      action: string,
      cta: string,
    ) => {
      pending++;
      if (page === "Pending")
        rows.push({
          id,
          attention: true,
          cells: [
            who,
            cell(
              owner,
              undefined,
              undefined,
              owner === "GM" ? "danger" : "warn",
            ),
            cell(label),
            cell(cta, action),
          ],
        });
    };
    if (recoveries) {
      addIssue(
        "",
        cell("Crew"),
        "GM",
        recoveries + " interrupted payout(s)",
        "payoutRecovery",
        "Review",
      );
    }
    for (const h of hqs) {
      const actor = game.actors.get(h.actorId);
      if (!actor) continue;
      const bills = hqRent(actor).bills;
      const billed = bills.reduce((sum, b) => sum + b.charge.amount, 0);
      const paid = bills.reduce((sum, b) => sum + b.paid, 0);
      const due = bills.reduce(
        (sum, b) => sum + Math.max(0, b.charge.amount - b.paid),
        0,
      );
      shared += due;
      if (due)
        addIssue(
          h.id,
          cell(h.name, "hq"),
          "Crew",
          due + " eb shared rent outstanding",
          "hq",
          "Manage",
        );
      if (page === "HQ")
        rows.push({
          id: h.id,
          attention: due > 0,
          cells: [
            cell(h.name, "hq"),
            amount(h.bedrooms),
            cell(
              h.improvements
                .map((i) => i.name + " ×" + (i.level ?? 1))
                .join(", ") || "None",
            ),
            amount(billed),
            amount(paid),
            amount(due, "hq"),
          ],
        });
    }
    for (const actor of actors) {
      const id = actor.id;
      const owners = players.filter((u) =>
        actor.testUserPermission(u, "OWNER"),
      );
      const who: Cell = {
        ...cell(
          actor.name,
          "hub",
          "Open Player Hub · " + (owners.length
            ? "Online · " + owners.map((u) => u.name).join(", ")
            : "No owner online"),
        ),
        online: !!owners.length,
        image: actor.img,
      };
      const before = pending;
      try {
        const s = actor.system as Stats;
        const hp = gauge(s.derivedStats?.hp, true),
          humanity = gauge(s.derivedStats?.humanity, false);
        const balance = accounts.has(id)
          ? storedDowntimeBalance(id, accounts.get(id))
          : 0;
        // Inspect only the active workday without cloning completed medical histories.
        const activities = activityPage(id)?.getFlag?.(
          MODULE_ID,
          "activities",
        ) as ActivityRecord<{ hours?: number }>[] | undefined;
        const reserved = activities?.some(
          (r) =>
            r.kind === "medicalDay" && r.status === "active" && r.details.hours,
        )
          ? 1
          : 0;
        const available = Math.max(0, balance - reserved);
        const rent = characterRent(id);
        const due = rent.due.reduce((sum, period) => {
          const bill = previewRentBill(rent, period);
          return (
            sum +
            (bill.rent?.paid ? 0 : (bill.rent?.amount ?? 0)) +
            (bill.lifestyle?.paid ? 0 : (bill.lifestyle?.amount ?? 0))
          );
        }, 0);
        const processing = rent.contributions
          .filter((c) => c.status === "pending")
          .reduce((sum, c) => sum + c.amount, 0);
        const cash = s.wealth?.value;
        wealth += cash ?? 0;
        if (interruptedTechAttempt(id))
          addIssue(
            id,
            who,
            "GM",
            "Interrupted TECH action",
            "techRecovery",
            "Review",
          );
        if (rent.attempt)
          addIssue(id, who, "GM", "Interrupted rent payment", "rent", "Review");
        if (rent.due.length)
          addIssue(
            id,
            who,
            "Player",
            "Rent & lifestyle due · " + due + " eb",
            "rent",
            "View",
          );
        if (processing)
          addIssue(
            id,
            who,
            "Crew",
            processing + " eb pending HQ settlement",
            "rent",
            "View",
          );
        if (available)
          addIssue(
            id,
            who,
            "Player",
            available + " unspent day(s)",
            "downtime",
            "View",
          );
        for (const card of cards.filter((c) => c.actorId === id)) {
          if (card.pendingRollCount)
            addIssue(
              id,
              who,
              "Player",
              card.pendingRollCount + " Humanity roll(s)",
              "inbox",
              "Review",
            );
          if (card.acknowledgmentId)
            addIssue(
              id,
              who,
              "Player",
              "Payout acknowledgement",
              "inbox",
              "Review",
            );
        }
        for (const offer of pendingPharmaOffers(id))
          addIssue(
            id,
            who,
            "Player",
            offer.itemName + " → " + offer.targetName,
            "sheet",
            "Sender",
          );
        const needs = pending - before;
        const push = (...cells: Cell[]) =>
          rows.push({
            id,
            cells: [who, ...cells],
            attention: !!(needs || hp.tone || humanity.tone),
          });
        const money = amount(cash, "wealth", "Open money ledger");
        if (page === "Overview") {
          const rentCell = cell(
            rent.attempt
              ? "Review"
              : rent.due.length
                ? "Due"
                : processing
                  ? "Pending"
                  : "Clear",
            "rent",
            "Rent & Lifestyle",
            rent.attempt ? "danger" : rent.due.length ? "warn" : "",
          );
          const roles = Array.from(actor.items ?? [])
            .filter(
              (i) =>
                i.type === "role" &&
                Number((i.system as { rank?: number }).rank) > 0,
            )
            .map((i) => i.name + " " + (i.system as { rank: number }).rank);
          push(
            hp,
            humanity,
            money,
            amount(
              s.improvementPoints?.value,
              "improvementPoints",
              "Open IP ledger",
            ),
            amount(s.reputation?.value, "reputation", "Open reputation ledger"),
            amount(available, "downtime"),
            rentCell,
            amount(needs, "pending", "Show pending actions"),
            amount(s.stats?.emp?.value, "sheet", "Open character sheet"),
            amount(s.stats?.luck?.value, "sheet", "Open character sheet"),
            cell(roles.join(", ") || "—", "sheet", "Open character sheet"),
            ...equipment(actor),
            cell(attendance.find((a) => a.actorId === id)?.lastSession || "—"),
          );
        } else if (page === "Projects") {
          for (const p of projects(id))
            push(
              cell(p.track),
              cell(p.name),
              {
                ...cell(p.value + "/" + p.required + " " + p.unit, "downtime"),
                sort: p.value / p.required,
              },
              cell(p.value >= p.required ? "Ready for review" : "In progress"),
            );
        } else if (page === "Factions") {
          push(
            ...factions.map((f) => {
              const score = scores.find(
                (r) =>
                  r.actorId === id &&
                  (r.factionId ? r.factionId === f.id : r.faction === f.name),
              );
              if (!score) return cell("");
              return {
                ...amount(score.reputation, "faction", score.reason),
                tone: score.reputation > 0 ? "positive" : score.reputation < 0 ? "negative" : undefined,
                faction: f.id,
                factionName: f.name,
              };
            }),
          );
        }
      } catch (error) {
        issues.push(actor.name + " · " + String(error));
      }
    }
    const visible = labels.map((name, n) => ({
      name,
      n,
      visible: page !== "Overview" || !this.hidden.has(name),
      sort:
        n === this.sortBy
          ? this.reverse
            ? "descending"
            : "ascending"
          : "none",
    }));
    rows.sort((a, b) => {
      const x = a.cells[this.sortBy] ?? a.cells[0]!,
        y = b.cells[this.sortBy] ?? b.cells[0]!;
      return (
        (this.reverse ? -1 : 1) *
        (x.sort !== undefined && y.sort !== undefined
          ? x.sort - y.sort
          : x.text.localeCompare(y.text, undefined, { numeric: true }))
      );
    });
    const overviewPage = page === "Overview";
    return {
      date: dashboardDate(getCampaignDate()),
      wealth: wealth.toLocaleString(),
      shared: shared.toLocaleString(),
      pending,
      ip: headquartersIp(),
      page,
      overview: overviewPage,
      attention: overviewPage && this.attention,
      settingsOpen: this.settingsOpen,
      tabs: pages.map((name) => ({
        name,
        active: page === name,
        label:
          name === "Factions"
            ? "Faction REP"
            : name === "Pending" && pending
              ? "Pending (" + pending + ")"
              : name,
      })),
      issues,
      explanation:
        page === "Factions" && !factions.length
          ? "No active factions. Add a faction through Initiate Payout to start tracking reputation."
          : explanations[page],
      emptyFactions: page === "Factions" && !factions.length,
      options: visible.slice(1),
      columns: visible.filter((c) => c.visible),
      member:
        page === "Pending"
          ? actors.find((a) => a.id === this.member)?.name
          : undefined,
      rows: rows
        .filter((r) =>
          page === "Pending" &&
          this.member &&
          actors.some((a) => a.id === this.member)
            ? r.id === this.member
            : !overviewPage || !this.attention || r.attention,
        )
        .map((r) => ({
          ...r,
          cells: r.cells.filter((_, i) => visible[i]?.visible),
        })),
    };
  }

  bind(root: HTMLElement, redraw: () => void) {
    const panel = root.querySelector<HTMLElement>("[data-campaign]");
    if (!panel) return;
    panel.querySelectorAll?.("td img").forEach((img) => {
      if (!(img instanceof HTMLImageElement)) return;
      const hide = () => {
        img.hidden = true;
      };
      if (img.complete && !img.naturalWidth) hide();
      else img.addEventListener("error", hide, { once: true });
    });
    const settings = panel.querySelector<HTMLDetailsElement>("[data-columns]");
    settings?.addEventListener(
      "toggle",
      () => (this.settingsOpen = settings.open),
    );
    panel.addEventListener("change", (event) => {
      const input = event.target as HTMLInputElement;
      if (!game.user?.isGM) return;
      if (input.hasAttribute("data-attention")) this.attention = input.checked;
      else if (input.dataset.column) {
        if (input.checked) this.hidden.delete(input.dataset.column);
        else this.hidden.add(input.dataset.column);
        if (this.hidden.has(overview[this.sortBy] ?? "")) this.sortBy = 0;
      } else return;
      redraw();
    });
    panel.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        "button",
      );
      if (!button || !game.user?.isGM) return;
      const { tab, sort, command } = button.dataset;
      if (tab || command === "pending") {
        const next = pages.find((p) => p === (tab ?? "Pending"));
        if (!next) return;
        this.member =
          command === "pending"
            ? (button.closest<HTMLElement>("[data-member]")?.dataset.member ??
              "")
            : "";
        this.page = next;
        this.sortBy = 0;
        this.reverse = false;
        redraw();
        return;
      }
      if (sort !== undefined) {
        this.reverse = this.sortBy === Number(sort) && !this.reverse;
        this.sortBy = Number(sort);
        redraw();
        return;
      }
      if (command === "inbox") {
        const id = button.closest<HTMLElement>("[data-member]")?.dataset.member;
        const card = Array.from(
          root.querySelectorAll<HTMLDetailsElement>("[data-inbox-member]"),
        ).find((c) => c.dataset.inboxMember === id);
        if (card) card.open = true;
        (card ?? root.querySelector(".hub-payout-heading"))?.scrollIntoView({
          block: "nearest",
        });
        return;
      }
      if (command === "hq") {
        openHeadquarters(
          button.closest<HTMLElement>("[data-member]")?.dataset.member,
        );
        return;
      }
      if (command === "techRecovery" || command === "payoutRecovery") {
        root
          .querySelector<HTMLButtonElement>(
            '[data-gm-dashboard-action="' + command + '"]',
          )
          ?.click();
        return;
      }
      const id = button.closest<HTMLElement>("[data-member]")?.dataset.member;
      const actor = accessibleCrewActors().find((a) => a.id === id);
      if (!actor) return;
      try {
        if (command === "hub") openPlayerHubForActor(actor.id);
        if (command === "sheet") actor.sheet?.render({ force: true });
        if (command === "downtime") openDowntime(actor.id);
        if (command === "rent") openRent(actor.id);
        if (
          command === "wealth" ||
          command === "reputation" ||
          command === "improvementPoints"
        ) {
          if (!actor.sheet?.showLedger)
            throw new Error("This sheet has no native ledger.");
          void actor.sheet.showLedger(command).catch(report);
        }
        if (command === "faction") {
          const { faction, factionName } = button.dataset;
          const history = getPayoutLedger().records.flatMap((p) =>
            p.changes
              .filter(
                (c) =>
                  c.reward === "factionReputation" &&
                  c.targetId === actor.id &&
                  (c.details?.factionId
                    ? c.details.factionId === faction
                    : c.details?.faction === factionName),
              )
              .map((c) => ({
                date: p.inGameDate || p.createdAt.slice(0, 10),
                change: c,
              })),
          );
          crewDialog({
            title: "Faction reputation",
            content:
              "<h2>" +
              esc(actor.name) +
              " · " +
              esc(factionName) +
              "</h2><p>Current score <strong>" +
              esc(button.textContent?.trim()) +
              "</strong> · " +
              esc(button.title) +
              "</p>" +
              (history.length
                ? "<ul>" +
                  history
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map(
                      ({ date, change: c }) =>
                        "<li>" +
                        esc(displayDate(date)) +
                        " · " +
                        esc(c.previousValue) +
                        " → " +
                        esc(c.newValue) +
                        " · " +
                        esc(c.details?.description) +
                        "</li>",
                    )
                    .join("") +
                  "</ul>"
                : "<p>No recorded payout changes.</p>"),
            buttons: {
              payout: {
                label: "Open Payout",
                callback: () => {
                  if (game.user?.isGM)
                    root
                      .querySelector<HTMLButtonElement>(
                        '[data-gm-dashboard-action="payout"]',
                      )
                      ?.click();
                },
              },
              close: { label: "Close" },
            },
          }).render({ force: true });
        }
      } catch (error) {
        report(error);
      }
    });
  }
}
