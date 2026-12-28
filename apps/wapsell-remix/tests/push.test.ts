import { describe, expect, it } from 'vitest';
import { keyBytes } from '../app/utils/push';

// E3 — the VAPID public key reaches the browser as base64url and PushManager wants bytes.
describe('push key', () => {
  it('decodes base64url without padding into the exact bytes', () => {
    const bytes = new Uint8Array([4, 255, 0, 62, 63, 250]);
    const encoded = Buffer.from(bytes).toString('base64url');
    expect(encoded).not.toContain('=');
    expect([...keyBytes(encoded)]).toEqual([...bytes]);
  });
});

// Owner 2026-12-28 — «Activá los avisos», al primer uso.
describe('avisos offer', () => {
  it('offers a card the first time, then only a button, and nothing once answered', async () => {
    const { alertsOffer } = await import('../app/utils/push');
    expect(alertsOffer({ supported: true, permission: 'default', asked: false })).toBe('banner');
    expect(alertsOffer({ supported: true, permission: 'default', asked: true })).toBe('button');
    expect(alertsOffer({ supported: true, permission: 'granted', asked: false })).toBeNull();
    expect(alertsOffer({ supported: true, permission: 'denied', asked: false })).toBeNull();
    expect(alertsOffer({ supported: false, permission: 'default', asked: false })).toBeNull();
  });

  it('has one door for all the buyer’s stores and one per store', async () => {
    const { BUYER_PUSH_SETTINGS, storePushSettings, TEAM_PUSH_SETTINGS } = await import('../app/utils/push');
    expect(BUYER_PUSH_SETTINGS).toBe('/chats/avisos');
    expect(storePushSettings('otra ronda')).toBe('/tienda/otra%20ronda/chat/avisos');
    expect(TEAM_PUSH_SETTINGS).toBe('/panel/mensajes/avisos');
  });
});
