// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapPoint } from './AlertMapClient';

// The real picker loads Leaflet; this one pins a point on a button press and shows its value.
vi.mock('./LocationPicker', () => ({
  LocationPicker: ({
    value,
    onChange,
  }: {
    value: MapPoint | null;
    onChange: (p: MapPoint) => void;
  }) =>
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'pin',
        onClick: () => onChange({ lat: 41.157_949, lng: -8.629_149 }),
      },
      value ? `${value.lat},${value.lng}` : 'none',
    ),
}));

const { HaveItForm } = await import('./HaveItForm');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetchMock = vi.fn<typeof fetch>();
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

async function renderForm(onSent: (location: MapPoint | null) => void) {
  await act(async () =>
    root.render(
      createElement(HaveItForm, {
        url: '/api/qr/x/found',
        idPrefix: 'found',
        noteField: 'message',
        noteRequired: false,
        defaultOpen: true,
        onSent,
      }),
    ),
  );
  return {
    pin: () => container.querySelector<HTMLButtonElement>('[data-testid="pin"]')!,
    submit: async () => {
      container.querySelector<HTMLTextAreaElement>('#found-message')!.value =
        'Está comigo, perto do Bolhão';
      await act(async () => {
        container.querySelector('form')!.requestSubmit();
      });
    },
  };
}

const created = () =>
  new Response(JSON.stringify({ id: '4f1c2d9e-8a4b-4c1d-9e2f-1a2b3c4d5e6f' }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  });

describe('HaveItForm onSent', () => {
  it('gets the location that was sent, before the form clears it', async () => {
    fetchMock.mockResolvedValue(created());
    const onSent = vi.fn();
    const form = await renderForm(onSent);

    await act(async () => form.pin().click());
    expect(form.pin().textContent).toBe('41.157949,-8.629149');
    await form.submit();

    expect(onSent).toHaveBeenCalledExactlyOnceWith({ lat: 41.157_949, lng: -8.629_149 });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body)) as { location: unknown };
    expect(sent.location).toEqual({ lat: 41.157_949, lng: -8.629_149 });
    // …and the picker is reset afterwards, as before.
    expect(form.pin().textContent).toBe('none');
  });

  it('gets null when no location was marked', async () => {
    fetchMock.mockResolvedValue(created());
    const onSent = vi.fn();
    const form = await renderForm(onSent);

    await form.submit();

    expect(onSent).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('is not called when the submission fails', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 404, code: 'QR_NOT_FOUND', message: 'x' }), {
        status: 404,
      }),
    );
    const onSent = vi.fn();
    const form = await renderForm(onSent);

    await act(async () => form.pin().click());
    await form.submit();

    expect(onSent).not.toHaveBeenCalled();
    expect(form.pin().textContent).toBe('41.157949,-8.629149');
  });
});
