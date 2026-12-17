import { Link, Navigate } from "react-router";
import { ArrowRight, Sparkles } from "lucide-react";
import { categories } from "../../data/categories";
import { readGame } from "../../game/local-game";
export function ResultPage() {
  const game = readGame();
  if (!game?.result) return <Navigate to="/local/setup" replace />;
  const caughtAll = game.spyIds.every((id) => game.result!.caught.includes(id));
  const spiesWonByGuess = Boolean(game.result.spyGuessedWord);
  const category = categories.find((c) => c.id === game.categoryId)!;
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
            : game.result.tieAfterRunoff
              ? "Vote tied."
              : game.result.caught.length
                ? "Some spies were caught."
                : "The spy escaped."}
      </h1>
      {spiesWonByGuess && <p className="mt-2 text-sm text-secondary">The spy guessed the word and ended the round.</p>}
      {game.result.tieAfterRunoff && <p className="mt-2 text-sm text-base-content/70">The runoff stayed tied, so the remaining candidates were not accused. Correct votes still earned points.</p>}
      <p className="mt-2 text-sm text-base-content/70">
        The secret was <strong className="text-primary">{game.word}</strong> ·{" "}
        {category.name}
      </p>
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
          <div className="mt-3 border-t border-base-content/10 pt-3 text-[10px] font-extrabold tracking-widest">
            SCOREBOARD
          </div>
          {[...game.players]
            .sort((a, b) => b.score - a.score)
            .map((p, i) => (
              <div
                key={p.id}
                className="flex justify-between py-1 text-xs text-base-content/75"
              >
                <span>
                  {i + 1}. {p.name}
                  {p.isBot && <span className="badge badge-secondary badge-xs ml-2">BOT</span>}
                </span>
                <strong className="text-primary">{p.score} pts</strong>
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
      <Link className="btn btn-ghost mt-2" to="/">
        Back home
      </Link>
    </section>
  );
}
