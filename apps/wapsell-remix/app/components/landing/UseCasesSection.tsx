const USE_CASES = [
  { number: 'A', title: 'Comercios y tiendas', body: 'Respondé consultas sobre productos, disponibilidad y compras sin perder el contexto de cada persona.' },
  { number: 'B', title: 'Equipos comerciales', body: 'Distribuí conversaciones, compartí información y mantené visible quién continúa cada oportunidad.' },
  { number: 'C', title: 'Atención al cliente', body: 'Dale continuidad a consultas, cambios y seguimientos desde un espacio de trabajo común.' },
];

/** Audience framing based on Wapsell's documented messaging and team workflows. */
export function UseCasesSection() {
  return (
    <section id="para-quien" className="lp-section lp-use-cases" aria-labelledby="lp-use-cases-title">
      <div className="lp-inner lp-intro">
        <p className="lp-intro__eyebrow">07 / PARA NEGOCIOS QUE CONVERSAN</p>
        <h2 id="lp-use-cases-title" className="lp-intro__title">Si tus clientes te escriben,<br />Wapsell puede ordenar el trabajo.</h2>
        <p className="lp-intro__lead">Una experiencia pensada para negocios que atienden, venden y acompañan clientes a través de conversaciones.</p>
      </div>
      <div className="lp-inner lp-use-cases__grid">
        {USE_CASES.map((item) => (
          <article className="lp-use-case" key={item.number}>
            <span>{item.number}</span>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
