import { describe, expect, it } from 'vitest';
import { arcaMessage, arcaPill } from '../app/utils/arca-check';

describe('plan v2 stage F — lo que dijo ARCA del comprobante', () => {
  it('shows a pill only once ARCA was asked', () => {
    expect(arcaPill(null)).toBeNull();
    expect(arcaPill({ estado: 'VERIFICADA', consultadaEn: null, detalle: null })).toMatchObject({ label: 'Verificada en ARCA', tone: 'success' });
    expect(arcaPill({ estado: 'RECHAZADA', consultadaEn: null, detalle: '100: No existe' })).toEqual({
      label: 'Rechazada en ARCA',
      tone: 'danger',
      title: '100: No existe',
    });
    expect(arcaPill({ estado: 'SIN_CONSULTAR', consultadaEn: null, detalle: 'ARCA no respondió' })).toMatchObject({ tone: 'warning', title: 'ARCA no respondió' });
  });

  it('asking again never says the load changed', () => {
    expect(arcaMessage({ estado: 'VERIFICADA', consultadaEn: null, detalle: null })).toEqual({ ok: true, message: 'ARCA la tiene registrada y autorizada.' });
    expect(arcaMessage({ estado: 'RECHAZADA', consultadaEn: null, detalle: '100: No existe' }).message).toBe(
      'ARCA no la tiene como autorizada: 100: No existe. La carga queda igual.',
    );
    expect(arcaMessage({ estado: 'SIN_CONSULTAR', consultadaEn: null, detalle: null })).toEqual({ ok: false, message: 'No se pudo consultar a ARCA. La carga queda igual.' });
    expect(arcaMessage(null).ok).toBe(true);
  });
});
