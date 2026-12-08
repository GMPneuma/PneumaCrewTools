interface CrewDialogButton {
  label: string;
  icon?: string;
  callback?: (html: HTMLElement) => unknown;
}

interface CrewDialogContent {
  title: string;
  content: string;
  buttons: Record<string, CrewDialogButton>;
  default?: string;
  render?: (html: HTMLElement) => void;
  close?: () => void;
  onError?: (error: unknown) => void;
}

interface CrewDialogOptions {
  width?: number;
  height?: number | "auto";
  classes?: string[];
  resizable?: boolean;
}

export function crewDialog(
  config: CrewDialogContent,
  options: CrewDialogOptions = {},
) {
  let submitting = false;
  const buttons = Object.entries(config.buttons);
  const hasSaveOrApply = buttons.some(
    ([action]) => action === "save" || action === "apply",
  );
  // DialogV2 supplies the form and footer.
  const content = config.content.replace(
    /^\s*<form(?:\s[^>]*)?>([\s\S]*)<\/form>\s*$/i,
    "$1",
  );
  const dialog = new foundry.applications.api.DialogV2({
    classes: [
      ...(options.classes ?? []),
      ...(hasSaveOrApply ? ["pneuma-crew-action-dialog"] : []),
      ...(buttons.length ? ["pneuma-crew-dialog-with-actions"] : []),
    ],
    window: { title: config.title, resizable: options.resizable ?? false },
    position: { width: options.width ?? 400, height: options.height ?? "auto" },
    form: { closeOnSubmit: false },
    content: buttons.length
      ? `<div class="pneuma-crew-dialog-body">${content}</div>`
      : content,
    buttons: buttons.map(([action, button]) => ({
      action,
      label: button.label,
      icon: button.icon?.match(/class=["']([^"']+)["']/)?.[1] ?? button.icon,
      default: action === config.default,
      async callback(_event, _button, app) {
        if (submitting) return;
        submitting = true;
        try {
          if ((await button.callback?.(app.element)) !== false)
            await app.close();
        } catch (error) {
          if (config.onError) config.onError(error);
          else
            ui.notifications.error(
              error instanceof Error ? error.message : String(error),
            );
        } finally {
          submitting = false;
        }
      },
    })),
  });
  if (config.render)
    dialog.addEventListener("render", () => config.render?.(dialog.element));
  if (config.close) dialog.addEventListener("close", config.close);
  return dialog;
}
