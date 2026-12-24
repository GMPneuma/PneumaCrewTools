import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const dialogCode = ts.transpileModule(
  fs.readFileSync(new URL("../../src/crew-dialog.ts", import.meta.url), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

export function foundryGlobals(globals) {
  const foundry = globals.foundry ?? {};
  const users = globals.game?.users;
  if (Array.isArray(users) && !("activeGM" in users)) {
    Object.defineProperty(users, "activeGM", {
      get: () => users.filter(user => user.active && user.isGM)
        .sort((a, b) => (b.role ?? 4) - (a.role ?? 4) || a.id.localeCompare(b.id))[0] ?? null,
    });
  }
  const documents = Object.fromEntries(
    ["Actor", "ChatMessage", "Folder", "Item", "JournalEntry", "RollTable"]
      .filter((name) => globals[name])
      .map((name) => [name, { implementation: globals[name] }]),
  );
  return {
    ...globals,
    foundry: {
      ...foundry,
      documents: { ...documents, ...foundry.documents },
      dice: { Roll: globals.Roll, ...foundry.dice },
      utils: { fromUuid: globals.fromUuid, ...foundry.utils },
      applications: {
        ...foundry.applications,
        handlebars: {
          renderTemplate: globals.renderTemplate,
          ...foundry.applications?.handlebars,
        },
      },
    },
  };
}

export function runInFoundryContext(code, globals) {
  class ApplicationV2 extends (globals.FormApplication ?? class {}) {
    constructor(options = {}) {
      super();
      this.options = options;
    }

    async _prepareContext() {
      return {};
    }
    async _onRender() {}
    async render(...args) {
      super.render?.(...args);
      await this._prepareContext(args[0] ?? {});
      await this._render?.(...args);
      return this;
    }

    async submit(data) {
      for (
        let type = this.constructor;
        type;
        type = Object.getPrototypeOf(type)
      ) {
        const handler = type.DEFAULT_OPTIONS?.form?.handler;
        if (handler) {
          await handler.call(this, {}, {}, { object: data });
          if (this.constructor.DEFAULT_OPTIONS.form?.closeOnSubmit)
            await this.close();
          return;
        }
      }
    }
  }

  class DialogV2 {
    constructor(options) {
      this.listeners = new Map();
      const buttons = Object.fromEntries(
        options.buttons.map((button) => [
          button.action,
          {
            label: button.label,
            icon: button.icon,
            callback: (html) => {
              this.element = html?.[0];
              return button.callback({}, {}, this);
            },
          },
        ]),
      );
      const LegacyDialogMock = globals.Dialog ?? class {};
      this.dialog = new LegacyDialogMock(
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
        options.position,
      );
      this.dialog.submit = (button) => button.callback(this.dialog.element);
    }

    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    }
    render(...args) {
      return this.dialog.render?.(...args);
    }
    close() {
      return this.dialog.close?.();
    }
    setPosition(...args) {
      return this.dialog.setPosition?.(...args);
    }
  }

  const nativeGlobals = foundryGlobals(globals);
  const foundry = nativeGlobals.foundry;
  const context = {
    ...nativeGlobals,
    foundry: {
      ...foundry,
      applications: {
        instances: new Map(),
        ...foundry.applications,
        api: {
          ApplicationV2,
          HandlebarsApplicationMixin: (base) => base,
          DialogV2,
          ...foundry.applications?.api,
        },
      },
    },
    require(name) {
      if (name !== "./crew-dialog") return globals.require(name);
      const exports = {};
      vm.runInNewContext(dialogCode, { ...context, exports });
      return exports;
    },
  };
  return vm.runInNewContext(code, context);
}
