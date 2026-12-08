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
    if (partId === "content") this.activateListeners(content);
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
