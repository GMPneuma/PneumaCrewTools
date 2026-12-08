import test from "node:test";
import assert from "node:assert/strict";
import { journalWorld } from "./journal-world.mjs";
import { loadTransactionModule } from "./transaction-world.mjs";

const moduleId = "pneuma-crewtools";

function fixture(ids) {
  const gm = { id: "gm", isGM: true, active: true };
  const player = { id: "player", isGM: false, active: true };
  const metrics = { exclusionReads: 0 };
  const game = {
    user: gm,
    users: [gm, player],
    actors: ids.map((id) => ({
      id,
      name: id,
      type: "character",
      items: [],
      testUserPermission: (user) => user.id === player.id,
    })),
    settings: {
      get(_namespace, key) {
        if (key === "excludedActorIds") metrics.exclusionReads++;
        return [];
      },
    },
  };
  const documents = journalWorld(game);
  const store = loadTransactionModule("downtime-store", game, {}, documents);
  return { game, store, metrics };
}

for (const rename of [false, true]) {
  test(`targeted maintenance preserves unrelated history${rename ? " while renaming a character" : " during a refresh"}`, async () => {
    const { game, store } = fixture(["solo", "fixer"]);
    await store.ensureDowntime(["solo", "fixer"]);
    const solo = game.actors.get("solo");
    const ledger = store.actorLedger(solo.id);
    const award = {
      id: "award",
      payoutId: "payout",
      actorId: solo.id,
      kind: "award",
      days: 3,
      period: 1,
      date: "2045-01-01",
      reason: "Gig",
    };
    await ledger.update({
      [`flags.${moduleId}.downtime.events`]: [award],
      [`flags.${moduleId}.downtimeBalance`]: 0,
      "text.content": "Outdated presentation",
    });
    const unrelated = store.actorLedger("fixer");
    await unrelated.update({ [`flags.${moduleId}.downtime.events`]: [{}] });
    const otherAccount = store
      .getIndex()
      .accounts.find((row) => row.actorId === "fixer");
    const otherProjects = game.journal
      .get(otherAccount.characterJournalId)
      .pages.find(
        (page) => page.getFlag(moduleId, "recordKey") === "activities",
      );
    const historyReads = [];
    for (const [page, historyKey] of [
      [unrelated, "downtime"],
      [otherProjects, "activities"],
    ]) {
      const read = page.getFlag.bind(page);
      page.getFlag = (namespace, key) => {
        if (namespace === moduleId && key === historyKey)
          historyReads.push(key);
        return read(namespace, key);
      };
    }
    if (rename) solo.name = "New Solo Name";

    await store.ensureDowntime([], [solo.id]);

    assert.deepEqual(historyReads, []);
    assert.deepEqual(unrelated.getFlag(moduleId, "downtime").events, [{}]);
    assert.deepEqual(ledger.getFlag(moduleId, "downtime").events, [award]);
    assert.equal(ledger.getFlag(moduleId, "downtimeBalance"), 3);
    assert.notEqual(ledger.text.content, "Outdated presentation");
    const account = store
      .getIndex()
      .accounts.find((row) => row.actorId === solo.id);
    assert.equal(account.name, solo.name);
    assert.equal(
      ledger.getFlag(moduleId, "downtime").accounts[0].name,
      solo.name,
    );
    assert.ok(
      game.journal.get(account.characterJournalId).name.endsWith(solo.name),
    );
  });
}

test("targeted maintenance still detects invalid history on the requested character", async () => {
  const { store } = fixture(["solo"]);
  await store.ensureDowntime(["solo"]);
  await store
    .actorLedger("solo")
    .update({ [`flags.${moduleId}.downtime.events`]: [{}] });
  await assert.rejects(
    store.ensureDowntime([], ["solo"]),
    /invalid downtime history/i,
  );
});

test("retry finishes a rename after a character ledger write fails", async () => {
  const { game, store } = fixture(["solo"]);
  await store.ensureDowntime(["solo"]);
  const ledger = store.actorLedger("solo");
  const originalUpdate = ledger.update.bind(ledger);
  const originalAccount = store.getIndex().accounts[0];
  game.actors.get("solo").name = "New Solo Name";
  ledger.update = async () => {
    throw Error("Interrupted ledger write");
  };
  await assert.rejects(
    store.ensureDowntime([], ["solo"]),
    /Interrupted ledger write/,
  );
  assert.equal(store.getIndex().accounts[0].name, originalAccount.name);
  ledger.update = originalUpdate;
  await store.ensureDowntime([], ["solo"]);
  assert.equal(store.getIndex().accounts[0].name, "New Solo Name");
  assert.equal(
    ledger.getFlag(moduleId, "downtime").accounts[0].name,
    "New Solo Name",
  );
});

for (const targeted of [true, false]) {
  test(`${targeted ? "targeted" : "full"} maintenance builds one exclusion snapshot and respects another character's teammates`, async () => {
    const { game, store, metrics } = fixture([
      "exec",
      "teammate",
      ...Array.from({ length: 20 }, (_, i) => `extra-${i}`),
    ]);
    await store.ensureDowntime(["exec"]);
    const execAccount = store
      .getIndex()
      .accounts.find((row) => row.actorId === "exec");
    const execJournal = game.journal.get(execAccount.characterJournalId);
    await execJournal.createEmbeddedDocuments("JournalEntryPage", [
      {
        name: "Teammates",
        type: "text",
        flags: {
          [moduleId]: {
            recordKey: "teammates",
            data: { slots: [{ actorId: "teammate" }] },
          },
        },
      },
    ]);
    metrics.exclusionReads = 0;
    await store.ensureDowntime(
      ["teammate"],
      targeted ? ["teammate"] : undefined,
    );
    assert.equal(
      store.getIndex().accounts.some((row) => row.actorId === "teammate"),
      false,
    );
    assert.equal(metrics.exclusionReads, 1);
  });
}
