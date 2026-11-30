const FAQS = [
  { q: '¿Qué es Wapsell?', a: 'Wapsell es una plataforma para reunir conversaciones de clientes, organizar la atención y trabajar en equipo desde un mismo lugar.' },
  { q: '¿Qué canales puedo conectar?', a: 'La experiencia contempla canales como WhatsApp, Instagram y Messenger. La conexión efectiva depende de la disponibilidad, configuración y permisos de cada cuenta.' },
  { q: '¿Puedo trabajar con otras personas de mi negocio?', a: 'Sí. Wapsell está pensado para que un equipo pueda asignar conversaciones, compartir notas internas y mantener el contexto de cada cliente.' },
  { q: '¿Wapsell responde automáticamente por mi equipo?', a: 'Podés organizar flujos para tareas habituales, como dar la bienvenida o asignar una consulta. La automatización no reemplaza la intervención humana cuando hace falta.' },
  { q: '¿Cómo empiezo?', a: 'Ingresá en “Empezar con Wapsell” para conocer el proceso de alta y preparar tu negocio.' },
];

/** Answers only capabilities described by the current product and experience specifications. */
export function FaqSection() {
  return (
    <section id="preguntas" className="lp-section lp-faq" aria-labelledby="lp-faq-title">
      <div className="lp-inner lp-faq__layout">
        <div className="lp-intro">
          <p className="lp-intro__eyebrow">08 / PREGUNTAS FRECUENTES</p>
          <h2 id="lp-faq-title" className="lp-intro__title">Lo importante,<br />antes de empezar.</h2>
          <p className="lp-intro__lead">Si necesitás evaluar un caso particular, podés iniciar el proceso y conocer el alcance para tu negocio.</p>
        </div>
        <div className="lp-faq__list">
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
