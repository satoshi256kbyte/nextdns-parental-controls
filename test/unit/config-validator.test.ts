import { describe, it, expect } from 'vitest';
import { validateConfig } from '../../src/config-validator.js';

describe('config-validator', () => {
  describe('validateConfig', () => {
    it('returns valid=true for a valid config', () => {
      const config = {
        profileId: 'abc123',
        schedules: [
          {
            domain: 'example.com',
            windows: [{ startTime: '08:00', endTime: '18:00' }],
          },
        ],
      };
      const result = validateConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for config with multiple schedules and windows', () => {
      const config = {
        profileId: 'profile1',
        schedules: [
          {
            domain: 'example.com',
            windows: [
              { startTime: '08:00', endTime: '12:00' },
              { startTime: '14:00', endTime: '18:00' },
            ],
          },
          {
            domain: 'game-site.net',
            windows: [{ startTime: '22:00', endTime: '06:00' }],
          },
        ],
      };
      const result = validateConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for boundary time values 00:00 and 23:59', () => {
      const config = {
        profileId: 'test',
        schedules: [
          {
            domain: 'example.com',
            windows: [{ startTime: '00:00', endTime: '23:59' }],
          },
        ],
      };
      const result = validateConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    describe('invalid inputs', () => {
      it('rejects null config', () => {
        const result = validateConfig(null);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Config must be a non-null object');
      });

      it('rejects undefined config', () => {
        const result = validateConfig(undefined);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Config must be a non-null object');
      });

      it('rejects array config', () => {
        const result = validateConfig([]);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Config must be a non-null object');
      });

      it('rejects non-object config', () => {
        const result = validateConfig('string');
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Config must be a non-null object');
      });
    });

    describe('profileId validation', () => {
      it('accepts missing profileId (optional, provided via Secrets Manager)', () => {
        const config = { schedules: [] };
        const result = validateConfig(config);
        expect(result.valid).toBe(true);
      });

      it('rejects non-string profileId when provided', () => {
        const config = { profileId: 123, schedules: [] };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('profileId must be a string');
      });

      it('rejects empty profileId when provided', () => {
        const config = { profileId: '', schedules: [] };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('profileId cannot be empty');
      });

      it('rejects whitespace-only profileId when provided', () => {
        const config = { profileId: '   ', schedules: [] };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('profileId cannot be empty');
      });
    });

    describe('schedules validation', () => {
      it('rejects missing schedules', () => {
        const config = { profileId: 'test' };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules is required');
      });

      it('rejects non-array schedules', () => {
        const config = { profileId: 'test', schedules: 'not-array' };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules must be an array');
      });

      it('accepts empty schedules array', () => {
        const config = { profileId: 'test', schedules: [] };
        const result = validateConfig(config);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });
    });

    describe('domain validation', () => {
      it('rejects empty domain', () => {
        const config = {
          profileId: 'test',
          schedules: [{ domain: '', windows: [] }],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules[0].domain: Domain cannot be empty');
      });

      it('rejects missing domain', () => {
        const config = {
          profileId: 'test',
          schedules: [{ windows: [] }],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules[0].domain: domain is required');
      });

      it('rejects non-string domain', () => {
        const config = {
          profileId: 'test',
          schedules: [{ domain: 123, windows: [] }],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules[0].domain: domain must be a string');
      });
    });

    describe('time format validation', () => {
      it('rejects invalid startTime format', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ startTime: 'abc', endTime: '18:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          "schedules[0].windows[0].startTime: Invalid time format 'abc'. Expected HH:mm"
        );
      });

      it('rejects invalid endTime format', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ startTime: '08:00', endTime: '25:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          "schedules[0].windows[0].endTime: Invalid time format '25:00'. Expected HH:mm"
        );
      });

      it('rejects time with invalid minutes (60+)', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ startTime: '12:60', endTime: '18:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          "schedules[0].windows[0].startTime: Invalid time format '12:60'. Expected HH:mm"
        );
      });

      it('rejects time with single digit hour (no zero padding)', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ startTime: '8:00', endTime: '18:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          "schedules[0].windows[0].startTime: Invalid time format '8:00'. Expected HH:mm"
        );
      });

      it('rejects missing startTime', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ endTime: '18:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          'schedules[0].windows[0].startTime: startTime is required'
        );
      });

      it('rejects missing endTime', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: 'example.com',
              windows: [{ startTime: '08:00' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          'schedules[0].windows[0].endTime: endTime is required'
        );
      });
    });

    describe('multiple errors', () => {
      it('collects multiple errors from a single schedule', () => {
        const config = {
          profileId: '',
          schedules: [
            {
              domain: '',
              windows: [{ startTime: 'bad', endTime: 'bad' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors.length).toBeGreaterThanOrEqual(3);
        expect(result.errors).toContain('profileId cannot be empty');
        expect(result.errors).toContain('schedules[0].domain: Domain cannot be empty');
        expect(result.errors).toContain(
          "schedules[0].windows[0].startTime: Invalid time format 'bad'. Expected HH:mm"
        );
        expect(result.errors).toContain(
          "schedules[0].windows[0].endTime: Invalid time format 'bad'. Expected HH:mm"
        );
      });

      it('collects errors across multiple schedules', () => {
        const config = {
          profileId: 'test',
          schedules: [
            {
              domain: '',
              windows: [{ startTime: '08:00', endTime: '18:00' }],
            },
            {
              domain: 'example.com',
              windows: [{ startTime: 'invalid', endTime: '99:99' }],
            },
          ],
        };
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('schedules[0].domain: Domain cannot be empty');
        expect(result.errors).toContain(
          "schedules[1].windows[0].startTime: Invalid time format 'invalid'. Expected HH:mm"
        );
        expect(result.errors).toContain(
          "schedules[1].windows[0].endTime: Invalid time format '99:99'. Expected HH:mm"
        );
      });
    });
  });
});
