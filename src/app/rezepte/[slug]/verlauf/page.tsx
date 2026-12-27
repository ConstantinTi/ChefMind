import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getRecipe } from '@/services/recipes';
import { listRevisions, type Revision } from '@/services/revisions';
import { restoreRevisionAction } from '@/app/actions';
import { formatQuantity } from '@/domain/units/format';
import { SubmitButton } from '@/components/forms';
import { Card } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verlauf' };

const TRIGGERS: Record<Revision['trigger'], string> = {
  start: 'Ausgangsstand',
  adjust: 'Angepasst',
  editor: 'Bearbeitet',
  mcp: 'Über MCP geändert',
  restore: 'Wiederhergestellt',
};

export default async function HistoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const recipe = await getRecipe((await params).slug);
  if (!recipe) notFound();
  const revisions = await listRevisions(recipe.id);

  return (
    <article>
      <nav className="mb-4 text-sm">
        <Link href={`/rezepte/${recipe.slug}`} className="text-muted hover:text-ink">← {recipe.title}</Link>
      </nav>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Verlauf</h1>

      {revisions.length === 0 ? (
        <p className="text-sm text-muted">Dieses Rezept wurde noch nicht geändert.</p>
      ) : (
        <ol className="space-y-3">
          {revisions.map((revision, index) => (
            <li key={revision.id}>
              <Card className="p-4">
                <p className="text-sm font-semibold">
                  {TRIGGERS[revision.trigger]}
                  <span className="ml-2 font-normal text-muted">
                    {revision.createdAt.toLocaleString('de-DE', {
                      dateStyle: 'medium', timeStyle: 'short', timeZone: process.env.TZ ?? 'Europe/Berlin',
                    })}
                  </span>
                  {index === 0 ? <span className="ml-2 font-normal text-accent">aktuell</span> : null}
                </p>
                {revision.instruction ? <p className="mt-1 text-sm">„{revision.instruction}“</p> : null}

                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-muted">
                    Stand ansehen — {revision.content.title}, für {revision.content.baseServings}
                  </summary>
                  <ul className="mt-2 list-inside list-disc">
                    {(revision.content.ingredients ?? []).map((ing, i) => (
                      <li key={i}>
                        {formatQuantity(ing.quantity)} {ing.name}
                        {ing.preparation ? `, ${ing.preparation}` : ''}
                      </li>
                    ))}
                  </ul>
                  <ol className="mt-2 list-inside list-decimal space-y-1">
                    {(revision.content.steps ?? []).map((step, i) => <li key={i}>{step.text}</li>)}
                  </ol>
                </details>

                {index > 0 ? (
                  <form action={restoreRevisionAction.bind(null, recipe.id, revision.id)} className="mt-3">
                    <SubmitButton>Diesen Stand wiederherstellen</SubmitButton>
                  </form>
                ) : null}
              </Card>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
