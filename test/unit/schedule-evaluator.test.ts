import { describe, it, expect } from 'vitest';
import {
  isWithinTimeWindow,
  evaluateSchedules,
} from '../../src/schedule-evaluator.js';

describe('schedule-evaluator', () => {
  describe('isWithinTimeWindow', () => {
    describe('normal window (08:00-18:00)', () => {
      const window = { startTime: '08:00', endTime: '18:00' };

      it('returns true at start time exactly (08:00)', () => {
        expect(isWithinTimeWindow('08:00', window)).toBe(true);
      });

      it('returns true at 17:59 (one minute before end)', () => {
        expect(isWithinTimeWindow('17:59', window)).toBe(true);
      });

      it('returns false at end time exactly (18:00)', () => {
        expect(isWithinTimeWindow('18:00', window)).toBe(false);
      });

      it('returns false at 07:59 (one minute before start)', () => {
        expect(isWithinTimeWindow('07:59', window)).toBe(false);
      });

      it('returns true for time in the middle (12:00)', () => {
        expect(isWithinTimeWindow('12:00', window)).toBe(true);
      });
    });

    describe('day-crossing window (22:00-06:00)', () => {
      const window = { startTime: '22:00', endTime: '06:00' };

      it('returns true at start time exactly (22:00)', () => {
        expect(isWithinTimeWindow('22:00', window)).toBe(true);
      });

      it('returns true at midnight (00:00)', () => {
        expect(isWithinTimeWindow('00:00', window)).toBe(true);
      });

      it('returns true at 05:59 (one minute before end)', () => {
        expect(isWithinTimeWindow('05:59', window)).toBe(true);
      });

      it('returns false at end time exactly (06:00)', () => {
        expect(isWithinTimeWindow('06:00', window)).toBe(false);
      });

      it('returns false at 21:59 (one minute before start)', () => {
        expect(isWithinTimeWindow('21:59', window)).toBe(false);
      });

      it('returns false at 07:00 (after end)', () => {
        expect(isWithinTimeWindow('07:00', window)).toBe(false);
      });

      it('returns true at 23:59', () => {
        expect(isWithinTimeWindow('23:59', window)).toBe(true);
      });
    });

    describe('boundary: almost full day (00:00-23:59)', () => {
      const window = { startTime: '00:00', endTime: '23:59' };

      it('returns true at 00:00', () => {
        expect(isWithinTimeWindow('00:00', window)).toBe(true);
      });

      it('returns true at 12:00', () => {
        expect(isWithinTimeWindow('12:00', window)).toBe(true);
      });

      it('returns true at 23:58', () => {
        expect(isWithinTimeWindow('23:58', window)).toBe(true);
      });

      it('returns false at 23:59 (end time exactly)', () => {
        expect(isWithinTimeWindow('23:59', window)).toBe(false);
      });
    });
  });

  describe('evaluateSchedules', () => {
    /**
     * Helper: creates a Date that corresponds to a specific Asia/Tokyo time.
     * We construct the date in UTC offset from the target Tokyo time.
     */
    function createTokyoDate(hour: number, minute: number): Date {
      // Asia/Tokyo is UTC+9, so subtract 9 hours to get UTC
      const utcHour = hour - 9;
      const date = new Date(Date.UTC(2025, 0, 15, utcHour, minute, 0));
      return date;
    }

    it('returns expectedActive=true for single domain within window', () => {
      const schedules = [
        {
          domain: 'example.com',
          windows: [{ startTime: '08:00', endTime: '18:00' }],
        },
      ];
      // 12:00 Tokyo time → within 08:00-18:00
      const result = evaluateSchedules(createTokyoDate(12, 0), schedules);
      expect(result).toEqual([
        { domain: 'example.com', expectedActive: true },
      ]);
    });

    it('returns expectedActive=false for single domain outside window', () => {
      const schedules = [
        {
          domain: 'example.com',
          windows: [{ startTime: '08:00', endTime: '18:00' }],
        },
      ];
      // 20:00 Tokyo time → outside 08:00-18:00
      const result = evaluateSchedules(createTokyoDate(20, 0), schedules);
      expect(result).toEqual([
        { domain: 'example.com', expectedActive: false },
      ]);
    });

    it('handles multiple domains with different windows', () => {
      const schedules = [
        {
          domain: 'study.com',
          windows: [{ startTime: '08:00', endTime: '12:00' }],
        },
        {
          domain: 'game.com',
          windows: [{ startTime: '18:00', endTime: '20:00' }],
        },
      ];
      // 10:00 Tokyo → study.com active, game.com inactive
      const result = evaluateSchedules(createTokyoDate(10, 0), schedules);
      expect(result).toEqual([
        { domain: 'study.com', expectedActive: true },
        { domain: 'game.com', expectedActive: false },
      ]);
    });

    it('domain with multiple windows is active if in ANY window', () => {
      const schedules = [
        {
          domain: 'example.com',
          windows: [
            { startTime: '08:00', endTime: '12:00' },
            { startTime: '14:00', endTime: '18:00' },
          ],
        },
      ];
      // 15:00 Tokyo → within second window
      const result = evaluateSchedules(createTokyoDate(15, 0), schedules);
      expect(result).toEqual([
        { domain: 'example.com', expectedActive: true },
      ]);
    });

    it('domain with multiple windows is inactive if outside ALL windows', () => {
      const schedules = [
        {
          domain: 'example.com',
          windows: [
            { startTime: '08:00', endTime: '12:00' },
            { startTime: '14:00', endTime: '18:00' },
          ],
        },
      ];
      // 13:00 Tokyo → between windows (outside both)
      const result = evaluateSchedules(createTokyoDate(13, 0), schedules);
      expect(result).toEqual([
        { domain: 'example.com', expectedActive: false },
      ]);
    });

    it('handles day-crossing window correctly (22:00-06:00)', () => {
      const schedules = [
        {
          domain: 'night-block.com',
          windows: [{ startTime: '22:00', endTime: '06:00' }],
        },
      ];

      // 00:00 Tokyo → within window
      const resultMidnight = evaluateSchedules(createTokyoDate(0, 0), schedules);
      expect(resultMidnight).toEqual([
        { domain: 'night-block.com', expectedActive: true },
      ]);

      // 07:00 Tokyo → outside window
      const resultMorning = evaluateSchedules(createTokyoDate(7, 0), schedules);
      expect(resultMorning).toEqual([
        { domain: 'night-block.com', expectedActive: false },
      ]);
    });
  });
});
