import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { loader as anyAddress } from '../app/routes/_customer.$';
import { ErrorBoundary, loader as language } from '../app/routes/$lang';
import Privacidad from '../app/routes/privacidad';

const open = (path: string) => {
  const url = new URL(`https://app.wapsell.com${path}`);
  return language({ params: { lang: path.split('/')[1] }, url, request: new Request(url) } as never);
};
const statusOf = async (run: () => unknown) => {
  try {
    return await run();
  } catch (thrown) {
    return (thrown as Response).status;
  }
};

describe('an address that does not exist', () => {
  it('says so instead of showing a blank page', async () => {
    expect(await statusOf(() => open('/no-existe'))).toBe(404);
    expect(await statusOf(() => anyAddress())).toBe(404);
    expect(ErrorBoundary).toBeTypeOf('function');
  });

  it('takes the bare language to the home, and leaves its pages alone', async () => {
    const home = (await open('/es')) as Response;
    expect([home.status, home.headers.get('location')]).toEqual([302, '/']);
    expect(await open('/es/auth/login')).toEqual({ locale: 'es' });
  });
});

describe('the privacy page', () => {
  it('names what the Android apps can use: place, camera, microphone and notices', () => {
    const router = createMemoryRouter([{ path: '/', element: <Privacidad /> }]);
    const text = renderToStaticMarkup(<RouterProvider router={router} />);
    for (const word of ['Ubicación', 'Cámara, micrófono', 'Avisos', '30 días', 'Legajo', 'ARCA']) expect(text).toContain(word);
  });
});
