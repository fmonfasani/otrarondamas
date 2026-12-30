/**
 * Convención para los datos que crean los tests (matriz de procesos, v0.1).
 *
 * Todo dato de negocio cuelga de un Negocio (`Empresa`, por `businessId`). Por eso la marca va en
 * el Negocio: un test crea su propio Negocio marcado y todo lo que cree adentro queda marcado por
 * herencia. La marca vive en `Empresa.configuracion` (Json), así que **no hace falta migración**.
 *
 *   configuracion.datosDePrueba = { corrida, proceso?, creadoAt }
 *
 * El nombre `[TEST] …`, el slug `test-…` y los correos `@pruebas.wapsell.test` son para que una
 * persona los reconozca. No alcanzan solos: un negocio real puede llamarse «Test». Lo que vale para
 * filtrar es la marca en `configuracion`.
 *
 * Un Negocio es de prueba si su `configuracion` tiene la clave `datosDePrueba`, con cualquier valor.
 * Las métricas de Plataforma, el uso por función, el directorio de tiendas y el control de
 * integridad de Process Intelligence lo dejan afuera con `NEGOCIO_REAL` (Prisma) o
 * `SIN_DATOS_DE_PRUEBA_SQL` (SQL crudo). Las dos formas dan lo mismo: la clave ausente.
 * El panel de cada negocio, su tienda por link y la lista de negocios de Plataforma lo siguen
 * mostrando (Owner 2026-12-30: «Filtrarlos ahora», en métricas, reportes, directorio y PI).
 */
import { Prisma } from '@prisma/client';

export const DATOS_DE_PRUEBA = {
  /** Clave dentro de `Empresa.configuracion`. */
  clave: 'datosDePrueba',
  prefijoNombre: '[TEST] ',
  prefijoSlug: 'test-',
  /** `.test` es un dominio reservado (RFC 2606): ningún correo sale de verdad. */
  dominioEmail: 'pruebas.wapsell.test',
} as const;

export interface MarcaDePrueba {
  /** La corrida que creó el dato: el run de CI o una marca local. */
  corrida: string;
  /** El proceso o la variante de la matriz que lo creó, por ejemplo `UC-CASH-01.V0`. */
  proceso?: string;
  creadoAt: string;
}

let corridaLocal: string | undefined;

/** La corrida de esta ejecución: TEST_RUN_ID, el run de GitHub Actions o una marca local fija. */
export function corridaActual(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TEST_RUN_ID) return env.TEST_RUN_ID;
  if (env.GITHUB_RUN_ID) return `gh-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT ?? '1'}`;
  corridaLocal ??= `local-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8)}`;
  return corridaLocal;
}

export function marcaDePrueba(proceso?: string, corrida = corridaActual()): MarcaDePrueba {
  return { corrida, ...(proceso ? { proceso } : {}), creadoAt: new Date().toISOString() };
}

function slugParte(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** Los datos para crear un Negocio de prueba (`prisma.empresa.create({ data })`). */
export function empresaDePrueba(opciones: {
  nombre: string;
  proceso?: string;
  corrida?: string;
  configuracion?: Record<string, unknown>;
}) {
  const corrida = opciones.corrida ?? corridaActual();
  const sufijo = slugParte(corrida);
  return {
    nombre: `${DATOS_DE_PRUEBA.prefijoNombre}${opciones.nombre} · ${corrida}`,
    slug: `${DATOS_DE_PRUEBA.prefijoSlug}${slugParte(opciones.nombre)}-${sufijo}`,
    configuracion: {
      ...(opciones.configuracion ?? {}),
      [DATOS_DE_PRUEBA.clave]: marcaDePrueba(opciones.proceso, corrida),
    },
  };
}

/** Nombre visible de cualquier otro dato de prueba (producto, cliente, oferta…). */
export function nombreDePrueba(nombre: string): string {
  return nombre.startsWith(DATOS_DE_PRUEBA.prefijoNombre)
    ? nombre
    : `${DATOS_DE_PRUEBA.prefijoNombre}${nombre}`;
}

/** Un correo que no llega a nadie, distinto por corrida. */
export function emailDePrueba(usuario: string, corrida = corridaActual()): string {
  return `${slugParte(usuario) || 'persona'}+${slugParte(corrida)}@${DATOS_DE_PRUEBA.dominioEmail}`;
}

export function esEmailDePrueba(email: string | null | undefined): boolean {
  return email?.toLowerCase().endsWith(`@${DATOS_DE_PRUEBA.dominioEmail}`) ?? false;
}

function configuracionDe(empresa: { configuracion?: unknown }): Record<string, unknown> | null {
  const config = empresa.configuracion;
  return config && typeof config === 'object' && !Array.isArray(config)
    ? (config as Record<string, unknown>)
    : null;
}

/** Lee la marca de un Negocio, o null si no la tiene completa. Solo cuenta la marca, no el nombre. */
export function marcaDeEmpresa(empresa: { configuracion?: unknown }): MarcaDePrueba | null {
  const marca = configuracionDe(empresa)?.[DATOS_DE_PRUEBA.clave];
  if (!marca || typeof marca !== 'object' || Array.isArray(marca)) return null;
  const corrida = (marca as Record<string, unknown>).corrida;
  return typeof corrida === 'string' && corrida.length > 0 ? (marca as MarcaDePrueba) : null;
}

/** Igual que los filtros de la base: es de prueba si tiene la clave, con cualquier valor. */
export function esEmpresaDePrueba(empresa: { configuracion?: unknown }): boolean {
  const config = configuracionDe(empresa);
  return config !== null && Object.prototype.hasOwnProperty.call(config, DATOS_DE_PRUEBA.clave);
}

/**
 * Filtro Prisma de un Negocio real: `configuracion` sin la clave. Prisma lo traduce a
 * `configuracion #> '{datosDePrueba}' IS NULL` (probado contra PostgreSQL en
 * test/integration/negocios-de-prueba.integration-spec.ts). Se suma a otros filtros con `...`.
 */
export const NEGOCIO_REAL = {
  configuracion: { path: [DATOS_DE_PRUEBA.clave], equals: Prisma.DbNull },
} satisfies Prisma.EmpresaWhereInput;

/**
 * Condición SQL para dejar afuera los Negocios de prueba (`configuracion` es jsonb y obligatoria).
 * `?` da false cuando falta la clave, así que un negocio real nunca queda afuera por un NULL.
 */
export const SQL_SIN_DATOS_DE_PRUEBA = `NOT ("configuracion" ? '${DATOS_DE_PRUEBA.clave}')`;

/** La misma condición para meter en un `$queryRaw` (una consulta sobre "Empresa"). */
export const SIN_DATOS_DE_PRUEBA_SQL = Prisma.raw(SQL_SIN_DATOS_DE_PRUEBA);

/**
 * Corta un test de integración que apunta a una base que no es de prueba. Un test nunca corre
 * contra producción: exige NODE_ENV=test, una base local **y** con «test» en su nombre (como la de
 * CI, `localhost/test_db`). Un túnel a producción también es «localhost», por eso no alcanza el host.
 * Para otra base local, se la nombra a propósito en TEST_DB_PERMITIDA.
 */
export function exigirBaseDePrueba(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'test') {
    throw new Error('Los datos de prueba solo se crean con NODE_ENV=test.');
  }
  let host = '';
  let base = '';
  try {
    const parsed = new URL(env.DATABASE_URL ?? '');
    host = parsed.hostname;
    base = parsed.pathname.replace(/^\//, '');
  } catch {
    throw new Error('DATABASE_URL no es una URL válida.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  const permitida = Boolean(env.TEST_DB_PERMITIDA) && env.TEST_DB_PERMITIDA === base;
  if (!local || (!/test/i.test(base) && !permitida)) {
    throw new Error(`La base «${base}» en «${host}» no es de prueba: no se crean datos ahí.`);
  }
}
