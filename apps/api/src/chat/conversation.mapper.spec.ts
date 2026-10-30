import { conversationSchema, messageSchema } from '@patudos/shared';
import { type UsersService } from '../users/users.service.js';
import {
  type ContactsRow,
  contactsFor,
  type ConversationRow,
  sharingFor,
  toConversationDto,
  toMessageDto,
} from './conversation.mapper.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CONV = '33333333-3333-4333-8333-333333333333';
const CONTEXT = '44444444-4444-4444-8444-444444444444';
const MSG = '55555555-5555-4555-8555-555555555555';

const ownerContacts = { phone: '+351910000001', email: 'owner@e.test' };
const otherContacts = { phone: '+351910000002', email: 'other@e.test' };

function row(flags: Partial<ContactsRow> = {}): ContactsRow {
  return {
    ownerId: OWNER,
    ownerSharesPhone: false,
    ownerSharesEmail: false,
    otherSharesPhone: false,
    otherSharesEmail: false,
    owner: ownerContacts,
    otherUser: otherContacts,
    ...flags,
  };
}

describe('contactsFor (who sees which contact)', () => {
  // caller side × counterpart flag × field
  const cases = [
    // The caller is the owner: the counterpart is the other user (other* flags).
    {
      caller: OWNER,
      field: 'phone',
      flag: 'otherSharesPhone',
      value: otherContacts.phone,
    },
    {
      caller: OWNER,
      field: 'email',
      flag: 'otherSharesEmail',
      value: otherContacts.email,
    },
    // The caller is the other user: the counterpart is the owner (owner* flags).
    {
      caller: OTHER,
      field: 'phone',
      flag: 'ownerSharesPhone',
      value: ownerContacts.phone,
    },
    {
      caller: OTHER,
      field: 'email',
      flag: 'ownerSharesEmail',
      value: ownerContacts.email,
    },
  ] as const;

  for (const c of cases) {
    const side = c.caller === OWNER ? 'owner' : 'other';
    it(`${side} caller sees the counterpart ${c.field} when ${c.flag} is on`, () => {
      const contacts = contactsFor(row({ [c.flag]: true }), c.caller);
      expect(contacts[c.field]).toBe(c.value);
      // Only the flagged field is revealed.
      const otherField = c.field === 'phone' ? 'email' : 'phone';
      expect(contacts[otherField]).toBeNull();
    });

    it(`${side} caller does not see the counterpart ${c.field} when ${c.flag} is off`, () => {
      // Every other flag on, including the caller's own ones: they never reveal the counterpart.
      const allOn = {
        ownerSharesPhone: true,
        ownerSharesEmail: true,
        otherSharesPhone: true,
        otherSharesEmail: true,
      };
      const contacts = contactsFor(
        row({ ...allOn, [c.flag]: false }),
        c.caller,
      );
      expect(contacts[c.field]).toBeNull();
    });
  }

  it("never reveals the caller's own contacts through their own flags", () => {
    const own = contactsFor(
      row({ ownerSharesPhone: true, ownerSharesEmail: true }),
      OWNER,
    );
    expect(own).toEqual({ phone: null, email: null });
  });

  it('returns nulls when the counterpart account is gone', () => {
    const contacts = contactsFor(
      row({ otherUser: null, otherSharesPhone: true, otherSharesEmail: true }),
      OWNER,
    );
    expect(contacts).toEqual({ phone: null, email: null });
  });

  it('returns null phone when the counterpart shares it but has none', () => {
    const contacts = contactsFor(
      row({
        ownerSharesPhone: true,
        owner: { phone: null, email: ownerContacts.email },
      }),
      OTHER,
    );
    expect(contacts.phone).toBeNull();
  });
});

describe('sharingFor', () => {
  it("reflects the caller's own side flags", () => {
    const r = row({ ownerSharesPhone: true, otherSharesEmail: true });
    expect(sharingFor(r, OWNER)).toEqual({ phone: true, email: false });
    expect(sharingFor(r, OTHER)).toEqual({ phone: false, email: true });
  });
});

describe('toConversationDto / toMessageDto', () => {
  const users = {
    toPublicDto: (u: { id: string; displayName: string; createdAt: Date }) => ({
      id: u.id,
      displayName: u.displayName,
      avatar: null,
      createdAt: u.createdAt.toISOString(),
      org: null,
    }),
  } as unknown as UsersService;

  const created = new Date('2026-09-20T10:00:00.000Z');
  const message = {
    id: MSG,
    conversationId: CONV,
    senderId: OTHER,
    body: 'Olá',
    createdAt: new Date('2026-09-21T10:00:00.000Z'),
    readAt: null,
  };
  const person = (
    id: string,
    name: string,
    c: typeof ownerContacts,
    status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
  ) => ({
    id,
    displayName: name,
    createdAt: created,
    avatarPhoto: null,
    status,
    organization: null,
    ...c,
  });
  const full: ConversationRow = {
    id: CONV,
    ownerId: OWNER,
    otherUserId: OTHER,
    contextType: 'ALERT',
    contextId: CONTEXT,
    ownerSharesPhone: true,
    ownerSharesEmail: false,
    otherSharesPhone: false,
    otherSharesEmail: false,
    lastMessageAt: message.createdAt,
    createdAt: created,
    updatedAt: created,
    owner: person(OWNER, 'Ana', ownerContacts),
    otherUser: person(OTHER, 'Rui', otherContacts),
    messages: [message],
    _count: { messages: 1 },
  };

  it('maps the row from the other side and matches the shared schema', () => {
    const dto = toConversationDto(full, {
      callerId: OTHER,
      users,
      context: { title: 'Bolinhas', thumb: null },
    });
    expect(conversationSchema.parse(dto)).toEqual(dto);
    expect(dto.other).toMatchObject({ id: OWNER, suspended: false });
    expect(dto.otherContacts).toEqual({
      phone: ownerContacts.phone,
      email: null,
    });
    expect(dto.mySharing).toEqual({ phone: false, email: false });
    expect(dto.unreadCount).toBe(1);
    expect(dto.lastMessage?.body).toBe('Olá');
    expect(dto.contextTitle).toBe('Bolinhas');
  });

  it('flags a suspended counterpart', () => {
    const dto = toConversationDto(
      {
        ...full,
        otherUser: person(OTHER, 'Rui', otherContacts, 'SUSPENDED'),
      },
      { callerId: OWNER, users, context: { title: 'Bolinhas', thumb: null } },
    );
    expect(conversationSchema.parse(dto)).toEqual(dto);
    expect(dto.other).toMatchObject({ id: OTHER, suspended: true });
  });

  it('shows other: null when the counterpart was deleted', () => {
    const dto = toConversationDto(
      {
        ...full,
        otherUserId: null,
        otherUser: null,
        messages: [],
        _count: { messages: 0 },
      },
      { callerId: OWNER, users, context: { title: 'Bolinhas', thumb: null } },
    );
    expect(conversationSchema.parse(dto)).toEqual(dto);
    expect(dto.other).toBeNull();
    expect(dto.lastMessage).toBeNull();
  });

  it('maps a message', () => {
    const dto = toMessageDto(message);
    expect(messageSchema.parse(dto)).toEqual(dto);
  });
});
