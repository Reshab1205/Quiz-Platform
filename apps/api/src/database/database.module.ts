import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

export function redactMongoUri(uri: string): string {
  return uri.replace(/\/\/[^@]+@/, '//***@');
}

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const uri = config.get<string>('MONGODB_URI', '');
        const dbName = config.get<string>('MONGODB_DB_NAME', 'quizmaster');
        const logger = new Logger('DatabaseModule');
        return {
          uri,
          dbName,
          autoIndex: true,
          serverSelectionTimeoutMS: 10000,
          connectionFactory: (connection) => {
            connection.on('error', (err: Error) => {
              const safeMsg = (err?.message || '').replace(
                /mongodb(\+srv)?:\/\/[^@]+@/gi,
                'mongodb$1://***@',
              );
              logger.error(
                `MongoDB connection error (${redactMongoUri(uri)}): ${err.name}: ${safeMsg}`,
              );
            });
            return connection;
          },
        };
      },
    }),
  ],
  exports: [MongooseModule],
})
export class DatabaseModule {}
