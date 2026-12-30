import { Images, Image as ImageIcon, Palette, ReceiptText, Share2, Shapes } from 'lucide-react';
import { DemoVideo } from './DemoVideo';

/** What a Business customizes today (panel: Tu marca, Mercadería). The cover is the picture of its Inicio, for the team. */
const PARTS = [
  { icon: Shapes, tone: 'azul', title: 'Tu logo', body: 'Subí el que ya tenés o armá uno con tus iniciales, en la forma que más te guste.' },
  { icon: ImageIcon, tone: 'verde', title: 'Tu portada', body: 'Una foto de tu local o de tus productos que recibe a tu equipo en Inicio.' },
  { icon: Palette, tone: 'durazno', title: 'Tus colores', body: 'Ocho paletas que se leen bien en el celular y en la computadora.' },
  { icon: Images, tone: 'coral', title: 'Tus publicaciones', body: 'Vos decidís qué productos se ven en la tienda, con tus fotos y tus precios.' },
  { icon: ReceiptText, tone: 'amarillo', title: 'Tus comprobantes', body: 'Con tu logo, tu teléfono, tu dirección y un mensaje para quien te compra.' },
  { icon: Share2, tone: 'azul', title: 'Tu link', body: 'Una dirección propia para compartir tu tienda por WhatsApp o en tus redes.' },
] as const;

/** Owner decision 2026-11-30: each store carries its own logo and colors on Wapsell's design system. */
export function BrandSection() {
  return (
    <section id="tu-marca" className="lp-section lp-tour" aria-labelledby="lp-brand-title">
      <div className="lp-inner lp-intro">
        <p className="lp-eyebrow">TU MARCA</p>
        <h2 id="lp-brand-title" className="lp-title">Tu logo, tu portada, <em>tus colores.</em></h2>
        <p className="lp-lead">Tu tienda se ve como tu negocio. Lo cambiás vos, cuando quieras, sin diseñador.</p>
      </div>
      <div className="lp-inner lp-split lp-split--video">
        <div className="lp-intro lp-intro--left">
          <h3 className="lp-tour__title">Elegís y lo ves en el momento</h3>
          <p className="lp-lead">Probá colores, letras y formas con la vista previa de tu tienda al lado. Guardás cuando te convence.</p>
        </div>
        <DemoVideo clip="marca" label="Se eligen los colores, el logo y la portada del negocio" />
      </div>
      <div className="lp-inner lp-split lp-split--video lp-split--flip">
        <div className="lp-intro lp-intro--left">
          <h3 className="lp-tour__title">Publicá varios productos de una vez</h3>
          <p className="lp-lead">Marcás los que querés vender online y los publicás juntos. El resto lo seguís vendiendo en el local.</p>
        </div>
        <DemoVideo clip="publicar" label="Se marcan varios productos y se publican juntos en la tienda" />
      </div>
      <ul className="lp-inner lp-parts">
        {PARTS.map(({ icon: Icon, tone, title, body }) => (
          <li key={title}>
            <span className={`lp-tile lp-tile--${tone}`}><Icon size={24} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
