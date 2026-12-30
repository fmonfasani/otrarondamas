import { Camera, PackageCheck, Sparkles } from 'lucide-react';
import { DemoVideo } from './DemoVideo';

/** Wapsell's AI as it works today (SSD-PROC-DOC-001 E2): it reads the supplier's invoice. */
export function AiSection() {
  return (
    <section id="plataforma" className="lp-section lp-section--tint lp-ai" aria-labelledby="lp-ai-title">
      <div className="lp-inner lp-split lp-split--video">
        <div className="lp-intro lp-intro--left">
          <p className="lp-eyebrow">INTELIGENCIA ARTIFICIAL</p>
          <h2 id="lp-ai-title" className="lp-title">Sacale una foto a la factura. <em>La IA la carga.</em></h2>
          <p className="lp-lead">Se terminó copiar renglón por renglón lo que te trae el proveedor.</p>
          <ul className="lp-checks lp-checks--col">
            <li><Camera size={18} aria-hidden="true" /> Subís la foto o el PDF</li>
            <li><Sparkles size={18} aria-hidden="true" /> La IA lee productos, cantidades y precios</li>
            <li><PackageCheck size={18} aria-hidden="true" /> Revisás, confirmás y se suma a tu stock</li>
          </ul>
        </div>
        <DemoVideo clip="factura" label="La IA lee una factura y los productos se suman al stock" />
      </div>
    </section>
  );
}
