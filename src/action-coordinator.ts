// Shared sequencing belongs to application services, not a particular feature.
let queue: Promise<unknown> = Promise.resolve();
export function isPrimaryGM(): boolean {
  return (
    game.user?.isGM === true &&
    game.users.activeGM?.id === game.user.id
  );
}
export function queueAction<T>(action: () => Promise<T>): Promise<T> {
  const run = queue.then(action);
  queue = run.catch(() => undefined);
  return run;
}
export function withGMAction<T>(action: () => Promise<T>): Promise<T> {
  return queueAction(async () => {
    if (!isPrimaryGM())
      throw new Error(
        "Foundry's designated GM manages downtime and payouts. Ask that GM to apply this action.",
      );
    return action();
  });
}
