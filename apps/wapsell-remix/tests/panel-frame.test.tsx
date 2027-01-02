import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PageHeader } from '../app/components/panel/PageParts';

// Marco estándar de las vistas del panel: toolbar height, side menu widths and the page's
// contextual selectors.
const strip = (f: string) => readFileSync(join(__dirname, '../app/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const panel = strip('panel.css');

describe('panel frame sizes', () => {
  it('sets the toolbar to 72px on desktop and the side menu to 248px open, 64px closed', () => {
    expect(panel).toMatch(/--panel-rail-w:\s*248px/);
    expect(panel).toMatch(/--panel-rail-closed-w:\s*64px/);
    const desktop = panel.slice(panel.indexOf('@media (min-width: 1024px)'));
    expect(desktop).toMatch(/\.ws-panel\s*\{\s*--panel-toolbar-h:\s*72px;\s*\}/);
    expect(panel).toMatch(/\.ws-panel__toolbar\s*\{[^}]*height:\s*var\(--panel-toolbar-h\)/);
  });

  it('D-UI-02 A: the toolbar is 68px on phone and tablet', () => {
    const base = panel.slice(0, panel.indexOf('@media'));
    expect(base).toMatch(/--panel-toolbar-h:\s*68px/);
    expect(strip('courier.css')).toMatch(/var\(--panel-toolbar-h,\s*68px\)/);
  });

  it('D-UI-03 C: the list and its detail stack 12px apart on a phone, 16px from 768px, 7/5 from 1280px', () => {
    expect(panel).toMatch(/\.ws-workspace\s*\{[^}]*gap:\s*var\(--space-12\)/);
    expect(panel).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.ws-workspace\s*\{\s*gap:\s*var\(--space-16\);\s*\}\s*\}/);
    expect(panel).toMatch(/grid-template-columns:\s*minmax\(0, 7fr\) minmax\(0, 5fr\)/);
  });

  it('places everything under the toolbar from the same height (no hard-coded 64px toolbar)', () => {
    for (const sheet of [panel, strip('courier.css')]) {
      expect(sheet).not.toMatch(/top:\s*64px/);
      expect(sheet).not.toMatch(/100d?vh - 64px/);
    }
    expect(panel).not.toMatch(/width:\s*256px/);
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
