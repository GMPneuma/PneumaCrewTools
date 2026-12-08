import { isNetrunner } from "./netrunner-system";
import { recordEscape, readableRecord } from "./journal-format";
import { resourceTransactionsHtml } from "./downtime-journal-view";
import { ensureActorPayoutJournal } from "./journal-records";
import {
  activityPage,
  activityRecords,
  activityHtml,
  saveCharacterState,
  ensureCharacterPages,
} from "./downtime-records";
import { excludedActorIds, isActorExcluded } from "./actor-policy";
import { MODULE_ID } from "./constants";
import {
  validateDowntime,
  downtimeBalance,
  hustleDays,
  emptyDowntime,
  type DowntimeAccount,
  type DowntimeState,
} from "./downtime-model";
import { syncUpgradeStorage, storageActor } from "./upgrade-storage";
import { techRole, techSkills } from "./tech-system";
const FLAG = "downtime";

export function ledgerPage(): FoundryJournalPage | undefined {
  const journals = Array.from(game.journal).filter(
    (j) => j.getFlag?.(MODULE_ID, FLAG) === "ledger",
  );
  if (journals.length > 1)
    throw new Error(
      "Multiple downtime ledgers found. Keep only one active ledger.",
    );
  return journals[0]
    ? Array.from(journals[0].pages).find(
        (p) => p.getFlag?.(MODULE_ID, "kind") === "ledger",
      )
    : undefined;
}

export function getIndex(): DowntimeState {
  const page = ledgerPage();
  if (!page) return emptyDowntime();
  const state = page.getFlag?.(MODULE_ID, FLAG) as DowntimeState | undefined;
  if (
    !state ||
    state.version !== 1 ||
    !Array.isArray(state.accounts) ||
    !Array.isArray(state.events) ||
    !Number.isSafeInteger(state.period) ||
    state.period < 1
  )
    throw new Error(
      "The Downtime Journal data is invalid. Ask the GM to inspect it; no data was replaced.",
    );
  validateDowntime(state);
  return structuredClone(state);
}

export function actorLedger(
  actorId: string,
  index = getIndex(),
): FoundryJournalPage | undefined {
  return boundLedger(index.accounts.find((a) => a.actorId === actorId));
}

function boundLedger(
  account?: DowntimeAccount,
): FoundryJournalPage | undefined {
  return Array.from(
    game.journal.get(account?.characterJournalId ?? "")?.pages ?? [],
  ).find((p) => p.getFlag?.(MODULE_ID, "kind") === "actorLedger");
}

function readCharacterHistory(actorId: string, page?: FoundryJournalPage) {
  const stored = page?.getFlag?.(MODULE_ID, FLAG) as DowntimeState | undefined;
  if (!stored) return;
  const history = { ...stored, activities: activityRecords(actorId) };
  validateDowntime(history);
  if (
    history.accounts.length !== 1 ||
    history.accounts[0]?.actorId !== actorId ||
    history.events.some((event) => event.actorId !== actorId) ||
    history.activities.some((record) => record.actorId !== actorId)
  )
    throw new Error(
      "Character downtime Journal contains another Actor's records.",
    );
  return history;
}

// Individual actions select their account before any history is read.
export function getDowntime(actorId?: string): DowntimeState {
  const state = getIndex();
  if (actorId !== undefined)
    state.accounts = state.accounts.filter((a) => a.actorId === actorId);
  state.events = [];
  state.activities = [];
  for (const account of state.accounts) {
    const history = readCharacterHistory(account.actorId, boundLedger(account));
    if (!history) continue;
    state.events.push(...structuredClone(history.events));
    state.activities.push(...history.activities);
  }
  return state;
}

// Preserve this public helper while sharing the HTML encoding implementation.
export const escape = (value: unknown): string => recordEscape(String(value));

export function actorLink(actorId: string, savedName?: string): string {
  const actor = game.actors.get(actorId);
  const name =
    actor?.name ??
    savedName ??
    getIndex().accounts.find((a) => a.actorId === actorId)?.name ??
    "Missing character";
  return `<a class="content-link" draggable="true" data-link data-uuid="Actor.${escape(actorId)}"><i class="fas fa-user"></i> ${escape(name)}</a> <small>(Actor.${escape(actorId)})</small>`;
}

export function ledgerHtml(
  state: DowntimeState,
  overrides: Record<string, unknown> = {},
  page = state.accounts[0] ? actorLedger(state.accounts[0].actorId) : undefined,
): string {
  const flag = (key: string) =>
    Object.hasOwn(overrides, key)
      ? overrides[key]
      : page?.getFlag?.(MODULE_ID, key);
  const guards = [
    "hustleAttempt",
    "techAttempt",
    "healingAttempt",
    "trainingAttempt",
  ].flatMap((key) => (flag(key) ? [{ kind: key, details: flag(key) }] : []));
  const recoveries = flag("techRecoveries");
  return (
    resourceTransactionsHtml(state, guards) +
    (Array.isArray(recoveries) && recoveries.length
      ? "<details><summary>TECH recovery history</summary>" +
        readableRecord(recoveries) +
        "</details>"
      : "")
  );
}

export function characterState(
  state: DowntimeState,
  actorId: string,
): DowntimeState {
  return {
    ...state,
    accounts: state.accounts.filter((a) => a.actorId === actorId),
    activities: state.activities?.filter((r) => r.actorId === actorId),
    events: state.events.filter((e) => e.actorId === actorId),
  };
}

export async function save(state: DowntimeState): Promise<void> {
  validateDowntime(state);
  // Write only changed character pages, so unrelated owners never need write access.
  for (const account of state.accounts) {
    const page = actorLedger(account.actorId, state);
    if (!page) continue;
    const data: DowntimeState = {
      version: 1,
      period: state.period,
      accounts: [account],
      events: state.events.filter((e) => e.actorId === account.actorId),
      activities: state.activities?.filter(
        (r) => r.actorId === account.actorId,
      ),
    };
    if (
      JSON.stringify({
        ...(page.getFlag?.(MODULE_ID, FLAG) as DowntimeState),
        activities: activityRecords(account.actorId),
      }) === JSON.stringify(data)
    )
      continue;
    ownedCharacter(account.actorId);
    await saveCharacterState(data, ledgerHtml(data));
  }
  await saveDirectory(state);
}

// Shared lookup data is refreshed without rewriting any character activity pages.
async function saveDirectory(state: DowntimeState): Promise<void> {
  if (game.user?.isGM) {
    // Character actions can supply a filtered state; retain all other bindings.
    const accounts = new Map(getIndex().accounts.map((a) => [a.actorId, a]));
    for (const account of state.accounts)
      accounts.set(account.actorId, account);
    const directoryAccounts = Array.from(accounts.values());
    const index = {
      version: state.version,
      period: state.period,
      accounts: directoryAccounts,
      events: [],
    };
    const directoryUpdate = {
      [`flags.${MODULE_ID}.${FLAG}`]: index,
      "text.content":
        "<details><summary>About this page</summary><p>Character Journal links and session period for Crew Tools. Each character’s records are stored in their linked Journal.</p></details>" +
        directoryAccounts
          .map(
            (a) =>
              "<p>" +
              actorLink(a.actorId, a.name) +
              " — JournalEntry." +
              escape(a.characterJournalId) +
              "</p>",
          )
          .join(""),
    };
    const page = ledgerPage()!;
    if (
      JSON.stringify(page.getFlag?.(MODULE_ID, FLAG)) !==
        JSON.stringify(index) ||
      page.text?.content !== directoryUpdate["text.content"]
    )
      await page.update(directoryUpdate);
  }
}

export async function folder(
  name: string,
  parent: string | null,
): Promise<FoundryFolder> {
  const existing = Array.from(game.folders).find(
    (f) =>
      f.type === "JournalEntry" &&
      f.name === name &&
      (f.folder?.id ?? null) === parent,
  );
  return (
    existing ??
    foundry.documents.Folder.implementation.create({ name, type: "JournalEntry", folder: parent, sorting: "a" })
  );
}

export function playerCharacter(
  actor: FoundryActor,
  excluded = excludedActorIds(),
): boolean {
  return (
    !excluded.has(actor.id) &&
    actor.type === "character" &&
    Array.from(game.users).some(
      (user) => !user.isGM && actor.testUserPermission(user, "OWNER"),
    )
  );
}

export async function ensureDowntime(
  requiredActorIds: string[] = [],
  maintenanceActorIds?: readonly string[],
): Promise<void> {
  const crew = await folder("CrewTools", null);
  const technicalFolder = await folder("CrewTools-GM", crew.id);
  let page = ledgerPage();
  if (!page) {
    const existing = Array.from(game.journal).find(
      (j) => j.getFlag?.(MODULE_ID, FLAG) === "ledger",
    );
    const data = {
      name: "Directory",
      type: "text",
      text: { content: ledgerHtml(emptyDowntime()) },
      flags: { [MODULE_ID]: { kind: "ledger", [FLAG]: emptyDowntime() } },
    };
    if (existing)
      [page] = await existing.createEmbeddedDocuments("JournalEntryPage", [
        data,
      ]);
    else {
      const journal = await foundry.documents.JournalEntry.implementation.create({
        name: "Downtime Directory",
        folder: technicalFolder.id,
        ownership: { default: 2 },
        flags: { [MODULE_ID]: { [FLAG]: "ledger" } },
        pages: [data],
      });
      page = Array.from(journal.pages)[0];
    }
  }
  // The directory is technical, but player clients still need read access for offline actions.
  const directory = Array.from(game.journal).find(
    (j) => j.getFlag?.(MODULE_ID, FLAG) === "ledger",
  )!;
  if (
    directory.name !== "Downtime Directory" ||
    directory.folder?.id !== technicalFolder.id
  )
    await directory.update({
      name: "Downtime Directory",
      folder: technicalFolder.id,
    });
  if (page?.name !== "Directory") await page!.update({ name: "Directory" });
  const state = getIndex();
  const roster = Array.from(game.actors);
  // A target's teammate assignment can live in an untargeted character's Journal.
  const excluded = excludedActorIds(roster);
  const targets = maintenanceActorIds && new Set(maintenanceActorIds);
  const candidates = targets
    ? Array.from(targets, (id) => game.actors.get(id)).filter(
        (actor): actor is FoundryActor => !!actor,
      )
    : roster;
  const required = new Set(requiredActorIds);
  const accounts = new Map(
    state.accounts.map((account) => [account.actorId, account]),
  );
  for (const actor of candidates) {
    if (actor.type !== "character" || excluded.has(actor.id)) continue;
    let account = accounts.get(actor.id);
    if (!account) {
      if (!required.has(actor.id)) continue;
      account = { actorId: actor.id, name: actor.name, characterJournalId: "" };
      accounts.set(actor.id, account);
      state.accounts.push(account);
    }
    account.name = actor.name;
    const journal = await ensureActorPayoutJournal(actor);
    account.characterJournalId = journal.id;
    const data: DowntimeState = {
      version: 1,
      period: state.period,
      accounts: [account],
      events: [],
    };
    await ensureCharacterPages(actor, data, ledgerHtml(data));
  }

  validateDowntime(state);
  // Prepare project references for TECHs, Netrunners and characters eligible to repair.
  for (const actor of candidates)
    if (
      playerCharacter(actor, excluded) &&
      (techRole(actor) || isNetrunner(actor) || techSkills(actor).length > 0)
    )
      await storageActor(actor);
  await syncUpgradeStorage(maintenanceActorIds);
  const selectedAccounts = targets
    ? Array.from(targets, (id) => accounts.get(id)).filter(
        (account): account is DowntimeAccount => !!account,
      )
    : state.accounts;
  for (const account of selectedAccounts) {
    const page = boundLedger(account);
    const history = readCharacterHistory(account.actorId, page);
    if (page && history) {
      const storedAccount = history.accounts[0]!;
      const identityChanged =
        storedAccount.name !== account.name ||
        storedAccount.characterJournalId !== account.characterJournalId;
      const text = ledgerHtml(history, {}, page);
      const balance = downtimeBalance(history, account.actorId);
      const hustle = hustleDays(history, account.actorId);
      if (
        identityChanged ||
        page.text?.content !== text ||
        page.getFlag?.(MODULE_ID, "downtimeBalance") !== balance ||
        page.getFlag?.(MODULE_ID, "hustleDays") !== hustle
      )
        await page.update({
          ...(identityChanged
            ? { [`flags.${MODULE_ID}.${FLAG}.accounts`]: [account] }
            : {}),
          "text.content": text,
          ["flags." + MODULE_ID + ".downtimeBalance"]: balance,
          ["flags." + MODULE_ID + ".hustleDays"]: hustle,
        });
    }
    const activities = activityPage(account.actorId);
    if (activities) {
      const text = activityHtml(
        history?.activities ?? activityRecords(account.actorId),
      );
      if (activities.text?.content !== text)
        await activities.update({ "text.content": text });
    }
  }
  // Publish the new bindings after the selected ledgers have been validated and refreshed.
  await saveDirectory({ ...state, accounts: selectedAccounts });
}

export function ownedCharacter(actorId: string): FoundryActor {
  const actor = Array.from(game.actors).find((a) => a.id === actorId);
  if (
    !actor ||
    isActorExcluded(actorId) ||
    actor.type !== "character" ||
    !game.user ||
    (!game.user.isGM && !actor.testUserPermission(game.user, "OWNER"))
  )
    throw new Error("Choose an owned character to spend its downtime.");
  return actor;
}
