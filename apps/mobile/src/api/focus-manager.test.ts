import { focusManager } from '@tanstack/react-query';
import { AppState, type AppStateStatus } from 'react-native';
import { installAppStateFocus } from './focus-manager';

describe('installAppStateFocus', () => {
  let emit: (status: AppStateStatus) => void = () => {};
  const remove = jest.fn();

  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      emit = listener as (status: AppStateStatus) => void;
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    focusManager.setFocused(undefined);
    jest.restoreAllMocks();
  });

  it('follows AppState: background → unfocused, active → focused', () => {
    installAppStateFocus();
    // setEventListener only subscribes while the focus manager has listeners.
    const unsubscribe = focusManager.subscribe(() => {});

    expect(AppState.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    emit('background');
    expect(focusManager.isFocused()).toBe(false);
    emit('active');
    expect(focusManager.isFocused()).toBe(true);
    emit('inactive');
    expect(focusManager.isFocused()).toBe(false);

    unsubscribe();
    expect(remove).toHaveBeenCalled();
  });
});
