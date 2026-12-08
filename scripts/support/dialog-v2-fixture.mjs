import fs from "node:fs";
import ts from "typescript";

const dialogSource = ts.transpileModule(
  fs.readFileSync(new URL("../../src/crew-dialog.ts", import.meta.url), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

// Adapter for browser fixtures that still supply a fake v12 dialog container.
export async function installDialogFixture(page) {
  await page.evaluate((code) => {
    class DialogV2 {
      constructor(options) {
        this.listeners = new Map();
        const buttons = Object.fromEntries(
          options.buttons.map((button) => [
            button.action,
            {
              label: button.label,
              callback: (html) => {
                this.element = html?.[0];
                return button.callback({}, {}, this);
              },
            },
          ]),
        );
        this.fixture = new window.Dialog(
          {
            ...options,
            title: options.window.title,
            buttons,
            default: options.buttons.find((button) => button.default)?.action,
            render: (html) => {
              this.element = html?.[0];
              this.listeners.get("render")?.();
            },
            close: () => this.listeners.get("close")?.(),
          },
          { ...options.position, classes: options.classes },
        );
      }

      addEventListener(event, listener) {
        this.listeners.set(event, listener);
      }
      render(...args) {
        return this.fixture.render(...args);
      }
      close() {
        return this.fixture.close?.();
      }
      setPosition(...args) {
        return this.fixture.setPosition?.(...args);
      }
    }
    window.foundry ??= {};
    window.foundry.applications ??= {};
    window.foundry.applications.api ??= {};
    window.foundry.applications.api.DialogV2 = DialogV2;
    const exports = {};
    new Function("exports", code)(exports);
    window.crewDialog = exports.crewDialog;
  }, dialogSource);
}
