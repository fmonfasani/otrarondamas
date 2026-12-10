import { Form, useFetcher, useNavigate } from 'react-router';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Clock, Search, TrendingUp, X } from 'lucide-react';
import { formatMoney } from '~/utils/format';
import type { ExplorerSuggestions } from '~/utils/explorer';
import { clearRecent, readRecent, saveRecent } from '~/utils/search-history';
import { trackP02 } from '~/utils/tiendas';

type Option = { key: string; href: string; label: string; detail: string; kind: string; icon?: 'recent' | 'popular' };
type Group = { title: string; options: Option[]; clearable?: boolean };

const searchLink = (q: string) => `/buscar?q=${encodeURIComponent(q)}`;

/** Groups for the empty box: the customer's recent searches, then what people search most. */
export function idleGroups(recent: readonly string[], popular: readonly string[]): Group[] {
  const seen = new Set(recent.map((r) => r.toLocaleLowerCase('es')));
  const pop = popular.filter((p) => !seen.has(p.toLocaleLowerCase('es'))).slice(0, 6);
  return [
    ...(recent.length ? [{ title: 'Búsquedas recientes', clearable: true, options: recent.map((r) => ({ key: `r-${r}`, href: searchLink(r), label: r, detail: '', kind: 'reciente', icon: 'recent' as const })) }] : []),
    ...(pop.length ? [{ title: 'Lo más buscado', options: pop.map((p) => ({ key: `t-${p}`, href: searchLink(p), label: p, detail: '', kind: 'popular', icon: 'popular' as const })) }] : []),
  ];
}

/** Groups while typing: stores, brands and products, each under its own heading. */
export function suggestionGroups(data: ExplorerSuggestions | undefined): Group[] {
  if (!data) return [];
  const groups: Group[] = [
    { title: 'Tiendas', options: data.negocios.map((n) => ({ key: `n-${n.slug}`, href: `/tienda/${n.slug}`, label: n.nombre, detail: n.rubro ?? 'Negocio', kind: 'tienda' })) },
    { title: 'Marcas', options: data.marcas.map((m) => ({ key: `m-${m}`, href: `/buscar?marca=${encodeURIComponent(m)}`, label: m, detail: 'Marca', kind: 'marca' })) },
    {
      title: 'Productos',
      options: data.productos.map((p) => ({
        key: `p-${p.tienda.slug}-${p.productoId}`,
        href: `/tienda/${p.tienda.slug}/producto/${p.productoId}`,
        label: p.nombre,
        detail: `${formatMoney(p.precio)} · ${p.tienda.nombre}`,
        kind: 'producto',
      })),
    },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/**
 * P02-02 Búsqueda global — Wapsell's search box (Inicio, Tiendas and /buscar). Empty, it offers
 * the customer's recent searches (kept only in this browser) and what people search most. From two
 * letters it suggests stores, brands and products, grouped; Enter searches every store. The list is
 * a listbox driven with the arrows, Enter and Escape; without JavaScript it is a plain search form.
 * `keep` carries the filters already chosen into a new search.
 */
export function ExplorerSearch({
  defaultValue = '',
  keep = [],
  popular = [],
  from = 'explorar',
  placeholder = 'Buscá tiendas, productos o marcas',
}: Readonly<{ defaultValue?: string; keep?: Array<[string, string]>; popular?: readonly string[]; from?: string; placeholder?: string }>) {
  const fetcher = useFetcher<ExplorerSuggestions>();
  const navigate = useNavigate();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => setValue(defaultValue), [defaultValue]);
  useEffect(() => setRecent(readRecent()), []);

  const q = value.trim();
  useEffect(() => {
    if (q.length < 2 || q === defaultValue) return;
    const timer = window.setTimeout(() => {
      fetcher.load(`/explorar/sugerencias?q=${encodeURIComponent(q)}`);
      setOpen(true);
      setActive(-1);
    }, 220);
    return () => window.clearTimeout(timer);
    // Only the typed text triggers a new lookup.
  }, [value]);

  // Only the suggestions of what is typed now, never those of the previous text.
  const data = fetcher.data?.q === q ? fetcher.data : undefined;
  const typing = q.length >= 2;
  const groups = typing ? suggestionGroups(data) : idleGroups(recent, popular);
  const options = groups.flatMap((g) => g.options);
  const loading = typing && !data && fetcher.state !== 'idle';
  const nothing = typing && Boolean(data) && options.length === 0;
  const showList = open && (options.length > 0 || loading || nothing);

  const pick = (option: Option) => {
    setOpen(false);
    trackP02('search_suggestion_selected', { from, tipo: option.kind });
    setRecent(saveRecent(option.kind === 'producto' || option.kind === 'tienda' ? q || option.label : option.label));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!showList || options.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + options.length) % options.length);
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      pick(options[active]);
      navigate(options[active].href);
    }
  };

  let index = -1;
  return (
    <Form
      method="get"
      action="/buscar"
      className="wx-search"
      role="search"
      onSubmit={() => {
        setOpen(false);
        if (q) setRecent(saveRecent(q));
        trackP02('search_submitted', { from, largo: q.length });
      }}
    >
      <Search size={18} aria-hidden="true" />
      {keep.map(([k, v]) => (
        <input key={`${k}-${v}`} type="hidden" name={k} value={v} />
      ))}
      <input
        ref={input}
        type="search"
        name="q"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setOpen(true);
          if (!started.current) {
            started.current = true;
            trackP02('search_started', { from });
          }
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        maxLength={100}
      />
      {value ? (
        <button
          type="button"
          className="wx-search__clear"
          aria-label="Borrar lo escrito"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setValue('');
            setActive(-1);
            setOpen(true);
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
      {showList ? (
        <div className="wx-suggest" id={listId} role="listbox" aria-label="Sugerencias">
          {loading && options.length === 0 ? <p className="wx-suggest__note">Buscando…</p> : null}
          {nothing ? (
            <p className="wx-suggest__note">
              Sin sugerencias para «{q}». Tocá buscar para ver todos los resultados.
            </p>
          ) : null}
          {groups.map((group) => (
            <div key={group.title} role="group" aria-label={group.title}>
              <div className="wx-suggest__head">
                <span aria-hidden="true">{group.title}</span>
                {group.clearable ? (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      clearRecent();
                      setRecent([]);
                      setActive(-1);
                      trackP02('search_history_cleared', { from });
                    }}
                  >
                    Borrar
                  </button>
                ) : null}
              </div>
              {group.options.map((option) => {
                index += 1;
                return (
                  <div key={option.key} id={`${listId}-${index}`} role="option" aria-selected={index === active} className="wx-suggest__item">
                    {/* mouseDown keeps the focus, so the list does not close before the tap lands. */}
                    <a href={option.href} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(option)}>
                      <span>
                        {option.icon === 'recent' ? <Clock size={14} aria-hidden="true" /> : null}
                        {option.icon === 'popular' ? <TrendingUp size={14} aria-hidden="true" /> : null}
                        {option.label}
                      </span>
                      {option.detail ? <small>{option.detail}</small> : null}
                    </a>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </Form>
  );
}
