import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { runInFoundryContext } from "./support/foundry-v13.mjs";

const MODULE_ID = "pneuma-crewtools";
const code = ts.transpileModule(
  fs.readFileSync(
    new URL("../src/upgrade-storage.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

function loadStorage(game, documents) {
  const exports = {};
  runInFoundryContext(code, {
    game,
    exports,
    require: () => ({ MODULE_ID }),
    setTimeout,
    ...documents,
  });
  return exports.storageActor;
}

test(
  "two connections for the same GM resolve to one actor and one set of folders",
  { timeout: 3000 },
  async () => {
    const gm = { id: "gm", isGM: true };
    const owner = {
      id: "Jefe000000000001",
      name: "Tech",
      testUserPermission: () => false,
    };
    const clients = Array.from({ length: 2 }, () => ({
      user: gm,
      users: [gm],
      actors: [owner],
      folders: [],
    }));
    const requests = new Map();
    const saved = new Map();

    async function create(client, collection, data, options) {
      assert.equal(options?.keepId, true);
      assert.match(data._id, /^[A-Za-z0-9]{16}$/);
      const key = collection + data.name;
      const other = requests.get(key);
      if (!other) {
        await new Promise((resolve) =>
          requests.set(key, { id: data._id, resolve }),
        );
      } else {
        other.resolve();
        assert.equal(data._id, other.id);
      }

      if (saved.has(key)) throw new Error("Duplicate document ID");
      const document = {
        ...data,
        id: data._id,
        folder: client.folders.find((f) => f.id === data.folder) ?? null,
        getFlag: (namespace, flag) => data.flags?.[namespace]?.[flag],
      };
      saved.set(key, document);
      client[collection].push(document);
      setTimeout(() => {
        for (const peer of clients)
          if (peer !== client) peer[collection].push(document);
      }, 5);
      return document;
    }

    const results = await Promise.all(
      clients.map((client) =>
        loadStorage(client, {
          Actor: { create: (...args) => create(client, "actors", ...args) },
          Folder: { create: (...args) => create(client, "folders", ...args) },
        })(owner),
      ),
    );
    assert.equal(results[0], results[1]);
    assert.equal(results[0].getFlag(MODULE_ID, "upgradeProjectsFor"), owner.id);
    assert.equal(saved.size, 3);
    for (const client of clients) {
      assert.equal(client.actors.length, 2);
      assert.equal(client.folders.length, 2);
    }
  },
);

test("existing duplicate containers preserve both project references and use a stable destination", async () => {
  const owner = { id: "player", name: "Tech" };
  const makeContainer = (id, item) => ({
    id,
    items: [item],
    getFlag: () => owner.id,
  });
  const first = makeContainer("a", "project-a");
  const second = makeContainer("b", "project-b");
  const game = { user: { isGM: false }, actors: [owner, second, first] };
  const storageActor = loadStorage(game);
  assert.equal(await storageActor(owner), first);
  game.actors.reverse();
  assert.equal(await storageActor(owner), first);
  assert.deepEqual(first.items, ["project-a"]);
  assert.deepEqual(second.items, ["project-b"]);
});
