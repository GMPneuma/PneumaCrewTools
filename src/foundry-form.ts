const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export abstract class CrewToolsForm extends HandlebarsApplicationMixin(
  ApplicationV2,
) {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    tag: "form",
    classes: ["pneuma-crewtools"],
    form: {
      closeOnSubmit: false,
      async handler(event, _form, data) {
        await (this as CrewToolsForm).#submitForm(event, data.object);
      },
    },
  };

  #submission?: Promise<void>;

  #submitForm(event: Event, data: Record<string, unknown>): Promise<void> {
    this.#submission ??= this._updateObject(event, data).finally(() => {
      this.#submission = undefined;
    });
    return this.#submission;
  }

  protected override async _prepareContext(options: object): Promise<object> {
    return {
      ...(await super._prepareContext(options)),
      ...(await this.getData()),
    };
  }

  protected override _attachPartListeners(
    partId: string,
    content: HTMLElement,
    options: CrewRenderOptions,
  ): void {
    super._attachPartListeners(partId, content, options);
    if (partId !== "content") return;
    this.activateListeners(content);
    // Restrict this to settings footers. Never submit gameplay actions on their behalf.
    const save = content.querySelector<HTMLButtonElement>(
      ':is(.crew-settings-footer, .activity-footer, .form-footer.pneuma-window-actions) button[type="submit"]',
    );
    save?.addEventListener("click", (event) => {
      event.preventDefault();
      if (this.#submission) return;
      if (!save.form) {
        ui.notifications.error(
          "The settings form is unavailable. Reopen this window.",
        );
        return;
      }
      save.form.requestSubmit(save);
    });
  }

  getData(): object | Promise<object> {
    return {};
  }

  activateListeners(_html: HTMLElement): void {}

  protected abstract _updateObject(
    event: Event,
    formData: Record<string, unknown>,
  ): Promise<void>;
}
