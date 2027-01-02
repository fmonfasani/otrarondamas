import type { MetaFunction } from 'react-router';
import { LegalPage } from '~/components/legal/LegalPage';

export const meta: MetaFunction = () => [
  { title: 'Política de privacidad · Wapsell' },
  {
    name: 'description',
    content: 'Qué datos trata Wapsell, para qué y cómo ejercer tus derechos.',
  },
];

/** Política de privacidad (base; to be reviewed by a lawyer). Required by Google and Meta. */
export default function Privacidad() {
  return (
    <LegalPage title="Política de privacidad" updated="30 de diciembre de 2026">
      <p>
        Wapsell es una plataforma para que comercios vendan, cobren y conversen con sus clientes.
        Esta política explica qué datos personales tratamos, para qué y cómo podés ejercer tus
        derechos, conforme a la Ley 25.326 de Protección de los Datos Personales de la República
        Argentina.
      </p>

      <h2>1. Quién es responsable</h2>
      <p>
        Hay dos roles distintos. <b>Wapsell</b> es responsable de los datos de las cuentas que usan
        la plataforma (dueños y equipos de los comercios). <b>Cada comercio</b> es responsable de
        los datos de sus propios clientes; Wapsell los trata por cuenta del comercio, solo para
        prestarle el servicio. Contacto: <a href="mailto:admin@wapsell.com">admin@wapsell.com</a>.
      </p>

      <h2>2. Qué datos tratamos</h2>
      <ul>
        <li>
          <b>Cuentas del equipo:</b> nombre, email, rol en el negocio, contraseña (guardada cifrada)
          y, si se activa, la verificación en dos pasos.
        </li>
        <li>
          <b>Legajo del equipo:</b> si trabajás en un negocio y completás tu legajo, guardamos lo que
          cargues: DNI, teléfono, domicilio, los datos de tu vehículo y tus documentos. Con tu DNI
          consultamos a ARCA para comprobar tu identidad, y guardamos tu nombre y tu CUIL. Lo ven el
          dueño del negocio y las personas que autorice.
        </li>
        <li>
          <b>Ingreso con Google:</b> si elegís ingresar con Google, recibimos tu nombre, tu email y
          tu foto de perfil. No accedemos a tus correos, archivos ni contactos de Google.
        </li>
        <li>
          <b>Ingreso con Facebook:</b> si elegís continuar con Facebook, recibimos tu nombre, tu
          email y tu foto de perfil, solo para crear tu cuenta y dejarte entrar. No vemos tus
          publicaciones, tus amigos ni tus mensajes, y no publicamos nada en tu nombre.
        </li>
        <li>
          <b>Instagram de los creadores:</b> si creás contenido y conectás tu Instagram, recibimos tu
          usuario, nombre, foto, biografía, sitio web, tipo de cuenta y cuántos seguidores, seguidos
          y publicaciones tenés. Se muestran en tu vidriera de creador y los volvemos a leer una vez
          por día para que estén al día. No leemos tus mensajes ni tus publicaciones, y no publicamos
          nada en tu nombre.
        </li>
        <li>
          <b>Clientes de cada tienda:</b> nombre, email, teléfono, dirección de entrega, pedidos,
          compras, devoluciones y los mensajes que intercambian con el comercio.
        </li>
        <li>
          <b>Operación del comercio:</b> productos, precios, stock, ventas, caja y el registro de
          auditoría de quién hizo cada cambio.
        </li>
        <li>
          <b>Reportes:</b> si reportás una tienda, un producto, una opinión, un perfil, un chat o a
          la persona con la que hablás, guardamos el motivo, lo que nos cuentes y una copia de lo que
          reportaste (de un chat, los últimos mensajes). Lo ve el equipo de Wapsell para revisarlo;
          a quien reportaste no le decimos quién fue.
        </li>
        <li>
          <b>Tiendas que bloqueás:</b> guardamos cuáles son, para que no te escriban ni te
          aparezcan sus productos. La tienda no se entera, y podés desbloquearla cuando quieras.
        </li>
        <li>
          <b>Personas que un comercio bloquea:</b> guardamos a quién bloqueó, para que no le escriba
          por el chat. Sus pedidos y compras siguen igual.
        </li>
        <li>
          <b>Códigos de creadores:</b> si entrás a una tienda por el link de un creador, guardamos en
          tu navegador, durante 7 días, su código y cuándo entraste (una cookie propia, una por
          tienda). Sirve para decirle a esa tienda que tu compra llegó por ese creador. El creador ve
          el monto y la fecha de la compra; nunca quién sos ni qué compraste. Podés borrar el código
          antes de confirmar el pedido.
        </li>
        <li>
          <b>Ubicación, solo si la permitís:</b> para mostrarte las tiendas cercanas la usamos en tu
          teléfono, sin guardarla. Si guardás una dirección de entrega, guardamos el punto que
          marcaste en el mapa, y lo ve la tienda a la que le comprás. Si repartís pedidos, mientras
          llevás uno guardamos por dónde vas, con la pantalla de entregas abierta, para que la
          tienda y quien compró vean el recorrido; se borra a los 30 días.
        </li>
        <li>
          <b>Cámara, micrófono y archivos, solo si los usás:</b> guardamos las fotos, los audios y
          los archivos que enviás en un chat, y las fotos que cargás de tus productos, de tu
          perfil o de tus trabajos como creador. Al escanear un código, la imagen de la cámara no sale de tu teléfono.
        </li>
        <li>
          <b>Avisos, solo si los activás:</b> guardamos la dirección que tu navegador nos da para
          mandarlos. Llegan a través del servicio de avisos de tu navegador (Google, Apple o
          Mozilla).
        </li>
        <li>
          <b>Uso del panel:</b> contamos cuántas veces por día el equipo de cada comercio abre cada
          pantalla, para mejorar Wapsell. No guardamos qué persona fue.
        </li>
        <li>
          <b>Datos técnicos:</b> registros de acceso y de errores necesarios para la seguridad y el
          funcionamiento.
        </li>
      </ul>

      <h2>3. Para qué los usamos</h2>
      <ul>
        <li>Dar acceso a la plataforma y proteger las cuentas.</li>
        <li>Que cada comercio gestione sus ventas, pedidos, cobros, devoluciones y mensajes.</li>
        <li>
          Enviar emails necesarios del servicio: invitaciones, recuperación de contraseña y avisos
          de pedidos.
        </li>
        <li>
          Enviar novedades de Wapsell a quien se anotó o nos dio su email. Cada correo trae un
          enlace para darse de baja con un clic. Para saber si interesan, Resend nos avisa si se
          abrió y si se tocó algún enlace: guardamos solo la primera apertura, el primer clic y
          cuántos clics hubo, sin tu IP, tu navegador ni el enlace que tocaste. La apertura se
          detecta con una imagen invisible; si tu programa de correo bloquea las imágenes, no nos
          llega.
        </li>
        <li>Mantener la seguridad, prevenir fraudes y cumplir obligaciones legales.</li>
      </ul>
      <p>No vendemos datos personales ni los usamos para publicidad de terceros.</p>

      <h2>4. Con quién los compartimos</h2>
      <p>Solo con proveedores que necesitamos para prestar el servicio, y para ese fin:</p>
      <ul>
        <li>
          <b>Hetzner</b> (alojamiento de los servidores, Unión Europea).
        </li>
        <li>
          <b>Resend</b> (envío de emails).
        </li>
        <li>
          <b>Mercado Pago</b> (cobros online, cuando el comercio lo conecta; cobra en la cuenta del
          propio comercio).
        </li>
        <li>
          <b>Google</b> (solo si elegís ingresar con Google).
        </li>
        <li>
          <b>Meta</b> (solo si elegís continuar con Facebook o conectar tu Instagram).
        </li>
        <li>
          <b>ARCA</b> (solo si cargás tu DNI en el legajo de un negocio).
        </li>
        <li>
          <b>Anthropic</b> (inteligencia artificial, solo si un negocio la usa: las fotos de facturas que
          manda a leer y lo que escribe para crear su logo o su portada).
        </li>
      </ul>
      <p>
        Algunos de estos proveedores procesan datos fuera de la Argentina, con medidas de protección
        adecuadas.
      </p>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <p>
        Mientras la cuenta o el comercio estén activos y el tiempo que exijan las obligaciones
        legales. El registro de auditoría se conserva cinco años. Las copias de seguridad se
        renuevan periódicamente. Lo que trajo Instagram se borra cuando lo desconectás en Wapsell,
        cuando quitás a Wapsell desde Instagram o cuando borrás tu cuenta.
      </p>

      <h2>6. Seguridad</h2>
      <p>
        Conexiones cifradas (HTTPS), contraseñas guardadas con hash, verificación en dos pasos
        opcional para las cuentas del equipo y obligatoria para quienes administran Wapsell, secretos cifrados, aislamiento de los datos de
        cada comercio y copias de seguridad.
      </p>

      <h2>7. Tus derechos</h2>
      <p>
        Podés borrar tu cuenta para comprar y crear contenido, con los datos que nos dieron Google,
        Facebook o Instagram, desde <a href="/cuenta/eliminar">Eliminar mi cuenta</a>. También podés
        pedir acceso, rectificación, actualización o supresión de tus datos escribiendo a{' '}
        <a href="mailto:admin@wapsell.com">admin@wapsell.com</a>. Si sos cliente de una tienda,
        también podés pedírselo directamente al comercio. Respondemos dentro de los plazos de la Ley
        25.326. La Agencia de Acceso a la Información Pública, órgano de control de la ley, atiende
        las denuncias y reclamos por incumplimiento de las normas de protección de datos personales.
      </p>

      <h2>8. Cambios</h2>
      <p>Si cambiamos esta política, publicamos la versión nueva en esta página con su fecha.</p>
    </LegalPage>
  );
}
