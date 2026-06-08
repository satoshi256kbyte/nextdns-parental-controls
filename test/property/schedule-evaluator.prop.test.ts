import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { evaluateSchedules } from '../../src/schedule-evaluator.js';
import type { DomainSchedule } from '../../src/types.js';

/**
 * 有効なTimeWindowを生成するArbitrary
 * HH:mm形式（00:00〜23:59）の開始・終了時刻ペア
 */
const timeWindowArb = fc
  .record({
    startHour: fc.integer({ min: 0, max: 23 }),
    startMinute: fc.integer({ min: 0, max: 59 }),
    endHour: fc.integer({ min: 0, max: 23 }),
    endMinute: fc.integer({ min: 0, max: 59 }),
  })
  .map(({ startHour, startMinute, endHour, endMinute }) => ({
    startTime: `${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}`,
    endTime: `${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}`,
  }));

/**
 * 有効なDomainScheduleを生成するArbitrary
 */
const domainScheduleArb: fc.Arbitrary<DomainSchedule> = fc.record({
  domain: fc
    .stringMatching(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/)
    .filter((s) => s.length >= 3 && s.length <= 63),
  windows: fc.array(timeWindowArb, { minLength: 1, maxLength: 5 }),
});

/**
 * 有効なDomainSchedule配列を生成するArbitrary
 */
const schedulesArb = fc.array(domainScheduleArb, {
  minLength: 1,
  maxLength: 10,
});

/**
 * 任意のDateオブジェクトを生成するArbitrary
 * 2020-01-01 〜 2030-12-31 の範囲
 */
const dateArb = fc
  .integer({
    min: new Date('2020-01-01T00:00:00Z').getTime(),
    max: new Date('2030-12-31T23:59:59Z').getTime(),
  })
  .map((ts) => new Date(ts));

describe('Feature: scheduled-denylist-control, Property 3: 判定結果のラウンドトリップ', () => {
  /**
   * **Validates: Requirements 8.6**
   *
   * For any valid ScheduleConfig and arbitrary time,
   * evaluateSchedules result survives JSON round-trip (serialize then deserialize).
   */
  it('evaluateSchedulesの結果はJSON.stringify→JSON.parseで元の結果と同一になる', () => {
    fc.assert(
      fc.property(dateArb, schedulesArb, (date, schedules) => {
        const result = evaluateSchedules(date, schedules);

        const roundTripped = JSON.parse(JSON.stringify(result));

        expect(roundTripped).toEqual(result);
      }),
      { numRuns: 100 }
    );
  });
});
