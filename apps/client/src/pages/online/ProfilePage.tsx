import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowLeft, Bell, BellOff, Save, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { PwaInstallButton } from "../../components/PwaInstallButton";
import {
  apiFetch,
  getSession,
  refreshSession,
  saveSession,
  type Session,
} from "../../lib/api";

type ProfileResponse = { name: string };
type PushConfig = { enabled: boolean; publicKey: string | null };

function decodeVapidKey(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

function NotificationSettings({ session }: { session: Session }) {
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [supported, setSupported] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setSupported(false);
        return;
      }
      try {
        const response = await apiFetch("notifications/config");
        if (!response.ok) throw new Error("Could not load notification settings.");
        const result = await response.json() as PushConfig;
        const registration = await navigator.serviceWorker.ready;
        const current = await registration.pushManager.getSubscription();
        if (active) {
          setConfig(result);
          setSubscribed(Boolean(current));
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load notification settings.");
      }
    }
    void load();
    return () => { active = false; };
  }, [session]);

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.ready;
      if (subscribed) {
        const current = await registration.pushManager.getSubscription();
        if (current) {
          const response = await apiFetch("notifications/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: current.endpoint }),
          });
          if (!response.ok) throw new Error("Could not turn notifications off.");
          await current.unsubscribe();
        }
        setSubscribed(false);
        return;
      }

      if (!config?.enabled || !config.publicKey) throw new Error("Push notifications are not configured on the Hush server yet.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Allow notifications in your browser settings to turn them on.");
      const current = await registration.pushManager.getSubscription();
      const subscription = current || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(config.publicKey) as BufferSource,
      });
      const value = subscription.toJSON();
      if (!value.endpoint || !value.keys?.p256dh || !value.keys.auth) {
        if (!current) await subscription.unsubscribe();
        throw new Error("This browser did not provide a valid push subscription.");
      }
      const response = await apiFetch("notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: value.endpoint, keys: value.keys }),
      });
      if (!response.ok) {
        if (!current) await subscription.unsubscribe();
        throw new Error("Could not save this device for notifications.");
      }
      setSubscribed(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update notification settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mt-4 border border-base-content/10 bg-base-200">
      <div className="card-body gap-3 p-5">
        <div className="flex items-center gap-2 text-xs font-bold"><Bell size={15} className="text-primary" /> Room notifications</div>
        <p className="text-xs leading-relaxed text-base-content/65">
          Get an alert when a round is ready, voting opens, results arrive, or someone tags you.
        </p>
        {!supported ? (
          <p className="text-xs text-base-content/55">Push notifications need the installed Hush app or a supported browser over HTTPS.</p>
        ) : !config?.enabled ? (
          <p className="text-xs text-base-content/55">Push notifications need VAPID keys configured on the Hush server.</p>
        ) : (
          <button className={`btn ${subscribed ? "btn-outline" : "btn-primary"} w-full rounded-full`} disabled={busy} onClick={() => void toggle()} type="button">
            {busy ? <span className="loading loading-spinner loading-xs" /> : subscribed ? <BellOff size={16} /> : <Bell size={16} />}
            {subscribed ? "Turn notifications off" : "Turn notifications on"}
          </button>
        )}
        {error && <div className="alert alert-error py-2 text-xs">{error}</div>}
        {subscribed && <p className="text-[11px] text-success">Notifications are enabled for this device.</p>}
      </div>
    </div>
  );
}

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
      <div className="card mt-4 border border-base-content/10 bg-base-200">
        <div className="card-body gap-3 p-5">
          <div>
            <strong className="text-sm">Use Hush like an app</strong>
            <p className="mt-1 text-xs leading-relaxed text-base-content/65">Install Hush on your home screen for a full-screen app and offline local games.</p>
          </div>
          <PwaInstallButton />
        </div>
      </div>
      {session && !session.user.isLocal && <NotificationSettings session={session} />}
    </section>
  );
}
