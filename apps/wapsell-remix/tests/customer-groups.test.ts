import { describe, expect, it } from 'vitest';
import { groupBack, groupInvitePath, membersLabel, reactedBy } from '~/utils/customer-groups';
import { conversationSubtitle, conversationTitle, type Conversation } from '~/utils/messaging';
import { afterSignIn } from '~/routes/_customer.tienda_.$slug_.cuenta';

// Owner 2026-12-26: store customers create groups (up to 3) and others join with the link.
describe('customer groups', () => {
  it('after signing in, the link comes back to join; a bad code goes to the account', () => {
    const code = 'AbC_def-1234567890XYZa';
    expect(groupInvitePath('kiosco', code)).toBe(`/tienda/kiosco/chat/grupos/unirse/${code}`);
    expect(afterSignIn('kiosco', `grupo:${code}`)).toBe(`/tienda/kiosco/chat/grupos/unirse/${code}`);
    expect(afterSignIn('kiosco', 'grupos')).toBe('/tienda/kiosco/chat/grupos');
    expect(groupBack('kiosco', 'grupo:../../x')).toBeNull();
    expect(afterSignIn('kiosco', 'grupo:corto')).toBe('/tienda/kiosco/cuenta');
  });

  it('counts people', () => {
    expect(membersLabel(1)).toBe('1 persona');
    expect(membersLabel(3)).toBe('3 personas');
  });

  it('the store inbox shows a customers group by its name', () => {
    const base = {
      id: 'c-1',
      type: 'GROUP',
      createdAt: '2026-12-26T10:00:00Z',
      updatedAt: '2026-12-26T10:00:00Z',
      viewerAccess: { canSend: true, mode: 'PARTICIPANT' },
      participants: [
        { id: 'p-1', kind: 'CUSTOMER', name: 'Ana Pérez', customerId: 'ana', isViewer: false },
        { id: 'p-2', kind: 'CUSTOMER', name: 'Beto', customerId: 'beto', isViewer: false },
        { id: 'p-3', kind: 'STAFF', name: 'Owner', userId: 'u-1', isViewer: true },
      ],
    } as unknown as Conversation;
    const group = { ...base, nombre: 'Compra del barrio', createdByCustomerId: 'ana' } as Conversation;
    expect(conversationTitle(group)).toBe('Compra del barrio');
    expect(conversationSubtitle(group)).toBe('Grupo de clientes · 2 clientes');
    // A team group with customers keeps its title as before.
    expect(conversationTitle(base)).toBe('Ana Pérez');
  });

  it('says who reacted with each emoji', () => {
    const message = {
      reacciones: [
        { emoji: '👍', cantidad: 2, mia: true, quienes: ['Ana', 'Vos'] },
        { emoji: '❤️', cantidad: 1, mia: false, quienes: ['La tienda'] },
      ],
    };
    expect(reactedBy(message, '👍')).toBe('Ana, Vos');
    expect(reactedBy(message, '❤️')).toBe('La tienda');
    expect(reactedBy(message, '😂')).toBe('');
    expect(reactedBy({}, '👍')).toBe('');
  });
});
