import { useState, type FormEvent } from "react";
import { ArrowRight, EyeOff, Sparkles } from "lucide-react";
import { Navigate, useNavigate } from "react-router";
import { readGame, writeGame } from "../../game/local-game";

const MAX_SPY_GUESSES = 3;

function normalizeGuess(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function VotingPage() {
  const loaded = readGame();
  const navigate = useNavigate();
  const [voterIndex, setVoterIndex] = useState(() => loaded?.currentVoterIndex ?? 0);
  const [guess, setGuess] = useState("");
  const [guessFeedback, setGuessFeedback] = useState("");
  const [runoffNotice, setRunoffNotice] = useState("");
  if (!loaded) return <Navigate to="/local/setup" replace />;

  const game = loaded;
  game.ballotNumber ??= 1;
  game.voteHistory ??= [];
  game.currentVoterIndex ??= 0;
  game.runoffCandidateIds ??= game.players.map((player) => player.id);
  game.lockedAccusedUserIds ??= [];
  game.spyGuessAttemptsUsed ??= 0;
  const voter = game.players[voterIndex];
  if (!voter) return <Navigate to="/local/setup" replace />;
  const isSpy = game.spyIds.includes(voter.id);
  const guessesRemaining = Math.max(0, MAX_SPY_GUESSES - game.spyGuessAttemptsUsed);

  function finishRound(counts: Record<string, number>, ballots: Record<string, string>[], tieAfterRunoff: boolean, finalAccused?: string[]) {
    const accused = finalAccused ? [...finalAccused] : [...game.lockedAccusedUserIds];
    if (!tieAfterRunoff && !finalAccused) {
      const ranked = game.runoffCandidateIds
        .filter((id) => (counts[id] || 0) > 0)
        .sort((left, right) => (counts[right] || 0) - (counts[left] || 0));
      const remainingSlots = Math.max(0, game.spyCount - accused.length);
      accused.push(...ranked.slice(0, remainingSlots));
    }
    const caught = game.spyIds.filter((id) => accused.includes(id));
    const correctVoters = new Set(
      ballots.flatMap((ballot) => Object.entries(ballot)
        .filter(([voterId, targetId]) => !game.spyIds.includes(voterId) && game.spyIds.includes(targetId))
        .map(([voterId]) => voterId)),
    );
    game.players = game.players.map((player) => ({
      ...player,
      score: player.score + (
        game.spyIds.includes(player.id)
          ? caught.includes(player.id) ? 0 : 2
          : correctVoters.has(player.id) ? 1 : 0
      ),
    }));
    game.voteHistory = ballots;
    game.result = { caught, counts, spyGuessedWord: false, tieAfterRunoff, ballotsPlayed: ballots.length };
    writeGame(game);
    navigate("/local/result");
  }

  function cast(targetId: string) {
    game.votes[voter.id] = targetId;
    if (voterIndex + 1 < game.players.length) {
      game.currentVoterIndex = voterIndex + 1;
      writeGame(game);
      setGuessFeedback("");
      setGuess("");
      setVoterIndex(game.currentVoterIndex);
      return;
    }

    const counts: Record<string, number> = Object.fromEntries(game.players.map((player) => [player.id, 0]));
    Object.values(game.votes).forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    const ballots = [...game.voteHistory, { ...game.votes }];
    const slots = Math.max(0, game.spyCount - game.lockedAccusedUserIds.length);
    const ranked = game.runoffCandidateIds
      .filter((id) => (counts[id] || 0) > 0)
      .sort((left, right) => (counts[right] || 0) - (counts[left] || 0));

    if (slots > 0 && ranked.length > slots) {
      const cutoff = counts[ranked[slots - 1]] || 0;
      const above = ranked.filter((id) => counts[id] > cutoff);
      const tied = ranked.filter((id) => counts[id] === cutoff);
      const needed = slots - above.length;
      if (tied.length > needed) {
        if (game.ballotNumber === 1) {
          game.voteHistory = ballots;
          game.lockedAccusedUserIds = [...game.lockedAccusedUserIds, ...above];
          game.runoffCandidateIds = tied;
          game.ballotNumber = 2;
          game.currentVoterIndex = 0;
          game.votes = {};
          writeGame(game);
          setRunoffNotice(`The top votes tied. Runoff ballot: vote among ${tied.map((id) => game.players.find((player) => player.id === id)?.name).filter(Boolean).join(", ")}.`);
          setVoterIndex(0);
          setGuessFeedback("");
          setGuess("");
          return;
        }
        finishRound(counts, ballots, true, [...game.lockedAccusedUserIds, ...above]);
        return;
      }
    }
    finishRound(counts, ballots, false);
  }

  function submitSpyGuess(event: FormEvent) {
    event.preventDefault();
    if (!isSpy || guessesRemaining <= 0 || !guess.trim()) return;
    game.spyGuessAttemptsUsed += 1;
    if (normalizeGuess(guess) === normalizeGuess(game.word)) {
      game.players = game.players.map((player) => ({
        ...player,
        score: player.score + (game.spyIds.includes(player.id) ? 2 : 0),
      }));
      game.result = { caught: [], counts: {}, spyGuessedWord: true, tieAfterRunoff: false, ballotsPlayed: 0 };
      writeGame(game);
      navigate("/local/result");
      return;
    }
    writeGame(game);
    setGuess("");
    setGuessFeedback(`That guess was not right. ${MAX_SPY_GUESSES - game.spyGuessAttemptsUsed} ${MAX_SPY_GUESSES - game.spyGuessAttemptsUsed === 1 ? "guess" : "guesses"} left for the spy team.`);
  }

  return (
    <section className="animate-page-enter flex flex-1 flex-col justify-center py-8 text-center">
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        SECRET BALLOT · PLAYER {voterIndex + 1} OF {game.players.length}
      </div>
      {runoffNotice && game.ballotNumber > 1 && (
        <div className="alert alert-warning mt-4 text-left text-xs">{runoffNotice}</div>
      )}
      <div className="mt-5 rounded-3xl border border-primary/25 bg-primary/10 px-4 py-5">
        <div className="text-[10px] font-extrabold tracking-[.18em] text-base-content/60">
          PASS THE DEVICE TO
        </div>
        <h1 className="mt-2 break-words text-4xl font-black leading-tight text-primary sm:text-5xl">
          {voter.name}
        </h1>
        <p className="mt-2 text-xs text-base-content/70">
          {game.ballotNumber > 1 ? "Runoff vote · choose among the tied candidates" : "Choose one player for your secret vote."}
        </p>
      </div>
      <h2 className="mt-5 text-2xl font-extrabold">
        Who is your <em className="font-serif font-semibold text-primary">suspect?</em>
      </h2>

      {isSpy && guessesRemaining > 0 && (
        <div className="card mt-4 border border-secondary/30 bg-secondary/5 text-left">
          <div className="card-body gap-2 p-4">
            <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest text-secondary">
              <Sparkles size={15} /> SPY WORD GUESS · {guessesRemaining} LEFT
            </div>
            <p className="text-xs text-base-content/70">The spy team shares three guesses. A correct guess wins the round immediately.</p>
            <form className="join w-full" onSubmit={submitSpyGuess}>
              <input
                className="input input-bordered join-item min-w-0 flex-1"
                value={guess}
                onChange={(event) => setGuess(event.target.value)}
                maxLength={160}
                placeholder="Enter your guess"
                aria-label="Guess the secret word"
              />
              <button className="btn btn-secondary join-item" disabled={!guess.trim()} type="submit">Guess</button>
            </form>
            {guessFeedback && <p className="text-xs text-error">{guessFeedback}</p>}
          </div>
        </div>
      )}
      {isSpy && guessesRemaining === 0 && (
        <p className="mt-3 text-xs text-base-content/60">The spy team has used all three guesses. Cast your vote.</p>
      )}

      <div className="my-5 grid gap-2">
        {game.players
          .filter((player) => player.id !== voter.id && game.runoffCandidateIds.includes(player.id))
          .map((player) => (
            <button
              key={player.id}
              className="btn h-14 justify-start gap-3 border border-base-content/10 bg-base-200"
              onClick={() => cast(player.id)}
            >
              <span className="avatar placeholder">
                <span className="grid size-8 place-items-center rounded-full bg-base-300 text-primary">
                  {player.name[0]}
                </span>
              </span>
              <strong>{player.name}</strong>
              {game.suspects.includes(player.id) && (
                <span className="badge badge-secondary badge-sm ml-auto">SUSPECT</span>
              )}
              <ArrowRight size={17} className="ml-auto text-primary" />
            </button>
          ))}
      </div>
      <div className="flex items-center justify-center gap-2 text-[10px] text-base-content/50">
        <EyeOff size={14} /> Votes stay private until everyone votes.
      </div>
    </section>
  );
}
