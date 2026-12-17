import { categories } from '../data/categories'
export type LocalPlayer = { id: string; name: string; score: number }
export type LocalMessage = { from: string; to?: string; text: string }
export type LocalGame = {
  players: LocalPlayer[];
  categoryIds: string[];
  categoryId: string;
  spyCount: number;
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
  currentVoterIndex: number;
  runoffCandidateIds: string[];
  lockedAccusedUserIds: string[];
  result?: { caught: string[]; counts: Record<string, number>; spyGuessedWord?: boolean; tieAfterRunoff?: boolean; ballotsPlayed?: number };
}
export const DEFAULT_DISCUSSION_DURATION_SECONDS = 300
const KEY = 'hush_local_game'
export const readGame = (): LocalGame | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') as LocalGame | null } catch { return null } }
export const writeGame = (game: LocalGame) => localStorage.setItem(KEY, JSON.stringify(game))
export const startLocalGame = (players: LocalPlayer[], categoryIds: string[], spyCount: number, discussionDurationSeconds = DEFAULT_DISCUSSION_DURATION_SECONDS) => {
  const selectedCategoryIds = [...new Set(categoryIds)].filter(id => categories.some(category => category.id === id))
  if (!selectedCategoryIds.length) selectedCategoryIds.push('classic')
  const categoryId = selectedCategoryIds[Math.floor(Math.random() * selectedCategoryIds.length)]
  const category = categories.find(item => item.id === categoryId) || categories[0]
  const shuffled = [...players].sort(() => Math.random() - .5)
  if (players.length < spyCount * 2) throw new Error(`At least ${spyCount * 2} players are needed for ${spyCount} spies.`)
  const game: LocalGame = { players, categoryIds: selectedCategoryIds, categoryId, spyCount, discussionDurationSeconds, discussionEndsAt: null, word: category.words[Math.floor(Math.random() * category.words.length)], spyIds: shuffled.slice(0, spyCount).map(player => player.id), spyGuessAttemptsUsed: 0, revealIndex: 0, suspects: [], messages: [], votes: {}, voteHistory: [], ballotNumber: 1, currentVoterIndex: 0, runoffCandidateIds: players.map(player => player.id), lockedAccusedUserIds: [] }
  writeGame(game)
  return game
}
