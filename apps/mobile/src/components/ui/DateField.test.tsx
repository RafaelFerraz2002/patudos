// `pnpm test` runs Jest with TZ=America/Sao_Paulo (package.json): west of Greenwich, where
// `new Date('YYYY-MM-DD')` (UTC midnight) is still the day before.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { initI18n } from '@/i18n';
import { formatCalendarDate, isoToLocalDate, localDateToIso } from '@/lib/format';
import { DateField } from './DateField';

type PickerProps = {
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (event: { type: string }, date?: Date) => void;
};
const lastPicker = () => screen.getByTestId('native-date-picker').props as PickerProps;

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => {
  initI18n();
});

const labels = { emptyLabel: 'Sem data', clearLabel: 'Sem data', pickHint: 'Escolher data' };

beforeEach(() => {
  Platform.OS = 'android';
});

describe('calendar date helpers', () => {
  it('keep the same day both ways, whatever the time zone', () => {
    // The trap this guards against: parsing the string goes back a day here.
    expect(new Date('2026-11-13').getTimezoneOffset()).toBeGreaterThan(0);
    expect(new Date('2026-11-13').getDate()).toBe(12);
    const local = isoToLocalDate('2026-11-13');
    expect([local.getFullYear(), local.getMonth(), local.getDate()]).toEqual([2026, 10, 13]);
    expect(localDateToIso(new Date(2026, 10, 13, 23, 30))).toBe('2026-11-13');
    expect(localDateToIso(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('format the day with the locale (no day lost west of Greenwich)', () => {
    expect(formatCalendarDate('2026-11-13', 'pt-PT')).toMatch(/13/);
    expect(formatCalendarDate('2026-11-13', 'pt-PT')).not.toMatch(/12/);
    expect(formatCalendarDate('2026-11-13', 'not a locale!')).toBe('13/11/2026');
  });
});

describe('DateField', () => {
  it('shows the formatted day and opens the system picker on that local day', async () => {
    const onChange = jest.fn();
    await render(
      <DateField
        label="Data"
        value="2026-11-13"
        onChange={onChange}
        maximumDate="2026-11-14"
        minimumDate="2000-01-01"
        testID="health-date"
        {...labels}
      />,
    );
    const button = screen.getByTestId('health-date');
    expect(button.props.accessibilityLabel).toBe(
      `Data: ${formatCalendarDate('2026-11-13', 'pt-PT')}`,
    );
    expect(screen.queryByTestId('native-date-picker')).toBeNull();

    await fireEvent.press(button);
    const picker = lastPicker();
    expect(picker.value.getDate()).toBe(13);
    expect(picker.maximumDate?.getDate()).toBe(14);
    expect(picker.minimumDate?.getFullYear()).toBe(2000);

    picker.onChange({ type: 'set' }, new Date(2026, 10, 20));
    expect(onChange).toHaveBeenCalledWith('2026-11-20');
  });

  it('a dismissed dialog changes nothing', async () => {
    const onChange = jest.fn();
    await render(<DateField label="Data" value="2026-11-13" onChange={onChange} {...labels} />);
    await fireEvent.press(screen.getByRole('button'));
    lastPicker().onChange({ type: 'dismissed' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('without a value: "Sem data", the picker starts today; clearable offers "Sem data"', async () => {
    const onChange = jest.fn();
    const { rerender } = await render(
      <DateField label="Próxima data" value={null} onChange={onChange} clearable {...labels} />,
    );
    expect(screen.getByText('Sem data')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(lastPicker().value.toDateString()).toBe(new Date().toDateString());

    await rerender(
      <DateField
        label="Próxima data"
        value="2026-12-01"
        onChange={onChange}
        clearable
        testID="next"
        {...labels}
      />,
    );
    await fireEvent.press(screen.getByTestId('next-clear'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('shows the error under the field', async () => {
    await render(
      <DateField
        label="Data"
        value="2026-11-13"
        onChange={jest.fn()}
        error="A data não pode ser no futuro."
        {...labels}
      />,
    );
    expect(screen.getByText('A data não pode ser no futuro.')).toBeTruthy();
  });
});
