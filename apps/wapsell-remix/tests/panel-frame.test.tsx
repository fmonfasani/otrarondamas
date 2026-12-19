import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PageHeader, Workspace } from '../app/components/panel/PageParts';

// Marco estándar de las vistas del panel: toolbar height, side menu widths and the page's
// contextual selectors.
const strip = (f: string) => readFileSync(join(__dirname, '../app/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const panel = strip('panel.css');

describe('panel frame sizes', () => {
  it('sets the toolbar to 68px on phone and tablet (D-UI-02), 72px on desktop, and the side menu to 248px open, 64px closed', () => {
    expect(panel).toMatch(/\.ws-panel\s*\{[^}]*--panel-toolbar-h:\s*68px;/);
    expect(strip('courier.css')).toContain('var(--panel-toolbar-h, 68px)');
    expect(panel).toMatch(/--panel-rail-w:\s*248px/);
    expect(panel).toMatch(/--panel-rail-closed-w:\s*64px/);
    const desktop = panel.slice(panel.indexOf('@media (min-width: 1024px)'));
    expect(desktop).toMatch(/\.ws-panel\s*\{\s*--panel-toolbar-h:\s*72px;\s*\}/);
    expect(panel).toMatch(/\.ws-panel__toolbar\s*\{[^}]*height:\s*var\(--panel-toolbar-h\)/);
  });

  it('places everything under the toolbar from the same height (no hard-coded 64px toolbar)', () => {
    for (const sheet of [panel, strip('courier.css')]) {
      expect(sheet).not.toMatch(/top:\s*64px/);
      expect(sheet).not.toMatch(/100d?vh - 64px/);
    }
    expect(panel).not.toMatch(/width:\s*256px/);
  });
});

describe('list + detail workspace (D-UI-01, D-UI-03 C)', () => {
  it('puts the list and the detail in 7/5 columns only from 1280px, with a 768px gap step', () => {
    expect(panel).toMatch(/\.ws-workspace\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    const wide = panel.slice(panel.indexOf('@media (min-width: 1280px) {\n  .ws-workspace'));
    expect(wide).toMatch(/\.ws-workspace:has\(> \.ws-workspace__detail\)\s*\{\s*grid-template-columns:\s*minmax\(0, 7fr\) minmax\(0, 5fr\);/);
    expect(panel).toMatch(/@media \(min-width: 768px\) \{ \.ws-workspace \{ gap: var\(--space-16\); \} \}/);
  });

  it('renders the list and the detail as named cards', () => {
    const html = renderToStaticMarkup(<Workspace listLabel="Movimientos" list={<p>lista</p>} detail={<p>detalle</p>} detailLabel="Movimiento" />);
    expect(html).toBe(
      '<div class="ws-workspace"><section class="ws-card ws-workspace__list" aria-label="Movimientos"><p>lista</p></section>' +
        '<aside class="ws-card ws-workspace__detail" aria-label="Movimiento"><p>detalle</p></aside></div>',
    );
  });

  it('leaves the detail out when nothing is selected, so the list takes the whole width', () => {
    const html = renderToStaticMarkup(<Workspace listLabel="Movimientos" list={<p>lista</p>} detail={null} />);
    expect(html).not.toContain('ws-workspace__detail');
  });
});

describe('PageHeader selectors', () => {
  it('groups the selectors with a name, before the main action', () => {
    const html = renderToStaticMarkup(
      <PageHeader title="Caja" selectors={<select aria-label="Local" />} selectorsLabel="Local y caja" action={<button type="button">Abrir caja</button>} />,
    );
    expect(html).toContain('<div class="ws-page__selectors" role="group" aria-label="Local y caja"><select aria-label="Local"></select></div>');
    expect(html.indexOf('ws-page__selectors')).toBeLessThan(html.indexOf('Abrir caja'));
  });

  it('keeps the header as before when a page has no selectors', () => {
    expect(renderToStaticMarkup(<PageHeader title="Caja" action={<b>x</b>} />)).toContain('<div class="ws-page__actions"><b>x</b></div>');
    expect(renderToStaticMarkup(<PageHeader title="Caja" />)).not.toContain('ws-page__actions');
  });
});
