import { validateEnv } from './env';

describe('validateEnv', () => {
  const validBase = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/analystiq',
    JWT_ACCESS_SECRET: 'a-very-strong-secret-key-at-least-32-chars-long',
  };

  it('parses valid config with secure local-first defaults', () => {
    const env = validateEnv(validBase);
    expect(env.API_PORT).toBe(4000);
    expect(env.AI_PROVIDER).toBe('ollama');
    expect(env.AI_ALLOW_EXTERNAL_EGRESS).toBe(false);
    expect(env.ALLOW_OPEN_REGISTRATION).toBe(true);
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('fails fast on short JWT_ACCESS_SECRET', () => {
    expect(() =>
      validateEnv({ ...validBase, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('fails fast when DATABASE_URL is missing', () => {
    expect(() =>
      validateEnv({ JWT_ACCESS_SECRET: validBase.JWT_ACCESS_SECRET }),
    ).toThrow(/DATABASE_URL/);
  });

  it('coerces boolean env strings correctly', () => {
    const env = validateEnv({
      ...validBase,
      AI_ALLOW_EXTERNAL_EGRESS: 'true',
      COOKIE_SECURE: '1',
      ALLOW_OPEN_REGISTRATION: 'false',
    });
    expect(env.AI_ALLOW_EXTERNAL_EGRESS).toBe(true);
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.ALLOW_OPEN_REGISTRATION).toBe(false);
  });
});
