const FAQS = [
  { q: '¿Qué es Wapsell?', a: 'Una plataforma para vender en tu local, por chat y en tu tienda online, con el mismo stock, la misma caja y tus clientes en un solo lugar.' },
  { q: '¿Cuánto tardo en empezar?', a: 'Menos de 15 minutos: creás tu cuenta, cargás tus primeros productos y tu tienda queda lista para compartir. Tu panel te guía paso a paso.' },
  { q: '¿Cuánto cuesta?', a: 'Podés probar Wapsell gratis durante 14 días.' },
  { q: '¿Cómo cobro?', a: 'En el local, en efectivo, por transferencia o con QR. Online, con tu propia cuenta de Mercado Pago: la plata va directo a tu cuenta.' },
  { q: '¿Puedo trabajar con mi equipo?', a: 'Sí. Invitá a vendedores, a quien maneja el stock y a tus repartidores; cada uno ve lo que necesita.' },
  { q: '¿Necesito conocimientos técnicos?', a: 'No. Si sabés usar WhatsApp, sabés usar Wapsell.' },
];

export function FaqSection() {
  return (
    <section id="preguntas" className="lp-section lp-section--tint" aria-labelledby="lp-faq-title">
      <div className="lp-inner lp-split lp-split--top">
        <div className="lp-intro lp-intro--left">
          <p className="lp-eyebrow">PREGUNTAS FRECUENTES</p>
          <h2 id="lp-faq-title" className="lp-title">Lo importante, <em>antes de empezar.</em></h2>
        </div>
        <div className="lp-faq">
          {FAQS.map((item) => (
            <details className="lp-faq__item" key={item.q}>
              <summary>{item.q}<span aria-hidden="true">+</span></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
