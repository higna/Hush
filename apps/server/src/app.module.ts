import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthModule } from './auth/auth.module.js';
import { RoomsModule } from './rooms/rooms.module.js';
import { ChatModule } from './chat/chat.module.js';
import { SuspectsModule } from './suspects/suspects.module.js';
import { RoundsModule } from './rounds/rounds.module.js';
import { HealthModule } from './health/health.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env'),
        resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env.example'),
      ],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: config.get<string>('DB_MIGRATIONS_RUN') === 'true',
        migrationsTableName: 'migrations',
        migrations: [resolve(dirname(fileURLToPath(import.meta.url)), 'migrations/*{.js,.ts}')],
        retryAttempts: 5,
        retryDelay: 3000,
      }),
    }),
    AuthModule,
    RoomsModule,
    ChatModule,
    SuspectsModule,
    RoundsModule,
    HealthModule,
    NotificationsModule,
  ],
})
export class AppModule {}
