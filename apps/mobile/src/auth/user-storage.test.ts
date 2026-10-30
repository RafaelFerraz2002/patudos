import * as SecureStore from 'expo-secure-store';
import { userStorage } from './user-storage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const getItem = SecureStore.getItemAsync as jest.Mock;

/**
 * A profile saved by a build from before the health booklet and Google sign-in (no
 * `healthReminders`, no `authMethods`).
 */
const OLD_PROFILE = {
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  displayName: 'Ana Silva',
  avatar: null,
  createdAt: '2026-01-15T10:00:00.000Z',
  org: null,
  email: 'ana.silva@patudos.dev',
  phone: null,
  locale: 'pt-PT',
  role: 'USER',
  accountType: 'PERSONAL',
};

describe('userStorage.get', () => {
  it('still reads a profile saved by an older build (offline start after an update)', async () => {
    getItem.mockResolvedValue(JSON.stringify(OLD_PROFILE));
    expect(await userStorage.get()).toEqual({
      ...OLD_PROFILE,
      healthReminders: true,
      authMethods: ['PASSWORD'],
    });
  });

  it('keeps the stored sign-in methods', async () => {
    getItem.mockResolvedValue(JSON.stringify({ ...OLD_PROFILE, authMethods: ['GOOGLE'] }));
    expect((await userStorage.get())?.authMethods).toEqual(['GOOGLE']);
  });

  it('keeps a stored value and drops what is not a profile', async () => {
    getItem.mockResolvedValue(JSON.stringify({ ...OLD_PROFILE, healthReminders: false }));
    expect((await userStorage.get())?.healthReminders).toBe(false);
    getItem.mockResolvedValue(JSON.stringify({ id: 'x' }));
    expect(await userStorage.get()).toBeNull();
    getItem.mockResolvedValue(null);
    expect(await userStorage.get()).toBeNull();
  });
});
