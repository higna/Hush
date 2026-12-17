import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatMessageEntity } from './chat-message.entity.js';
import { RoomEntity } from '../rooms/room.entity.js';
import { RoomPlayerEntity } from '../rooms/room-player.entity.js';
import { RoomEventsService } from '../rooms/room-events.service.js';
import { GameRoundEntity } from '../rounds/game-round.entity.js';
import { BotReplyService } from './bot-reply.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const categoryNames: Record<string, string> = {
  classic: 'Classic', everyday: 'Everyday', naija: 'Naija', adventure: 'Adventure',
  food: 'Food & Drinks', animals: 'Animals', movies: 'Movies & Shows',
  professions: 'Professions', sports: 'Sports', objects: 'Objects',
};

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @InjectRepository(ChatMessageEntity) private readonly messages: Repository<ChatMessageEntity>,
    @InjectRepository(RoomEntity) private readonly rooms: Repository<RoomEntity>,
    @InjectRepository(RoomPlayerEntity) private readonly players: Repository<RoomPlayerEntity>,
    @InjectRepository(GameRoundEntity) private readonly rounds: Repository<GameRoundEntity>,
    private readonly events: RoomEventsService,
    private readonly botReplies: BotReplyService,
    private readonly notifications: NotificationsService,
  ) { }

  private async access(code: string, userId: string) {
    const room = await this.rooms.findOne({ where: { code: code.toUpperCase() } });
    if (!room) throw new NotFoundException('Room code was not found.');
    if (!await this.players.exist({ where: { roomId: room.id, userId } })) {
      throw new ForbiddenException('Join this room to view its chat.');
    }
    return room;
  }

  async list(code: string, userId: string) {
    const room = await this.access(code, userId);
    const messages = await this.messages.find({
      where: { roomId: room.id },
      relations: { sender: true, taggedUser: true },
      order: { createdAt: 'ASC' },
      take: 100,
    });
    return messages.map((message) => ({
      id: message.id,
      fromId: message.senderUserId,
      from: message.sender.fullName,
      toId: message.taggedUserId,
      to: message.taggedUser?.fullName || null,
      text: message.text,
      at: message.createdAt,
    }));
  }

  async send(code: string, userId: string, text: string, taggedUserId?: string) {
    const room = await this.access(code, userId);
    if (room.phase !== 'discussion') throw new ForbiddenException('Chat is open during the discussion phase.');
    const clean = text.trim().slice(0, 500);
    if (!clean) return this.list(code, userId);

    let taggedPlayer: RoomPlayerEntity | null = null;
    if (taggedUserId) {
      taggedPlayer = await this.players.findOne({
        where: { roomId: room.id, userId: taggedUserId },
        relations: { user: true },
      });
      if (!taggedPlayer) throw new NotFoundException('Tagged player is not in this room.');
    }

    await this.messages.save(this.messages.create({
      roomId: room.id,
      senderUserId: userId,
      taggedUserId: taggedUserId || null,
      text: clean,
    }));
    this.events.publish(room.code);

    if (taggedPlayer && !taggedPlayer.isBot && taggedPlayer.userId !== userId) {
      void this.notifications.notifyUsers(
        [taggedPlayer.userId],
        { title: 'You were tagged in Hush', body: 'Open the room to see the discussion.', url: `/room/${room.code}`, tag: `hush-${room.code}-mention` },
      );
    }

    if (taggedPlayer?.isBot) {
      void this.replyToBot(room, userId, taggedPlayer, clean).catch((error: unknown) => {
        this.logger.warn(`Could not reply as room bot: ${error instanceof Error ? error.message : 'unknown error'}`);
      });
    }
    return this.list(code, userId);
  }

  private async replyToBot(room: RoomEntity, senderUserId: string, bot: RoomPlayerEntity, incomingText: string) {
    const round = await this.rounds.findOne({ where: { roomId: room.id, missionNumber: room.missionNumber } });
    if (!round || round.phase !== 'discussion') return;

    const sender = await this.players.findOne({
      where: { roomId: room.id, userId: senderUserId },
      relations: { user: true },
    });
    if (!sender) return;

    const recent = await this.messages.find({
      where: { roomId: room.id },
      relations: { sender: true, taggedUser: true },
      order: { createdAt: 'DESC' },
      take: 10,
    });
    const context = recent.reverse().map((message) => {
      const recipient = message.taggedUser ? ` to @${message.taggedUser.fullName}` : '';
      return `${message.sender.fullName}${recipient}: ${message.text}`;
    });
    const isSpy = round.spyUserIds.includes(bot.userId);
    const response = await this.botReplies.reply(senderUserId, {
      botName: bot.user.fullName,
      playerName: sender.user.fullName,
      message: incomingText,
      context,
      isSpy,
      secretWord: isSpy ? undefined : round.secretWord,
      category: categoryNames[round.categoryId] || round.categoryId,
    });

    const currentRoom = await this.rooms.findOne({ where: { id: room.id } });
    const currentRound = await this.rounds.findOne({ where: { roomId: room.id, missionNumber: room.missionNumber } });
    if (currentRoom?.phase !== 'discussion' || currentRound?.phase !== 'discussion') return;
    if (!await this.players.exist({ where: { roomId: room.id, userId: bot.userId, isBot: true } })) return;

    await this.messages.save(this.messages.create({
      roomId: room.id,
      senderUserId: bot.userId,
      taggedUserId: senderUserId,
      text: response,
    }));
    this.events.publish(room.code);
  }
}
