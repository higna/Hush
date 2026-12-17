import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { RoomEntity } from '../rooms/room.entity.js';
import { RoomPlayerEntity } from '../rooms/room-player.entity.js';
import { ChatMessageEntity } from './chat-message.entity.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { GameRoundEntity } from '../rounds/game-round.entity.js';
import { BotReplyController } from './bot-reply.controller.js';
import { BotReplyService } from './bot-reply.service.js';
import { GroqService } from './groq.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([ChatMessageEntity, RoomEntity, RoomPlayerEntity, GameRoundEntity]), AuthModule, RoomsModule, NotificationsModule],
  controllers: [ChatController, BotReplyController],
  providers: [ChatService, BotReplyService, GroqService],
  exports: [BotReplyService],
})
export class ChatModule {}
