export type FlowState =
  | 'boot'
  | 'mainMenu'
  | 'prologue'
  | 'keeperSelect'
  | 'runMap'
  | 'codex'
  | 'profile'
  | 'battle'
  | 'event'
  | 'shop'
  | 'rest'
  | 'treasure'
  | 'reward'
  | 'runSummary';

export type FlowEvent =
  | 'BOOT_DONE'
  | 'START_PROLOGUE'
  | 'PROLOGUE_END'
  | 'NEW_RUN'
  | 'CONTINUE_RUN'
  | 'OPEN_CODEX'
  | 'OPEN_PROFILE'
  | 'BACK'
  | 'START_RUN'
  | 'ENTER_BATTLE'
  | 'ENTER_EVENT'
  | 'ENTER_SHOP'
  | 'ENTER_REST'
  | 'ENTER_TREASURE'
  | 'ENTER_REWARD'
  | 'BATTLE_WON'
  | 'RUN_LOST'
  | 'EVENT_BATTLE'
  | 'NODE_DONE'
  | 'RUN_WON'
  | 'QUIT_TO_MENU'
  | 'ABANDON'
  | 'CONTINUE';

export class FlowError extends Error {
  readonly from: FlowState;
  readonly event: FlowEvent;

  constructor(from: FlowState, event: FlowEvent) {
    super(`Invalid GameFlow transition: cannot handle "${event}" in state "${from}"`);
    this.name = 'FlowError';
    this.from = from;
    this.event = event;
  }
}

const TRANSITIONS: Record<FlowState, Partial<Record<FlowEvent, FlowState>>> = {
  boot: {
    BOOT_DONE: 'mainMenu',
  },
  mainMenu: {
    START_PROLOGUE: 'prologue',
    NEW_RUN: 'keeperSelect',
    CONTINUE_RUN: 'runMap',
    OPEN_CODEX: 'codex',
    OPEN_PROFILE: 'profile',
  },
  prologue: {
    PROLOGUE_END: 'mainMenu',
  },
  codex: {
    BACK: 'mainMenu',
  },
  profile: {
    BACK: 'mainMenu',
  },
  keeperSelect: {
    BACK: 'mainMenu',
    START_RUN: 'runMap',
  },
  runMap: {
    ENTER_BATTLE: 'battle',
    ENTER_EVENT: 'event',
    ENTER_SHOP: 'shop',
    ENTER_REST: 'rest',
    ENTER_TREASURE: 'treasure',
    ENTER_REWARD: 'reward',
    RUN_WON: 'runSummary',
    QUIT_TO_MENU: 'mainMenu',
    ABANDON: 'runSummary',
  },
  battle: {
    BATTLE_WON: 'reward',
    RUN_LOST: 'runSummary',
    QUIT_TO_MENU: 'mainMenu',
    ABANDON: 'runSummary',
  },
  event: {
    EVENT_BATTLE: 'battle',
    NODE_DONE: 'runMap',
    RUN_LOST: 'runSummary',
  },
  reward: {
    NODE_DONE: 'runMap',
    RUN_WON: 'runSummary',
  },
  shop: {
    NODE_DONE: 'runMap',
  },
  rest: {
    NODE_DONE: 'runMap',
  },
  treasure: {
    NODE_DONE: 'runMap',
  },
  runSummary: {
    CONTINUE: 'mainMenu',
  },
};

export class GameFlow {
  private _state: FlowState;
  private readonly listeners = new Set<(from: FlowState, to: FlowState, e: FlowEvent) => void>();

  constructor(initial: FlowState = 'boot') {
    this._state = initial;
  }

  get state(): FlowState {
    return this._state;
  }

  can(e: FlowEvent): boolean {
    return TRANSITIONS[this._state][e] !== undefined;
  }

  send(e: FlowEvent): FlowState {
    const next = TRANSITIONS[this._state][e];
    if (next === undefined) {
      throw new FlowError(this._state, e);
    }
    const from = this._state;
    this._state = next;
    for (const fn of Array.from(this.listeners)) {
      fn(from, next, e);
    }
    return next;
  }

  onChange(fn: (from: FlowState, to: FlowState, e: FlowEvent) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}
