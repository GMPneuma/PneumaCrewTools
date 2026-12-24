import { MODULE_ID } from "./constants";

// Derive a stable 16-character Foundry ID from the owner using FNV-1a (64-bit).
function projectStorageId(ownerId: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const character of ownerId)
    hash = BigInt.asUintN(
      64,
      (hash ^ BigInt(character.charCodeAt(0))) * 0x100000001b3n,
    );
  return "pct" + hash.toString(36).padStart(13, "0");
}

async function createSharedDocument<T extends { id: string }>(
  id: string,
  documents: Iterable<T>,
  findExisting: () => T | undefined,
  create: () => Promise<T | undefined>,
): Promise<T> {
  const existing = findExisting();
  if (existing) return existing;
  if (Array.from(documents).some((document) => document.id === id))
    throw new Error(`Upgrade Projects ID ${id} is already in use.`);

  // Each connection asks Foundry to create the same document ID. A losing
  // request may see its rejection before the winning document is broadcast.
  try {
    const created = await create();
    if (created?.id === id) return created;
    throw new Error(
      "Foundry did not create the requested Upgrade Projects document.",
    );
  } catch (error) {
    for (const delay of [0, 25, 100, 250]) {
      if (delay)
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      const winner = findExisting();
      if (winner) return winner;
    }
    throw error;
  }
}

function storageFolder(id: string, name: string, parent: string | null) {
  const folders = game.folders;
  return createSharedDocument(
    id,
    folders,
    () =>
      Array.from(folders).find(
        (folder) =>
          folder.type === "Actor" &&
          folder.name === name &&
          (folder.folder?.id ?? null) === parent,
      ),
    () =>
      foundry.documents.Folder.implementation.create(
        {
          _id: id,
          name,
          type: "Actor",
          folder: parent,
          sorting: "a",
        },
        { keepId: true },
      ),
  );
}

// Native containers hold reference Items; originals stay in character inventories.
// Keep generated holding containers tied to the character's current owners.
export async function syncUpgradeStorage(
  actorIds?: readonly string[],
): Promise<void> {
  for (const container of game.actors) {
    const actorId = container.getFlag?.(MODULE_ID, "upgradeProjectsFor");
    if (
      typeof actorId !== "string" ||
      (actorIds && !actorIds.includes(actorId))
    )
      continue;
    const owner = game.actors.get(actorId);
    const ownership = Object.fromEntries([
      ["default", 0],
      ...Array.from(game.users)
        .filter((u) => !u.isGM && owner?.testUserPermission(u, "OWNER"))
        .map((u) => [u.id, 3]),
    ]);
    const name = owner ? "Upgrade Projects — " + owner.name : container.name;
    if (
      JSON.stringify(ownership) !== JSON.stringify(container.ownership) ||
      name !== container.name
    )
      await container.update({ name, ownership });
  }
}
export async function storageActor(owner: FoundryActor): Promise<FoundryActor> {
  const actors = game.actors;
  // Reuse pre-existing containers. Saved projects resolve their original
  // container IDs directly, so keep any previously created duplicates intact.
  const findExisting = () =>
    Array.from(actors)
      .filter(
        (actor) =>
          actor.getFlag?.(MODULE_ID, "upgradeProjectsFor") === owner.id,
      )
      .sort(
        (left, right) =>
          Number(left.id > right.id) - Number(left.id < right.id),
      )[0];
  const existing = findExisting();
  if (existing) return existing;
  if (!game.user?.isGM)
    throw new Error(
      "A GM must connect once after this character gains a crafting role or repair skill to automatically prepare its Upgrade Projects container.",
    );
  const folder = await storageFolder("pctCrewToolsRoot", "CrewTools", null);
  await storageFolder("pctCrewToolsGMxx", "CrewTools-GM", folder.id);
  const id = projectStorageId(owner.id);
  return createSharedDocument(id, actors, findExisting, () =>
    foundry.documents.Actor.implementation.create(
      {
        _id: id,
        name: "Upgrade Projects — " + owner.name,
        type: "container",
        folder: folder.id,
        ownership: Object.fromEntries([
          ["default", 0],
          ...Array.from(game.users)
            .filter((u) => !u.isGM && owner.testUserPermission(u, "OWNER"))
            .map((u) => [u.id, 3]),
        ]),
        flags: { [MODULE_ID]: { upgradeProjectsFor: owner.id } },
      },
      { keepId: true },
    ),
  );
}
