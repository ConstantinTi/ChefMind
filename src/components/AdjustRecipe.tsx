'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { applyAdjustmentAction, proposeAdjustmentAction } from '@/app/actions';
import type { Proposal } from '@/domain/recipe/adjust';
import { Spinner } from './forms';
import { buttonClass, Card } from './ui';

const MARKS = { add: '+', change: '~', remove: '−' } as const;

/**
 * Change a recipe by saying what you did differently. The model only proposes;
 * nothing is saved before the cook has seen the list and accepted it.
 */
export function AdjustRecipe({ recipeId, servings }: { recipeId: string; servings: number }) {
  const router = useRouter();
  const [instruction, setInstruction] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reset = () => { setProposal(null); setError(null); };

  const propose = () => startTransition(async () => {
    reset();
    const result = await proposeAdjustmentAction({ recipeId, instruction, servings });
    if ('error' in result) setError(result.error ?? null);
    else setProposal(result.proposal);
  });

  const apply = (p: Proposal) => startTransition(async () => {
    const result = await applyAdjustmentAction({
      recipeId, instruction, version: p.version, changes: p.changes,
    });
    if ('error' in result) {
      setError(result.error ?? null);
      return;
    }
    setInstruction('');
    reset();
    // A new title means a new address.
    router.replace(`/rezepte/${result.slug}`);
    router.refresh();
  });

  const changesIngredients = Boolean(proposal?.changes.ingredients.length);

  return (
    <Card className="no-print mb-6 p-3">
      <label htmlFor="adjust" className="mb-1.5 block text-sm font-semibold">Rezept anpassen</label>
      <textarea
        id="adjust"
        rows={2}
        maxLength={2000}
        value={instruction}
        disabled={pending}
        onChange={(e) => { setInstruction(e.target.value); reset(); }}
        placeholder="Was hast du anders gemacht? z. B. „Olivenöl statt Butter und doppelt so viel Knoblauch“"
        className="w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm focus:border-accent"
      />

      {!proposal ? (
        <button
          type="button"
          onClick={propose}
          disabled={pending || instruction.trim().length < 3}
          className={`${buttonClass('secondary')} mt-2`}
        >
          {pending ? <><Spinner /> Wird angepasst…</> : 'Anpassen'}
        </button>
      ) : null}

      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}

      {proposal ? (
        <div className="mt-3" aria-live="polite">
          {proposal.warnings.length ? (
            <ul className="mb-2 rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-sm">
              {proposal.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : null}

          {proposal.lines.length ? (
            <ul className="space-y-1.5 text-sm">
              {proposal.lines.map((line, i) => (
                <li key={i} className="flex gap-2">
                  <span aria-hidden className="w-3 shrink-0 font-semibold text-accent">{MARKS[line.type]}</span>
                  <span>
                    <span className="text-muted">{line.label}: </span>
                    {line.before ? <del className="text-muted">{line.before}</del> : null}
                    {line.before && line.after ? ' → ' : null}
                    {line.after}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Daraus ergibt sich keine Änderung. Formuliere es genauer.
            </p>
          )}

          {changesIngredients ? (
            <p className="mt-2 text-xs text-muted">
              Vorhandene Nährwerte werden nicht neu berechnet und können danach abweichen.
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            {proposal.lines.length ? (
              <button type="button" onClick={() => apply(proposal)} disabled={pending} className={buttonClass('primary')}>
                {pending ? <><Spinner /> Wird gespeichert…</> : 'Übernehmen'}
              </button>
            ) : null}
            <button type="button" onClick={reset} disabled={pending} className={buttonClass('ghost')}>
              Verwerfen
            </button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
