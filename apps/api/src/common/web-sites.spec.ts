import { businessWebUrl, withoutTrailingSlashes } from './web-sites';

// SSD-IAM-003 — the team's links go to the business site once it is configured.
describe('businessWebUrl', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('keeps the site the link had while the business site is not configured', () => {
    delete process.env.BUSINESS_WEB_URL;
    expect(businessWebUrl('https://app.wapsell.com/')).toBe('https://app.wapsell.com');
  });

  it('uses the business site once configured, origin only', () => {
    process.env.BUSINESS_WEB_URL = 'https://negocios.wapsell.com/';
    expect(businessWebUrl('https://app.wapsell.com')).toBe('https://negocios.wapsell.com');
  });

  it('refuses a broken or plain-http address in production', () => {
    process.env.BUSINESS_WEB_URL = 'no es una url';
    expect(() => businessWebUrl('https://app.wapsell.com')).toThrow('BUSINESS_WEB_URL');
    process.env.BUSINESS_WEB_URL = 'http://negocios.wapsell.com';
    process.env.NODE_ENV = 'production';
    expect(() => businessWebUrl('https://app.wapsell.com')).toThrow('https');
  });
});

describe('withoutTrailingSlashes', () => {
  it('drops only the slashes at the end', () => {
    expect(withoutTrailingSlashes('https://app.wapsell.com//')).toBe('https://app.wapsell.com');
    expect(withoutTrailingSlashes('https://app.wapsell.com')).toBe('https://app.wapsell.com');
    expect(withoutTrailingSlashes('///')).toBe('');
  });
});
