import { StreetRoutesService, ahead } from './street-routes.service';

const from = { lat: -32.95, lng: -60.65 };
const corner = { lat: -32.95, lng: -60.66 };
const to = { lat: -32.94, lng: -60.66 };
const answer = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const good = {
  code: 'Ok',
  routes: [{ geometry: { coordinates: [from, corner, to].map((p) => [p.lng, p.lat]) } }],
  waypoints: [{ distance: 5 }, { distance: 8 }],
};

/** D-FUL-07 B — the way along the streets, and the straight line whenever it is missing. */
describe('StreetRoutesService', () => {
  let ask: jest.SpyInstance;
  let service: StreetRoutesService;
  beforeEach(() => {
    process.env.ROUTES_URL = 'http://rutas:5000/';
    ask = jest.spyOn(global, 'fetch').mockImplementation(() => answer(good));
    service = new StreetRoutesService();
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete process.env.ROUTES_URL;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('follows the streets and measures them', async () => {
    const route = await service.left('p-1', from, to);
    expect(route?.puntos).toContainEqual(corner);
    expect(route?.km).toBeCloseTo(2.05, 1); // 1,46 km in a straight line
    expect(ask.mock.calls[0][0]).toBe(
      'http://rutas:5000/route/v1/driving/-60.65,-32.95;-60.66,-32.94?overview=full&geometries=geojson',
    );
  });

  it('does not ask again while the courier stays on the path, and what is left gets shorter', async () => {
    const whole = await service.left('p-1', from, to);
    const later = await service.left('p-1', { lat: -32.9501, lng: -60.656 }, to);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(later!.km).toBeLessThan(whole!.km);
    expect(later!.plan).toBe(whole!.plan);
    expect(later!.puntos).not.toContainEqual(from);
  });

  it('plans again when the courier takes another street or the destination changes', async () => {
    await service.left('p-1', from, to);
    await service.left('p-1', { lat: -32.945, lng: -60.65 }, to);
    expect(ask).toHaveBeenCalledTimes(2);
    await service.left('p-1', from, { lat: -32.93, lng: -60.66 });
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('asks nobody without an engine, a position or a destination', async () => {
    expect(await service.left('p-1', null, to)).toBeNull();
    expect(await service.left('p-1', from, null)).toBeNull();
    delete process.env.ROUTES_URL;
    expect(await service.left('p-1', from, to)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('gives no route when the engine fails, and lets it rest before asking again', async () => {
    jest.useFakeTimers();
    ask.mockRejectedValueOnce(new Error('timeout'));
    expect(await service.left('p-1', from, to)).toBeNull();
    expect(await service.left('p-2', from, to)).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(31_000);
    expect(await service.left('p-2', from, to)).not.toBeNull();
  });

  it('gives no route when there is none, without resting', async () => {
    ask.mockImplementationOnce(() => answer({ code: 'NoRoute' }, 400));
    expect(await service.left('p-1', from, to)).toBeNull();
    ask.mockImplementationOnce(() => answer({ ...good, waypoints: [{ distance: 4000 }] }));
    expect(await service.left('p-1', from, to)).toBeNull();
    expect(await service.left('p-1', from, to)).not.toBeNull();
  });

  it('keeps only what is ahead of the courier', () => {
    const { rest, away } = ahead([from, corner, to], { lat: -32.945, lng: -60.6601 });
    expect(away).toBeLessThan(15);
    expect(rest).toHaveLength(2);
    expect(rest[1]).toEqual(to);
  });
});
