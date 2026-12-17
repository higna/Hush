import { ArrowLeft, ArrowRight, Smartphone, Wifi } from "lucide-react";
import { Link } from "react-router";

export function LocalPage() {
  return (
    <section className="animate-page-enter flex-1 py-6">
      <Link
        className="btn btn-ghost btn-sm mb-6 px-0 text-base-content/70"
        to="/"
      >
        <ArrowLeft size={16} /> Back
      </Link>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        LOCAL PLAY
      </div>
      <h1 className="mt-3 text-4xl font-extrabold leading-none">
        Play together,
        <br />
        <em className="font-serif font-semibold text-primary">your way.</em>
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-base-content/70">
        Use one shared phone, or let everyone follow the game on their own phone
        over the same Wi-Fi.
      </p>
      <div className="alert mt-4 border border-success/20 bg-success/5 text-xs leading-relaxed">
        <span><strong>Offline play:</strong> Share one phone works without internet after Hush has loaded once on this device. Local Wi-Fi play needs the host device and its game server on the same network.</span>
      </div>
      <div className="mt-6 grid gap-3">
        <Link
          className="card border border-base-content/10 bg-base-200 transition hover:border-primary/40"
          to="/local/setup"
        >
          <div className="card-body p-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-secondary/15 text-secondary">
              <Smartphone size={20} />
            </span>
            <strong className="mt-2 text-lg">Share one phone</strong>
            <span className="text-xs leading-relaxed text-base-content/70">
              Pass the device around. Each player reveals their role privately.
            </span>
            <span className="mt-2 flex items-center gap-2 text-xs font-bold text-primary">
              Set up local game <ArrowRight size={16} />
            </span>
          </div>
        </Link>
        <Link
          className="card border border-base-content/10 bg-base-200 transition hover:border-primary/40"
          to="/local/wifi"
        >
          <div className="card-body p-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-primary/15 text-primary">
              <Wifi size={20} />
            </span>
            <strong className="mt-2 text-lg">Use local Wi-Fi</strong>
            <span className="text-xs leading-relaxed text-base-content/70">
              Host a session on one device. Everyone else joins by room code on
              the same network.
            </span>
            <span className="mt-2 flex items-center gap-2 text-xs font-bold text-primary">
              Host or join <ArrowRight size={16} />
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}
