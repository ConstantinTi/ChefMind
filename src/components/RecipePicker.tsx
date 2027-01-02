'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { searchRecipeChoices, type RecipeChoice } from '@/domain/recipe/search';
import { inputClassCompact } from './ui';

/**
 * A searchable replacement for `<select name="recipeId">`.
 *
 * Submits the id through a hidden input, so the server action sees exactly what
 * the select used to send. Not a `<datalist>`: that submits the title, which is
 * not unique.
 */
export function RecipePicker({ recipes }: { recipes: RecipeChoice[] }) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // With a recipe chosen the field holds its full title; reopening should then
  // offer everything again rather than that single hit.
  const matches = open ? searchRecipeChoices(recipes, selectedId ? '' : query) : [];

  // Text alone is not a choice. Without this the form would submit without a
  // recipe and fail on the server.
  useEffect(() => {
    inputRef.current?.setCustomValidity(selectedId ? '' : 'Bitte ein Rezept aus der Liste wählen.');
  }, [selectedId]);

  // React resets the form after a successful action, which only reaches
  // uncontrolled fields. Otherwise the last recipe would stay selected.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const clear = () => { setQuery(''); setSelectedId(''); setOpen(false); };
    form.addEventListener('reset', clear);
    return () => form.removeEventListener('reset', clear);
  }, []);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function show() {
    if (open) return;
    setActive(0);
    setOpen(true);
  }

  function choose(recipe: RecipeChoice) {
    setSelectedId(recipe.id);
    setQuery(recipe.title);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return show();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => Math.max(0, Math.min(matches.length - 1, i + step)));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const match = matches[active];
      if (match) choose(match);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input type="hidden" name="recipeId" value={selectedId} />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Rezept suchen"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Rezept suchen …"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelectedId('');
          setActive(0);
          setOpen(true);
        }}
        onFocus={(e) => { e.target.select(); show(); }}
        onClick={show}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={`${inputClassCompact} text-xs`}
      />
      {open ? (
        <div
          // Keeps the focus in the field, so blur does not close the list
          // before the click on an entry arrives.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-card shadow-lg"
        >
          <ul ref={listRef} id={listId} role="listbox" aria-label="Rezepte">
            {matches.map((recipe, i) => (
              <li
                key={recipe.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={recipe.id === selectedId}
                onClick={() => choose(recipe)}
                className={`cursor-pointer px-2.5 py-2.5 text-xs hover:bg-accent-soft ${i === active ? 'bg-accent-soft' : ''} ${recipe.id === selectedId ? 'font-semibold' : ''}`}
              >
                {recipe.title}
              </li>
            ))}
          </ul>
          {matches.length === 0 ? (
            <p role="status" className="px-2.5 py-2.5 text-xs text-muted">Kein Rezept gefunden.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
