/** Public client-only shortcut slots. Contributors own their content and status styles. */
const shortcuts = new Map<string, HTMLElement>();
const listeners = new Set<() => void>();
const layoutListeners = new Set<() => void>();
let available = false;
export function refreshHudShortcuts(): void {
  const root = document.getElementById("pneuma-crewtools-calendar");
  for (const [id, content] of shortcuts) {
    let slot = root?.querySelector<HTMLElement>(
      '[data-shortcut-owner="' + CSS.escape(id) + '"]',
    );
    if (root && !slot) {
      slot = document.createElement("div");
      slot.className = "pneuma-external-shortcut";
      slot.dataset.shortcutOwner = id;
      root.append(slot);
    }
    if (slot && content.parentElement !== slot) slot.append(content);
  }
  root?.classList.toggle("has-external-shortcuts", shortcuts.size > 0);
  root?.style.setProperty("--pneuma-shortcut-count", String(shortcuts.size));
  const next = !!root;
  if (available !== next) {
    available = next;
    for (const listener of listeners) listener();
  }
}
/** Viewport origin for Crew HUD pop-ups. */
export function getHudPopupPosition(): { left: number; top: number } | undefined {
  const hud = document.getElementById("pneuma-crewtools-calendar");
  if (!hud) return;
  const bounds = hud.getBoundingClientRect();
  const controls = document.querySelector<HTMLElement>("#scene-controls, #controls");
  const buttons = Array.from(controls?.querySelectorAll("button, .scene-control, .control-tool") ?? [])
    .map(button => button.getBoundingClientRect()).filter(rect => rect.width && rect.height);
  const controlsRight = buttons.length
    ? Math.max(...buttons.map(rect => rect.right))
    : controls?.getBoundingClientRect().right ?? 0;
  return { left: Math.max(bounds.left, controlsRight + 8), top: bounds.bottom + 8 };
}

export function updateHudPopupLayout(): void {
  const position = getHudPopupPosition();
  if (!position) return;
  const { left, top } = position;
  const width = Math.max(0, innerWidth - left - 8);
  const height = Math.max(0, innerHeight - top - 8);
  const style = document.body.style;
  style.setProperty("--pneuma-hud-popup-left", left + "px");
  style.setProperty("--pneuma-hud-popup-top", top + "px");
  style.setProperty("--pneuma-hud-popup-width", width + "px");
  style.setProperty("--pneuma-hud-popup-height", height + "px");

  for (const listener of layoutListeners) listener();

  if (!document.querySelector('#pneuma-crewtools-calendar [data-hud-action="maps"]')) return;
  const navigation = document.getElementById("scene-navigation");
  const parent = navigation?.offsetParent ?? navigation?.closest("#ui-left-column-2");
  if (!navigation || !(parent instanceof HTMLElement)) return;
  const bounds = parent.getBoundingClientRect();
  const scale = parent.offsetWidth && bounds.width ? bounds.width / parent.offsetWidth : 1;
  navigation.style.setProperty("--pneuma-map-popup-height", height / scale + "px");
  navigation.style.setProperty("--pneuma-map-popup-left", ((left - bounds.left) / scale - parent.clientLeft) + "px");
  navigation.style.setProperty("--pneuma-map-popup-top", ((top - bounds.top) / scale - parent.clientTop) + "px");
}

export function registerHudPopupLayout(): void {
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; updateHudPopupLayout(); });
  };
  const observer = new ResizeObserver(schedule);
  const scaleObserver = new MutationObserver(updateHudPopupLayout);
  const observe = () => {
    observer.disconnect();
    scaleObserver.disconnect();
    scaleObserver.observe(document.documentElement, { attributeFilter: ["style", "class"] });
    const dock = document.getElementById("ui-left");
    if (dock) scaleObserver.observe(dock, { attributeFilter: ["style", "class"] });
    for (const node of document.querySelectorAll("#pneuma-crewtools-calendar, #scene-controls, #controls, #ui-left"))
      observer.observe(node);
    schedule();
  };
  window.addEventListener("resize", schedule);
  Hooks.on("renderSceneControls", observe);
  Hooks.on("renderSceneNavigation", updateHudPopupLayout);
  hudShortcuts.subscribe(observe);
  observe();
}

export const hudShortcuts = Object.freeze({
  version: 1,
  isAvailable: () => available,
  getPopupPosition: getHudPopupPosition,
  subscribePopupLayout(listener: () => void): () => void {
    layoutListeners.add(listener);
    return () => { layoutListeners.delete(listener); };
  },
  getBounds: () =>
    document
      .getElementById("pneuma-crewtools-calendar")
      ?.getBoundingClientRect(),
  register(id: string, content: HTMLElement): void {
    const previous = shortcuts.get(id);
    if (previous && previous !== content) previous.remove();
    shortcuts.set(id, content);
    refreshHudShortcuts();
  },
  unregister(id: string): void {
    const content = shortcuts.get(id);
    const slot = content?.parentElement;
    if (slot?.dataset.shortcutOwner === id) slot.remove();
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
