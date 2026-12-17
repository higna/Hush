import { categories } from '../data/categories'
export type LocalPlayer = { id: string; name: string; score: number; isBot?: boolean }
export type LocalMessage = { from: string; to?: string; text: string }
export type LocalGame = {
  players: LocalPlayer[];
  categoryIds: string[];
  categoryId: string;
  spyCount: number;
  botCount: number;
  discussionDurationSeconds: number;
  discussionEndsAt: number | null;
  word: string;
  spyIds: string[];
  spyGuessAttemptsUsed: number;
  revealIndex: number;
  suspects: string[];
  messages: LocalMessage[];
  votes: Record<string, string>;
  voteHistory: Record<string, string>[];
  ballotNumber: number;
  accusationNumber: number;
  isRunoff: boolean;
  hadRunoffTie: boolean;
  currentVoterIndex: number;
  runoffCandidateIds: string[];
  lockedAccusedUserIds: string[];
  result?: {
    caught: string[];
    accused?: string[];
    counts: Record<string, number>;
    spyGuessedWord?: boolean;
    tieAfterRunoff?: boolean;
    ballotsPlayed?: number;
    votes?: Array<{ voterId: string; targetId: string; ballotNumber: number }>;
    pointsAwarded?: Record<string, number>;
  };
  pendingBallot?: {
    counts: Record<string, number>;
    ballots: Record<string, string>[];
    botVotes: Array<{ voterId: string; targetId: string }>;
  };
}
export const DEFAULT_DISCUSSION_DURATION_SECONDS = 300
const KEY = 'hush_local_game'
export const readGame = (): LocalGame | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') as LocalGame | null } catch { return null } }
export const writeGame = (game: LocalGame) => localStorage.setItem(KEY, JSON.stringify(game))
export const resetLocalGame = () => {
  const game = readGame();
  if (!game) return;
  game.players = game.players.map((player) => ({ ...player, score: 0 }));
  game.word = '';
  game.spyIds = [];
  game.spyGuessAttemptsUsed = 0;
  game.revealIndex = 0;
  game.suspects = [];
  game.messages = [];
  game.votes = {};
  game.voteHistory = [];
  game.ballotNumber = 1;
  game.accusationNumber = 1;
  game.isRunoff = false;
  game.hadRunoffTie = false;
  game.currentVoterIndex = 0;
  game.runoffCandidateIds = game.players.map((player) => player.id);
  game.lockedAccusedUserIds = [];
  game.discussionEndsAt = null;
  game.pendingBallot = undefined;
  game.result = undefined;
  writeGame(game);
};
export const startLocalGame = (players: LocalPlayer[], categoryIds: string[], spyCount: number, discussionDurationSeconds = DEFAULT_DISCUSSION_DURATION_SECONDS, botCount = 0) => {
  const selectedCategoryIds = [...new Set(categoryIds)].filter(id => categories.some(category => category.id === id))
  if (!selectedCategoryIds.length) selectedCategoryIds.push('classic')
  const categoryId = selectedCategoryIds[Math.floor(Math.random() * selectedCategoryIds.length)]
  const category = categories.find(item => item.id === categoryId) || categories[0]
  const humanPlayers = players.filter((player) => !player.isBot)
  if (!Number.isInteger(botCount) || botCount < 0 || humanPlayers.length + botCount > 15) {
    throw new Error('A game can have up to 15 participants, including bots.')
  }
  const previousBots = readGame()?.players.filter((player) => player.isBot) || []
  const bots: LocalPlayer[] = Array.from({ length: botCount }, (_, index) => ({
    id: `hush-local-bot-${index + 1}`,
    name: `Hush Bot ${String(index + 1).padStart(2, '0')}`,
    score: previousBots[index]?.score || 0,
    isBot: true,
  }))
  const participants = [...humanPlayers, ...bots]
  const shuffled = [...participants].sort(() => Math.random() - .5)
  if (participants.length < 3) throw new Error('Add two human players and at least one bot to start.')
  if (participants.length < spyCount * 2) throw new Error(`At least ${spyCount * 2} participants are needed for ${spyCount} spies.`)
  const game: LocalGame = { players: participants, categoryIds: selectedCategoryIds, categoryId, spyCount, botCount, discussionDurationSeconds, discussionEndsAt: null, word: category.words[Math.floor(Math.random() * category.words.length)], spyIds: shuffled.slice(0, spyCount).map(player => player.id), spyGuessAttemptsUsed: 0, revealIndex: 0, suspects: [], messages: [], votes: {}, voteHistory: [], ballotNumber: 1, accusationNumber: 1, isRunoff: false, hadRunoffTie: false, currentVoterIndex: 0, runoffCandidateIds: participants.map(player => player.id), lockedAccusedUserIds: [] }
  writeGame(game)
  return game
}
