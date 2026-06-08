export interface NextDnsClientConfig {
  apiKey: string;
  profileId: string;
  baseUrl?: string;
}

export interface DenylistEntry {
  id: string;
  active: boolean;
}

interface ApiResponse<T> {
  data: T;
  errors?: Array<{ code: string; detail: string }>;
}

const DEFAULT_BASE_URL = "https://api.nextdns.io";

export class NextDnsClient {
  private readonly apiKey: string;
  private readonly profileId: string;
  private readonly baseUrl: string;

  constructor(config: NextDnsClientConfig) {
    this.apiKey = config.apiKey;
    this.profileId = config.profileId;
    this.baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  }

  /** 拒否リスト一覧を取得 */
  async getDenylist(): Promise<DenylistEntry[]> {
    const url = `${this.baseUrl}/profiles/${this.profileId}/denylist`;
    const response = await this.request(url, { method: "GET" });
    const body = (await response.json()) as ApiResponse<DenylistEntry[]>;
    return body.data;
  }

  /** 指定ドメインのactive状態を更新 */
  async updateDenylistEntry(domain: string, active: boolean): Promise<void> {
    const url = `${this.baseUrl}/profiles/${this.profileId}/denylist/${encodeURIComponent(domain)}`;
    await this.request(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const headers: Record<string, string> = {
      "X-Api-Key": this.apiKey,
      ...(init.headers as Record<string, string> | undefined),
    };

    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      throw new Error(
        `[ERROR] ネットワークエラーが発生しました。\n        Detail: ${message}`
      );
    }

    if (!response.ok) {
      const responseText = await response.text();
      this.handleErrorResponse(response.status, responseText);
    }

    return response;
  }

  private handleErrorResponse(status: number, responseText: string): never {
    switch (status) {
      case 401:
        throw new Error(
          `[ERROR] 認証に失敗しました。NEXTDNS_API_KEYを確認してください。\n        Status: ${status}\n        Response: ${responseText}`
        );
      case 404:
        throw new Error(
          `[ERROR] プロファイルまたはドメインが見つかりません。NEXTDNS_PROFILE_IDを確認してください。\n        Status: ${status}\n        Response: ${responseText}`
        );
      default:
        throw new Error(
          `[ERROR] APIエラーが発生しました。\n        Status: ${status}\n        Response: ${responseText}`
        );
    }
  }
}
