// @vitest-environment jsdom
import { act, createElement, type FormEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { usePublicForm, type Prepared } from './use-public-form';

type Field = 'seenAt' | 'location' | 'note';
const FIELD_MESSAGES: Record<Field, string> = {
  seenAt: 'seenAt message',
  location: 'location message',
  note: 'note message',
};

// React's act() needs this flag outside a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Minimal renderHook on the app's own React (@testing-library/react would bring a second
 * React copy in this hoisted monorepo, where mobile pins another version).
 */
async function renderHook<T>(hook: () => T) {
  const result = { current: undefined as T };
  function Probe() {
    result.current = hook();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  await act(async () => root.render(createElement(Probe)));
  return { result };
}

const roots: Root[] = [];
const fetchMock = vi.fn<typeof fetch>();
let form: HTMLFormElement;
let statusEl: HTMLParagraphElement;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  document.body.innerHTML = `
    <form>
      <input id="sighting-seenAt" name="seenAt" />
      <fieldset id="sighting-location" tabindex="-1"></fieldset>
      <textarea id="sighting-note" name="note"></textarea>
    </form>
    <p id="status" tabindex="-1"></p>`;
  form = document.querySelector('form')!;
  statusEl = document.querySelector('#status')!;
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

async function setup(prepare: () => Prepared<Field> = () => ({ body: { ok: true } })) {
  const onSuccess = vi.fn();
  const hook = await renderHook(() =>
    usePublicForm<Field>({
      url: '/api/alerts/x/sightings',
      idPrefix: 'sighting',
      fieldOrder: ['seenAt', 'location', 'note'],
      fieldMessages: FIELD_MESSAGES,
      successMessage: 'thanks',
      fallbackMessage: 'generic',
      prepare,
      onSuccess,
      codeFields: {
        SEEN_AT_IN_FUTURE: { field: 'seenAt', message: 'future message' },
        SEEN_AT_BEFORE_LOSS: { field: 'seenAt', message: 'before loss message' },
      },
    }),
  );
  hook.result.current.statusRef.current = statusEl;
  const submit = () =>
    act(async () =>
      hook.result.current.onSubmit({
        preventDefault: () => {},
        currentTarget: form,
      } as unknown as FormEvent<HTMLFormElement>),
    );
  return { hook, submit, onSuccess };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('usePublicForm', () => {
  it('shows client-side errors and focuses the first invalid field without posting', async () => {
    const { hook, submit } = await setup(() => ({
      errors: { note: 'bad note', location: 'no pin' },
    }));
    await submit();

    expect(hook.result.current.fieldErrors).toEqual({ note: 'bad note', location: 'no pin' });
    expect(hook.result.current.status).toBeNull();
    expect(document.activeElement?.id).toBe('sighting-location');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 422 VALIDATION_ERROR details to field errors and focuses the first one', async () => {
    fetchMock.mockResolvedValue(
      json(422, {
        statusCode: 422,
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: [
          { field: 'note', constraints: ['too long'] },
          { field: 'location.lat', constraints: ['max'] },
        ],
      }),
    );
    const { hook, submit } = await setup();
    await submit();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/alerts/x/sightings',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ ok: true }) }),
    );
    expect(hook.result.current.fieldErrors).toEqual({
      note: 'note message',
      location: 'location message',
    });
    expect(hook.result.current.status).toEqual({ ok: false, text: copy.form.fixErrors });
    expect(document.activeElement?.id).toBe('sighting-location');
  });

  it('shows the rate-limited message on 429 and focuses the status', async () => {
    fetchMock.mockResolvedValue(
      json(429, { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests' }),
    );
    const { hook, submit } = await setup();
    await submit();

    expect(hook.result.current.status).toEqual({
      ok: false,
      text: 'Demasiados pedidos. Tenta outra vez daqui a pouco.',
    });
    expect(document.activeElement).toBe(statusEl);
  });

  it('translates known API codes and falls back to the generic message', async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, { statusCode: 422, code: 'ALERT_NOT_ACTIVE', message: 'closed' }),
    );
    const { hook, submit } = await setup();
    await submit();
    expect(hook.result.current.status?.text).toBe('Este alerta já foi fechado.');

    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }));
    await submit();
    expect(hook.result.current.status?.text).toBe('generic');
  });

  it('shows field-specific API codes under their field (codeFields)', async () => {
    fetchMock.mockResolvedValue(
      json(422, { statusCode: 422, code: 'SEEN_AT_BEFORE_LOSS', message: 'too early' }),
    );
    const { hook, submit } = await setup();
    await submit();

    // The form's own message for the code (the one its client-side check shows too).
    expect(hook.result.current.fieldErrors).toEqual({ seenAt: 'before loss message' });
    expect(hook.result.current.status).toEqual({ ok: false, text: copy.form.fixErrors });
    expect(document.activeElement?.id).toBe('sighting-seenAt');
  });

  it('resets the form, calls onSuccess and focuses the thanks message', async () => {
    fetchMock.mockResolvedValue(json(201, { id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }));
    (form.elements.namedItem('note') as HTMLTextAreaElement).value = 'typed';
    const { hook, submit, onSuccess } = await setup();
    await submit();

    expect(hook.result.current.status).toEqual({ ok: true, text: 'thanks' });
    expect(hook.result.current.fieldErrors).toEqual({});
    expect(onSuccess).toHaveBeenCalledOnce();
    expect((form.elements.namedItem('note') as HTMLTextAreaElement).value).toBe('');
    expect(document.activeElement).toBe(statusEl);
  });
});
