export interface Logger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

const SENSITIVE_KEYS = /key|secret|token|password|credential|authorization/i;

function maskSensitiveValues(
  context: Record<string, unknown>
): Record<string, unknown> {
  const masked: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(context)) {
    if (SENSITIVE_KEYS.test(key)) {
      masked[key] = '***';
    } else if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value)
    ) {
      masked[key] = maskSensitiveValues(value as Record<string, unknown>);
    } else {
      masked[key] = value;
    }
  }
  return masked;
}

function formatLog(
  level: 'info' | 'warn' | 'error',
  message: string,
  context?: Record<string, unknown>
): string {
  const entry: Record<string, unknown> = {
    level,
    message,
    timestamp: new Date().toISOString(),
  };

  if (context) {
    const masked = maskSensitiveValues(context);
    Object.assign(entry, masked);
  }

  return JSON.stringify(entry);
}

export function createLogger(): Logger {
  return {
    info(message: string, context?: Record<string, unknown>): void {
      console.log(formatLog('info', message, context));
    },
    warn(message: string, context?: Record<string, unknown>): void {
      console.warn(formatLog('warn', message, context));
    },
    error(message: string, context?: Record<string, unknown>): void {
      console.error(formatLog('error', message, context));
    },
  };
}
