import type { ScheduleConfig } from './types.js';

/** バリデーション結果 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const TIME_FORMAT_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isValidTimeFormat(time: string): boolean {
  return TIME_FORMAT_REGEX.test(time);
}

/**
 * Schedule_Configのバリデーションを実行する。
 * - profileIdがあれば非空チェック（オプショナル: Secrets Manager経由でも供給可能）
 * - 各ドメインの形式チェック（非空）
 * - 時刻形式（HH:mm）のバリデーション（00:00〜23:59）
 */
export function validateConfig(config: unknown): ValidationResult {
  const errors: string[] = [];

  if (config === null || config === undefined || typeof config !== 'object' || Array.isArray(config)) {
    errors.push('Config must be a non-null object');
    return { valid: false, errors };
  }

  const obj = config as Record<string, unknown>;

  // profileId validation (optional - can be provided via Secrets Manager, or omitted)
  if ('profileId' in obj && obj.profileId !== undefined) {
    if (obj.profileId === null) {
      errors.push('profileId must be a string');
    } else if (typeof obj.profileId !== 'string') {
      errors.push('profileId must be a string');
    } else if (obj.profileId.trim() === '') {
      errors.push('profileId cannot be empty');
    }
  }

  // schedules validation
  if (!('schedules' in obj) || obj.schedules === undefined || obj.schedules === null) {
    errors.push('schedules is required');
  } else if (!Array.isArray(obj.schedules)) {
    errors.push('schedules must be an array');
  } else {
    const schedules = obj.schedules as unknown[];
    for (let i = 0; i < schedules.length; i++) {
      const schedule = schedules[i];

      if (schedule === null || schedule === undefined || typeof schedule !== 'object' || Array.isArray(schedule)) {
        errors.push(`schedules[${i}]: must be an object`);
        continue;
      }

      const scheduleObj = schedule as Record<string, unknown>;

      // domain validation
      if (!('domain' in scheduleObj) || scheduleObj.domain === undefined || scheduleObj.domain === null) {
        errors.push(`schedules[${i}].domain: domain is required`);
      } else if (typeof scheduleObj.domain !== 'string') {
        errors.push(`schedules[${i}].domain: domain must be a string`);
      } else if (scheduleObj.domain.trim() === '') {
        errors.push(`schedules[${i}].domain: Domain cannot be empty`);
      }

      // windows validation
      if (!('windows' in scheduleObj) || scheduleObj.windows === undefined || scheduleObj.windows === null) {
        errors.push(`schedules[${i}].windows: windows is required`);
      } else if (!Array.isArray(scheduleObj.windows)) {
        errors.push(`schedules[${i}].windows: windows must be an array`);
      } else {
        const windows = scheduleObj.windows as unknown[];
        for (let j = 0; j < windows.length; j++) {
          const window = windows[j];

          if (window === null || window === undefined || typeof window !== 'object' || Array.isArray(window)) {
            errors.push(`schedules[${i}].windows[${j}]: must be an object`);
            continue;
          }

          const windowObj = window as Record<string, unknown>;

          // startTime validation
          if (!('startTime' in windowObj) || windowObj.startTime === undefined || windowObj.startTime === null) {
            errors.push(`schedules[${i}].windows[${j}].startTime: startTime is required`);
          } else if (typeof windowObj.startTime !== 'string') {
            errors.push(`schedules[${i}].windows[${j}].startTime: startTime must be a string`);
          } else if (!isValidTimeFormat(windowObj.startTime)) {
            errors.push(`schedules[${i}].windows[${j}].startTime: Invalid time format '${windowObj.startTime}'. Expected HH:mm`);
          }

          // endTime validation
          if (!('endTime' in windowObj) || windowObj.endTime === undefined || windowObj.endTime === null) {
            errors.push(`schedules[${i}].windows[${j}].endTime: endTime is required`);
          } else if (typeof windowObj.endTime !== 'string') {
            errors.push(`schedules[${i}].windows[${j}].endTime: endTime must be a string`);
          } else if (!isValidTimeFormat(windowObj.endTime)) {
            errors.push(`schedules[${i}].windows[${j}].endTime: Invalid time format '${windowObj.endTime}'. Expected HH:mm`);
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
