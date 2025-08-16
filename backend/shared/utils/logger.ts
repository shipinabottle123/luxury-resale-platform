import winston from 'winston';

const logFormat = winston.format.printf(({ timestamp, level, message, service, ...metadata }) => {
  let msg = `${timestamp} [${service}] [${level}]: ${message}`;
  if (Object.keys(metadata).length > 0) {
    msg += ` ${JSON.stringify(metadata)}`;
  }
  return msg;
});

export const createLogger = (service: string) => {
  return winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    defaultMeta: { service },
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.splat(),
      winston.format.json()
    ),
    transports: [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          logFormat
        ),
      }),
      ...(process.env.NODE_ENV === 'production'
        ? [
            new winston.transports.File({
              filename: `logs/${service}-error.log`,
              level: 'error',
            }),
            new winston.transports.File({
              filename: `logs/${service}-combined.log`,
            }),
          ]
        : []),
    ],
  });
};