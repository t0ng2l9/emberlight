import { describe, expect, it } from 'vitest';
import {
  FlowError,
  GameFlow,
  type FlowEvent,
  type FlowState,
} from '../../src/core/flow/gameFlow';

describe('GameFlow', () => {
  const validEdges: Array<[FlowState, FlowEvent, FlowState]> = [
    ['boot', 'BOOT_DONE', 'mainMenu'],
    ['mainMenu', 'START_PROLOGUE', 'prologue'],
    ['mainMenu', 'NEW_RUN', 'keeperSelect'],
    ['mainMenu', 'CONTINUE_RUN', 'runMap'],
    ['mainMenu', 'OPEN_CODEX', 'codex'],
    ['mainMenu', 'OPEN_PROFILE', 'profile'],
    ['prologue', 'PROLOGUE_END', 'mainMenu'],
    ['codex', 'BACK', 'mainMenu'],
    ['profile', 'BACK', 'mainMenu'],
    ['keeperSelect', 'BACK', 'mainMenu'],
    ['keeperSelect', 'START_RUN', 'runMap'],
    ['runMap', 'ENTER_BATTLE', 'battle'],
    ['runMap', 'ENTER_EVENT', 'event'],
    ['runMap', 'ENTER_SHOP', 'shop'],
    ['runMap', 'ENTER_REST', 'rest'],
    ['runMap', 'ENTER_TREASURE', 'treasure'],
    ['runMap', 'ENTER_REWARD', 'reward'],
    ['runMap', 'RUN_WON', 'runSummary'],
    ['runMap', 'QUIT_TO_MENU', 'mainMenu'],
    ['runMap', 'ABANDON', 'runSummary'],
    ['battle', 'BATTLE_WON', 'reward'],
    ['battle', 'RUN_LOST', 'runSummary'],
    ['battle', 'QUIT_TO_MENU', 'mainMenu'],
    ['battle', 'ABANDON', 'runSummary'],
    ['event', 'EVENT_BATTLE', 'battle'],
    ['event', 'NODE_DONE', 'runMap'],
    ['event', 'RUN_LOST', 'runSummary'],
    ['reward', 'NODE_DONE', 'runMap'],
    ['reward', 'RUN_WON', 'runSummary'],
    ['shop', 'NODE_DONE', 'runMap'],
    ['rest', 'NODE_DONE', 'runMap'],
    ['treasure', 'NODE_DONE', 'runMap'],
    ['runSummary', 'CONTINUE', 'mainMenu'],
  ];

  it('supports every valid transition and fires onChange listeners', () => {
    for (const [from, event, to] of validEdges) {
      const flow = new GameFlow(from);
      expect(flow.can(event)).toBe(true);
      const seen: Array<[FlowState, FlowState, FlowEvent]> = [];
      const unsub = flow.onChange((f, t, e) => seen.push([f, t, e]));
      const next = flow.send(event);
      expect(next).toBe(to);
      expect(flow.state).toBe(to);
      expect(seen).toEqual([[from, to, event]]);
      unsub();
    }
  });

  it('throws FlowError on illegal transitions and does not mutate state', () => {
    const illegal: Array<[FlowState, FlowEvent]> = [
      ['boot', 'NEW_RUN'],
      ['mainMenu', 'ENTER_BATTLE'],
      ['mainMenu', 'BATTLE_WON'],
      ['keeperSelect', 'ENTER_SHOP'],
      ['battle', 'ENTER_EVENT'],
      ['shop', 'BATTLE_WON'],
      ['rest', 'QUIT_TO_MENU'],
      ['treasure', 'RUN_LOST'],
      ['runSummary', 'ENTER_BATTLE'],
    ];

    for (const [from, event] of illegal) {
      const flow = new GameFlow(from);
      expect(flow.can(event)).toBe(false);
      expect(() => flow.send(event)).toThrow(FlowError);
      expect(flow.state).toBe(from);
    }
  });
});
