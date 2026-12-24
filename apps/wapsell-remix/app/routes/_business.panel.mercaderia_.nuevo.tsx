import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData } from 'react-router';
import { ArrowLeft, ArrowRight, Camera, Check, Plus, Printer, QrCode, ScanLine, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { CameraScanner } from '~/components/panel/InventoryScan';
import { StatusPill } from '~/components/panel/PageParts';
import { shrink } from '~/components/panel/ProductPhotos';
import { formatMoney, parseArsNumber } from '~/utils/format';
import { UNITS, catalogAbilities, categoryOptions, markupLabel, markupOf, type Hierarchy } from '~/utils/catalog';
import {
  ATTRIBUTE_NAME_MAX,
  ATTRIBUTE_VALUE_MAX,
  MAX_ATTRIBUTES,
  QUICK_CREATE_PATH,
  QUICK_STEPS,
  codeLookupPath,
  fillFromSuggestion,
  missingCategoryLabel,
  qrByDefault,
  quickCreatePayload,
  stepOfMessage,
  type Attribute,
  type CodeLookup,
  type MissingCategory,
  type QuickStep,
} from '~/utils/quick-create';

export const meta: MetaFunction = () => [{ title: 'Nuevo producto · Wapsell' }];

const BACK = '/panel/mercaderia';
const PHOTO_FAILED = 'No pudimos subir la foto.';
const PHOTOS_ACTION = '/panel/mercaderia/fotos';

/** SSD-CAT-ALTA-001 CAT-V14: only who may create products (OWNER, ADMIN — D-CAT-09 A) sees it. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const me = await getCurrentUser(token);
  if (!catalogAbilities(me?.rol ?? '').createProducts) throw redirect(BACK);
  const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia').catch(() => null);
  return data({ hierarchy: hierarchy ?? { familias: [], subfamilias: [], tipos: [], subtipos: [] }, available: hierarchy !== null });
}

type QrView = { identificadorId: string; token: string; codigo: string; url: string };
type Saved = { producto: { id: string; nombre: string; codigoInterno: string }; qr: QrView | null; repetido: boolean };
type ActionData =
  | { ok: true; intent: 'quickCreate'; saved: Saved }
  | { ok: true; intent: 'createCategory'; subfamiliaId: string; message: string }
  | { ok: true; intent: 'lookupCode'; codigo: string; lookup: CodeLookup }
  | { ok: false; intent: string; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, intent, message }, { status });
  try {
    // D-ALTA-09 A: the category that is missing is created right here.
    if (intent === 'createCategory') {
      const nombre = String(form.get('nombre') ?? '').trim();
      if (!nombre) return fail('Escribí el nombre de la categoría.');
      const created = await apiRequest<{ subfamilias: Array<{ id: string }> }>(token, '/catalogo/jerarquia/categorias', {
        method: 'POST',
        body: JSON.stringify({ nombre }),
      });
      return data<ActionData>({ ok: true, intent, subfamiliaId: created.subfamilias[0]?.id ?? '', message: `Categoría «${nombre}» creada.` });
    }
    // D-ALTA-04 A: the code read, looked up in the business and in the base catalogs.
    if (intent === 'lookupCode') {
      const codigo = String(form.get('codigo') ?? '').trim();
      if (!codigo) return fail('Leé o escribí un código.');
      const lookup = await apiRequest<CodeLookup>(token, codeLookupPath(codigo));
      return data<ActionData>({ ok: true, intent, codigo, lookup });
    }
    // D-ALTA-09 A: the suggested category the business lacks, created when the person confirms.
    if (intent === 'createSuggestedCategory') {
      return data<ActionData>(await createSuggested(token, form));
    }
    if (intent === 'quickCreate') {
      const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
      const built = quickCreatePayload(Object.fromEntries(form.entries()), hierarchy);
      if (!built.ok) return fail(built.message);
      const saved = await apiRequest<Saved>(token, QUICK_CREATE_PATH, { method: 'POST', body: JSON.stringify(built.body) });
      return data<ActionData>({ ok: true, intent, saved });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const isGeneral = (name: string) => name.trim().toLowerCase() === 'general';

/** Creates the suggested category (and its subcategory) and answers as a created category. */
async function createSuggested(token: string, form: FormData): Promise<ActionData> {
  const intent = 'createCategory';
  const familia = String(form.get('familia') ?? '').trim();
  const subcategoria = String(form.get('subcategoria') ?? '').trim();
  let familiaId = String(form.get('familiaId') ?? '').trim();
  let subfamiliaId = '';
  if (!familiaId) {
    if (!familia) return { ok: false, intent, message: 'Escribí el nombre de la categoría.' };
    const created = await apiRequest<{ id: string; subfamilias: Array<{ id: string }> }>(token, '/catalogo/jerarquia/categorias', {
      method: 'POST',
      body: JSON.stringify({ nombre: familia }),
    });
    familiaId = created.id;
    // A new category comes with its «General» subcategory.
    if (isGeneral(subcategoria) || !subcategoria) subfamiliaId = created.subfamilias[0]?.id ?? '';
  }
  if (!subfamiliaId) {
    const made = await apiRequest<{ id: string }>(token, `/catalogo/jerarquia/categorias/${encodeURIComponent(familiaId)}/subcategorias`, {
      method: 'POST',
      body: JSON.stringify({ nombre: subcategoria || 'General' }),
    });
    subfamiliaId = made.id;
  }
  const label = missingCategoryLabel({ familiaId, familia, subcategoria: subcategoria || 'General' });
  return { ok: true, intent, subfamiliaId, message: `Categoría «${label}» creada.` };
}

/** An attribute row of the form; the id keeps each row stable while rows come and go. */
type DraftAttribute = Attribute & { id: number };
let attributeSeq = 0;
const newAttribute = (): DraftAttribute => ({ id: ++attributeSeq, nombre: '', valor: '' });

/** Sends the photo of the product just created; says what went wrong, or null. */
async function uploadPhoto(productId: string, photo: File): Promise<string | null> {
  try {
    const body = new FormData();
    body.append('intent', 'upload');
    body.append('productoId', productId);
    body.append('respuesta', 'json');
    body.append('archivo', await shrink(photo), photo.name || 'foto.jpg');
    const response = await fetch(PHOTOS_ACTION, { method: 'POST', body, headers: { Accept: 'application/json' } });
    const result = (await response.json()) as { ok: boolean; message: string };
    return result.ok ? null : result.message;
  } catch {
    return PHOTO_FAILED;
  }
}

const stepClass = (index: number, step: number) => {
  if (index === step) return 'is-current';
  return index < step ? 'is-done' : undefined;
};

function saveLabel(uploading: boolean, saving: boolean) {
  if (uploading) return 'Subiendo la foto…';
  return saving ? 'Guardando…' : 'Guardar producto';
}

type Draft = {
  nombre: string;
  marca: string;
  subfamiliaId: string;
  unidadBase: string;
  atributos: DraftAttribute[];
  codigo: string;
  /** null: follow the default of D-ALTA-10 (on only without a code). */
  crearQr: boolean | null;
  costo: string;
  precioMinorista: string;
};

const EMPTY: Draft = {
  nombre: '',
  marca: '',
  subfamiliaId: '',
  unidadBase: 'UNIDAD',
  atributos: [],
  codigo: '',
  crearQr: null,
  costo: '',
  precioMinorista: '',
};

const amountOk = (value: string) => {
  const amount = parseArsNumber(value);
  return amount !== null && amount > 0;
};

/** What stops the step from moving on, or null; `codeIssue` is what the code lookup said. */
function blocker(step: QuickStep, draft: Draft, codeIssue: string | null = null): string | null {
  if (step === 'codigo' && codeIssue) return codeIssue;
  if (step === 'datos') {
    if (!draft.nombre.trim()) return 'Escribí el nombre del producto.';
    if (!draft.subfamiliaId) return 'Elegí una categoría.';
  }
  if (step === 'precio' && (!amountOk(draft.costo) || !amountOk(draft.precioMinorista))) {
    return 'Cargá el costo y el precio de venta (números mayores a cero).';
  }
  return null;
}

/**
 * SSD-CAT-ALTA-001 stage 1 — «Nuevo producto» in a few steps: photo, data, code (camera or
 * scanner gun), price, and save. The product, its code and its QR are saved together
 * (POST /catalogo/productos/alta-rapida); the photo goes up right after.
 */
export default function QuickCreatePage() {
  const { hierarchy, available } = useLoaderData<typeof loader>();
  const save = useFetcher<ActionData>();
  // A new key per product, so «Cargar otro» starts without the last product's answers.
  const [round, setRound] = useState(0);
  const categoryFetcher = useFetcher<ActionData>({ key: `quick-category-${round}` });
  const lookup = useFetcher<ActionData>({ key: `quick-lookup-${round}` });
  const [step, setStep] = useState(0);
  // What the last code lookup found, and how many fields it filled.
  const [found, setFound] = useState<{ codigo: string; result: CodeLookup; filled: number } | null>(null);
  const [missing, setMissing] = useState<MissingCategory | null>(null);
  // A read from the scanner gun moves on by itself when there is nothing to review.
  const advance = useRef(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState<{ saved: Saved; photoProblem: string | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  // One key per product: a retry of the same save never makes it twice (BR-ALTA-010).
  const key = useRef<string | null>(null);

  const current = QUICK_STEPS[step].key;
  const set = (changes: Partial<Draft>) => setDraft((value) => ({ ...value, ...changes }));
  const crearQr = draft.crearQr ?? qrByDefault(draft.codigo);
  const options = categoryOptions(hierarchy);
  const categoryName = options.flatMap((o) => o.subcategories).find((s) => s.id === draft.subfamiliaId)?.label ?? '';
  const codeFound = found && found.codigo === draft.codigo.trim() ? found : null;
  const codeIssue = codeFound?.result.existente
    ? `Ese código ya es de «${codeFound.result.existente.nombre}».`
    : (codeFound?.result.problema ?? null);

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // The category just created is picked for the product.
  useEffect(() => {
    const answer = categoryFetcher.data;
    if (answer?.ok && answer.intent === 'createCategory' && answer.subfamiliaId) {
      set({ subfamiliaId: answer.subfamiliaId });
      setMissing(null);
    }
  }, [categoryFetcher.data]);

  // The code lookup answered: stop on a product the business has, or fill the empty fields.
  useEffect(() => {
    const answer = lookup.data;
    if (!answer) return;
    const moveOn = advance.current;
    advance.current = false;
    if (!answer.ok) {
      setNotice(answer.message);
      return;
    }
    if (answer.intent !== 'lookupCode') return;
    const { codigo, lookup: result } = answer;
    if (!result.sugerencia) {
      setFound({ codigo, result, filled: 0 });
      if (moveOn && !result.existente && !result.problema) next();
      return;
    }
    const filled = fillFromSuggestion(draft, result.sugerencia);
    setDraft((value) => ({
      ...value,
      ...filled.changes,
      atributos: [...value.atributos, ...filled.atributos.map((item) => ({ ...newAttribute(), ...item }))],
    }));
    if (filled.missing) setMissing(filled.missing);
    setFound({ codigo, result, filled: filled.count });
    // CAT-V14: what a suggestion brought is reviewed in step 2 before saving (BR-ALTA-002).
    if (filled.count > 0) {
      setNotice(null);
      setStep(QUICK_STEPS.findIndex((s) => s.key === 'datos'));
    }
    // Only a new answer fills the form.
  }, [lookup.data]);

  const findCode = (code: string, moveOn: boolean) => {
    const codigo = code.trim();
    if (!codigo) return;
    advance.current = moveOn;
    lookup.submit({ intent: 'lookupCode', codigo }, { method: 'post' });
  };
  const looking = lookup.state !== 'idle';

  // Saved: the photo goes up now, then the success screen.
  useEffect(() => {
    const answer = save.data;
    if (!answer) return;
    if (!answer.ok) {
      setNotice(answer.message);
      const back = QUICK_STEPS.findIndex((s) => s.key === stepOfMessage(answer.message));
      if (back >= 0) setStep(back);
      return;
    }
    if (answer.intent !== 'quickCreate') return;
    let cancelled = false;
    const finish = (photoProblem: string | null) => {
      if (cancelled) return;
      setUploading(false);
      setDone({ saved: answer.saved, photoProblem });
    };
    if (photo) {
      setUploading(true);
      uploadPhoto(answer.saved.producto.id, photo).then(finish, () => finish(PHOTO_FAILED));
    } else {
      finish(null);
    }
    return () => {
      cancelled = true;
    };
    // Only a new answer starts the upload.
  }, [save.data]);

  function next() {
    const problem = blocker(current, draft, codeIssue);
    setNotice(problem);
    if (!problem) setStep((value) => Math.min(value + 1, QUICK_STEPS.length - 1));
  }
  const previous = () => {
    setNotice(null);
    setStep((value) => Math.max(value - 1, 0));
  };

  const submit = () => {
    for (const [index, item] of QUICK_STEPS.entries()) {
      const problem = blocker(item.key, draft, codeIssue);
      if (problem) {
        setNotice(problem);
        setStep(index);
        return;
      }
    }
    key.current ??= crypto.randomUUID();
    const form = new FormData();
    form.append('intent', 'quickCreate');
    form.append('claveIdempotencia', key.current);
    form.append('nombre', draft.nombre);
    form.append('marca', draft.marca);
    form.append('subfamiliaId', draft.subfamiliaId);
    form.append('unidadBase', draft.unidadBase);
    form.append('atributos', JSON.stringify(draft.atributos.map(({ nombre, valor }) => ({ nombre, valor }))));
    form.append('codigo', draft.codigo);
    // F1e E4: a product made from a base suggestion stays linked to it and gets its updates.
    const baseItem = codeFound?.result.sugerencia?.itemId;
    if (baseItem) form.append('catalogoBaseItemId', baseItem);
    form.append('crearQr', String(crearQr));
    form.append('costo', draft.costo);
    form.append('precioMinorista', draft.precioMinorista);
    setNotice(null);
    save.submit(form, { method: 'post' });
  };

  const restart = () => {
    key.current = null;
    setDraft(EMPTY);
    setPhoto(null);
    setDone(null);
    setNotice(null);
    setFound(null);
    setMissing(null);
    setRound((value) => value + 1);
    setStep(0);
  };

  const saving = save.state !== 'idle' || uploading;

  if (done) {
    const { producto, qr, repetido } = done.saved;
    return (
      <div className="ws-page">
        <section className="ws-card ws-quick__done" aria-labelledby="quick-done">
          <span className="ws-quick__done-icon" aria-hidden="true">
            <Check size={28} />
          </span>
          <h1 id="quick-done" className="ws-card__title">
            {repetido ? `«${producto.nombre}» ya estaba guardado.` : `Listo: «${producto.nombre}» quedó guardado.`}
          </h1>
          <p className="ws-page__lead">
            Código interno {producto.codigoInterno}.{qr ? ' Ya tiene su QR para imprimir la etiqueta.' : ''}
          </p>
          {done.photoProblem && (
            <p className="ws-alert" role="alert">
              El producto se guardó, pero la foto no: {done.photoProblem} Podés subirla desde el producto.
            </p>
          )}
          <div className="ws-quick__actions">
            {qr && (
              <Link className="ws-button ws-button--primary ws-button--auto" to={`/panel/inventario/etiquetas/${producto.id}`}>
                <Printer size={16} aria-hidden="true" /> Imprimir etiqueta
              </Link>
            )}
            <button type="button" className={`ws-button ws-button--auto ${qr ? 'ws-button--outline' : 'ws-button--primary'}`} onClick={restart}>
              <Plus size={16} aria-hidden="true" /> Cargar otro
            </button>
            <Link className="ws-button ws-button--outline ws-button--auto" to={`${BACK}?p=${producto.id}`}>
              Ver producto
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="ws-page">
      <div className="ws-page__head">
        <div className="ws-page__titles">
          <Link className="ws-link" to={BACK}>
            <ArrowLeft size={14} aria-hidden="true" /> Productos
          </Link>
          <h1 className="ws-page__title">Nuevo producto</h1>
          <p className="ws-page__lead">En pocos pasos: foto, datos, código y precio.</p>
        </div>
        <div className="ws-page__actions">
          <Link className="ws-button ws-button--outline ws-button--auto" to={`${BACK}?nuevo=1`}>
            Prefiero cargarlo a mano
          </Link>
        </div>
      </div>

      {!available && (
        <p className="ws-alert" role="alert">
          No pudimos cargar las categorías. Probá de nuevo en unos minutos.
        </p>
      )}

      <ol className="ws-quick__steps" aria-label="Pasos">
        {QUICK_STEPS.map((item, index) => (
          <li key={item.key} className={stepClass(index, step)} aria-current={index === step ? 'step' : undefined}>
            <span className="ws-quick__step-number">{index < step ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
            {item.label}
          </li>
        ))}
      </ol>

      <section className="ws-card ws-quick" aria-labelledby="quick-step-title">
        {current === 'foto' && (
          <PhotoStep photo={photo} preview={preview} onPhoto={setPhoto} />
        )}
        {current === 'datos' && (
          <DataStep
            draft={draft}
            set={set}
            options={options}
            categoryFetcher={categoryFetcher}
            missing={missing}
            onDismissMissing={() => setMissing(null)}
            finder={<CodeFinder draft={draft} set={set} onFind={(code) => findCode(code, false)} looking={looking} found={codeFound} />}
          />
        )}
        {current === 'codigo' && (
          <CodeStep
            draft={draft}
            set={set}
            crearQr={crearQr}
            onNext={next}
            onFind={findCode}
            looked={codeFound !== null}
            note={<LookupNote looking={looking} found={codeFound} />}
          />
        )}
        {current === 'precio' && <PriceStep draft={draft} set={set} />}
        {current === 'revisar' && (
          <ReviewStep draft={draft} preview={preview} categoryName={categoryName} crearQr={crearQr} />
        )}

        {notice && (
          <p className="ws-alert" role="alert">
            {notice}
          </p>
        )}

        <div className="ws-quick__nav">
          {step > 0 ? (
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={previous} disabled={saving}>
              <ArrowLeft size={16} aria-hidden="true" /> Atrás
            </button>
          ) : (
            <span />
          )}
          {current === 'revisar' ? (
            <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={submit} disabled={saving || !available}>
              <Check size={16} aria-hidden="true" /> {saveLabel(uploading, saving)}
            </button>
          ) : (
            <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={next}>
              {current === 'foto' && !photo ? 'Seguir sin foto' : 'Siguiente'} <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function PhotoStep({ photo, preview, onPhoto }: Readonly<{ photo: File | null; preview: string | null; onPhoto: (file: File | null) => void }>) {
  return (
    <>
      <h2 id="quick-step-title" className="ws-card__title">
        Sacale una foto al producto
      </h2>
      <p className="ws-page__lead">Que se vea la etiqueta de frente. La foto queda como foto principal del producto.</p>
      {preview ? (
        <figure className="ws-quick__photo">
          <img src={preview} alt="Foto del producto" />
          <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => onPhoto(null)}>
            <X size={16} aria-hidden="true" /> Sacar otra
          </button>
        </figure>
      ) : (
        <label className="ws-quick__photo-pick">
          <Camera size={32} aria-hidden="true" />
          <span>Tocá para sacar la foto o elegirla</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="ws-visually-hidden"
            onChange={(event) => onPhoto(event.currentTarget.files?.[0] ?? null)}
          />
        </label>
      )}
      {photo && <p className="ws-field__hint">{photo.name}</p>}
    </>
  );
}

type FetcherOf = ReturnType<typeof useFetcher<ActionData>>;

function DataStep({
  draft,
  set,
  options,
  categoryFetcher,
  missing,
  onDismissMissing,
  finder,
}: Readonly<{
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
  options: ReturnType<typeof categoryOptions>;
  categoryFetcher: FetcherOf;
  missing: MissingCategory | null;
  onDismissMissing: () => void;
  finder: ReactNode;
}>) {
  const [newCategory, setNewCategory] = useState(options.length === 0);
  const answer = categoryFetcher.data;
  useEffect(() => {
    if (answer?.ok && answer.intent === 'createCategory') setNewCategory(false);
  }, [answer]);

  // D-ALTA-09 A: the suggested category comes first; choosing another one brings the usual fields.
  const offerMissing = missing !== null && !draft.subfamiliaId;
  const changeAttribute = (id: number, changes: Partial<Attribute>) =>
    set({ atributos: draft.atributos.map((item) => (item.id === id ? { ...item, ...changes } : item)) });

  return (
    <>
      <h2 id="quick-step-title" className="ws-card__title">
        Datos del producto
      </h2>
      {finder}
      <label className="ws-field">
        <span className="ws-field__label">Nombre</span>
        <span className="ws-field__control">
          <input value={draft.nombre} onChange={(e) => set({ nombre: e.currentTarget.value })} placeholder="Ej.: Vino Malbec 750 ml" />
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Marca (opcional)</span>
        <span className="ws-field__control">
          <input value={draft.marca} onChange={(e) => set({ marca: e.currentTarget.value })} />
        </span>
      </label>

      {offerMissing && (
        <categoryFetcher.Form method="post" className="ws-quick__suggested">
          <input type="hidden" name="intent" value="createSuggestedCategory" />
          <input type="hidden" name="familiaId" value={missing.familiaId ?? ''} />
          <input type="hidden" name="familia" value={missing.familia} />
          <input type="hidden" name="subcategoria" value={missing.subcategoria} />
          <p>
            La categoría «{missingCategoryLabel(missing)}» no existe en tus productos. ¿La creamos?
          </p>
          <div className="ws-quick__actions">
            <button className="ws-button ws-button--primary ws-button--auto" disabled={categoryFetcher.state !== 'idle'}>
              Crearla
            </button>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={onDismissMissing}>
              Elegir otra
            </button>
          </div>
        </categoryFetcher.Form>
      )}
      {offerMissing ? null : newCategory ? (
        <categoryFetcher.Form method="post" className="ws-form ws-form--inline">
          <input type="hidden" name="intent" value="createCategory" />
          <label className="ws-field">
            <span className="ws-field__label">Nueva categoría</span>
            <span className="ws-field__control">
              <input name="nombre" required maxLength={80} placeholder="Ej.: Bebidas" />
            </span>
          </label>
          <button className="ws-button ws-button--primary ws-button--auto" disabled={categoryFetcher.state !== 'idle'}>
            Crear categoría
          </button>
          {options.length > 0 && (
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setNewCategory(false)}>
              Cancelar
            </button>
          )}
        </categoryFetcher.Form>
      ) : (
        <label className="ws-field">
          <span className="ws-field__label">Categoría</span>
          <span className="ws-field__control">
            <select value={draft.subfamiliaId} onChange={(e) => set({ subfamiliaId: e.currentTarget.value })}>
              <option value="">Elegí una categoría</option>
              {options.map(({ familia, subcategories }) => (
                <optgroup key={familia.id} label={familia.nombre}>
                  {subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </span>
          <button type="button" className="ws-link ws-quick__inline-link" onClick={() => setNewCategory(true)}>
            ¿No está? Crear una categoría nueva
          </button>
        </label>
      )}
      {answer?.ok && answer.intent === 'createCategory' && <output className="ws-success-note">{answer.message}</output>}
      {answer && !answer.ok && (
        <p className="ws-alert" role="alert">
          {answer.message}
        </p>
      )}

      <label className="ws-field">
        <span className="ws-field__label">Se vende por</span>
        <span className="ws-field__control">
          <select value={draft.unidadBase} onChange={(e) => set({ unidadBase: e.currentTarget.value })}>
            {UNITS.map((unit) => (
              <option key={unit.value} value={unit.value}>
                {unit.label}
              </option>
            ))}
          </select>
        </span>
      </label>

      <fieldset className="ws-quick__attributes">
        <legend>Atributos (opcional)</legend>
        <p className="ws-field__hint">Por ejemplo: Contenido · 750 cc, Color · Bordo.</p>
        {draft.atributos.map((item, index) => (
          <div className="ws-quick__attribute" key={item.id}>
            <input
              aria-label={`Atributo ${index + 1}`}
              placeholder="Contenido"
              maxLength={ATTRIBUTE_NAME_MAX}
              value={item.nombre}
              onChange={(e) => changeAttribute(item.id, { nombre: e.currentTarget.value })}
            />
            <input
              aria-label={`Valor del atributo ${index + 1}`}
              placeholder="750 cc"
              maxLength={ATTRIBUTE_VALUE_MAX}
              value={item.valor}
              onChange={(e) => changeAttribute(item.id, { valor: e.currentTarget.value })}
            />
            <button
              type="button"
              className="ws-button ws-button--outline ws-button--auto"
              aria-label={`Quitar atributo ${index + 1}`}
              onClick={() => set({ atributos: draft.atributos.filter((row) => row.id !== item.id) })}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
        {draft.atributos.length < MAX_ATTRIBUTES && (
          <button
            type="button"
            className="ws-button ws-button--outline ws-button--auto"
            onClick={() => set({ atributos: [...draft.atributos, newAttribute()] })}
          >
            <Plus size={16} aria-hidden="true" /> Agregar atributo
          </button>
        )}
      </fieldset>
    </>
  );
}

function CodeStep({
  draft,
  set,
  crearQr,
  onNext,
  onFind,
  looked,
  note,
}: Readonly<{
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
  crearQr: boolean;
  onNext: () => void;
  onFind: (code: string, moveOn: boolean) => void;
  looked: boolean;
  note: ReactNode;
}>) {
  const [camera, setCamera] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  // Ready for the scanner gun as soon as the step opens.
  useEffect(() => codeInput.current?.focus(), []);
  // The scanner gun types the code and presses Enter: the code is looked up first, then it moves on.
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (draft.codigo.trim() && !looked) onFind(draft.codigo, true);
      else onNext();
    }
  };
  return (
    <>
      <h2 id="quick-step-title" className="ws-card__title">
        Código de barras o QR
      </h2>
      <p className="ws-page__lead">Leelo con la pistola, con la cámara, o escribilo. Si no tiene, seguí: le hacemos un QR.</p>
      <label className="ws-field">
        <span className="ws-field__label">Código</span>
        <span className="ws-field__control">
          <input
            value={draft.codigo}
            onChange={(e) => set({ codigo: e.currentTarget.value })}
            onKeyDown={onKey}
            inputMode="text"
            autoComplete="off"
            placeholder="Apuntá la pistola acá"
            ref={codeInput}
          />
        </span>
      </label>
      <div className="ws-quick__actions">
        <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setCamera((value) => !value)}>
          <ScanLine size={16} aria-hidden="true" /> {camera ? 'Cerrar cámara' : 'Leer con la cámara'}
        </button>
        {draft.codigo && (
          <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => set({ codigo: '' })}>
            <X size={16} aria-hidden="true" /> Borrar código
          </button>
        )}
      </div>
      {camera && (
        <CameraScanner
          onCode={(code) => {
            set({ codigo: code });
            setCamera(false);
            onFind(code, false);
          }}
        />
      )}
      {note}
      <label className="ws-check">
        <input type="checkbox" checked={crearQr} onChange={(e) => set({ crearQr: e.currentTarget.checked })} />
        <span>
          <QrCode size={16} aria-hidden="true" /> Crearle un QR de Wapsell para imprimir su etiqueta
        </span>
      </label>
      <p className="ws-field__hint">
        {draft.codigo ? 'Ya tiene código: el QR es opcional.' : 'Sin código propio, el QR es la forma de escanearlo después.'}
      </p>
    </>
  );
}

/** CAT-V14: what the code lookup said, read aloud politely (no role=status). */
function LookupNote({ looking, found }: Readonly<{ looking: boolean; found: { result: CodeLookup; filled: number } | null }>) {
  if (looking) return <p className="ws-field__hint" aria-live="polite">Buscando el código…</p>;
  if (!found) return null;
  const { existente, problema, sugerencia } = found.result;
  if (existente) {
    return (
      <p className="ws-alert" aria-live="polite">
        Ya existe «{existente.nombre}» con ese código.{' '}
        <Link className="ws-link" to={`${BACK}?p=${existente.id}`}>
          Abrir producto
        </Link>
      </p>
    );
  }
  if (problema) {
    return (
      <p className="ws-alert" aria-live="polite">
        {problema}
      </p>
    );
  }
  if (!sugerencia) {
    return (
      <p className="ws-field__hint" aria-live="polite">
        No está en los catálogos de Wapsell: completá los datos a mano.
      </p>
    );
  }
  return (
    <p className="ws-quick__source" aria-live="polite">
      <StatusPill tone="secondary">Del catálogo Wapsell</StatusPill>{' '}
      {found.filled > 0
        ? `Completamos ${found.filled === 1 ? 'un dato' : `${found.filled} datos`} con «${sugerencia.catalogo}». Revisalos antes de seguir.`
        : `Está en «${sugerencia.catalogo}»; ya tenías esos datos cargados.`}
    </p>
  );
}

/** Step 2: read the code first and the base catalogs fill the data (D-ALTA-04 A). */
function CodeFinder({
  draft,
  set,
  onFind,
  looking,
  found,
}: Readonly<{
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
  onFind: (code: string) => void;
  looking: boolean;
  found: { result: CodeLookup; filled: number } | null;
}>) {
  const [camera, setCamera] = useState(false);
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onFind(draft.codigo);
    }
  };
  return (
    <div className="ws-quick__finder">
      <label className="ws-field">
        <span className="ws-field__label">¿Tiene código de barras? Leelo y completamos los datos</span>
        <span className="ws-field__control">
          <input
            value={draft.codigo}
            onChange={(e) => set({ codigo: e.currentTarget.value })}
            onKeyDown={onKey}
            inputMode="text"
            autoComplete="off"
            placeholder="Código de barras (opcional)"
          />
        </span>
      </label>
      <div className="ws-quick__actions">
        <button
          type="button"
          className="ws-button ws-button--outline ws-button--auto"
          onClick={() => onFind(draft.codigo)}
          disabled={looking || !draft.codigo.trim()}
        >
          Buscar
        </button>
        <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setCamera((value) => !value)}>
          <ScanLine size={16} aria-hidden="true" /> {camera ? 'Cerrar cámara' : 'Leer con la cámara'}
        </button>
      </div>
      {camera && (
        <CameraScanner
          onCode={(code) => {
            set({ codigo: code });
            setCamera(false);
            onFind(code);
          }}
        />
      )}
      <LookupNote looking={looking} found={found} />
    </div>
  );
}

function PriceStep({ draft, set }: Readonly<{ draft: Draft; set: (changes: Partial<Draft>) => void }>) {
  const cost = parseArsNumber(draft.costo);
  const price = parseArsNumber(draft.precioMinorista);
  const markup = cost && price ? markupOf(price, cost) : null;
  return (
    <>
      <h2 id="quick-step-title" className="ws-card__title">
        Precio
      </h2>
      <label className="ws-field">
        <span className="ws-field__label">Costo</span>
        <span className="ws-field__control">
          <input inputMode="decimal" value={draft.costo} onChange={(e) => set({ costo: e.currentTarget.value })} placeholder="$ 0" />
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Precio de venta</span>
        <span className="ws-field__control">
          <input inputMode="decimal" value={draft.precioMinorista} onChange={(e) => set({ precioMinorista: e.currentTarget.value })} placeholder="$ 0" />
        </span>
        {markup !== null && <span className="ws-field__hint">{markupLabel(markup)}</span>}
      </label>
    </>
  );
}

function ReviewStep({
  draft,
  preview,
  categoryName,
  crearQr,
}: Readonly<{ draft: Draft; preview: string | null; categoryName: string; crearQr: boolean }>) {
  const attributes = draft.atributos.filter((a) => a.nombre.trim() && a.valor.trim());
  const units = UNITS.find((u) => u.value === draft.unidadBase)?.label ?? draft.unidadBase;
  return (
    <>
      <h2 id="quick-step-title" className="ws-card__title">
        Revisá y guardá
      </h2>
      <div className="ws-quick__review">
        {preview ? <img src={preview} alt="Foto del producto" /> : <span className="ws-quick__no-photo">Sin foto</span>}
        <dl className="ws-quick__summary">
          <dt>Nombre</dt>
          <dd>{draft.nombre}</dd>
          {draft.marca.trim() && (
            <>
              <dt>Marca</dt>
              <dd>{draft.marca}</dd>
            </>
          )}
          <dt>Categoría</dt>
          <dd>{categoryName}</dd>
          <dt>Se vende por</dt>
          <dd>{units}</dd>
          {attributes.length > 0 && (
            <>
              <dt>Atributos</dt>
              <dd>{attributes.map((a) => `${a.nombre}: ${a.valor}`).join(' · ')}</dd>
            </>
          )}
          <dt>Código</dt>
          <dd>{draft.codigo.trim() || 'No tiene'}</dd>
          <dt>QR de Wapsell</dt>
          <dd>{crearQr ? 'Sí, se crea al guardar' : 'No'}</dd>
          <dt>Costo</dt>
          <dd>{formatMoney(String(parseArsNumber(draft.costo) ?? 0))}</dd>
          <dt>Precio de venta</dt>
          <dd>{formatMoney(String(parseArsNumber(draft.precioMinorista) ?? 0))}</dd>
        </dl>
      </div>
    </>
  );
}
