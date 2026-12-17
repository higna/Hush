import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { RoomEntity } from '../rooms/room.entity.js';
import { RoomPlayerEntity } from '../rooms/room-player.entity.js';
import { RoundsController } from './rounds.controller.js';
import { RoundsService } from './rounds.service.js';
import { GameRoundEntity } from './game-round.entity.js';
import { RoundVoteEntity } from './round-vote.entity.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ChatModule } from '../chat/chat.module.js';
@Module({imports:[TypeOrmModule.forFeature([RoomEntity,RoomPlayerEntity,GameRoundEntity,RoundVoteEntity]),AuthModule,RoomsModule,NotificationsModule,ChatModule],controllers:[RoundsController],providers:[RoundsService]})
export class RoundsModule{}
