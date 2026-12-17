import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomInt, randomUUID } from 'node:crypto'
import { DataSource, EntityManager, Repository } from 'typeorm'
import { UserEntity } from '../auth/user.entity.js'
import { HostElectionVoteEntity } from './host-election-vote.entity.js'
import { RoomPlayerEntity } from './room-player.entity.js'
import { RoomEntity } from './room.entity.js'
import { RoomEventsService } from './room-events.service.js'

const validCategories = new Set(['classic','everyday','naija','adventure','food','animals','movies','professions','sports','objects'])

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(RoomEntity) private readonly rooms: Repository<RoomEntity>,
    @InjectRepository(RoomPlayerEntity) private readonly players: Repository<RoomPlayerEntity>,
    @InjectRepository(HostElectionVoteEntity) private readonly electionVotes: Repository<HostElectionVoteEntity>,
    private readonly dataSource: DataSource,
    private readonly events: RoomEventsService,
  ) {}

  async create(user: UserEntity, mode: 'online' | 'local' = 'online') {
    let code = ''
    for (let attempt = 0; attempt < 8; attempt++) {
      code = randomInt(0, 36 ** 6).toString(36).toUpperCase().padStart(6, '0')
      if (!await this.rooms.exist({ where: { code } })) break
      code = ''
    }
    if (!code) throw new ConflictException('Could not reserve a room code. Try again.')
    await this.dataSource.transaction(async manager => {
      const room = await manager.save(RoomEntity, manager.create(RoomEntity, { code, hostUserId: user.id, mode }))
      await manager.save(RoomPlayerEntity, manager.create(RoomPlayerEntity, { roomId: room.id, userId: user.id }))
    })
    return this.getByCode(code)
  }

  async join(code: string, user: UserEntity) {
    const room = await this.findRoom(code)
    const existing = await this.players.findOne({ where: { roomId: room.id, userId: user.id } })
    if (existing) {
      existing.online = true
      await this.players.save(existing)
      await this.ensureDefaultBotForTwoHumans(room.id)
      this.events.publish(room.code)
      return this.getByCode(room.code)
    }
    if (room.phase !== 'lobby') throw new ConflictException('This game has already started.')
    if (await this.players.count({ where: { roomId: room.id } }) >= 15) throw new ConflictException('This room is full.')
    await this.players.save(this.players.create({ roomId: room.id, userId: user.id }))
    await this.ensureDefaultBotForTwoHumans(room.id)
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async getByCode(code: string, userId?: string) {
    const room = await this.findRoom(code)
    if (userId && !await this.players.exist({ where: { roomId: room.id, userId } })) throw new ConflictException('Join this room to view it.')
    const members = await this.players.find({ where: { roomId: room.id }, relations: { user: true }, order: { joinedAt: 'ASC' } })
    return {
      id: room.id, code: room.code, hostUserId: room.hostUserId, hostElectionOpen: room.hostElectionOpen, mode: room.mode,
      categoryIds: room.categoryIds?.length ? room.categoryIds : ['classic'], spyCount: room.spyCount, botCount: room.botCount || 0,
      discussionDurationSeconds: room.discussionDurationSeconds, discussionEndsAt: room.discussionEndsAt,
      phase: room.phase, missionNumber: room.missionNumber,
      players: members.map(member => ({ id: member.userId, name: member.user.fullName, avatarUrl: member.user.avatarUrl, score: member.score, online: member.online, isBot: member.isBot })),
    }
  }

  async addPlayerByEmail(code: string, hostUserId: string, email: string) {
    const room = await this.findRoom(code)
    if (room.hostUserId !== hostUserId) throw new ConflictException('Only the host can add players.')
    if (room.phase !== 'lobby') throw new ConflictException('Players can only be added before the game starts.')
    const normalizedEmail = email.trim().toLowerCase()
    const users = this.dataSource.getRepository(UserEntity)
    let user = await users.findOneBy({ email: normalizedEmail })
    if (user?.googleSubject.startsWith('local:')) {
      throw new ConflictException('That email belongs to a local-only profile. Use the player name field instead.')
    }
    if (!user) {
      const displayName = normalizedEmail.split('@')[0].slice(0, 160)
      user = await users.save(users.create({
        googleSubject: `invite:${randomUUID()}`,
        email: normalizedEmail,
        fullName: displayName,
        avatarUrl: null,
        role: 'player',
      }))
    }
    if (await this.players.exist({ where: { roomId: room.id, userId: user.id } })) {
      throw new ConflictException('That player is already in this room.')
    }
    if (await this.players.count({ where: { roomId: room.id } }) >= 15) {
      throw new ConflictException('This room is full.')
    }
    await this.players.save(this.players.create({ roomId: room.id, userId: user.id, online: false }))
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async renameLocalPlayer(code: string, hostUserId: string, playerUserId: string, displayName: string) {
    const room = await this.findRoom(code)
    if (room.mode !== 'local') throw new ConflictException('Player names can only be managed in a local Wi-Fi room.')
    if (room.hostUserId !== hostUserId) throw new ConflictException('Only the host can rename players.')
    if (room.phase !== 'lobby') throw new ConflictException('Players can only be renamed before the game starts.')
    const name = displayName.trim()
    if (!name || name.length > 20) throw new ConflictException('Display names must be 1 to 20 characters.')
    const membership = await this.players.findOne({ where: { roomId: room.id, userId: playerUserId } })
    if (!membership) throw new NotFoundException('Player is not in this room.')
    if (membership.isBot) throw new ConflictException('Bot names are managed with the bot count setting.')
    const user = await this.dataSource.getRepository(UserEntity).findOneBy({ id: playerUserId })
    if (!user?.googleSubject.startsWith('local:')) throw new ConflictException('Only local player profiles can be renamed by the host.')
    user.fullName = name
    await this.dataSource.getRepository(UserEntity).save(user)
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async removeLocalPlayer(code: string, hostUserId: string, playerUserId: string) {
    const room = await this.findRoom(code)
    if (room.mode !== 'local') throw new ConflictException('Players can only be managed in a local Wi-Fi room.')
    if (room.hostUserId !== hostUserId) throw new ConflictException('Only the host can remove players.')
    if (room.phase !== 'lobby') throw new ConflictException('Players can only be removed before the game starts.')
    if (room.hostUserId === playerUserId) throw new ConflictException('The host cannot remove themselves from the room.')
    const membership = await this.players.findOne({ where: { roomId: room.id, userId: playerUserId } })
    if (!membership) throw new NotFoundException('Player is not in this room.')
    if (membership.isBot) throw new ConflictException('Change the bot count in host settings instead.')
    await this.players.remove(membership)
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async updateSettings(code: string, userId: string, categoryIds: string[], spyCount: number, discussionDurationSeconds: number, botCount?: number) {
    const room = await this.findRoom(code)
    if (room.hostUserId !== userId) throw new ConflictException('Only the host can change room settings.')
    if (room.phase !== 'lobby') throw new ConflictException('Settings can only change before the round starts.')
    const selectedCategories = [...new Set(categoryIds)]
    if (!selectedCategories.length || selectedCategories.some(categoryId => !validCategories.has(categoryId))) {
      throw new ConflictException('Choose at least one valid category.')
    }
    if (discussionDurationSeconds < 5 || discussionDurationSeconds > 600 || discussionDurationSeconds % 5 !== 0) {
      throw new ConflictException('Discussion time must be between 5 seconds and 10 minutes in 5-second steps.')
    }
    const desiredBotCount = botCount ?? room.botCount ?? 0
    await this.dataSource.transaction(async manager => {
      const lockedRoom = await manager.findOne(RoomEntity, { where: { id: room.id }, lock: { mode: 'pessimistic_write' } })
      if (!lockedRoom) throw new NotFoundException('Room code was not found.')
      if (lockedRoom.hostUserId !== userId) throw new ConflictException('Only the host can change room settings.')
      if (lockedRoom.phase !== 'lobby') throw new ConflictException('Settings can only change before the round starts.')
      const humanCount = await manager.count(RoomPlayerEntity, { where: { roomId: room.id, isBot: false } })
      if (humanCount + desiredBotCount > 15) {
        throw new ConflictException(`This room supports 15 participants. Only ${Math.max(0, 15 - humanCount)} bot seats are available.`)
      }
      const bots = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, isBot: true }, order: { joinedAt: 'ASC' } })
      while (bots.length < desiredBotCount) {
        bots.push(await this.createBot(manager, room.id, bots.length + 1))
      }
      while (bots.length > desiredBotCount) {
        const bot = bots.pop()!
        await manager.remove(RoomPlayerEntity, bot)
        await manager.getRepository(UserEntity).delete({ id: bot.userId })
      }
      lockedRoom.categoryIds = selectedCategories
      lockedRoom.spyCount = spyCount
      lockedRoom.botCount = desiredBotCount
      lockedRoom.discussionDurationSeconds = discussionDurationSeconds
      await manager.save(RoomEntity, lockedRoom)
    })
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async leave(code: string, userId: string) {
    const room = await this.findRoom(code)
    const member = await this.players.findOne({ where: { roomId: room.id, userId } })
    if (!member) throw new NotFoundException('Player is not in this room.')
    member.online = false
    await this.players.save(member)
    if (room.hostUserId === userId) {
      room.hostUserId = null
      room.hostElectionOpen = await this.players.exist({ where: { roomId: room.id, online: true, isBot: false } })
      await this.rooms.save(room)
      await this.electionVotes.delete({ roomId: room.id })
    }
    this.events.publish(room.code)
    return this.getByCode(room.code)
  }

  async electionCandidates(code: string, userId: string) {
    const room = await this.findRoom(code)
    if (!await this.players.exist({ where: { roomId: room.id, userId } })) throw new ConflictException('Join this room to vote.')
    const members = await this.players.find({ where: { roomId: room.id, online: true, isBot: false }, relations: { user: true } })
    return members.map(member => ({ id: member.userId, name: member.user.fullName }))
  }

  async voteHost(code: string, voterId: string, candidateId: string) {
    const room = await this.findRoom(code)
    if (!room.hostElectionOpen) throw new ConflictException('There is no host election open.')
    const voter = await this.players.findOne({ where: { roomId: room.id, userId: voterId, online: true, isBot: false } })
    const candidate = await this.players.findOne({ where: { roomId: room.id, userId: candidateId, online: true, isBot: false } })
    if (!voter || !candidate) throw new NotFoundException('Only active players can vote in this election.')
    let ballot = await this.electionVotes.findOne({ where: { roomId: room.id, voterUserId: voterId } })
    if (ballot) {
      ballot.candidateUserId = candidateId
      await this.electionVotes.save(ballot)
    } else {
      await this.electionVotes.save(this.electionVotes.create({ roomId: room.id, voterUserId: voterId, candidateUserId: candidateId }))
    }
    const ballots = await this.electionVotes.find({ where: { roomId: room.id } })
    const needed = Math.floor((await this.players.count({ where: { roomId: room.id, online: true, isBot: false } }) / 2)) + 1
    const totals = new Map<string, number>()
    ballots.forEach(vote => totals.set(vote.candidateUserId, (totals.get(vote.candidateUserId) || 0) + 1))
    const winner = [...totals.entries()].find(([, votes]) => votes >= needed)
    if (winner) {
      room.hostUserId = winner[0]
      room.hostElectionOpen = false
      await this.rooms.save(room)
    }
    this.events.publish(room.code)
    return { room: await this.getByCode(room.code), votesSubmitted: ballots.length, requiredVotes: needed }
  }

  private async findRoom(code: string) {
    const room = await this.rooms.findOne({ where: { code: code.toUpperCase() } })
    if (!room) throw new NotFoundException('Room code was not found.')
    return room
  }

  private async ensureDefaultBotForTwoHumans(roomId: string) {
    await this.dataSource.transaction(async manager => {
      const room = await manager.findOne(RoomEntity, { where: { id: roomId }, lock: { mode: 'pessimistic_write' } })
      if (!room || room.phase !== 'lobby' || room.botCount > 0) return
      const humanCount = await manager.count(RoomPlayerEntity, { where: { roomId, online: true, isBot: false } })
      const participantCount = await manager.count(RoomPlayerEntity, { where: { roomId } })
      if (humanCount !== 2 || participantCount >= 15) return
      await this.createBot(manager, roomId, 1)
      room.botCount = 1
      await manager.save(RoomEntity, room)
    })
  }

  private async createBot(manager: EntityManager, roomId: string, botNumber: number) {
    const suffix = randomUUID()
    const botUser = await manager.getRepository(UserEntity).save(manager.create(UserEntity, {
      googleSubject: `bot:${suffix}`,
      email: `bot-${suffix}@bots.hush.invalid`,
      fullName: `Hush Bot ${String(botNumber).padStart(2, '0')}`,
      avatarUrl: null,
      role: 'player',
    }))
    return manager.save(RoomPlayerEntity, manager.create(RoomPlayerEntity, {
      roomId,
      userId: botUser.id,
      online: true,
      isBot: true,
    }))
  }
}
