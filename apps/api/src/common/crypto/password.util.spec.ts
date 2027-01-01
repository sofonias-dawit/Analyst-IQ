import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  slugify,
  verifyPassword,
} from './password.util';

describe('password.util', () => {
  it('hashes and verifies passwords with unique salts', () => {
    const hash1 = hashPassword('StrongPassword123!');
    const hash2 = hashPassword('StrongPassword123!');

    expect(hash1).toMatch(/^scrypt\$[a-f0-9]+\$[a-f0-9]+$/);
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword('StrongPassword123!', hash1)).toBe(true);
    expect(verifyPassword('WrongPassword123!', hash1)).toBe(false);
  });

  it('rejects malformed stored hashes safely', () => {
    expect(verifyPassword('anything', 'invalid')).toBe(false);
    expect(verifyPassword('anything', 'bcrypt$abc$def')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$$')).toBe(false);
  });

  it('generates opaque tokens and deterministic sha256 hex digests', () => {
    const t1 = generateOpaqueToken(24);
    const t2 = generateOpaqueToken(24);
    expect(t1).not.toBe(t2);
    expect(sha256Hex('abc')).toHaveLength(64);
    expect(sha256Hex('abc')).toBe(sha256Hex('abc'));
  });

  it('slugifies project names with a unique suffix', () => {
    const s1 = slugify('Procurement Manual 2027!');
    const s2 = slugify('Procurement Manual 2027!');
    expect(s1).toMatch(/^procurement-manual-2027-[a-f0-9]{6}$/);
    expect(s1).not.toBe(s2);
  });
});
