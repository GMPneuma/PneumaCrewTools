const statKeys = [
  "int",
  "ref",
  "dex",
  "tech",
  "cool",
  "will",
  "luck",
  "move",
  "body",
  "emp",
] as const;

type Stat = { value?: number; max?: number };
type Stats = Partial<Record<(typeof statKeys)[number], Stat>>;

function points(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function characterTotals(actor: FoundryActor) {
  // Use the stored character values before active effects and equipment.
  const base = (actor._source?.system ?? actor.system) as { stats?: Stats };
  let stats = 0;
  for (const key of statKeys) {
    const stat = base.stats?.[key];
    stats += points(
      key === "luck" || key === "emp"
        ? (stat?.max ?? stat?.value)
        : stat?.value,
    );
  }

  let skills = 0;
  for (const item of actor.itemTypes?.skill ?? actor.items ?? []) {
    if (item.type !== "skill") continue;
    const skill = (item._source?.system ?? item.system) as {
      level?: number;
      difficulty?: string;
    };
    skills += points(skill.level) * (skill.difficulty === "difficult" ? 2 : 1);
  }
  return { stats, skills };
}

function setTotal(tab: HTMLElement, total: string) {
  let suffix = tab.querySelector<HTMLElement>(".pneuma-crewtools-tab-total");
  if (!suffix) {
    suffix = document.createElement("span");
    suffix.className = "pneuma-crewtools-tab-total";
    tab.append(suffix);
  }
  suffix.textContent = `\u00a0(${total})`;
}

export function registerCharacterTotals() {
  Hooks.on("renderCPRCharacterActorSheet", ({ actor }, root) => {
    if (actor.type !== "character") return;
    const skillsTab = root.querySelector<HTMLElement>(
      '.navtabs-right .tab-label[data-tab="skills"]',
    );
    const roleTab = root.querySelector<HTMLElement>(
      '.navtabs-bottom .tab-label[data-tab="role"]',
    );
    if (!skillsTab && !roleTab) return;
    const { stats, skills } = characterTotals(actor);
    if (skillsTab) setTotal(skillsTab, String(skills));
    if (roleTab) setTotal(roleTab, `Stats ${stats}`);
  });
}
