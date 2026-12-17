import { Link, Navigate, useNavigate } from "react-router";
import { ArrowRight, Sparkles } from "lucide-react";
import { categories } from "../../data/categories";
import { readGame, resetLocalGame } from "../../game/local-game";
export function ResultPage() {
  const game = readGame();
  const navigate = useNavigate();
  if (!game?.result) return <Navigate to="/local/setup" replace />;
  const caughtAll = game.spyIds.every((id) => game.result!.caught.includes(id));
  const spiesWonByGuess = Boolean(game.result.spyGuessedWord);
  const category = categories.find((c) => c.id === game.categoryId)!;
  const votes = game.result.votes ?? (game.voteHistory || []).flatMap((ballot, index) =>
    Object.entries(ballot).map(([voterId, targetId]) => ({ voterId, targetId, ballotNumber: index + 1 })),
  );
  const correctVoterIds = new Set(
    votes
      .filter((vote) => !game.spyIds.includes(vote.voterId) && game.spyIds.includes(vote.targetId))
      .map((vote) => vote.voterId),
  );
  const pointsAwarded = game.result.pointsAwarded ?? Object.fromEntries(
    game.players.map((player) => [
      player.id,
      game.spyIds.includes(player.id)
        ? (spiesWonByGuess || !game.result!.caught.includes(player.id) ? 2 : 0)
        : correctVoterIds.has(player.id) ? 1 : 0,
    ]),
  );
  return (
    <section className="animate-page-enter flex-1 py-8 text-center">
      <span className="mx-auto mb-4 grid size-16 place-items-center rounded-3xl bg-primary/15 text-primary">
        <Sparkles />
      </span>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        MISSION DEBRIEF
      </div>
      <h1 className="mt-3 text-4xl font-extrabold">
        {spiesWonByGuess
          ? "Spy team wins!"
          : caughtAll
            ? "Spy team caught!"
            : game.result.caught.length
              ? "Some spies were caught."
              : game.result.tieAfterRunoff
                ? "Vote tied."
                : "The spy escaped."}
      </h1>
      {spiesWonByGuess && <p className="mt-2 text-sm text-secondary">The spy guessed the word and ended the round.</p>}
      {game.result.tieAfterRunoff && <p className="mt-2 text-sm text-base-content/70">A runoff stayed tied during the accusation sequence. No one was voted out in that round; points were still awarded for correct votes.</p>}
      <p className="mt-2 text-sm text-base-content/70">
        The secret was <strong className="text-primary">{game.word}</strong> ·{" "}
        {category.name}
      </p>
      {game.result.accused?.length ? (
        <p className="mt-2 text-sm text-base-content/70">
          Voted out in order: {game.result.accused.map((id) => game.players.find((player) => player.id === id)?.name || "Player").join(", ")}
        </p>
      ) : null}
      <div className="card mt-5 border border-base-content/10 bg-base-200 text-left">
        <div className="card-body p-4">
          <div className="text-[10px] font-extrabold tracking-widest">
            THE SPY
          </div>
          {game.players
            .filter((p) => game.spyIds.includes(p.id))
            .map((p) => (
              <div key={p.id} className="flex items-center gap-3 py-1">
                <span className="avatar placeholder">
                  <span className="grid size-8 place-items-center rounded-full bg-base-300 text-primary">
                    {p.name[0]}
                  </span>
                </span>
                <strong className="text-sm">{p.name}</strong>
                <span className="badge badge-error badge-outline ml-auto">
                  SPY
                </span>
              </div>
            ))}
          {votes.length > 0 && (
            <>
              <div className="mt-3 border-t border-base-content/10 pt-3 text-[10px] font-extrabold tracking-widest">
                VOTE RECORD
              </div>
              <div className="grid gap-2">
                {votes.map((vote) => {
                  const voter = game.players.find((player) => player.id === vote.voterId);
                  const target = game.players.find((player) => player.id === vote.targetId);
                  const correct = !game.spyIds.includes(vote.voterId) && game.spyIds.includes(vote.targetId);
                  return (
                    <div className="flex items-center justify-between gap-3 rounded-box bg-base-100 px-3 py-2 text-xs" key={`${vote.ballotNumber}-${vote.voterId}`}>
                      <span>
                        <span className="text-base-content/55">Ballot {vote.ballotNumber} · </span>
                        <strong>{voter?.name || "Player"}</strong>
                        {voter?.isBot && <span className="badge badge-secondary badge-xs ml-1">BOT</span>}
                        <span className="text-base-content/60"> voted for </span>
                        <strong>{target?.name || "Unknown player"}</strong>
                      </span>
                      {correct && <span className="badge badge-success badge-outline badge-sm">Correct spy</span>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div className="mt-3 border-t border-base-content/10 pt-3 text-[10px] font-extrabold tracking-widest">
            SCOREBOARD · TOTAL POINTS
          </div>
          {[...game.players]
            .sort((a, b) => b.score - a.score)
            .map((p, i) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 py-1 text-xs text-base-content/75"
              >
                <span>
                  {i + 1}. {p.name}
                  {p.isBot && <span className="badge badge-secondary badge-xs ml-2">BOT</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[10px] text-base-content/55">+{pointsAwarded[p.id] || 0} this round</span>
                  <strong className="text-primary">{p.score} pts</strong>
                </span>
              </div>
            ))}
        </div>
      </div>
      <Link
        className="btn btn-primary mt-4 w-full rounded-full"
        to="/local/setup"
      >
        Play another round <ArrowRight size={18} />
      </Link>
      <button
        className="btn btn-outline mt-2 w-full rounded-full"
        onClick={() => {
          resetLocalGame();
          navigate("/local/setup");
        }}
      >
        Restart game and clear scores
      </button>
      <Link className="btn btn-ghost mt-2" to="/">
        Back home
      </Link>
    </section>
  );
}
