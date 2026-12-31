'use client';

import { useState } from 'react';
import { planDinnersAction, planIdeaAction, suggestWeekAction } from '@/app/actions';
import type { Dish, PlannedDish } from '@/domain/planning/suggest';
import { Spinner } from './forms';
import { Badge, buttonClass, Card, formatDateShort, formatMinutes, inputClass } from './ui';

type RowState =
  | { status: 'open' }
  | { status: 'working' }
  | { status: 'planned' | 'occupied' | 'failed'; message: string | null };

interface Row extends PlannedDish { state: RowState }

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return WEEKDAY.format(new Date(y!, m! - 1, d!));
};

const NETWORK_ERROR = 'Keine Verbindung zum Server.';

/**
 * Suggests dinners for the free evenings of a week.
 *
 * The proposal lives only in this component. Nothing reaches the plan before
 * "Übernehmen", so discarding one costs nothing and leaves nothing behind.
 */
export function WeekSuggestion({ weekStart, freeEvenings, aiConfigured }: {
  weekStart: string; freeEvenings: number; aiConfigured: boolean;
}) {
  const [wishes, setWishes] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [spares, setSpares] = useState<Dish[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'suggest' | 'plan' | null>(null);

  if (!rows && freeEvenings === 0) return null;

  async function suggest() {
    setBusy('suggest');
    setNotice(null);
    try {
      const result = await suggestWeekAction({ weekStart, wishes });
      setRows(result.dishes.map((d) => ({ ...d, state: { status: 'open' } })));
      setSpares(result.spares);
      setNotice(result.notice);
    } catch {
      setNotice(NETWORK_ERROR);
    } finally {
      setBusy(null);
    }
  }

  function setState(date: string, state: RowState) {
    setRows((current) => current?.map((r) => (r.date === date ? { ...r, state } : r)) ?? null);
  }

  /** The dish swapped out goes to the back of the queue, so nothing is lost. */
  function swap(row: Row) {
    const [next, ...rest] = spares;
    if (!next || !rows) return;
    setRows(rows.map((r) => (r.date === row.date ? { ...r, dish: next } : r)));
    setSpares([...rest, row.dish]);
  }

  async function planIdea(row: Row) {
    if (row.dish.kind !== 'idea') return;
    setState(row.date, { status: 'working' });
    try {
      setState(row.date, await planIdeaAction({ date: row.date, idea: row.dish, wishes }));
    } catch {
      setState(row.date, { status: 'failed', message: NETWORK_ERROR });
    }
  }

  async function planOwn(own: Row[]) {
    own.forEach((r) => setState(r.date, { status: 'working' }));
    try {
      const results = await planDinnersAction({
        entries: own.flatMap((r) => (r.dish.kind === 'own' ? [{ date: r.date, recipeId: r.dish.recipeId }] : [])),
      });
      results.forEach((result) => setState(result.date, result));
    } catch {
      own.forEach((r) => setState(r.date, { status: 'failed', message: NETWORK_ERROR }));
    }
  }

  async function accept(selected: Row[]) {
    setBusy('plan');
    const own = selected.filter((r) => r.dish.kind === 'own');
    if (own.length) await planOwn(own);
    // One after the other: each recipe takes a while, and each may fail alone.
    for (const row of selected) await planIdea(row);
    setBusy(null);
  }

  function discard() {
    setRows(null);
    setSpares([]);
    setNotice(null);
  }

  const open = rows?.filter((r) => r.state.status === 'open') ?? [];
  const started = rows?.some((r) => r.state.status !== 'open') ?? false;
  const openIdeas = open.filter((r) => r.dish.kind === 'idea').length;

  return (
    <Card className="no-print mb-6 p-4">
      <h2 className="font-semibold">Woche vorschlagen</h2>

      {!rows ? (
        <p className="mt-1 text-sm text-muted">
          Füllt {freeEvenings === 1 ? 'den freien Abend' : `die ${freeEvenings} freien Abende`} aus deiner
          Sammlung{aiConfigured ? ' und ergänzt neue Ideen der KI' : ''}. Geplantes bleibt, wie es ist.
        </p>
      ) : null}

      {!started ? (
        <form
          onSubmit={(event) => { event.preventDefault(); void suggest(); }}
          className="mt-3 flex flex-wrap gap-2"
        >
          {aiConfigured ? (
            <input
              value={wishes}
              onChange={(event) => setWishes(event.target.value)}
              maxLength={200}
              placeholder="Wünsche für neue Ideen, z. B. vegetarisch, schnell"
              aria-label="Wünsche für neue Ideen"
              className={`${inputClass} min-w-[14rem] flex-1`}
            />
          ) : null}
          <button type="submit" disabled={busy !== null} className={buttonClass(rows ? 'secondary' : 'primary')}>
            {busy === 'suggest' ? <><Spinner /> Wird überlegt…</> : rows ? 'Neu vorschlagen' : 'Vorschlag machen'}
          </button>
        </form>
      ) : null}

      <div aria-live="polite">
        {notice ? (
          <p className="mt-3 rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-sm">{notice}</p>
        ) : null}
      </div>

      {rows?.length ? (
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {rows.map((row) => (
            <li key={row.date} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="w-20 shrink-0 text-muted tabular-nums">
                {weekday(row.date)} {formatDateShort(row.date)}
              </span>
              <div className="min-w-[12rem] flex-1">
                <span className="font-medium">{row.dish.title}</span>{' '}
                {row.dish.kind === 'idea' ? <Badge tone="warn">neue Idee der KI</Badge> : null}
                {row.dish.totalMinutes ? (
                  <span className="ml-1 text-xs whitespace-nowrap text-muted">{formatMinutes(row.dish.totalMinutes)}</span>
                ) : null}
                {row.dish.kind === 'idea' && row.dish.description ? (
                  <p className="text-xs text-muted">{row.dish.description}</p>
                ) : null}
              </div>
              <RowControls
                row={row}
                busy={busy !== null}
                canSwap={spares.length > 0}
                onSwap={() => swap(row)}
                onRemove={() => setRows(rows.filter((r) => r.date !== row.date))}
                onRetry={() => void accept([row])}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {rows ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {busy === 'plan' ? (
            <p className="text-sm text-muted">
              <Spinner /> Wird eingeplant. Neue Rezepte brauchen einen Moment, bitte die Seite offen lassen.
            </p>
          ) : (
            <>
              {open.length ? (
                <button type="button" disabled={busy !== null} onClick={() => void accept(open)} className={buttonClass('primary')}>
                  Übernehmen
                </button>
              ) : null}
              <button type="button" disabled={busy !== null} onClick={discard} className={buttonClass('ghost')}>
                {started || !rows.length ? 'Schließen' : 'Verwerfen'}
              </button>
              {openIdeas ? (
                <p className="text-xs text-muted">
                  {openIdeas === 1 ? 'Für die neue Idee' : `Für die ${openIdeas} neuen Ideen`} schreibt
                  die KI beim Übernehmen das ganze Rezept.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function RowControls({ row, busy, canSwap, onSwap, onRemove, onRetry }: {
  row: Row; busy: boolean; canSwap: boolean;
  onSwap: () => void; onRemove: () => void; onRetry: () => void;
}) {
  const { state } = row;
  if (state.status === 'working') return <span className="text-muted"><Spinner /> in Arbeit</span>;
  if (state.status === 'planned') return <span className="text-accent">✓ eingeplant</span>;
  if (state.status === 'occupied') return <span className="text-xs text-muted">{state.message}</span>;
  if (state.status === 'failed') {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-danger">{state.message}</span>
        <button type="button" disabled={busy} onClick={onRetry} className={buttonClass()}>Erneut versuchen</button>
      </span>
    );
  }
  return (
    <span className="flex gap-1">
      <button
        type="button" disabled={busy || !canSwap} onClick={onSwap} className={buttonClass()}
        aria-label={`${row.dish.title} tauschen`}
      >
        Tauschen
      </button>
      <button
        type="button" disabled={busy} onClick={onRemove} className={buttonClass('ghost')}
        aria-label={`${row.dish.title} weglassen`}
      >
        Weglassen
      </button>
    </span>
  );
}
