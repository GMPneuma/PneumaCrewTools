/** Minimal globals used by this starter. Add full Foundry typings as the module grows. */
declare const foundry: {
  applications: {
    api: {
      ApplicationV2: typeof FoundryApplicationV2;
      HandlebarsApplicationMixin(base: typeof FoundryApplicationV2): typeof FoundryHandlebarsApplication;
      DialogV2: typeof FoundryDialogV2;
    };
    instances: Map<string, FoundryApplicationV2>;
    handlebars: { renderTemplate(path: string, data: object): Promise<string> };
    ux: {
      ContextMenu: typeof FoundryContextMenu;
    };
  };
  data: {
    fields: {
      ColorField: new () => FoundrySettingField;
      BooleanField: new () => FoundrySettingField;
      NumberField: new (options?: object) => FoundrySettingField;
      StringField: new (options?: object) => FoundrySettingField;
    };
  };
  documents: FoundryDocumentNamespace;
  dice: { Roll: typeof FoundryRoll };
  utils: {
    fromUuid(uuid: string): Promise<unknown>;
    randomID(length?: number): string;
  };
};

declare class FoundryContextMenu {
  constructor(
    container: HTMLElement,
    selector: string,
    entries: { name: string; icon?: string; condition?: () => boolean; callback: () => void }[],
    options?: { eventName?: string; fixed?: boolean; jQuery?: boolean; onOpen?: () => void; onClose?: () => void },
  );
  close(): Promise<void>;
  protected _setFixedPosition(
    menu: HTMLElement,
    target: HTMLElement,
    options?: { event?: Event },
  ): void;
}

declare const Hooks: {
  on(
    event: "renderCPRLedger",
    callback: (ledger: { actor: FoundryActor; propName: string }, root: HTMLElement) => void,
  ): number;
  on(event: "closeCPRLedger", callback: (ledger: object) => void): number;
  on(
    event: "renderCPRCharacterActorSheet",
    callback: (sheet: { actor: FoundryActor }, root: HTMLElement) => void,
  ): number;
  on(event: "renderSceneControls" | "renderSceneNavigation", callback: () => void): number;
  on(
    event: "updateUser",
    callback: (user: FoundryUser, changes: object) => void,
  ): number;
  on(
    event: "userConnected",
    callback: (user: FoundryUser, connected: boolean) => void,
  ): number;
  on(
    event: "createChatMessage" | "updateChatMessage" | "deleteChatMessage",
    callback: (message: FoundryChatMessage) => void,
  ): number;
  on(
    event: "createJournalEntry" | "updateJournalEntry" | "deleteJournalEntry",
    callback: (journal: FoundryJournalEntry) => void,
  ): number;
  on(event: "createActor", callback: (actor: FoundryActor) => void): number;
  on(
    event: "createItem" | "updateItem" | "deleteItem",
    callback: (item: FoundryItem) => void,
  ): number;
  on(
    event: "updateActor",
    callback: (actor: FoundryActor, changes: Record<string, unknown>) => void,
  ): number;
  on(
    event: "createJournalEntryPage" | "deleteJournalEntryPage",
    callback: (page: FoundryJournalPage) => void,
  ): number;
  on(
    event: "renderSettingsConfig",
    callback: (app: unknown, html: HTMLElement) => void,
  ): number;
  on(
    event: "updateWorldTime",
    callback: (
      time: number,
      delta: number,
      options: Record<string, unknown>,
      userId: string,
    ) => void,
  ): number;
  on(
    event:
      | "createJournalEntry"
      | "updateJournalEntry"
      | "deleteJournalEntry"
      | "deleteJournalEntryPage"
      | "updateSetting"
      | "createItem"
      | "updateItem"
      | "deleteItem"
      | "deleteActor"
      | "updateActor"
      | "deleteUser"
      | "userConnected",
    callback: () => void,
  ): number;
  on(
    event: "getSceneControlButtons",
    callback: (controls: Record<string, SceneControl>) => void,
  ): number;
  on(event: "deleteActor", callback: (actor: FoundryActor) => void): number;
  on(
    event: "updateCompendium",
    callback: (pack: { collection: string }) => void,
  ): number;
  on(
    event: "createJournalEntryPage",
    callback: (
      page: FoundryJournalPage,
      options: Record<string, unknown>,
      userId: string,
    ) => void,
  ): number;
  once(event: "init" | "ready", callback: () => void | Promise<void>): number;
  on(
    event: "renderChatMessageHTML",
    callback: (message: FoundryChatMessage, html: HTMLElement) => void,
  ): number;
  on(
    event: "updateJournalEntryPage",
    callback: (
      page: FoundryJournalPage,
      changes: Record<string, unknown>,
      options: Record<string, unknown>,
      userId: string,
    ) => void,
  ): number;
};

interface FoundrySettingField {
  toFormGroup(group: { label: string; hint?: string }, input: { name: string; value: unknown }): HTMLElement;
}

interface CrewApplicationOptions {
  id?: string;
  tag?: string;
  classes?: string[];
  position?: ApplicationPosition;
  window?: { title?: string; frame?: boolean; positioned?: boolean; resizable?: boolean; contentClasses?: string[] };
  form?: {
    closeOnSubmit?: boolean;
    handler?: (this: FoundryApplicationV2, event: Event, form: HTMLFormElement, data: { object: Record<string, unknown> }) => Promise<void>;
  };
}

interface CrewRenderOptions {
  force?: boolean;
  focus?: boolean;
}

declare class FoundryApplicationV2 {
  static DEFAULT_OPTIONS: CrewApplicationOptions;
  static PARTS: Record<string, { template: string; scrollable?: string[] }>;
  readonly element: HTMLElement;
  readonly rendered: boolean;
  readonly id: string;
  constructor(options?: CrewApplicationOptions);
  render(options?: CrewRenderOptions): Promise<this>;
  close(): Promise<unknown>;
  setPosition(position?: ApplicationPosition): ApplicationPosition | void;
  addEventListener(type: string, listener: () => void): void;
  protected _prepareContext(options: object): Promise<object>;
  protected _onRender(context: object, options: object): Promise<void>;
}

declare class FoundryDialogV2 extends FoundryApplicationV2 {
  constructor(options: CrewApplicationOptions & {
    content: string;
    buttons: {
      action: string;
      label: string;
      icon?: string;
      default?: boolean;
      callback: (event: Event, button: HTMLButtonElement, dialog: FoundryDialogV2) => Promise<void>;
    }[];
  });
}

declare class FoundryHandlebarsApplication extends FoundryApplicationV2 {
  protected _attachPartListeners(partId: string, root: HTMLElement, options: CrewRenderOptions): void;
}

interface ApplicationPosition {
  left?: number;
  top?: number;
  width?: number;
  height?: number | string;
  scale?: number;
}

interface SceneControlTool {
  name: string;
  title: string;
  icon: string;
  order: number;
  button: boolean;
  visible: boolean;
  onChange: () => void;
}

interface SceneControl {
  name: string;
  tools: Record<string, SceneControlTool>;
}

interface FoundrySettingConfig {
  // Native select settings map stored values to their display labels.
  choices?: Record<string, string>;
  onChange?: (value: unknown) => void;
  name: string;
  hint?: string;
  scope: "client" | "user" | "world";
  config: boolean;
  type:
    | ObjectConstructor
    | StringConstructor
    | BooleanConstructor
    | ArrayConstructor
    | NumberConstructor
    | FoundrySettingField;
  default: object | string | boolean | number;
  range?: { min: number; max: number; step: number };
}

interface FoundrySettingsMenuConfig {
  name: string;
  label: string;
  hint?: string;
  icon?: string;
  type: typeof FoundryApplicationV2;
  restricted?: boolean;
}

interface FoundryModule {
  id: string;
  title: string;
  active: boolean;
  api?: unknown;
}

interface FoundryActiveEffect {
  id: string;
  name: string;
  disabled: boolean;
  getFlag(namespace: string, key: string): unknown;
  toObject(): Record<string, unknown>;
  update(data: Record<string, unknown>): Promise<unknown>;
}
interface FoundryActor {
  _source?: { system?: unknown };
  itemTypes?: { skill?: FoundryItem[] };
  effects?: Iterable<FoundryActiveEffect>;
  createEmbeddedDocuments(
    type: "ActiveEffect",
    data: Record<string, unknown>[],
  ): Promise<FoundryActiveEffect[]>;
  deleteEmbeddedDocuments(
    type: "ActiveEffect",
    ids: string[],
  ): Promise<unknown>;
  img?: string;
  ownership?: Record<string, number>;
  documentName?: string;
  folder?: FoundryFolder | null;
  delete(): Promise<unknown>;
  items?: Iterable<FoundryItem>;
  uuid: string;
  id: string;
  name: string;
  type: string;
  system: unknown;
  sheet?: {
    render(options?: CrewRenderOptions): unknown;
    showLedger?(
      property: "wealth" | "improvementPoints" | "reputation",
    ): Promise<unknown>;
  };
  testUserPermission(
    user: FoundryUser,
    permission: "OWNER" | "OBSERVER",
  ): boolean;
  update(data: Record<string, unknown>): Promise<unknown>;
  createEmbeddedDocuments(
    type: "Item",
    data: Record<string, unknown>[],
    context?: Record<string, unknown>,
  ): Promise<FoundryItem[]>;
  deleteEmbeddedDocuments(
    type: "Item",
    ids: string[],
    options?: Record<string, unknown>,
  ): Promise<unknown>;
  getFlag(namespace: string, key: string): unknown;
}

interface FoundryItem {
  _source?: { system?: unknown };
  ownership?: Record<string, number>;
  getFlag?(namespace: string, key: string): unknown;
  snort?(): Promise<unknown>;
  uuid?: string;
  pack?: string;
  parent?: FoundryActor;
  sheet?: { render(options?: CrewRenderOptions): unknown };
  update?(data: Record<string, unknown>): Promise<unknown>;
  testUserPermission?(
    user: FoundryUser,
    permission: "OWNER" | "OBSERVER",
  ): boolean;
  toCompendium?(pack: unknown): Record<string, unknown>;
  recursiveGetAllInstalledItems?(): FoundryItem[];
  uninstall?(options: { skipDialog: boolean }): Promise<unknown>;
  confirmRoll?(
    roll: import("./cpr-roll-chat").CprChatRoll,
  ): Promise<import("./cpr-roll-chat").CprChatRoll>;
  createRoll?(
    type: string,
    actor: FoundryActor,
    extraData?: Record<string, unknown>,
  ): {
    // Native CPR roll modifiers can be filtered before and after its dialog.
    mods?: { value: number; source: string; id?: string }[];
    addMod(mods: { value: number; source: string }[]): void;
    handleRollDialog(
      event: { type: string; ctrlKey: boolean; metaKey: boolean },
      actor: FoundryActor,
      item: FoundryItem,
    ): Promise<boolean>;
    roll(): Promise<unknown>;
    resultTotal: number;
  };
  system?: unknown;
  id: string;
  name: string;
  type: string;
  img?: string;
  documentName?: string;
  toObject(): Record<string, unknown>;
}

interface FoundryUserTarget {
  name: string;
}

interface FoundryUser {
  id: string;
  name: string;
  isGM: boolean;
  active: boolean;
  targets?: ReadonlySet<FoundryUserTarget>;
  character: FoundryActor | null;
  getFlag(namespace: string, key: string): unknown;
  update(data: Record<string, unknown>): Promise<unknown>;
}

declare const game: {
  socket?: {
    on(channel: string, callback: (message: unknown) => void): void;
    emit(channel: string, message: unknown): void;
  };
  i18n: { localize(key: string): string };
  items?: Iterable<FoundryItem>;
  packs?: Iterable<{
    documentName: string;
    collection: string;
    getDocuments(): Promise<FoundryItem[]>;
  }>;
  tables: Iterable<FoundryRollTable>;
  folders: Iterable<FoundryFolder>;
  time: {
    worldTime: number;
    advance(
      seconds: number,
      options?: Record<string, unknown>,
    ): Promise<number>;
    set?(seconds: number, options?: Record<string, unknown>): Promise<number>;
  };
  user: FoundryUser | null;
  users: Iterable<FoundryUser> & { readonly activeGM: FoundryUser | null };
  actors: Iterable<FoundryActor> & {
    get(id: string): FoundryActor | undefined;
  };
  modules: Map<string, FoundryModule>;
  settings: {
    register(
      namespace: string,
      key: string,
      config: FoundrySettingConfig,
    ): void;
    registerMenu(
      namespace: string,
      key: string,
      config: FoundrySettingsMenuConfig,
    ): void;
    get(namespace: string, key: string): unknown;
    set(namespace: string, key: string, value: unknown): Promise<unknown>;
    settings: Map<string, FoundrySettingConfig & { namespace: string; key: string }>;
    menus: Map<string, FoundrySettingsMenuConfig & { namespace: string }>;
  };
  journal: Iterable<FoundryJournalEntry> & {
    get(id: string): FoundryJournalEntry | undefined;
  };
  messages: Iterable<FoundryChatMessage>;
};

declare const ui: {
  nav?: { readonly expanded: boolean; toggleExpanded(expanded?: boolean): void };
  controls?: {
    controls: Record<string, SceneControl>;
    render(): Promise<unknown>;
  };
  notifications: {
    warn(message: string): void;
    info(message: string): void;
    error(message: string): void;
  };
};

declare class FoundryRoll {
  static validate(formula: string): boolean;
  constructor(formula: string);
  total: number;
  evaluate(options?: {
    minimize?: boolean;
    maximize?: boolean;
    allowInteractive?: boolean;
  }): Promise<FoundryRoll>;
}

interface FoundryChatMessage {
  author?: FoundryUser;
  getFlag(namespace: string, key: string): unknown;
  update(data: Record<string, unknown>): Promise<unknown>;
  delete(): Promise<unknown>;
}

declare const FoundryChatMessageImplementation: {
  create(data: Record<string, unknown>): Promise<FoundryChatMessage>;
  getSpeaker(options: { actor: FoundryActor }): {
    actor?: string | null;
    scene?: string | null;
    token?: string | null;
    alias?: string;
  };
  applyRollMode(data: Record<string, unknown>, mode: string): void;
};

interface FoundryJournalPage {
  ownership?: Record<string, number>;
  testUserPermission?(user: FoundryUser, permission: string): boolean;
  parent?: FoundryJournalEntry;
  _stats?: { createdBy?: string; lastModifiedBy?: string };
  getFlag?(namespace: string, key: string): unknown;
  id: string;
  name: string;
  text?: { content?: string };
  update(data: Record<string, unknown>): Promise<unknown>;
}

interface FoundryJournalEntry {
  folder?: FoundryFolder | null;
  delete(): Promise<unknown>;
  ownership?: Record<string, number>;
  sheet?: { render(options?: CrewRenderOptions & { pageId?: string }): unknown };
  getFlag?(namespace: string, key: string): unknown;
  id: string;
  name: string;
  pages: Iterable<FoundryJournalPage>;
  update(data: Record<string, unknown>): Promise<unknown>;
  createEmbeddedDocuments(
    type: "JournalEntryPage",
    data: object[],
    options?: Record<string, unknown>,
  ): Promise<FoundryJournalPage[]>;
  deleteEmbeddedDocuments(
    type: "JournalEntryPage",
    ids: string[],
  ): Promise<unknown>;
}

declare const FoundryJournalEntryImplementation: {
  create(data: Record<string, unknown>): Promise<FoundryJournalEntry>;
};

interface FoundryFolder {
  id: string;
  name: string;
  type: string;
  folder: FoundryFolder | null;
}
declare const FoundryFolderImplementation: {
  create(data: Record<string, unknown>, options?: { keepId?: boolean }): Promise<FoundryFolder>;
};

declare const FoundryActorImplementation: {
  createDocuments(data: Record<string, unknown>[]): Promise<FoundryActor[]>;
  create(data: Record<string, unknown>, options?: { keepId?: boolean }): Promise<FoundryActor>;
};

interface FoundryTableResult {
  range?: [number, number];
  id: string;
  img?: string | null;
  type: "text" | "document";
  name?: string;
  description?: string;
  weight?: number;
  drawn?: boolean;
  toObject(): Record<string, unknown>;
  getFlag(namespace: string, key: string): unknown;
}
interface FoundryRollTable {
  updateEmbeddedDocuments(
    type: "TableResult",
    updates: Record<string, unknown>[],
  ): Promise<unknown>;
  formula?: string;
  replacement?: boolean;
  results?: Iterable<FoundryTableResult>;
  name: string;
  testUserPermission?(user: FoundryUser, permission: string): boolean;
  img?: string;
  id: string;
  description: string;
  update(data: Record<string, unknown>): Promise<unknown>;
  roll(options?: { recursive?: boolean }): Promise<{
    roll: { total: number };
    results: FoundryTableResult[];
  }>;
  getFlag(namespace: string, key: string): unknown;
}
declare const FoundryRollTableImplementation: {
  create(data: Record<string, unknown>): Promise<FoundryRollTable>;
};

declare const FoundryItemImplementation: {
  create(data: Record<string, unknown>): Promise<FoundryItem>;
  deleteDocuments(ids: string[]): Promise<unknown>;
};

interface FoundryDocumentNamespace {
  Actor: { implementation: typeof FoundryActorImplementation };
  ChatMessage: { implementation: typeof FoundryChatMessageImplementation };
  Folder: { implementation: typeof FoundryFolderImplementation };
  Item: { implementation: typeof FoundryItemImplementation };
  JournalEntry: { implementation: typeof FoundryJournalEntryImplementation };
  RollTable: { implementation: typeof FoundryRollTableImplementation };
}
