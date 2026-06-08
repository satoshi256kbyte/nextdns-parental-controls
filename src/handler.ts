import { getCredentials } from './secrets.js';
import { NextDnsClient, AuthenticationError, DomainNotFoundError } from './nextdns-client.js';
import { createLogger } from './logger.js';

const SECRET_ID = process.env.SECRET_ID ?? 'nextdns-pc-dev-secret-apikey';

interface SchedulerEvent {
  action: 'enable' | 'disable';
}

export const handler = async (event: SchedulerEvent): Promise<void> => {
  const logger = createLogger();
  const active = event.action === 'enable';

  logger.info('Handler started', { action: event.action, active });

  try {
    // 1. Secrets Managerからクレデンシャル取得
    const credentials = await getCredentials(SECRET_ID);

    // 2. NextDNSクライアント生成
    const nextDnsClient = new NextDnsClient({
      apiKey: credentials.apiKey,
      profileId: credentials.profileId,
    });

    // 3. 拒否リストの全ドメインを取得
    const denylist = await nextDnsClient.getDenylist();
    logger.info('Fetched denylist', { totalEntries: denylist.length });

    // 4. 各ドメインのactive状態を設定（差分があるもののみ更新）
    let updated = 0;
    let skipped = 0;
    let errors = 0;

    for (const entry of denylist) {
      try {
        if (entry.active === active) {
          skipped++;
          continue;
        }

        await nextDnsClient.updateDenylistEntry(entry.id, active);
        logger.info('Domain updated', { domain: entry.id, active });
        updated++;
      } catch (error) {
        if (error instanceof AuthenticationError) {
          logger.error('Authentication failed, stopping', { error: error.message });
          throw error;
        }
        if (error instanceof DomainNotFoundError) {
          logger.warn('Domain not found, skipping', { domain: entry.id });
          errors++;
          continue;
        }
        const message = error instanceof Error ? error.message : String(error);
        logger.error('Failed to update domain', { domain: entry.id, error: message });
        errors++;
      }
    }

    logger.info('Handler completed', { updated, skipped, errors });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Handler failed', { error: message });
    throw error;
  }
};
