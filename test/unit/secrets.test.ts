import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getCredentials, getApiKey, resetCache } from '../../src/secrets.js';

const sendMock = vi.fn();

vi.mock('@aws-sdk/client-secrets-manager', () => ({
  SecretsManagerClient: vi.fn(() => ({ send: sendMock })),
  GetSecretValueCommand: vi.fn((input: { SecretId: string }) => input),
}));

describe('secrets', () => {
  beforeEach(() => {
    resetCache();
    sendMock.mockReset();
  });

  describe('getCredentials', () => {
    it('should fetch credentials from Secrets Manager', async () => {
      sendMock.mockResolvedValueOnce({
        SecretString: JSON.stringify({ apiKey: 'test-api-key', profileId: 'profile-123' }),
      });

      const result = await getCredentials('my-secret-id');

      expect(result).toEqual({ apiKey: 'test-api-key', profileId: 'profile-123' });
      expect(sendMock).toHaveBeenCalledTimes(1);
    });

    it('should cache credentials on subsequent calls', async () => {
      sendMock.mockResolvedValueOnce({
        SecretString: JSON.stringify({ apiKey: 'cached-key', profileId: 'cached-profile' }),
      });

      const first = await getCredentials('my-secret-id');
      const second = await getCredentials('my-secret-id');

      expect(first).toEqual(second);
      expect(sendMock).toHaveBeenCalledTimes(1);
    });

    it('should throw if SecretString is empty', async () => {
      sendMock.mockResolvedValueOnce({ SecretString: undefined });

      await expect(getCredentials('bad-secret')).rejects.toThrow(
        'Secret bad-secret has no string value'
      );
    });

    it('should throw if apiKey is missing', async () => {
      sendMock.mockResolvedValueOnce({
        SecretString: JSON.stringify({ profileId: 'profile-123' }),
      });

      await expect(getCredentials('bad-secret')).rejects.toThrow(
        'missing a valid "apiKey" field'
      );
    });

    it('should throw if profileId is missing', async () => {
      sendMock.mockResolvedValueOnce({
        SecretString: JSON.stringify({ apiKey: 'test-key' }),
      });

      await expect(getCredentials('bad-secret')).rejects.toThrow(
        'missing a valid "profileId" field'
      );
    });

    it('should re-fetch after resetCache is called', async () => {
      sendMock
        .mockResolvedValueOnce({
          SecretString: JSON.stringify({ apiKey: 'k1', profileId: 'p1' }),
        })
        .mockResolvedValueOnce({
          SecretString: JSON.stringify({ apiKey: 'k2', profileId: 'p2' }),
        });

      const first = await getCredentials('my-secret');
      expect(first.apiKey).toBe('k1');

      resetCache();

      const second = await getCredentials('my-secret');
      expect(second.apiKey).toBe('k2');
      expect(sendMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('getApiKey (backward compat)', () => {
    it('should return only the apiKey', async () => {
      sendMock.mockResolvedValueOnce({
        SecretString: JSON.stringify({ apiKey: 'my-api-key', profileId: 'my-profile' }),
      });

      const result = await getApiKey('my-secret-id');
      expect(result).toBe('my-api-key');
    });
  });
});
