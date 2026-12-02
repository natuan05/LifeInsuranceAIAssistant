import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConversationsModule } from '../conversations/conversations.module';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TicketsModule } from '../tickets/tickets.module';
import { OutboxDispatcherService } from './services/outbox-dispatcher.service';

@Module({
  imports: [DatabaseModule, ConversationsModule, TicketsModule, NotificationsModule],
  providers: [OutboxDispatcherService],
})
class OutboxWorkerModule {}

async function main() {
  process.env.OUTBOX_MODE = 'worker';
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL is required for outbox-worker.');
  const app = await NestFactory.createApplicationContext(OutboxWorkerModule, { logger: ['error', 'warn'] });
  app.enableShutdownHooks();
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Outbox worker failed.');
  process.exitCode = 1;
});
