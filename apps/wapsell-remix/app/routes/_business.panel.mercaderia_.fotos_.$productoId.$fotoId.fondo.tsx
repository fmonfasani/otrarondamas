import { data, Link, redirect, useActionData, useLoaderData, useNavigate, useNavigation, useSearchParams, useSubmit, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import { BackgroundEraser } from '~/components/panel/BackgroundEraser';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { panelPhotoSrc, type ProductPhoto } from '~/utils/catalog';
import { backQuery, galleryHref } from '~/utils/photo-gallery';

export const handle = { pageHeader: true };

/** BR-FOTO-003: the PNG without background, up to 5 MB (and a little room for the form). */
const MAX_UPLOAD = 5 * 1024 * 1024;

/** SSD-CAT-FOTO-001 FOTO-V03 — the photo to take the background out of, with its product. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const productId = encodeURIComponent(params.productoId ?? '');
  const [product, photos] = await Promise.all([
    apiRequest<{ id: string; nombre: string }>(token, `/catalogo/productos/${productId}`),
    apiRequest<ProductPhoto[]>(token, `/catalogo/productos/${productId}/fotos`),
  ]);
  const photo = photos.find((p) => p.id === params.fotoId);
  if (!photo) throw new Response('No encontramos esa foto.', { status: 404 });
  return { product: { id: product.id, nombre: product.nombre }, photo };
}

/** Saves the PNG made in the browser and comes back to the photo in Fotos, with the same filters. */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const file = form.get('archivo');
  if (!(file instanceof File) || file.size === 0) return data({ ok: false, message: 'Falta la foto sin fondo.' }, { status: 400 });
  if (file.size > MAX_UPLOAD) return data({ ok: false, message: 'La foto sin fondo tiene que ser PNG de hasta 5 MB.' }, { status: 400 });
  const upload = new FormData();
  upload.append('archivo', file, 'sin-fondo.png');
  const updatedAt = String(form.get('updatedAt') ?? '');
  if (updatedAt) upload.append('updatedAt', updatedAt);
  const productId = encodeURIComponent(params.productoId ?? '');
  const photoId = encodeURIComponent(params.fotoId ?? '');
  try {
    await apiUpload(token, `/catalogo/productos/${productId}/fotos/${photoId}/sin-fondo`, upload, 'PUT');
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
  return redirect(galleryHref(String(form.get('volver') ?? ''), 'Listo: la foto quedó sin fondo.', params.fotoId));
}

export default function BackgroundPage() {
  const { product, photo } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const submit = useSubmit();
  const [searchParams] = useSearchParams();
  const back = backQuery(searchParams.toString());
  const gallery = `/panel/mercaderia/fotos?${new URLSearchParams([...new URLSearchParams(back), ['f', photo.id]]).toString()}`;
  // A retouch starts from the original: the brush works over the whole photo again.
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader eyebrow="Gestión de Inventario · Fotos" title="Sacar el fondo" lead={`${product.nombre}: la foto original queda igual; esto guarda otra versión sin fondo.`} action={<Link to={gallery} className="ws-button ws-button--outline ws-button--auto">Volver a Fotos</Link>} />
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}
      <section className="ws-card">
        <BackgroundEraser
          src={panelPhotoSrc(product.id, photo.id)}
          busy={navigation.state !== 'idle'}
          onCancel={() => navigate(gallery)}
          onSave={(png) => {
            const form = new FormData();
            form.append('archivo', new File([png], 'sin-fondo.png', { type: 'image/png' }));
            if (photo.updatedAt) form.append('updatedAt', photo.updatedAt);
            form.append('volver', back);
            submit(form, { method: 'post', encType: 'multipart/form-data' });
          }}
        />
      </section>
    </div>
  );
}
