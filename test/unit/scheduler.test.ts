import { describe, it, expect, vi, beforeEach, type MockInstance } from 'vitest';
import * as fc from 'fast-check';
import { executeScheduler } from '../../src/scheduler.js';
import * as scheduleEvaluatorModule from '../../src/schedule-evaluator.js';
import type { ScheduleConfig } from '../../src/types.js';
import { AuthenticationError, DomainNotFoundError } from '../../src/nextdns-client.js';
import type { NextDnsClient } from '../../src/nextdns-client.js';
import type { Logger } from '../../src/logger.js';

/**
 * テスト用のモックLogger
 */
function createMockLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

/**
 * N個のユニークなドメインとエラー位置kを生成するArbitrary
 */
function domainsWithErrorPositionArb(): fc.Arbitrary<{ domains: string[]; k: number }> {
  return fc
    .integer({ min: 2, max: 5 })
    .chain((n) =>
      fc.record({
        domains: fc
          .uniqueArray(
            fc.stringMatching(/^[a-z]{2,8}\.[a-z]{2,4}$/).filter((s) => s.length >= 5),
            { minLength: n, maxLength: n }
          ),
        k: fc.integer({ min: 0, max: n - 2 }),
      })
    );
}

describe('Feature: scheduled-denylist-control, Property 5: 部分エラー時の処理継続', () => {
  /**
   * **Validates: Requirements 4.3, 4.5**
   *
   * For any N domains (N≥2) and error position k (1≤k<N),
   * when a non-401 error occurs at position k, domains k+1 onwards are still processed.
   */
  it('非401エラー発生時、エラー位置以降のドメインも処理される', async () => {
    await fc.assert(
      fc.asyncProperty(
        domainsWithErrorPositionArb(),
        fc.constantFrom('DomainNotFoundError', 'NetworkError') as fc.Arbitrary<string>,
        async ({ domains, k }, errorType) => {
          const profileId = 'test-profile';

          const config: ScheduleConfig = {
            profileId,
            schedules: domains.map((domain) => ({
              domain,
              windows: [{ startTime: '00:00', endTime: '23:59' }],
            })),
          };

          const getDenylistEntryCalls: string[] = [];
          const updateDenylistEntryCalls: string[] = [];

          const mockNextDnsClient = {
            getDenylistEntry: vi.fn(async (_profileId: string, domain: string) => {
              getDenylistEntryCalls.push(domain);
              const idx = domains.indexOf(domain);
              if (idx === k) {
                if (errorType === 'DomainNotFoundError') {
                  throw new DomainNotFoundError(domain, `Domain ${domain} not found`);
                } else {
                  throw new Error(`Network error for ${domain}`);
                }
              }
              // 他のドメインは期待と異なる状態を返す（更新が必要になる）
              return { id: domain, active: false };
            }),
            updateDenylistEntry: vi.fn(async (_profileId: string, domain: string, _active: boolean) => {
              updateDenylistEntryCalls.push(domain);
            }),
          } as unknown as NextDnsClient;

          const mockLogger = createMockLogger();

          const result = await executeScheduler(config, {
            nextDnsClient: mockNextDnsClient,
            logger: mockLogger,
          });

          // エラーが1つ以上記録されている
          expect(result.errors).toBeGreaterThanOrEqual(1);

          // エラー位置のドメインがerrorとして記録されている
          expect(result.details[k].action).toBe('error');

          // エラー位置以降のドメインも処理されている（getDenylistEntryが呼ばれている）
          const domainsAfterError = domains.slice(k + 1);
          for (const domain of domainsAfterError) {
            expect(getDenylistEntryCalls).toContain(domain);
          }

          // エラー位置以降のドメインでupdateが呼ばれている
          // (期待active=trueだが現在active=falseなので更新が発生する)
          for (const domain of domainsAfterError) {
            expect(updateDenylistEntryCalls).toContain(domain);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * **Validates: Requirements 4.3, 4.5**
   *
   * For any N domains (N≥2) and error position k,
   * when a 401 (AuthenticationError) occurs at position k, processing stops immediately.
   * Subsequent domains are NOT processed.
   */
  it('401(AuthenticationError)発生時、後続ドメインは処理されない', async () => {
    await fc.assert(
      fc.asyncProperty(
        domainsWithErrorPositionArb(),
        async ({ domains, k }) => {
          const profileId = 'test-profile';

          const config: ScheduleConfig = {
            profileId,
            schedules: domains.map((domain) => ({
              domain,
              windows: [{ startTime: '00:00', endTime: '23:59' }],
            })),
          };

          const getDenylistEntryCalls: string[] = [];
          const updateDenylistEntryCalls: string[] = [];

          const mockNextDnsClient = {
            getDenylistEntry: vi.fn(async (_profileId: string, domain: string) => {
              getDenylistEntryCalls.push(domain);
              const idx = domains.indexOf(domain);
              if (idx === k) {
                throw new AuthenticationError('Invalid API key');
              }
              // 他のドメインは期待と異なる状態を返す
              return { id: domain, active: false };
            }),
            updateDenylistEntry: vi.fn(async (_profileId: string, domain: string, _active: boolean) => {
              updateDenylistEntryCalls.push(domain);
            }),
          } as unknown as NextDnsClient;

          const mockLogger = createMockLogger();

          const result = await executeScheduler(config, {
            nextDnsClient: mockNextDnsClient,
            logger: mockLogger,
          });

          // エラーが記録されている
          expect(result.errors).toBeGreaterThanOrEqual(1);

          // エラー位置のドメインがerrorとして記録されている
          expect(result.details[k].action).toBe('error');

          // 401発生後の後続ドメインはgetDenylistEntryが呼ばれていない
          const domainsAfterError = domains.slice(k + 1);
          for (const domain of domainsAfterError) {
            expect(getDenylistEntryCalls).not.toContain(domain);
          }

          // 401発生後の後続ドメインはupdateも呼ばれていない
          for (const domain of domainsAfterError) {
            expect(updateDenylistEntryCalls).not.toContain(domain);
          }

          // detailsにはエラー位置まで しか含まれない（即時中断のため）
          expect(result.details.length).toBe(k + 1);
        }
      ),
      { numRuns: 100 }
    );
  });
});


/**
 * Unit Tests: スケジューラーオーケストレーション
 *
 * Requirements: 3.2, 4.3, 4.4, 7.1, 7.2, 7.3
 */
describe('Scheduler Unit Tests', () => {
  let mockLogger: Logger & {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let mockClient: {
    getDenylistEntry: ReturnType<typeof vi.fn>;
    updateDenylistEntry: ReturnType<typeof vi.fn>;
  };
  let evaluateSchedulesSpy: MockInstance;

  const baseConfig: ScheduleConfig = {
    profileId: 'test-profile',
    schedules: [
      { domain: 'example.com', windows: [{ startTime: '08:00', endTime: '18:00' }] },
      { domain: 'game.com', windows: [{ startTime: '22:00', endTime: '06:00' }] },
      { domain: 'social.com', windows: [{ startTime: '09:00', endTime: '17:00' }] },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    mockClient = {
      getDenylistEntry: vi.fn(),
      updateDenylistEntry: vi.fn(),
    };
    evaluateSchedulesSpy = vi.spyOn(scheduleEvaluatorModule, 'evaluateSchedules');
  });

  describe('状態一致時のスキップ動作', () => {
    it('全ドメインの状態が期待と一致する場合、全てスキップされAPI更新は呼ばれない', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
        { domain: 'game.com', expectedActive: false },
      ]);

      mockClient.getDenylistEntry
        .mockResolvedValueOnce({ id: 'example.com', active: true })
        .mockResolvedValueOnce({ id: 'game.com', active: false });

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.updated).toBe(0);
      expect(result.skipped).toBe(2);
      expect(result.errors).toBe(0);
      expect(result.totalDomains).toBe(2);
      expect(mockClient.updateDenylistEntry).not.toHaveBeenCalled();
      expect(result.details).toHaveLength(2);
      expect(result.details[0].action).toBe('skipped');
      expect(result.details[1].action).toBe('skipped');
    });
  });

  describe('状態不一致時の更新動作', () => {
    it('ドメインの状態が期待と異なる場合、updateが呼ばれ結果にupdated数が反映される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
        { domain: 'game.com', expectedActive: false },
        { domain: 'social.com', expectedActive: true },
      ]);

      mockClient.getDenylistEntry
        .mockResolvedValueOnce({ id: 'example.com', active: false }) // differs
        .mockResolvedValueOnce({ id: 'game.com', active: false }) // matches
        .mockResolvedValueOnce({ id: 'social.com', active: false }); // differs

      mockClient.updateDenylistEntry.mockResolvedValue(undefined);

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.updated).toBe(2);
      expect(result.skipped).toBe(1);
      expect(result.errors).toBe(0);
      expect(mockClient.updateDenylistEntry).toHaveBeenCalledTimes(2);
      expect(mockClient.updateDenylistEntry).toHaveBeenCalledWith(
        'test-profile',
        'example.com',
        true
      );
      expect(mockClient.updateDenylistEntry).toHaveBeenCalledWith(
        'test-profile',
        'social.com',
        true
      );
    });
  });

  describe('認証エラー時の即時中断', () => {
    it('401 AuthenticationError発生時、処理が即座に中断され残りのドメインは処理されない', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
        { domain: 'game.com', expectedActive: true },
        { domain: 'social.com', expectedActive: true },
      ]);

      mockClient.getDenylistEntry.mockRejectedValueOnce(
        new AuthenticationError('認証に失敗しました')
      );

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.errors).toBe(1);
      expect(result.totalDomains).toBe(3);
      expect(result.details).toHaveLength(1);
      expect(result.details[0].action).toBe('error');
      expect(result.details[0].domain).toBe('example.com');
      // game.com and social.com were NOT processed
      expect(mockClient.getDenylistEntry).toHaveBeenCalledTimes(1);
    });

    it('更新時に401 AuthenticationErrorが発生した場合も即時中断する', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
        { domain: 'game.com', expectedActive: true },
      ]);

      mockClient.getDenylistEntry
        .mockResolvedValueOnce({ id: 'example.com', active: false });

      mockClient.updateDenylistEntry.mockRejectedValueOnce(
        new AuthenticationError('認証に失敗しました')
      );

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.errors).toBe(1);
      expect(result.details).toHaveLength(1);
      expect(result.details[0].action).toBe('error');
      // game.com was NOT processed
      expect(mockClient.getDenylistEntry).toHaveBeenCalledTimes(1);
    });
  });

  describe('DomainNotFoundError時の処理継続', () => {
    it('DomainNotFoundError発生時、エラーを記録し次のドメイン処理を続行する', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'notfound.com', expectedActive: true },
        { domain: 'game.com', expectedActive: false },
      ]);

      mockClient.getDenylistEntry
        .mockRejectedValueOnce(
          new DomainNotFoundError('notfound.com', 'ドメインが見つかりません')
        )
        .mockResolvedValueOnce({ id: 'game.com', active: false });

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.errors).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.totalDomains).toBe(2);
      expect(result.details).toHaveLength(2);
      expect(result.details[0].action).toBe('error');
      expect(result.details[0].domain).toBe('notfound.com');
      expect(result.details[1].action).toBe('skipped');
      expect(result.details[1].domain).toBe('game.com');
    });
  });

  describe('実行結果の集計（updated/skipped/errors）', () => {
    it('混合シナリオで各カウントが正しく集計される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'update-me.com', expectedActive: true },
        { domain: 'skip-me.com', expectedActive: false },
        { domain: 'error-me.com', expectedActive: true },
        { domain: 'update-me-2.com', expectedActive: false },
      ]);

      mockClient.getDenylistEntry
        .mockResolvedValueOnce({ id: 'update-me.com', active: false }) // needs update
        .mockResolvedValueOnce({ id: 'skip-me.com', active: false }) // matches → skip
        .mockRejectedValueOnce(
          new DomainNotFoundError('error-me.com', 'not found')
        ) // error
        .mockResolvedValueOnce({ id: 'update-me-2.com', active: true }); // needs update

      mockClient.updateDenylistEntry.mockResolvedValue(undefined);

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.updated).toBe(2);
      expect(result.skipped).toBe(1);
      expect(result.errors).toBe(1);
      expect(result.totalDomains).toBe(4);
      expect(result.details).toHaveLength(4);

      expect(result.details[0]).toMatchObject({ domain: 'update-me.com', action: 'updated' });
      expect(result.details[1]).toMatchObject({ domain: 'skip-me.com', action: 'skipped' });
      expect(result.details[2]).toMatchObject({ domain: 'error-me.com', action: 'error' });
      expect(result.details[3]).toMatchObject({ domain: 'update-me-2.com', action: 'updated' });
    });

    it('executedAtがISO 8601形式で設定される', async () => {
      evaluateSchedulesSpy.mockReturnValue([]);

      const result = await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(result.executedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });
  });

  describe('ログ出力の検証', () => {
    it('実行開始時にinfo logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockResolvedValueOnce({
        id: 'example.com',
        active: true,
      });

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Scheduler execution started',
        expect.objectContaining({
          profileId: 'test-profile',
          totalDomains: 1,
        })
      );
    });

    it('正常完了時にinfo logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockResolvedValueOnce({
        id: 'example.com',
        active: true,
      });

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Scheduler execution completed',
        expect.objectContaining({
          totalDomains: 1,
          updated: 0,
          skipped: 1,
          errors: 0,
        })
      );
    });

    it('認証エラー時にerror logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockRejectedValueOnce(
        new AuthenticationError('認証に失敗しました')
      );

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Authentication failed, stopping all processing',
        expect.objectContaining({
          domain: 'example.com',
        })
      );
    });

    it('DomainNotFoundError時にerror logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'notfound.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockRejectedValueOnce(
        new DomainNotFoundError('notfound.com', 'ドメインが見つかりません')
      );

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Domain not found in denylist',
        expect.objectContaining({
          domain: 'notfound.com',
        })
      );
    });

    it('状態一致でスキップ時にinfo logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockResolvedValueOnce({
        id: 'example.com',
        active: true,
      });

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Domain state matches expected, skipping',
        expect.objectContaining({
          domain: 'example.com',
          active: true,
        })
      );
    });

    it('状態更新時にinfo logが出力される', async () => {
      evaluateSchedulesSpy.mockReturnValue([
        { domain: 'example.com', expectedActive: true },
      ]);
      mockClient.getDenylistEntry.mockResolvedValueOnce({
        id: 'example.com',
        active: false,
      });
      mockClient.updateDenylistEntry.mockResolvedValue(undefined);

      await executeScheduler(baseConfig, {
        nextDnsClient: mockClient as unknown as NextDnsClient,
        logger: mockLogger,
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Domain state updated',
        expect.objectContaining({
          domain: 'example.com',
          previousActive: false,
          expectedActive: true,
        })
      );
    });
  });
});
