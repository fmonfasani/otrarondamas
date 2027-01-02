import { describe, expect, it } from 'vitest';
import { activeNav, navGroups, navItems } from '../app/components/panel/AppShell';

const labels = (role?: string) => navItems('es', role).map((item) => item.label);
const sections = (role?: string) => navGroups('es', role).map((group) => group.label);

describe('panel menu by role (mirrors the API role matrix)', () => {
  it('shows the Owner every section, in the Owner-approved order, with Ajustes at the bottom', () => {
    expect(sections('OWNER')).toEqual([
      'Inicio', 'Mensajería', 'Pedidos', 'Ventas', 'Caja', 'Clientes', 'Productos', 'Inventario', 'Compras', 'Colaboradores', 'Pasarelas de pago', 'Red', 'Reportes', 'Ajustes',
    ]);
    expect(navGroups('es', 'OWNER').filter((group) => group.footer).map((group) => group.label)).toEqual(['Ajustes']);
    expect(labels('OWNER')).toEqual([
      'Inicio', 'Mensajes', 'Pedidos', 'Pedidos en vivo', 'Entregas', 'Transferencias', 'Ventas', 'Historial', 'Devoluciones', 'Caja', 'Movimientos', 'Arqueo', 'Cierres', 'Clientes', 'Cuenta corriente',
      'Productos', 'Etiquetas y QR', 'Categorías', 'Ofertas', 'Combos', 'Precios', 'Fotos', 'Importar', 'Actividad', 'Stock', 'Conteo', 'Inventarios', 'Compras', 'Proveedores', 'Sugerencia', 'Comparar', 'A pagar', 'Facturas y remitos', 'Equipo', 'Mi legajo', 'Roles y permisos',
      'Cobros', 'Reembolsos', 'Configuración · Mercado Pago y CUIT', 'Creadores', 'Favoritos', 'Atribución', 'Campañas', 'Liquidaciones', 'Reportes', 'Ingresos y gastos', 'Auditoría', 'Rentabilidad', 'Ajustes', 'Sucursales', 'Tu marca', 'Tu plan', 'Pedidos a Wapsell',

    ]);
  });

  it('hides from the Admin only the payment account and the brand', () => {
    // D-PAY-11: the Admin sees the payments (PAYMENTS_VIEW), not the Mercado Pago account.
    expect(labels('ADMIN')).toContain('Cobros');
    // D-PAY-13: the Admin handles refunds (PAYMENTS_REFUND), not the Mercado Pago account.
    expect(labels('ADMIN')).toContain('Reembolsos');
    expect(labels('ADMIN')).not.toContain('Configuración · Mercado Pago y CUIT');
    expect(labels('ADMIN')).not.toContain('Tu marca'); // BRAND_MANAGE: Owner only
    expect(labels('ADMIN')).not.toContain('Tu plan'); // PAYMENTS_CONFIGURE: Owner only (OR-B4-074)
    expect(labels('ADMIN')).not.toContain('Pedidos a Wapsell'); // OR-B4-060 C3: Owner only
    expect(labels('ADMIN')).toContain('Equipo');
    expect(labels('ADMIN')).toContain('Reportes'); // OR-B4-036: REPORTS_VIEW
    expect(labels('ADMIN')).not.toContain('Ingresos y gastos'); // D-FIN-16 C: Owner only
    expect(labels('ADMIN')).not.toContain('Rentabilidad'); // D-FIN-16 C: Owner only
  });

  it('shows the Vendedor selling screens and the payments list, not purchases, team, prices or the payment account', () => {
    expect(sections('VENDEDOR')).toEqual(['Inicio', 'Mensajería', 'Pedidos', 'Ventas', 'Caja', 'Clientes', 'Productos', 'Inventario', 'Colaboradores', 'Pasarelas de pago', 'Red', 'Reportes']);
    expect(labels('VENDEDOR')).toEqual([
      'Inicio', 'Mensajes', 'Pedidos', 'Pedidos en vivo', 'Entregas', 'Transferencias', 'Ventas', 'Historial', 'Devoluciones', 'Caja', 'Movimientos', 'Arqueo', 'Cierres', 'Clientes', 'Cuenta corriente', 'Productos', 'Ofertas', 'Combos', 'Fotos', 'Stock', 'Mi legajo', 'Cobros', 'Creadores', 'Favoritos', 'Auditoría',
    ]);
    expect(labels('ASISTENTE_LOCAL')).toEqual(labels('VENDEDOR'));
  });

  it('shows the Gestor de stock stock screens, not selling, customers or cash', () => {
    expect(labels('GESTOR_DE_STOCK')).toEqual([
      'Inicio', 'Mensajes', 'Pedidos', 'Pedidos en vivo', 'Entregas', 'Transferencias', 'Productos', 'Etiquetas y QR', 'Categorías', 'Ofertas', 'Combos', 'Fotos', 'Actividad', 'Stock', 'Conteo', 'Inventarios', 'Compras', 'Proveedores', 'Sugerencia', 'Comparar', 'A pagar', 'Facturas y remitos', 'Mi legajo', 'Auditoría',
    ]);
  });

  it('keeps every screen when the role is unknown to the caller', () => {
    expect(labels()).toHaveLength(54); // SSD-SUC-001 adds Sucursales + Transferencias (de stock), SSD-COL-001 adds Campañas, SSD-PINV-001 adds Conteo, OR-B4-083 adds Ingresos y gastos, SSD-RNT-001 adds Rentabilidad, SSD-CAT-COMBO-001 adds Combos, OR-B4-081 adds Cuenta corriente, D-PAY-24 adds Transferencias, OR-B4-074 adds Tu plan, D-PROC-12 adds Comparar, SSD-PROC-DOC-001 adds Facturas y remitos, D-PROC-02 adds Proveedores + Sugerencia, D-PROC-20 adds A pagar, D-PAY-11 adds Cobros, D-PAY-13 adds Reembolsos, the Caja tabs add 3, SSD-CRE-001 adds Creadores + Favoritos, SSD-ATR-001 adds Atribución, SSD-INV-QR-001 adds Etiquetas y QR + Inventarios
  });

  it('splits Gestión de Inventario into Productos and Inventario, each screen in one section (SSD-PINV-001)', () => {
    const tabs = (role: string, key: string) => navGroups('es', role).find((group) => group.key === key)?.tabs.map((tab) => tab.label);
    expect(tabs('OWNER', 'productos')).toEqual(['Productos', 'Etiquetas y QR', 'Categorías', 'Ofertas', 'Combos', 'Precios', 'Fotos', 'Importar', 'Actividad']);
    expect(tabs('OWNER', 'inventario')).toEqual(['Stock', 'Conteo', 'Inventarios']);
    expect(tabs('GESTOR_DE_STOCK', 'inventario')).toEqual(['Stock', 'Conteo', 'Inventarios']);
    expect(tabs('VENDEDOR', 'productos')).toEqual(['Productos', 'Ofertas', 'Combos', 'Fotos']);
    expect(tabs('VENDEDOR', 'inventario')).toEqual(['Stock']);
    expect(sections()).not.toContain('Gestión de Inventario');
    // SSD-SUC-001 E3: moving goods is offered only where there is another branch to send them to.
    const several = (role: string) => navGroups('es', role, true).find((group) => group.key === 'inventario')?.tabs.map((tab) => tab.label);
    expect(several('GESTOR_DE_STOCK')).toEqual(['Stock', 'Conteo', 'Inventarios', 'Transferencias']);
    expect(several('VENDEDOR')).toEqual(['Stock']);
    const urls = navItems('es').map((item) => item.to);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('keeps Compras apart from the inventory, for stock roles only (D-PROC-02)', () => {
    const inventory = navGroups('es', 'OWNER').find((group) => group.key === 'inventario');
    expect(inventory?.tabs.map((tab) => tab.label)).not.toContain('Compras');
    expect(sections('GESTOR_DE_STOCK')).toContain('Compras');
    expect(sections('VENDEDOR')).not.toContain('Compras');
  });

  it('links a section to its first screen the role can open', () => {
    const colaboradores = navGroups('es', 'VENDEDOR').find((group) => group.key === 'colaboradores');
    expect(colaboradores?.tabs[0].to).toBe('/panel/mi-legajo');
  });
});

describe('active section and tab', () => {
  const groups = navGroups('es', 'OWNER');
  const at = (path: string) => {
    const { group, tab } = activeNav(groups, path);
    return [group?.label, tab?.label];
  };

  it('picks the most specific screen', () => {
    expect(at('/panel/pedidos/vivo')).toEqual(['Pedidos', 'Pedidos en vivo']);
    expect(at('/panel/pedidos/entregas')).toEqual(['Pedidos', 'Entregas']);
    expect(at('/panel/pedidos/abc-123')).toEqual(['Pedidos', 'Pedidos']);
    expect(at('/panel/mercaderia/ofertas')).toEqual(['Productos', 'Ofertas']);
    expect(at('/panel/mercaderia/combos')).toEqual(['Productos', 'Combos']);
    expect(at('/panel/mercaderia')).toEqual(['Productos', 'Productos']);
    expect(at('/panel/mercaderia/nuevo')).toEqual(['Productos', 'Productos']);
    // The labels keep their URL until fase 2, and still belong to Productos.
    expect(at('/panel/inventario/etiquetas/p-1')).toEqual(['Productos', 'Etiquetas y QR']);
    expect(at('/panel/inventario')).toEqual(['Inventario', 'Stock']);
    expect(at('/panel/inventario/carga-inicial')).toEqual(['Inventario', 'Stock']);
    expect(at('/panel/inventario/modelos')).toEqual(['Inventario', 'Stock']);
    expect(at('/panel/inventario/sesiones/s-1/diferencias')).toEqual(['Inventario', 'Inventarios']);
    expect(at('/panel/inventario/conteo')).toEqual(['Inventario', 'Conteo']);
    expect(at('/panel/reportes/ingresos-y-gastos')).toEqual(['Reportes', 'Ingresos y gastos']);
    expect(at('/panel/auditoria/xyz')).toEqual(['Reportes', 'Auditoría']);
    expect(at('/panel/reportes/rentabilidad')).toEqual(['Reportes', 'Rentabilidad']);
    expect(at('/panel/caja')).toEqual(['Caja', 'Caja']);
    expect(at('/panel/caja/movimientos')).toEqual(['Caja', 'Movimientos']);
    expect(at('/panel/caja/arqueo')).toEqual(['Caja', 'Arqueo']);
    expect(at('/panel/caja/cierres')).toEqual(['Caja', 'Cierres']);
    expect(at('/panel/caja/turnos/t-1')).toEqual(['Caja', 'Caja']);
    expect(at('/panel/compras')).toEqual(['Compras', 'Compras']);
    expect(at('/panel/compras/proveedores')).toEqual(['Compras', 'Proveedores']);
    expect(at('/panel/compras/sugerencia')).toEqual(['Compras', 'Sugerencia']);
    expect(at('/panel/compras/comparar')).toEqual(['Compras', 'Comparar']);
    expect(at('/panel/compras/a-pagar')).toEqual(['Compras', 'A pagar']);
    expect(at('/panel/compras/documentos')).toEqual(['Compras', 'Facturas y remitos']);
  });

  it('marks Inicio only on the home page itself', () => {
    expect(at('/panel')).toEqual(['Inicio', 'Inicio']);
    expect(at('/panel/perfil')).toEqual([undefined, undefined]);
  });

  it('does not confuse screens that share a prefix', () => {
    expect(at('/panel/mercaderias')).toEqual([undefined, undefined]);
  });
});
