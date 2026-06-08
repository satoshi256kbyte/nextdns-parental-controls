import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  NextDnsClient,
  AuthenticationError,
  DomainNotFoundError,
} from '../../src/nextdns-client.js';

const TEST_RETRY_CONFIG = { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 100 };

function createClient(overrides?: { apiKey?: string; profileId?: string }) {
  return new NextDnsClient({
    apiKey: overrides?.apiKey ?? 'test-api-key',
    profileId: overrides?.profileId ?? 'profile-123',
    baseUrl: 'https://api.nextdns.io',
    retryConfig: TEST_RETRY_CONFIG,
  });
}

function jsonResponse(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function textResponse(body: string, status: number, headers?: Record<string, string>): Response {
  return new Response(body, { status, headers });
}

describe('NextDnsClient', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('successful requests', () => {
    it('GET request returns denylist entry', async () => {
      const entry = { id: 'example.com', active: true };
      fetchMock.mockResolvedValueOnce(jsonResponse(entry));

      const client = createClient();
      const result = await client.getDenylistEntry('profile-123', 'example.com');

      expect(result).toEqual(entry);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.nextdns.io/profiles/profile-123/denylist/example.com');
      expect(init.method).toBe('GET');
      expect(init.headers['X-Api-Key']).toBe('test-api-key');
    });

    it('PATCH request updates entry', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(null));

      const client = createClient();
      await client.updateDenylistEntry('profile-123', 'example.com', true);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.nextdns.io/profiles/profile-123/denylist/example.com');
      expect(init.method).toBe('PATCH');
      expect(JSON.parse(init.body)).toEqual({ active: true });
    });
  });

  describe('network error retries', () => {
    it('retries up to maxRetries then throws on network error', async () => {
      vi.useRealTimers();
      fetchMock.mockRejectedValue(new Error('Network failure'));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow('ネットワークエラーが発生しました');
      // 1 initial + 3 retries = 4 total calls
      expect(fetchMock).toHaveBeenCalledTimes(TEST_RETRY_CONFIG.maxRetries + 1);
    });
  });

  describe('5xx server error retries', () => {
    it('retries up to maxRetries then throws on 5xx', async () => {
      vi.useRealTimers();
      fetchMock.mockResolvedValue(textResponse('Internal Server Error', 503));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow('サーバーエラーが発生しました');
      expect(fetchMock).toHaveBeenCalledTimes(TEST_RETRY_CONFIG.maxRetries + 1);
    });
  });

  describe('401 authentication error', () => {
    it('immediately throws AuthenticationError without retries', async () => {
      fetchMock.mockResolvedValueOnce(textResponse('Unauthorized', 401));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow(AuthenticationError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('error message includes status info', async () => {
      fetchMock.mockResolvedValueOnce(textResponse('Invalid API key', 401));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow('認証に失敗しました');
    });
  });

  describe('404 domain not found', () => {
    it('immediately throws DomainNotFoundError without retries', async () => {
      fetchMock.mockResolvedValueOnce(textResponse('Not Found', 404));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'unknown.com')
      ).rejects.toThrow(DomainNotFoundError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('error includes domain name', async () => {
      fetchMock.mockResolvedValueOnce(textResponse('Not Found', 404));

      const client = createClient();

      try {
        await client.getDenylistEntry('profile-123', 'missing.com');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(DomainNotFoundError);
        expect((error as DomainNotFoundError).domain).toBe('missing.com');
      }
    });
  });

  describe('429 rate limit with Retry-After', () => {
    it('retries using Retry-After header delay', async () => {
      vi.useRealTimers();
      fetchMock
        .mockResolvedValueOnce(textResponse('Rate limited', 429, { 'Retry-After': '1' }))
        .mockResolvedValueOnce(jsonResponse({ id: 'example.com', active: true }));

      const client = createClient();
      const result = await client.getDenylistEntry('profile-123', 'example.com');

      expect(result).toEqual({ id: 'example.com', active: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('throws after maxRetries on persistent 429', async () => {
      vi.useRealTimers();
      fetchMock.mockResolvedValue(textResponse('Rate limited', 429, { 'Retry-After': '0' }));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow('レートリミットに達しました');
      expect(fetchMock).toHaveBeenCalledTimes(TEST_RETRY_CONFIG.maxRetries + 1);
    });
  });

  describe('exponential backoff', () => {
    it('increases delay between retries (verified by call count)', async () => {
      vi.useRealTimers();
      vi.spyOn(Math, 'random').mockReturnValue(0);

      fetchMock
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockRejectedValueOnce(new Error('fail 3'))
        .mockResolvedValueOnce(jsonResponse({ id: 'example.com', active: true }));

      const client = createClient();
      const result = await client.getDenylistEntry('profile-123', 'example.com');

      expect(result).toEqual({ id: 'example.com', active: true });
      // 3 failures + 1 success = 4 total calls
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('caps delay at maxDelayMs (verified by call count)', async () => {
      vi.useRealTimers();
      vi.spyOn(Math, 'random').mockReturnValue(0);

      // Use a config where baseDelay is large enough to exceed maxDelay quickly
      const client = new NextDnsClient({
        apiKey: 'test-key',
        profileId: 'profile-123',
        baseUrl: 'https://api.nextdns.io',
        retryConfig: { maxRetries: 3, baseDelayMs: 80, maxDelayMs: 100 },
      });

      fetchMock
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValueOnce(jsonResponse({ id: 'test.com', active: false }));

      const result = await client.getDenylistEntry('profile-123', 'test.com');

      expect(result).toEqual({ id: 'test.com', active: false });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('verifies exponential delay formula', () => {
      // Verify the delay formula: min(baseDelay * 2^attempt, maxDelay) + jitter
      vi.spyOn(Math, 'random').mockReturnValue(0);

      const client = createClient();
      // Access private method via prototype for verification
      const calculateDelay = (client as unknown as { calculateDelay: (attempt: number) => number }).calculateDelay.bind(client);

      // With baseDelayMs=10, maxDelayMs=100:
      // attempt 0: min(10 * 2^0, 100) + 0 = 10
      expect(calculateDelay(0)).toBe(10);
      // attempt 1: min(10 * 2^1, 100) + 0 = 20
      expect(calculateDelay(1)).toBe(20);
      // attempt 2: min(10 * 2^2, 100) + 0 = 40
      expect(calculateDelay(2)).toBe(40);
      // attempt 3: min(10 * 2^3, 100) + 0 = 80
      expect(calculateDelay(3)).toBe(80);
      // attempt 4: min(10 * 2^4, 100) + 0 = 100 (capped)
      expect(calculateDelay(4)).toBe(100);
    });
  });

  describe('error messages', () => {
    it('includes retry count in network error message', async () => {
      vi.useRealTimers();
      fetchMock.mockRejectedValue(new Error('connection reset'));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow(`${TEST_RETRY_CONFIG.maxRetries}回リトライ後`);
    });

    it('includes original error detail in network error message', async () => {
      vi.useRealTimers();
      fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));

      const client = createClient();

      await expect(
        client.getDenylistEntry('profile-123', 'example.com')
      ).rejects.toThrow('ECONNREFUSED');
    });
  });
});
