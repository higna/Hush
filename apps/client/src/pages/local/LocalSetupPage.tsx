import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Minus, Plus, Users, X } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { categories } from "../../data/categories";
import {
  DEFAULT_DISCUSSION_DURATION_SECONDS,
  readGame,
  startLocalGame,
} from "../../game/local-game";
import { readSavedLocalNames, saveLocalNames } from "../../game/local-roster";

export function LocalSetupPage() {
  const navigate = useNavigate();
  const [players, setPlayers] = useState(() => {
    const game = readGame();
    return game?.players.filter((player) => !player.isBot) ?? readSavedLocalNames().map((name) => ({
      id: crypto.randomUUID(),
      name,
      score: 0,
    }));
  });
  const [botCount, setBotCount] = useState(() => {
    const game = readGame();
    if (typeof game?.botCount === "number") return game.botCount;
    const savedHumanCount = game?.players.filter((player) => !player.isBot).length ?? readSavedLocalNames().length;
    return savedHumanCount === 2 ? 1 : 0;
  });
  const [name, setName] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>(() => {
    const game = readGame();
    return game?.categoryIds?.length
      ? game.categoryIds
      : [game?.categoryId || "classic"];
  });
  const [spyCount, setSpyCount] = useState(1);
  const [editingDiscussionTime, setEditingDiscussionTime] = useState(false);
  const [discussionTimeDraft, setDiscussionTimeDraft] = useState("");
  const [discussionDurationSeconds, setDiscussionDurationSeconds] = useState(
    () => {
      const previousDuration = readGame()?.discussionDurationSeconds;
      return !previousDuration || previousDuration === 60
        ? DEFAULT_DISCUSSION_DURATION_SECONDS
        : previousDuration;
    },
  );
  const maxBotCount = Math.max(0, 15 - players.length);
  const maxSpyCount = Math.max(1, Math.floor((players.length + botCount) / 2));
  useEffect(() => {
    saveLocalNames(players.map((player) => player.name));
  }, [players]);
  useEffect(() => {
    setSpyCount((current) => Math.min(current, maxSpyCount));
  }, [maxSpyCount]);
  useEffect(() => {
    setBotCount((current) => Math.min(current, maxBotCount));
  }, [maxBotCount]);
  useEffect(() => {
    if (players.length === 2 && botCount === 0) setBotCount(1);
  }, [players.length]);
  function addPlayer(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim().slice(0, 20);
    if (
      !clean ||
      players.length + botCount >= 15 ||
      players.some((p) => p.name.toLowerCase() === clean.toLowerCase())
    )
      return;
    setPlayers([
      ...players,
      { id: crypto.randomUUID(), name: clean, score: 0 },
    ]);
    setName("");
  }
  function saveDiscussionTime() {
    const entered = Number(discussionTimeDraft);
    if (discussionTimeDraft.trim() && Number.isFinite(entered)) {
      setDiscussionDurationSeconds(
        Math.max(5, Math.min(600, Math.round(entered / 5) * 5)),
      );
    }
    setEditingDiscussionTime(false);
  }
  function begin() {
    startLocalGame(
      players,
      categoryIds,
      spyCount,
      discussionDurationSeconds,
      botCount,
    );
    navigate("/local/reveal");
  }
  function toggleCategory(categoryId: string) {
    setCategoryIds((current) =>
      current.includes(categoryId)
        ? current.length === 1
          ? current
          : current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
  }
  const namesAreValid =
    players.every((player) => player.name.trim()) &&
    new Set(players.map((player) => player.name.trim().toLowerCase())).size ===
      players.length;
  return (
    <section className="animate-page-enter flex-1 py-6">
      <Link
        className="btn btn-ghost btn-sm mb-6 px-0 text-base-content/70"
        to="/"
      >
        <ArrowLeft size={16} /> Back
      </Link>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        LOCAL · SAME DEVICE
      </div>
      <h1 className="mt-3 text-4xl font-extrabold leading-none tracking-tight">
        Gather your
        <br />
        <em className="font-serif font-semibold text-primary">players.</em>
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-base-content/70">
        Add everyone playing, then choose a category.
      </p>
      <div className="card mt-5 border border-base-content/10 bg-base-200">
        <div className="card-body gap-3 p-4">
          <div className="flex items-center justify-between text-xs font-extrabold tracking-widest">
            <span>
              PLAYERS{" "}
              <span className="badge badge-ghost badge-sm">
                {players.length} / 15
              </span>
            </span>
            <Users size={17} className="text-primary" />
          </div>
          <div className="divide-y divide-base-content/10">
            {players.map((player, index) => (
              <div className="flex h-11 items-center gap-3" key={player.id}>
                <span className="avatar placeholder">
                  <span className="grid size-8 place-items-center rounded-full bg-base-300 text-xs font-bold text-primary">
                    {player.name.trim()[0]?.toUpperCase() || "?"}
                  </span>
                </span>
                <input
                  className="input input-ghost input-sm min-w-0 flex-1"
                  aria-label={`Player ${index + 1} name`}
                  value={player.name}
                  maxLength={20}
                  onChange={(event) =>
                    setPlayers(
                      players.map((p) =>
                        p.id === player.id
                          ? { ...p, name: event.target.value }
                          : p,
                      ),
                    )
                  }
                />
                <button
                  className="btn btn-ghost btn-circle btn-xs"
                  aria-label={`Remove ${player.name || `player ${index + 1}`}`}
                  onClick={() =>
                    setPlayers(players.filter((p) => p.id !== player.id))
                  }
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
          <form className="join w-full" onSubmit={addPlayer}>
            <input
              className="input input-bordered join-item min-w-0 flex-1"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Add a player name"
              maxLength={20}
            />
            <button
              className="btn btn-primary join-item"
              disabled={players.length + botCount >= 15}
              aria-label="Add player"
            >
              <Plus size={18} />
            </button>
          </form>
        </div>
      </div>
      <div className="mt-6 mb-3 flex items-center justify-between text-[10px] font-extrabold tracking-widest">
        CHOOSE CATEGORIES{" "}
        <span className="text-[8px] text-base-content/50">
          ONE PICKED EACH ROUND
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {categories.map((category) => (
          <button
            key={category.id}
            className={`btn h-14 justify-start gap-2 border ${categoryIds.includes(category.id) ? "border-primary bg-primary/10 text-base-content" : "border-base-content/10 bg-base-200"}`}
            onClick={() => toggleCategory(category.id)}
          >
            <span className="text-lg">{category.icon}</span>
            <span className="text-xs">{category.name}</span>
            {categoryIds.includes(category.id) && (
              <span className="ml-auto text-primary">✓</span>
            )}
          </button>
        ))}
      </div>
      <div className="card mt-4 border border-base-content/10 bg-base-200">
        <div className="card-body flex-row items-center justify-between p-4">
          <div>
            <div className="text-[10px] font-extrabold tracking-widest">BOT PLAYERS</div>
            <p className="mt-1 text-xs text-base-content/60">Bots get a role and vote automatically.</p>
            <p className="mt-1 text-[10px] text-base-content/50">Up to {maxBotCount} bots fit with these players.</p>
          </div>
          <div className="join">
            <button className="btn btn-sm join-item" aria-label="Remove one bot" disabled={botCount <= 0} onClick={() => setBotCount((current) => Math.max(0, current - 1))}><Minus size={14} /></button>
            <span className="btn btn-sm join-item no-animation min-w-12">{botCount}</span>
            <button className="btn btn-sm join-item" aria-label="Add one bot" disabled={botCount >= maxBotCount} onClick={() => setBotCount((current) => Math.min(maxBotCount, current + 1))}><Plus size={14} /></button>
          </div>
        </div>
      </div>
      <div className="card mt-4 border border-base-content/10 bg-base-200">
        <div className="card-body flex-row items-center justify-between p-4">
          <div>
            <div className="text-[10px] font-extrabold tracking-widest">
              DISCUSSION TIME
            </div>
            <p className="mt-1 text-xs text-base-content/60">
              Adjust by 5 seconds or click the time to enter seconds.
            </p>
          </div>
          <div className="join">
            <button
              className="btn btn-sm join-item"
              aria-label="Reduce discussion time by five seconds"
              disabled={discussionDurationSeconds <= 5}
              onClick={() =>
                setDiscussionDurationSeconds(
                  Math.max(5, discussionDurationSeconds - 5),
                )
              }
            >
              <Minus size={14} />
            </button>
            {editingDiscussionTime ? (
              <input
                autoFocus
                type="number"
                min={5}
                max={600}
                step={5}
                className="input input-bordered input-sm join-item w-20 text-center"
                aria-label="Discussion time in seconds"
                value={discussionTimeDraft}
                onChange={(event) => setDiscussionTimeDraft(event.target.value)}
                onBlur={saveDiscussionTime}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") {
                    setDiscussionTimeDraft(String(discussionDurationSeconds));
                    setEditingDiscussionTime(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className="btn btn-sm join-item no-animation min-w-16"
                aria-label={`Edit discussion time, currently ${discussionDurationSeconds} seconds`}
                onClick={() => {
                  setDiscussionTimeDraft(String(discussionDurationSeconds));
                  setEditingDiscussionTime(true);
                }}
              >
                {String(Math.floor(discussionDurationSeconds / 60)).padStart(
                  2,
                  "0",
                )}
                :{String(discussionDurationSeconds % 60).padStart(2, "0")}
              </button>
            )}
            <button
              className="btn btn-sm join-item"
              aria-label="Add five seconds to discussion time"
              disabled={discussionDurationSeconds >= 600}
              onClick={() =>
                setDiscussionDurationSeconds(
                  Math.min(600, discussionDurationSeconds + 5),
                )
              }
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      </div>{" "}
      <div className="card mt-4 border border-base-content/10 bg-base-200">
        <div className="card-body flex-row items-center justify-between p-4">
          <div>
            <div className="text-[10px] font-extrabold tracking-widest">
              NUMBER OF SPIES
            </div>
            <p className="mt-1 text-xs text-base-content/60">
              Maximum: one spy for every two players.
            </p>
          </div>
          <div className="join">
            <button
              className="btn btn-sm join-item"
              aria-label="Remove one spy"
              disabled={spyCount <= 1}
              onClick={() => setSpyCount((current) => Math.max(1, current - 1))}
            >
              −
            </button>
            <span className="btn btn-sm join-item no-animation">
              {spyCount}
            </span>
            <button
              className="btn btn-sm join-item"
              aria-label="Add one spy"
              disabled={spyCount >= maxSpyCount}
              onClick={() => setSpyCount((current) => Math.min(maxSpyCount, current + 1))}
            >
              +
            </button>
          </div>
        </div>
      </div>
      <button
        className="btn btn-primary mt-4 w-full rounded-full"
        disabled={
          players.length < 2 || players.length + botCount < 3 || players.length + botCount > 15 || !namesAreValid || categoryIds.length === 0
        }
        onClick={begin}
      >
        Deal the roles <ArrowRight size={18} />
      </button>
    </section>
  );
}
