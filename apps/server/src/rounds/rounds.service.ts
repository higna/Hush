import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { RoomEntity } from '../rooms/room.entity.js';
import { RoomPlayerEntity } from '../rooms/room-player.entity.js';
import { GameRoundEntity } from './game-round.entity.js';
import { RoundVoteEntity } from './round-vote.entity.js';
import { RoomEventsService } from '../rooms/room-events.service.js';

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

type AccusationDecision =
  | { status: 'runoff'; locked: string[]; candidates: string[] }
  | { status: 'finish'; accused: string[]; tieAfterRunoff: boolean };

@Injectable()
export class RoundsService {
  constructor(
    @InjectRepository(RoomEntity) private readonly rooms: Repository<RoomEntity>,
    @InjectRepository(RoomPlayerEntity) private readonly players: Repository<RoomPlayerEntity>,
    @InjectRepository(GameRoundEntity) private readonly rounds: Repository<GameRoundEntity>,
    @InjectRepository(RoundVoteEntity) private readonly votes: Repository<RoundVoteEntity>,
    private readonly dataSource: DataSource,
    private readonly events: RoomEventsService,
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
    if (members.length < 3) throw new ConflictException('At least three players must be online.');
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
      revealedUserIds: [],
      spyGuessAttempts: 0,
      ballotNumber: 1,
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
    return this.publicRound(round);
  }

  async role(code: string, userId: string) {
    const room = await this.getRoom(code);
    await this.requirePlayer(room.id, userId);
    const round = await this.latest(room.id);
    if (!round) throw new NotFoundException('The round has not started.');
    const active = await this.players.find({ where: { roomId: room.id, online: true } });
    const activeIds = new Set(active.map((player) => player.userId));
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
      requiredVotes: round.phase === 'voting' ? active.length : 0,
      ballotNumber,
      ballotCandidateIds: round.runoffCandidateIds?.length ? round.runoffCandidateIds : active.map((player) => player.userId),
      spyGuessAttemptsRemaining: isSpy ? Math.max(0, MAX_SPY_GUESSES - (round.spyGuessAttempts || 0)) : 0,
      hasRevealed: revealedIds.includes(userId),
      revealedCount: revealedIds.filter((id) => activeIds.has(id)).length,
      requiredRevealCount: round.phase === 'reveal' ? active.length : 0,
    };
  }

  async continueAfterReveal(code: string, userId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, { where: { code: code.toUpperCase() }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found.');
      const round = await manager.findOne(GameRoundEntity, { where: { roomId: room.id, missionNumber: room.missionNumber }, lock: { mode: 'pessimistic_write' } });
      if (!round) throw new NotFoundException('The round has not started.');
      const member = await manager.findOne(RoomPlayerEntity, { where: { roomId: room.id, userId, online: true } });
      if (!member) throw new ForbiddenException('Only active players can continue from reveal.');
      if (round.phase === 'discussion') {
        const active = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true } });
        return { phase: round.phase, revealedCount: active.length, requiredRevealCount: active.length };
      }
      if (round.phase !== 'reveal') throw new ConflictException('Role reveal is not open.');
      round.revealedUserIds = [...new Set([...(round.revealedUserIds || []), userId])];
      const active = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true } });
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
      const member = await manager.findOne(RoomPlayerEntity, { where: { roomId: room.id, userId, online: true } });
      if (!member) throw new ForbiddenException('Only active players can guess the word.');
      if (!round.spyUserIds.includes(userId)) throw new ForbiddenException('Only a spy can guess the word.');
      if (round.phase !== 'discussion') throw new ConflictException('Word guesses are only open during discussion.');
      if (round.spyGuessAttempts >= MAX_SPY_GUESSES) throw new ConflictException('The spies have used all three guesses.');

      round.spyGuessAttempts += 1;
      const correct = this.normalizeGuess(guess) === this.normalizeGuess(round.secretWord);
      if (correct) {
        round.phase = 'result';
        room.phase = 'result';
        room.discussionEndsAt = null;
        round.result = {
          caught: [], counts: {}, spies: round.spyUserIds, secret: round.secretWord,
          categoryId: round.categoryId, spyGuessedWord: true, guessedBy: userId,
          tieAfterRunoff: false, accused: [],
        };
        const members = await manager.find(RoomPlayerEntity, { where: { roomId: room.id } });
        for (const player of members) {
          if (round.spyUserIds.includes(player.userId)) {
            player.score += 2;
            await manager.save(RoomPlayerEntity, player);
          }
        }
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
    return response;
  }

  async startVoting(code: string, userId: string) {
    const room = await this.getRoom(code);
    await this.requirePlayer(room.id, userId);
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
    round.runoffCandidateIds = active.map((player) => player.userId);
    round.lockedAccusedUserIds = [];
    room.phase = 'voting';
    room.discussionEndsAt = null;
    await this.rounds.save(round);
    await this.rooms.save(room);
    this.events.publish(room.code);
    return this.publicRound(round);
  }

  async vote(code: string, userId: string, targetUserId: string) {
    const response = await this.dataSource.transaction(async (manager) => {
      const room = await manager.findOne(RoomEntity, { where: { code: code.toUpperCase() }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found.');
      const round = await manager.findOne(GameRoundEntity, { where: { roomId: room.id, missionNumber: room.missionNumber }, lock: { mode: 'pessimistic_write' } });
      if (!round || round.phase !== 'voting') throw new ConflictException('Voting is not open.');
      const eligible = await manager.find(RoomPlayerEntity, { where: { roomId: room.id, online: true } });
      const eligibleIds = new Set(eligible.map((player) => player.userId));
      if (!eligibleIds.has(userId)) throw new ForbiddenException('Only active players can vote.');
      if (!eligibleIds.has(targetUserId)) throw new NotFoundException('Player is not active in this room.');
      if (userId === targetUserId) throw new ForbiddenException('You cannot vote for yourself.');

      const ballotNumber = round.ballotNumber || 1;
      const candidateIds = round.runoffCandidateIds?.length ? round.runoffCandidateIds : [...eligibleIds];
      if (!candidateIds.includes(targetUserId)) {
        throw new ForbiddenException('The runoff is only open to the tied candidates.');
      }
      const votesRepository = manager.getRepository(RoundVoteEntity);
      const existing = await votesRepository.findOne({ where: { roundId: round.id, ballotNumber, voterUserId: userId } });
      if (existing) throw new ConflictException('Your vote has already been recorded for this ballot.');
      await votesRepository.save(votesRepository.create({ roundId: round.id, ballotNumber, voterUserId: userId, targetUserId }));

      const cast = await votesRepository.find({ where: { roundId: round.id, ballotNumber } });
      const activeVotes = cast.filter((vote) => eligibleIds.has(vote.voterUserId));
      const counts: Record<string, number> = Object.fromEntries(eligible.map((player) => [player.userId, 0]));
      for (const vote of activeVotes) {
        if (counts[vote.targetUserId] !== undefined) counts[vote.targetUserId] += 1;
      }
      if (activeVotes.length < eligible.length) {
        return { votesSubmitted: activeVotes.length, requiredVotes: eligible.length, phase: round.phase, ballotNumber };
      }

      const decision = this.resolveAccusation(
        candidateIds, counts, round.lockedAccusedUserIds || [], room.spyCount, ballotNumber,
      );
      if (decision.status === 'runoff') {
        round.ballotNumber = ballotNumber + 1;
        round.lockedAccusedUserIds = decision.locked;
        round.runoffCandidateIds = decision.candidates;
        await manager.save(GameRoundEntity, round);
        return {
          votesSubmitted: 0,
          requiredVotes: eligible.length,
          phase: round.phase,
          ballotNumber: round.ballotNumber,
          runoffStarted: true,
          ballotCandidateIds: decision.candidates,
        };
      }

      const accused = decision.accused;
      const caught = round.spyUserIds.filter((id) => accused.includes(id));
      const allBallots = await votesRepository.find({ where: { roundId: round.id } });
      const correctVoterIds = new Set(
        allBallots
          .filter((vote) => eligibleIds.has(vote.voterUserId) && round.spyUserIds.includes(vote.voterUserId) === false && round.spyUserIds.includes(vote.targetUserId))
          .map((vote) => vote.voterUserId),
      );
      const allMembers = await manager.find(RoomPlayerEntity, { where: { roomId: room.id } });
      for (const player of allMembers) {
        if (round.spyUserIds.includes(player.userId)) {
          if (!caught.includes(player.userId)) player.score += 2;
        } else if (correctVoterIds.has(player.userId)) {
          player.score += 1;
        }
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
        tieAfterRunoff: decision.tieAfterRunoff,
        accused,
      };
      room.phase = 'result';
      await manager.save(GameRoundEntity, round);
      await manager.save(RoomEntity, room);
      return {
        votesSubmitted: activeVotes.length,
        requiredVotes: eligible.length,
        phase: round.phase,
        ballotNumber,
        tieAfterRunoff: decision.tieAfterRunoff,
      };
    });
    this.events.publish(code.toUpperCase());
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
    };
    const members = await this.players.find({ where: { roomId: room.id }, relations: { user: true }, order: { score: 'DESC' } });
    return {
      phase: 'result',
      secret: result.secret,
      category: names[result.categoryId],
      spies: members.filter((player) => result.spies.includes(player.userId)).map((player) => ({ id: player.userId, name: player.user.fullName })),
      caught: result.caught,
      counts: result.counts,
      players: members.map((player) => ({ id: player.userId, name: player.user.fullName, score: player.score })),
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

  private resolveAccusation(candidateIds: string[], counts: Record<string, number>, locked: string[], spyCount: number, ballotNumber: number): AccusationDecision {
    const slots = Math.max(0, spyCount - locked.length);
    if (!slots) return { status: 'finish', accused: locked, tieAfterRunoff: false };
    const ranked = candidateIds
      .filter((id) => (counts[id] || 0) > 0)
      .sort((left, right) => (counts[right] || 0) - (counts[left] || 0));
    if (ranked.length <= slots) {
      return { status: 'finish', accused: [...locked, ...ranked], tieAfterRunoff: false };
    }
    const cutoff = counts[ranked[slots - 1]] || 0;
    const above = ranked.filter((id) => counts[id] > cutoff);
    const tied = ranked.filter((id) => counts[id] === cutoff);
    const remainingSlots = slots - above.length;
    if (tied.length > remainingSlots) {
      if (ballotNumber === 1) return { status: 'runoff', locked: [...locked, ...above], candidates: tied };
      return { status: 'finish', accused: [...locked, ...above], tieAfterRunoff: true };
    }
    return { status: 'finish', accused: [...locked, ...above, ...tied], tieAfterRunoff: false };
  }

  private normalizeGuess(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private publicRound(round: GameRoundEntity) {
    return { missionNumber: round.missionNumber, categoryId: round.categoryId, phase: round.phase };
  }
}
