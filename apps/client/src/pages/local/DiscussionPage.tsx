import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, MessageCircle, ShieldAlert, Sparkles } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router";
import { categories } from "../../data/categories";
import {
  DEFAULT_DISCUSSION_DURATION_SECONDS,
  readGame,
  writeGame,
} from "../../game/local-game";
import {
  apiBaseUrl,
  apiFetch,
  getSession,
  saveSession,
  type Session,
} from "../../lib/api";
import { offlineBotReply } from "../../game/offline-bot-reply";
export function DiscussionPage() {
  const loaded = readGame();
  const [message, setMessage] = useState("");
  const [botReplyLoading, setBotReplyLoading] = useState(false);
  const [botReplyStatus, setBotReplyStatus] = useState("");
  const [wordGuess, setWordGuess] = useState("");
  const [guessFeedback, setGuessFeedback] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(
    DEFAULT_DISCUSSION_DURATION_SECONDS,
  );
  const navigate = useNavigate();
  const timerEnded = useRef(false);
  useEffect(() => {
    if (!loaded) return;
    let deadline = loaded.discussionEndsAt;
    if (!deadline) {
      deadline =
        Date.now() +
        (loaded.discussionDurationSeconds || DEFAULT_DISCUSSION_DURATION_SECONDS) *
          1000;
      loaded.discussionEndsAt = deadline;
      writeGame(loaded);
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !timerEnded.current) {
        timerEnded.current = true;
        navigate("/local/vote", { replace: true });
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [loaded?.discussionEndsAt, navigate]);
  if (!loaded) return <Navigate to="/local/setup" replace />;
  const game = loaded;
  game.spyGuessAttemptsUsed ??= 0;
  const guessesRemaining = Math.max(0, 3 - game.spyGuessAttemptsUsed);
  const category = categories.find((c) => c.id === game.categoryId)!;
  function toggle(id: string) {
    game.suspects = game.suspects.includes(id)
      ? game.suspects.filter((value) => value !== id)
      : [...game.suspects, id];
    writeGame(game);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!message.trim() || botReplyLoading) return;
    const senderName = from || game.players.find((player) => !player.isBot)?.name || game.players[0].name;
    const cleanMessage = message.trim();
    const taggedBot = game.players.find((player) => player.isBot && player.name === to);
    game.messages.push({
      from: senderName,
      to: to || undefined,
      text: cleanMessage,
    });
    writeGame(game);
    setMessage("");
    setBotReplyStatus("");
    if (!taggedBot) return;

    const isBotSpy = game.spyIds.includes(taggedBot.id);
    const localReply = () => offlineBotReply({
      isSpy: isBotSpy,
      message: cleanMessage,
      context: game.messages.slice(-10).map((item) => `${item.from}${item.to ? ` to @${item.to}` : ""}: ${item.text}`),
    });
    if (!navigator.onLine) {
      game.messages.push({ from: taggedBot.name, to: senderName, text: localReply() });
      writeGame(game);
      setBotReplyStatus("Hush Bot used an offline reply. The local game continues without internet.");
      return;
    }

    setBotReplyLoading(true);
    try {
      let session = getSession();
      if (!session) {
        const response = await fetch(`${apiBaseUrl}/api/auth/local`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XmlHttpRequest",
          },
          credentials: "include",
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({ displayName: senderName }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Could not start a local Hush session.");
        session = body as Session;
        saveSession(session);
      }

      const response = await apiFetch("bot/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(6500),
        body: JSON.stringify({
          botName: taggedBot.name,
          playerName: senderName,
          message: cleanMessage,
          context: game.messages.slice(-10).map((item) => `${item.from}${item.to ? ` to @${item.to}` : ""}: ${item.text}`),
          isSpy: isBotSpy,
          secretWord: isBotSpy ? undefined : game.word,
          category: category.name,
        }),
      }, session.accessToken);
      const body = await response.json() as { text?: string; message?: string };
      if (!response.ok || !body.text) throw new Error(body.message || "Hush Bot could not reply.");
      game.messages.push({ from: taggedBot.name, to: senderName, text: body.text });
      writeGame(game);
    } catch {
      game.messages.push({
        from: taggedBot.name,
        to: senderName,
        text: localReply(),
      });
      writeGame(game);
      setBotReplyStatus("Hush Bot used a built-in reply because the AI service was unavailable.");
    } finally {
      setBotReplyLoading(false);
    }
  }
  function submitWordGuess(event: FormEvent) {
    event.preventDefault();
    if (!wordGuess.trim() || game.spyGuessAttemptsUsed >= 3) return;
    game.spyGuessAttemptsUsed += 1;
    const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (normalize(wordGuess) === normalize(game.word)) {
      const pointsAwarded: Record<string, number> = {};
      game.players = game.players.map((player) => {
        const points = game.spyIds.includes(player.id) ? 2 : 0;
        pointsAwarded[player.id] = points;
        return { ...player, score: player.score + points };
      });
      game.result = { caught: [], counts: {}, spyGuessedWord: true, tieAfterRunoff: false, ballotsPlayed: 0, votes: [], pointsAwarded };
      writeGame(game);
      navigate("/local/result");
      return;
    }
    writeGame(game);
    setWordGuess("");
    const remaining = 3 - game.spyGuessAttemptsUsed;
    setGuessFeedback(`That wasn't the word. ${remaining} ${remaining === 1 ? "guess" : "guesses"} left.`);
  }
  return (
    <section className="animate-page-enter flex-1 py-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
            MISSION 01 · DISCUSSION
          </div>
          <h1 className="mt-3 text-4xl font-extrabold leading-none">
            Read the
            <br />
            <em className="font-serif font-semibold text-primary">room.</em>
          </h1>
        </div>
        <div className="badge badge-warning badge-outline mt-2 gap-2 text-xs">
          {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
          {String(secondsLeft % 60).padStart(2, "0")}
        </div>
        <span className="badge badge-outline mt-2 gap-2 text-[9px]">
          ● {game.players.length} PLAYERS
        </span>
      </div>
      <div className="alert my-4 border border-base-content/10 bg-base-200 text-sm">
        <span className="text-[9px] font-extrabold tracking-widest text-primary">
          CATEGORY
        </span>
        <strong>{category.name}</strong>
        <span className="ml-auto flex items-center gap-1 text-[9px] text-base-content/60">
          <EyeOffIcon /> Secret hidden
        </span>
      </div>
      <div className="card mb-3 border border-secondary/30 bg-secondary/5">
        <div className="card-body gap-2 p-4 text-left">
          <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest text-secondary">
            <Sparkles size={15} /> GUESS THE WORD · {guessesRemaining} SHARED {guessesRemaining === 1 ? "TRY" : "TRIES"} LEFT
          </div>
          <p className="text-xs text-base-content/70">Anyone can submit a guess. If the word is correct, the spy team wins immediately.</p>
          <form className="join w-full" onSubmit={submitWordGuess}>
            <input
              className="input input-bordered join-item min-w-0 flex-1"
              value={wordGuess}
              onChange={(event) => setWordGuess(event.target.value)}
              maxLength={160}
              placeholder="Enter a word guess"
              aria-label="Guess the secret word"
            />
            <button className="btn btn-secondary join-item" disabled={!wordGuess.trim() || game.spyGuessAttemptsUsed >= 3}>Guess</button>
          </form>
          {guessFeedback && <p className="text-xs text-base-content/70">{guessFeedback}</p>}
          {game.spyGuessAttemptsUsed >= 3 && <p className="text-xs text-base-content/60">All three guesses have been used.</p>}
        </div>
      </div>
      <div className="card mb-3 border border-base-content/10 bg-base-200">
        <div className="card-body gap-3 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest">
              <ShieldAlert size={16} className="text-secondary" /> PUBLIC
              SUSPECTS
            </span>
            <span className="text-[8px] font-bold tracking-widest text-base-content/50">
              VISIBLE TO EVERYONE
            </span>
          </div>
          <p className="-mt-2 text-[10px] text-base-content/60">
            Mark anyone who seems suspicious. You can change this at any time.
          </p>
          <div className="flex flex-wrap gap-2">
            {game.players.map((player) => (
              <button
                key={player.id}
                className={`btn btn-sm rounded-full ${game.suspects.includes(player.id) ? "btn-secondary" : "btn-ghost border border-base-content/15"}`}
                onClick={() => toggle(player.id)}
              >
                <span className="avatar placeholder">
                  <span className="grid size-5 place-items-center rounded-full bg-base-300 text-[9px] text-primary">
                    {player.name[0]}
                  </span>
                </span>
                {player.name}
                {player.isBot && <span className="badge badge-secondary badge-xs">BOT</span>}
                {game.suspects.includes(player.id) && " •"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="card mb-3 border border-base-content/10 bg-base-200">
        <div className="card-body gap-2 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest">
              <MessageCircle size={16} className="text-primary" /> ROOM CHAT
            </span>
            <span className="text-[8px] font-bold tracking-widest text-base-content/50">
              ASK · TAG · REPLY
            </span>
          </div>
          <div className="flex h-44 flex-col gap-3 overflow-y-auto py-2">
            {game.messages.length === 0 ? (
              <div className="m-auto text-center text-[11px] leading-relaxed text-base-content/60">
                Ask someone a question to get started.
                <br />
                <span className="text-base-content/45">
                  Choose a player to tag them.
                </span>
              </div>
            ) : (
              game.messages.map((item, index) => (
                <div className="flex items-start gap-2" key={index}>
                  <span className="avatar placeholder">
                    <span className="grid size-7 place-items-center rounded-full bg-base-300 text-[10px] font-bold text-primary">
                      {item.from[0]}
                    </span>
                  </span>
                  <div className="rounded-box bg-base-100 px-3 py-2">
                    <strong className="text-[10px]">
                      {item.from}
                      {item.to && (
                        <span className="text-primary"> → @{item.to}</span>
                      )}
                    </strong>
                    <p className="mt-1 text-xs leading-relaxed">{item.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>
          {botReplyLoading && <p className="text-xs text-base-content/60">Hush Bot is thinking…</p>}
          {botReplyStatus && <p className="text-xs text-base-content/60">{botReplyStatus}</p>}
          <form
            className="flex flex-wrap gap-2 border-t border-base-content/10 pt-3"
            onSubmit={send}
          >
            <select
              className="select select-bordered select-sm flex-1"
              aria-label="Your name"
              value={from}
              disabled={botReplyLoading}
              onChange={(e) => setFrom(e.target.value)}
            >
              <option value="">As player</option>
              {game.players.filter((p) => !p.isBot).map((p) => (
                <option key={p.id}>{p.name}</option>
              ))}
            </select>
            <select
              className="select select-bordered select-sm flex-1"
              aria-label="Tag a player"
              value={to}
              disabled={botReplyLoading}
              onChange={(e) => setTo(e.target.value)}
            >
              <option value="">Tag player</option>
              {game.players.map((p) => (
                <option key={p.id}>{p.name}</option>
              ))}
            </select>
            <div className="join w-full">
              <input
                className="input input-bordered join-item min-w-0 flex-1"
                value={message}
                disabled={botReplyLoading}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ask a question…"
              />
              <button
                className="btn btn-primary join-item"
                aria-label="Send message"
                disabled={botReplyLoading}
              >
                ↗
              </button>
            </div>
          </form>
        </div>
      </div>
      <Link className="btn btn-primary w-full rounded-full" to="/local/vote">
        Move to voting <ArrowRight size={18} />
      </Link>
    </section>
  );
}
function EyeOffIcon() {
  return <span aria-hidden="true">◉</span>;
}
