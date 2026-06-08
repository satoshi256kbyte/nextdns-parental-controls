import type { RetryConfig } from "./types.js";

export interface NextDnsClientConfig {
  apiKey: string;
  profileId: string;
  baseUrl?: string;
  retryConfig?: Partial<RetryConfig>;
}

export interface DenylistEntry {
  id: string;
  active: boolean;
}

interface ApiResponse<T> {
  data: T;
  errors?: Array<{ code: string; detail: string }>;
}

/** 認証エラー（401） - リトライせず即時中断 */
export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthenticationError";
  }
}

/** ドメイン未存在エラー（404） - リトライせず処理継続 */
export class DomainNotFoundError extends Error {
  public readonly domain: string;

  constructor(domain: string, message: string) {
    super(message);
    this.name = "DomainNotFoundError";
    this.domain = domain;
  }
}

const DEFAULT_BASE_URL = "https://api.nextdns.io";

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 10000,
};

export class NextDnsClient {
  private readonly apiKey: string;
  private readonly profileId: string;
  private readonly baseUrl: string;
  private readonly retryConfig: RetryConfig;

  constructor(config: NextDnsClientConfig) {
    this.apiKey = config.apiKey;
    this.profileId = config.profileId;
    this.baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
    this.retryConfig = {
      ...DEFAULT_RETRY_CONFIG,
      ...config.retryConfig,
    };
  }

  /** 拒否リスト一覧を取得 */
  async getDenylist(): Promise<DenylistEntry[]> {
    const url = `${this.baseUrl}/profiles/${this.profileId}/denylist`;
    const response = await this.requestWithRetry(url, { method: "GET" });
    const body = (await response.json()) as ApiResponse<DenylistEntry[]>;
    return body.data;
  }

  /** 指定ドメインの拒否リストエントリを取得 */
  async getDenylistEntry(profileId: string, domain: string): Promise<DenylistEntry> {
    const url = `${this.baseUrl}/profiles/${profileId}/denylist/${encodeURIComponent(domain)}`;
    const response = await this.requestWithRetry(url, { method: "GET" }, domain);
    const body = (await response.json()) as ApiResponse<DenylistEntry>;
    return body.data;
  }

  /** 指定ドメインのactive状態を更新 */
  async updateDenylistEntry(domain: string, active: boolean): Promise<void>;
  async updateDenylistEntry(profileId: string, domain: string, active: boolean): Promise<void>;
  async updateDenylistEntry(
    profileIdOrDomain: string,
    domainOrActive: string | boolean,
    active?: boolean
  ): Promise<void> {
    let resolvedProfileId: string;
    let resolvedDomain: string;
    let resolvedActive: boolean;

    if (typeof domainOrActive === "boolean") {
      // 2-arg form: updateDenylistEntry(domain, active)
      resolvedProfileId = this.profileId;
      resolvedDomain = profileIdOrDomain;
      resolvedActive = domainOrActive;
    } else {
      // 3-arg form: updateDenylistEntry(profileId, domain, active)
      resolvedProfileId = profileIdOrDomain;
      resolvedDomain = domainOrActive;
      resolvedActive = active!;
    }

    const url = `${this.baseUrl}/profiles/${resolvedProfileId}/denylist/${encodeURIComponent(resolvedDomain)}`;
    await this.requestWithRetry(
      url,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: resolvedActive }),
      },
      resolvedDomain
    );
  }

  /**
   * リトライ付きリクエスト実行
   * - ネットワークエラー・5xx: エクスポネンシャルバックオフでリトライ
   * - 401: AuthenticationError（即時中断）
   * - 404: DomainNotFoundError（処理継続）
   * - 429: Retry-Afterヘッダー参照でリトライ
   */
  private async requestWithRetry(
    url: string,
    init: RequestInit,
    domain?: string
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "X-Api-Key": this.apiKey,
      ...(init.headers as Record<string, string> | undefined),
    };

    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.retryConfig.maxRetries; attempt++) {
      let response: Response;

      try {
        response = await fetch(url, { ...init, headers });
      } catch (error) {
        // ネットワークエラー → リトライ
        lastError = error instanceof Error ? error : new Error(String(error));
        if (attempt < this.retryConfig.maxRetries) {
          await this.delay(this.calculateDelay(attempt));
          continue;
        }
        throw new Error(
          `[ERROR] ネットワークエラーが発生しました（${this.retryConfig.maxRetries}回リトライ後）。\n        Detail: ${lastError.message}`
        );
      }

      if (response.ok) {
        return response;
      }

      const status = response.status;

      // 401: 認証エラー → 即時中断（リトライしない）
      if (status === 401) {
        const responseText = await response.text();
        throw new AuthenticationError(
          `認証に失敗しました。NEXTDNS_API_KEYを確認してください。Status: ${status} Response: ${responseText}`
        );
      }

      // 404: ドメイン未存在 → 即時throw（リトライしない）
      if (status === 404) {
        const responseText = await response.text();
        throw new DomainNotFoundError(
          domain ?? "unknown",
          `プロファイルまたはドメインが見つかりません。Status: ${status} Response: ${responseText}`
        );
      }

      // 429: レートリミット → Retry-After参照でリトライ
      if (status === 429) {
        if (attempt < this.retryConfig.maxRetries) {
          const retryAfterDelay = this.parseRetryAfter(response);
          await this.delay(retryAfterDelay ?? this.calculateDelay(attempt));
          continue;
        }
        const responseText = await response.text();
        throw new Error(
          `[ERROR] レートリミットに達しました（${this.retryConfig.maxRetries}回リトライ後）。\n        Status: ${status}\n        Response: ${responseText}`
        );
      }

      // 5xx: サーバーエラー → リトライ
      if (status >= 500) {
        lastError = new Error(`Server error: ${status}`);
        if (attempt < this.retryConfig.maxRetries) {
          await this.delay(this.calculateDelay(attempt));
          continue;
        }
        const responseText = await response.text();
        throw new Error(
          `[ERROR] サーバーエラーが発生しました（${this.retryConfig.maxRetries}回リトライ後）。\n        Status: ${status}\n        Response: ${responseText}`
        );
      }

      // その他のクライアントエラー → リトライしない
      const responseText = await response.text();
      throw new Error(
        `[ERROR] APIエラーが発生しました。\n        Status: ${status}\n        Response: ${responseText}`
      );
    }

    // ここには通常到達しないが、型安全のため
    throw lastError ?? new Error("Unexpected retry loop exit");
  }

  /**
   * エクスポネンシャルバックオフの遅延時間を計算
   * delay = min(baseDelay * 2^attempt, maxDelay) + jitter(0-500ms)
   */
  private calculateDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      this.retryConfig.baseDelayMs * Math.pow(2, attempt),
      this.retryConfig.maxDelayMs
    );
    const jitter = Math.random() * 500;
    return exponentialDelay + jitter;
  }

  /** Retry-Afterヘッダーからディレイ（ms）を解析 */
  private parseRetryAfter(response: Response): number | undefined {
    const retryAfter = response.headers.get("Retry-After");
    if (!retryAfter) {
      return undefined;
    }
    const seconds = Number(retryAfter);
    if (!Number.isNaN(seconds) && seconds > 0) {
      return seconds * 1000;
    }
    return undefined;
  }

  /** 指定ミリ秒待機 */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
