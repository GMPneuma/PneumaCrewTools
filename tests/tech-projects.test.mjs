import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runInFoundryContext } from "./support/foundry-v13.mjs";
import ts from "typescript";

function fixture() {
  let id = 0,
    rollTotal = 25,
    rollCount = 0,
    attempt = null,
    failSave = false;
  const settings = new Map([
    ["techCraftingMonthDays", 28],
    ["techMultipleWithoutWorkshop", false],
  ]);
  const registered = new Map(),
    uuids = new Map(),
    messages = [];
  const gm = { id: "gm", isGM: true, active: true },
    player = { id: "player", isGM: false, active: true };
  const game = {
    user: gm,
    users: [gm, player],
    actors: [],
    folders: [],
    settings: {
      get: (_ns, k) => settings.get(k),
      register: (_ns, k, v) => registered.set(k, v),
      registerMenu: (_ns, k, v) => registered.set(k, v),
      set: async (_ns, k, v) => settings.set(k, v),
    },
  };
  const makeItem = (data, parent) => {
    const raw = structuredClone(data);
    raw._id ??= "i" + ++id;
    const item = {
      id: raw._id,
      name: raw.name,
      type: raw.type,
      system: raw.system ?? {},
      img: raw.img,
      getFlag: (ns, key) => raw.flags?.[ns]?.[key],
      parent,
      documentName: "Item",
      uuid: parent
        ? "Actor." + parent.id + ".Item." + raw._id
        : "Item." + raw._id,
      toObject: () => structuredClone(raw),
      toCompendium: () => structuredClone(raw),
      testUserPermission: (u) => u.isGM || u.id === "player",
      update: async (update) => {
        for (const [key, value] of Object.entries(update)) {
          let node = item;
          const parts = key.split(".");
          for (const part of parts.slice(0, -1)) node = node[part] ??= {};
          node[parts.at(-1)] = value;
        }
        raw.name = item.name;
        raw.system = item.system;
      },
    };
    uuids.set(item.uuid, item);
    return item;
  };
  const makeActor = (data) => {
    const actor = {
      ...data,
      id: data.id ?? "a" + ++id,
      documentName: "Actor",
      items: [],
      getFlag: (ns, k) => data.flags?.[ns]?.[k],
      testUserPermission: (u) => u.isGM || u.id === "player",
      createEmbeddedDocuments: async (_type, rows) =>
        rows.map((d) => {
          const i = makeItem(d, actor);
          actor.items.push(i);
          return i;
        }),
      deleteEmbeddedDocuments: async (_type, ids) => {
        for (const i of actor.items.filter((i) => ids.includes(i.id)))
          uuids.delete(i.uuid);
        actor.items = actor.items.filter((i) => !ids.includes(i.id));
      },
    };
    game.actors.push(actor);
    return actor;
  };
  const actor = makeActor({ id: "hero", name: "Tech", type: "character" });
  actor.items.push({
    id: "role",
    name: "Tech",
    type: "role",
    system: {
      rank: 4,
      mainRoleAbility: "Maker",
      abilities: [
        { name: "Fabrication Expertise", rank: 3 },
        { name: "Upgrade Expertise", rank: 2 },
        { name: "Invention Expertise", rank: 1 },
      ],
    },
  });
  let addedMods = [];
  actor.items.push({
    id: "skill",
    name: "Basic Tech",
    type: "skill",
    system: { stat: "tech", level: 6 },
    createRoll: (type, a) => {
      assert.equal(type, "skill");
      assert.equal(a.id, "hero");
      return {
        addMod: (m) => {
          addedMods = m;
        },
        handleRollDialog: async () => true,
        roll: async () => {
          rollCount++;
        },
        get resultTotal() {
          return rollTotal;
        },
      };
    },
  });
  const globals = {
    FormApplication: class {},
    game,
    console,
    structuredClone,
    fromUuid: async (u) => uuids.get(u),
    foundry: { utils: { randomID: () => ("id" + ++id).padEnd(16, "x") } },
    Actor: { create: async (d, options) => makeActor({...d, id:options?.keepId ? d._id : undefined}) },
    Item: {
      deleteDocuments: async (ids) => {
        for (const [uuid, i] of uuids)
          if (ids.includes(i.id)) uuids.delete(uuid);
      },
    },
    Folder: {
      create: async (d, options) => {
        const f = {
          ...d,
          id: options?.keepId ? d._id : "f" + ++id,
          folder: game.folders.find((f) => f.id === d.folder) ?? null,
        };
        game.folders.push(f);
        return f;
      },
    },
    ChatMessage: { create: async (d) => messages.push(d) },
  };
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const exports = {};
    cache.set(name, exports);
    const code = ts.transpileModule(
      fs.readFileSync("src/" + name + ".ts", "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText;
    runInFoundryContext(code, {
      ...globals,
      exports,
      require: (p) => load(p.slice(2)),
    });
    return exports;
  }
  const model = load("downtime-model"),
    tech = load("tech-project-model"),
    service = load("tech-projects");
  let state = {
    version: 1,
    period: 1,
    accounts: [{ actorId: "hero", name: "Tech", characterJournalId: "j" }],
    events: [
      {
        id: "award",
        actorId: "hero",
        kind: "award",
        days: 100,
        period: 1,
        date: "2078-01-01",
        reason: "Gig",
        payoutId: "p",
      },
    ],
  };
  async function run(
    kind,
    input,
    projectId,
    slots = 1,
    workshop = false,
    serverRoom = false,
  ) {
    if (attempt) throw Error("GM review required");
    const event = {
      id: "e" + ++id,
      actorId: "hero",
      kind,
      days: ["techDay", "techWorkshop"].includes(kind) ? 1 : 0,
      period: state.period,
      date: "2078-01-01",
      reason: kind,
      projectId,
      requestId: "r" + id,
    };
    await service.processTechRequest({
      state: structuredClone(state),
      event,
      actor,
      input,
      requester: player,
      slots,
      workshop,
      serverRoom,
      save: async (s) => {
        if (failSave) throw Error("save failed");
        model.validateDowntime(s);
        state = structuredClone(s);
      },
      attempt: async (d) => {
        attempt = d;
      },
    });
    return event.id;
  }
  const invention = (category = "expensive", price = 500, slot = 0) => ({
    mode: "invention",
    slot,
    name: "New widget",
    description: "A useful <widget>",
    category,
    price,
    skillId: "skill",
  });
  return {
    game,
    actor,
    gm,
    player,
    settings,
    registered,
    model,
    tech,
    service,
    run,
    invention,
    makeActor,
    makeItem,
    uuids,
    messages,
    state: () => state,
    projects: () => tech.techProjects(state, "hero"),
    attempt: () => attempt,
    rolls: () => rollCount,
    mods: () => addedMods,
    roll: (n) => {
      rollTotal = n;
    },
    fail: () => {
      failSave = true;
    },
  };
}
test("TECH costs enforce Premium+, 28-day default month and Super Luxury ceiling", () => {
  const f = fixture();
  for (const [c, p, d, dv] of [
    ["premium", 100, 1, 17],
    ["expensive", 500, 7, 21],
    ["veryExpensive", 1000, 14, 24],
    ["luxury", 5000, 28, 29],
    ["superLuxury", 10000, 28, 29],
    ["superLuxury", 10001, 56, 29],
  ])
    assert.deepEqual(
      JSON.parse(JSON.stringify(f.tech.projectSchedule(c, p, 28))),
      { required: d, dv, monthDays: 28 },
    );
  assert.equal(f.tech.projectSchedule("superLuxury", 25000, 30).required, 90);
  assert.throws(() => f.tech.projectSchedule("costly", 50, 28), /Premium/);
  assert.throws(() => f.tech.projectSchedule("luxury", 5000, 0), /28–31/);
  f.service.registerTechSettings();
  assert.equal(f.registered.get("techCraftingMonthDays").default, 28);
  assert.equal(f.registered.get("techMultipleWithoutWorkshop").default, false);
  assert.equal(f.service.techSlotLimit(false), 1);
  assert.equal(f.service.techSlotLimit(true), 2);
  f.settings.set("techMultipleWithoutWorkshop", true);
  assert.equal(f.service.techSlotLimit(false), 3);
});
test("TECH slots reject non-Tech, occupied and locked slots and retain start duration", async () => {
  const f = fixture();
  await assert.rejects(
    f.run("techStart", f.invention("luxury", 5000, 1)),
    /enabled/,
  );
  const id = await f.run("techStart", f.invention("luxury", 5000));
  f.settings.set("techCraftingMonthDays", 30);
  assert.equal(f.projects()[0].required, 28);
  await assert.rejects(f.run("techStart", f.invention()), /occupied/);
  await f.run("techStart", f.invention("premium", 100, 1), undefined, 3);
  assert.equal(f.projects().filter((p) => p.active).length, 2);
  await assert.rejects(
    f.run("techDay", undefined, f.projects()[1].id, 1),
    /Workshop/,
  );
  f.actor.items = f.actor.items.filter((i) => i.type !== "role");
  await assert.rejects(f.run("techDay", undefined, id), /TECH role/);
});
test("successful early check completes only at full days and creates one invention", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention());
  await assert.rejects(f.run("techRoll", undefined, id), /half/);
  for (let n = 0; n < 3; n++) await f.run("techDay", undefined, id);
  await f.run("techRoll", undefined, id);
  assert.equal(f.mods()[0].value, 1);
  assert.equal(f.projects()[0].success, true);
  assert.equal(f.projects()[0].active, true);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 0);
  for (let n = 0; n < 4; n++) await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].active, false);
  const item = f.actor.items.find((i) => i.type === "gear");
  assert.equal(item.name, "New widget");
  assert.match(item.system.description.value, /&lt;widget&gt;/);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 93);
  await assert.rejects(f.run("techDay", undefined, id), /Active TECH/);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
});
test("failed 5 of 7 day project loses 3 progress days without refund", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention());
  for (let n = 0; n < 5; n++) await f.run("techDay", undefined, id);
  f.roll(21);
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].progress, 2);
  assert.equal(f.projects()[0].burned, 3);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 95);
  await assert.rejects(f.run("techRoll", undefined, id), /half/);
  for (let n = 0; n < 3; n++) await f.run("techDay", undefined, id);
  f.roll(22);
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].active, true);
  for (let n = 0; n < 2; n++) await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].active, false);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 90);
});
test("Premium permits zero-day initial check per floor rule, then needs one allocated day", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention("premium", 100));
  f.roll(17);
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].burned, 0);
  f.roll(18);
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].active, true);
  await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].active, false);
});
test("compendium fabrication copies one item, preserves original and uses source price over request price", async () => {
  const f = fixture();
  await f.service.storageActor(f.actor);
  f.gm.active = false;
  f.game.user = f.player;
  const item = f.makeItem(
    {
      name: "Pistol",
      type: "weapon",
      system: { price: { market: 500 }, amount: 10, damage: "2d6" },
    },
    undefined,
  );
  asCompendium(f, item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "fabricate",
    sourceUuid: item.uuid,
  });
  assert.equal(f.projects()[0].required, 7);
  for (let n = 0; n < 7; n++) await f.run("techDay", undefined, id);
  await f.run("techRoll", undefined, id);
  assert.equal(f.uuids.has(item.uuid), true);
  const made = f.actor.items.find((i) => i.type === "weapon");
  assert.equal(made.system.amount, 1);
  assert.equal(made.system.damage, "2d6");
});
test("upgrade retains original offline and removes its reference on completion", async () => {
  const f = fixture();
  await f.service.storageActor(f.actor);
  f.gm.active = false;
  f.game.user = f.player;
  const actorCount = f.game.actors.length;
  const item = f.makeItem(
    {
      name: "Pistol",
      type: "weapon",
      system: {
        price: { market: 100 },
        amount: 1,
        damage: "2d6",
        description: { value: "Original" },
      },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "upgrade",
    sourceUuid: item.uuid,
    description: "Improved grip",
  });
  assert.equal(
    f.actor.items.some((i) => i.id === item.id),
    true,
  );
  assert.equal(item.name, "Pistol (being upgraded)");
  assert.equal(f.game.actors.length, actorCount);
  const p = f.projects()[0],
    storage = f.game.actors.find((a) => a.id === p.storageActorId);
  assert.equal(storage.items.length, 1);
  assert.equal(storage.items[0].type, "gear");
  assert.equal(storage.items[0].system.price.market, 0);
  assert.equal(storage.ownership.player, 3);
  assert.equal(
    f.game.folders.find((x) => x.id === storage.folder).name,
    "CrewTools",
  );
  await f.run("techRoll", undefined, id);
  await f.run("techDay", undefined, id);
  assert.equal(storage.items.length, 0);
  const done = f.actor.items.find((i) => i.type === "weapon");
  assert.equal(done, item);
  assert.equal(done.name, "Pistol");
  assert.equal(done.system.damage, "2d6");
  assert.match(done.system.description.value, /Improved grip/);
  assert.equal(f.attempt(), null);
});
test("upgrade splits a stack and cancellation restores the original name", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Gadget",
      type: "gear",
      system: {
        price: { market: 100 },
        amount: 3,
        description: { value: "Original" },
      },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "upgrade",
    sourceUuid: item.uuid,
    description: "pending changes",
  });
  assert.equal(item.system.amount, 1);
  assert.equal(item.name, "Gadget (being upgraded)");
  assert.equal(f.actor.items.find((i) => i.name === "Gadget").system.amount, 2);
  await f.run("techCancel", undefined, id);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 2);
  assert.equal(
    f.actor.items
      .filter((i) => i.type === "gear")
      .reduce((n, i) => n + i.system.amount, 0),
    3,
  );
  assert.equal(f.projects()[0].active, false);
  assert.equal(item.name, "Gadget");
  assert.equal(item.system.description.value, "Original");
});
test("installed items and their children retain UUIDs through upgrades and repairs", async () => {
  for (const mode of ["upgrade", "repair"]) {
    const f = fixture();
    const item = f.makeItem(
      {
        name: "Deck",
        type: "cyberdeck",
        system: {
          price: { market: 100 },
          amount: 1,
          isInstalled: true,
          installedItems: { list: ["child"], usedSlots: 1 },
          description: { value: "Original" },
        },
      },
      f.actor,
    );
    const child = f.makeItem(
      {
        _id: "child",
        name: "Program",
        type: "program",
        system: { isInstalled: true },
      },
      f.actor,
    );
    item.recursiveGetAllInstalledItems = () => [child];
    item.toCompendium = () => {
      throw Error("Installed items must not be exported");
    };
    item.uninstall = () => {
      throw Error("Installed items must not be uninstalled");
    };
    f.actor.items.push(item, child);
    const originalUuid = item.uuid;
    const id = await f.run("techStart", {
      ...f.invention("premium", 100),
      mode,
      sourceUuid: item.uuid,
    });
    assert.equal(
      item.name,
      `Deck (being ${mode === "upgrade" ? "upgraded" : "repaired"})`,
    );
    const storage = f.game.actors.find(
      (a) => a.id === f.projects()[0].storageActorId,
    );
    const reference = storage.items[0];
    assert.equal(reference.type, "gear");
    assert.equal(reference.system.installedItems, undefined);
    assert.equal(reference.system.isInstalled, undefined);
    assert.equal(
      reference.getFlag("pneuma-crewtools", "techProjectReference").sourceUuid,
      originalUuid,
    );
    await item.update({
      "system.description.value": "Changed during project",
      "system.custom": 7,
    });
    await f.run("techRoll", undefined, id);
    await f.run("techDay", undefined, id);
    assert.equal(item.uuid, originalUuid);
    assert.equal(f.uuids.get(originalUuid), item);
    assert.equal(item.name, "Deck");
    assert.equal(item.system.custom, 7);
    assert.match(item.system.description.value, /Changed during project/);
    assert.equal(
      item.system.description.value.includes("TECH upgrade notes"),
      mode === "upgrade",
    );
    assert.deepEqual(item.system.installedItems.list, ["child"]);
    assert.equal(f.uuids.get(child.uuid), child);
    assert.equal(storage.items.length, 0);
    assert.equal(f.actor.items.filter((i) => i.type === "cyberdeck").length, 1);
  }
});

test("unavailable project containers fail before marking an original", async () => {
  for (const missing of [false, true]) {
    const f = fixture();
    if (!missing) {
      const storage = await f.service.storageActor(f.actor);
      storage.testUserPermission = () => false;
    }
    f.gm.active = false;
    f.game.user = f.player;
    const item = f.makeItem(
      {
        name: "Gear",
        type: "gear",
        system: { amount: 1, price: { market: 100 } },
      },
      f.actor,
    );
    f.actor.items.push(item);
    await assert.rejects(
      f.run("techStart", {
        ...f.invention(),
        mode: "upgrade",
        sourceUuid: item.uuid,
      }),
      missing ? /GM must connect/ : /permission.*container/,
    );
    assert.equal(item.name, "Gear");
    assert.equal(f.projects().length, 0);
    assert.equal(f.attempt(), null);
  }
});

test("lost container permissions prevent partial completion and allow a clean retry", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Gear",
      type: "gear",
      system: { amount: 1, price: { market: 100 } },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "upgrade",
    sourceUuid: item.uuid,
  });
  await f.run("techRoll", undefined, id);
  const storage = f.game.actors[1];
  storage.testUserPermission = () => false;
  await assert.rejects(
    f.run("techDay", undefined, id),
    /permission.*container/,
  );
  assert.equal(item.name, "Gear (being upgraded)");
  assert.equal(item.system.description, undefined);
  assert.equal(f.projects()[0].progress, 0);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 100);
  assert.equal(f.attempt(), null);
  storage.testUserPermission = () => true;
  await f.run("techDay", undefined, id);
  assert.equal(item.name, "Gear");
  assert.equal(storage.items.length, 0);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 99);
});

test("installed stacks require a native split before any inventory mutation", async () => {
  for (const system of [
    { isInstalled: true },
    { installedItems: { list: ["child"] } },
  ]) {
    const f = fixture();
    const item = f.makeItem(
      {
        name: "Stack",
        type: "gear",
        system: {
          amount: 3,
          price: { market: 100 },
          ...system,
        },
      },
      f.actor,
    );
    f.actor.items.push(item);
    await assert.rejects(
      f.run("techStart", {
        ...f.invention(),
        mode: "upgrade",
        sourceUuid: item.uuid,
      }),
      /Split this stack/,
    );
    assert.equal(item.name, "Stack");
    assert.equal(item.system.amount, 3);
    assert.equal(f.projects().length, 0);
    assert.equal(f.game.actors.length, 1);
    assert.equal(f.attempt(), null);
  }
});

test("an original cannot have overlapping upgrade and repair projects", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Gear",
      type: "gear",
      system: { amount: 1, price: { market: 100 } },
    },
    f.actor,
  );
  f.actor.items.push(item);
  await f.run(
    "techStart",
    { ...f.invention(), mode: "upgrade", sourceUuid: item.uuid },
    undefined,
    3,
  );
  for (const mode of ["upgrade", "repair"])
    await assert.rejects(
      f.run(
        "techStart",
        { ...f.invention("premium", 100, 1), mode, sourceUuid: item.uuid },
        undefined,
        3,
      ),
      /already has an active project/,
    );
  assert.equal(f.projects().length, 1);
  assert.equal(f.attempt(), null);
});

test("cancellation restores names after losing the TECH role and preserves deliberate renames", async () => {
  for (const rename of [false, true]) {
    const f = fixture();
    const item = f.makeItem(
      {
        name: "Gear",
        type: "gear",
        system: {
          price: { market: 100 },
          amount: 1,
          description: { value: "Unchanged" },
        },
      },
      f.actor,
    );
    f.actor.items.push(item);
    const id = await f.run("techStart", {
      ...f.invention(),
      mode: "upgrade",
      sourceUuid: item.uuid,
    });
    if (rename) await item.update({ name: "Custom name" });
    f.actor.items = f.actor.items.filter((i) => i.type !== "role");
    await f.run("techCancel", undefined, id);
    assert.equal(item.name, rename ? "Custom name" : "Gear");
    assert.equal(item.system.description.value, "Unchanged");
    assert.equal(f.projects()[0].active, false);
    assert.equal(f.game.actors[1].items.length, 0);
  }
});

test("missing references do not recreate originals and mismatched references cannot delete unrelated items", async () => {
  for (const tampered of [false, true]) {
    const f = fixture();
    const item = f.makeItem(
      {
        name: "Gear",
        type: "gear",
        system: { amount: 1, price: { market: 100 } },
      },
      f.actor,
    );
    f.actor.items.push(item);
    const id = await f.run("techStart", {
      ...f.invention("premium", 100),
      mode: "upgrade",
      sourceUuid: item.uuid,
    });
    const storage = f.game.actors[1];
    if (tampered) storage.items[0].getFlag = () => ({ projectId: "unrelated" });
    else await storage.deleteEmbeddedDocuments("Item", [storage.items[0].id]);
    if (tampered) {
      await f.run("techRoll", undefined, id);
      await assert.rejects(
        f.run("techDay", undefined, id),
        /reference does not match/,
      );
      assert.equal(storage.items.length, 1);
      assert.equal(item.name, "Gear (being upgraded)");
      assert.equal(f.attempt(), null);
      await f.run("techCancel", undefined, id);
      assert.equal(f.projects()[0].active, false);
      assert.equal(storage.items.length, 1);
      assert.equal(item.name, "Gear");
    } else {
      await f.run("techCancel", undefined, id);
      assert.equal(item.name, "Gear");
      assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
    }
  }
});

test("deleted upgrade and repair originals can be cancelled without recreating items or refunding days", async () => {
  for (const mode of ["upgrade", "repair"]) {
    for (const referenceState of [
      "matching",
      "missing",
      "mismatched",
      "unflagged",
      "wrong-source",
      "denied",
    ]) {
      const f = fixture();
      const item = f.makeItem(
        {
          name: "Gear",
          type: "gear",
          system: { amount: 1, price: { market: 500 } },
        },
        f.actor,
      );
      f.actor.items.push(item);
      const id = await f.run("techStart", {
        ...f.invention(),
        mode,
        sourceUuid: item.uuid,
      });
      await f.run("techDay", undefined, id);
      const storage = f.game.actors[1];
      await f.actor.deleteEmbeddedDocuments("Item", [item.id]);
      if (referenceState === "missing")
        await storage.deleteEmbeddedDocuments("Item", [storage.items[0].id]);
      if (referenceState === "mismatched")
        storage.items[0].getFlag = () => ({ projectId: "unrelated" });
      if (referenceState === "unflagged")
        storage.items[0].getFlag = () => undefined;
      if (referenceState === "wrong-source")
        storage.items[0].getFlag = () => ({
          projectId: id,
          sourceUuid: "Item.other",
        });
      if (referenceState === "denied") storage.testUserPermission = () => false;
      if (referenceState === "denied") {
        await assert.rejects(
          f.run("techCancel", undefined, id),
          /reference does not match|permission.*container/,
        );
        assert.equal(f.projects()[0].active, true);
        assert.equal(storage.items.length, 1);
      } else {
        await f.run("techCancel", undefined, id);
        assert.equal(f.projects()[0].active, false);
        assert.equal(f.projects()[0].progress, 1);
        const retained = ["mismatched", "unflagged", "wrong-source"].includes(
          referenceState,
        );
        assert.equal(storage.items.length, retained ? 1 : 0);
        if (retained)
          assert.match(
            f.state().events.at(-1).reason,
            /mismatched project reference left untouched for GM review: Actor\./,
          );
        assert.equal(
          f.actor.items.some((i) => i.type === "gear"),
          false,
        );
      }
      assert.equal(f.attempt(), null);
    }
  }
});

test("interrupted project start keeps original and stack recovery details and blocks retries", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Stack",
      type: "gear",
      system: { amount: 3, price: { market: 100 } },
    },
    f.actor,
  );
  f.actor.items.push(item);
  f.fail();
  const input = { ...f.invention(), mode: "upgrade", sourceUuid: item.uuid };
  await assert.rejects(f.run("techStart", input), /save failed/);
  assert.equal(f.uuids.get(item.uuid), item);
  assert.equal(item.name, "Stack (being upgraded)");
  assert.equal(
    f.actor.items
      .filter((i) => i.type === "gear")
      .reduce((n, i) => n + i.system.amount, 0),
    3,
  );
  assert.equal(f.attempt().originalName, "Stack");
  assert.equal(f.attempt().originalAmount, 3);
  assert.ok(f.attempt().remainderItemId);
  await assert.rejects(f.run("techStart", input), /GM review/);
  assert.equal(f.game.actors[1].items.length, 1);
});

test("interrupted completion retains original and guard instead of delivering a duplicate", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Gear",
      type: "gear",
      system: { amount: 1, price: { market: 100 } },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "upgrade",
    sourceUuid: item.uuid,
  });
  await f.run("techRoll", undefined, id);
  f.fail();
  await assert.rejects(f.run("techDay", undefined, id), /save failed/);
  assert.equal(item.name, "Gear");
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
  assert.equal(f.attempt().sourceUuid, item.uuid);
  assert.equal(f.attempt().action, "Complete inventory project");
  await assert.rejects(f.run("techDay", undefined, id), /GM review/);
  assert.equal(
    item.system.description.value.match(/TECH upgrade notes/g).length,
    1,
  );
});

test("failed Item delivery save leaves an auditable guard and prevents repeat delivery", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention("premium", 100));
  await f.run("techRoll", undefined, id);
  f.fail();
  await assert.rejects(f.run("techDay", undefined, id), /save failed/);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
  assert.equal(f.attempt().action, "Deliver project item");
  await assert.rejects(f.run("techDay", undefined, id), /GM review/);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
});
test("unauthorized sources, compendium upgrades and sub-Premium items are rejected", async () => {
  const f = fixture();
  const item = f.makeItem({
    name: "Item",
    type: "gear",
    system: { price: { market: 100 } },
  });
  item.testUserPermission = () => false;
  await assert.rejects(
    f.run("techStart", {
      ...f.invention(),
      mode: "upgrade",
      sourceUuid: item.uuid,
    }),
    /permission/,
  );
  item.testUserPermission = () => true;
  item.pack = "pack";
  await assert.rejects(
    f.run("techStart", {
      ...f.invention(),
      mode: "upgrade",
      sourceUuid: item.uuid,
    }),
    /selected character’s inventory/,
  );
  asCompendium(f, item);
  item.system.price.market = 50;
  await assert.rejects(
    f.run("techStart", {
      ...f.invention(),
      mode: "fabricate",
      sourceUuid: item.uuid,
    }),
    /Premium/,
  );
});

test("TECH roll cancellation preserves project progress and a confirmed native dialog includes modifiers", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention("premium", 100));
  const before = JSON.stringify(f.state());
  let accepted = false,
    total = 0;
  f.actor.items.find((i) => i.id === "skill").createRoll = () => ({
    addMod: (mods) => {
      total = mods[0].value;
    },
    handleRollDialog: async (_event, actor, item) => {
      assert.equal(actor, f.actor);
      assert.equal(item.id, "skill");
      total += 20;
      return accepted;
    },
    roll: async () => {
      assert.equal(accepted, true);
    },
    get resultTotal() {
      return total;
    },
  });
  await f.run("techRoll", undefined, id);
  assert.equal(JSON.stringify(f.state()), before);
  accepted = true;
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].success, true);
});

test("failed TECH check card shows outcome and burned days without internal Actor IDs", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention("premium", 100));
  f.roll(8);
  await f.run("techRoll", undefined, id);
  const card = f.messages.at(-1).content;
  assert.match(card, /crewtools-roll-card/);
  assert.match(card, /FAILURE/);
  assert.match(card, /vs DV 17/);
  assert.match(card, /0 days of progress lost/);
  assert.doesNotMatch(card, /Actor\./);
});

test("offline non-TECH repairs retain the original and restore native armor", async () => {
  const f = fixture();
  await f.service.storageActor(f.actor);
  f.gm.active = false;
  f.game.user = f.player;
  f.actor.items = f.actor.items.filter((i) => i.type !== "role");
  const item = f.makeItem(
    {
      name: "Light Armorjack",
      type: "armor",
      system: {
        price: { market: 100 },
        amount: 1,
        isBodyLocation: true,
        bodyLocation: { sp: 11, ablation: 5 },
      },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const input = {
    ...f.invention("premium", 100),
    mode: "repair",
    sourceUuid: item.uuid,
  };
  const id = await f.run("techStart", input);
  await assert.rejects(
    f.run("techStart", { ...input, slot: 1 }, undefined, 3),
    /slot/,
  );
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].success, true);
  assert.equal(f.mods().length, 0);
  await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].active, false);
  assert.equal(item.system.bodyLocation.ablation, 0);
  assert.equal(item.system.bodyLocation.sp, 11);
  assert.equal(f.actor.items.filter((i) => i.type === "armor").length, 1);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 99);
  assert.match(f.messages.at(-1).content, /Repair Gear/);
});
test("armor overrides use actual price category, honor TECH-only, and snapshot duration", async () => {
  for (const techOnly of [false, true]) {
    const f = fixture();
    f.actor.items = f.actor.items.filter((i) => i.type !== "role");
    f.settings.set("armorRepairTimes", {
      enabled: true,
      techOnly,
      days: { expensive: 2 },
    });
    const item = f.makeItem(
      {
        name: "Special Kevlar",
        type: "armor",
        system: { price: { market: 500 }, amount: 1 },
      },
      f.actor,
    );
    f.actor.items.push(item);
    await f.run("techStart", {
      ...f.invention(),
      mode: "repair",
      sourceUuid: item.uuid,
    });
    assert.equal(f.projects()[0].required, techOnly ? 7 : 2);
    f.settings.set("armorRepairTimes", {
      enabled: false,
      techOnly: false,
      days: { expensive: 9 },
    });
    f.model.validateDowntime(f.state());
    assert.equal(f.projects()[0].required, techOnly ? 7 : 2);
  }
  const f = fixture();
  f.settings.set("armorRepairTimes", {
    enabled: true,
    techOnly: true,
    days: { premium: 3 },
  });
  const armor = f.makeItem(
    { name: "Armor", type: "armor", system: { price: { market: 100 } } },
    f.actor,
  );
  f.actor.items.push(armor);
  await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "repair",
    sourceUuid: armor.uuid,
  });
  assert.equal(f.projects()[0].required, 3);
});
test("repair cancellation preserves damage; missing original prevents completion", async () => {
  const f = fixture();
  const item = f.makeItem(
    {
      name: "Armor",
      type: "armor",
      system: {
        price: { market: 100 },
        isHeadLocation: true,
        headLocation: { ablation: 4 },
      },
    },
    f.actor,
  );
  f.actor.items.push(item);
  const input = {
    ...f.invention("premium", 100),
    mode: "repair",
    sourceUuid: item.uuid,
  };
  let id = await f.run("techStart", input);
  await f.run("techCancel", undefined, id);
  assert.equal(item.system.headLocation.ablation, 4);
  id = await f.run("techStart", input);
  await f.run("techRoll", undefined, id);
  f.uuids.delete(item.uuid);
  await assert.rejects(f.run("techDay", undefined, id), /missing/);
  assert.equal(f.projects().find((p) => p.id === id).progress, 0);
});
test("Workshop I advances two projects for one day; II advances three; completion remains explicit", async () => {
  for (const slots of [2, 3]) {
    const f = fixture();
    assert.equal(f.service.techSlotLimit(slots === 2 ? 1 : 2), slots);
    const ids = [];
    for (let slot = 0; slot < slots; slot++) {
      const id = await f.run(
        "techStart",
        f.invention("premium", 100, slot),
        undefined,
        slots,
      );
      ids.push(id);
      await f.run("techRoll", undefined, id, slots);
    }
    await assert.rejects(
      f.run("techDay", undefined, ids[0], slots, true),
      /all projects/,
    );
    await f.run("techWorkshop", undefined, undefined, slots, true);
    assert.equal(f.model.downtimeBalance(f.state(), "hero"), 99);
    assert.ok(f.projects().every((p) => p.progress === 1 && p.active));
    await assert.rejects(
      f.run("techWorkshop", undefined, undefined, slots, true),
      /No projects/,
    );
    for (const id of ids) await f.run("techFinish", undefined, id, slots, true);
    assert.ok(f.projects().every((p) => !p.active));
    assert.equal(f.model.downtimeBalance(f.state(), "hero"), 99);
  }
});
test("Workshop batch write failure spends no day and credits no projects", async () => {
  const f = fixture();
  await f.run("techStart", f.invention(), undefined, 2);
  await f.run("techStart", f.invention("expensive", 500, 1), undefined, 2);
  await assert.rejects(
    f.run("techWorkshop", undefined, undefined, 2, false),
    /Workshop/,
  );
  f.fail();
  await assert.rejects(
    f.run("techWorkshop", undefined, undefined, 2, true),
    /save failed/,
  );
  assert.ok(f.projects().every((p) => p.progress === 0));
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 100);
});

test("repair uses native Field Expertise modifiers without adding the bonus twice", async () => {
  const f = fixture();
  f.actor.items[0].system.abilities.push({ name: "Field Expertise", rank: 4 });
  const item = f.makeItem(
    { name: "Armor", type: "armor", system: { price: { market: 100 } } },
    f.actor,
  );
  f.actor.items.push(item);
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "repair",
    sourceUuid: item.uuid,
  });
  await f.run("techRoll", undefined, id);
  assert.equal(f.mods().length, 0);
});

test("armor repair settings default off, expose price tiers, reject invalid days and non-GM changes", async () => {
  const f = fixture();
  f.service.registerTechSettings();
  const Type = f.registered.get("armorRepair").type,
    form = new Type();
  assert.equal(form.getData().enabled, false);
  assert.equal(form.getData().rows.length, 5);
  await form._updateObject(null, {
    enabled: true,
    techOnly: true,
    days0: 2,
    days1: "",
  });
  assert.equal(f.settings.get("armorRepairTimes").days.premium, 2);
  assert.equal(f.settings.get("armorRepairTimes").techOnly, true);
  await assert.rejects(form._updateObject(null, { days0: 0 }), /whole days/);
  f.game.user = f.player;
  await assert.rejects(form._updateObject(null, { days0: 2 }), /GM/);
});

// Exercise the adapter with native-shaped modifier arrays, including dialog changes.
function techAdapter() {
  const exports = {};
  runInFoundryContext(
    ts.transpileModule(fs.readFileSync("src/tech-system.ts", "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    { exports },
  );
  return exports;
}

test("Item Skills admit only the seven eligible skills, including Electronics/Security Tech", () => {
  const names = [
    "Basic Tech",
    "Cybertech",
    "Air Vehicle Tech",
    "Land Vehicle Tech",
    "Sea Vehicle Tech",
    "Weaponstech",
    "Electronics/Security Tech",
    "First Aid",
    "Pick Lock",
    "Forgery",
  ];
  const actor = {
    items: names.map((name, id) => ({
      id: String(id),
      name,
      type: "skill",
      system: { stat: "tech" },
    })),
  };
  assert.deepEqual(
    Array.from(techAdapter().techSkills(actor), (i) => i.name),
    names.slice(0, 7),
  );
});

for (const [mode, specialty] of Object.entries({
  fabricate: "Fabrication Expertise",
  upgrade: "Upgrade Expertise",
  invention: "Invention Expertise",
  repair: "Field Expertise",
})) {
  test(`${mode} preserves native modifiers and uses only its matching Expertise`, async () => {
    const field = { source: "Field Expertise", value: 4 };
    const wound = { source: "Wound State", value: -2 };
    let rolled = false;
    const roll = {
      mods: [field, wound],
      addMod(mods) {
        this.mods.push(...mods);
      },
      async handleRollDialog() {
        assert.equal(
          this.mods.some((m) => m.source === "Field Expertise"),
          mode === "repair",
        );
        if (mode !== "repair") this.mods.push(field);
        return true;
      },
      async roll() {
        rolled = true;
      },
      resultTotal: 25,
    };
    const skill = {
      id: "skill",
      type: "skill",
      name: "Electronics/Security Tech",
      system: { stat: "tech" },
      createRoll: () => roll,
    };
    const actor = {
      items: [
        skill,
        {
          id: "role",
          name: "Tech",
          type: "role",
          system: { rank: 4, abilities: [{ name: specialty, rank: 4 }] },
        },
      ],
    };
    await techAdapter().checkProject(actor, {
      mode,
      skillId: "skill",
      dv: 17,
      half: 1,
    });
    assert.equal(rolled, true);
    assert.equal(roll.mods.filter((m) => m.source === specialty).length, 1);
    assert.equal(roll.mods.includes(wound), true);
    assert.equal(
      roll.mods.reduce((sum, m) => sum + m.value, 0),
      2,
    );
  });
}

function netrunner(f, multiclass = false) {
  if (!multiclass)
    f.actor.items = f.actor.items.filter((i) => i.type !== "role");
  f.actor.items.push({
    id: "netrole",
    name: "Netrunner",
    type: "role",
    system: { rank: 4, mainRoleAbility: "Interface" },
  });
  const skill = f.actor.items.find((i) => i.id === "skill");
  f.actor.items.push({
    ...skill,
    id: "electronics",
    name: "Electronics/Security Tech",
  });
  return {
    ...f.invention(),
    track: "netrunner",
    skillId: "electronics",
    name: "New cyberdeck blueprint",
  };
}
test("Netrunner requires role, Server Room II, fixed skill and a single independent slot", async () => {
  const f = fixture(),
    input = netrunner(f, true);
  await assert.rejects(f.run("techStart", input), /Server Room II/);
  await assert.rejects(
    f.run(
      "techStart",
      { ...input, skillId: "skill" },
      undefined,
      3,
      false,
      true,
    ),
    /Electronics/,
  );
  await assert.rejects(
    f.run("techStart", { ...input, slot: 1 }, undefined, 3, false, true),
    /enabled/,
  );
  const tech = await f.run(
    "techStart",
    f.invention(),
    undefined,
    3,
    true,
    true,
  );
  const net = await f.run("techStart", input, undefined, 3, true, true);
  await assert.rejects(
    f.run("techStart", input, undefined, 3, true, true),
    /occupied/,
  );
  await f.run("techWorkshop", undefined, undefined, 3, true, true);
  assert.equal(f.projects().find((p) => p.id === tech).progress, 1);
  assert.equal(f.projects().find((p) => p.id === net).progress, 0);
  await f.run("techDay", undefined, net, 3, true, true);
  assert.equal(f.projects().find((p) => p.id === net).progress, 1);
  await assert.rejects(
    f.run("techDay", undefined, net, 3, true, false),
    /Server Room II/,
  );
  f.actor.items = f.actor.items.filter((i) => i.id !== "netrole");
  await assert.rejects(
    f.run("techDay", undefined, net, 3, true, true),
    /Netrunner/,
  );
  await f.run("techCancel", undefined, net, 3, true, false);
  assert.equal(f.projects().find((p) => p.id === net).active, false);
});
test("Netrunner invention completes with Electronics/Security Tech and no Maker specialty", async () => {
  const f = fixture(),
    input = netrunner(f);
  const id = await f.run("techStart", input, undefined, 1, false, true);
  for (let n = 0; n < 3; n++)
    await f.run("techDay", undefined, id, 1, false, true);
  await f.run("techRoll", undefined, id, 1, false, true);
  assert.equal(f.mods().length, 0);
  for (let n = 0; n < 4; n++)
    await f.run("techDay", undefined, id, 1, false, true);
  assert.equal(f.projects()[0].active, false);
  assert.equal(f.actor.items.filter((i) => i.type === "gear").length, 1);
  assert.ok(f.messages[0].content.includes("Electronics/Security Tech"));
});
test("Netrunner source restrictions cover fabrication, retained upgrades and repair", async () => {
  for (const mode of ["fabricate", "upgrade", "repair"]) {
    const f = fixture(),
      input = netrunner(f);
    const weapon = f.makeItem(
      { name: "Pistol", type: "weapon", system: { price: { market: 500 } } },
      f.actor,
    );
    f.actor.items.push(weapon);
    if (mode === "fabricate") asCompendium(f, weapon);
    await assert.rejects(
      f.run(
        "techStart",
        { ...input, mode, sourceUuid: weapon.uuid },
        undefined,
        1,
        false,
        true,
      ),
      /Cyberdeck/,
    );
    const deck = f.makeItem(
      { name: "Deck", type: "cyberdeck", system: { price: { market: 500 } } },
      f.actor,
    );
    f.actor.items.push(deck);
    if (mode === "fabricate") asCompendium(f, deck);
    const id = await f.run(
      "techStart",
      { ...input, mode, sourceUuid: deck.uuid },
      undefined,
      1,
      false,
      true,
    );
    if (mode === "upgrade") {
      assert.equal(
        f.actor.items.some((i) => i.id === deck.id),
        true,
      );
      assert.equal(deck.name, "Deck (being upgraded)");
      await f.run("techCancel", undefined, id, 1, false, false);
      assert.equal(deck.name, "Deck");
      assert.equal(
        f.actor.items.filter((i) => i.type === "cyberdeck").length,
        1,
      );
    } else {
      for (let n = 0; n < 7; n++)
        await f.run("techDay", undefined, id, 1, false, true);
      await f.run("techRoll", undefined, id, 1, false, true);
      assert.equal(f.projects()[0].active, false);
      assert.equal(
        f.actor.items.filter((i) => i.type === "cyberdeck").length,
        mode === "fabricate" ? 2 : 1,
      );
    }
  }
});

test("compendium fabrication imports current packaged components without exporting stale IDs", async () => {
  const f = fixture();
  const tree = [
    {
      _id: "old-child",
      name: "Scope",
      type: "gear",
      system: { installedItems: { list: [] } },
    },
  ];
  const item = f.makeItem({
    name: "Packaged pistol",
    type: "weapon",
    system: { price: { market: 100 }, amount: 5 },
  });
  item.pack = "test.items";
  item.uuid = "Compendium.test.items.Item.pistol";
  f.uuids.set(item.uuid, item);
  item.toCompendium = () => {
    throw new Error("Cannot read properties of undefined (reading 'toObject')");
  };
  let reads = 0;
  item.toObject = () => {
    reads++;
    return {
      _id: "pistol",
      name: "Updated pistol",
      type: "weapon",
      system: { amount: 5 },
      flags: { cprInstallTree: tree },
    };
  };
  const id = await f.run("techStart", {
    ...f.invention("premium", 100),
    mode: "fabricate",
    sourceUuid: item.uuid,
  });
  assert.equal(reads, 0);
  assert.equal(f.projects()[0].fabricationUuid, item.uuid);
  await f.run("techRoll", undefined, id);
  f.uuids.delete(item.uuid);
  await assert.rejects(
    f.run("techDay", undefined, id),
    /compendium source is missing/,
  );
  assert.equal(f.attempt(), null);
  assert.equal(f.projects()[0].progress, 0);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 100);
  f.uuids.set(item.uuid, item);
  await f.run("techDay", undefined, id);
  const made = f.actor.items.find((i) => i.type === "weapon");
  assert.equal(made.name, "Updated pistol");
  assert.equal(made.system.amount, 1);
  assert.deepEqual(made.toObject().flags.cprInstallTree, tree);
  assert.equal(reads, 1);
});

test("even project threshold and repeated failures deduct half without refunds", async () => {
  const f = fixture();
  const id = await f.run("techStart", f.invention("veryExpensive", 1000));
  for (let n = 0; n < 6; n++) await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].canRoll, false);
  await assert.rejects(f.run("techRoll", undefined, id), /half/);
  await f.run("techDay", undefined, id);
  assert.equal(f.projects()[0].canRoll, true);
  f.roll(1);
  await f.run("techRoll", undefined, id);
  for (let n = 0; n < 8; n++) await f.run("techDay", undefined, id);
  await f.run("techRoll", undefined, id);
  assert.equal(f.projects()[0].progress, 1);
  assert.equal(f.projects()[0].burned, 14);
  assert.equal(f.model.downtimeBalance(f.state(), "hero"), 85);
});

function asCompendium(f, item) {
  item.pack = "test.items";
  item.uuid = "Compendium.test.items.Item." + item.id;
  f.uuids.set(item.uuid, item);
}

test("fabrication rejects both world and owned Items before creating or charging a project", async () => {
  for (const owned of [false, true]) {
    const f = fixture();
    const item = f.makeItem(
      { name: "Pistol", type: "weapon", system: { price: { market: 500 } } },
      owned ? f.actor : undefined,
    );
    item.toCompendium = () => {
      throw new Error("Should never export rejected source");
    };
    await assert.rejects(
      f.run("techStart", {
        ...f.invention(),
        mode: "fabricate",
        sourceUuid: item.uuid,
      }),
      /Fabrication requires a compendium Item/,
    );
    assert.equal(f.projects().length, 0);
    assert.equal(f.model.downtimeBalance(f.state(), "hero"), 100);
    assert.equal(f.attempt(), null);
  }
});

test("upgrade and repair reject world, compendium and other actor items despite owner permission", async () => {
  for (const mode of ["upgrade", "repair"]) {
    for (const source of ["world", "compendium", "other actor"]) {
      const f = fixture();
      const other = f.makeActor({ name: "Other inventory", type: "character" });
      const item = f.makeItem(
        { name: "Pistol", type: "weapon", system: { price: { market: 500 } } },
        source === "other actor" ? other : undefined,
      );
      item.testUserPermission = () => true;
      if (source === "compendium") asCompendium(f, item);
      other.items.push(item);
      await assert.rejects(
        f.run("techStart", { ...f.invention(), mode, sourceUuid: item.uuid }),
        /selected character’s inventory/,
      );
      assert.equal(f.projects().length, 0);
      assert.equal(f.model.downtimeBalance(f.state(), "hero"), 100);
      assert.equal(f.attempt(), null);
      assert.equal(other.items.includes(item), true);
    }
  }
});
