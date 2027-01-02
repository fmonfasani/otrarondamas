import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Form, Link, useLocation, useNavigate, useNavigation } from 'react-router';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { parseArsNumber } from '~/utils/format';
import {
  appliedFilters,
  cleared,
  hrefOf,
  isOn,
  isUseful,
  optionsMatching,
  toggled,
  withValue,
  type ListSearchDefinition,
  type RangeFilter,
  type SearchOption,
  type SearchOptions,
  type SearchSuggestion,
} from '~/utils/list-search';

/** How long to wait after the last key before searching. */
const TYPING_MS = 300;
/** From this many options on, a filter has its own search box. */
const LONG_LIST = 8;

/**
 * The search in the address: the one being loaded, if any, so what was tapped shows as chosen at
 * once and a second tap adds to the first one instead of replacing it.
 */
export function useListParams(): { params: URLSearchParams; loading: boolean } {
  const location = useLocation();
  const { location: next, formMethod } = useNavigation();
  const loading = next !== undefined && next.pathname === location.pathname && (formMethod ?? 'GET').toUpperCase() === 'GET';
  return { params: new URLSearchParams(loading ? next.search : location.search), loading };
}

type Props = Readonly<{
  definition: ListSearchDefinition;
  options: SearchOptions;
  suggestions: readonly SearchSuggestion[];
  total: number;
  /** A number for a quick chip that is not an option of a filter (e.g. «Precio a revisar»). */
  counts?: Readonly<Record<string, number>>;
  /** What goes under the options of a filter, e.g. the link to manage the categories. */
  footers?: Readonly<Record<string, ReactNode>>;
  /** What picks every row, at the left of the total. */
  picker?: ReactNode;
}>;

/**
 * SSD-SRC-001: the one search of every list. Search box, quick chips, filters with several values,
 * every filter in a sheet, what is applied (each one removable), the total and the order. A screen
 * only gives its definition; nothing here knows what is being listed.
 */
export function ListSearch({ definition: def, options, suggestions, total, counts = {}, footers = {}, picker }: Props) {
  const { params, loading } = useListParams();
  const navigate = useNavigate();
  const sheet = useRef<HTMLDialogElement>(null);
  // Tapping outside closes the sheet too, besides Escape and its buttons: a click on the backdrop
  // lands on the dialog itself.
  useEffect(() => {
    const dialog = sheet.current;
    const outside = (event: MouseEvent) => {
      if (event.target === dialog) dialog?.close();
    };
    dialog?.addEventListener('click', outside);
    return () => dialog?.removeEventListener('click', outside);
  }, []);
  const go = (next: URLSearchParams, replace = false) => navigate(hrefOf(next), { replace, preventScrollReset: true });
  const applied = appliedFilters(params, def, options);
  const labelOf = (key: string) => def.filters.find((f) => f.key === key)?.label ?? key;
  const text = params.get('q') ?? '';
  const orders = def.orders.filter((o) => !o.onlyWithText || text);

  const list = (key: string, autoFocus = false) => (
    <FilterOptions
      label={labelOf(key)}
      options={options[key] ?? []}
      chosen={params.getAll(key)}
      onToggle={(value) => go(toggled(params, key, value))}
      footer={footers[key]}
      autoFocus={autoFocus}
    />
  );

  return (
    <div className="ws-search" aria-busy={loading}>
      <div className="ws-search__top">
        <SearchBox def={def} params={params} suggestions={suggestions} go={go} />
        <button type="button" className="ws-search__open" onClick={() => sheet.current?.showModal()} aria-haspopup="dialog">
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span>Filtros</span>
          {applied.length > 0 && <Count n={applied.length} label={applied.length === 1 ? 'puesto' : 'puestos'} />}
        </button>
      </div>

      <div className="ws-search__row" role="group" aria-label="Filtros rápidos">
        {def.quick.map((chip) => {
          const on = isOn(params, chip.key, chip.value);
          const n = counts[`${chip.key}:${chip.value}`] ?? options[chip.key]?.find((o) => o.valor === chip.value)?.cantidad ?? 0;
          // Nothing to see behind it and not chosen: it would only take room.
          if (!on && n === 0) return null;
          return (
            <Link
              key={`${chip.key}:${chip.value}`}
              to={hrefOf(toggled(params, chip.key, chip.value))}
              preventScrollReset
              className="ws-search__chip"
              aria-current={on ? 'true' : undefined}
            >
              {chip.label} <small>{n}</small>
            </Link>
          );
        })}
        {def.buttons
          .filter((key) => isUseful(key, options, params))
          .map((key) => (
            <FilterButton key={key} label={labelOf(key)} chosen={params.getAll(key).length}>
              {list(key, true)}
            </FilterButton>
          ))}
      </div>

      {applied.length > 0 && (
        <div className="ws-search__applied" role="group" aria-label="Filtros puestos">
          {applied.map((filter) => (
            <Link key={filter.id} to={hrefOf(filter.without)} preventScrollReset className="ws-search__on">
              <span>
                {filter.group && <i>{filter.group}: </i>}
                {filter.label}
              </span>
              <X size={16} aria-hidden="true" />
              <span className="ws-visually-hidden">Quitar este filtro</span>
            </Link>
          ))}
          <Link to={hrefOf(cleared(params, def))} preventScrollReset className="ws-link ws-search__clear">
            Limpiar todo
          </Link>
        </div>
      )}

      <div className="ws-search__head">
        <div className="ws-search__total">
          {picker}
          <output>
            <b>{total}</b> {total === 1 ? def.noun[0] : def.noun[1]}
          </output>
        </div>
        <label className="ws-search__order">
          <span className="ws-visually-hidden">Ordenar por</span>
          <select
            value={orders.find((o) => o.value === params.get('orden'))?.value ?? orders[0].value}
            onChange={(event) => go(withValue(params, 'orden', event.currentTarget.value === orders[0].value ? null : event.currentTarget.value))}
          >
            {orders.map((order) => (
              <option key={order.value} value={order.value}>
                {order.label}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label>
      </div>

      <dialog
        ref={sheet}
        className="ws-search__sheet"
        aria-label="Filtros"
      >
        <div className="ws-search__sheet-in">
          <header>
            <h2>Filtros</h2>
            <button type="button" className="ws-icon-button" onClick={() => sheet.current?.close()} aria-label="Cerrar">
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div className="ws-search__sheet-body">
            {def.filters
              .filter((f) => isUseful(f.key, options, params))
              .map((filter) => (
                <details key={filter.key} open={params.getAll(filter.key).length > 0 || undefined}>
                  <summary>
                    {filter.label}
                    {params.getAll(filter.key).length > 0 && <Count n={params.getAll(filter.key).length} label="elegidos" />}
                  </summary>
                  {list(filter.key)}
                </details>
              ))}
            {def.ranges.map((range) => (
              <Range key={range.min} range={range} params={params} go={go} />
            ))}
            {def.choices.map((choice) => (
              <fieldset key={choice.key} className="ws-search__choice">
                <legend>{choice.label}</legend>
                {choice.options.map((option) => (
                  <label key={option.value} className="ws-search__chip">
                    <input
                      type="radio"
                      name={`filtro-${choice.key}`}
                      checked={(params.get(choice.key) ?? choice.fallback) === option.value}
                      onChange={() => go(withValue(params, choice.key, option.value === choice.fallback ? null : option.value))}
                    />
                    {option.label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <footer>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => go(cleared(params, def))} disabled={applied.length === 0 && !text}>
              Limpiar todo
            </button>
            <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={() => sheet.current?.close()}>
              {loading ? 'Buscando…' : `Ver ${total} ${total === 1 ? def.noun[0] : def.noun[1]}`}
            </button>
          </footer>
        </div>
      </dialog>
    </div>
  );
}

function Count({ n, label }: Readonly<{ n: number; label: string }>) {
  return (
    <span className="ws-search__count">
      {n}
      <span className="ws-visually-hidden"> {label}</span>
    </span>
  );
}

/** The text: searches by itself shortly after the last key, and suggests filters with that name. */
function SearchBox({
  def,
  params,
  suggestions,
  go,
}: Readonly<{ def: ListSearchDefinition; params: URLSearchParams; suggestions: readonly SearchSuggestion[]; go: (next: URLSearchParams, replace?: boolean) => void }>) {
  const inAddress = params.get('q') ?? '';
  const [typed, setTyped] = useState(inAddress);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef(inAddress);
  // The text changed from outside (a filter taken out, going back): the box follows it.
  useEffect(() => {
    if (inAddress === sent.current) return;
    sent.current = inAddress;
    setTyped(inAddress);
  }, [inAddress]);
  const search = (text: string) => {
    sent.current = text.trim();
    // Without text there is nothing to be «more alike» to.
    const next = withValue(params, 'q', text.trim());
    if (!text.trim() && next.get('orden') === 'relevancia') next.delete('orden');
    go(next, true);
  };
  const latest = useRef(search);
  latest.current = search;
  useEffect(() => {
    if (typed.trim() === sent.current) return;
    const timer = setTimeout(() => latest.current(typed), TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const shown = open && typed.trim() === inAddress && inAddress !== '' ? suggestions : [];
  return (
    <Form
      method="get"
      role="search"
      className="ws-search__box"
      onSubmit={(event) => {
        event.preventDefault();
        setOpen(false);
        if (typed.trim() !== sent.current) search(typed);
      }}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      {/* Without JavaScript the form is sent as it is: the filters go along. */}
      {[...params].map(([key, value], i) => (key === 'q' || key === 'pagina' ? null : <input key={`${key}-${i}`} type="hidden" name={key} value={value} />))}
      <Search size={20} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        name="q"
        value={typed}
        onChange={(event) => {
          setTyped(event.currentTarget.value);
          setOpen(true);
        }}
        placeholder={def.placeholder}
        aria-label={`Buscar ${def.noun[1]}`}
        autoComplete="off"
        maxLength={100}
      />
      {typed && (
        <button
          type="button"
          className="ws-search__erase"
          aria-label="Borrar lo escrito"
          onClick={() => {
            setTyped('');
            search('');
            input.current?.focus();
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {shown.length > 0 && (
        <ul className="ws-search__suggested" aria-label="Filtrar por">
          {shown.map((s) => (
            <li key={`${s.filtro}:${s.valor}`}>
              <button
                type="button"
                onClick={() => {
                  // The filter takes the place of the text that named it.
                  sent.current = '';
                  setTyped('');
                  setOpen(false);
                  const next = withValue(params, 'q', null);
                  go(isOn(next, s.filtro, s.valor) ? next : toggled(next, s.filtro, s.valor));
                }}
              >
                <span>{s.etiqueta}</span>
                <small>
                  {def.filters.find((f) => f.key === s.filtro)?.label} · {s.cantidad}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Form>
  );
}

/** A filter with its own button: a list under it, or a sheet from the bottom on a phone. */
function FilterButton({ label, chosen, children }: Readonly<{ label: string; chosen: number; children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div
      className="ws-search__filter"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" className={chosen ? 'is-on' : undefined} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {label}
        {chosen > 0 && <Count n={chosen} label="elegidos" />}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <>
          <div className="ws-search__scrim" aria-hidden="true" />
          <div ref={menu} id={id} className="ws-search__menu" role="group" aria-label={label}>
            <div className="ws-search__menu-head">
              <b>{label}</b>
              <button type="button" className="ws-link" onClick={() => setOpen(false)}>
                Listo
              </button>
            </div>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

function FilterOptions({
  label,
  options,
  chosen,
  onToggle,
  footer,
  autoFocus,
}: Readonly<{ label: string; options: readonly SearchOption[]; chosen: readonly string[]; onToggle: (value: string) => void; footer?: ReactNode; autoFocus?: boolean }>) {
  const [typed, setTyped] = useState('');
  const box = useRef<HTMLInputElement>(null);
  // On a phone the keyboard would cover the list, so only with a mouse.
  useEffect(() => {
    if (autoFocus && window.matchMedia('(pointer: fine)').matches) box.current?.focus();
  }, [autoFocus]);
  const matching = optionsMatching(options, typed);
  return (
    <>
      {options.length >= LONG_LIST && (
        <input
          ref={box}
          type="search"
          className="ws-search__find"
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          placeholder="Buscar en la lista"
          aria-label={`Buscar en ${label}`}
        />
      )}
      <div className="ws-search__options">
        {matching.map((option) => (
          <label key={option.valor} className={`ws-search__option${option.cantidad === 0 ? ' is-empty' : ''}`}>
            <input type="checkbox" checked={chosen.includes(option.valor)} onChange={() => onToggle(option.valor)} />
            <span>{option.etiqueta}</span>
            <small>{option.cantidad}</small>
          </label>
        ))}
        {matching.length === 0 && <p className="ws-meta">Ninguna opción con ese nombre.</p>}
      </div>
      {footer && <div className="ws-search__foot">{footer}</div>}
    </>
  );
}

/** From and to; applies when leaving the box or with Enter. */
function Range({ range, params, go }: Readonly<{ range: RangeFilter; params: URLSearchParams; go: (next: URLSearchParams) => void }>) {
  const isDate = range.kind === 'date';
  const apply = (key: string, raw: string) => {
    if (isDate) {
      // A day half typed is not one yet: the box gives it empty.
      if ((raw || null) !== params.get(key)) go(withValue(params, key, raw || null));
      return;
    }
    const amount = parseArsNumber(raw);
    const value = amount !== null && amount >= 0 ? String(amount) : null;
    if (value !== params.get(key)) go(withValue(params, key, value));
  };
  return (
    <fieldset className="ws-search__range">
      <legend>{range.label}</legend>
      {(
        [
          [range.min, 'Desde'],
          [range.max, 'Hasta'],
        ] as const
      ).map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            // A new value from outside («Limpiar todo») starts the box again.
            key={params.get(key) ?? ''}
            type={isDate ? 'date' : 'text'}
            inputMode={isDate ? undefined : 'decimal'}
            defaultValue={isDate ? (params.get(key) ?? '') : (params.get(key) ?? '').replace('.', ',')}
            onBlur={(event) => apply(key, event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') apply(key, event.currentTarget.value);
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}
