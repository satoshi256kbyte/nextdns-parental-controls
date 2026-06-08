import type {
  ScheduleConfig,
  ExecutionResult,
  DomainProcessResult,
} from './types.js';
import type { NextDnsClient } from './nextdns-client.js';
import type { Logger } from './logger.js';
import { evaluateSchedules } from './schedule-evaluator.js';
import { AuthenticationError, DomainNotFoundError } from './nextdns-client.js';

export interface SchedulerDependencies {
  nextDnsClient: NextDnsClient;
  logger: Logger;
}

/**
 * スケジューラーのメインロジック。
 * 1. スケジュール判定（現在時刻から各ドメインの期待active状態を算出）
 * 2. 現在状態の取得
 * 3. 差分検出
 * 4. API呼び出し（必要な場合のみ）
 *
 * 401エラー発生時は即時中断。それ以外のエラーは記録して次のドメインへ続行する。
 */
export async function executeScheduler(
  config: ScheduleConfig,
  dependencies: SchedulerDependencies
): Promise<ExecutionResult> {
  const { nextDnsClient, logger } = dependencies;
  const now = new Date();
  const executedAt = now.toISOString();

  // 1. スケジュール判定: 各ドメインの期待されるactive状態を算出
  const evaluationResults = evaluateSchedules(now, config.schedules);

  const details: DomainProcessResult[] = [];
  let updated = 0;
  let skipped = 0;
  let errors = 0;

  logger.info('Scheduler execution started', {
    profileId: config.profileId,
    totalDomains: evaluationResults.length,
    executedAt,
  });

  // 2. 各ドメインを順次処理
  for (const evaluation of evaluationResults) {
    const { domain, expectedActive } = evaluation;

    try {
      // 2a. 現在の状態を取得
      const currentEntry = await nextDnsClient.getDenylistEntry(
        config.profileId,
        domain
      );
      const previousActive = currentEntry.active;

      // 2b. 現在の状態が期待と一致する場合はスキップ
      if (currentEntry.active === expectedActive) {
        logger.info('Domain state matches expected, skipping', {
          domain,
          active: currentEntry.active,
        });
        details.push({
          domain,
          previousActive,
          expectedActive,
          action: 'skipped',
        });
        skipped++;
        continue;
      }

      // 2c. 状態が異なる場合はAPI呼び出しで更新
      await nextDnsClient.updateDenylistEntry(
        config.profileId,
        domain,
        expectedActive
      );
      logger.info('Domain state updated', {
        domain,
        previousActive,
        expectedActive,
      });
      details.push({
        domain,
        previousActive,
        expectedActive,
        action: 'updated',
      });
      updated++;
    } catch (error) {
      // 2d. AuthenticationError → 即時中断
      if (error instanceof AuthenticationError) {
        logger.error('Authentication failed, stopping all processing', {
          domain,
          error: error.message,
        });
        details.push({
          domain,
          previousActive: false,
          expectedActive,
          action: 'error',
          error: error.message,
        });
        errors++;

        // 即時中断: これまでの結果を返す
        return {
          executedAt,
          totalDomains: evaluationResults.length,
          updated,
          skipped,
          errors,
          details,
        };
      }

      // 2e. DomainNotFoundError → エラー記録して次へ
      if (error instanceof DomainNotFoundError) {
        logger.error('Domain not found in denylist', {
          domain,
          error: error.message,
        });
        details.push({
          domain,
          previousActive: false,
          expectedActive,
          action: 'error',
          error: error.message,
        });
        errors++;
        continue;
      }

      // 2f. その他のエラー → エラー記録して次へ
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error('Unexpected error processing domain', {
        domain,
        error: errorMessage,
      });
      details.push({
        domain,
        previousActive: false,
        expectedActive,
        action: 'error',
        error: errorMessage,
      });
      errors++;
    }
  }

  // 3. 実行結果を構築して返却
  const result: ExecutionResult = {
    executedAt,
    totalDomains: evaluationResults.length,
    updated,
    skipped,
    errors,
    details,
  };

  logger.info('Scheduler execution completed', {
    totalDomains: result.totalDomains,
    updated: result.updated,
    skipped: result.skipped,
    errors: result.errors,
  });

  return result;
}
