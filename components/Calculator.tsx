'use client';

import { cn } from '@/lib/utils';
import { useState, useRef, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import HistoryArea from './HistoryArea';
import Keypad from './Keypad';
import { background, NO_RESULTS, type Results } from '@/lib/evaluation/background';
import { makeRow, type Row, type RowResult, type Switched } from '@/lib/rows';
import { definitionsIn } from '@/lib/names';
import { MAX_ROWS } from '@/lib/sheets';
import type { Modes } from '@/lib/modes';
import { UndoHistory, type Change } from '@/lib/undoHistory';
import type { FieldHandle } from '@/types/mathfield';
import { useModes } from './useModes';

/** A row with its result, as the history shows it. */
export type Entry = Row & RowResult;

/** The result to show for `row`: the latest, unless that is out of date and the next is on its way. */
function resultOf(row: Row, { rows, late }: Results): RowResult {
  if (!row.latex.trim()) return { result: '', source: '' };
  const latest = rows.get(row.id);
  return latest?.latex === row.latex && !late ? latest.result : { result: '', source: 'pending' };
}

/** One empty row: nothing for clear all to clear. */
const isBlank = (rows: Row[]) => rows.length === 1 && !rows[0].latex.trim();

interface Props {
  /** The rows to start with: a saved sheet's. Read once, on mount; to show
   *  another sheet, mount a new Calculator (key it by the sheet). */
  initialRows?: Row[];
  /** Called after every change to the rows, with all of them, to save them. */
  onRowsChange?: (rows: Row[]) => void;
  /** Its size and edges: it has no frame of its own and fills what it's given. */
  className?: string;
}

export default function Calculator({ initialRows, onRowsChange, className }: Props) {
  const [rows, setRowsState] = useState<Row[]>(() => initialRows?.length ? initialRows : [makeRow()]);
  // The rows as of the last change, read by handlers without waiting for a render.
  const rowsRef = useRef(rows);
  const [modes, setModes] = useModes();
  const onRowsChangeRef = useRef(onRowsChange);
  useEffect(() => { onRowsChangeRef.current = onRowsChange; });
  // Rows switched to the form the number format doesn't pick (their icon after
  // the result). Changing the number format starts every row over from it.
  const [switched, setSwitched] = useState<Switched>(() => new Set());
  const results = useSyncExternalStore(background.subscribe, background.getResults, () => NO_RESULTS);
  useEffect(() => background.evaluate({ rows, modes, switched }), [rows, modes, switched]);
  const entries = useMemo<Entry[]>(() => rows.map((row) => ({ ...row, ...resultOf(row, results) })), [rows, results]);

  const definitions = useMemo(() => definitionsIn(rows, results.rows), [rows, results]);
  // Every row marks its names again for a new set, so it is the same one until a name comes or goes.
  const names = [...definitions.keys()].join(' ');
  const defined = useMemo<ReadonlySet<string>>(() => new Set(names.split(' ')), [names]);

  const handleModesChange = useCallback((next: Modes) => {
    if (next.numberFormat !== modes.numberFormat) setSwitched(new Set());
    setModes(next);
  }, [modes.numberFormat, setModes]);

  const handleSwitchForm = useCallback((id: number) => {
    setSwitched((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  // The FieldHandle for the currently-focused row — Keypad always writes here
  const activeMfRef = useRef<FieldHandle | null>(null);
  // Bound commit thunk for the currently-focused row — called by Keypad's ↵ button
  const activeCommitRef = useRef<(() => void) | null>(null);

  const [history] = useState(() => new UndoHistory<Row[]>());
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Map from entry id → FieldHandle
  const fieldRefs = useRef<Map<number, FieldHandle>>(new Map());

  // The row to focus once it is on the page and its field has loaded. At once,
  // not frames later: by then the user may be typing in another.
  const pendingFocusId = useRef<number | null>(null);
  const focusPending = useCallback(() => {
    const field = pendingFocusId.current !== null && fieldRefs.current.get(pendingFocusId.current);
    if (!field) return;
    pendingFocusId.current = null;
    field.focus();
  }, []);

  const setRows = useCallback((next: Row[], focusId?: number) => {
    rowsRef.current = next;
    if (focusId !== undefined) pendingFocusId.current = focusId;
    setRowsState(next);
    onRowsChangeRef.current?.(next);
    setCanUndo(history.canUndo);
    setCanRedo(history.canRedo);
  }, [history]);

  /** Records an undo step, then shows `next`. */
  const change = useCallback((next: Row[], kind: Change, focusId?: number) => {
    history.record(rowsRef.current, kind);
    setRows(next, focusId);
  }, [history, setRows]);

  useEffect(focusPending, [rows, focusPending]);

  const handleLiveChange = useCallback((id: number, latex: string) => {
    const cur = rowsRef.current;
    const before = cur.find(r => r.id === id)?.latex;
    if (before === undefined || before === latex) return;
    const kind: Change = latex.length > before.length ? { kind: 'typing', row: id } : { kind: 'step' };
    change(cur.map(r => r.id === id ? { ...r, latex } : r), kind);
  }, [change]);

  const handleCommit = useCallback((id: number, latex: string) => {
    if (!latex.trim()) return;
    const cur = rowsRef.current;
    const idx = cur.findIndex(r => r.id === id);
    if (idx === -1) return;

    const updated = cur.map(r => r.id === id ? { ...r, latex, committed: true } : r);
    // Like Desmos, ↵ opens a new row right below, unless that row is already empty.
    const next = updated[idx + 1];
    if (next && !next.latex.trim()) {
      change(updated, { kind: 'step' }, next.id);
      return;
    }
    // A sheet holds at most MAX_ROWS rows (the database's limit): the row is entered, with no new one below.
    if (updated.length >= MAX_ROWS) {
      change(updated, { kind: 'step' });
      return;
    }
    const newRow = makeRow();
    change([...updated.slice(0, idx + 1), newRow, ...updated.slice(idx + 1)], { kind: 'step' }, newRow.id);
  }, [change]);

  const handleDelete = useCallback((id: number) => {
    const cur = rowsRef.current;
    if (cur.length <= 1) return; // always keep at least one row
    const idx = cur.findIndex(r => r.id === id);
    if (idx === -1) return;
    const next = cur.filter(r => r.id !== id);
    change(next, { kind: 'step' }, next[Math.max(0, idx - 1)].id);
  }, [change]);

  const registerField = useCallback((id: number, handle: FieldHandle | null) => {
    if (handle) fieldRefs.current.set(id, handle);
    else fieldRefs.current.delete(id);
    focusPending();
  }, [focusPending]);

  const handleFocus = useCallback((id: number) => {
    activeMfRef.current = fieldRefs.current.get(id) ?? null;
    // Bind a commit thunk for this row so Keypad's ↵ button can trigger it
    activeCommitRef.current = () => {
      const latex = fieldRefs.current.get(id)?.getLatex() ?? '';
      handleCommit(id, latex);
    };
  }, [handleCommit]);

  const canClear = !isBlank(rows);

  const handleClearHistory = useCallback(() => {
    if (isBlank(rowsRef.current)) return;
    change([makeRow()], { kind: 'step' });
  }, [change]);

  /** Shows an undone or redone state, focusing the first row it changes. */
  const restore = useCallback((target: Row[] | null) => {
    if (!target) return;
    const before = rowsRef.current;
    const changed = target.find(row => before.find(r => r.id === row.id)?.latex !== row.latex) ?? target[target.length - 1];
    setRows(target, changed.id);
  }, [setRows]);

  const handleUndo = useCallback(() => restore(history.undo(rowsRef.current)), [history, restore]);
  const handleRedo = useCallback(() => restore(history.redo(rowsRef.current)), [history, restore]);

  // ⌘Z / ⌘⇧Z / Ctrl+Y, as in Desmos
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) handleUndo();
      else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) handleRedo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleUndo, handleRedo]);

  const handleNavigate = useCallback((id: number, direction: 'up' | 'down') => {
    const cur = rowsRef.current;
    const idx = cur.findIndex(r => r.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= cur.length) return;
    const target = fieldRefs.current.get(cur[targetIdx].id);
    if (target) target.focus();
  }, []);

  return (
    <div data-calculator className={cn('flex flex-col overflow-hidden bg-background', className)}>
      <HistoryArea
        entries={entries}
        definitions={definitions}
        defined={defined}
        onCommit={handleCommit}
        onLiveChange={handleLiveChange}
        onDelete={handleDelete}
        onFocus={handleFocus}
        onNavigate={handleNavigate}
        onSwitchForm={handleSwitchForm}
        registerField={registerField}
      />
      <Keypad
        mathfieldRef={activeMfRef}
        commitRef={activeCommitRef}
        modes={modes}
        onModesChange={handleModesChange}
        onClearHistory={handleClearHistory}
        canClear={canClear}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    </div>
  );
}
