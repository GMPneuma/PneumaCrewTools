/** Public client-only shortcut slots. Contributors own their content and status styles. */
const shortcuts = new Map<string, { content: HTMLElement; after?: string }>();
const listeners = new Set<() => void>();
const layoutListeners = new Set<() => void>();
let available = false;
export function refreshHudShortcuts(): void {
  const root = document.getElementById("pneuma-crewtools-calendar");
  const followers = new Map<string, string[]>();
  for (const [id, entry] of shortcuts) {
    if (!entry.after) continue;
    const siblings = followers.get(entry.after) ?? [];
    siblings.push(id);
    followers.set(entry.after, siblings);
  }
  const placed = new Set<string>();
  let slotCount = 0;
  function place(id: string): void {
    if (placed.has(id)) return;
    placed.add(id);
    const entry = shortcuts.get(id)!;
    let slot = root?.querySelector<HTMLElement>(
      '[data-shortcut-owner="' + CSS.escape(id) + '"]',
    );
    if (root && !slot) {
      slot = document.createElement("div");
      slot.className = "pneuma-external-shortcut";
      slot.dataset.shortcutOwner = id;
      root.append(slot);
    }
    slotCount++;
    const contents: HTMLElement[] = [entry.content];
    const addFollowers = (owner: string) => {
      for (const child of followers.get(owner) ?? []) {
        if (placed.has(child)) continue;
        placed.add(child);
        contents.push(shortcuts.get(child)!.content);
        addFollowers(child);
      }
    };
    addFollowers(id);
    if (slot)
      contents.forEach((element, index) => {
        if (slot.children[index] !== element)
          slot.insertBefore(element, slot.children[index] ?? null);
      });
  }
  for (const [id, entry] of shortcuts)
    if (!entry.after || !shortcuts.has(entry.after)) place(id);
  for (const id of shortcuts.keys()) place(id);
  for (const slot of root?.querySelectorAll<HTMLElement>(
    ":scope > [data-shortcut-owner]",
  ) ?? []) {
    if (!slot.childElementCount) slot.remove();
  }
  root?.classList.toggle("has-external-shortcuts", shortcuts.size > 0);
  root?.style.setProperty("--pneuma-shortcut-count", String(slotCount));
  const next = !!root;
  if (available !== next) {
    available = next;
    for (const listener of listeners) listener();
  }
}
/** Viewport origin for Crew HUD pop-ups. */
export function getHudPopupPosition():
  { left: number; top: number } | undefined {
  const hud = document.getElementById("pneuma-crewtools-calendar");
  if (!hud) return;
  const bounds = hud.getBoundingClientRect();
  const controls = document.querySelector<HTMLElement>(
    "#scene-controls, #controls",
  );
  const buttons = Array.from(
    controls?.querySelectorAll("button, .scene-control, .control-tool") ?? [],
  )
    .map((button) => button.getBoundingClientRect())
    .filter((rect) => rect.width && rect.height);
  const controlsRight = buttons.length
    ? Math.max(...buttons.map((rect) => rect.right))
    : (controls?.getBoundingClientRect().right ?? 0);
  return {
    left: Math.max(bounds.left, controlsRight + 8),
    top: bounds.bottom + 8,
  };
}

export function updateHudPopupLayout(): void {
  const position = getHudPopupPosition();
  if (!position) return;
  const { left, top } = position;
  const width = Math.max(0, innerWidth - left - 8);
  const height = Math.max(0, innerHeight - top - 8);
  const navigation = document.querySelector(
    '#pneuma-crewtools-calendar [data-hud-action="maps"]',
  ) ? document.getElementById("scene-navigation") : null;
  const parent =
    navigation?.offsetParent ?? navigation?.closest("#ui-left-column-2");
  let mapOffsets: Record<string, number> | undefined;
  if (parent instanceof HTMLElement) {
    const bounds = parent.getBoundingClientRect();
    const scale =
      parent.offsetWidth && bounds.width ? bounds.width / parent.offsetWidth : 1;
    mapOffsets = {
      "--pneuma-map-popup-height": height / scale,
      "--pneuma-map-popup-left": (left - bounds.left) / scale - parent.clientLeft,
      "--pneuma-map-popup-top": (top - bounds.top) / scale - parent.clientTop,
    };
  }

  let changed = false;
  const writeOffsets = (style: CSSStyleDeclaration, offsets: Record<string, number>) => {
    for (const [name, offset] of Object.entries(offsets)) {
      const value = offset + "px";
      if (style.getPropertyValue(name) === value) continue;
      style.setProperty(name, value);
      changed = true;
    }
  };
  writeOffsets(document.body.style, {
    "--pneuma-hud-popup-left": left,
    "--pneuma-hud-popup-top": top,
    "--pneuma-hud-popup-width": width,
    "--pneuma-hud-popup-height": height,
  });
  if (navigation && mapOffsets) writeOffsets(navigation.style, mapOffsets);
  if (changed) for (const listener of layoutListeners) listener();
}

export function registerHudPopupLayout(): void {
  let frame = 0;
  const schedule = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateHudPopupLayout();
      });
  };
  const observer = new ResizeObserver(schedule);
  const scaleObserver = new MutationObserver(schedule);
  const observe = () => {
    observer.disconnect();
    scaleObserver.disconnect();
    if (!document.getElementById("pneuma-crewtools-calendar")) return;
    scaleObserver.observe(document.documentElement, {
      attributeFilter: ["style", "class"],
    });
    const dock = document.getElementById("ui-left");
    if (dock)
      scaleObserver.observe(dock, { attributeFilter: ["style", "class"] });
    for (const node of document.querySelectorAll(
      "#pneuma-crewtools-calendar, #scene-controls, #controls, #ui-left",
    ))
      observer.observe(node);
    schedule();
  };
  window.addEventListener("resize", schedule);
  Hooks.on("renderSceneControls", observe);
  Hooks.on("renderSceneNavigation", schedule);
  hudShortcuts.subscribe(observe);
  observe();
}

export const hudShortcuts = Object.freeze({
  version: 1,
  isAvailable: () => available,
  getPopupPosition: getHudPopupPosition,
  subscribePopupLayout(listener: () => void): () => void {
    layoutListeners.add(listener);
    return () => {
      layoutListeners.delete(listener);
    };
  },
  getBounds: () =>
    document
      .getElementById("pneuma-crewtools-calendar")
      ?.getBoundingClientRect(),
  register(
    id: string,
    content: HTMLElement,
    options?: { after?: string },
  ): void {
    const previous = shortcuts.get(id);
    if (previous && previous.content !== content) previous.content.remove();
    shortcuts.set(id, { content, after: options?.after });
    refreshHudShortcuts();
  },
  unregister(id: string): void {
    shortcuts.get(id)?.content.remove();
    shortcuts.delete(id);
    refreshHudShortcuts();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
});
