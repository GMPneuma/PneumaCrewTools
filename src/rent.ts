import { crewDialog } from "./crew-dialog";
import { publishCprRoll, type CprChatRoll } from "./cpr-roll-chat";
import { readHqRent, saveHqRentRecord, canPayHq, hqPage } from "./hq-records";
import { MODULE_ID } from "./constants";
import { queueAction, isPrimaryGM } from "./action-coordinator";
import { isCrewActor, accessibleCrewActors } from "./actor-policy";
import { moneyChange } from "./actor-resources";
import { getCampaignDate } from "./calendar";
import { displayDate } from "./date-format";
import { reducedHqRate } from "./hq-benefits";
import { getHeadquarters } from "./headquarters";
import { createUniqueId } from "./id";
import {
  actorPayoutJournal,
  ensureActorPayoutJournal,
  ensureRecordJournal,
  findRecordJournal,
  readRecord,
  writeRecord,
  recordPage,
} from "./journal-records";
import { journalTable, recordEscape as esc } from "./journal-format";
import {
  DEFAULT_RENT_MODIFIERS,
  housingReminder,
  DEFAULT_HOUSING,
  DEFAULT_LIFESTYLES,
  type RentContribution,
  type RentBill,
  parseRentModifiers,
  rentCharge,
  modifierLabel,
  billOutstanding,
  emptyCharacterRent,
  type CharacterRent,
  type RentRate,
  type RentChoice,
  type HqRent,
} from "./rent-model";
export const RENT_MODIFIERS_SETTING = "rentModifiers";
export const RENT_KEY = "rent";
export interface RentConfig {
  housing: RentRate[];
  lifestyles: RentRate[];
  periods: { id: string; date: string }[];
}
export const rentConfig = (): RentConfig => {
  const data = readRecord<RentConfig>(findRecordJournal("rent"), "rentConfig", {
    housing: [],
    lifestyles: [],
    periods: [],
  });
  return {
    ...data,
    housing: (data.housing.length ? data.housing : DEFAULT_HOUSING).map(
      (rate) => ({
        ...rate,
        name: rate.name.replace(/\s*\(corporate[- ]provided\)/gi, ""),
      }),
    ),
    lifestyles: data.lifestyles.length
      ? data.lifestyles
      : structuredClone(DEFAULT_LIFESTYLES),
  };
};
export const rentModifiers = () =>
  parseRentModifiers(
    String(
      game.settings.get(MODULE_ID, RENT_MODIFIERS_SETTING) ??
        DEFAULT_RENT_MODIFIERS.join(", "),
    ),
  );
export const characterRent = (actorId: string): CharacterRent =>
  readRecord(actorPayoutJournal(actorId), RENT_KEY, emptyCharacterRent());
export const hqRent = (actor: FoundryActor): HqRent => readHqRent(actor.id);
function owner(actorId: string): FoundryActor {
  const actor = game.actors.get(actorId);
  if (
    !actor ||
    !isCrewActor(actor) ||
    !game.user ||
    !(game.user.isGM || actor.testUserPermission(game.user, "OWNER"))
  )
    throw new Error("Choose an owned crew character.");
  return actor;
}
function requireGM() {
  if (!isPrimaryGM())
    throw new Error("Foundry's designated GM manages rent billing.");
}
export function rentFormula(charge: {
  base: number;
  modifier: number;
  amount: number;
}): string {
  return (
    charge.base.toLocaleString("en-US") +
    " eb " +
    modifierLabel(charge.modifier) +
    " = " +
    charge.amount.toLocaleString("en-US") +
    " eb"
  );
}
export function characterRentHtml(data: CharacterRent): string {
  const config = rentConfig(),
    choice = data.choice;
  const residence = choice.residence.startsWith("hq:")
    ? (() => {
        const id = choice.residence.slice(3);
        const hq = getHeadquarters(false).headquarters.find(
          (h) => h.actorId === id,
        );
        return (
          "@UUID[Actor." + id + "]{" + esc(hq?.name ?? "Headquarters") + "}"
        );
      })()
    : esc(
        config.housing.find((r) => r.id === choice.residence)?.name ??
          "Not selected",
      ) +
      " " +
      modifierLabel(choice.modifier);
  return (
    "<p><strong>Residence:</strong> " +
    residence +
    " · <strong>Lifestyle:</strong> " +
    esc(
      config.lifestyles.find((r) => r.id === choice.lifestyle)?.name ??
        "Not selected",
    ) +
    "</p>" +
    (housingReminder(choice)
      ? "<p><strong>Housing status:</strong> " +
        esc(housingReminder(choice)) +
        "</p>"
      : "") +
    ((data.due?.length ?? 0)
      ? "<p><strong>Rent & Lifestyle task due:</strong> " +
        data.due.map((d) => esc(displayDate(d.date))).join(", ") +
        "</p>"
      : "") +
    journalTable(
      ["Due date", "Charge", "Amount", "Status"],
      data.bills.flatMap((bill) =>
        ["rent", "lifestyle"]
          .filter(
            (key) =>
              !!bill[key as "rent" | "lifestyle"] ||
              (key === "rent" && !!bill.hqId),
          )
          .map((key) => {
            const charge = bill[key as "rent" | "lifestyle"];
            return [
              esc(displayDate(bill.date)),
              esc(
                charge?.name ??
                  (key === "rent" && bill.hqId
                    ? "HQ residence — shared rent"
                    : "Selection required"),
              ),
              charge ? esc(rentFormula(charge)) : "—",
              charge
                ? charge.paid
                  ? "Paid"
                  : "Due"
                : bill.hqId && key === "rent"
                  ? "See HQ"
                  : "Not configured",
            ];
          }),
      ),
    ) +
    journalTable(
      ["Date", "HQ contribution", "Paid", "Status"],
      data.contributions.map((c) => [
        esc(displayDate(c.date)),
        "@UUID[Actor." + c.hqId + "]{" + esc(c.hqName) + "}",
        c.amount + " eb",
        c.status === "pending"
          ? "Payment processing"
          : c.applied +
            " eb applied" +
            (c.refunded ? "; " + c.refunded + " eb refunded" : ""),
      ]),
    ) +
    (data.changes?.length
      ? journalTable(
          ["Date", "Residence/lifestyle increase", "Paid"],
          data.changes.map((c) => [
            esc(displayDate(c.date)),
            esc(c.description),
            c.amount + " eb",
          ]),
        )
      : "") +
    (data.attempt
      ? "<p><strong>Interrupted payment:</strong> " +
        esc(data.attempt.reason) +
        "; money " +
        data.attempt.before +
        " → " +
        data.attempt.after +
        " eb.</p>"
      : "") +
    "<details><summary>About this page</summary><p>Residence, due tasks, payment receipts and HQ contributions are stored in flags.pneuma-crewtools.data. The GM marks tasks due; prices are recorded only when the player pays; money uses the native character ledger. HQ contributions settle automatically; no GM approval is required. Editing this text does not change payments.</p></details>"
  );
}
async function saveCharacterRent(actor: FoundryActor, data: CharacterRent) {
  // HQ residents have no separate personal rent payment to confirm.
  if (data.choice.residence.startsWith("hq:")) {
    for (const due of data.due) {
      let bill = data.bills.find((b) => b.period === due.period);
      if (bill?.rent?.paid || bill?.hqId) continue;
      if (!bill) {
        bill = { ...due };
        data.bills.push(bill);
      }
      bill.hqId = data.choice.residence.slice(3);
      delete bill.rent;
    }
    data.due = data.due.filter((d) => {
      const bill = data.bills.find((b) => b.period === d.period);
      return !bill || billOutstanding(bill);
    });
  }
  const journal =
    actorPayoutJournal(actor.id) ?? (await ensureActorPayoutJournal(actor));
  await writeRecord(
    journal,
    RENT_KEY,
    "Rent & Lifestyle",
    { ...data, attempt: data.attempt ?? null },
    "",
    characterRentHtml(data),
  );
}
async function saveConfig(config: RentConfig) {
  const journal = await ensureRecordJournal("rent", "Rent & Lifestyle", "crew");
  const html =
    journalTable(
      ["Category", "Type", "Monthly cost"],
      [
        ...config.housing.map((r) => ["Rent", esc(r.name), r.cost + " eb"]),
        ...config.lifestyles.map((r) => [
          "Lifestyle",
          esc(r.name),
          r.cost + " eb",
        ]),
      ],
    ) +
    "<p>Billing periods: " +
    config.periods.map((p) => esc(displayDate(p.date))).join(", ") +
    "</p><details><summary>About this page</summary><p>The GM maintains housing and lifestyle rates. Billing periods are identified by campaign year and month; repeating Rent Is Due in the same month does not charge twice. Structured data: flags.pneuma-crewtools.data.</p></details>";
  await writeRecord(journal, "rentConfig", "Rates & Billing", config, "", html);
}
export function saveRentRates(
  housing: RentRate[],
  lifestyles: RentRate[],
): Promise<void> {
  return queueAction(async () => {
    requireGM();
    for (const rates of [housing, lifestyles]) {
      const ids = new Set<string>();
      for (const rate of rates) {
        if (
          !rate.id ||
          ids.has(rate.id) ||
          !rate.name.trim() ||
          rate.name.length > 100 ||
          !Number.isSafeInteger(rate.cost) ||
          rate.cost < 0
        )
          throw new Error(
            "Each rate needs a unique ID, name and nonnegative whole-eb cost.",
          );
        ids.add(rate.id);
      }
    }
    await saveConfig({ ...rentConfig(), housing, lifestyles });
  });
}
function validateChoice(choice: RentChoice) {
  const config = rentConfig();
  if (
    !getHeadquarters(false).headquarters.some(
      (h) => choice.residence === "hq:" + h.actorId,
    ) &&
    !config.housing.some((r) => r.id === choice.residence)
  )
    throw new Error("Choose a rent type or headquarters.");
  if (!rentModifiers().includes(choice.modifier))
    throw new Error("Choose an allowed rent modifier.");
  if (!config.lifestyles.some((r) => r.id === choice.lifestyle))
    throw new Error("Choose a lifestyle.");
}
// Preview only. Prices become Journal receipts when a player pays, not when the GM marks rent due.
export function previewRentBill(
  data: CharacterRent,
  period: { period: string; date: string },
  choice = data.choice,
): RentBill {
  const bill: RentBill = structuredClone(
    data.bills.find((b) => b.period === period.period) ?? period,
  );
  const config = rentConfig();
  if (!bill.rent?.paid && !bill.hqId) {
    const rate = config.housing.find((r) => r.id === choice.residence);
    bill.rent = rate ? rentCharge(rate, choice.modifier) : undefined;
  }
  if (!bill.lifestyle?.paid) {
    const rate = config.lifestyles.find((r) => r.id === choice.lifestyle);
    bill.lifestyle = rate ? rentCharge(rate) : undefined;
  }
  return bill;
}
// An unpaid monthly obligation already charges the selected price. Only settled
// components need a separate upgrade payment; downgrades never offset an increase.
export function previewChoiceChange(data: CharacterRent, choice: RentChoice) {
  const config = rentConfig();
  const pending = (kind: "rent" | "lifestyle") =>
    data.due.some((d) => {
      const bill = data.bills.find((b) => b.period === d.period);
      return kind === "rent"
        ? !bill?.rent?.paid && !bill?.hqId
        : !bill?.lifestyle?.paid;
    });
  const price = (selected: RentChoice, kind: "rent" | "lifestyle") => {
    const rate = (kind === "rent" ? config.housing : config.lifestyles).find(
      (r) =>
        r.id === (kind === "rent" ? selected.residence : selected.lifestyle),
    );
    return rate
      ? rentCharge(rate, kind === "rent" ? selected.modifier : 0).amount
      : 0;
  };
  const rent =
    data.choice.residence && !pending("rent")
      ? Math.max(0, price(choice, "rent") - price(data.choice, "rent"))
      : 0;
  const lifestyle =
    data.choice.lifestyle && !pending("lifestyle")
      ? Math.max(
          0,
          price(choice, "lifestyle") - price(data.choice, "lifestyle"),
        )
      : 0;
  return { rent, lifestyle, amount: rent + lifestyle };
}
function recordChoiceIncrease(before: CharacterRent, after: CharacterRent) {
  const cost = previewChoiceChange(before, after.choice);
  if (cost.amount) {
    const config = rentConfig();
    const description = [
      cost.rent
        ? "Residence: " +
          (config.housing.find((r) => r.id === after.choice.residence)?.name ??
            "HQ") +
          " (+" +
          cost.rent +
          " eb)"
        : "",
      cost.lifestyle
        ? "Lifestyle: " +
          config.lifestyles.find((r) => r.id === after.choice.lifestyle)?.name +
          " (+" +
          cost.lifestyle +
          " eb)"
        : "",
    ]
      .filter(Boolean)
      .join("; ");
    (after.changes ??= []).push({
      date: getCampaignDate(),
      ...cost,
      description,
    });
  }
  return cost.amount;
}
export function saveResidence(
  actorId: string,
  choice: RentChoice,
): Promise<void> {
  return queueAction(async () => {
    const actor = owner(actorId),
      before = characterRent(actorId),
      data = structuredClone(before);
    if (data.attempt)
      throw new Error(
        "Open Rent & Lifestyle and select Resolve Payment Issue to continue.",
      );
    validateChoice(choice);
    data.choice = {
      ...choice,
      vehicleHasBed:
        choice.residence === "vehicle" && choice.vehicleHasBed === true,
    };
    const amount = recordChoiceIncrease(before, data);
    if (amount)
      await payAndSave(
        actor,
        before,
        data,
        amount,
        "Residence/lifestyle change — " + data.changes!.at(-1)!.description,
      );
    else await saveCharacterRent(actor, data);
  });
}
function transactions(actor: FoundryActor) {
  return (
    (actor.system as { wealth: { transactions?: unknown[][] } }).wealth
      .transactions ?? []
  );
}
function refundReason(id: string) {
  return "HQ rent refund [" + id + "]";
}
function refunded(actor: FoundryActor, id: string) {
  return transactions(actor).some((row) => row[1] === refundReason(id));
}

export function contributionIssue(c: RentContribution) {
  if (
    !getHeadquarters(false).headquarters.some((h) => h.actorId === c.hqId) ||
    !game.actors.get(c.hqId)
  )
    return "HQ missing";
  if (!hqPage(c.hqId)) return "HQ page unavailable";
  if (!canPayHq(c.hqId)) return "Waiting for a GM or HQ page owner";
  if (!readHqRent(c.hqId).bills.some((b) => b.period === c.period))
    return "HQ bill missing";
  return "";
}
export function canReviewRefund(c: RentContribution) {
  return (
    game.user?.isGM &&
    !!contributionIssue(c) &&
    !readHqRent(c.hqId).bills.some(
      (b) =>
        b.period === c.period || b.contributions.some((r) => r.id === c.id),
    )
  );
}

export function refundMissingBill(actorId: string, id: string) {
  return queueAction(async () => {
    requireGM();
    const actor = owner(actorId);
    const check = () => {
      requireGM();
      const data = characterRent(actorId),
        c = data.contributions.find((row) => row.id === id);
      if (
        !id ||
        !c ||
        c.status !== "pending" ||
        data.attempt ||
        !Number.isSafeInteger(c.amount) ||
        c.amount <= 0 ||
        !canReviewRefund(c)
      )
        throw Error(
          "Check the current HQ bill and payment receipts before proceeding.",
        );
      return { data, c };
    };
    const original = check().c;
    if (
      !(await new Promise<boolean>((resolve) =>
        crewDialog({
          title: "Refund missing HQ bill",
          content:
            "<p>Check the HQ receipts and " +
            esc(actor.name) +
            "'s ledger for " +
            esc(original.hqName) +
            " (" +
            esc(original.period) +
            "). Confirm only if the " +
            original.amount +
            " eb payment was deducted and never applied or refunded.</p>",
          buttons: {
            confirm: { label: "Confirm refund", callback: () => resolve(true) },
            cancel: { label: "Cancel", callback: () => resolve(false) },
          },
          default: "cancel",
          close: () => resolve(false),
        }).render({ force: true }),
      ))
    )
      return;
    const { data, c } = check();
    if (JSON.stringify(c) !== JSON.stringify(original))
      throw Error("Payment changed. Reopen Rent & Lifestyle.");
    const after = structuredClone(data);
    Object.assign(
      after.contributions.find((row) => row.id === id)!,
      { status: "confirmed", applied: 0, refunded: c.amount },
    );
    if (refunded(actor, id)) await saveCharacterRent(actor, after);
    else await payAndSave(actor, data, after, -c.amount, refundReason(id), id);
  });
}

// Match interrupted HQ writes against the native ledger before unlocking payments.
export function clearRentPaymentMarker(actorId: string): Promise<void> {
  return queueAction(async () => {
    owner(actorId);
    const data = characterRent(actorId);
    if (!data.attempt) return;
    const confirmed = await new Promise<boolean>((resolve) => {
      crewDialog({
        title: "Resolve Payment Issue",
        content:
          "<p>Payment: " +
          esc(data.attempt!.reason) +
          "</p><p>Recorded money change: " +
          data.attempt!.before +
          " to " +
          data.attempt!.after +
          " eb.</p><p>A previous payment was interrupted or did not finish saving correctly. This checks the ledger and can restore a recorded HQ contribution or refund receipt. It does not move money. Before continuing, check your character money ledger and paid bills to avoid paying twice.</p>",
        buttons: {
          confirm: {
            label: "Allow Payments Again",
            callback: () => resolve(true),
          },
          cancel: { label: "Cancel", callback: () => resolve(false) },
        },
        default: "cancel",
        close: () => resolve(false),
      }).render({ force: true });
    });
    if (!confirmed) return;
    // Re-read after the dialog to preserve unrelated changes and reject a
    // different payment that began while the confirmation was open.
    const current = characterRent(actorId);
    if (JSON.stringify(current.attempt) !== JSON.stringify(data.attempt))
      throw new Error(
        "Payment changed. Reopen Rent & Lifestyle and try again.",
      );
    const attempt = current.attempt!;
    const actor = owner(actorId),
      ledger = transactions(actor);
    if (attempt.contribution && attempt.ledgerIndex !== undefined) {
      const entry = ledger[attempt.ledgerIndex];
      const balance = (actor.system as { wealth: { value: number } }).wealth
        .value;
      if (entry?.[1] === attempt.reason) {
        const receipt = attempt.contribution;
        const index = current.contributions.findIndex(
          (c) => c.id === receipt.id,
        );
        if (index < 0) current.contributions.push(receipt);
        else current.contributions[index] = receipt;
      } else if (
        ledger.length !== attempt.ledgerIndex ||
        balance !== attempt.before
      ) {
        throw Error(
          "Payment ledger changed. Verify the HQ payment before clearing the issue.",
        );
      }
    } else if (
      attempt.reason.startsWith("HQ rent overpayment refund") &&
      attempt.after > attempt.before
    ) {
      const matches = current.contributions.filter(
        (c) => c.status === "pending" && attempt.reason.endsWith(c.hqName),
      );
      const recorded = ledger.some(
        (row) =>
          row[1] === attempt.reason &&
          row[0] ===
            "Increased by " +
              (attempt.after - attempt.before) +
              " to " +
              attempt.after,
      );
      if (recorded) {
        const c = matches[0];
        const receipt =
          c &&
          readHqRent(c.hqId)
            .bills.find((b) => b.period === c.period)
            ?.contributions.find((r) => r.id === c.id);
        if (
          matches.length !== 1 ||
          !receipt ||
          receipt.actorId !== actorId ||
          receipt.refund !== attempt.after - attempt.before ||
          receipt.amount + receipt.refund !== c.amount
        )
          throw Error(
            "Ambiguous refund. Review both Journals before clearing.",
          );
        Object.assign(c, {
          status: "confirmed",
          applied: receipt.amount,
          refunded: receipt.refund,
        });
      }
    }
    current.attempt = null;
    await writeRecord(
      actorPayoutJournal(actorId)!,
      RENT_KEY,
      "Rent & Lifestyle",
      current,
      "",
      characterRentHtml(current),
    );
  });
}
// Money and its Journal receipt are separate Foundry writes; restore both on ordinary failure.
async function payAndSave(
  actor: FoundryActor,
  before: CharacterRent,
  after: CharacterRent,
  amount: number,
  reason: string,
  contributionId?: string,
) {
  if (before.attempt)
    throw new Error(
      "Open Rent & Lifestyle and select Resolve Payment Issue to continue.",
    );
  const change = moneyChange(actor, -amount, reason);
  await saveCharacterRent(actor, {
    ...before,
    attempt: {
      reason,
      before: change.change.before,
      after: change.change.after,
      ...(contributionId
        ? {
            contribution: after.contributions.find(
              (c) => c.id === contributionId,
            ),
            ledgerIndex: transactions(actor).length,
          }
        : {}),
    },
  });
  let updated = false;
  try {
    await actor.update(change.update);
    updated = true;
    await saveCharacterRent(actor, after);
  } catch (error) {
    try {
      if (updated) await actor.update(change.restore);
      await saveCharacterRent(actor, before);
    } catch (rollback) {
      throw new Error(
        "Rent payment rollback incomplete. Inspect the character money and Rent & Lifestyle Journal before retrying.",
        { cause: rollback },
      );
    }
    throw error;
  }
}
export function payPersonalRent(
  actorId: string,
  period: string,
  kind: "rent" | "lifestyle",
  choice?: RentChoice,
): Promise<void> {
  return queueAction(async () => {
    const actor = owner(actorId),
      before = characterRent(actorId),
      after = structuredClone(before);
    const due = after.due?.find((d) => d.period === period);
    const previous = after.bills.find((b) => b.period === period);
    if (previous?.[kind]?.paid || (kind === "rent" && previous?.hqId))
      throw new Error("This charge is already paid.");
    if (!due) throw new Error("Rent is not marked due for this period.");
    const selected = choice ?? after.choice;
    validateChoice(selected);
    after.choice = {
      ...selected,
      vehicleHasBed:
        selected.residence === "vehicle" && selected.vehicleHasBed === true,
    };
    const changeAmount = recordChoiceIncrease(before, after);
    const preview = previewRentBill(after, due, selected);
    const receipt: RentBill = previous ?? { ...due };
    let amount = 0,
      name = "HQ residence";
    if (kind === "rent" && selected.residence.startsWith("hq:"))
      receipt.hqId = selected.residence.slice(3);
    else {
      const charge = preview[kind];
      if (!charge) throw new Error("Choose a " + kind + ".");
      charge.paid = true;
      receipt[kind] = charge;
      amount = charge.amount;
      name = charge.name;
    }
    if (!previous) after.bills.push(receipt);
    if (!billOutstanding(receipt))
      after.due = after.due.filter((d) => d.period !== period);
    await payAndSave(
      actor,
      before,
      after,
      amount + changeAmount,
      (kind === "rent" ? "Rent" : "Lifestyle") +
        " — " +
        name +
        " — " +
        displayDate(due.date) +
        (changeAmount ? "; " + after.changes!.at(-1)!.description : ""),
    );
  });
}
async function saveHqRent(actor: FoundryActor, data: HqRent) {
  await saveHqRentRecord(actor, data);
}
export function setHqRent(
  actorId: string,
  typeId: string,
  modifier: number,
): Promise<void> {
  return queueAction(async () => {
    requireGM();
    if (
      !getHeadquarters(false).headquarters.some((hq) => hq.actorId === actorId)
    )
      throw new Error("Choose a headquarters.");
    const actor = game.actors.get(actorId)!;
    if (
      !rentConfig().housing.some((r) => r.id === typeId) ||
      !rentModifiers().includes(modifier)
    )
      throw new Error("Choose a rent type and allowed modifier.");
    await saveHqRent(actor, { ...hqRent(actor), typeId, modifier });
  });
}
export function issueRent(): Promise<string> {
  return queueAction(async () => {
    requireGM();
    const config = rentConfig(),
      date = getCampaignDate(),
      id = date.slice(0, 7);
    if (!config.housing.length || !config.lifestyles.length)
      throw new Error(
        "Add the rent and lifestyle charts in settings before marking rent due.",
      );
    const period = config.periods.find((p) => p.id === id) ?? { id, date };
    if (!config.periods.some((p) => p.id === id)) {
      config.periods.push(period);
      await saveConfig(config);
    }
    for (const actor of game.actors) {
      // A due-date action provisions only assigned characters or characters already used by Crew Tools.
      if (
        !isCrewActor(actor) ||
        !(
          actorPayoutJournal(actor.id) ||
          Array.from(game.users).some(
            (u) => !u.isGM && u.character?.id === actor.id,
          )
        )
      )
        continue;
      const data = characterRent(actor.id);
      data.due ??= [];
      if (
        !data.due.some((d) => d.period === id) &&
        !data.bills.some((b) => b.period === id && !billOutstanding(b))
      )
        data.due.push({ period: id, date });
      await saveCharacterRent(actor, data);
    }
    for (const hq of getHeadquarters(false).headquarters) {
      const actor = game.actors.get(hq.actorId);
      if (!actor) continue;
      const data = hqRent(actor),
        rate = config.housing.find((r) => r.id === data.typeId);
      if (rate && !data.bills.some((bill) => bill.period === id)) {
        data.bills.push({
          period: id,
          date,
          charge: rentCharge(
            reducedHqRate(rate, rentConfig().housing, hq),
            data.modifier,
          ),
          paid: 0,
          contributions: [],
        });
        await saveHqRent(actor, data);
      }
    }
    return displayDate(period.date);
  });
}
export function contributeRent(
  actorId: string,
  hqId: string,
  period: string,
  amount: number,
): Promise<void> {
  return queueAction(async () => {
    const actor = owner(actorId),
      hq = getHeadquarters(false).headquarters.find((h) => h.actorId === hqId),
      hqActor = game.actors.get(hqId);
    const bill =
      hqActor && hqRent(hqActor).bills.find((b) => b.period === period);
    if (
      !hq ||
      !bill ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > bill.charge.amount - bill.paid
    )
      throw new Error(
        "Enter a positive whole-eb contribution no greater than the remaining HQ rent.",
      );
    const before = characterRent(actorId),
      after = structuredClone(before);
    const pending = before.contributions
      .filter(
        (c) => c.hqId === hqId && c.period === period && c.status === "pending",
      )
      .reduce((sum, c) => sum + c.amount, 0);
    if (amount + pending > bill.charge.amount - bill.paid)
      throw new Error(
        "Your pending payments already cover some or all of this rent.",
      );
    const contributionId = createUniqueId();
    after.contributions.push({
      id: contributionId,
      hqId,
      hqName: hq.name,
      period,
      amount,
      date: getCampaignDate(),
      status: "pending",
    });
    await payAndSave(
      actor,
      before,
      after,
      amount,
      "HQ rent contribution — " +
        hq.name +
        " — " +
        displayDate(bill.date) +
        " [" +
        contributionId +
        "]",
      contributionId,
    );
    await reconcileRentPayments(actorId);
  });
}
export function reconcileRent(): Promise<void> {
  return queueAction(() => reconcileRentPayments());
}
// One shared-bill writer across clients. Without a GM, only a sole connected user settles.
function canSettleRent(): boolean {
  if (!game.user) return false;
  const active = Array.from(game.users).filter(
    (u) => u.active || u.id === game.user!.id,
  );
  if (active.some((u) => u.isGM)) return isPrimaryGM();
  return active.length === 1 && active[0]?.id === game.user.id;
}
// Run inside the existing local queue. Other clients retain pending contributions.
async function reconcileRentPayments(actorId?: string): Promise<void> {
  if (!canSettleRent() || !game.user) return;
  const failures: string[] = [];
  for (const actor of actorId ? [game.actors.get(actorId)] : game.actors) {
    if (!actor) continue;
    try {
      if (!game.user.isGM && !actor.testUserPermission(game.user, "OWNER"))
        continue;
      if (!actorPayoutJournal(actor.id)) continue;
      let data = characterRent(actor.id);
      if (data.attempt) continue;
      for (const pending of data.contributions.filter(
        (c) => c.status === "pending",
      )) {
        if (
          !pending.id ||
          !Number.isSafeInteger(pending.amount) ||
          pending.amount <= 0
        )
          throw new Error(
            "Invalid pending rent contribution in " +
              actor.name +
              "'s Journal.",
          );
        if (
          !getHeadquarters(false).headquarters.some(
            (hq) => hq.actorId === pending.hqId,
          )
        )
          continue;
        const hq = game.actors.get(pending.hqId);
        if (!hq || !canPayHq(hq.id)) continue;
        const state = hqRent(hq),
          bill = state?.bills.find((b) => b.period === pending.period);
        if (!hq || !state || !bill) continue;
        let receipt = bill.contributions.find((c) => c.id === pending.id);
        if (!receipt) {
          const applied = Math.min(
            pending.amount,
            Math.max(0, bill.charge.amount - bill.paid),
          );
          receipt = {
            id: pending.id,
            actorId: actor.id,
            actorName: actor.name,
            amount: applied,
            refund: pending.amount - applied,
          };
          bill.contributions.push(receipt);
          bill.paid += applied;
          if (!canSettleRent()) return;
          await saveHqRent(hq, state);
        }
        if (!canSettleRent()) return;
        if (
          receipt.actorId !== actor.id ||
          receipt.amount + receipt.refund !== pending.amount
        )
          throw new Error(
            "HQ rent receipt does not match " +
              actor.name +
              "'s pending payment. Review the Journals.",
          );
        const after = structuredClone(data),
          result = after.contributions.find((c) => c.id === pending.id)!;
        result.status = "confirmed";
        result.applied = receipt.amount;
        result.refunded = receipt.refund;
        if (receipt.refund && !refunded(actor, pending.id))
          await payAndSave(
            actor,
            data,
            after,
            -receipt.refund,
            refundReason(pending.id),
            pending.id,
          );
        else await saveCharacterRent(actor, after);
        data = after;
      }
    } catch (error) {
      failures.push(actor.name + ": " + String(error));
    }
  }
  if (failures.length) throw Error(failures.join("\n"));
}
function rentSnapshot(actorId: string): CharacterRent {
  return (
    (recordPage(actorPayoutJournal(actorId), RENT_KEY)?.getFlag?.(
      MODULE_ID,
      "data",
    ) as CharacterRent | undefined) ?? emptyCharacterRent()
  );
}
function sharedRentDue(): boolean {
  return getHeadquarters(false).headquarters.some((hq) => {
    const state = hqPage(hq.actorId)?.getFlag?.(MODULE_ID, "rent") as
      HqRent | undefined;
    return state?.bills.some((b) => b.paid < b.charge.amount);
  });
}
export function rentStatus(actorId: string) {
  const data = rentSnapshot(actorId),
    pending = data.contributions
      .filter((c) => c.status === "pending")
      .reduce((sum, c) => sum + c.amount, 0);
  return {
    due: (data.due?.length ?? 0) > 0 || sharedRentDue(),
    pending,
    interrupted: !!data.attempt,
    residence: data.choice.residence.startsWith("hq:")
      ? (getHeadquarters(false).headquarters.find(
          (hq) => hq.actorId === data.choice.residence.slice(3),
        )?.name ?? "Not selected")
      : (rentConfig().housing.find((rate) => rate.id === data.choice.residence)
          ?.name ?? "Not selected"),
    lifestyle:
      rentConfig().lifestyles.find((rate) => rate.id === data.choice.lifestyle)
        ?.name ?? "Not selected",
    homeless: data.choice.residence === "street",
    housingReminder: housingReminder(data.choice),
  };
}
export async function rollHousingEndurance(
  actorId: string,
  event: MouseEvent,
): Promise<void> {
  const actor = owner(actorId);
  if (rentSnapshot(actorId).choice.residence !== "street")
    throw new Error(
      "The Endurance shortcut is available for Living on The Street.",
    );
  const skill = Array.from(actor.items ?? []).find(
    (item) =>
      item.type === "skill" && item.name.trim().toLowerCase() === "endurance",
  );
  if (!skill?.createRoll || !skill.confirmRoll)
    throw new Error(
      "This character's native Endurance skill roll is unavailable.",
    );
  const pending = skill.createRoll("skill", actor) as CprChatRoll;
  if (!(await pending.handleRollDialog(event, actor, skill))) return;
  const roll = await skill.confirmRoll(pending);
  await roll.roll();
  const luck = roll.luck ?? 0;
  if (Number.isInteger(luck) && luck > 0) {
    const available = (actor.system as { stats: { luck: { value: number } } })
      .stats.luck.value;
    await actor.update({
      "system.stats.luck.value": Math.max(0, available - luck),
    });
  }
  await publishCprRoll(actor, skill, roll);
}

export function rentNeedsAttention(): boolean {
  const actors = new Set(accessibleCrewActors().map((actor) => actor.id));
  if (!actors.size) return false;
  if (sharedRentDue()) return true;
  return Array.from(game.journal).some((journal) => {
    if (
      journal.getFlag?.(MODULE_ID, "recordKind") !== "character" ||
      !actors.has(String(journal.getFlag?.(MODULE_ID, "actorId")))
    )
      return false;
    const data = recordPage(journal, RENT_KEY)?.getFlag?.(MODULE_ID, "data") as
      CharacterRent | undefined;
    return (
      !!data &&
      (!!data.attempt ||
        (data.due?.length ?? 0) > 0 ||
        data.contributions.some((c) => c.status === "pending"))
    );
  });
}
export function registerRentReconciliation(): void {
  const reconcile = () => {
    if (canSettleRent())
      void reconcileRent().catch((error) =>
        ui.notifications.error(String(error)),
      );
  };
  Hooks.once("ready", reconcile);
  Hooks.on("userConnected", reconcile);
  const changed = new Set<string>();
  let scheduled = false;
  function refresh(actorId?: string) {
    if (!canSettleRent()) return;
    changed.add(actorId ?? "");
    if (scheduled) return;
    scheduled = true;
    void queueAction(async () => {
      scheduled = false;
      const ids = [...changed];
      changed.clear();
      if (ids.includes("")) return reconcileRentPayments();
      for (const id of ids)
        await reconcileRentPayments(id).catch((error) =>
          ui.notifications.error(String(error)),
        );
    }).catch((error) => ui.notifications.error(String(error)));
  }
  // Ignore our own writes so an unsuccessful refund cannot create an automatic retry loop.
  Hooks.on("updateJournalEntryPage", (page, _changes, _options, userId) => {
    if (
      userId !== game.user?.id &&
      page.getFlag?.(MODULE_ID, "recordKey") === RENT_KEY
    )
      refresh(
        page.parent?.getFlag?.(MODULE_ID, "actorId") as string | undefined,
      );
  });
  Hooks.on("createJournalEntryPage", (page, _options, userId) => {
    if (
      userId !== game.user?.id &&
      page.getFlag?.(MODULE_ID, "recordKey") === RENT_KEY
    )
      refresh(
        page.parent?.getFlag?.(MODULE_ID, "actorId") as string | undefined,
      );
  });
}
