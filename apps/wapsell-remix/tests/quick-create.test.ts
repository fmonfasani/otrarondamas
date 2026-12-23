import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Hierarchy } from '../app/utils/catalog';
import { QUICK_CREATE_PATH, cleanAttributes, qrByDefault, quickCreatePayload, stepOfMessage } from '../app/utils/quick-create';

// SSD-CAT-ALTA-001 stage 1 — the quick product create (CAT-V14).
const hierarchy: Hierarchy = {
  familias: [{ id: 'f1', nombre: 'Bebidas', prefijo: 'BEB' }],
  subfamilias: [{ id: 's1', nombre: 'General', prefijo: 'GEN', familiaId: 'f1' }],
  tipos: [{ id: 't1', nombre: 'General', prefijo: 'GEN', subfamiliaId: 's1' }],
  subtipos: [{ id: 'st1', nombre: 'General', prefijo: 'GEN', tipoId: 't1' }],
};

const KEY = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const fields = (changes: Record<string, string> = {}) => ({
  claveIdempotencia: KEY,
  nombre: ' Vino Malbec ',
  marca: '',
  subfamiliaId: 's1',
  unidadBase: 'UNIDAD',
  atributos: JSON.stringify([{ nombre: 'Contenido', valor: '750 cc' }]),
  codigo: '',
  crearQr: 'true',
  costo: '1.000',
  precioMinorista: '1.500,50',
  ...changes,
});

describe('quick create body', () => {
  it('builds the body with the full category chain, the prices and the attributes', () => {
    const built = quickCreatePayload(fields(), hierarchy);
    expect(built).toEqual({
      ok: true,
      body: {
        claveIdempotencia: KEY,
        nombre: 'Vino Malbec',
        unidadBase: 'UNIDAD',
        familiaId: 'f1',
        subfamiliaId: 's1',
        tipoId: 't1',
        subtipoId: 'st1',
        costo: 1000,
        precioMinorista: 1500.5,
        atributos: [{ nombre: 'Contenido', valor: '750 cc' }],
        crearQr: true,
      },
    });
  });

  it('sends the code and the brand only when there are', () => {
    const built = quickCreatePayload(fields({ codigo: ' 7790001234567 ', marca: 'Trapiche', crearQr: 'false' }), hierarchy);
    expect(built.ok && built.body).toMatchObject({ codigo: '7790001234567', marca: 'Trapiche', crearQr: false });
  });

  it('asks for the name, the category, the price and the cost (D-ALTA-06 A)', () => {
    expect(quickCreatePayload(fields({ nombre: ' ' }), hierarchy)).toEqual({ ok: false, message: 'El nombre es obligatorio.' });
    expect(quickCreatePayload(fields({ subfamiliaId: 'otra' }), hierarchy)).toEqual({ ok: false, message: 'Elegí una categoría.' });
    expect(quickCreatePayload(fields({ costo: '' }), hierarchy)).toEqual({ ok: false, message: 'El costo y el precio de venta son obligatorios.' });
    expect(quickCreatePayload(fields({ precioMinorista: '0' }), hierarchy)).toEqual({ ok: false, message: 'Los precios tienen que ser números mayores a cero.' });
  });

  it('refuses a form without its key and attributes it cannot read', () => {
    expect(quickCreatePayload(fields({ claveIdempotencia: 'x' }), hierarchy).ok).toBe(false);
    expect(quickCreatePayload(fields({ atributos: '{roto' }), hierarchy).ok).toBe(false);
  });
});

describe('attributes (D-ALTA-05 A)', () => {
  it('drops the half-filled ones and refuses a repeated name', () => {
    expect(cleanAttributes([{ nombre: ' Color ', valor: ' Bordo ' }, { nombre: 'Talle', valor: '' }])).toEqual({
      ok: true,
      atributos: [{ nombre: 'Color', valor: 'Bordo' }],
    });
    expect(cleanAttributes([{ nombre: 'Color', valor: 'Bordo' }, { nombre: 'color', valor: 'Rojo' }])).toEqual({
      ok: false,
      message: 'El atributo «color» está repetido.',
    });
  });

  it('takes up to 12', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ nombre: `A${i}`, valor: 'x' }));
    expect(cleanAttributes(many).ok).toBe(false);
    expect(cleanAttributes(many.slice(0, 12)).ok).toBe(true);
  });
});

describe('QR by default (D-ALTA-10 A)', () => {
  it('is on only when the product has no code', () => {
    expect(qrByDefault('')).toBe(true);
    expect(qrByDefault('  ')).toBe(true);
    expect(qrByDefault('7790001234567')).toBe(false);
  });
});

describe('a server answer goes back to its step', () => {
  it('maps the message to the step to fix', () => {
    expect(stepOfMessage('Ese código ya es de «Vino».')).toBe('codigo');
    expect(stepOfMessage('El costo y el precio de venta son obligatorios.')).toBe('precio');
    expect(stepOfMessage('Elegí una categoría.')).toBe('datos');
    expect(stepOfMessage('No pudimos conectarnos.')).toBe('revisar');
  });
});

describe('the address the wizard saves to', () => {
  it('is a route of the API', () => {
    const api = readFileSync(join(__dirname, '../../api/src/catalog/catalog.controller.ts'), 'utf8');
    const base = /@Controller\('([^']+)'\)/.exec(api)?.[1];
    const routes = [...api.matchAll(/@Post\('([^']+)'\)/g)].map((match) => `/${base}/${match[1]}`);
    expect(routes).toContain(QUICK_CREATE_PATH);
  });
});
