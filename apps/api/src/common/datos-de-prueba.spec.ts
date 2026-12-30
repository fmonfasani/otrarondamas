import { Prisma } from '@prisma/client';
import {
  DATOS_DE_PRUEBA,
  NEGOCIO_REAL,
  SIN_DATOS_DE_PRUEBA_SQL,
  SQL_SIN_DATOS_DE_PRUEBA,
  corridaActual,
  emailDePrueba,
  empresaDePrueba,
  esEmailDePrueba,
  esEmpresaDePrueba,
  exigirBaseDePrueba,
  marcaDeEmpresa,
  nombreDePrueba,
} from './datos-de-prueba';

describe('Convención de datos de prueba (matriz de procesos)', () => {
  it('un Negocio de prueba lleva la marca en configuracion, sin migración', () => {
    const data = empresaDePrueba({
      nombre: 'Kiosco Caja',
      proceso: 'UC-CASH-01.V0',
      corrida: 'gh-42-1',
    });
    expect(data.nombre).toBe('[TEST] Kiosco Caja · gh-42-1');
    expect(data.slug).toBe('test-kiosco-caja-gh-42-1');
    expect(data.configuracion[DATOS_DE_PRUEBA.clave]).toEqual({
      corrida: 'gh-42-1',
      proceso: 'UC-CASH-01.V0',
      creadoAt: expect.any(String),
    });
    expect(esEmpresaDePrueba(data)).toBe(true);
  });

  it('conserva la configuración que el test necesite', () => {
    const data = empresaDePrueba({ nombre: 'X', corrida: 'c', configuracion: { moneda: 'ARS' } });
    expect(data.configuracion).toMatchObject({ moneda: 'ARS' });
    expect(marcaDeEmpresa(data)?.corrida).toBe('c');
  });

  it('un negocio real llamado «Test» no cuenta como prueba: solo vale la clave', () => {
    expect(esEmpresaDePrueba({ configuracion: {} })).toBe(false);
    expect(esEmpresaDePrueba({ configuracion: null })).toBe(false);
    expect(esEmpresaDePrueba({ configuracion: [] })).toBe(false);
    expect(esEmpresaDePrueba({ configuracion: { moneda: 'ARS' } })).toBe(false);
  });

  it('con la clave es de prueba aunque la marca esté incompleta, igual que los filtros de la base', () => {
    expect(esEmpresaDePrueba({ configuracion: { datosDePrueba: true } })).toBe(true);
    expect(esEmpresaDePrueba({ configuracion: { datosDePrueba: null } })).toBe(true);
    expect(marcaDeEmpresa({ configuracion: { datosDePrueba: true } })).toBeNull();
    expect(marcaDeEmpresa({ configuracion: { datosDePrueba: { corrida: '' } } })).toBeNull();
  });

  it('NEGOCIO_REAL pide la clave ausente (Prisma: path IS NULL)', () => {
    expect(NEGOCIO_REAL).toEqual({
      configuracion: { path: ['datosDePrueba'], equals: Prisma.DbNull },
    });
    expect(SIN_DATOS_DE_PRUEBA_SQL.sql).toBe(SQL_SIN_DATOS_DE_PRUEBA);
  });

  it('nombres y correos de prueba se reconocen a simple vista y no llegan a nadie', () => {
    expect(nombreDePrueba('Yerba 1kg')).toBe('[TEST] Yerba 1kg');
    expect(nombreDePrueba('[TEST] Yerba 1kg')).toBe('[TEST] Yerba 1kg');
    const email = emailDePrueba('Cajera Ana', 'gh-7-2');
    expect(email).toBe('cajera-ana+gh-7-2@pruebas.wapsell.test');
    expect(esEmailDePrueba(email)).toBe(true);
    expect(esEmailDePrueba('ana@gmail.com')).toBe(false);
    expect(esEmailDePrueba(null)).toBe(false);
  });

  it('la corrida sale de TEST_RUN_ID, del run de CI o de una marca local fija', () => {
    expect(corridaActual({ TEST_RUN_ID: 'mi-corrida' })).toBe('mi-corrida');
    expect(corridaActual({ GITHUB_RUN_ID: '99', GITHUB_RUN_ATTEMPT: '3' })).toBe('gh-99-3');
    const local = corridaActual({});
    expect(local).toMatch(/^local-\d{4}-\d{2}-\d{2}-/);
    expect(corridaActual({})).toBe(local);
  });

  it('la condición SQL usa el operador ? de jsonb (un negocio sin la clave nunca queda afuera)', () => {
    expect(SQL_SIN_DATOS_DE_PRUEBA).toBe('NOT ("configuracion" ? \'datosDePrueba\')');
  });

  describe('exigirBaseDePrueba', () => {
    const ci = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5432/test_db' };

    it('deja pasar la base de CI', () => {
      expect(() => exigirBaseDePrueba(ci)).not.toThrow();
    });

    it('frena fuera de NODE_ENV=test', () => {
      expect(() => exigirBaseDePrueba({ ...ci, NODE_ENV: 'production' })).toThrow(/NODE_ENV=test/);
    });

    it('frena la base de producción, también por un túnel a localhost', () => {
      expect(() =>
        exigirBaseDePrueba({
          ...ci,
          DATABASE_URL: 'postgresql://u:p@db:5432/otrarondamas?schema=public',
        }),
      ).toThrow(/no es de prueba/);
      expect(() =>
        exigirBaseDePrueba({ ...ci, DATABASE_URL: 'postgresql://u:p@localhost:5432/otrarondamas' }),
      ).toThrow(/no es de prueba/);
      expect(() =>
        exigirBaseDePrueba({ ...ci, DATABASE_URL: 'postgresql://u:p@10.0.0.5:5432/test_db' }),
      ).toThrow(/no es de prueba/);
    });

    it('acepta otra base local solo si se la nombra a propósito', () => {
      const dev = { ...ci, DATABASE_URL: 'postgresql://u:p@localhost:5432/otrarondamas_dev' };
      expect(() => exigirBaseDePrueba(dev)).toThrow();
      expect(() =>
        exigirBaseDePrueba({ ...dev, TEST_DB_PERMITIDA: 'otrarondamas_dev' }),
      ).not.toThrow();
    });

    it('frena una URL que no se puede leer', () => {
      expect(() => exigirBaseDePrueba({ NODE_ENV: 'test', DATABASE_URL: 'no-es-url' })).toThrow(
        /no es una URL/,
      );
    });
  });
});
