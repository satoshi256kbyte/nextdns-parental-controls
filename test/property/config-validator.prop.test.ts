import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validateConfig } from '../../src/config-validator.js';

/**
 * Property 2: 設定バリデーションの完全性
 *
 * For any 入力データについて、validateConfig関数は有効なScheduleConfig構造
 * （正しいHH:mm形式の時刻、非空のdomain、有効なprofileId）を持つデータに対しては
 * valid=trueを返し、それ以外のデータに対してはvalid=falseと具体的なエラーメッセージを返す。
 *
 * **Validates: Requirements 1.2, 1.4, 1.5, 1.6**
 */
describe('Feature: scheduled-denylist-control, Property 2: 設定バリデーションの完全性', () => {
  // Generators
  const validHour = fc.integer({ min: 0, max: 23 });
  const validMinute = fc.integer({ min: 0, max: 59 });
  const validTime = fc.tuple(validHour, validMinute).map(
    ([h, m]) => `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
  );

  const validProfileId = fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0);

  const validDomain = fc.domain();

  const validTimeWindow = fc.record({
    startTime: validTime,
    endTime: validTime,
  });

  const validScheduleEntry = fc.record({
    domain: validDomain,
    windows: fc.array(validTimeWindow, { minLength: 1, maxLength: 5 }),
  });

  const validScheduleConfig = fc.record({
    profileId: validProfileId,
    schedules: fc.array(validScheduleEntry, { minLength: 1, maxLength: 10 }),
  });

  it('Valid configs always pass validation', () => {
    fc.assert(
      fc.property(validScheduleConfig, (config) => {
        const result = validateConfig(config);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });

  // Invalid config generators
  const invalidTime = fc.string().filter((s) => !/^([01]\d|2[0-3]):([0-5]\d)$/.test(s));

  const configWithInvalidProfileId = fc.oneof(
    // Empty profileId
    fc.record({
      profileId: fc.constant(''),
      schedules: fc.array(validScheduleEntry, { minLength: 1, maxLength: 3 }),
    }),
    // Whitespace-only profileId
    fc.record({
      profileId: fc.constant('   '),
      schedules: fc.array(validScheduleEntry, { minLength: 1, maxLength: 3 }),
    }),
    // Non-string profileId
    fc.record({
      profileId: fc.oneof(
        fc.integer() as fc.Arbitrary<unknown>,
        fc.boolean() as fc.Arbitrary<unknown>,
        fc.constant(null) as fc.Arbitrary<unknown>
      ) as fc.Arbitrary<string>,
      schedules: fc.array(validScheduleEntry, { minLength: 1, maxLength: 3 }),
    })
  );

  const configWithInvalidTime = fc.record({
    profileId: validProfileId,
    schedules: fc.array(
      fc.record({
        domain: validDomain,
        windows: fc.array(
          fc.record({
            startTime: invalidTime,
            endTime: validTime,
          }),
          { minLength: 1, maxLength: 3 }
        ),
      }),
      { minLength: 1, maxLength: 3 }
    ),
  });

  const configWithEmptyDomain = fc.record({
    profileId: validProfileId,
    schedules: fc.array(
      fc.record({
        domain: fc.constant(''),
        windows: fc.array(validTimeWindow, { minLength: 1, maxLength: 3 }),
      }),
      { minLength: 1, maxLength: 3 }
    ),
  });

  const configWithMissingFields = fc.oneof(
    // Missing schedules
    fc.constant({ profileId: 'abc123' }),
    // Not an object
    fc.oneof(
      fc.constant(null),
      fc.constant(undefined),
      fc.constant('string'),
      fc.integer(),
      fc.constant([])
    )
  );

  const invalidConfig = fc.oneof(
    configWithInvalidProfileId as fc.Arbitrary<unknown>,
    configWithInvalidTime as fc.Arbitrary<unknown>,
    configWithEmptyDomain as fc.Arbitrary<unknown>,
    configWithMissingFields as fc.Arbitrary<unknown>
  );

  it('Invalid configs always fail validation with non-empty errors', () => {
    fc.assert(
      fc.property(invalidConfig, (config) => {
        const result = validateConfig(config);
        expect(result.valid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
      }),
      { numRuns: 100 }
    );
  });
});
