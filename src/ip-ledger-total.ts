// RED stores [description, reason] pairs and may strip the property name
// when displaying them. Crew Tools payouts use the English format.
const increase = /^increased by (\d+) to -?\d+$/i;

function localizedIncrease(template: string) {
  if (!template.includes("{amount}")) return;
  const pattern = template
    .replace("{property}", "")
    .trim()
    .split(/(\{amount\}|\{total\})/)
    .map((part) => {
      if (part === "{amount}") return "(\\d+)";
      if (part === "{total}") return "-?\\d+";
      return part.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
    })
    .join("");
  return new RegExp("^" + pattern + "$", "iu");
}

export function totalIpAwarded(records: unknown[], template: string) {
  const localized = localizedIncrease(template);
  let total = 0;
  for (const row of records) {
    if (!Array.isArray(row) || typeof row[0] !== "string") continue;
    const text = row[0].trim().replace(/^improvementPoints\s*/i, "");
    const match = increase.exec(text) ?? localized?.exec(text);
    if (match) total += Number(match[1]);
  }
  return total;
}

function awarded(actor: FoundryActor) {
  const system = actor.system as {
    improvementPoints?: { transactions?: unknown[] };
  };
  return totalIpAwarded(
    system.improvementPoints?.transactions ?? [],
    game.i18n.localize("CPR.ledger.increaseSentence"),
  ).toLocaleString();
}

export function registerIpLedgerTotal() {
  const open = new Map<object, { actor: FoundryActor; value: HTMLElement }>();
  Hooks.on("renderCPRLedger", (ledger, root) => {
    if (ledger.propName !== "improvementPoints") return;
    const info = root.querySelector(".ledger-info");
    if (!info) return;
    let value = info.querySelector<HTMLElement>(".pneuma-ip-awarded strong");
    if (!value) {
      const line = document.createElement("div");
      line.className = "pneuma-ip-awarded text-center";
      line.title = "Sum of all increases in this character's IP ledger.";
      value = document.createElement("strong");
      line.append("Total IP awarded ", value);
      info.append(line);
    }
    value.textContent = awarded(ledger.actor);
    open.set(ledger, { actor: ledger.actor, value });
  });
  Hooks.on("closeCPRLedger", (ledger) => {
    open.delete(ledger);
  });

  // Payouts can change the ledger while it is open. Leave any edit in progress alone.
  Hooks.on("updateActor", (actor, changes) => {
    if (!open.size) return;
    const system = changes.system as
      { improvementPoints?: unknown } | undefined;
    if (
      !system?.improvementPoints &&
      !("system.improvementPoints.transactions" in changes) &&
      !("system.improvementPoints" in changes)
    )
      return;
    let total: string | undefined;
    for (const entry of open.values()) {
      if (entry.actor !== actor) continue;
      total ??= awarded(actor);
      entry.value.textContent = total;
    }
  });
}
