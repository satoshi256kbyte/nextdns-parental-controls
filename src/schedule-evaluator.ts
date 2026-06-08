import type { DomainSchedule, EvaluationResult, TimeWindow } from './types.js';

/**
 * 指定時刻がTimeWindow内かどうかを判定する。
 * 日をまたぐWindow（例: 22:00〜06:00）にも対応する。
 *
 * @param currentTime - "HH:mm" 形式の現在時刻
 * @param window - 判定対象のTimeWindow
 * @returns Window内ならtrue、外ならfalse
 */
export function isWithinTimeWindow(
  currentTime: string,
  window: TimeWindow
): boolean {
  const current = timeToMinutes(currentTime);
  const start = timeToMinutes(window.startTime);
  const end = timeToMinutes(window.endTime);

  if (start <= end) {
    // 通常のWindow（例: 08:00〜18:00）
    return current >= start && current < end;
  } else {
    // 日をまたぐWindow（例: 22:00〜06:00）
    return current >= start || current < end;
  }
}

/**
 * 現在時刻とスケジュール設定から、各ドメインの期待されるactive状態を判定する。
 * 純粋関数として実装し、テスタビリティを確保する。
 *
 * @param currentTime - 判定対象の時刻（DateオブジェクトをAsia/Tokyoで解釈）
 * @param schedules - ドメインごとのスケジュール設定
 * @returns 各ドメインの期待されるactive状態
 */
export function evaluateSchedules(
  currentTime: Date,
  schedules: DomainSchedule[]
): EvaluationResult[] {
  const tokyoTime = formatTimeInTokyo(currentTime);

  return schedules.map((schedule) => {
    const expectedActive = schedule.windows.some((window) =>
      isWithinTimeWindow(tokyoTime, window)
    );

    return {
      domain: schedule.domain,
      expectedActive,
    };
  });
}

/**
 * "HH:mm" 形式の時刻を0時からの分数に変換する。
 */
function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * DateオブジェクトをAsia/Tokyoタイムゾーンで "HH:mm" 形式に変換する。
 */
function formatTimeInTokyo(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')!.value;
  const minute = parts.find((p) => p.type === 'minute')!.value;

  return `${hour}:${minute}`;
}
