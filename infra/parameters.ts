/** サービス名 */
export const SERVICE_NAME = 'nextdns-pc';

/** 環境名 */
export const ENVIRONMENT = 'dev';

/**
 * AWS リソース命名ヘルパー
 * 命名規則: {サービス名}-{環境名}-{AWSリソース種類}-{用途}
 */
export function resourceName(resourceType: string, purpose: string): string {
  return `${SERVICE_NAME}-${ENVIRONMENT}-${resourceType}-${purpose}`;
}
