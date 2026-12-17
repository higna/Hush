import { useState } from "react";
import { ArrowRight, EyeOff } from "lucide-react";
import { Navigate, useNavigate } from "react-router";
import { readGame, writeGame, type LocalGame } from "../../game/local-game";

type PendingBallot = NonNullable<LocalGame["pendingBallot"]>;

export function VotingPage() {
  const loaded = readGame();
  const navigate = useNavigate();
  const [voterIndex, setVoterIndex] = useState(() => loaded?.currentVoterIndex ?? 0);
  const [runoffNotice, setRunoffNotice] = useState("");
  const [pendingBallot, setPendingBallot] = useState<PendingBallot | null>(() => loaded?.pendingBallot ?? null);
  if (!loaded) return <Navigate to="/local/setup" replace />;

  const game = loaded;
  game.ballotNumber ??= 1;
  game.accusationNumber ??= 1;
  game.isRunoff ??= game.ballotNumber > 1;
  game.hadRunoffTie ??= false;
  game.voteHistory ??= [];
  game.currentVoterIndex ??= 0;
  game.runoffCandidateIds ??= game.players.map((player) => player.id);
  game.lockedAccusedUserIds ??= [];
  const humanPlayers = game.players.filter((player) => !player.isBot);
  const voter = humanPlayers[voterIndex];
  if (!voter) return <Navigate to="/local/setup" replace />;

  function castBotVotes() {
    for (const bot of game.players.filter((player) => player.isBot)) {
      const candidates = game.runoffCandidateIds.filter((id) => id !== bot.id);
      if (!candidates.length) continue;
      const suspicionWords = /spy|suspect|suspicious|lying|lie|guilty|trust|vote for|does not know|doesn't know/i;
      const weights = candidates.map((id) => {
        const candidate = game.players.find((player) => player.id === id);
        const name = candidate?.name.toLowerCase() || '';
        const chatScore = name
          ? game.messages.filter((message) => {
              const mentionsCandidate = message.text.toLowerCase().includes(name)
                || message.to?.toLowerCase() === name;
              return mentionsCandidate && suspicionWords.test(message.text);
            }).length * 3
          : 0;
        return 1 + (game.suspects.includes(id) ? 4 : 0) + chatScore;
      });
      const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
      let selection = Math.random() * totalWeight;
      let targetId = candidates[candidates.length - 1];
      for (let index = 0; index < candidates.length; index++) {
        selection -= weights[index];
        if (selection < 0) {
          targetId = candidates[index];
          break;
        }
      }
      game.votes[bot.id] = targetId;
    }
  }

  function finishRound(counts: Record<string, number>, ballots: Record<string, string>[], tieAfterRunoff: boolean, finalAccused?: string[]) {
    const accused = finalAccused ? [...finalAccused] : [...game.lockedAccusedUserIds];
    const caught = game.spyIds.filter((id) => accused.includes(id));
    const correctVoters = new Set(
      ballots.flatMap((ballot) => Object.entries(ballot)
        .filter(([voterId, targetId]) => !game.spyIds.includes(voterId) && game.spyIds.includes(targetId))
        .map(([voterId]) => voterId)),
    );
    const pointsAwarded: Record<string, number> = {};
    game.players = game.players.map((player) => {
      const points = game.spyIds.includes(player.id)
        ? caught.includes(player.id) ? 0 : 2
        : correctVoters.has(player.id) ? 1 : 0;
      pointsAwarded[player.id] = points;
      return { ...player, score: player.score + points };
    });
    const votes = ballots.flatMap((ballot, index) =>
      Object.entries(ballot).map(([voterId, targetId]) => ({
        voterId,
        targetId,
        ballotNumber: index + 1,
      })),
    );
    game.voteHistory = ballots;
    game.result = {
      caught,
      accused,
      counts,
      spyGuessedWord: false,
      tieAfterRunoff: tieAfterRunoff || game.hadRunoffTie,
      ballotsPlayed: ballots.length,
      votes,
      pointsAwarded,
    };
    game.pendingBallot = undefined;
    writeGame(game);
    navigate("/local/result");
  }

  function resolveBallot(pending: PendingBallot) {
    game.pendingBallot = undefined;
    setPendingBallot(null);
    const { counts, ballots } = pending;
    const ranked = game.runoffCandidateIds
      .filter((id) => (counts[id] || 0) > 0)
      .sort((left, right) => (counts[right] || 0) - (counts[left] || 0));
    const leaders = ranked.length
      ? ranked.filter((id) => counts[id] === counts[ranked[0]])
      : [];
    if (leaders.length > 1 && !game.isRunoff) {
      game.voteHistory = ballots;
      game.runoffCandidateIds = leaders;
      game.isRunoff = true;
      game.ballotNumber += 1;
      game.currentVoterIndex = 0;
      game.votes = {};
      writeGame(game);
      const names = leaders.map((id) => game.players.find((player) => player.id === id)?.name).filter(Boolean).join(", ");
      setRunoffNotice(`Accusation ${game.accusationNumber} tied. Runoff vote among ${names}.`);
      setVoterIndex(0);
      return;
    }

    const accusedId = leaders.length === 1 ? leaders[0] : null;
    if (accusedId) game.lockedAccusedUserIds.push(accusedId);
    else if (game.isRunoff) game.hadRunoffTie = true;
    game.isRunoff = false;
    game.accusationNumber += 1;
    if (game.accusationNumber > game.spyCount) {
      finishRound(counts, ballots, game.hadRunoffTie, [...game.lockedAccusedUserIds]);
      return;
    }

    game.voteHistory = ballots;
    game.runoffCandidateIds = game.players
      .map((player) => player.id)
      .filter((id) => !game.lockedAccusedUserIds.includes(id));
    game.ballotNumber += 1;
    game.currentVoterIndex = 0;
    game.votes = {};
    writeGame(game);
    const accusedName = accusedId ? game.players.find((player) => player.id === accusedId)?.name : null;
    setRunoffNotice(accusedName
      ? `${accusedName} was voted out. Now vote for accusation ${game.accusationNumber} of ${game.spyCount}.`
      : `The runoff tied, so no one was voted out. Now vote for accusation ${game.accusationNumber} of ${game.spyCount}.`);
    setVoterIndex(0);
  }

  function continueAfterBotVote() {
    const pending = game.pendingBallot;
    if (!pending) return;
    resolveBallot(pending);
  }

  function cast(targetId: string) {
    game.votes[voter.id] = targetId;
    if (voterIndex + 1 < humanPlayers.length) {
      game.currentVoterIndex = voterIndex + 1;
      writeGame(game);
      setVoterIndex(game.currentVoterIndex);
      return;
    }

    castBotVotes();
    const counts: Record<string, number> = Object.fromEntries(game.players.map((player) => [player.id, 0]));
    Object.values(game.votes).forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    const ballots = [...game.voteHistory, { ...game.votes }];
    const botVotes = game.players
      .filter((player) => player.isBot)
      .flatMap((bot) => game.votes[bot.id] ? [{ voterId: bot.id, targetId: game.votes[bot.id] }] : []);
    const pending: PendingBallot = { counts, ballots, botVotes };
    if (botVotes.length) {
      game.pendingBallot = pending;
      writeGame(game);
      setPendingBallot(pending);
      return;
    }
    resolveBallot(pending);
  }

  if (pendingBallot) {
    return (
      <section className="animate-page-enter flex flex-1 flex-col justify-center py-8 text-center">
        <div className="text-[10px] font-extrabold tracking-[.16em] text-secondary">
          {game.isRunoff ? "RUNOFF" : `ACCUSATION ${game.accusationNumber} OF ${game.spyCount}`} · BOT VOTE
        </div>
        <h1 className="mt-3 text-4xl font-extrabold">The bot voted.</h1>
        <p className="mt-2 text-sm text-base-content/70">Human votes are in. Here is how the bot voted:</p>
        <div className="my-5 grid gap-3">
          {pendingBallot.botVotes.map((vote) => {
            const bot = game.players.find((player) => player.id === vote.voterId);
            const target = game.players.find((player) => player.id === vote.targetId);
            return (
              <div className="rounded-3xl border border-secondary/30 bg-secondary/5 px-4 py-5" key={`${pendingBallot.ballots.length}-${vote.voterId}`}>
                <div className="text-[10px] font-extrabold tracking-[.18em] text-base-content/60">
                  {bot?.name || "Hush Bot"} VOTED FOR:
                </div>
                <div className="mt-2 break-words text-3xl font-black text-secondary">
                  {target?.name || "Unknown player"}
                </div>
              </div>
            );
          })}
        </div>
        <button className="btn btn-primary w-full rounded-full" onClick={continueAfterBotVote}>
          Continue <ArrowRight size={18} />
        </button>
      </section>
    );
  }

  return (
    <section className="animate-page-enter flex flex-1 flex-col justify-center py-8 text-center">
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        {game.isRunoff ? "RUNOFF BALLOT" : `ACCUSATION ${game.accusationNumber} OF ${game.spyCount}`} · PLAYER {voterIndex + 1} OF {humanPlayers.length}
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
          {game.isRunoff ? "Runoff vote · choose among the tied candidates" : "Vote one player out. The remaining spies will be voted on in separate rounds."}
        </p>
      </div>
      <h2 className="mt-5 text-2xl font-extrabold">
        Who should be <em className="font-serif font-semibold text-primary">voted out?</em>
      </h2>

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
              {player.isBot && <span className="badge badge-secondary badge-sm">BOT</span>}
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
