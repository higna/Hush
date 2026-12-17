import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { RoomEntity } from '../rooms/room.entity.js';
import { RoomPlayerEntity } from '../rooms/room-player.entity.js';
import { HostElectionVoteEntity } from '../rooms/host-election-vote.entity.js';
import { GameRoundEntity } from './game-round.entity.js';
import { RoundVoteEntity } from './round-vote.entity.js';
import { RoomEventsService } from '../rooms/room-events.service.js';
import { SuspectMarkEntity } from '../suspects/suspect-mark.entity.js';
import { ChatMessageEntity } from '../chat/chat-message.entity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { BotReplyService } from '../chat/bot-reply.service.js';

const MAX_SPY_GUESSES = 3;
const words: Record<string, string[]> = {
  classic: ['Bank', 'Airplane', 'Submarine', 'Hospital', 'Space Station', 'Casino', 'Circus', 'University', 'Embassy', 'Pirate Ship', 'Police Station', 'Theater'],
  everyday: ['Supermarket', 'Gym', 'Cinema', 'Coffee Shop', 'Library', 'Laundromat', 'Barbershop', 'Airport', 'Hotel', 'Restaurant', 'Train Station', 'Office'],
  naija: ['Danfo bus', 'Suya spot', 'Balogun market', 'Third Mainland Bridge', 'Owambe party', 'Buka', 'Lekki Toll Gate', 'NYSC camp', 'Computer Village', 'National Theatre', 'Fuel station queue', 'Beach resort'],
  adventure: ['Pirate ship', 'Castle', 'Safari', 'Volcano base', 'Haunted mansion', 'Jungle temple', 'Arctic research lab', 'Desert oasis', 'Underwater city', 'Mountain peak'],
  food: ['Jollof rice', 'Pizza', 'Zobo', 'Suya', 'Pounded yam', 'Shawarma', 'Akara & Pap', 'Chapman', 'Pepper soup', 'Fried plantain', 'Puff-puff', 'Ice cream'],
  animals: ['Lion', 'Goat', 'Parrot', 'Crocodile', 'Elephant', 'Chameleon', 'Eagle', 'Shark', 'Monkey', 'Tortoise', 'Peacock', 'Python'],
  movies: ['Titanic', 'Nollywood classic', 'Squid Game', 'Black Panther', 'Wedding Party', 'Avengers', 'Inception', 'Money Heist', 'Lion King', 'Breaking Bad'],
  professions: ['Doctor', 'Pilot', 'Tailor', 'Chef', 'Mechanic', 'Lawyer', 'Firefighter', 'Photographer', 'Software Engineer', 'Architect', 'Judge', 'DJ'],
  sports: ['Football', 'Boxing', 'Tennis', 'Basketball', 'Athletics', 'Swimming', 'Table Tennis', 'Formula 1', 'Golf', 'Wrestling'],
  objects: ['Umbrella', 'Generator', 'Power bank', 'Wristwatch', 'Sunglasses', 'Suitcase', 'Microphone', 'Camera', 'Bicycle', 'Lantern'],
};
const names: Record<string, string> = {
  classic: 'Classic', everyday: 'Everyday', naija: 'Naija', adventure: 'Adventure', food: 'Food & Drinks',
  animals: 'Animals', movies: 'Movies & Shows', professions: 'Professions', sports: 'Sports', objects: 'Objects',
};

@Injectable()
export class RoundsService {
  constructor(
    @InjectRepository(RoomEntity) private readonly rooms: Repository<RoomEntity>,
    @InjectRepository(RoomPlayerEntity) private readonly players: Repository<RoomPlayerEntity>,
    @InjectRepository(GameRoundEntity) private readonly rounds: Repository<GameRoundEntity>,
    @InjectRepository(RoundVoteEntity) private readonly votes: Repository<RoundVoteEntity>,
    private readonly dataSource: DataSource,
    private readonly events: RoomEventsService,
    private readonly notifications: NotificationsService,
    private readonly botReplies: BotReplyService,
  ) {}

  private async getRoom(code: string) {
    const room = await this.rooms.findOne({ where: { code: code.toUpperCase() } });
    if (!room) throw new NotFoundException('Room not found.');
    return room;
  }

  private async requirePlayer(roomId: string, userId: string) {
    const member = await this.players.findOne({ where: { roomId, userId } });
    if (!member) throw new ForbiddenException('Join this room first.');
    return member;
  }

  private async latest(roomId: string) {
    return this.rounds.findOne({ where: { roomId }, order: { missionNumber: 'DESC' } });
  }

  async start(code: string, userId: string) {
    const room = await this.getRoom(code);
    if (room.hostUserId !== userId) throw new ForbiddenException('Only the host can start the round.');
    if (room.phase !== 'lobby') throw new ConflictException('The room is already playing.');
    const members = await this.players.find({ where: { roomId: room.id, online: true } });
    const humans = members.filter((member) => !member.isBot);
    if (humans.length < 2) throw new ConflictException('At least two human players must be online.');
    if (members.length < 3) throw new ConflictException('Add at least one bot or another human player.');
    if (members.length < room.spyCount * 2) {
      throw new ConflictException(`At least ${room.spyCount * 2} active players are needed for ${room.spyCount} spies.`);
    }

    const shuffled = [...members];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swapIndex = randomInt(index + 1);
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    const spies = shuffled.slice(0, room.spyCount).map((member) => member.userId);
    const categoryIds = room.categoryIds?.filter((id) => words[id]) || [];
    const categoryId = categoryIds.length ? categoryIds[randomInt(categoryIds.length)] : 'classic';
    const pool = words[categoryId] || words.classic;
    const round = this.rounds.create({
      roomId: room.id,
      missionNumber: room.missionNumber,
      categoryId,
      secretWord: pool[randomInt(pool.length)],
      spyUserIds: spies,
      revealedUserIds: members.filter((member) => member.isBot).map((member) => member.userId),
      spyGuessAttempts: 0,
      ballotNumber: 1,
      accusationNumber: 1,
      isRunoff: false,
      hadRunoffTie: false,
      runoffCandidateIds: [],
      lockedAccusedUserIds: [],
      phase: 'reveal',
      result: null,
    });
    await this.rounds.save(round);
    room.phase = 'reveal';
    room.discussionEndsAt = null;
    await this.rooms.save(room);
    this.events.publish(room.code);
    void this.notifications.notifyUsers(
      members.filter((member) => !member.isBot).map((member) => member.userId),
      { title: 'A new round is ready', body: 'Open Hush to reveal your role.', url: `/room/${room.code}`, tag: `hush-${room.code}-round` },
    );
    return this.publicRound(round);
  }

  async role(code: string, userId: string) {
    const room = await this.getRoom(code);
    await this.requirePlayer(room.id, userId);
    const round = await this.latest(room.id);
    if (!round) throw new NotFoundException('The round has not started.');
    const active = await this.players.find({ where: { roomId: room.id, online: true } });
    const humanActive = active.filter((player) => !player.isBot);
    const activeIds = new Set(active.map((player) => player.userId));
    const accusedIds = round.lockedAccusedUserIds || [];
    const revealedIds = round.revealedUserIds || [];
    const isSpy = round.spyUserIds.includes(userId);
    const ballotNumber = round.ballotNumber || 1;
    const roundVotes = round.phase === 'voting'
      ? await this.votes.find({ where: { roundId: round.id, ballotNumber } })
      : [];
    const hasVoted = roundVotes.some((vote) => vote.voterUserId === userId);
    const votesSubmitted = roundVotes.filter((vote) => activeIds.has(vote.voterUserId)).length;
    return {
      isSpy,
      word: isSpy ? null : round.secretWord,
      categoryId: round.categoryId,
      missionNumber: round.missionNumber,
      phase: round.phase,
      hasVoted,
      votesSubmitted,
      ballotNumber,
      accusationNumber: round.accusationNumber || 1,
      accusationCount: room.spyCount,
      isRunoff: Boolean(round.isRunoff),
      isAccused: accusedIds.includes(userId),
      accusedPlayerIds: accusedIds,
      requiredVotes: round.phase === 'voting' ? active.length : 0,
      ballotCandidateIds: round.runoffCandidateIds?.length ? round.runoffCandidateIds : active.map((player) => player.userId).filter((id) => !accusedIds.includes(id)),
      spyGuessAttemptsRemaining: Math.max(0, MAX_SPY_GUESSES - (round.spyGuessAttempts || 0)),
      hasRevealed: revealedIds.includes(userId),
      revealedCount: humanActive.filter((player) => revealedIds.includes(player.userId)).length,
      requiredRevealCount: round.phase === 'reveal' ? humanActive.length : 0,
    };
  }

  async continueAfterReveal(code: string, userId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, { where: { code: code.toUpperCase() }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found.');
      const round = await manager.findOne(GameRoundEntity, { where: { roomId: room.id, missionNumber: room.missionNumber }, lock: { mode: 'pessimistic_write' } });
      if (!round) throw new NotFoundException('The round has not started.');
      const member = await manager.findOne(RoomPlayerEntity, { where: { roomId: room.id, userId, online: true, isBot: false } });
      if (!member) throw new ForbiddenException('Only active players can continue from reveal.');
      if (round.phase === 'discussion') {
        const active = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true, isBot: false } });
        return { phase: round.phase, revealedCount: active.length, requiredRevealCount: active.length };
      }
      if (round.phase !== 'reveal') throw new ConflictException('Role reveal is not open.');
      round.revealedUserIds = [...new Set([...(round.revealedUserIds || []), userId])];
      const active = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true, isBot: false } });
      const revealedCount = active.filter((player) => round.revealedUserIds.includes(player.userId)).length;
      if (revealedCount >= active.length) {
        round.phase = 'discussion';
        room.phase = 'discussion';
        room.discussionEndsAt = new Date(Date.now() + room.discussionDurationSeconds * 1000);
      }
      await manager.save(GameRoundEntity, round);
      await manager.save(RoomEntity, room);
      return { phase: round.phase, revealedCount, requiredRevealCount: active.length };
    });
    this.events.publish(code.toUpperCase());
    return result;
  }

  async guessWord(code: string, userId: string, submittedGuess: string) {
    const guess = submittedGuess.trim();
    if (!guess) throw new ConflictException('Enter a word to guess.');
    const response = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, { where: { code: code.toUpperCase() }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found.');
      const round = await manager.findOne(GameRoundEntity, { where: { roomId: room.id, missionNumber: room.missionNumber }, lock: { mode: 'pessimistic_write' } });
      if (!round) throw new NotFoundException('The round has not started.');
      const member = await manager.findOne(RoomPlayerEntity, { where: { roomId: room.id, userId, online: true, isBot: false } });
      if (!member) throw new ForbiddenException('Only active human players can guess the word.');
      if (round.phase !== 'discussion') throw new ConflictException('Word guesses are only open during discussion.');
      if (round.spyGuessAttempts >= MAX_SPY_GUESSES) throw new ConflictException('The spies have used all three guesses.');

      round.spyGuessAttempts += 1;
      const correct = this.normalizeGuess(guess) === this.normalizeGuess(round.secretWord);
      if (correct) {
        round.phase = 'result';
        room.phase = 'result';
        room.discussionEndsAt = null;
        const members = await manager.find(RoomPlayerEntity, { where: { roomId: room.id } });
        const pointsAwarded: Record<string, number> = {};
        for (const player of members) {
          const points = round.spyUserIds.includes(player.userId) ? 2 : 0;
          pointsAwarded[player.userId] = points;
          if (points) player.score += points;
          await manager.save(RoomPlayerEntity, player);
        }
        round.result = {
          caught: [], counts: {}, spies: round.spyUserIds, secret: round.secretWord,
          categoryId: round.categoryId, spyGuessedWord: true, guessedBy: userId,
          tieAfterRunoff: false, accused: [], votes: [], pointsAwarded,
        };
      }
      await manager.save(GameRoundEntity, round);
      await manager.save(RoomEntity, room);
      return {
        correct,
        attemptsUsed: round.spyGuessAttempts,
        attemptsRemaining: MAX_SPY_GUESSES - round.spyGuessAttempts,
        phase: round.phase,
      };
    });
    this.events.publish(code.toUpperCase());
    if (response.phase === 'result') {
      const room = await this.getRoom(code);
      const members = await this.players.find({ where: { roomId: room.id, isBot: false } });
      void this.notifications.notifyUsers(
        members.map((member) => member.userId),
        { title: 'Round complete', body: 'The result of your Hush round is ready.', url: `/room/${room.code}`, tag: `hush-${room.code}-result` },
      );
    }
    return response;
  }

  async startVoting(code: string, userId: string) {
    const room = await this.getRoom(code);
    if (!await this.players.exist({ where: { roomId: room.id, userId, isBot: false } })) {
      throw new ForbiddenException('Only human players can start voting.');
    }
    const round = await this.latest(room.id);
    if (!round) throw new ConflictException('Voting is not available now.');
    if (round.phase === 'voting') return this.publicRound(round);
    if (round.phase !== 'discussion') throw new ConflictException('Voting is not available now.');
    const timerExpired = Boolean(room.discussionEndsAt && room.discussionEndsAt.getTime() <= Date.now());
    if (room.hostUserId !== userId && !timerExpired) {
      throw new ForbiddenException('Only the host can start voting before the timer ends.');
    }
    const active = await this.players.find({ where: { roomId: room.id, online: true } });
    round.phase = 'voting';
    round.ballotNumber = 1;
    round.accusationNumber = 1;
    round.isRunoff = false;
    round.hadRunoffTie = false;
    round.runoffCandidateIds = active.map((player) => player.userId);
    round.lockedAccusedUserIds = [];
    room.phase = 'voting';
    room.discussionEndsAt = null;
    await this.rounds.save(round);
    await this.rooms.save(room);
    this.events.publish(room.code);
    const humanPlayers = active.filter((player) => !player.isBot);
    void this.notifications.notifyUsers(
      humanPlayers.map((player) => player.userId),
      { title: 'Voting is open', body: 'The discussion has ended. Cast your vote in Hush.', url: `/room/${room.code}`, tag: `hush-${room.code}-voting` },
    );
    return this.publicRound(round);
  }

  async vote(code: string, userId: string, targetUserId: string) {
    const aiBotVotes = await this.prepareBotVotes(code, userId, targetUserId).catch(() => new Map<string, string>());
    const response = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, { where: { code: code.toUpperCase() }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found.');
      const round = await manager.findOne(GameRoundEntity, { where: { roomId: room.id, missionNumber: room.missionNumber }, lock: { mode: 'pessimistic_write' } });
      if (!round || round.phase !== 'voting') throw new ConflictException('Voting is not open.');
      const active = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true } });
      const accusedIds = round.lockedAccusedUserIds || [];
      const eligible = active;
      const eligibleIds = new Set(eligible.map((player) => player.userId));
      const humanEligible = eligible.filter((player) => !player.isBot);
      if (!humanEligible.some((player) => player.userId === userId)) throw new ForbiddenException('Only active players can vote.');
      if (!eligibleIds.has(targetUserId)) throw new NotFoundException('Player is not active in this room.');
      if (userId === targetUserId) throw new ForbiddenException('You cannot vote for yourself.');

      const ballotNumber = round.ballotNumber || 1;
      const candidateIds = round.runoffCandidateIds?.length ? round.runoffCandidateIds : [...eligibleIds];
      if (!candidateIds.includes(targetUserId)) {
        throw new ForbiddenException('That player is not available on this ballot.');
      }
      const votesRepository = manager.getRepository(RoundVoteEntity);
      const existing = await votesRepository.findOne({ where: { roundId: round.id, ballotNumber, voterUserId: userId } });
      if (existing) throw new ConflictException('Your vote has already been recorded for this ballot.');
      await votesRepository.save(votesRepository.create({ roundId: round.id, ballotNumber, voterUserId: userId, targetUserId }));

      let cast = await votesRepository.find({ where: { roundId: round.id, ballotNumber } });
      let activeVotes = cast.filter((vote) => eligibleIds.has(vote.voterUserId));
      const humanVoterIds = new Set(humanEligible.map((player) => player.userId));
      const humanVotes = activeVotes.filter((vote) => humanVoterIds.has(vote.voterUserId));
      if (humanVotes.length < humanEligible.length) {
        return { votesSubmitted: humanVotes.length, requiredVotes: eligible.length, phase: round.phase, ballotNumber };
      }

      const marks = await manager.find(SuspectMarkEntity, { where: { roomId: room.id, roundId: round.id } });
      const botVotes = activeVotes.map((vote) => vote.voterUserId);
      for (const bot of eligible.filter((player) => player.isBot)) {
        if (botVotes.includes(bot.userId)) continue;
        const aiTargetId = aiBotVotes.get(`${round.id}:${ballotNumber}:${bot.userId}`);
        const botTargetId = aiTargetId && aiTargetId !== bot.userId && candidateIds.includes(aiTargetId)
          ? aiTargetId
          : this.chooseBotVote(bot.userId, candidateIds, eligible, marks);
        if (!botTargetId) continue;
        await votesRepository.save(votesRepository.create({ roundId: round.id, ballotNumber, voterUserId: bot.userId, targetUserId: botTargetId }));
        botVotes.push(bot.userId);
      }
      cast = await votesRepository.find({ where: { roundId: round.id, ballotNumber } });
      activeVotes = cast.filter((vote) => eligibleIds.has(vote.voterUserId));
      const counts: Record<string, number> = Object.fromEntries(candidateIds.map((id) => [id, 0]));
      for (const vote of activeVotes) {
        if (counts[vote.targetUserId] !== undefined) counts[vote.targetUserId] += 1;
      }
      if (activeVotes.length < eligible.length) {
        return { votesSubmitted: activeVotes.length, requiredVotes: eligible.length, phase: round.phase, ballotNumber };
      }

      const ranked = candidateIds
        .filter((id) => (counts[id] || 0) > 0)
        .sort((left, right) => (counts[right] || 0) - (counts[left] || 0));
      const topCount = ranked.length ? counts[ranked[0]] : 0;
      const leaders = ranked.filter((id) => counts[id] === topCount);
      if (leaders.length > 1 && !round.isRunoff) {
        round.ballotNumber = ballotNumber + 1;
        round.isRunoff = true;
        round.runoffCandidateIds = leaders;
        await manager.save(GameRoundEntity, round);
        return {
          votesSubmitted: 0,
          requiredVotes: eligible.length,
          phase: round.phase,
          ballotNumber: round.ballotNumber,
          runoffStarted: true,
          ballotCandidateIds: leaders,
          isRunoff: true,
          accusationNumber: round.accusationNumber,
          accusationCount: room.spyCount,
        };
      }

      const accused = [...accusedIds];
      let tieAfterRunoff = Boolean(round.hadRunoffTie);
      if (leaders.length === 1) accused.push(leaders[0]);
      else if (round.isRunoff) {
        tieAfterRunoff = true;
        round.hadRunoffTie = true;
      }
      round.accusationNumber = (round.accusationNumber || 1) + 1;
      round.isRunoff = false;
      const accusationComplete = round.accusationNumber > room.spyCount;
      if (!accusationComplete) {
        round.lockedAccusedUserIds = accused;
        round.runoffCandidateIds = active
          .map((player) => player.userId)
          .filter((id) => !accused.includes(id));
        round.ballotNumber = ballotNumber + 1;
        await manager.save(GameRoundEntity, round);
        return {
          votesSubmitted: 0,
          requiredVotes: eligible.length,
          phase: round.phase,
          ballotNumber: round.ballotNumber,
          accusationNumber: round.accusationNumber,
          accusationCount: room.spyCount,
          accusedUserId: leaders.length === 1 ? leaders[0] : null,
          nextAccusation: true,
          isRunoff: false,
          ballotCandidateIds: round.runoffCandidateIds,
        };
      }

      const caught = round.spyUserIds.filter((id) => accused.includes(id));
      const allBallots = await votesRepository.find({
        where: { roundId: round.id },
        order: { ballotNumber: 'ASC', createdAt: 'ASC' },
      });
      const correctVoterIds = new Set(
        allBallots
          .filter((vote) => !round.spyUserIds.includes(vote.voterUserId) && round.spyUserIds.includes(vote.targetUserId))
          .map((vote) => vote.voterUserId),
      );
      const allMembers = await manager.find(RoomPlayerEntity, { where: { roomId: room.id } });
      const pointsAwarded: Record<string, number> = {};
      for (const player of allMembers) {
        let points = 0;
        if (round.spyUserIds.includes(player.userId)) {
          if (!caught.includes(player.userId)) points = 2;
        } else if (correctVoterIds.has(player.userId)) {
          points = 1;
        }
        pointsAwarded[player.userId] = points;
        player.score += points;
        await manager.save(RoomPlayerEntity, player);
      }
      round.phase = 'result';
      round.result = {
        caught,
        counts,
        spies: round.spyUserIds,
        secret: round.secretWord,
        categoryId: round.categoryId,
        spyGuessedWord: false,
        tieAfterRunoff,
        accused,
        votes: allBallots.map((vote) => ({
          voterId: vote.voterUserId,
          targetId: vote.targetUserId,
          ballotNumber: vote.ballotNumber,
        })),
        pointsAwarded,
      };
      room.phase = 'result';
      await manager.save(GameRoundEntity, round);
      await manager.save(RoomEntity, room);
      return {
        votesSubmitted: activeVotes.length,
        requiredVotes: eligible.length,
        phase: round.phase,
        ballotNumber,
        tieAfterRunoff,
      };
    });
    this.events.publish(code.toUpperCase());
    if (response.phase === 'result') {
      const room = await this.getRoom(code);
      const members = await this.players.find({ where: { roomId: room.id, isBot: false } });
      void this.notifications.notifyUsers(
        members.map((member) => member.userId),
        { title: 'Round complete', body: 'The result of your Hush round is ready.', url: `/room/${room.code}`, tag: `hush-${room.code}-result` },
      );
    }
    return response;
  }

  async result(code: string, userId: string) {
    const room = await this.getRoom(code);
    await this.requirePlayer(room.id, userId);
    const round = await this.latest(room.id);
    if (!round) throw new NotFoundException('Round not found.');
    if (round.phase !== 'result') return { phase: round.phase };
    const result = round.result as {
      caught: string[]; counts: Record<string, number>; spies: string[]; secret: string; categoryId: string;
      spyGuessedWord?: boolean; guessedBy?: string; tieAfterRunoff?: boolean; accused?: string[];
      votes?: Array<{ voterId: string; targetId: string; ballotNumber: number }>;
      pointsAwarded?: Record<string, number>;
    };
    const members = await this.players.find({ where: { roomId: room.id }, relations: { user: true }, order: { score: 'DESC' } });
    const votes = result.votes ?? (await this.votes.find({
      where: { roundId: round.id },
      order: { ballotNumber: 'ASC', createdAt: 'ASC' },
    })).map((vote) => ({
      voterId: vote.voterUserId,
      targetId: vote.targetUserId,
      ballotNumber: vote.ballotNumber,
    }));
    const correctVoterIds = new Set(
      votes
        .filter((vote) => !result.spies.includes(vote.voterId) && result.spies.includes(vote.targetId))
        .map((vote) => vote.voterId),
    );
    const pointsAwarded = result.pointsAwarded ?? Object.fromEntries(members.map((player) => [
      player.userId,
      result.spies.includes(player.userId)
        ? (result.spyGuessedWord || !result.caught.includes(player.userId) ? 2 : 0)
        : correctVoterIds.has(player.userId) ? 1 : 0,
    ]));
    return {
      phase: 'result',
      secret: result.secret,
      category: names[result.categoryId],
      spies: members.filter((player) => result.spies.includes(player.userId)).map((player) => ({ id: player.userId, name: player.user.fullName })),
      caught: result.caught,
      counts: result.counts,
      votes,
      pointsAwarded,
      players: members.map((player) => ({ id: player.userId, name: player.user.fullName, score: player.score, online: player.online, isBot: player.isBot })),
      spyGuessedWord: Boolean(result.spyGuessedWord),
      guessedBy: result.guessedBy || null,
      tieAfterRunoff: Boolean(result.tieAfterRunoff),
      accused: result.accused || [],
    };
  }

  async next(code: string, userId: string) {
    const room = await this.getRoom(code);
    if (room.hostUserId !== userId) throw new ForbiddenException('Only the host can continue.');
    const round = await this.latest(room.id);
    if (!round || round.phase !== 'result') throw new ConflictException('Finish the current round first.');
    room.missionNumber++;
    room.phase = 'lobby';
    await this.rooms.save(room);
    this.events.publish(room.code);
    return { missionNumber: room.missionNumber, phase: room.phase };
  }

  async restart(code: string, userId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, {
        where: { code: code.toUpperCase() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!room) throw new NotFoundException('Room not found.');
      if (room.hostUserId !== userId) throw new ForbiddenException('Only the host can restart the game.');

      const rounds = await manager.getRepository(GameRoundEntity).find({
        where: { roomId: room.id },
        select: { id: true },
      });
      if (rounds.length) {
        await manager.getRepository(RoundVoteEntity).delete({ roundId: In(rounds.map((round) => round.id)) });
      }
      await manager.delete(SuspectMarkEntity, { roomId: room.id });
      await manager.delete(ChatMessageEntity, { roomId: room.id });
      await manager.delete(HostElectionVoteEntity, { roomId: room.id });
      await manager.delete(GameRoundEntity, { roomId: room.id });
      await manager.update(RoomPlayerEntity, { roomId: room.id }, { score: 0 });

      room.phase = 'lobby';
      room.missionNumber = 1;
      room.discussionEndsAt = null;
      room.hostElectionOpen = false;
      await manager.save(RoomEntity, room);
      return { missionNumber: room.missionNumber, phase: room.phase };
    });
    this.events.publish(code.toUpperCase());
    return result;
  }

  private normalizeGuess(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private async prepareBotVotes(code: string, userId: string, submittedTargetId: string) {
    const choices = new Map<string, string>();
    const room = await this.getRoom(code);
    const round = await this.rounds.findOne({ where: { roomId: room.id, missionNumber: room.missionNumber } });
    if (!round || round.phase !== 'voting') return choices;
    const active = await this.players.find({ where: { roomId: room.id, online: true }, relations: { user: true } });
    const eligible = active;
    const humanEligible = eligible.filter((player) => !player.isBot);
    const bots = eligible.filter((player) => player.isBot);
    const candidateIds = round.runoffCandidateIds?.length
      ? round.runoffCandidateIds
      : eligible.map((player) => player.userId);
    if (!bots.length || !humanEligible.some((player) => player.userId === userId) || !candidateIds.includes(submittedTargetId)) return choices;

    const ballotNumber = round.ballotNumber || 1;
    const currentVotes = await this.votes.find({ where: { roundId: round.id, ballotNumber } });
    if (currentVotes.some((vote) => vote.voterUserId === userId)) return choices;
    const humanIds = new Set(humanEligible.map((player) => player.userId));
    const votesAlreadyCast = currentVotes.filter((vote) => humanIds.has(vote.voterUserId));
    if (votesAlreadyCast.length !== humanEligible.length - 1) return choices;

    const eligibleById = new Map(eligible.map((player) => [player.userId, player]));
    const activeCandidates = candidateIds
      .map((id) => eligibleById.get(id))
      .filter((player): player is RoomPlayerEntity => Boolean(player));
    const marks = await this.dataSource.getRepository(SuspectMarkEntity).find({ where: { roomId: room.id, roundId: round.id } });
    const suspicionCounts = new Map<string, number>();
    for (const mark of marks) suspicionCounts.set(mark.targetUserId, (suspicionCounts.get(mark.targetUserId) || 0) + 1);
    const publicSuspicion = [...suspicionCounts.entries()]
      .map(([id, count]) => ({ name: eligibleById.get(id)?.user.fullName || 'Player', marks: count }));
    const chat = await this.dataSource.getRepository(ChatMessageEntity).find({
      where: { roomId: room.id },
      relations: { sender: true, taggedUser: true },
      order: { createdAt: 'DESC' },
      take: 30,
    });
    const publicChat = chat.reverse().map((message) => {
      const recipient = message.taggedUser ? ` to @${message.taggedUser.fullName}` : '';
      return `${message.sender.fullName}${recipient}: ${message.text}`;
    });

    const suggestions = await Promise.all(bots.map(async (bot) => {
      const aiTargetId = await this.botReplies.chooseVote({
        botId: bot.userId,
        botName: bot.user.fullName,
        isSpy: round.spyUserIds.includes(bot.userId),
        secretWord: round.spyUserIds.includes(bot.userId) ? undefined : round.secretWord,
        category: names[round.categoryId] || round.categoryId,
        candidates: activeCandidates.map((player) => ({ id: player.userId, name: player.user.fullName })),
        publicChat,
        publicSuspicion,
      });
      const targetId = aiTargetId || this.chooseBotVoteFromChat(bot.userId, activeCandidates, marks, publicChat);
      return targetId ? [`${round.id}:${ballotNumber}:${bot.userId}`, targetId] as const : null;
    }));
    for (const suggestion of suggestions) {
      if (suggestion) choices.set(suggestion[0], suggestion[1]);
    }
    return choices;
  }

  private chooseBotVoteFromChat(botUserId: string, candidates: RoomPlayerEntity[], marks: SuspectMarkEntity[], publicChat: string[]) {
    const available = candidates.filter((player) => player.userId !== botUserId);
    if (!available.length) return null;
    const suspicionCounts = new Map<string, number>();
    for (const mark of marks) {
      suspicionCounts.set(mark.targetUserId, (suspicionCounts.get(mark.targetUserId) || 0) + 1);
    }
    const suspicionLanguage = /spy|suspect|suspicious|lying|lie|guilty|trust|vote for|does not know|doesn't know/i;
    const weights = available.map((player) => {
      const name = player.user.fullName.toLowerCase();
      const chatClues = publicChat.filter((line) => line.toLowerCase().includes(name) && suspicionLanguage.test(line)).length;
      return 1 + (suspicionCounts.get(player.userId) || 0) * 4 + chatClues * 3;
    });
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    let selected = randomInt(totalWeight);
    for (let index = 0; index < available.length; index++) {
      selected -= weights[index];
      if (selected < 0) return available[index].userId;
    }
    return available[available.length - 1].userId;
  }

  private chooseBotVote(botUserId: string, candidateIds: string[], eligible: RoomPlayerEntity[], marks: SuspectMarkEntity[]) {
    const eligibleIds = new Set(eligible.map((player) => player.userId));
    const candidates = candidateIds.filter((id) => id !== botUserId && eligibleIds.has(id));
    if (!candidates.length) return null;
    const suspicionCounts = new Map<string, number>();
    for (const mark of marks) {
      if (candidates.includes(mark.targetUserId)) {
        suspicionCounts.set(mark.targetUserId, (suspicionCounts.get(mark.targetUserId) || 0) + 1);
      }
    }
    const weights = candidates.map((id) => 1 + (suspicionCounts.get(id) || 0) * 4);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    let selected = randomInt(totalWeight);
    for (let index = 0; index < candidates.length; index++) {
      selected -= weights[index];
      if (selected < 0) return candidates[index];
    }
    return candidates[candidates.length - 1];
  }

  private publicRound(round: GameRoundEntity) {
    return { missionNumber: round.missionNumber, categoryId: round.categoryId, phase: round.phase };
  }
}
