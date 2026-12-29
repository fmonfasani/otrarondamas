import { useEffect, useRef, useState } from 'react';
import { Link, useFetcher, useRevalidator } from 'react-router';
import { Camera, Check, ImagePlus, Layers, PackagePlus, Plus, QrCode, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { formatMoney, parseArsNumber } from '~/utils/format';
import { UNITS, categoryOptions, type Hierarchy } from '~/utils/catalog';
import {
  DOC_MAX_PHOTOS,
  IVA_RATES,
  LETTERS,
  SHEET_PHOTO_MAX_SIDE,
  addPhotos,
  comboBodyFrom,
  expandCombo,
  uploadProblem,
  draftShortage,
  internalTaxes,
  keptCost,
  suggestedPrice,
  linesWithoutProduct,
  DEFAULT_MARKUP,
  randomKey,
  draftTotal,
  emptyLine,
  headerFromQr,
  headerFromReading,
  readingWarnings,
  supplierToMake,
  type SupplierToMake,
  linesFromReading,
  looksLikeArcaQr,
  mergeReadLines,
  loadBodyFrom,
  orderBodyFrom,
  QUANTITY_FORMATS,
  quantityLabel,
  withFormat,
  type AiStatus,
  type ComboPart,
  type QuantityFormat,
  type SupplierFormat,
  type DocumentReading,
  type InboxItem,
  type DraftHeader,
  type CostRule,
  type DraftLine,
  type MatchedProduct,
  type ProductToReview,
} from '~/utils/document-loading';
import { activeSuppliers, purchaseNumberLabel, type Purchase, type RecentDocument, type Supplier } from '~/utils/inventory';
import type { DocumentLoadingAnswer } from '~/routes/_business.panel.compras_.documentos_.carga';
import { ArrivalScan } from './ArrivalScan';
import { DocumentAiReader } from './DocumentAiReader';
import { FiscalFootEditor } from './FiscalFootEditor';
import { SupplierDocumentInbox } from './SupplierDocumentInbox';
import { CameraScanner, readQrFromPhoto, type ScannerLabels } from './InventoryScan';
import { shrink } from './ProductPhotos';
import { arcaPill } from '~/utils/arca-check';

const ACTION = '/panel/compras/documentos/carga';

const QR_SCANNER: ScannerLabels = {
  start: 'Escanear el QR con la cámara',
  hint: 'Apuntá al QR de ARCA de la factura. Cuando lo lea, tocá «Usar». Si no hace foco, sacale una foto a la factura: el QR se lee de la foto.',
  confirm: 'Usar',
};

/** A photo or PDF, reduced when it is a photo, to keep with the document. */
async function lighter(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const blob = await shrink(file, SHEET_PHOTO_MAX_SIDE);
  if (blob === file) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: blob.type || 'image/jpeg' });
}

type Product = Pick<MatchedProduct, 'id' | 'nombre' | 'codigoInterno' | 'controlaVencimiento'> & { costo: string };

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

const emptyHeader = (): DraftHeader => ({
  proveedorId: '',
  compraId: '',
  tipo: 'FACTURA',
  letra: 'A',
  numero: '',
  fecha: today(),
  vencimiento: '',
  importe: '',
  cae: '',
  caeVencimiento: '',
  impuestosInternos: '',
  percepciones: '',
  sinAutorizacion: false,
  preciosSinIva: false,
  motivo: '',
  notas: '',
});

/** The category select's choices to make one while creating the product. */
const NEW_CATEGORY = 'nueva';
const NEW_SUB = 'nueva-en:';

/** What the route needs to make the category or subcategory typed, or the one chosen. */
function newCategoryFields(draft: { subfamiliaId: string; nuevaCategoria: string; nuevaSubcategoria: string }): Record<string, string> {
  if (draft.subfamiliaId === NEW_CATEGORY) {
    return { subfamiliaId: '', nuevaCategoria: draft.nuevaCategoria.trim(), nuevaSubcategoria: draft.nuevaSubcategoria.trim() };
  }
  if (draft.subfamiliaId.startsWith(NEW_SUB)) {
    return { subfamiliaId: '', familiaId: draft.subfamiliaId.slice(NEW_SUB.length), nuevaSubcategoria: draft.nuevaSubcategoria.trim() };
  }
  return { subfamiliaId: draft.subfamiliaId };
}

type CategoryFields = { subfamiliaId: string; nuevaCategoria: string; nuevaSubcategoria: string };

/** The name still missing for a new category or subcategory, if any. */
function categoryProblem(value: CategoryFields): string | null {
  if (value.subfamiliaId === NEW_CATEGORY && !value.nuevaCategoria.trim()) return 'Escribí el nombre de la categoría nueva.';
  if (value.subfamiliaId.startsWith(NEW_SUB) && !value.nuevaSubcategoria.trim()) return 'Escribí el nombre de la subcategoría nueva.';
  return null;
}

/** The category of a product made from the document: one there, or a new category or subcategory. */
function CategoryChoice({
  label,
  value,
  onChange,
  categories,
}: {
  label: string;
  value: CategoryFields;
  onChange: (patch: Partial<CategoryFields>) => void;
  categories: ReturnType<typeof categoryOptions>;
}) {
  const isNew = value.subfamiliaId === NEW_CATEGORY;
  return (
    <>
      <select aria-label={label} value={value.subfamiliaId} onChange={(e) => onChange({ subfamiliaId: e.target.value })}>
        <option value="">Categoría</option>
        {categories.map((c) => (
          <optgroup key={c.familia.id} label={c.familia.nombre}>
            {c.subcategories.map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.label}</option>
            ))}
            <option value={`${NEW_SUB}${c.familia.id}`}>+ Subcategoría nueva en {c.familia.nombre}</option>
          </optgroup>
        ))}
        <option value={NEW_CATEGORY}>+ Categoría nueva</option>
      </select>
      {isNew && (
        <input aria-label="Nombre de la categoría nueva" value={value.nuevaCategoria} onChange={(e) => onChange({ nuevaCategoria: e.target.value })} placeholder="Categoría nueva, por ejemplo Cervezas" maxLength={80} />
      )}
      {(isNew || value.subfamiliaId.startsWith(NEW_SUB)) && (
        <input
          aria-label="Nombre de la subcategoría nueva"
          value={value.nuevaSubcategoria}
          onChange={(e) => onChange({ nuevaSubcategoria: e.target.value })}
          placeholder={isNew ? 'Subcategoría (opcional)' : 'Subcategoría nueva'}
          maxLength={80}
        />
      )}
    </>
  );
}

const plain = (value: string | number) => String(Number(value)).replace('.', ',');

/**
 * SSD-PROC-DOC-001 E1 (DOC-V01..V03; D-DOC-05, 06, 08, 09, 12, 13): a supplier's invoice or
 * delivery note, loaded in one step. The ARCA QR fills the header, the lines find their product by
 * the supplier's code (or a barcode, or a name to choose), and «Confirmar» creates or completes the
 * order, adds to the stock what arrived and leaves what is owed. A new product is created first in
 * Mercadería (D-DOC-10), and the photos stay with the document, private.
 */
export function SupplierDocumentLoader({
  suppliers,
  purchases,
  products,
  recent,
  canEdit,
  hierarchy,
  costRule,
  toReview,
  ai = null,
  inbox = [],
}: Readonly<{
  suppliers: Supplier[];
  purchases: Purchase[];
  products: Product[];
  recent: RecentDocument[];
  canEdit: boolean;
  hierarchy: Hierarchy | null;
  costRule: CostRule | null;
  toReview: ProductToReview[];
  ai?: AiStatus | null;
  /** Plan v2 stage G: the documents read in the background, to review. */
  inbox?: InboxItem[];
}>) {
  const qr = useFetcher<DocumentLoadingAnswer>();
  const matcher = useFetcher<DocumentLoadingAnswer>();
  const loader = useFetcher<DocumentLoadingAnswer>();
  const attacher = useFetcher<DocumentLoadingAnswer>();
  const creator = useFetcher<DocumentLoadingAnswer>();
  const batcher = useFetcher<DocumentLoadingAnswer>();
  const [batch, setBatch] = useState<{ subfamiliaId: string; nuevaCategoria: string; nuevaSubcategoria: string; margen: string } | null>(null);
  const reviewer = useFetcher<DocumentLoadingAnswer>();
  const orderer = useFetcher<DocumentLoadingAnswer>();
  const comber = useFetcher<DocumentLoadingAnswer>();
  const [comboing, setComboing] = useState<number | null>(null);
  const [parts, setParts] = useState<ComboPart[]>([]);
  const former = useFetcher<DocumentLoadingAnswer>();
  const supplierMaker = useFetcher<DocumentLoadingAnswer>();
  const [toMake, setToMake] = useState<SupplierToMake | null>(null);
  const [format, setFormat] = useState<SupplierFormat | null>(null);
  const [made, setMade] = useState<Product[]>([]);
  const [creating, setCreating] = useState<number | null>(null);
  const [draft, setDraft] = useState({
    nombre: '',
    subfamiliaId: '',
    unidadBase: 'UNIDAD',
    precio: '',
    vence: false,
    nuevaCategoria: '',
    nuevaSubcategoria: '',
  });
  const revalidator = useRevalidator();
  const [header, setHeader] = useState<DraftHeader>(emptyHeader);
  const [lines, setLines] = useState<DraftLine[]>([emptyLine(0)]);
  const [nextKey, setNextKey] = useState(1);
  const [qrText, setQrText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [qrProblem, setQrProblem] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  /** Plan v2 stage G: the «Por revisar» document being loaded; its photos go with it. */
  const [inboxId, setInboxId] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const matchedKeys = useRef<number[]>([]);

  const set = (patch: Partial<DraftHeader>) => setHeader((h) => ({ ...h, ...patch }));
  const setLine = (key: number, patch: Partial<DraftLine>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const catalog = [...made.filter((m) => !products.some((p) => p.id === m.id)), ...products];
  const product = (id: string) => catalog.find((p) => p.id === id);
  const rule: CostRule = costRule ?? 'CON_IVA';
  const categories = hierarchy ? categoryOptions(hierarchy) : [];
  const hasSupplier = suppliers.some((s) => s.id === header.proveedorId);
  const openOrders = purchases.filter(
    (p) => p.Proveedor.id === header.proveedorId && (p.estado === 'EMITIDA' || p.estado === 'RECEPCION_PARCIAL'),
  );
  const taxes = internalTaxes(header, lines);
  const shortage = draftShortage(lines, header.preciosSinIva, taxes);
  const linesTotal = draftTotal(lines, header.preciosSinIva);
  const internalSum =
    Math.round(lines.reduce((sum, l) => sum + (taxes.get(l.key) ?? 0) * (parseArsNumber(l.cantidad) || 0), 0) * 100) / 100;
  const perceptions = parseArsNumber(header.percepciones) || 0;
  const documentSum = Math.round((linesTotal + internalSum + perceptions) * 100) / 100;
  const total = parseArsNumber(header.importe) || 0;
  const busy = sending || loader.state !== 'idle' || attacher.state !== 'idle' || orderer.state !== 'idle';
  const order = header.tipo === 'PEDIDO';

  /** The photos taken or chosen join the list, up to the limit; the input is emptied to take another. */
  const pick = (input: HTMLInputElement | null) => {
    const picked = Array.from(input?.files ?? []);
    if (input) input.value = '';
    if (picked.length === 0) return;
    const added = addPhotos(photos, picked);
    setPhotos(added.photos);
    setPhotoProblem(added.dropped > 0 ? `Van hasta ${DOC_MAX_PHOTOS} fotos por documento: ${added.dropped === 1 ? 'una quedó afuera' : `${added.dropped} quedaron afuera`}.` : null);
    if (!header.numero.trim()) void qrFromPhotos(picked);
  };

  /** D-DOC-05: the invoice's ARCA QR read from the photos, when the live camera could not focus on it. */
  const qrFromPhotos = async (picked: File[]) => {
    for (const file of picked) {
      const code = await readQrFromPhoto(file).catch(() => null);
      if (code && looksLikeArcaQr(code)) return readQr(code);
    }
  };

  const addLine = (line?: Partial<DraftLine>) => {
    setLines((all) => [...all.filter((l) => l.productoId || l.codigo || l.descripcion || l.cantidad), { ...emptyLine(nextKey), ...line }]);
    setNextKey((k) => k + 1);
  };

  // The QR read: header and supplier, or why not.
  useEffect(() => {
    const answer = qr.data;
    if (!answer) return;
    if (!answer.ok) return setQrProblem(answer.message);
    if (answer.intent !== 'qr') return;
    setQrProblem(null);
    const reading = answer.lectura;
    setHeader((h) => headerFromQr(h, reading));
    setToMake(supplierToMake(reading));
    const warnings = [];
    if (!reading.proveedor) {
      warnings.push(`El CUIT ${reading.encabezado.cuit} no está en tus proveedores: tocá «Crear proveedor», o elegilo a mano.`);
    }
    if (reading.repetido) {
      warnings.push(`Ya cargaste este documento el ${reading.repetido.fecha.split('-').reverse().join('/')}.`);
    }
    if (reading.encabezado.tipo !== 'FACTURA') {
      warnings.push('Es una nota de crédito o de débito: cargala desde la orden, en «Factura y deuda».');
    }
    setQrProblem(warnings.length ? warnings.join(' ') : null);
    setQrText('');
  }, [qr.data]);

  // The matcher: each line gets its product, or up to 3 to choose from.
  useEffect(() => {
    const answer = matcher.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'match') return;
    const keys = matchedKeys.current;
    // D-DOC-11: a combo's line becomes its components, with keys after the last one used.
    let key = nextKey;
    setLines((all) =>
      all.flatMap((line) => {
        const index = keys.indexOf(line.key);
        const result = index >= 0 ? answer.renglones[index] : undefined;
        if (!result) return [line];
        if (result.combo) {
          const split = expandCombo(line, result.combo, key);
          key += split.length;
          return split;
        }
        const found = result.producto;
        return [
          {
          ...line,
          productoId: found?.id ?? line.productoId,
          costo: line.costo || (found ? plain(found.costo) : ''),
          via: result.via,
          aviso: result.aviso ?? null,
          sugerencias: found ? [] : result.sugerencias,
        },
        ];
      }),
    );
    const extra = answer.renglones.reduce((n, r) => n + (r.combo ? r.combo.componentes.length : 0), 0);
    setNextKey((k) => k + extra);
  }, [matcher.data]);

  // D-DOC-11: the combo was saved; its line becomes the products it brings.
  useEffect(() => {
    const answer = comber.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent === 'comboBorrado') {
      const gone = lines.find((l) => l.deComboId === answer.comboId)?.deCombo ?? '';
      setLines((all) => all.map((l) => (l.deComboId === answer.comboId ? { ...l, deCombo: undefined, deComboId: undefined } : l)));
      setProblem(null);
      return setDone(`Borraste el combo «${gone}»: la próxima vez ese código queda sin producto. Los renglones de este documento quedan como están.`);
    }
    if (answer.intent !== 'combo') return;
    const combo = answer.combo;
    const first = nextKey;
    setLines((all) => all.flatMap((line) => (line.key === Number(answer.linea) ? expandCombo(line, combo, first) : [line])));
    setNextKey((k) => k + combo.componentes.length);
    setComboing(null);
    setProblem(null);
    setDone(`Guardaste el combo «${combo.codigo}»: la próxima vez se separa solo en sus productos.`);
  }, [comber.data]);

  // D-DOC-14: the order was created and issued; the invoice is compared with it later.
  useEffect(() => {
    const answer = orderer.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'order') return;
    setDone(
      `Creaste la ${purchaseNumberLabel(answer.compra)}, emitida. Cuando llegue la factura, elegila en «Orden de compra» para comparar lo pedido con lo facturado.`,
    );
    setProblem(null);
    setPhotos([]);
    setHeader(emptyHeader());
    setLines([emptyLine(nextKey)]);
    setNextKey((k) => k + 1);
    revalidator.revalidate();
  }, [orderer.data]);
  // D-DOC-07 (DOC-V06): how the chosen supplier writes its quantities.
  useEffect(() => {
    setFormat(null);
    if (header.proveedorId) former.submit({ intent: 'formato', proveedorId: header.proveedorId }, { method: 'post', action: ACTION });
  }, [header.proveedorId]);

  useEffect(() => {
    const answer = former.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'formato' || answer.proveedorId !== header.proveedorId) return;
    setFormat(answer.formato);
    // Set by hand: the lines already read follow it.
    if (answer.formato?.origen === 'MANUAL') setLines((all) => withFormat(all, answer.formato!.cantidad));
  }, [former.data]);

  const changeFormat = (cantidad: QuantityFormat | '') =>
    former.submit({ intent: 'formato', proveedorId: header.proveedorId, cantidad }, { method: 'post', action: ACTION });

  // Confirmed: attach the photos, then start over.
  useEffect(() => {
    const answer = loader.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'load') return;
    const owed = formatMoney(answer.compra.saldo);
    const missing = Number(answer.faltante) > 0 ? ` Faltó mercadería por ${formatMoney(answer.faltante)}.` : '';
    const learned = QUANTITY_FORMATS.find((f) => f.value === answer.formatoAprendido);
    const taught = learned ? ` Aprendimos cómo escribe las cantidades este proveedor: ${learned.label.toLowerCase()}.` : '';
    setDone(`Cargaste ${answer.documento.etiqueta} en la ${purchaseNumberLabel(answer.compra)}. Queda a pagar ${owed}.${missing}${taught}`);
    setProblem(null);
    if (inboxId) setInboxId(null);
    else if (photos.length > 0) void attach(answer.proveedorId, answer.documento.id, photos);
    setHeader(emptyHeader());
    setLines([emptyLine(nextKey)]);
    setNextKey((k) => k + 1);
    revalidator.revalidate();
  }, [loader.data]);

  useEffect(() => {
    const answer = attacher.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(`El documento quedó cargado, pero la foto no: ${answer.message}`);
    if (answer.intent !== 'attach') return;
    setPhotos([]);
    const saved = answer.hojas === 1 ? 'Foto guardada.' : `${answer.hojas} fotos guardadas.`;
    setDone((d) => [d, saved].filter(Boolean).join(' '));
    if (answer.repetidaEn.length) setProblem(`Esa foto ya estaba en ${answer.repetidaEn.join(', ')}. Revisá que no sea el mismo documento.`);
    revalidator.revalidate();
  }, [attacher.data]);

  // D-DOC-10: the new product goes to its line at once.
  useEffect(() => {
    const answer = creator.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'create') return;
    const p = answer.producto;
    setMade((all) => [{ ...p, costo: String(p.costo) }, ...all]);
    setLine(Number(answer.linea), { productoId: p.id, sugerencias: [], via: null });
    setCreating(null);
    setProblem(null);
    setDone(
      [
        answer.categoriaNueva ? `Creaste la categoría «${answer.categoriaNueva}».` : null,
        `Creaste «${p.nombre}», sin publicar: queda en «Nuevos para revisar».`,
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (answer.categoriaNueva) revalidator.revalidate();
  }, [creator.data]);

  // Plan v2 stage C: the products made at once go to their lines.
  useEffect(() => {
    const answer = batcher.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'createMany') return;
    setMade((all) => [...answer.creados.map((c) => ({ ...c.producto, costo: String(c.producto.costo) })), ...all]);
    for (const c of answer.creados) setLine(Number(c.linea), { productoId: c.producto.id, sugerencias: [], via: null });
    setBatch(null);
    setProblem(answer.errores.length ? answer.errores.map((e) => `«${e.nombre}»: ${e.message}`).join(' ') : null);
    setDone(
      [
        answer.categoriaNueva ? `Creaste la categoría «${answer.categoriaNueva}».` : null,
        answer.creados.length
          ? `Creaste ${answer.creados.length === 1 ? 'un producto' : `${answer.creados.length} productos`} sin publicar: quedan en «Nuevos para revisar» para completar código, foto y precio.`
          : null,
      ]
        .filter(Boolean)
        .join(' ') || null,
    );
    if (answer.categoriaNueva || answer.creados.length) revalidator.revalidate();
  }, [batcher.data]);

  const missing = linesWithoutProduct(lines);

  const createAll = () => {
    if (!batch) return;
    const margen = Number(batch.margen.replace(',', '.'));
    if (!Number.isFinite(margen) || margen < 0) return setProblem('El margen tiene que ser un número, por ejemplo 30.');
    if (!batch.subfamiliaId) return setProblem('Elegí la categoría de los productos nuevos.');
    const missingName = categoryProblem(batch);
    if (missingName) return setProblem(missingName);
    const productos = [];
    const sinCosto = [];
    for (const line of missing) {
      const tax = taxes.get(line.key);
      const cost = keptCost(line, header.preciosSinIva, rule, tax);
      const price = suggestedPrice(line, header.preciosSinIva, tax, margen);
      const nombre = line.descripcion.trim() || line.codigo.trim();
      if (cost === null || cost <= 0 || price === null) {
        sinCosto.push(nombre);
        continue;
      }
      productos.push({ linea: String(line.key), clave: randomKey(), nombre, costo: String(cost).replace('.', ','), precio: String(price).replace('.', ',') });
    }
    if (productos.length === 0) return setProblem('Escribí el costo de los renglones antes de crear los productos.');
    if (sinCosto.length) setProblem(`Sin costo, quedan para después: ${sinCosto.join(', ')}.`);
    batcher.submit(
      { intent: 'createMany', productos: JSON.stringify(productos), ...newCategoryFields(batch) },
      { method: 'post', action: ACTION },
    );
  };

  // Plan v2 stage B: the supplier made from the invoice is chosen, and the list reloads with it.
  useEffect(() => {
    const answer = supplierMaker.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    if (answer.intent !== 'supplier') return;
    setToMake(null);
    setHeader((h) => ({ ...h, proveedorId: answer.proveedor.id, compraId: '' }));
    setDone(
      [
        answer.creado ? `Creaste el proveedor «${answer.proveedor.nombre}».` : `«${answer.proveedor.nombre}» ya estaba en tus proveedores.`,
        ...answer.avisos,
        'Tocá «Buscar productos» para emparejar los renglones.',
      ].join(' '),
    );
    revalidator.revalidate();
  }, [supplierMaker.data]);

  const makeSupplier = () => {
    if (!toMake) return;
    supplierMaker.submit({ intent: 'supplier', cuit: toMake.cuit, nombre: toMake.nombre.trim() }, { method: 'post', action: ACTION });
  };

  /** E2: the lines read from the photo join the draft; the person reviews them before confirming. */
  const fromReading = (reading: DocumentReading) => {
    const read = linesFromReading(reading, nextKey);
    setLines((all) => mergeReadLines(all, read));
    setNextKey((k) => k + read.length);
    setHeader((h) => headerFromReading(h, reading));
    setToMake(header.proveedorId ? null : supplierToMake(reading));
    if (reading.formato) setFormat((f) => (f && f.cantidad === reading.formato!.cantidad ? f : { ...reading.formato! }));
    const unsure = read.filter((l) => !l.cantidad).length;
    const notes = [
      readingWarnings(headerFromReading(header, reading), reading),
      unsure > 0 ? `En ${unsure === 1 ? 'un renglón' : `${unsure} renglones`} la cantidad no es clara: escribila mirando lo leído.` : null,
    ].filter(Boolean);
    setProblem(notes.length ? notes.join(' ') : null);
    const found = reading.proveedor?.activo && !header.proveedorId ? ` de ${reading.proveedor.nombre}` : '';
    setDone(
      `Leímos la factura${found} y ${read.length === 1 ? 'un renglón' : `${read.length} renglones`} de la foto. Revisá el encabezado, las cantidades y los precios antes de confirmar.`,
    );
  };

  /** Plan v2 stage G: a «Por revisar» document opens in the load, from a clean draft. */
  const fromInbox = (id: string, reading: DocumentReading) => {
    setHeader(emptyHeader());
    setLines([]);
    setPhotos([]);
    setInboxId(id);
    fromReading(reading);
    document.getElementById('doc-load-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /** Back to an empty draft; the document stays in the tray as it was. */
  const leaveInbox = () => {
    setInboxId(null);
    setHeader(emptyHeader());
    setLines([emptyLine(nextKey)]);
    setNextKey((k) => k + 1);
    setDone(null);
    setProblem(null);
  };

  const openCombo = (line: DraftLine) => {
    setComboing(line.key);
    setCreating(null);
    setParts([
      { productoId: '', cantidad: '1' },
      { productoId: '', cantidad: '1' },
    ]);
  };

  const setPart = (index: number, patch: Partial<ComboPart>) =>
    setParts((all) => all.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  const saveCombo = (line: DraftLine) => {
    const built = comboBodyFrom(line, parts);
    if (!built.ok) return setProblem(built.message);
    comber.submit(
      { intent: 'combo', proveedorId: header.proveedorId, linea: String(line.key), cuerpo: JSON.stringify(built.body) },
      { method: 'post', action: ACTION },
    );
  };

  const openCreate = (line: DraftLine) => {
    setCreating(line.key);
    setDraft({
      nombre: line.descripcion.trim(),
      subfamiliaId: '',
      unidadBase: 'UNIDAD',
      precio: '',
      vence: false,
      nuevaCategoria: '',
      nuevaSubcategoria: '',
    });
  };

  const create = (line: DraftLine) => {
    const cost = keptCost(line, header.preciosSinIva, rule, taxes.get(line.key));
    if (cost === null || cost <= 0) return setProblem('Escribí el costo del renglón antes de crear el producto.');
    const missingName = categoryProblem(draft);
    if (missingName) return setProblem(missingName);
    creator.submit(
      {
        intent: 'create',
        linea: String(line.key),
        claveIdempotencia: randomKey(),
        nombre: draft.nombre,
        ...newCategoryFields(draft),
        unidadBase: draft.unidadBase,
        costo: String(cost).replace('.', ','),
        // Plan v2 stage C: without a typed price, the cost with IVA plus 30%; it is checked later.
        precioMinorista: draft.precio.trim() || String(suggestedPrice(line, header.preciosSinIva, taxes.get(line.key)) ?? '').replace('.', ','),
        controlaVencimiento: String(draft.vence),
        crearQr: 'false',
      },
      { method: 'post', action: ACTION },
    );
  };

  /** D-DOC-12: the photos go once the document exists, reduced and in one upload under the proxy's limit. */
  const attach = async (supplierId: string, documentId: string, chosen: File[]) => {
    setSending(true);
    try {
      const ready = await Promise.all(chosen.map(lighter));
      const tooBig = uploadProblem(ready.map((f) => f.size));
      if (tooBig) return setProblem(`El documento quedó cargado, pero las fotos no: ${tooBig}`);
      const upload = new FormData();
      upload.append('intent', 'attach');
      upload.append('proveedorId', supplierId);
      upload.append('documentoId', documentId);
      for (const file of ready) upload.append('archivo', file, file.name);
      attacher.submit(upload, { method: 'post', action: ACTION, encType: 'multipart/form-data' });
    } finally {
      setSending(false);
    }
  };

  const readQr = (text = qrText) => {
    const link = text.trim();
    if (link.length < 10) return setQrProblem('Escaneá el QR con la cámara, o pegá el enlace que tiene el QR.');
    setQrProblem(null);
    setDone(null);
    qr.submit({ intent: 'qr', texto: link }, { method: 'post', action: ACTION });
  };

  const match = () => {
    if (!header.proveedorId) return setProblem('Elegí el proveedor para buscar sus códigos.');
    const pending = lines.filter((l) => !l.productoId && (l.codigo.trim() || l.descripcion.trim()));
    if (pending.length === 0) return setProblem('Escribí el código o la descripción de los renglones sin producto.');
    matchedKeys.current = pending.map((l) => l.key);
    matcher.submit(
      {
        intent: 'match',
        proveedorId: header.proveedorId,
        renglones: JSON.stringify({ renglones: pending.map((l) => ({ codigo: l.codigo.trim() || undefined, descripcion: l.descripcion.trim() || undefined })) }),
      },
      { method: 'post', action: ACTION },
    );
  };

  /** D-DOC-09: the pending lines of the chosen order, to tick what arrived. */
  const fromOrder = (orderId: string) => {
    set({ compraId: orderId });
    const order = purchases.find((p) => p.id === orderId);
    if (!order) return;
    const pending = order.CompraItem.filter((i) => Number(i.cantidadPedida) > Number(i.cantidadRecibida));
    if (pending.length === 0) return;
    setLines(
      pending.map((item, index) => ({
        ...emptyLine(nextKey + index),
        productoId: item.productoId,
        cantidad: plain(Number(item.cantidadPedida) - Number(item.cantidadRecibida)),
        costo: plain(item.costoUnitario),
      })),
    );
    setNextKey((k) => k + pending.length);
  };

  const confirm = () => {
    setDone(null);
    if (order) {
      // D-DOC-14: a supplier's order or quote becomes an issued purchase order, nothing else.
      const planned = orderBodyFrom(header, lines, rule);
      if (!planned.ok) return setProblem(planned.message);
      setProblem(null);
      return orderer.submit({ intent: 'order', cuerpo: JSON.stringify(planned.body) }, { method: 'post', action: ACTION });
    }
    const parsed = loadBodyFrom(header, lines, (id) => Boolean(product(id)?.controlaVencimiento));
    if (!parsed.ok) return setProblem(parsed.message);
    setProblem(null);
    const body = inboxId ? { ...parsed.body, bandejaId: inboxId } : parsed.body;
    loader.submit(
      { intent: 'load', proveedorId: parsed.proveedorId, cuerpo: JSON.stringify(body) },
      { method: 'post', action: ACTION },
    );
  };

  return (
    <div className="ws-doc-load">
      <SupplierDocumentInbox items={inbox} canEdit={canEdit} onReview={fromInbox} onProblem={setProblem} />
      {canEdit ? (
        <section className="ws-card" aria-labelledby="doc-load-title">
          <div className="ws-card__head">
            <h2 id="doc-load-title" className="ws-card__title">Cargar factura o remito</h2>
          </div>
          {inboxId && (
            <p className="ws-doc-inbox__reason" role="status">
              Estás cargando un documento de «Por revisar»: sus fotos quedan guardadas con él.{' '}
              <button type="button" className="ws-button ws-button--ghost ws-button--auto" onClick={leaveInbox}>
                Dejarlo en «Por revisar»
              </button>
            </p>
          )}
          <p className="ws-page__lead">
            Escaneá el QR de ARCA de la factura con la cámara o el lector, o pegá su enlace: completa proveedor, número, fecha y
            total. Después cargá los renglones y marcá lo que llegó.
          </p>

          <div className="ws-form--inline">
            <label className="ws-field ws-doc-load__qr">
              <span className="ws-field__label">QR de ARCA</span>
              <span className="ws-field__control">
                <input
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      readQr();
                    }
                  }}
                  placeholder="https://www.afip.gob.ar/fe/qr/?p=…"
                  autoComplete="off"
                />
              </span>
            </label>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => readQr()} disabled={qr.state !== 'idle'}>
              <QrCode size={16} aria-hidden="true" /> Leer enlace
            </button>
          </div>
          <CameraScanner
            labels={QR_SCANNER}
            stopAfterRead
            disabled={qr.state !== 'idle'}
            onCode={(code) => {
              setQrText(code);
              readQr(code);
            }}
          />
          {qr.state !== 'idle' && <p className="ws-field__hint">Leyendo el QR…</p>}
          {qrProblem && <p className="ws-alert" role="alert">{qrProblem}</p>}

          <div className="ws-doc-load__header">
            <label className="ws-field">
              <span className="ws-field__label">Proveedor</span>
              <span className="ws-field__control">
                <select value={header.proveedorId} onChange={(e) => set({ proveedorId: e.target.value, compraId: '' })}>
                  <option value="">Elegí el proveedor</option>
                  {activeSuppliers(suppliers).map((s) => (
                    <option key={s.id} value={s.id}>{s.nombre}</option>
                  ))}
                </select>
              </span>
            </label>
            {toMake && !header.proveedorId && (
              <div className="ws-field">
                <span className="ws-field__label">Proveedor nuevo, CUIT {toMake.cuit}</span>
                <span className="ws-field__control">
                  <input
                    value={toMake.nombre}
                    placeholder="Nombre (si ARCA no responde)"
                    aria-label="Nombre del proveedor nuevo"
                    onChange={(e) => setToMake({ ...toMake, nombre: e.target.value })}
                  />
                </span>
                <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={makeSupplier} disabled={supplierMaker.state !== 'idle'}>
                  {supplierMaker.state !== 'idle' ? 'Creando…' : 'Crear proveedor'}
                </button>
                <small className="ws-field__hint">Toma el nombre, el domicilio y la condición de IVA de ARCA cuando responde.</small>
              </div>
            )}
            {hasSupplier && (
              <label className="ws-field">
                <span className="ws-field__label">Cómo escribe las cantidades</span>
                <span className="ws-field__control">
                  <select
                    value={format?.cantidad ?? ''}
                    onChange={(e) => changeFormat(e.target.value as QuantityFormat | '')}
                    disabled={former.state !== 'idle'}
                  >
                    <option value="">Todavía no sé: lo aprendo al confirmar</option>
                    {QUANTITY_FORMATS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </span>
                {format && (
                  <small className="ws-field__hint">
                    {format.origen === 'MANUAL' ? 'Lo elegiste a mano.' : 'Lo aprendí de una carga confirmada. Si no es así, cambialo.'}
                  </small>
                )}
              </label>
            )}
            {!order && (
            <label className="ws-field">
              <span className="ws-field__label">Orden de compra</span>
              <span className="ws-field__control">
                <select value={header.compraId} onChange={(e) => fromOrder(e.target.value)} disabled={!hasSupplier}>
                  <option value="">Sin orden: se crea al confirmar</option>
                  {openOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {purchaseNumberLabel(o)} · {formatMoney(o.total)}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            )}
            <label className="ws-field">
              <span className="ws-field__label">Documento</span>
              <span className="ws-field__control">
                <select value={header.tipo} onChange={(e) => set({ tipo: e.target.value as DraftHeader['tipo'], compraId: '' })}>
                  <option value="FACTURA">Factura</option>
                  <option value="REMITO">Remito</option>
                  <option value="PEDIDO">Pedido o presupuesto</option>
                </select>
              </span>
            </label>
            {!order && (
            <>
            <label className="ws-field">
              <span className="ws-field__label">Letra</span>
              <span className="ws-field__control">
                <select value={header.letra} onChange={(e) => set({ letra: e.target.value })}>
                  {LETTERS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Número</span>
              <span className="ws-field__control">
                <input value={header.numero} onChange={(e) => set({ numero: e.target.value })} placeholder="0008-00010294" inputMode="numeric" />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Fecha</span>
              <span className="ws-field__control">
                <input type="date" value={header.fecha} max={today()} onChange={(e) => set({ fecha: e.target.value })} />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Llegó el</span>
              <span className="ws-field__control">
                <input type="date" value={header.recibidoEl ?? ''} max={today()} onChange={(e) => set({ recibidoEl: e.target.value })} />
              </span>
              <small className="ws-field__hint">
                {header.notaRecepcion ? `Nota a mano: «${header.notaRecepcion}». ` : ''}
                Vacío es hoy.
              </small>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Vence (opcional)</span>
              <span className="ws-field__control">
                <input type="date" value={header.vencimiento} onChange={(e) => set({ vencimiento: e.target.value })} />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Total del documento</span>
              <span className="ws-field__control">
                <input value={header.importe} onChange={(e) => set({ importe: e.target.value })} inputMode="decimal" placeholder="0,00" />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">CAE (opcional)</span>
              <span className="ws-field__control">
                <input value={header.cae} onChange={(e) => set({ cae: e.target.value })} inputMode="numeric" maxLength={14} />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Vence el CAE (opcional)</span>
              <span className="ws-field__control">
                <input type="date" value={header.caeVencimiento} onChange={(e) => set({ caeVencimiento: e.target.value })} />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Impuestos internos (opcional)</span>
              <span className="ws-field__control">
                <input value={header.impuestosInternos} onChange={(e) => set({ impuestosInternos: e.target.value })} inputMode="decimal" placeholder="0,00" />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Percepciones (opcional)</span>
              <span className="ws-field__control">
                <input value={header.percepciones} onChange={(e) => set({ percepciones: e.target.value })} inputMode="decimal" placeholder="0,00" />
              </span>
            </label>
            <FiscalFootEditor value={header.pie} onChange={(pie) => set({ pie })} perceptionsTotal={perceptions} />
            </>
            )}
          </div>
          {order ? (
            <p className="ws-field__hint">
              Con un pedido o un presupuesto no entra nada al stock ni queda deuda: se crea la orden de compra emitida. Cuando llegue la
              factura, elegila en «Orden de compra» para comparar lo pedido con lo facturado.
            </p>
          ) : (
          <label className="ws-check">
            <input type="checkbox" checked={header.sinAutorizacion} onChange={(e) => set({ sinAutorizacion: e.target.checked })} />
            <span>Dice «SIN CAE» o no tiene el QR de ARCA</span>
          </label>
          )}
          {header.cuitTercero && !order && (
            <label className="ws-check">
              <input type="checkbox" checked={!!header.terceroConfirmado} onChange={(e) => set({ terceroConfirmado: e.target.checked })} />
              <span>
                Agregarla al inventario igual
                <small>
                  Está a nombre de otro CUIT ({header.cuitTercero}). Si la agregás, suma al stock como cualquier compra y queda con
                  esa observación para revisarla después.
                </small>
              </span>
            </label>
          )}
          <label className="ws-check">
            <input type="checkbox" checked={header.preciosSinIva} onChange={(e) => set({ preciosSinIva: e.target.checked })} />
            <span>
              Los precios de los renglones son sin IVA (factura A)
              <small>
                {rule === 'NETO'
                  ? 'Sos responsable inscripto: el costo se guarda neto, sin IVA.'
                  : 'Según tu legajo, el costo se guarda con IVA: lo que te cuesta de verdad.'}
              </small>
            </span>
          </label>

          <div className="ws-doc-load__photos">
            <div className="ws-field">
              <span className="ws-field__label" id="doc-photos-label">Fotos del documento (hasta {DOC_MAX_PHOTOS}, opcional)</span>
              <div className="ws-ident__actions" role="group" aria-labelledby="doc-photos-label">
                <button
                  type="button"
                  className="ws-button ws-button--outline ws-button--auto"
                  onClick={() => camera.current?.click()}
                  disabled={busy || photos.length >= DOC_MAX_PHOTOS}
                >
                  <Camera size={16} aria-hidden="true" /> Sacar foto
                </button>
                <button
                  type="button"
                  className="ws-button ws-button--outline ws-button--auto"
                  onClick={() => picker.current?.click()}
                  disabled={busy || photos.length >= DOC_MAX_PHOTOS}
                >
                  <ImagePlus size={16} aria-hidden="true" /> Elegir fotos o PDF
                </button>
              </div>
              <input ref={camera} className="ws-sr-only" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.currentTarget)} />
              <input
                ref={picker}
                className="ws-sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => pick(e.currentTarget)}
              />
              {photos.length > 0 && (
                <ul className="ws-doc-load__photo-list">
                  {photos.map((file, index) => (
                    <li key={`${file.name}-${file.lastModified}-${index}`}>
                      <span>{file.name || `Foto ${index + 1}`}</span>
                      <button
                        type="button"
                        className="ws-icon-button"
                        aria-label={`Quitar ${file.name || `foto ${index + 1}`}`}
                        onClick={() => setPhotos((all) => all.filter((_, i) => i !== index))}
                        disabled={busy}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {photoProblem && <p className="ws-alert" role="alert">{photoProblem}</p>}
            </div>
            <DocumentAiReader ai={ai} supplierId={header.proveedorId} photos={photos} onRead={fromReading} onProblem={setProblem} />
          </div>

          <ArrivalScan lines={lines} onLines={setLines} disabled={busy} />

          <div className="ws-table-wrap">
            <table className="ws-table ws-table--doc-lines">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Descripción</th>
                  <th scope="col">Producto</th>
                  <th scope="col" className="is-num">{order ? 'Pedido' : 'Facturado'}</th>
                  <th scope="col" className="is-num">{header.preciosSinIva ? 'Precio sin IVA' : 'Costo unit.'}</th>
                  {header.preciosSinIva && <th scope="col">IVA</th>}
                  {!order && <th scope="col" className="is-num">Llegó</th>}
                  {!order && <th scope="col">Vence</th>}
                  <th scope="col" aria-label="Quitar" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const chosen = product(line.productoId);
                  return (
                    <tr key={line.key}>
                      <td>
                        <input aria-label={`Código del renglón ${index + 1}`} value={line.codigo} onChange={(e) => setLine(line.key, { codigo: e.target.value, via: null })} />
                      </td>
                      <td>
                        <input aria-label={`Descripción del renglón ${index + 1}`} value={line.descripcion} onChange={(e) => setLine(line.key, { descripcion: e.target.value })} />
                      </td>
                      <td>
                        <select
                          aria-label={`Producto del renglón ${index + 1}`}
                          value={line.productoId}
                          onChange={(e) => {
                            const picked = product(e.target.value);
                            setLine(line.key, { productoId: e.target.value, via: null, aviso: null, sugerencias: [], costo: line.costo || (picked ? plain(picked.costo) : '') });
                          }}
                        >
                          <option value="">Sin elegir</option>
                          {catalog.map((p) => (
                            <option key={p.id} value={p.id}>{p.nombre}</option>
                          ))}
                        </select>
                        {line.via === 'CODIGO_PROVEEDOR' && <span className="ws-pill ws-pill--success">Por su código</span>}
                        {line.via === 'CODIGO_BARRAS' && <span className="ws-pill ws-pill--success">Por código de barras</span>}
                        {line.via === 'DESCRIPCION_PROVEEDOR' && <span className="ws-pill ws-pill--success">Por su descripción</span>}
                        {line.aviso && <span className="ws-pill ws-pill--warning" role="note">{line.aviso}</span>}
                        {line.deCombo && (
                          <span className="ws-pill">
                            Del combo {line.deCombo}
                            {line.deComboId && (
                              <button
                                type="button"
                                className="ws-icon-button"
                                aria-label={`Borrar el combo ${line.deCombo}`}
                                title="Borrar el combo: la próxima vez el código queda sin producto"
                                disabled={comber.state !== 'idle'}
                                onClick={() => comber.submit({ intent: 'comboBorrado', proveedorId: header.proveedorId, comboId: line.deComboId ?? '' }, { method: 'post', action: ACTION })}
                              >
                                <Trash2 size={12} aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        )}
                        {!line.productoId && line.sugerencias.length > 0 && (
                          <span className="ws-doc-load__suggest">
                            ¿Es?{' '}
                            {line.sugerencias.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className="ws-button ws-button--ghost ws-button--auto"
                                onClick={() => setLine(line.key, { productoId: s.id, sugerencias: [], costo: line.costo || plain(s.costo) })}
                              >
                                {s.nombre}
                              </button>
                            ))}
                          </span>
                        )}
                        {!line.productoId && creating !== line.key && (line.descripcion.trim() || line.codigo.trim()) && (
                          <button type="button" className="ws-button ws-button--ghost ws-button--auto" onClick={() => openCreate(line)}>
                            <PackagePlus size={14} aria-hidden="true" /> Crear producto
                          </button>
                        )}
                        {!line.productoId && comboing !== line.key && hasSupplier && line.codigo.trim() && (
                          <button type="button" className="ws-button ws-button--ghost ws-button--auto" onClick={() => openCombo(line)}>
                            <Layers size={14} aria-hidden="true" /> Es un combo
                          </button>
                        )}
                        {comboing === line.key && (
                          <div className="ws-doc-load__create" role="group" aria-label={`Combo ${line.codigo.trim()}`}>
                            <small>Elegí los productos que trae un combo y cuántos de cada uno. El precio se reparte según el costo de cada uno.</small>
                            {parts.map((part, i) => (
                              <span key={i} className="ws-form--inline">
                                <select aria-label={`Producto ${i + 1} del combo`} value={part.productoId} onChange={(e) => setPart(i, { productoId: e.target.value })}>
                                  <option value="">Elegí el producto</option>
                                  {catalog.map((p) => (
                                    <option key={p.id} value={p.id}>{p.nombre}</option>
                                  ))}
                                </select>
                                <input aria-label={`Cantidad del producto ${i + 1} en el combo`} value={part.cantidad} onChange={(e) => setPart(i, { cantidad: e.target.value })} inputMode="decimal" />
                                {parts.length > 2 && (
                                  <button type="button" className="ws-icon-button" aria-label={`Quitar el producto ${i + 1}`} onClick={() => setParts((all) => all.filter((_, j) => j !== i))}>
                                    <X size={16} aria-hidden="true" />
                                  </button>
                                )}
                              </span>
                            ))}
                            <span className="ws-form--inline">
                              {parts.length < 20 && (
                                <button type="button" className="ws-button ws-button--ghost ws-button--auto" onClick={() => setParts((all) => [...all, { productoId: '', cantidad: '1' }])}>
                                  <Plus size={14} aria-hidden="true" /> Otro producto
                                </button>
                              )}
                              <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={() => saveCombo(line)} disabled={comber.state !== 'idle'}>
                                <Check size={14} aria-hidden="true" /> Guardar combo
                              </button>
                              <button type="button" className="ws-icon-button" aria-label="Cancelar el combo" onClick={() => setComboing(null)}>
                                <X size={16} aria-hidden="true" />
                              </button>
                            </span>
                          </div>
                        )}
                        {creating === line.key && (
                          <div className="ws-doc-load__create" role="group" aria-label="Producto nuevo">
                            <input aria-label="Nombre del producto nuevo" value={draft.nombre} onChange={(e) => setDraft({ ...draft, nombre: e.target.value })} placeholder="Nombre" />
                            <CategoryChoice label="Categoría" value={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} categories={categories} />
                            <select aria-label="Unidad" value={draft.unidadBase} onChange={(e) => setDraft({ ...draft, unidadBase: e.target.value })}>
                              {UNITS.map((u) => (
                                <option key={u.value} value={u.value}>{u.label}</option>
                              ))}
                            </select>
                            <input aria-label="Precio de venta" value={draft.precio} onChange={(e) => setDraft({ ...draft, precio: e.target.value })} placeholder={
                                suggestedPrice(line, header.preciosSinIva, taxes.get(line.key)) === null
                                  ? 'Precio de venta'
                                  : `Precio de venta (si lo dejás vacío: ${formatMoney(suggestedPrice(line, header.preciosSinIva, taxes.get(line.key)) ?? 0)}, costo + ${DEFAULT_MARKUP}%)`
                              } inputMode="decimal" />
                            <label className="ws-doc-load__inline-check">
                              <input type="checkbox" checked={draft.vence} onChange={(e) => setDraft({ ...draft, vence: e.target.checked })} /> Controla vencimiento
                            </label>
                            <span className="ws-form--inline">
                              <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={() => create(line)} disabled={creator.state !== 'idle'}>
                                <Check size={14} aria-hidden="true" /> Crear
                              </button>
                              <button type="button" className="ws-icon-button" aria-label="Cancelar" onClick={() => setCreating(null)}>
                                <X size={16} aria-hidden="true" />
                              </button>
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="is-num">
                        <input aria-label={`Cantidad facturada del renglón ${index + 1}`} value={line.cantidad} onChange={(e) => setLine(line.key, { cantidad: e.target.value })} inputMode="decimal" />
                        {line.leido && (format?.cantidad && line.cantidades ? (
                          <small className="ws-doc-load__kept">
                            Leído: {line.leido}
                            {quantityLabel(line.cantidades[format.cantidad]) ? ` · ${quantityLabel(line.cantidades[format.cantidad])}` : ''}
                          </small>
                        ) : (
                          line.leido !== line.cantidad && <small className="ws-doc-load__kept">Leído: {line.leido}</small>
                        ))}
                      </td>
                      <td className="is-num">
                        <input aria-label={`Costo del renglón ${index + 1}`} value={line.costo} onChange={(e) => setLine(line.key, { costo: e.target.value, precioPorBulto: false })} inputMode="decimal" />
                        {line.precioPorBulto && line.porBulto && (
                          <small className="ws-doc-load__kept">Precio de la caja de {line.porBulto}, dividido por {line.porBulto}</small>
                        )}
                        {(header.preciosSinIva || taxes.has(line.key)) && keptCost(line, header.preciosSinIva, rule, taxes.get(line.key)) !== null && (
                          <small className="ws-doc-load__kept">
                            Se guarda {formatMoney(keptCost(line, header.preciosSinIva, rule, taxes.get(line.key)) ?? 0)}
                            {taxes.has(line.key) ? ` (con ${formatMoney(taxes.get(line.key) ?? 0)} de impuestos internos)` : ''}
                          </small>
                        )}
                      </td>
                      {header.preciosSinIva && (
                        <td>
                          <select aria-label={`IVA del renglón ${index + 1}`} value={line.alicuota} onChange={(e) => setLine(line.key, { alicuota: e.target.value })}>
                            {IVA_RATES.map((r) => (
                              <option key={r} value={r}>{r.replace('.', ',')}%</option>
                            ))}
                          </select>
                        </td>
                      )}
                      {!order && (
                      <td className="is-num">
                        <input aria-label={`Llegó del renglón ${index + 1}`} value={line.recibido} onChange={(e) => setLine(line.key, { recibido: e.target.value })} inputMode="decimal" placeholder="todo" />
                      </td>
                      )}
                      {!order && (
                      <td>
                        {chosen?.controlaVencimiento ? (
                          <input type="date" aria-label={`Vencimiento del renglón ${index + 1}`} value={line.vencimiento} onChange={(e) => setLine(line.key, { vencimiento: e.target.value })} />
                        ) : (
                          '—'
                        )}
                      </td>
                      )}
                      <td>
                        <button
                          type="button"
                          className="ws-icon-button"
                          aria-label={`Quitar el renglón ${index + 1}`}
                          onClick={() => setLines((all) => (all.length > 1 ? all.filter((l) => l.key !== line.key) : [emptyLine(line.key)]))}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ws-form--inline">
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => addLine()}>
              <Plus size={16} aria-hidden="true" /> Agregar renglón
            </button>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={match} disabled={matcher.state !== 'idle'}>
              <Search size={16} aria-hidden="true" /> Buscar productos
            </button>
            <Link className="ws-button ws-button--ghost ws-button--auto" to="/panel/mercaderia/nuevo" target="_blank" rel="noopener">
              <PackagePlus size={16} aria-hidden="true" /> Alta completa en Mercadería
            </Link>
            <button type="button" className="ws-button ws-button--ghost ws-button--auto" onClick={() => revalidator.revalidate()}>
              <RefreshCw size={16} aria-hidden="true" /> Actualizar productos
            </button>
            {missing.length > 0 && !batch && (
              <button
                type="button"
                className="ws-button ws-button--outline ws-button--auto"
                onClick={() => setBatch({ subfamiliaId: '', nuevaCategoria: '', nuevaSubcategoria: '', margen: String(DEFAULT_MARKUP) })}
              >
                <PackagePlus size={16} aria-hidden="true" /> Crear {missing.length === 1 ? 'el producto que falta' : `los ${missing.length} productos que faltan`}
              </button>
            )}
          </div>
          {batch && (
            <div className="ws-doc-load__create" role="group" aria-label="Crear los productos que faltan">
              <p className="ws-field__hint">
                Se crean sin publicar, con el nombre del renglón, y quedan en «Nuevos para revisar» para completar código, foto y precio después.
                El precio de venta es el costo con IVA más el margen.
              </p>
              <CategoryChoice label="Categoría de los productos nuevos" value={batch} onChange={(patch) => setBatch({ ...batch, ...patch })} categories={categories} />
              <label className="ws-doc-load__inline-check">
                Margen %
                <input aria-label="Margen sobre el costo" value={batch.margen} onChange={(e) => setBatch({ ...batch, margen: e.target.value })} inputMode="decimal" size={4} />
              </label>
              <span className="ws-form--inline">
                <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={createAll} disabled={batcher.state !== 'idle'}>
                  <Check size={14} aria-hidden="true" /> {batcher.state !== 'idle' ? 'Creando…' : 'Crear'}
                </button>
                <button type="button" className="ws-icon-button" aria-label="Cancelar" onClick={() => setBatch(null)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            </div>
          )}

          {order ? (
          <dl className="ws-doc-load__sums">
            <div><dt>Total del pedido</dt><dd><b>{formatMoney(linesTotal)}</b></dd></div>
          </dl>
          ) : (
          <>
          <dl className="ws-doc-load__sums">
            <div><dt>Suma de los renglones</dt><dd>{formatMoney(linesTotal)}</dd></div>
            {internalSum > 0 && <div><dt>Impuestos internos</dt><dd>{formatMoney(internalSum)}</dd></div>}
            {perceptions > 0 && <div><dt>Percepciones</dt><dd>{formatMoney(perceptions)}</dd></div>}
            <div><dt>Total del documento</dt><dd>{formatMoney(total)}</dd></div>
            <div><dt>No llegó</dt><dd>{formatMoney(shortage)}</dd></div>
            <div><dt>Queda a pagar</dt><dd><b>{formatMoney(Math.max(total - shortage, 0))}</b></dd></div>
          </dl>
          {total > 0 && Math.abs(documentSum - total) >= 1 && (
            <output className="ws-alert">
              Los renglones{internalSum + perceptions > 0 ? ' con impuestos' : ''} suman {formatMoney(documentSum)} y el documento dice{' '}
              {formatMoney(total)}. Revisá los costos, los impuestos internos y las percepciones, o escribí el motivo (descuentos, flete).
            </output>
          )}
          <label className="ws-field">
            <span className="ws-field__label">Motivo de la diferencia (opcional)</span>
            <span className="ws-field__control">
              <input value={header.motivo} onChange={(e) => set({ motivo: e.target.value })} maxLength={300} />
            </span>
          </label>
          </>
          )}
          {problem && <p className="ws-alert" role="alert">{problem}</p>}
          {done && <output className="ws-success-note">{done}</output>}
          <button type="button" className="ws-button ws-button--primary" onClick={confirm} disabled={busy}>
            {busy ? 'Cargando…' : order ? 'Crear la orden de compra emitida' : 'Confirmar: sumar al stock y registrar la deuda'}
          </button>
        </section>
      ) : null}

      {toReview.length > 0 && (
        <section className="ws-card" aria-labelledby="doc-review-title">
          <h2 id="doc-review-title" className="ws-card__title">Nuevos para revisar</h2>
          <p className="ws-page__lead">Productos creados desde facturas: no se publican hasta que les pongas foto y los revises.</p>
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col" className="is-num">Costo</th>
                  <th scope="col" className="is-num">Precio</th>
                  <th scope="col">Fotos</th>
                  <th scope="col" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {toReview.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link className="ws-link" to={`/panel/mercaderia?p=${p.id}`}>{p.nombre}</Link>
                    </td>
                    <td className="is-num">{formatMoney(p.costo)}</td>
                    <td className="is-num">{formatMoney(p.precioMinorista)}</td>
                    <td>{p._count.ProductoFoto === 0 ? <span className="ws-pill ws-pill--warning">Sin foto</span> : p._count.ProductoFoto}</td>
                    <td>
                      {canEdit && (
                        <reviewer.Form method="post" action={ACTION}>
                          <input type="hidden" name="intent" value="reviewed" />
                          <input type="hidden" name="productoId" value={p.id} />
                          <button className="ws-button ws-button--outline ws-button--auto" disabled={reviewer.state !== 'idle'}>Listo</button>
                        </reviewer.Form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="ws-card" aria-labelledby="doc-recent-title">
        <h2 id="doc-recent-title" className="ws-card__title">Últimos documentos</h2>
        {recent.length === 0 ? (
          <div className="ws-empty"><b>Todavía no cargaste documentos.</b>Las facturas y remitos que cargues aparecen acá.</div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Documento</th>
                  <th scope="col" className="is-num">Total</th>
                  <th scope="col">Vence</th>
                  <th scope="col">Fotos</th>
                  <th scope="col">ARCA</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((doc) => (
                  <tr key={doc.id}>
                    <td>{doc.fecha.split('-').reverse().join('/')}</td>
                    <td>{doc.proveedor}</td>
                    <td>
                      {doc.etiqueta}
                      {doc.sinAutorizacion && <> <span className="ws-pill ws-pill--warning">Sin CAE</span></>}
                    </td>
                    <td className="is-num">{formatMoney(doc.importe)}</td>
                    <td>{doc.vencimiento.split('-').reverse().join('/')}</td>
                    <td>
                      {doc.hojas.length === 0
                        ? '—'
                        : doc.hojas.map((sheet, i) => (
                            <a
                              key={sheet}
                              className="ws-link"
                              href={`/panel/compras/documentos/hoja/${doc.proveedorId}/${doc.id}/${sheet}`}
                              target="_blank"
                              rel="noopener"
                            >
                              {doc.hojas.length === 1 ? 'Ver' : `Hoja ${i + 1}`}{' '}
                            </a>
                          ))}
                    </td>
                    <td>
                      <ArcaCell doc={doc} canEdit={canEdit} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * Plan v2 stage F: what ARCA said of the receipt, checked alone after the load, and «Consultar»
 * to ask again. Nothing here changes the load (Owner: «no bloquees nada»).
 */
function ArcaCell({ doc, canEdit }: Readonly<{ doc: RecentDocument; canEdit: boolean }>) {
  const fetcher = useFetcher<{ ok: boolean; message: string }>();
  const pill = arcaPill(doc.arca);
  const checkable = doc.tipo !== 'REMITO' && !doc.sinAutorizacion;
  return (
    <>
      {pill ? (
        <span className={`ws-pill ws-pill--${pill.tone}`} title={pill.title}>
          {pill.label}
        </span>
      ) : (
        '—'
      )}
      {canEdit && checkable && doc.arca?.estado !== 'VERIFICADA' && (
        <fetcher.Form method="post" className="ws-form--inline">
          <input type="hidden" name="intent" value="checkArca" />
          <input type="hidden" name="proveedorId" value={doc.proveedorId} />
          <input type="hidden" name="documentoId" value={doc.id} />
          <button type="submit" className="ws-button ws-button--ghost ws-button--auto" disabled={fetcher.state !== 'idle'}>
            {fetcher.state === 'idle' ? 'Consultar' : 'Consultando…'}
          </button>
        </fetcher.Form>
      )}
      {fetcher.data && <small className="ws-field__hint">{fetcher.data.message}</small>}
    </>
  );
}
