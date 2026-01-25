import pino from 'pino'

const isProduction = process.env.NODE_ENV === 'production'

// Create base logger
export const logger = pino({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  ...(isProduction
    ? {
        // Production: JSON format for log aggregation
        formatters: {
          level: (label) => ({ level: label }),
        },
      }
    : {
        // Development: Pretty print
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            ignore: 'pid,hostname',
            translateTime: 'HH:MM:ss',
          },
        },
      }),
})

// Create child loggers for different modules
export const createLogger = (module: string) => {
  return logger.child({ module })
}

// Pre-configured loggers for common modules
export const apiLogger = createLogger('api')
export const dbLogger = createLogger('database')
export const authLogger = createLogger('auth')
export const aiLogger = createLogger('ai')
export const videoLogger = createLogger('video')

// Utility for logging API requests
export function logApiRequest(
  logger: pino.Logger,
  method: string,
  path: string,
  userId?: string,
  extra?: Record<string, unknown>
) {
  logger.info({
    type: 'api_request',
    method,
    path,
    userId,
    ...extra,
  })
}

// Utility for logging API errors
export function logApiError(
  logger: pino.Logger,
  error: unknown,
  context: Record<string, unknown> = {}
) {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined

  logger.error({
    type: 'api_error',
    error: errorMessage,
    stack: errorStack,
    ...context,
  })
}

// Utility for logging external API calls
export function logExternalApi(
  logger: pino.Logger,
  service: string,
  operation: string,
  durationMs: number,
  success: boolean,
  extra?: Record<string, unknown>
) {
  const level = success ? 'info' : 'error'
  logger[level]({
    type: 'external_api',
    service,
    operation,
    durationMs,
    success,
    ...extra,
  })
}
