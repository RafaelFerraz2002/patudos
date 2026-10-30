import { Linking } from 'react-native';
import { legalUrl, openLegal, webOrigin } from './legal-links';

const ORIGINAL = process.env.EXPO_PUBLIC_WEB_URL;

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_WEB_URL;
  else process.env.EXPO_PUBLIC_WEB_URL = ORIGINAL;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('webOrigin', () => {
  it('is null without EXPO_PUBLIC_WEB_URL', () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    expect(webOrigin()).toBeNull();
    process.env.EXPO_PUBLIC_WEB_URL = '   ';
    expect(webOrigin()).toBeNull();
  });

  it('accepts only http(s) origins', () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'ftp://patudos.pt';
    expect(webOrigin()).toBeNull();
    process.env.EXPO_PUBLIC_WEB_URL = 'patudos.pt';
    expect(webOrigin()).toBeNull();
    process.env.EXPO_PUBLIC_WEB_URL = 'javascript:alert(1)';
    expect(webOrigin()).toBeNull();
    process.env.EXPO_PUBLIC_WEB_URL = 'http://10.0.2.2:3001';
    expect(webOrigin()).toBe('http://10.0.2.2:3001');
  });

  it('drops trailing slashes and surrounding spaces', () => {
    process.env.EXPO_PUBLIC_WEB_URL = ' https://patudos.pt// ';
    expect(webOrigin()).toBe('https://patudos.pt');
  });
});

describe('legalUrl', () => {
  it('builds the three legal pages on the web origin', () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://patudos.pt/';
    expect(legalUrl('privacy')).toBe('https://patudos.pt/privacidade');
    expect(legalUrl('terms')).toBe('https://patudos.pt/termos');
    expect(legalUrl('deleteAccount')).toBe('https://patudos.pt/privacidade#apagar-conta');
  });

  it('is null without a web origin', () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    expect(legalUrl('privacy')).toBeNull();
  });
});

describe('openLegal', () => {
  it('opens the page in the browser and swallows failures', async () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://patudos.pt';
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    await expect(openLegal('terms')).resolves.toBeUndefined();
    expect(open).toHaveBeenCalledWith('https://patudos.pt/termos');
  });

  it('does nothing without a web origin', async () => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    const open = jest.spyOn(Linking, 'openURL');
    await openLegal('privacy');
    expect(open).not.toHaveBeenCalled();
  });
});
