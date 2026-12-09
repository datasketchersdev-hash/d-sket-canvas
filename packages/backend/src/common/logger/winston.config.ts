import { WinstonModuleOptions, utilities as nestWinstonModuleUtilities } from 'nest-winston';
import * as winston from 'winston';

export const createWinstonConfig = (nodeEnv: string, logLevel: string): WinstonModuleOptions => {
  const isProduction = nodeEnv === 'production';

  const transports: winston.transport[] = [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.ms(),
        isProduction
          ? winston.format.json()
          : nestWinstonModuleUtilities.format.nestLike('D-Sket Canvas', {
              colors: true,
              prettyPrint: true,
            }),
      ),
    }),
  ];

  // Add file transport for production
  // #755: maxsize (20 MB) + maxFiles (14 days) prevent unbounded disk usage
  if (isProduction) {
    transports.push(
      new winston.transports.File({
        filename: 'logs/error.log',
        level: 'error',
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
        maxsize: 20 * 1024 * 1024, // 20 MB per file
        maxFiles: 14, // keep last 14 rotated files (~14 days of errors)
        tailable: true,
      }),
      new winston.transports.File({
        filename: 'logs/combined.log',
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
        maxsize: 20 * 1024 * 1024, // 20 MB per file
        maxFiles: 7, // keep last 7 rotated files
        tailable: true,
      }),
    );
  }

  return {
    level: logLevel,
    transports,
    exceptionHandlers: [
      new winston.transports.Console({
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
      }),
    ],
    rejectionHandlers: [
      new winston.transports.Console({
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
      }),
    ],
  };
};
