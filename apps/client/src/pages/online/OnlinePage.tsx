import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Users } from "lucide-react";
import { FcGoogle } from "react-icons/fc";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  apiBaseUrl,
  apiFetch,
  getSession,
  refreshSession,
  saveSession,
  type Session,
} from "../../lib/api";

const configuredGoogleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_ID = configuredGoogleClientId.startsWith("your-")
  ? ""
  : configuredGoogleClientId;
const GOOGLE_CALLBACK_URL =
  import.meta.env.VITE_GOOGLE_CALLBACK_URL || `${apiBaseUrl}/api/auth/google`;

export function OnlinePage() {
  const [session, setSession] = useState<Session | null>(getSession);
  const [googleReady, setGoogleReady] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (session) return;
    let active = true;
    void refreshSession().then((restored) => {
      if (active && restored) setSession(restored);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const returnTo = searchParams.get("returnTo");
    if (
      session &&
      !session.user.isLocal &&
      returnTo?.startsWith("/local/wifi")
    ) {
      navigate(returnTo, { replace: true });
    }
  }, [session, searchParams, navigate]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const timer = window.setInterval(() => {
      if (window.google?.accounts.oauth2) {
        setGoogleReady(true);
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  async function signInWithGoogle() {
    setError("");
    if (!GOOGLE_CLIENT_ID || !window.google?.accounts.oauth2) {
      setError("Google sign-in is still loading. Try again in a moment.");
      return;
    }
    const state = crypto.randomUUID();
    sessionStorage.setItem("hush_oauth_state", state);
    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "openid email profile",
      ux_mode: "popup",
      state,
      callback: async (response) => {
        try {
          if (response.error || !response.code)
            throw new Error(
              response.error_description || "Google sign-in was cancelled.",
            );
          if (response.state !== sessionStorage.getItem("hush_oauth_state"))
            throw new Error(
              "Google sign-in state did not match. Please try again.",
            );
          const result = await fetch(GOOGLE_CALLBACK_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Requested-With": "XmlHttpRequest",
            },
            credentials: "include",
            body: JSON.stringify({ code: response.code }),
          });
          const body = await result.json();
          if (!result.ok) throw new Error(body.message || "Could not sign in.");
          saveSession(body as Session);
          setSession(body as Session);
          setError("");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Sign-in failed.");
        }
      },
    });
    client.requestCode();
  }

  async function signOut() {
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/logout`, {
        method: "POST",
        headers: { "X-Requested-With": "XmlHttpRequest" },
        credentials: "include",
      });
      if (!response.ok)
        throw new Error("Could not sign out. Please try again.");
      saveSession(null);
      setSession(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  async function createRoom() {
    setError("");
    try {
      const response = await apiFetch("rooms", { method: "POST" });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.message || "Could not create the room.");
      navigate(`/room/${body.code}`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Room creation failed.",
      );
    }
  }

  async function joinRoom(value = code) {
    setError("");
    try {
      const response = await apiFetch("rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.message || "Could not join the room.");
      navigate(`/room/${body.code}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not join room.");
    }
  }

  useEffect(() => {
    const invite = searchParams.get("room");
    if (invite && session) void joinRoom(invite);
  }, [searchParams, session]);

  return (
    <section className="animate-page-enter flex-1 py-6">
      <Link
        className="btn btn-ghost btn-sm mb-6 px-0 text-base-content/70"
        to="/"
      >
        <ArrowLeft size={16} /> Back
      </Link>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        ONLINE PLAY
      </div>
      <h1 className="mt-3 text-4xl font-extrabold leading-none">
        Bring your
        <br />
        <em className="font-serif font-semibold text-primary">
          crew together.
        </em>
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-base-content/70">
        Create a room or join with a code. Everyone plays on their own device.
      </p>
      <div className="card mt-6 border border-base-content/10 bg-base-200">
        <div className="card-body p-4">
          <div className="flex items-center justify-between text-[10px] font-extrabold tracking-widest">
            PLAYER ACCOUNT <Users size={17} className="text-primary" />
          </div>
          {session ? (
            <>
              <p className="text-xs text-base-content/70">
                Signed in as <strong>{session.user.name}</strong>.
              </p>
              <Link className="btn btn-outline btn-sm mt-2 w-full" to="/profile">
                Edit profile
              </Link>
              {session.user.role === "superadmin" && (
                <Link className="btn btn-outline btn-sm w-full" to="/admin">
                  Health dashboard
                </Link>
              )}
              <button
                className="btn btn-primary mt-2 w-full rounded-full"
                onClick={() => void createRoom()}
              >
                Create a room <ArrowRight size={18} />
              </button>
              <button
                className="btn btn-ghost btn-sm self-center"
                onClick={() => void signOut()}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-base-content/70">
                Sign in with Google to save your player profile and join a room.
              </p>
              {GOOGLE_CLIENT_ID ? (
                <button
                  className="btn mt-2 w-full rounded-full border-base-content/15 bg-base-100"
                  disabled={!googleReady}
                  onClick={() => void signInWithGoogle()}
                >
                  <FcGoogle aria-hidden="true" size={20} /> Continue with Google
                </button>
              ) : (
                <div className="alert alert-warning mt-2 text-xs">
                  Set VITE_GOOGLE_CLIENT_ID in the root .env to enable Google
                  sign-in.
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="join mt-4 w-full">
        <input
          className="input input-bordered join-item min-w-0 flex-1 uppercase tracking-widest"
          value={code}
          onChange={(event) =>
            setCode(event.target.value.toUpperCase().slice(0, 8))
          }
          placeholder="Enter room code"
        />
        <button
          className="btn btn-primary join-item"
          disabled={!session || !code.trim()}
          onClick={() => void joinRoom()}
        >
          Join
        </button>
      </div>
      {error && <div className="alert alert-error mt-3 text-xs">{error}</div>}
      <div className="mt-5 flex items-center justify-center gap-2 text-[10px] text-base-content/50">
        <FcGoogle aria-hidden="true" size={18} /> Google sign-in secures your
        player profile.
      </div>
    </section>
  );
}
