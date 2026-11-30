const STEPS = [
  { number: '01', title: 'Conectá tus canales', body: 'Reuní los puntos de contacto que usa tu negocio. La disponibilidad de cada conexión depende de la cuenta y sus permisos.' },
  { number: '02', title: 'Ordená cada conversación', body: 'Visualizá los mensajes en una bandeja compartida, con contexto para entender qué necesita cada cliente.' },
  { number: '03', title: 'Dale continuidad', body: 'Asigná responsables, compartí notas y organizá el seguimiento para que cada consulta tenga un próximo paso.' },
];

/** Explains the product onboarding without promising unsupported integrations or results. */
export function HowItWorksSection() {
  return (
    <section id="como-funciona" className="lp-section lp-how" aria-labelledby="lp-how-title">
      <div className="lp-inner lp-intro">
        <p className="lp-intro__eyebrow">06 / EMPEZÁ POR LO ESENCIAL</p>
        <h2 id="lp-how-title" className="lp-intro__title">De mensajes dispersos<br />a una operación conectada.</h2>
        <p className="lp-intro__lead">Un punto de partida claro para ordenar la atención y acompañar mejor cada oportunidad.</p>
      </div>
      <ol className="lp-inner lp-how__steps">
        {STEPS.map((step) => (
          <li className="lp-how__step" key={step.number}>
            <span className="lp-how__number">{step.number}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
