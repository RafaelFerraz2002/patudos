import { Alert, Linking } from 'react-native';
import { formatPhone, openPhoneCall, telUrl } from './phone';

describe('formatPhone', () => {
  it.each([
    ['+351913000111', '+351 913 000 111'],
    ['+351 913000111', '+351 913 000 111'],
    ['913000111', '913 000 111'],
    ['00351913000111', '+351 913 000 111'],
  ])('%s → %s', (raw, formatted) => {
    expect(formatPhone(raw)).toBe(formatted);
  });

  it('leaves other numbers as typed (trimmed)', () => {
    expect(formatPhone(' +44 7700 900123 ')).toBe('+44 7700 900123');
  });
});

describe('telUrl', () => {
  it('drops spaces', () => {
    expect(telUrl('+351 913 000 111')).toBe('tel:+351913000111');
  });
});

describe('openPhoneCall', () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    options ? `${key} ${JSON.stringify(options)}` : key;
  afterEach(() => jest.restoreAllMocks());

  it('opens the dialler', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await openPhoneCall('+351913000111', t);
    expect(open).toHaveBeenCalledWith('tel:+351913000111');
  });

  it('no dialler (tablet, emulator): tells the user and shows the number', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No activity'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openPhoneCall('+351913000111', t);
    expect(alert).toHaveBeenCalledWith(
      'common.callFailedTitle',
      'common.callFailedBody {"phone":"+351 913 000 111"}',
    );
  });
});
