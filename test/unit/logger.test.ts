import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createLogger } from '../../src/logger';

describe('logger', () => {
  let consoleSpy: {
    log: ReturnType<typeof vi.spyOn>;
    warn: ReturnType<typeof vi.spyOn>;
    error: ReturnType<typeof vi.spyOn>;
  };

  beforeEach(() => {
    consoleSpy = {
      log: vi.spyOn(console, 'log').mockImplementation(() => {}),
      warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
      error: vi.spyOn(console, 'error').mockImplementation(() => {}),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('structured JSON output', () => {
    it('should output JSON with level, message, and timestamp', () => {
      const logger = createLogger();
      logger.info('test message');

      expect(consoleSpy.log).toHaveBeenCalledTimes(1);
      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.level).toBe('info');
      expect(output.message).toBe('test message');
      expect(output.timestamp).toBeDefined();
    });

    it('should output ISO 8601 timestamp', () => {
      const logger = createLogger();
      logger.info('test');

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      const parsed = new Date(output.timestamp);
      expect(parsed.toISOString()).toBe(output.timestamp);
    });

    it('should include context fields in the log entry', () => {
      const logger = createLogger();
      logger.info('domain updated', { domain: 'example.com', active: true });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.domain).toBe('example.com');
      expect(output.active).toBe(true);
    });
  });

  describe('log levels', () => {
    it('should use console.log for info level', () => {
      const logger = createLogger();
      logger.info('info message');

      expect(consoleSpy.log).toHaveBeenCalledTimes(1);
      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.level).toBe('info');
    });

    it('should use console.warn for warn level', () => {
      const logger = createLogger();
      logger.warn('warn message');

      expect(consoleSpy.warn).toHaveBeenCalledTimes(1);
      const output = JSON.parse(consoleSpy.warn.mock.calls[0][0] as string);
      expect(output.level).toBe('warn');
    });

    it('should use console.error for error level', () => {
      const logger = createLogger();
      logger.error('error message');

      expect(consoleSpy.error).toHaveBeenCalledTimes(1);
      const output = JSON.parse(consoleSpy.error.mock.calls[0][0] as string);
      expect(output.level).toBe('error');
    });
  });

  describe('secret masking', () => {
    it('should mask values for keys containing "key"', () => {
      const logger = createLogger();
      logger.info('api call', { apiKey: 'super-secret-123' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.apiKey).toBe('***');
    });

    it('should mask values for keys containing "secret"', () => {
      const logger = createLogger();
      logger.info('config', { secretValue: 'hidden' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.secretValue).toBe('***');
    });

    it('should mask values for keys containing "token"', () => {
      const logger = createLogger();
      logger.info('auth', { accessToken: 'tok_abc123' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.accessToken).toBe('***');
    });

    it('should mask values for keys containing "password"', () => {
      const logger = createLogger();
      logger.info('login', { password: 'p@ss' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.password).toBe('***');
    });

    it('should mask values for keys containing "credential"', () => {
      const logger = createLogger();
      logger.info('auth', { credential: 'cred-xyz' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.credential).toBe('***');
    });

    it('should mask values for keys containing "authorization"', () => {
      const logger = createLogger();
      logger.info('headers', { authorization: 'Bearer abc' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.authorization).toBe('***');
    });

    it('should be case-insensitive for sensitive key detection', () => {
      const logger = createLogger();
      logger.info('mixed case', { API_KEY: 'secret', SecretId: 'hidden' });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.API_KEY).toBe('***');
      expect(output.SecretId).toBe('***');
    });

    it('should mask nested object sensitive values', () => {
      const logger = createLogger();
      logger.info('nested', {
        config: { apiKey: 'secret-key', endpoint: 'https://api.example.com' },
      });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.config.apiKey).toBe('***');
      expect(output.config.endpoint).toBe('https://api.example.com');
    });

    it('should not mask non-sensitive keys', () => {
      const logger = createLogger();
      logger.info('safe', { domain: 'example.com', active: true, count: 5 });

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.domain).toBe('example.com');
      expect(output.active).toBe(true);
      expect(output.count).toBe(5);
    });
  });

  describe('no context', () => {
    it('should output valid JSON even without context', () => {
      const logger = createLogger();
      logger.info('simple message');

      const output = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);
      expect(output.level).toBe('info');
      expect(output.message).toBe('simple message');
      expect(output.timestamp).toBeDefined();
      expect(Object.keys(output)).toHaveLength(3);
    });
  });
});
