import { type chat as ptChat } from '../pt-PT/chat.js';
import { type DeepStringify } from '../types.js';

export const chat: DeepStringify<typeof ptChat> = {
  title: 'Messages',
  empty: 'No conversations yet',
  emptyBody:
    'When you talk to someone about a lost or found animal, the conversation shows up here.',
  scamWarning:
    'Beware of scams: never pay upfront or share bank details. Patudos never asks for payments by message.',
  placeholder: 'Write a message…',
  send: 'Send message',
  sharing: 'Share contacts',
  sharePhone: 'Share my phone number',
  shareEmail: 'Share my email',
  contacts: 'Contacts',
  noContacts: "This person hasn't shared any contacts yet.",
  deletedUser: 'Deleted user',
  about: 'About',
  aboutAlert: "About {{name}}'s alert",
  aboutFound: 'About a found {{species}}',
  today: 'Today',
  yesterday: 'Yesterday',
  report: 'Report',
  block: 'Block',
};
