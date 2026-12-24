/** NET commands travel as User flags. Keep mixed and unknown updates observable. */
function netCommandOnly(changes?: object): boolean {
  let found = false;
  function visit(data: object, prefix = ""): boolean {
    return Object.entries(data).every(([key, value]) => {
      const path = prefix + key;
      if (path === "_id") return true;
      if (
        path === "flags.pneuma-nettools.request" ||
        path === "flags.pneuma-nettools.reply"
      ) {
        found = true;
        return true;
      }
      return (
        (path === "flags" || path === "flags.pneuma-nettools") &&
        !!value &&
        typeof value === "object" &&
        visit(value, path + ".")
      );
    });
  }
  return !!changes && visit(changes) && found;
}

export function onUserChange(refresh: () => void): void {
  Hooks.on("updateUser", (_user, changes) => {
    if (!netCommandOnly(changes)) refresh();
  });
}
