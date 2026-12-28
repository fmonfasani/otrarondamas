import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { ALERTS_CHANGED, askForAlerts, currentAlertsOffer, markOffered } from '~/utils/push';

/**
 * Owner 2026-12-28 — «Activá los avisos», al primer uso: a card the first time this browser
 * comes; after an answer or «Ahora no», only a small button (or nothing, with `quiet`). Hidden
 * once allowed or blocked, and where the browser cannot do push.
 */
export function AlertsOffer({
  settingsUrl,
  text,
  quiet = false,
  className = '',
}: Readonly<{ settingsUrl: string; text: string; quiet?: boolean; className?: string }>) {
  const [offer, setOffer] = useState<'banner' | 'button' | null>(null);
  useEffect(() => {
    const refresh = () => setOffer(currentAlertsOffer());
    refresh();
    window.addEventListener(ALERTS_CHANGED, refresh);
    return () => window.removeEventListener(ALERTS_CHANGED, refresh);
  }, []);
  if (offer === null || (offer === 'button' && quiet)) return null;
  const activate = () => void askForAlerts(settingsUrl);
  if (offer === 'button') {
    return (
      <button type="button" className={`ws-alerts-offer__small ${className}`} onClick={activate}>
        <Bell size={14} aria-hidden="true" /> Activar avisos
      </button>
    );
  }
  return (
    <section className={`ws-alerts-offer ${className}`} aria-label="Avisos de mensajes">
      <Bell size={20} aria-hidden="true" className="ws-alerts-offer__icon" />
      <p>{text}</p>
      <div className="ws-alerts-offer__actions">
        <button type="button" className="ws-alerts-offer__yes" onClick={activate}>
          Activar avisos
        </button>
        <button
          type="button"
          className="ws-alerts-offer__no"
          onClick={() => {
            markOffered();
            window.dispatchEvent(new Event(ALERTS_CHANGED));
          }}
        >
          <X size={14} aria-hidden="true" /> Ahora no
        </button>
      </div>
    </section>
  );
}
