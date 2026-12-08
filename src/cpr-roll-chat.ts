export type CprChatRoll = NonNullable<
  ReturnType<NonNullable<FoundryItem["createRoll"]>>
> & {
  rollTitle: string;
  rollCard: string;
  luck?: number;
  criticalCard?: boolean;
  diceHTML?: string;
  actor?: FoundryActor;
  entityData?: {
    actor: string;
    token?: string | null;
    item: string;
    tokens: FoundryUserTarget[];
  };
  render(): Promise<string>;
  wasCritical(): boolean;
};

export async function publishCprRoll(
  actor: FoundryActor,
  item: FoundryItem,
  roll: CprChatRoll,
  extra: { content?: string; flags?: Record<string, unknown> } = {},
): Promise<void> {
  const { ChatMessage } = foundry.documents;
  const speaker = ChatMessage.implementation.getSpeaker({ actor });
  roll.actor = actor;
  roll.entityData = {
    actor: actor.id,
    token: speaker.token,
    item: item.id,
    tokens: Array.from(game.user?.targets ?? []).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  };
  roll.criticalCard = roll.wasCritical();
  roll.diceHTML = await roll.render();
  const card = await foundry.applications.handlebars.renderTemplate(
    roll.rollCard,
    roll,
  );
  const data = {
    content: card + (extra.content ?? ""),
    rolls: [roll],
    speaker,
    flags: extra.flags,
  };
  ChatMessage.implementation.applyRollMode(
    data,
    String(game.settings.get("core", "rollMode") ?? "publicroll"),
  );
  await ChatMessage.implementation.create(data);
}
