import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

/** Secrets Managerから取得するNextDNSクレデンシャル */
export interface NextDnsCredentials {
  apiKey: string;
  profileId: string;
}

let cachedCredentials: NextDnsCredentials | null = null;

/**
 * AWS Secrets ManagerからNextDNSクレデンシャル（APIキー + プロファイルID）を取得する。
 * Lambda実行環境ではコールドスタート時に1回だけ取得し、以降はキャッシュする。
 *
 * シークレットはJSON形式: {"apiKey": "...", "profileId": "..."}
 */
export async function getCredentials(secretId: string): Promise<NextDnsCredentials> {
  if (cachedCredentials) {
    return cachedCredentials;
  }

  const client = new SecretsManagerClient({});
  const command = new GetSecretValueCommand({ SecretId: secretId });
  const response = await client.send(command);

  if (!response.SecretString) {
    throw new Error(`Secret ${secretId} has no string value`);
  }

  const parsed = JSON.parse(response.SecretString) as Record<string, unknown>;

  if (typeof parsed.apiKey !== 'string' || parsed.apiKey.trim() === '') {
    throw new Error(`Secret ${secretId} is missing a valid "apiKey" field`);
  }

  if (typeof parsed.profileId !== 'string' || parsed.profileId.trim() === '') {
    throw new Error(`Secret ${secretId} is missing a valid "profileId" field`);
  }

  cachedCredentials = {
    apiKey: parsed.apiKey,
    profileId: parsed.profileId,
  };

  return cachedCredentials;
}

/**
 * 後方互換: APIキーのみ取得する。
 */
export async function getApiKey(secretId: string): Promise<string> {
  const credentials = await getCredentials(secretId);
  return credentials.apiKey;
}

/**
 * キャッシュをリセットする（テスト用）。
 */
export function resetCache(): void {
  cachedCredentials = null;
}
