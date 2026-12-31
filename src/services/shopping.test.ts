import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The client opens its file on import, so the path has to be set before the
// imports below run — otherwise this test would write into the real database.
const dir = mkdtempSync(join(tmpdir(), 'chefmind-test-'));
vi.stubEnv('CHEFMIND_DB_PATH', join(dir, 'test.db'));

const { db } = await import('@/db/client');
const { shoppingListItems, shoppingLists } = await import('@/db/schema');
const { addShoppingItem, getShoppingList } = await import('./shopping');

beforeAll(() => migrate(db, { migrationsFolder: './drizzle' }));

afterAll(() => {
  db.$client.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function newList(): Promise<string> {
  const [list] = await db.insert(shoppingLists).values({ name: 'Test' })
    .returning({ id: shoppingLists.id });
  return list!.id;
}

describe('addShoppingItem', () => {
  it('files hand-typed items into the same aisles as recipe ingredients', async () => {
    const listId = await newList();
    await addShoppingItem({ listId, label: 'Hackfleisch', display: '500 g' });
    await addShoppingItem({ listId, label: 'Bananen', display: '' });
    await addShoppingItem({ listId, label: 'Geburtstagskarte', display: '' });

    const list = await getShoppingList({ id: listId });
    expect(list!.groups.map((g) => [g.category, g.items.map((i) => i.label)])).toEqual([
      ['produce', ['Bananen']],
      ['meat_fish', ['Hackfleisch']],
      ['other', ['Geburtstagskarte']],
    ]);
  });

  it('puts a newly opened aisle in shop order, not at the end of the list', async () => {
    const listId = await newList();
    await db.insert(shoppingListItems).values({
      listId, label: 'Mehl', nameNormalized: 'mehl', category: 'dry_goods_baking', sortOrder: 0,
    });
    await addShoppingItem({ listId, label: 'Milch', display: '1 l' });

    const list = await getShoppingList({ id: listId });
    expect(list!.groups.map((g) => g.category)).toEqual(['dairy_eggs', 'dry_goods_baking']);
  });
});
