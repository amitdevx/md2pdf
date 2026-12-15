import { describe, expect, it } from 'vitest';
import { validateConfig } from '../../src/config/validate.js';
import { mergeConfig } from '../../src/config/merge.js';

describe('configuration contract', () => {
  it.each([true, false, 'bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'])('accepts pageNumbers %s', value => {
    expect(validateConfig({ pageNumbers: value }).pageNumbers).toBe(value);
  });
  it.each(['nonsense', 42, {}, null])('rejects invalid pageNumbers %s', value => {
    expect(() => validateConfig({ pageNumbers: value })).toThrow();
  });
  it('preserves rendering and security settings through validation and mapping', () => {
    const config = {
      offline: true, password: 'test-password', landscape: true,
      coverPage: 'cover.pdf', watermark: 'DRAFT', linkColor: '#123456',
      mermaid: { themeVariables: { primaryColor: '#ff0000' } },
    };
    const validated = validateConfig(config);
    expect(validated).toEqual(config);
    expect(mergeConfig(validated)).toMatchObject(config);
  });
});
