import { getCredentials } from './secrets.js';
import { NextDnsClient } from './nextdns-client.js';
import { createLogger } from './logger.js';
import { executeScheduler } from './scheduler.js';
import type { ScheduleConfig, ScheduleFileConfig, DomainSchedule } from './types.js';
import scheduleConfig from '../config/schedule-config.json';

const SECRET_ID = process.env.SECRET_ID ?? 'nextdns-pc-dev-secret-apikey';

export const handler = async (): Promise<void> => {
  const logger = createLogger();

  try {
    // 1. Secrets Managerからクレデンシャル取得（APIキー + プロファイルID）
    const credentials = await getCredentials(SECRET_ID);

    // 2. NextDNSクライアント生成
    const nextDnsClient = new NextDnsClient({
      apiKey: credentials.apiKey,
      profileId: credentials.profileId,
    });

    // 3. NextDNS APIから拒否リストの全ドメインを取得
    const denylist = await nextDnsClient.getDenylist();
    logger.info('Fetched denylist from NextDNS', { totalEntries: denylist.length });

    // 4. 全ドメインに共通の時間帯を適用してスケジュールを構築
    const fileConfig = scheduleConfig as ScheduleFileConfig;
    const schedules: DomainSchedule[] = denylist.map((entry) => ({
      domain: entry.id,
      windows: fileConfig.windows,
    }));

    // 5. Scheduler実行
    const fullConfig: ScheduleConfig = {
      profileId: credentials.profileId,
      schedules,
    };

    const result = await executeScheduler(fullConfig, {
      nextDnsClient,
      logger,
    });

    logger.info('Handler completed', {
      updated: result.updated,
      skipped: result.skipped,
      errors: result.errors,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Handler failed', { error: message });
    throw error;
  }
};
