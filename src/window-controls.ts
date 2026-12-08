import { showTokenShortcuts, crewControlNames } from "./shortcut-display";
import { openDashboard } from "./gm-dashboard";
import { PayoutWindow } from "./payout-window";
import { hasInboxItemsForCurrentUser, openPlayerHub } from "./payout-inbox";

let payoutWindow: PayoutWindow | null = null;

export function openGMDashboard(): void {
  openDashboard(openPayoutWindow);
}

export function openPayoutWindow(): void {
  if (!game.user?.isGM) {
    ui.notifications.warn("Only a GM can open PneumaCrewTools.");
    return;
  }

  if (!payoutWindow?.rendered) payoutWindow = new PayoutWindow();
  payoutWindow.render({ force: true });
}

export function registerPayoutWindowControl(): void {
  Hooks.on("getSceneControlButtons", (controls) => {
    const tools = controls.tokens?.tools;
    if (!tools) return;
    const [dashboard, inbox] = crewControlNames;
    const order = Object.keys(tools).filter(
      (key) => key !== dashboard && key !== inbox,
    ).length;
    tools[inbox] = {
      name: inbox,
      title: "Open Crew Tools Player Hub",
      icon: `fa-solid fa-inbox pneuma-crewtools-player-hub-icon${hasInboxItemsForCurrentUser() ? " pneuma-crewtools-inbox-pending" : ""}`,
      order,
      button: true,
      visible: showTokenShortcuts(),
      onChange: openPlayerHub,
    };
    if (!game.user?.isGM) {
      delete tools[dashboard];
      return;
    }
    tools[dashboard] = {
      name: dashboard,
      title: "Crew Tools GM Dashboard",
      icon: "fa-solid fa-gauge-high pneuma-crewtools-gm-dashboard-icon",
      order: order + 1,
      button: true,
      visible: showTokenShortcuts(),
      onChange: openGMDashboard,
    };
  });
}
