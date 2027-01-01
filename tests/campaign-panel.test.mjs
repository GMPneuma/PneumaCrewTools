import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import Handlebars from "handlebars";

const compiled = ts.transpileModule(
  fs.readFileSync("src/campaign-panel.ts", "utf8"),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  },
).outputText;
const template = Handlebars.compile(
  fs.readFileSync("static/templates/payout-inbox.hbs", "utf8"),
);
export function fixture() {
  const actors = ["Chrome", "Glitch", "Razor", "Stitch"].map((name, i) => ({
    id: String(i),
    name,
    type: "character",
    img: "/test.webp",
    testUserPermission: (u) => u.id === String(i),
    items: [],
    system: {
      derivedStats: {
        hp: { value: i === 1 ? 12 : 40, total: 40 },
        humanity: { value: i === 1 ? 22 : 55, max: 60 },
      },
      wealth: {
        value: i === 1 ? 50 : 2400,
        transactions: [
          ["Increased by 500 to 2500", "Pickup - Job"],
          ["Decreased by 100 to 2400", "Housing"],
        ],
      },
      improvementPoints: { value: 200 },
      reputation: { value: 3 },
    },
  }));
  const game = {
    user: { isGM: true },
    users: [{ id: "1", active: true }],
    actors: new Map(actors.map((a) => [a.id, a])),
  };
  const state = {
    period: 4,
    accounts: actors.map((a) => ({ actorId: a.id })),
    events: [
      { kind: "award", period: 4, days: 7, reason: "Payout" },
      { kind: "rest", period: 4, days: 3, reason: "Rest" },
      { kind: "award", period: 3, days: 20 },
    ],
    activities: [
      {
        status: "active",
        name: "Smartgun",
        kind: "tech",
        progress: { value: 4, required: 7, unit: "days" },
      },
    ],
  };
  const calls = [];
  const mocks = {
    accessibleCrewActors: () => actors,
    getIndex: () => state,
    getDowntime: () => state,
    activityPage: () => undefined,
    storedDowntimeBalance: (id) => (id === "1" ? 4 : 0),
    displayDate: String,
    getCampaignDate: () => "2045-02-14",
    customCycles: () => [],
    nomadRespecDays: () => 0,
    getHeadquarters: () => ({
      headquarters: [
        {
          id: "hq",
          actorId: "0",
          name: "Warehouse",
          improvements: [{ name: "Garage", level: 2 }],
        },
      ],
    }),
    headquartersIp: () => 120,
    hqRent: () => ({ bills: [{ charge: { amount: 1000 }, paid: 650 }] }),
    characterRent: (id) => ({ due: id === "1" ? [{}] : [], contributions: [] }),
    previewRentBill: () => ({
      rent: { amount: 500 },
      lifestyle: { amount: 100 },
    }),
    getFactions: () => [{ id: "a", name: "Arasaka", active: true }],
    getFactionReputations: () => [
      {
        actorId: "1",
        factionId: "a",
        faction: "Old name",
        reputation: -4,
        reason: "Ambush",
      },
    ],
    getPayoutLedger: () => ({
      records: [
        {
          createdAt: "2045",
          sessionLabel: "Pickup",
          changes: [
            {
              reward: "money",
              targetId: "0",
              amount: 500,
              newValue: 2500,
              details: { description: "Job" },
            },
          ],
        },
      ],
    }),
    pendingPharmaOffers: () => [],
    interruptedTechAttempt: () => false,
    getPayoutJournalData: () => ({ attendance: [] }),
    openPlayerHubForActor: (id) => calls.push("hub-" + id),
    openDowntime: (id) => calls.push(id),
    openRent: (id) => calls.push(id),
  };
  const exports = {};
  vm.runInNewContext(compiled, { exports, game, require: () => mocks });
  const panel = new exports.CampaignPanel();
  const data = () => panel.data([{ actorId: "1", pendingRollCount: 2 }], 0);
  return { panel, game, data, actors, mocks, calls, template };
}
test("GM date opens the calendar and uses English ordinals without a timezone shift", () => {
  const { data, mocks } = fixture();
  for (const day of ["1st", "2nd", "3rd", "9th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]) {
    mocks.getCampaignDate = () => "2076-07-" + String(parseInt(day, 10)).padStart(2, "0");
    assert.equal(data().date, "July " + day + " 2076");
  }
  const html = template({ campaign: data(), gmDashboard: true });
  assert.match(html, /<header class="campaign-totals">\s*<button[^>]*data-gm-dashboard-action="calendar"[^>]*>[\s\S]*?July 31st 2076\s*<\/button>/);
});

test("GM roster keeps shared rent off individual characters and links pending records by actor ID", () => {
  const { panel, data, actors, game } = fixture();
  const view = data();
  assert.equal(view.rows.length, 4);
  assert.equal(view.rows.filter(row => row.cells[0].online).length, 1);
  const header = template({ campaign: view, gmDashboard: true }).match(
    /<header class="campaign-totals">[\s\S]*?<\/header>/,
  )[0];
  assert.doesNotMatch(header, /online|DT Days|days left/i);
  assert.equal(view.shared, "350");
  assert.equal(view.rows[0].cells[7].text, "Clear");
  assert.equal(view.rows[1].cells[7].text, "Due");
  assert.equal(view.rows[1].cells[1].tone, "warn");
  assert.equal(view.rows[1].cells[2].tone, "warn");
  assert.equal(view.columns[8].name, "Pending");
  assert.equal(view.rows[1].cells[8].text, "3");
  assert.equal(view.tabs[1].label, "Pending (4)");
  panel.page = "Pending";
  const list = data().rows;
  assert.equal(list.length, view.pending);
  assert.ok(!list.some(row => /Low HP|Low Humanity/.test(row.cells[2].text)));
  assert.equal(list.filter((r) => r.id === "hq").length, 1);
  assert.ok(
    list.find((r) => r.id === "1" && r.cells[2].text.includes("Humanity roll")),
  );
  actors[0].name = "<img onerror=x>";
  panel.page = "Overview";
  const html = template({ campaign: data(), gmDashboard: true, isGM: true });
  assert.ok(html.includes("&lt;img onerror"));
  assert.doesNotMatch(template({ gmDashboard: false }), /data-campaign/);
  game.user.isGM = false;
  assert.throws(data, /GM only/);
});
test("dashboard keeps GM actions visible and shows projects, faction scores and HQ bills", () => {
  const { panel, data, mocks } = fixture();
  const read = (page) => {
    panel.page = page;
    const view = data();
    assert.deepEqual([...view.issues], []);
    return view.rows.map((r) => Array.from(r.cells, (c) => c.text));
  };
  const overview = data();
  assert.deepEqual(
    Array.from(overview.tabs, (tab) => tab.name),
    ["Overview", "Pending", "Projects", "Factions", "HQ"],
  );
  assert.equal(overview.columns[6].name, "DT Days");
  const html = template({ campaign: overview, gmDashboard: true, isGM: true });
  assert.match(
    html,
    /class="campaign-controls"[\s\S]*data-gm-dashboard-action="downtime"[\s\S]*class="campaign-main"/,
  );
  assert.doesNotMatch(
    html,
    /data-tab="Downtime"|data-tab="Finances"|<details class="campaign-controls"/,
  );
  assert.deepEqual(read("Projects")[0].slice(1), [
    "TECH",
    "Smartgun",
    "4/7 days",
    "In progress",
  ]);
  const factions = read("Factions");
  assert.equal(factions[0][1], "");
  assert.equal(factions[1][1], "-4");
  assert.equal(data().rows[1].cells[1].tone, "negative");
  mocks.getFactionReputations = () => [
    { actorId: "0", factionId: "a", reputation: 0 },
    { actorId: "1", factionId: "a", reputation: 4 },
  ];
  assert.equal(read("Factions")[0][1], "0");
  assert.equal(data().rows[0].cells[1].tone, undefined);
  assert.equal(data().rows[1].cells[1].tone, "positive");
  mocks.getFactions = () => [];
  mocks.getFactionReputations = () => [];
  const empty = template({ campaign: data(), gmDashboard: true, isGM: true });
  assert.match(empty, /No active factions/);
  assert.doesNotMatch(empty, /<table aria-label="Factions"/);
  assert.equal(read("HQ")[0].at(-1), "350");
  mocks.storedDowntimeBalance = (id) => {
    if (id === "1") throw Error("missing");
    return 1;
  };
  assert.equal(data().issues.length, 1);
});
test("dashboard sort, filters, shortcuts and live role check", () => {
  const { panel, data, game, calls } = fixture();
  const events = {};
  const root = {
    querySelector: (q) => (q === "[data-campaign]" ? root : null),
    addEventListener: (k, f) => (events[k] = f),
  };
  panel.bind(root, () => {});
  const click = (dataset) =>
    events.click({
      target: {
        closest: () => ({
          dataset,
          closest: () => ({ dataset: { member: "1" } }),
        }),
      },
    });
  click({ sort: "3" });
  assert.equal(data().rows[0].id, "1");
  events.change({ target: { checked: true, hasAttribute: () => true } });
  assert.equal(data().rows.length, 1);
  const cells = data().rows[0].cells;
  assert.deepEqual(Array.from(cells.slice(0, 6), c => c.action),
    ["hub", "sheet", "sheet", "wealth", "improvementPoints", "reputation"]);
  game.actors.get("1").sheet = {
    render: () => calls.push("sheet"),
    showLedger: async property => calls.push(property),
  };
  for (const c of cells.slice(0, 6)) click({ command: c.action });
  assert.deepEqual(calls.splice(0), ["hub-1", "sheet", "sheet", "wealth", "improvementPoints", "reputation"]);
  click({ command: "rent" });
  click({ command: "downtime" });
  click({ command: "pending" });
  assert.equal(data().member, "Glitch");
  assert.ok(data().rows.every((r) => r.id === "1"));
  game.user.isGM = false;
  click({ command: "rent" });
  assert.deepEqual(calls, ["1", "1"]);
});
