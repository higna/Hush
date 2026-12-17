import { useState } from "react";
import { ArrowRight, Eye, EyeOff, ShieldAlert } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router";
import { categories } from "../../data/categories";
import {
  DEFAULT_DISCUSSION_DURATION_SECONDS,
  readGame,
  writeGame,
} from "../../game/local-game";
export function RevealPage() {
  const loaded = readGame();
  const navigate = useNavigate();
  const [shown, setShown] = useState(false);
  if (!loaded) return <Navigate to="/local/setup" replace />;
  const game = loaded;
  const player = game.players[game.revealIndex];
  const humanPlayers = game.players.filter((item) => !item.isBot);
  const currentHumanIndex = humanPlayers.findIndex((item) => item.id === player.id);
  const nextHumanIndex = game.players.findIndex((item, index) => index > game.revealIndex && !item.isBot);
  const isSpy = game.spyIds.includes(player.id);
  const category = categories.find((c) => c.id === game.categoryId)!;
  function pass() {
    setShown(false);
    if (nextHumanIndex >= 0) {
      game.revealIndex = nextHumanIndex;
      writeGame(game);
      navigate("/local/reveal");
    } else {
      game.discussionEndsAt =
        Date.now() +
        (game.discussionDurationSeconds || DEFAULT_DISCUSSION_DURATION_SECONDS) *
          1000;
      writeGame(game);
      navigate("/local/discussion");
    }
  }
  return (
    <section className="animate-page-enter flex flex-1 flex-col justify-center py-8 text-center">
      <Link
        className="btn btn-ghost btn-sm mb-5 self-start px-0 text-base-content/70"
        to="/local/setup"
      >
        <EyeOff size={15} /> Cancel round
      </Link>
      <div className="mb-3 flex justify-center gap-1">
        {humanPlayers.map((p, i) => (
          <span
            className={`h-1 w-5 rounded-full ${i <= currentHumanIndex ? "bg-primary" : "bg-base-300"}`}
            key={p.id}
          />
        ))}
      </div>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        PRIVATE REVEAL · PLAYER {currentHumanIndex + 1} OF {humanPlayers.length}
      </div>
      <h1 className="mt-4 text-4xl font-extrabold leading-none">
        Pass to
        <br />
        <em className="font-serif font-semibold text-primary">
          {player.name}.
        </em>
      </h1>
      <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-base-content/70">
        Make sure nobody else can see the screen.
      </p>
      <div
        className={`card my-5 min-h-60 border ${shown && isSpy ? "border-error/50 bg-error/10" : "border-primary/30 bg-base-200"}`}
      >
        <div className="card-body items-center justify-center">
          <span
            className={`mb-3 grid size-14 place-items-center rounded-2xl ${shown && isSpy ? "bg-error/15 text-error" : "bg-primary/15 text-primary"}`}
          >
            {shown ? isSpy ? <ShieldAlert /> : <Eye /> : <EyeOff />}
          </span>
          <span className="text-[10px] font-extrabold tracking-[.15em] text-primary">
            {shown
              ? isSpy
                ? "YOU ARE THE SPY"
                : category.type
              : "YOUR ROLE IS HIDDEN"}
          </span>
          <strong className="mt-2 text-3xl tracking-tight">
            {shown
              ? isSpy
                ? "Stay undercover."
                : game.word
              : "Ready to peek?"}
          </strong>
          <span className="mt-1 text-xs text-base-content/70">
            {shown
              ? isSpy
                ? "Blend in. Figure out the secret."
                : `Category: ${category.name}`
              : `Only ${player.name} should look.`}
          </span>
        </div>
      </div>
      <button
        className="btn btn-primary w-full rounded-full"
        onClick={() => (shown ? pass() : setShown(true))}
      >
        {shown
          ? nextHumanIndex >= 0
            ? "Hide & pass the phone"
            : "Start discussion"
          : "Reveal my role"}{" "}
        <ArrowRight size={18} />
      </button>
      <div className="mt-4 flex items-center justify-center gap-2 text-[10px] text-base-content/50">
        <ShieldAlert size={14} /> Keep your role secret.
      </div>
    </section>
  );
}
