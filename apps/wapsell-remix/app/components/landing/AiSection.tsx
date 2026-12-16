import { Bell, Megaphone, PackageSearch, Sparkles, TrendingUp } from 'lucide-react';

const SUGGESTIONS = [
  { icon: PackageSearch, title: 'Reponer stock', body: '3 productos por quedarse sin stock' },
  { icon: TrendingUp, title: 'Demanda en alza', body: 'Las bebidas se venden más los viernes' },
  { icon: Megaphone, title: 'Oportunidad', body: '12 clientes que hace un mes no compran' },
];

/** Owner decision 2026-11-30: the landing presents Wapsell's AI assistant. */
export function AiSection() {
  return (
    <section id="plataforma" className="lp-section lp-ai" aria-labelledby="lp-ai-title">
      <div className="lp-inner lp-split">
        <div className="lp-intro lp-intro--left">
          <p className="lp-eyebrow">PLATAFORMA INTELIGENTE</p>
          <h2 id="lp-ai-title" className="lp-title">Conectá, gestioná y <em>anticipá</em> tu negocio.</h2>
          <p className="lp-lead">
            Wapsell junta tus ventas, pedidos, stock y clientes, y con IA te avisa lo que conviene mirar:
            qué reponer, qué se vende más y a quién volver a escribirle.
          </p>
          <ul className="lp-checks lp-checks--col">
            <li><Sparkles size={16} aria-hidden="true" /> Sugerencias a partir de tus propios datos</li>
            <li><Bell size={16} aria-hidden="true" /> Alertas de stock y pedidos en tiempo real</li>
          </ul>
        </div>
        <div className="lp-ai__panel" aria-hidden="true">
          <p className="lp-ai__head"><Sparkles size={18} /> Wapsell te sugiere</p>
          {SUGGESTIONS.map(({ icon: Icon, title, body }) => (
            <div className="lp-ai__item" key={title}>
              <span><Icon size={20} /></span>
              <div><b>{title}</b><small>{body}</small></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
