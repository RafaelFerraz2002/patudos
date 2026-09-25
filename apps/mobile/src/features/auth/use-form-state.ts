import { useCallback, useState } from 'react';
import { type FieldErrors } from './validation';

/** Minimal controlled-form state: values + per-field errors that clear as the user edits. */
export function useFormState<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});

  const setValue = useCallback(<K extends keyof T & string>(field: K, value: T[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const { [field]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  const setFieldError = useCallback((field: string, message: string) => {
    setErrors((prev) => ({ ...prev, [field]: message }));
  }, []);

  /** Returns a change handler bound to one field, for `onChangeText`. */
  const bind = useCallback(
    <K extends keyof T & string>(field: K) =>
      (value: T[K]) =>
        setValue(field, value),
    [setValue],
  );

  return { values, errors, setValue, setErrors, setFieldError, bind };
}
