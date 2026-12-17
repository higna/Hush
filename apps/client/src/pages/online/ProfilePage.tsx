import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowLeft, Save, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  apiFetch,
  getSession,
  refreshSession,
  saveSession,
  type Session,
} from "../../lib/api";

type ProfileResponse = { name: string };

export function ProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = (location.state as { from?: string } | null)?.from;
  const [session, setSession] = useState<Session | null>(getSession);
  const [displayName, setDisplayName] = useState(() => getSession()?.user.name ?? "");
  const [loading, setLoading] = useState(() => !getSession());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function goBack() {
    if (returnTo?.startsWith("/") && !returnTo.startsWith("//") && returnTo !== "/profile") {
      navigate(returnTo);
      return;
    }
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (historyIndex > 0) navigate(-1);
    else navigate("/");
  }

  useEffect(() => {
    if (session) return;
    let active = true;
    void refreshSession().then((restored) => {
      if (!active) return;
      setSession(restored);
      setDisplayName(restored?.user.name ?? "");
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [session]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const name = displayName.trim();
    if (!name) {
      setError("Enter a display name.");
      setSaved(false);
      return;
    }

    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await apiFetch("auth/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XmlHttpRequest",
        },
        body: JSON.stringify({ displayName: name }),
      });
      const body = await response.json() as ProfileResponse & { message?: string };
      if (!response.ok) throw new Error(body.message || "Could not save your profile.");

      const updatedSession = {
        ...session,
        user: { ...session.user, name: body.name },
      };
      saveSession(updatedSession);
      setSession(updatedSession);
      setDisplayName(body.name);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="animate-page-enter flex-1 py-6">
      <button className="btn btn-ghost btn-sm mb-6 px-0 text-base-content/70" onClick={goBack} type="button">
        <ArrowLeft size={16} /> Back
      </button>
      <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold tracking-[.16em] text-primary">
        <UserRound size={15} /> PLAYER ACCOUNT
      </div>
      <h1 className="text-4xl font-extrabold tracking-[-.05em]">Your profile</h1>
      <p className="mt-2 text-sm leading-relaxed text-base-content/70">
        Choose the name other players see in Hush. This does not change your Google account name.
      </p>

      {loading ? (
        <div className="flex justify-center py-12">
          <span className="loading loading-spinner text-primary" aria-label="Loading profile" />
        </div>
      ) : !session ? (
        <div className="card mt-6 border border-base-content/10 bg-base-200">
          <div className="card-body items-start gap-3 p-5">
            <p className="text-sm">Sign in to view and update your Hush profile.</p>
            <Link className="btn btn-primary btn-sm rounded-full" to="/online">Go to sign in</Link>
          </div>
        </div>
      ) : (
        <form className="card mt-6 border border-base-content/10 bg-base-200" onSubmit={saveProfile}>
          <div className="card-body gap-4 p-5">
            <div className="text-xs text-base-content/60">{session.user.email}</div>
            <label className="form-control w-full">
              <span className="label-text mb-2 text-xs font-bold">Display name</span>
              <input
                className="input input-bordered w-full"
                autoComplete="nickname"
                maxLength={20}
                minLength={1}
                required
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value.slice(0, 20));
                  setSaved(false);
                }}
              />
              <span className="label-text-alt mt-1 text-base-content/50">1 to 20 characters</span>
            </label>
            {error && <div className="alert alert-error py-2 text-xs">{error}</div>}
            {saved && <div className="alert alert-success py-2 text-xs">Profile saved.</div>}
            <button className="btn btn-primary w-full rounded-full" disabled={saving} type="submit">
              {saving ? <span className="loading loading-spinner loading-xs" /> : <Save size={16} />}
              {saving ? "Saving…" : "Save profile"}
            </button>
            {session.user.role === "superadmin" && (
              <Link className="btn btn-outline w-full rounded-full" to="/admin">
                <Activity size={16} /> Health dashboard
              </Link>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
