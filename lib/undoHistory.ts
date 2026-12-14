// Undo and redo over whole states, like Desmos: characters typed into one row
// in quick succession undo as one step; any other change is a step of its own.

export type Change =
  /** Characters added to a row. */
  | { kind: 'typing'; row: number }
  /** Anything else: a deletion, ↵, a row removed, clear all. */
  | { kind: 'step' };

const TYPING_BURST_MS = 1000;
const LIMIT = 100;

export class UndoHistory<State> {
  private past: State[] = [];
  private future: State[] = [];
  private lastTyping: { row: number; at: number } | null = null;

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  /** Call before a change, with the state it changes. */
  record(current: State, change: Change, now = Date.now()) {
    const last = this.lastTyping;
    const sameBurst = change.kind === 'typing' && last?.row === change.row && now - last.at < TYPING_BURST_MS;
    this.lastTyping = change.kind === 'typing' ? { row: change.row, at: now } : null;
    if (sameBurst) return;
    this.past = [...this.past.slice(1 - LIMIT), current];
    this.future = [];
  }

  /** The state to show instead of `current`, or null when there is nothing to undo. */
  undo(current: State): State | null {
    return this.move(this.past, this.future, current);
  }

  redo(current: State): State | null {
    return this.move(this.future, this.past, current);
  }

  private move(from: State[], to: State[], current: State): State | null {
    const target = from.pop();
    if (target === undefined) return null;
    to.push(current);
    this.lastTyping = null;
    return target;
  }
}
