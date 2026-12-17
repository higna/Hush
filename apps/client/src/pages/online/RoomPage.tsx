import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Crown,
  Link2,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  ShieldAlert,
  UserMinus,
  Users,
} from "lucide-react";
import { Navigate, useNavigate, useParams } from "react-router";
import { io } from "socket.io-client";
import toast from "react-hot-toast";
import { categories } from "../../data/categories";
import { readSavedLocalNames, rememberLocalName, renameSavedLocalName } from "../../game/local-roster";
import {
  apiBaseUrl,
  apiFetch,
  addLocalDevicePlayer,
  getSession,
  readLocalDevicePlayers,
  removeLocalDevicePlayer,
  refreshSession,
  updateLocalDevicePlayerName,
  type Session,
} from "../../lib/api";

type Player = { id: string; name: string; score: number; online: boolean; isBot?: boolean };
type Room = {
  code: string;
  hostUserId: string | null;
  hostElectionOpen: boolean;
  mode: "online" | "local";
  categoryIds: string[];
  spyCount: number;
  botCount: number;
  discussionDurationSeconds: number;
  discussionEndsAt: string | null;
  phase: string;
  missionNumber: number;
  players: Player[];
};
type Role = {
  isSpy: boolean;
  word: string | null;
  categoryId: string;
  phase: string;
  hasVoted?: boolean;
  votesSubmitted?: number;
  requiredVotes?: number;
  ballotNumber?: number;
  accusationNumber?: number;
  accusationCount?: number;
  isRunoff?: boolean;
  isAccused?: boolean;
  accusedPlayerIds?: string[];
  ballotCandidateIds?: string[];
  spyGuessAttemptsRemaining?: number;
  hasRevealed?: boolean;
  revealedCount?: number;
  requiredRevealCount?: number;
};
type Message = {
  id: string;
  fromId: string;
  from: string;
  toId: string | null;
  to: string | null;
  text: string;
  at: string;
};
type Suspect = {
  fromId: string;
  from: string;
  targetId: string;
  target: string;
};
type Result = {
  phase: string;
  secret: string;
  category: string;
  spies: Array<{ id: string; name: string }>;
  caught: string[];
  accused?: string[];
  players: Player[];
  counts: Record<string, number>;
  votes?: Array<{ voterId: string; targetId: string; ballotNumber: number }>;
  pointsAwarded?: Record<string, number>;
  spyGuessedWord?: boolean;
  tieAfterRunoff?: boolean;
  guessedBy?: string | null;
};

function formatDuration(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function revealProgressKey(code: string, missionNumber: number) {
  return `hush_reveal_ready:${code.toUpperCase()}:${missionNumber}`;
}

function readRevealProgress(code: string, missionNumber: number) {
  try {
    return JSON.parse(localStorage.getItem(revealProgressKey(code, missionNumber)) || "[]") as string[];
  } catch {
    return [];
  }
}

export function RoomPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [room, setRoom] = useState<Room | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [suspects, setSuspects] = useState<Suspect[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [botVoteRevealDismissed, setBotVoteRevealDismissed] = useState(false);
  const [candidates, setCandidates] = useState<Player[]>([]);
  const [message, setMessage] = useState("");
  const [spyGuess, setSpyGuess] = useState("");
  const [spyGuessFeedback, setSpyGuessFeedback] = useState("");
  const [tag, setTag] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerEmail, setNewPlayerEmail] = useState("");
  const [playerAddedNotice, setPlayerAddedNotice] = useState("");
  const [editingDiscussionTime, setEditingDiscussionTime] = useState(false);
  const [discussionTimeDraft, setDiscussionTimeDraft] = useState("");
  const [error, setError] = useState("");
  const [session, setSession] = useState<Session | null>(getSession);
  const activeSessionIdRef = useRef(session?.user.id || null);
  activeSessionIdRef.current = session?.user.id || null;
  const [deviceProfiles, setDeviceProfiles] = useState(() => readLocalDevicePlayers(code));
  const [deviceReadyIds, setDeviceReadyIds] = useState<string[]>([]);
  const [roleRevealed, setRoleRevealed] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerNameDraft, setPlayerNameDraft] = useState("");
  const [savedLocalNames, setSavedLocalNames] = useState(readSavedLocalNames);
  const [sessionChecked, setSessionChecked] = useState(() =>
    Boolean(getSession()),
  );
  const [categorySelection, setCategorySelection] = useState<string[]>([
    "classic",
  ]);
  const [categorySelectionDirty, setCategorySelectionDirty] = useState(false);
  const [timerRemaining, setTimerRemaining] = useState(60);
  const timerTriggeredRef = useRef<string | null>(null);
  const roleContextRef = useRef("");
  const autoRevealContinueRef = useRef(false);
  const roomPlayers = room?.players || [];
  const roomDeviceProfiles = deviceProfiles
    .filter((profile) =>
      roomPlayers.some((player) => player.id === profile.session.user.id && player.online),
    )
    .sort(
      (a, b) =>
        roomPlayers.findIndex((player) => player.id === a.session.user.id) -
        roomPlayers.findIndex((player) => player.id === b.session.user.id),
    );
  const roomDeviceProfileIds = roomDeviceProfiles
    .map((profile) => profile.session.user.id)
    .join(":");
  const botVotesForResult = result?.votes?.filter((vote) =>
    roomPlayers.some((player) => player.id === vote.voterId && player.isBot),
  ) ?? [];
  const showBotVoteReveal = room?.phase === "result"
    && Boolean(result)
    && botVotesForResult.length > 0
    && !botVoteRevealDismissed;
  useEffect(() => {
    const update = () => setSession(getSession());
    window.addEventListener("hush-session-change", update);
    if (!getSession())
      void refreshSession().then((restored) => {
        setSession(restored);
        setSessionChecked(true);
      });
    return () => window.removeEventListener("hush-session-change", update);
  }, []);
  useEffect(() => {
    setDeviceProfiles(readLocalDevicePlayers(code));
  }, [code]);
  useEffect(() => {
    if (room?.phase === "lobby") {
      localStorage.removeItem(revealProgressKey(code, room.missionNumber));
    }
  }, [code, room?.phase, room?.missionNumber]);
  useEffect(() => {
    if (room?.mode !== "local" || room.phase !== "reveal") return;
    setDeviceReadyIds(readRevealProgress(code, room.missionNumber));
  }, [code, room?.missionNumber, room?.mode, room?.phase]);
  useEffect(() => {
    if (room?.mode !== "local" || room.phase !== "reveal") return;
    const nextProfile = roomDeviceProfiles.find(
      (profile) => !deviceReadyIds.includes(profile.session.user.id),
    );
    if (nextProfile && nextProfile.session.user.id !== session?.user.id) {
      setRole(null);
      setRoleRevealed(false);
      setSession(nextProfile.session);
    }
  }, [room?.mode, room?.phase, roomDeviceProfileIds, deviceReadyIds, session?.user.id]);
  useEffect(() => {
    if (
      room?.mode !== "local" ||
      room.phase !== "reveal" ||
      !role?.hasRevealed ||
      !roomDeviceProfiles.some((profile) => profile.session.user.id === session?.user.id) ||
      deviceReadyIds.includes(session?.user.id || "")
    ) return;
    const ready = [...deviceReadyIds, session!.user.id];
    localStorage.setItem(revealProgressKey(code, room.missionNumber), JSON.stringify(ready));
    setDeviceReadyIds(ready);
  }, [code, room?.mode, room?.phase, room?.missionNumber, roomDeviceProfileIds, role?.hasRevealed, deviceReadyIds, session?.user.id]);
  useEffect(() => {
    if (room && !categorySelectionDirty)
      setCategorySelection(
        room.categoryIds?.length ? room.categoryIds : ["classic"],
      );
  }, [room?.categoryIds, categorySelectionDirty]);
  const request = useCallback(
    async (path: string, method = "GET", body?: unknown) => {
      const response = await apiFetch(path, {
        method,
        headers:
          body === undefined
            ? undefined
            : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }, session?.accessToken);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Request failed.");
      return data;
    },
    [session?.accessToken],
  );
  const load = useCallback(async () => {
    if (!session) return;
    try {
      const current = (await request(`rooms/${code}`)) as Room;
      setRoom(current);
      setError("");
      const roleContext = `${current.missionNumber}:${session.user.id}`;
      if (roleContextRef.current !== roleContext) {
        roleContextRef.current = roleContext;
        setRoleRevealed(false);
        setRole(null);
      }
      if (current.phase !== "lobby") {
        const privateRole = (await request(`rooms/${code}/role`)) as Role;
        if (activeSessionIdRef.current !== session.user.id) return;
        setRole(privateRole);
      } else {
        setRole(null);
        setResult(null);
      }
      if (current.phase === "discussion") {
        setMessages((await request(`rooms/${code}/chat`)) as Message[]);
        setSuspects((await request(`rooms/${code}/suspects`)) as Suspect[]);
      }
      if (current.phase === "result")
        setResult((await request(`rooms/${code}/result`)) as Result);
      if (current.hostElectionOpen) {
        setCandidates(
          (await request(`rooms/${code}/election/candidates`)) as Player[],
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load this room.");
    }
  }, [code, request, session]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (room?.phase !== "result") setBotVoteRevealDismissed(false);
  }, [room?.phase, room?.missionNumber]);
  useEffect(() => {
    const endAt = room?.discussionEndsAt;
    if (room?.phase !== "discussion" || !endAt) return;
    const update = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(endAt).getTime() - Date.now()) / 1000),
      );
      setTimerRemaining(remaining);
      if (remaining === 0 && timerTriggeredRef.current !== endAt) {
        timerTriggeredRef.current = endAt;
        void request(`rooms/${code}/voting/start`, "POST")
          .then(() => load())
          .catch((e) => {
            timerTriggeredRef.current = null;
            setError(
              e instanceof Error ? e.message : "Could not start voting.",
            );
          });
      }
    };
    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [room?.phase, room?.discussionEndsAt, code, request, load]);
  useEffect(() => {
    if (!session) return;
    const socket = io(apiBaseUrl, { auth: { token: session.accessToken } });
    socket.on("connect", () => socket.emit("room:subscribe", { code }));
    socket.on("room:changed", () => void load());
    socket.on("connect_error", () => {
      setError("Live updates reconnecting…");
      void refreshSession().then((renewed) => {
        if (renewed) setSession(renewed);
      });
    });
    return () => {
      socket.emit("room:unsubscribe", { code });
      socket.disconnect();
    };
  }, [code, load, session]);
  useEffect(() => {
    if (room?.phase !== "reveal") {
      autoRevealContinueRef.current = false;
      return;
    }
    if (
      room?.phase === "reveal" &&
      role?.hasRevealed &&
      !autoRevealContinueRef.current &&
      role.revealedCount !== undefined &&
      role.requiredRevealCount !== undefined &&
      role.revealedCount >= role.requiredRevealCount
    ) {
      autoRevealContinueRef.current = true;
      void request(`rooms/${code}/rounds/reveal/continue`, "POST").then(load).catch((e) =>
        {
          autoRevealContinueRef.current = false;
          setError(e instanceof Error ? e.message : "Could not continue to discussion.");
        },
      );
    }
  }, [room?.phase, role?.hasRevealed, role?.revealedCount, role?.requiredRevealCount, code, request, load]);
  if (!sessionChecked)
    return (
      <section className="flex flex-1 items-center justify-center py-12">
        <span
          className="loading loading-spinner text-primary"
          aria-label="Restoring your sign-in"
        />
      </section>
    );
  if (!session) return <Navigate to="/online" replace />;
  const host = room?.hostUserId === session.user.id;
  const currentDeviceIndex = roomDeviceProfiles.findIndex(
    (profile) => profile.session.user.id === session.user.id,
  );
  const currentDevicePlayerName =
    room?.players.find((player) => player.id === session.user.id)?.name || session.user.name;
  const hasNextDevicePlayer = roomDeviceProfiles.some(
    (profile) =>
      profile.session.user.id !== session.user.id &&
      !deviceReadyIds.includes(profile.session.user.id),
  );
  const rotatingSharedDevice = room?.mode === "local" && roomDeviceProfiles.length > 1;
  const category =
    categories.find(
      (item) => item.id === (role?.categoryId || room?.categoryIds[0]),
    ) || categories[0];
  const selectedCategoryIds = room?.categoryIds?.length
    ? room.categoryIds
    : ["classic"];
  const selectedCategoryNames = selectedCategoryIds
    .map((id) => categories.find((item) => item.id === id)?.name)
    .filter(Boolean)
    .join(", ");
  const categorySelectionChanged =
    categorySelection.length !== selectedCategoryIds.length ||
    categorySelection.some((id) => !selectedCategoryIds.includes(id));
  const maxSpyCount = Math.max(
    1,
    Math.floor((room?.players.filter((player) => player.online).length || 0) / 2),
  );
  const maxBotCount = Math.max(0, 15 - (room?.players.filter((player) => !player.isBot).length || 0));
  const displayedSpyCount = room?.spyCount || 1;
  function switchLocalPlayer(userId: string) {
    const profile = roomDeviceProfiles.find(
      (item) => item.session.user.id === userId,
    );
    if (!profile || profile.session.user.id === session?.user.id) return;
    setRole(null);
    setRoleRevealed(false);
    setSpyGuess("");
    setSpyGuessFeedback("");
    setSession(profile.session);
  }
  function toggleCategory(categoryId: string) {
    setCategorySelection((current) =>
      current.includes(categoryId)
        ? current.length === 1
          ? current
          : current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
    setCategorySelectionDirty(true);
  }
  async function saveCategorySelection() {
    if (!room) return;
    try {
      setError("");
      const updated = (await request(`rooms/${code}/settings`, "PUT", {
        categoryIds: categorySelection,
        spyCount: room.spyCount,
        botCount: room.botCount,
        discussionDurationSeconds: room.discussionDurationSeconds,
      })) as Room;
      setRoom(updated);
      setCategorySelectionDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save categories.");
    }
  }
  async function startRound() {
    if (!room) return;
    try {
      setError("");
      if (categorySelectionChanged) {
        const updated = (await request(`rooms/${code}/settings`, "PUT", {
          categoryIds: categorySelection,
          spyCount: room.spyCount,
          botCount: room.botCount,
          discussionDurationSeconds: room.discussionDurationSeconds,
        })) as Room;
        setRoom(updated);
        setCategorySelectionDirty(false);
      }
      await request(`rooms/${code}/rounds/start`, "POST");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the round.");
    }
  }
  async function confirmReveal() {
    if (!session) return;
    const activeUserId = session.user.id;
    try {
      setError("");
      setRoleRevealed(false);
      const status = (await request(`rooms/${code}/rounds/reveal/continue`, "POST")) as {
        phase: string;
        revealedCount: number;
        requiredRevealCount: number;
      };
      if (room?.mode === "local") {
        const ready = [...new Set([...deviceReadyIds, activeUserId])];
        localStorage.setItem(revealProgressKey(code, room.missionNumber), JSON.stringify(ready));
        setDeviceReadyIds(ready);
      }
      setRole((current) => current ? {
        ...current,
        hasRevealed: true,
        phase: status.phase,
        revealedCount: status.revealedCount,
        requiredRevealCount: status.requiredRevealCount,
      } : current);
      if (status.phase === "discussion") await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not continue to discussion.");
    }
  }
  function setDiscussionTime(seconds: number) {
    if (!room) return;
    void act(`rooms/${code}/settings`, "PUT", {
      categoryIds: room.categoryIds,
      spyCount: room.spyCount,
      botCount: room.botCount,
      discussionDurationSeconds: Math.max(5, Math.min(600, seconds)),
    });
  }
  function saveDiscussionTime() {
    const entered = Number(discussionTimeDraft);
    if (discussionTimeDraft.trim() && Number.isFinite(entered)) {
      const seconds = Math.max(5, Math.min(600, Math.round(entered / 5) * 5));
      setDiscussionTime(seconds);
    }
    setEditingDiscussionTime(false);
  }
  function setRoomSpyCount(spyCount: number) {
    if (!room) return;
    void act(`rooms/${code}/settings`, "PUT", {
      categoryIds: room.categoryIds,
      spyCount: Math.max(1, Math.min(maxSpyCount, spyCount)),
      botCount: room.botCount,
      discussionDurationSeconds: room.discussionDurationSeconds,
    });
  }
  function setRoomBotCount(botCount: number) {
    if (!room) return;
    void act(`rooms/${code}/settings`, "PUT", {
      categoryIds: room.categoryIds,
      spyCount: room.spyCount,
      botCount: Math.max(0, Math.min(maxBotCount, botCount)),
      discussionDurationSeconds: room.discussionDurationSeconds,
    });
  }
  async function act(path: string, method = "POST", body?: unknown) {
    try {
      setError("");
      await request(path, method, body);
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete action.");
      return false;
    }
  }
  async function renameLocalPlayer(playerId: string) {
    if (!playerNameDraft.trim()) return;
    const updated = await act(`rooms/${code}/players/${playerId}`, "PATCH", {
      displayName: playerNameDraft.trim(),
    });
    if (updated) {
      const previousName = room?.players.find((player) => player.id === playerId)?.name;
      updateLocalDevicePlayerName(code, playerId, playerNameDraft.trim());
      if (previousName) renameSavedLocalName(previousName, playerNameDraft.trim());
      setSavedLocalNames(readSavedLocalNames());
      setDeviceProfiles(readLocalDevicePlayers(code));
      setEditingPlayerId(null);
    }
  }
  async function removeLocalPlayer(player: Player) {
    toast.custom((notification) => (
      <div className="flex max-w-sm items-center gap-3 rounded-2xl border border-base-content/10 bg-base-100 p-4 text-sm shadow-xl">
        <span className="flex-1">Remove <strong>{player.name}</strong> from this local room?</span>
        <button
          className="btn btn-error btn-xs rounded-full"
          onClick={() => {
            toast.dismiss(notification.id);
            void (async () => {
              const removed = await act(`rooms/${code}/players/${player.id}`, "DELETE");
              if (!removed) return;
              removeLocalDevicePlayer(code, player.id);
              setDeviceProfiles(readLocalDevicePlayers(code));
            })();
          }}
          type="button"
        >Remove</button>
        <button className="btn btn-ghost btn-xs rounded-full" onClick={() => toast.dismiss(notification.id)} type="button">Cancel</button>
      </div>
    ), { duration: Infinity, position: "top-center" });
  }
  async function addLocalWifiPlayer(event: FormEvent) {
    event.preventDefault();
    const displayName = newPlayerName.trim();
    if (!displayName || !room || room.players.length >= 15) return;
    if (room.players.some((player) => player.name.toLowerCase() === displayName.toLowerCase())) {
      setError("A player with that name is already in this room.");
      return;
    }
    try {
      setError("");
      const profileResponse = await fetch(`${apiBaseUrl}/api/auth/local`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XmlHttpRequest",
        },
        body: JSON.stringify({ displayName }),
      });
      const profile = await profileResponse.json() as Session & { message?: string };
      if (!profileResponse.ok) throw new Error(profile.message || "Could not add this player.");
      const joinResponse = await fetch(`${apiBaseUrl}/api/rooms/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${profile.accessToken}`,
        },
        body: JSON.stringify({ code }),
      });
      const joined = await joinResponse.json() as { message?: string };
      if (!joinResponse.ok) throw new Error(joined.message || "Could not add this player to the room.");
      addLocalDevicePlayer(code, profile);
      rememberLocalName(displayName);
      setSavedLocalNames(readSavedLocalNames());
      setDeviceProfiles(readLocalDevicePlayers(code));
      setNewPlayerName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this player.");
    }
  }
  async function addOnlinePlayer(event: FormEvent) {
    event.preventDefault();
    const email = newPlayerEmail.trim();
    if (!email || !room || room.players.length >= 15) return;
    try {
      setError("");
      setPlayerAddedNotice("");
      const updated = (await request(`rooms/${code}/players`, "POST", { email })) as Room;
      setRoom(updated);
      setNewPlayerEmail("");
      setPlayerAddedNotice(
        room.mode === "local"
          ? "Player reserved. Share the Local Wi-Fi link; signing in with this Gmail will claim their seat."
          : "Player added. Share the room code so they can sign in and join.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this player.");
    }
  }
  async function leave() {
    await act(`rooms/${code}/leave`);
    navigate(room?.mode === "local" ? "/local/wifi" : "/online");
  }
  async function sendChat(event: FormEvent) {
    event.preventDefault();
    if (!message.trim()) return;
    await act(`rooms/${code}/chat`, "POST", {
      text: message.trim(),
      taggedUserId: tag || undefined,
    });
    setMessage("");
  }
  async function submitSpyGuess(event: FormEvent) {
    event.preventDefault();
    if (!spyGuess.trim() || (role?.spyGuessAttemptsRemaining || 0) <= 0) return;
    try {
      setError("");
      const response = await request(`rooms/${code}/spy-guess`, "POST", { guess: spyGuess.trim() }) as {
        correct: boolean;
        attemptsRemaining: number;
      };
      setSpyGuess("");
      setSpyGuessFeedback(response.correct
        ? "Correct. The spy team wins this round."
        : `Not the word. ${response.attemptsRemaining} ${response.attemptsRemaining === 1 ? "guess" : "guesses"} left for the spy team.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit the spy's guess.");
    }
  }
  const marksFor = (targetId: string) =>
    suspects.filter((s) => s.targetId === targetId);
  return (
    <section className="animate-page-enter flex-1 py-6">
      <button
        className="btn btn-ghost btn-sm mb-5 px-0 text-base-content/70"
        onClick={() => void leave()}
      >
        <ArrowLeft size={16} /> Leave room
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
            {room?.mode === "local" ? "LOCAL WI-FI ROOM" : "ONLINE ROOM"} ·
            MISSION {String(room?.missionNumber || 1).padStart(2, "0")}
          </div>
          <h1 className="mt-2 text-3xl font-extrabold">
            {room?.phase === "lobby"
              ? "The lobby"
              : room?.phase === "reveal"
                ? "Check your role"
              : room?.phase === "discussion"
                ? "Read the room"
                : room?.phase === "voting"
                  ? "Cast your vote"
                  : "Mission results"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-box border border-primary/30 bg-primary/10 px-3 py-2">
            <span className="text-[8px] font-extrabold tracking-widest text-base-content/60">
              CODE
            </span>
            <strong className="text-lg tracking-widest text-primary">
              {code}
            </strong>
          </div>
          <div className="join">
            <button
              className="btn btn-sm join-item gap-1 normal-case"
              onClick={() => void navigator.clipboard?.writeText(code)}
              aria-label="Copy room code"
              title="Copy room code"
            >
              <Copy size={14} /> Copy code
            </button>
            <button
              className="btn btn-sm join-item gap-1 normal-case"
              onClick={() =>
                void navigator.clipboard?.writeText(
                  `${location.origin}${room?.mode === "local" ? "/local/wifi?room=" + code : "/online?room=" + code}`,
                )
              }
              aria-label="Copy invite link"
              title="Copy invite link"
            >
              <Link2 size={14} /> Copy link
            </button>
          </div>
        </div>
      </div>
      {error && <div className="alert alert-error mt-3 text-xs">{error}</div>}
      {playerAddedNotice && <div className="alert alert-success mt-3 text-xs">{playerAddedNotice}</div>}
      {room?.mode === "local" && room.phase !== "reveal" && (
        <div className="card mt-3 border border-primary/20 bg-primary/5">
          <div className="card-body gap-2 p-3">
            <label
              className="text-[10px] font-extrabold tracking-widest text-primary"
              htmlFor="local-player-profile"
            >
              THIS DEVICE IS PLAYING AS
            </label>
            <select
              id="local-player-profile"
              className="select select-bordered select-sm w-full"
              value={session.user.id}
              onChange={(event) => switchLocalPlayer(event.target.value)}
            >
              {roomDeviceProfiles.map((profile) => {
                const player = room.players.find(
                  (item) => item.id === profile.session.user.id,
                );
                return (
                  <option key={profile.session.user.id} value={profile.session.user.id}>
                    {player?.name || profile.session.user.name}
                  </option>
                );
              })}
            </select>
            <p className="text-[10px] text-base-content/60">
              Share this device by switching profiles between turns. Each player has a private role and vote.
            </p>
          </div>
        </div>
      )}
      {room?.phase === "lobby" && (
        <>
          <div className="card mt-4 border border-base-content/10 bg-base-200">
            <div className="card-body p-4">
              <div className="mb-2 flex items-center justify-between text-[10px] font-extrabold tracking-widest">
                <span>
                  PLAYERS{" "}
                  <span className="badge badge-ghost badge-sm">
                    {room.players.length} / 15
                  </span>
                </span>
                <Users size={17} className="text-primary" />
              </div>
              {room.mode === "local" && host && (
                <form className="join mb-3 w-full" onSubmit={addLocalWifiPlayer}>
                  <input
                    className="input input-bordered join-item min-w-0 flex-1"
                    value={newPlayerName}
                    onChange={(event) => setNewPlayerName(event.target.value.slice(0, 20))}
                    placeholder="Add a player by name"
                    aria-label="New local player name"
                    list="hush-saved-player-names"
                    maxLength={20}
                  />
                  <button
                    className="btn btn-primary join-item"
                    disabled={room.players.length >= 15 || !newPlayerName.trim()}
                  >
                    <Users size={15} /> Add
                  </button>
                  <datalist id="hush-saved-player-names">
                    {savedLocalNames.map((savedName) => (
                      <option key={savedName} value={savedName} />
                    ))}
                  </datalist>
                </form>
              )}
              {host && (
                <>
                  <form className="join mb-1 w-full" onSubmit={addOnlinePlayer}>
                    <input
                      className="input input-bordered join-item min-w-0 flex-1"
                      type="email"
                      value={newPlayerEmail}
                      onChange={(event) => setNewPlayerEmail(event.target.value)}
                      placeholder="Add a Google account by email"
                      aria-label="Google account email to add"
                      maxLength={320}
                    />
                    <button
                      className="btn btn-primary join-item"
                      disabled={room.players.length >= 15 || !newPlayerEmail.trim()}
                    >
                      <Users size={15} /> Add
                    </button>
                  </form>
                  <p className="mb-2 text-[10px] text-base-content/55">
                    {room.mode === "local"
                      ? "They can open this Local Wi-Fi room on their phone and join with their Google account."
                      : "They need to sign in with Google, then join with this room code."}
                  </p>
                </>
              )}
              {room.players.map((player) => (
                <div
                  className="flex items-center gap-3 border-t border-base-content/10 py-2"
                  key={player.id}
                >
                  <span className="avatar placeholder">
                    <span className="grid size-8 place-items-center rounded-full bg-base-300 text-primary">
                      {player.name[0]}
                    </span>
                  </span>
                  {editingPlayerId === player.id ? (
                    <form
                      className="join min-w-0 flex-1"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void renameLocalPlayer(player.id);
                      }}
                    >
                      <input
                        className="input input-bordered input-sm join-item min-w-0 flex-1"
                        value={playerNameDraft}
                        onChange={(event) =>
                          setPlayerNameDraft(event.target.value.slice(0, 20))
                        }
                        aria-label={`Rename ${player.name}`}
                        maxLength={20}
                        autoFocus
                      />
                      <button className="btn btn-primary btn-sm join-item">
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm join-item"
                        onClick={() => setEditingPlayerId(null)}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <strong className="min-w-0 flex-1 text-sm">
                      {player.name}
                      {player.id === session.user.id ? " (you)" : ""}
                    </strong>
                  )}
                  {player.isBot && <span className="badge badge-secondary badge-sm">BOT</span>}
                  {room.mode === "local" && host && !player.isBot && (
                      <div className="flex items-center gap-1">
                        <button
                          className="btn btn-ghost btn-xs"
                          aria-label={`Rename ${player.name}`}
                          onClick={() => {
                            setEditingPlayerId(player.id);
                            setPlayerNameDraft(player.name);
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        {player.id !== room.hostUserId && (
                          <button
                            className="btn btn-ghost btn-xs text-error"
                            aria-label={`Remove ${player.name}`}
                            onClick={() => void removeLocalPlayer(player)}
                          >
                            <UserMinus size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  {player.id === room.hostUserId && (
                    <span className="badge badge-outline badge-sm ml-auto gap-1 text-primary">
                      <Crown size={12} /> HOST
                    </span>
                  )}
                  <span
                    className={`badge badge-xs ${player.online ? "badge-success" : "badge-error"}`}
                  />
                </div>
              ))}
            </div>
          </div>
          {host && (
            <div className="card mt-3 border border-base-content/10 bg-base-200">
              <div className="card-body gap-3 p-4">
                <div className="flex justify-between text-[10px] font-extrabold tracking-widest">
                  HOST SETTINGS{" "}
                  <span className="text-primary">YOU PLAY TOO</span>
                </div>
                <fieldset className="form-control">
                  <legend className="label mb-1 text-xs font-medium">
                    Secret categories
                  </legend>
                  <p className="-mt-1 mb-2 text-[10px] text-base-content/60">
                    Choose one or more. A category is picked randomly each
                    round.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {categories.map((item) => (
                      <label
                        key={item.id}
                        className="flex cursor-pointer items-center gap-2 rounded-box border border-base-content/10 bg-base-100 px-2 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          className="checkbox checkbox-primary checkbox-sm"
                          checked={categorySelection.includes(item.id)}
                          disabled={
                            categorySelection.length === 1 &&
                            categorySelection.includes(item.id)
                          }
                          onChange={() => toggleCategory(item.id)}
                        />
                        <span>{item.name}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm mt-2"
                    disabled={!categorySelectionChanged}
                    onClick={() => void saveCategorySelection()}
                  >
                    Save categories
                  </button>
                </fieldset>
                <div className="flex items-center justify-between rounded-box bg-base-100 p-3">
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest">BOT PLAYERS</div>
                    <p className="mt-1 text-xs text-base-content/60">Bots use public chat and suspicion marks to infer a vote. Each bot only knows its own role.</p>
                    <p className="mt-1 text-[10px] text-base-content/50">Up to {maxBotCount} bots fit in this room.</p>
                  </div>
                  <div className="join">
                    <button className="btn btn-sm join-item" aria-label="Remove one bot" disabled={room.botCount <= 0} onClick={() => setRoomBotCount(room.botCount - 1)}><Minus size={14} /></button>
                    <span className="btn btn-sm join-item no-animation min-w-12">{room.botCount}</span>
                    <button className="btn btn-sm join-item" aria-label="Add one bot" disabled={room.botCount >= maxBotCount} onClick={() => setRoomBotCount(room.botCount + 1)}><Plus size={14} /></button>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-box bg-base-100 p-3">
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest">
                      NUMBER OF SPIES
                    </div>
                    <p className="mt-1 text-xs text-base-content/60">
                      Maximum: one spy for every two players.
                    </p>
                    {room.players.filter((player) => player.online).length < room.spyCount * 2 && (
                      <p className="mt-1 text-xs text-warning">
                        Need {room.spyCount * 2} active players for {room.spyCount} spies; {room.players.filter((player) => player.online).length} are active.
                      </p>
                    )}
                  </div>
                  <div className="join">
                    <button
                      className="btn btn-sm join-item"
                      aria-label="Remove one spy"
                      disabled={displayedSpyCount <= 1}
                      onClick={() => setRoomSpyCount(displayedSpyCount - 1)}
                    >
                      <Minus size={14} />
                    </button>
                    <span className="btn btn-sm join-item no-animation min-w-12">
                      {displayedSpyCount}
                    </span>
                    <button
                      className="btn btn-sm join-item"
                      aria-label="Add one spy"
                      disabled={displayedSpyCount >= maxSpyCount}
                      onClick={() => setRoomSpyCount(displayedSpyCount + 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-box bg-base-100 p-3">
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest">
                      DISCUSSION TIME
                    </div>
                    <p className="mt-1 text-[10px] text-base-content/60">
                      Adjust by 5 seconds or click the time to enter seconds.
                    </p>
                  </div>
                  <div className="join">
                    <button
                      className="btn btn-sm join-item"
                      aria-label="Reduce discussion time by five seconds"
                      disabled={room.discussionDurationSeconds <= 5}
                      onClick={() =>
                        setDiscussionTime(room.discussionDurationSeconds - 5)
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
                            setDiscussionTimeDraft(String(room.discussionDurationSeconds));
                            setEditingDiscussionTime(false);
                          }
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm join-item no-animation min-w-16"
                        aria-label={`Edit discussion time, currently ${room.discussionDurationSeconds} seconds`}
                        onClick={() => {
                          setDiscussionTimeDraft(String(room.discussionDurationSeconds));
                          setEditingDiscussionTime(true);
                        }}
                      >
                        {formatDuration(room.discussionDurationSeconds)}
                      </button>
                    )}
                    <button
                      className="btn btn-sm join-item"
                      aria-label="Add five seconds to discussion time"
                      disabled={room.discussionDurationSeconds >= 600}
                      onClick={() =>
                        setDiscussionTime(room.discussionDurationSeconds + 5)
                      }
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <button
                  className="btn btn-primary w-full rounded-full"
                  disabled={
                    room.players.filter((p) => p.online && !p.isBot).length < 2 ||
                    room.players.filter((p) => p.online).length < 3
                  }
                  onClick={() => void startRound()}
                >
                  Deal the roles <ArrowRight size={16} />
                </button>
                {categorySelectionChanged && (
                  <p className="text-center text-[10px] text-base-content/55">
                    Your selected categories will be saved when you deal the roles.
                  </p>
                )}
                {(room.players.filter((p) => p.online && !p.isBot).length < 2 || room.players.filter((p) => p.online).length < 3) && (
                  <p className="text-center text-[10px] text-base-content/60">
                    {room.players.filter((p) => p.online && !p.isBot).length < 2
                      ? "At least two human players are needed."
                      : "Add a bot or another human player to reach three participants."}
                  </p>
                )}
              </div>
            </div>
          )}
          {!host && (
            <div className="alert mt-3 border border-base-content/10 bg-base-200 text-xs">
              <span className="loading loading-dots loading-xs text-success" />{" "}
              Waiting for the host to start. Categories: {selectedCategoryNames}{" "}
              · {formatDuration(room.discussionDurationSeconds)}
            </div>
          )}
        </>
      )}
      {room?.hostElectionOpen && (
        <div className="card mt-4 border border-warning/40 bg-warning/5">
          <div className="card-body p-4">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Crown size={17} className="text-warning" /> Choose a new host
            </div>
            <p className="text-xs text-base-content/70">
              The host left the room. Vote for who should take over.
            </p>
            {candidates.map((p) => (
              <button
                key={p.id}
                className="btn btn-outline btn-sm justify-start"
                onClick={() =>
                  void act(`rooms/${code}/election/vote`, "POST", {
                    candidateId: p.id,
                  })
                }
              >
                {p.name}
                {p.id === session.user.id ? " (you)" : ""}
              </button>
            ))}
          </div>
        </div>
      )}
      {room?.phase === "reveal" && (
        <div className="card mt-4 border border-primary/30 bg-base-200">
          <div className="card-body items-center gap-4 p-5 text-center">
            <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
              {rotatingSharedDevice
                ? `PRIVATE REVEAL · PLAYER ${Math.max(0, currentDeviceIndex) + 1} OF ${roomDeviceProfiles.length}`
                : `PRIVATE ROLE REVEAL · MISSION ${String(room.missionNumber).padStart(2, "0")}`}
            </div>
            {rotatingSharedDevice && (
              <>
                <h2 className="text-3xl font-extrabold">
                  Pass to <em className="font-serif font-semibold text-primary">{currentDevicePlayerName}.</em>
                </h2>
                <p className="text-sm text-base-content/70">
                  Make sure nobody else can see the screen.
                </p>
              </>
            )}
            <div className="text-xs text-base-content/65">
              {role?.revealedCount || 0} of {role?.requiredRevealCount || room.players.filter((player) => player.online).length} players have confirmed their role.
            </div>
            {role?.hasRevealed ? (
              <div className="alert alert-success text-sm">
                {rotatingSharedDevice && deviceReadyIds.filter((id) => roomDeviceProfileIds.split(":").includes(id)).length >= roomDeviceProfiles.length
                  ? "Everyone on this device has seen their role. Waiting for the other players."
                  : "You have seen your role. Waiting for the other players."}
              </div>
            ) : role && !roleRevealed ? (
              <>
                <div className="grid size-16 place-items-center rounded-2xl bg-primary/15 text-3xl text-primary">
                  •••
                </div>
                <p className="max-w-xs text-sm text-base-content/70">
                  {rotatingSharedDevice
                    ? `Only ${currentDevicePlayerName} should look. Reveal your role when you are ready.`
                    : "Make sure nobody else can see your screen, then reveal your role."}
                </p>
                <button
                  className="btn btn-primary w-full rounded-full"
                  onClick={() => setRoleRevealed(true)}
                >
                  Reveal my role <ArrowRight size={16} />
                </button>
              </>
            ) : role ? (
              <>
                <div className={`card w-full border ${role.isSpy ? "border-error/40 bg-error/5" : "border-primary/30 bg-primary/5"}`}>
                  <div className="card-body items-center gap-2 p-5">
                    <span className="text-[9px] font-extrabold tracking-widest text-primary">
                      {role.isSpy ? "YOU ARE THE SPY" : category.name.toUpperCase()}
                    </span>
                    <strong className="text-3xl">
                      {role.isSpy ? "Stay undercover." : role.word}
                    </strong>
                    <span className="text-xs text-base-content/65">
                      {role.isSpy ? `Find the secret in ${category.name}.` : "Keep this word private."}
                    </span>
                  </div>
                </div>
                <button
                  className="btn btn-primary w-full rounded-full"
                  onClick={() => void confirmReveal()}
                >
                  {hasNextDevicePlayer ? "Hide & pass the phone" : "I’ve seen it · Continue"} <ArrowRight size={16} />
                </button>
                <p className="text-[10px] text-base-content/55">
                  {hasNextDevicePlayer
                    ? "Your role will be hidden before the next player sees theirs."
                    : "Your role will be hidden while everyone else checks theirs."}
                </p>
              </>
            ) : (
              <span className="loading loading-spinner text-primary" aria-label="Loading your role" />
            )}
          </div>
        </div>
      )}
      {room?.phase === "discussion" && (
        <>
          {(role?.spyGuessAttemptsRemaining ?? 3) > 0 && (
            <div className="card mt-3 border border-secondary/30 bg-secondary/5">
              <div className="card-body gap-2 p-4">
                <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest text-secondary">
                  <ShieldAlert size={15} /> GUESS THE WORD · {role?.spyGuessAttemptsRemaining ?? 3} LEFT
                </div>
                <p className="text-xs text-base-content/70">Anyone can submit a guess. If the word is correct, the spy team wins immediately.</p>
                <form className="join w-full" onSubmit={submitSpyGuess}>
                  <input
                    className="input input-bordered join-item min-w-0 flex-1"
                    value={spyGuess}
                    onChange={(event) => setSpyGuess(event.target.value)}
                    maxLength={160}
                    placeholder="Enter your guess"
                    aria-label="Guess the secret word"
                  />
                  <button className="btn btn-secondary join-item" disabled={!spyGuess.trim()} type="submit">Guess</button>
                </form>
                {spyGuessFeedback && <p className="text-xs text-secondary">{spyGuessFeedback}</p>}
              </div>
            </div>
          )}
          {(role?.spyGuessAttemptsRemaining ?? 3) === 0 && (
            <p className="mt-3 text-center text-xs text-base-content/60">All three shared guesses have been used.</p>
          )}
          <div className="alert my-4 border border-base-content/10 bg-base-200">
            <span className="text-[9px] font-extrabold tracking-widest text-primary">
              {category.name.toUpperCase()}
            </span>
            <span className="badge badge-warning badge-sm ml-auto">
              TIME {formatDuration(timerRemaining)}
            </span>
            <span className="ml-auto text-[9px] text-base-content/60">
              Roles remain private
            </span>
          </div>
          <div className="card border border-base-content/10 bg-base-200">
            <div className="card-body p-4">
              <div className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest">
                <ShieldAlert size={16} className="text-secondary" /> PUBLIC
                SUSPECTS
              </div>
              <p className="text-[10px] text-base-content/60">
                Marks are visible to every player.
              </p>
              <div className="grid gap-2">
                {room.players.map((player) => (
                  <div
                    className="flex items-center justify-between rounded-box bg-base-100 px-3 py-2"
                    key={player.id}
                  >
                    <span className="text-xs font-bold">{player.name}{player.isBot ? <span className="badge badge-secondary badge-xs ml-2">BOT</span> : null}</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {marksFor(player.id).map((mark) => (
                        <span
                          className="badge badge-secondary badge-sm"
                          key={mark.fromId}
                        >
                          {mark.from} suspects
                        </span>
                      ))}
                      {player.id !== session.user.id && (
                        <button
                          className={`btn btn-xs ${marksFor(player.id).some((m) => m.fromId === session.user.id) ? "btn-secondary" : "btn-ghost"}`}
                          onClick={() =>
                            void act(`rooms/${code}/suspects`, "POST", {
                              targetUserId: player.id,
                              suspect: !marksFor(player.id).some(
                                (m) => m.fromId === session.user.id,
                              ),
                            })
                          }
                        >
                          {marksFor(player.id).some(
                            (m) => m.fromId === session.user.id,
                          )
                            ? "Suspected"
                            : "Suspect"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="card mt-3 border border-base-content/10 bg-base-200">
            <div className="card-body p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[10px] font-extrabold tracking-widest">
                  <MessageCircle size={16} className="text-primary" /> ROOM CHAT
                </span>
                <span className="text-[8px] tracking-widest text-base-content/55">
                  ASK · TAG · REPLY
                </span>
              </div>
              <div className="flex h-48 flex-col gap-3 overflow-y-auto py-2">
                {messages.length === 0 ? (
                  <p className="m-auto text-center text-xs text-base-content/55">
                    Ask a question to start the conversation.
                  </p>
                ) : (
                  messages.map((item) => (
                    <div className="flex items-start gap-2" key={item.id}>
                      <span className="avatar placeholder">
                        <span className="grid size-7 place-items-center rounded-full bg-base-300 text-[10px] text-primary">
                          {item.from[0]}
                        </span>
                      </span>
                      <div className="max-w-[85%] rounded-box bg-base-100 px-3 py-2">
                        <strong className="text-[10px]">
                          {item.from}
                          {item.to && (
                            <span className="text-primary"> → @{item.to}</span>
                          )}
                        </strong>
                        <p className="mt-1 break-words text-xs leading-relaxed">
                          {item.text}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                className="grid gap-2 border-t border-base-content/10 pt-3"
                onSubmit={sendChat}
              >
                <select
                  className="select select-bordered select-sm"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                >
                  <option value="">Tag a player (optional)</option>
                  {room.players
                    .filter((p) => p.id !== session.user.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <div className="join w-full">
                  <input
                    className="input input-bordered join-item min-w-0 flex-1"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Ask a question…"
                  />
                  <button
                    className="btn btn-primary join-item"
                    aria-label="Send message"
                  >
                    ↗
                  </button>
                </div>
              </form>
            </div>
          </div>
          {host && (
            <button
              className="btn btn-primary mt-3 w-full rounded-full"
              onClick={() => void act(`rooms/${code}/voting/start`)}
            >
              Start voting
            </button>
          )}
          <p className="mt-2 text-center text-[10px] text-base-content/50">
            Room activity syncs automatically.
          </p>
        </>
      )}
      {room?.phase === "voting" && (
        <div className="card mt-4 border border-base-content/10 bg-base-200">
          <div className="card-body p-4 text-center">
            <div className="text-[10px] font-extrabold tracking-widest text-primary">
              {role?.isRunoff
                ? `RUNOFF BALLOT ${role.ballotNumber || ""}`
                : `ACCUSE ${role?.accusationNumber || 1} OF ${role?.accusationCount || room.spyCount}`}
            </div>
            <h2 className="text-2xl font-extrabold">Who should be voted out?</h2>
            <p className="text-xs text-base-content/70">
              {role?.isRunoff
                ? "The top vote was tied. Choose only among the tied candidates."
                : "Vote one person out. The remaining spies will be voted on in separate ballots."}
            </p>
            {role?.accusedPlayerIds?.length ? (
              <p className="text-xs text-base-content/65">
                Voted out so far: {role.accusedPlayerIds.map((id) => room.players.find((player) => player.id === id)?.name || "Player").join(", ")}
                {role.isAccused ? " · You can still vote for a remaining candidate." : ""}
              </p>
            ) : null}
            <p className="text-[10px] text-base-content/55">
              {role?.votesSubmitted || 0} /{" "}
              {role?.requiredVotes || room.players.length} votes received
            </p>
            {role?.hasVoted ? (
              <div className="alert alert-success text-xs">
                Vote recorded. Waiting for the other players.
              </div>
            ) : (
              <div className="grid gap-2">
                {room.players
                  .filter((p) => p.online && p.id !== session.user.id && (!role?.ballotCandidateIds?.length || role.ballotCandidateIds.includes(p.id)))
                  .map((p) => (
                    <button
                      className="btn justify-start border border-base-content/10 bg-base-100"
                      key={p.id}
                      onClick={() =>
                        void act(`rooms/${code}/votes`, "POST", {
                          targetUserId: p.id,
                        })
                      }
                    >
                      {p.name}{p.isBot && <span className="badge badge-secondary badge-sm ml-2">BOT</span>}
                      <ArrowRight size={15} className="ml-auto text-primary" />
                    </button>
                  ))}
              </div>
            )}
            <p className="text-[10px] text-base-content/55">
              The debrief appears after everyone votes.
            </p>
          </div>
        </div>
      )}
      {room?.phase === "result" && result && showBotVoteReveal && (
        <div className="card mt-4 border border-secondary/30 bg-secondary/5">
          <div className="card-body items-center gap-4 p-5 text-center">
            <div className="text-[10px] font-extrabold tracking-[.16em] text-secondary">
              BOT VOTE REVEAL
            </div>
            <h2 className="text-3xl font-extrabold">The bot voted.</h2>
            <p className="text-xs text-base-content/70">Here is what Hush Bot selected:</p>
            <div className="grid w-full gap-2">
              {botVotesForResult.map((vote) => {
                const bot = roomPlayers.find((player) => player.id === vote.voterId);
                const target = roomPlayers.find((player) => player.id === vote.targetId);
                return (
                  <div className="rounded-3xl border border-secondary/30 bg-base-100 px-4 py-4" key={`${vote.ballotNumber}-${vote.voterId}`}>
                    <div className="text-[10px] font-extrabold tracking-[.16em] text-base-content/60">
                      {bot?.name || "Hush Bot"} VOTED FOR:
                    </div>
                    <div className="mt-2 break-words text-2xl font-black text-secondary">
                      {target?.name || "Unknown player"}
                    </div>
                    <div className="mt-1 text-[10px] text-base-content/50">Ballot {vote.ballotNumber}</div>
                  </div>
                );
              })}
            </div>
            <button className="btn btn-primary w-full rounded-full" onClick={() => setBotVoteRevealDismissed(true)}>
              View debrief <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
      {room?.phase === "result" && result && !showBotVoteReveal && (
        <div className="card mt-4 border border-base-content/10 bg-base-200">
          <div className="card-body p-4">
            <div
              className={`alert text-xs ${result.spyGuessedWord || result.caught.length ? "alert-success" : "alert-warning"}`}
            >
              {result.spyGuessedWord
                ? "The spy guessed the word. The spy team wins."
                : result.caught.length === result.spies.length
                  ? "The spy team was caught."
                  : result.caught.length
                    ? `${result.caught.length} of ${result.spies.length} spies were caught.`
                  : result.tieAfterRunoff
                    ? "A runoff stayed tied during the accusation sequence. No one was voted out in that round; points were still awarded for correct votes."
                    : "The spy escaped."}
            </div>
            <div className="text-[10px] font-extrabold tracking-widest text-primary">
              THE SECRET WAS
            </div>
            <h2 className="text-2xl font-extrabold">{result.secret}</h2>
            <p className="text-xs text-base-content/60">{result.category}</p>
            <div className="divider my-1" />
            {result.accused?.length ? (
              <p className="text-xs text-base-content/70">
                Voted out in order: {result.accused.map((id) => roomPlayers.find((player) => player.id === id)?.name || "Player").join(", ")}
              </p>
            ) : null}
            <div className="text-[10px] font-extrabold tracking-widest">
              THE SPY
            </div>
            {result.spies.map((p) => (
              <div
                className="flex items-center justify-between text-sm"
                key={p.id}
              >
                {p.name}
                <span className="badge badge-error badge-outline">SPY</span>
              </div>
            ))}
            <div className="divider my-1" />
            {result.votes && result.votes.length > 0 && (
              <>
                <div className="text-[10px] font-extrabold tracking-widest">
                  VOTE RECORD
                </div>
                <div className="grid gap-2">
                  {result.votes.map((vote) => {
                    const voter = result.players.find((player) => player.id === vote.voterId);
                    const target = result.players.find((player) => player.id === vote.targetId);
                    const correct = !result.spies.some((spy) => spy.id === vote.voterId)
                      && result.spies.some((spy) => spy.id === vote.targetId);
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
                <div className="divider my-1" />
              </>
            )}
            <div className="text-[10px] font-extrabold tracking-widest">
              SCOREBOARD · TOTAL POINTS
            </div>
            {result.players.map((p, i) => (
              <div className="flex items-center justify-between gap-3 text-xs" key={p.id}>
                <span>
                  {i + 1}. {p.name}
                  {p.isBot && <span className="badge badge-secondary badge-xs ml-2">BOT</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[10px] text-base-content/55">+{result.pointsAwarded?.[p.id] ?? 0} this round</span>
                  <strong className="text-primary">{p.score} pts</strong>
                </span>
              </div>
            ))}
            {host && (
              <div className="mt-3 grid gap-2">
                <button
                  className="btn btn-primary rounded-full"
                  onClick={() => void act(`rooms/${code}/rounds/next`)}
                >
                  Next round <ArrowRight size={16} />
                </button>
                <button
                  className="btn btn-outline rounded-full"
                  onClick={() => void act(`rooms/${code}/rounds/restart`)}
                >
                  Restart game and clear scores
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
