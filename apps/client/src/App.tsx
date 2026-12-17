import {
  createBrowserRouter,
  Link,
  Outlet,
  RouterProvider,
  useLocation,
} from "react-router";
import { ArrowLeft, ArrowRight, UserRound } from "lucide-react";
import { LocalSetupPage } from "./pages/local/LocalSetupPage";
import { RevealPage } from "./pages/local/RevealPage";
import { DiscussionPage } from "./pages/local/DiscussionPage";
import { VotingPage } from "./pages/local/VotingPage";
import { ResultPage } from "./pages/local/ResultPage";
import { LocalPage } from "./pages/local/LocalPage";
import { LocalWifiPage } from "./pages/local/LocalWifiPage";
import { OnlinePage } from "./pages/online/OnlinePage";
import { RoomPage } from "./pages/online/RoomPage";
import { AdminPage } from "./pages/online/AdminPage";
import { ProfilePage } from "./pages/online/ProfilePage";
import { PwaInstallButton } from "./components/PwaInstallButton";

function Layout() {
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-5 pb-[env(safe-area-inset-bottom)]">
      <header className="flex h-16 items-center justify-between border-b border-base-content/10">
        <Link
          className="flex items-center gap-2 text-xl font-extrabold tracking-tight"
          to="/"
        >
          <span className="grid size-7 place-items-center rounded-xl bg-primary font-serif italic text-primary-content">
            H
          </span>{" "}
          hush
        </Link>
        <span className="hidden text-[9px] font-extrabold tracking-[.16em] text-base-content/50 sm:block">
          THE SOCIAL DEDUCTION GAME
        </span>
        <nav className="flex items-center gap-2" aria-label="Main navigation">
          <Link
            className="btn btn-circle btn-ghost btn-sm border border-base-content/10"
            to="/profile"
            state={{ from: returnTo }}
            title="Your profile"
            aria-label="Your profile"
          >
            <UserRound size={16} />
          </Link>
          <Link
            className="btn btn-circle btn-ghost btn-sm border border-base-content/10"
            to="/rules"
            title="How to play"
            aria-label="How to play"
          >
            ?
          </Link>
        </nav>
      </header>
      <Outlet />
      <footer className="mt-auto flex justify-between border-t border-base-content/10 py-4 text-[9px] font-bold tracking-widest text-base-content/40">
        <span>HUSH</span>
        <span>FIND THE SPY. KEEP YOUR COOL.</span>
      </footer>
    </main>
  );
}
function HomePage() {
  return (
    <section className="animate-page-enter flex flex-1 flex-col justify-center py-12 sm:py-16">
      <div className="mb-3 flex items-center gap-2 text-[10px] font-extrabold tracking-[.16em] text-primary">
        ✦ GOOD EVENING, DETECTIVE
      </div>
      <h1 className="mb-4 text-5xl font-extrabold leading-[.98] tracking-[-.06em] sm:text-6xl">
        Trust is a<br />
        <em className="font-serif font-semibold text-primary">
          dangerous
        </em>{" "}
        game.
      </h1>
      <p className="mb-8 max-w-sm text-sm leading-relaxed text-base-content/70">
        One of you is in the dark. Ask the right questions, read the room, and
        find the spy.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          className="card border border-primary/30 bg-base-200/90 transition hover:-translate-y-0.5 hover:border-primary/60"
          to="/online"
        >
          <div className="card-body min-h-56 p-5">
            <div className="mb-3 grid size-10 place-items-center rounded-2xl bg-primary/15 text-2xl text-primary">
              ◎
            </div>
            <span className="text-[9px] font-extrabold tracking-[.16em] text-base-content/55">
              PLAY TOGETHER, APART
            </span>
            <strong className="text-xl">Online room</strong>
            <span className="text-xs leading-relaxed text-base-content/70">
              Join by code or link. Chat, tag players, and mark suspects
              together.
            </span>
            <span className="mt-auto flex items-center gap-2 pt-3 text-xs font-bold text-primary">
              Create a room <ArrowRight size={16} />
            </span>
          </div>
        </Link>
        <Link
          className="card border border-base-content/10 bg-base-200/70 transition hover:-translate-y-0.5 hover:border-primary/40"
          to="/local"
        >
          <div className="card-body min-h-56 p-5">
            <div className="mb-3 grid size-10 place-items-center rounded-2xl bg-secondary/15 text-2xl text-secondary">
              ◉
            </div>
            <span className="text-[9px] font-extrabold tracking-[.16em] text-base-content/55">
              PLAY IN PERSON
            </span>
            <strong className="text-xl">Local game</strong>
            <span className="text-xs leading-relaxed text-base-content/70">
              Share one phone or let everyone follow on their own phone over
              Wi-Fi.
            </span>
            <span className="mt-auto flex items-center gap-2 pt-3 text-xs font-bold text-primary">
              Choose local play <ArrowRight size={16} />
            </span>
          </div>
        </Link>
      </div>
      <div className="mt-7 flex justify-center gap-2 text-[8px] font-extrabold tracking-widest text-base-content/45">
        <span>10 CATEGORIES</span>
        <span>·</span>
        <span>3–15 PLAYERS</span>
        <span>·</span>
        <span>FREE TO PLAY</span>
      </div>
      <div className="mt-6 flex flex-col items-center gap-2 border-t border-base-content/10 pt-5 text-center">
        <p className="text-xs text-base-content/65">Install Hush to play local games offline.</p>
        <div className="w-full max-w-xs"><PwaInstallButton /></div>
      </div>
    </section>
  );
}
function NotFoundPage() {
  return (
    <section className="animate-page-enter flex-1 py-8">
      <Link className="btn btn-ghost btn-sm mb-6 px-0" to="/">
        <ArrowLeft size={16} /> Back home
      </Link>
      <h2 className="text-5xl font-extrabold">
        Page not
        <br />
        <em className="font-serif font-semibold text-primary">found.</em>
      </h2>
    </section>
  );
}
function RulesPage() {
  return (
    <section className="animate-page-enter flex-1 py-6">
      <Link
        className="btn btn-ghost btn-sm mb-6 px-0 text-base-content/70"
        to="/"
      >
        <ArrowLeft size={16} /> Back
      </Link>
      <div className="text-[10px] font-extrabold tracking-[.16em] text-primary">
        HOW TO PLAY
      </div>
      <h1 className="mt-3 text-4xl font-extrabold">
        A little
        <br />
        <em className="font-serif font-semibold text-primary">suspicion.</em>
      </h1>
      <div className="mt-5 grid gap-3">
        {[
          [
            "01 · GET YOUR ROLE",
            "Everyone sees a secret word except the spies. The host chooses the category; Hush picks the word. A round can have one spy for every two participants.",
          ],
          [
            "02 · ASK QUESTIONS",
            "Ask and answer questions about the word without giving it away. Online players can tag each other in the room chat.",
          ],
          [
            "03 · MARK SUSPECTS",
            "Mark a player as suspicious while you discuss. In an online room, everyone can see the marks.",
          ],
          [
            "04 · VOTE & SCORE",
            "With multiple spies, players vote one person out at a time, then vote again among the remaining candidates until each spy has had a vote. A tie gets a runoff before the next accusation. Points are awarded when the sequence is complete: regular players earn 1 point for voting for any spy, and each uncaught spy earns 2. If the word is guessed during discussion, every spy earns 2.",
          ],
        ].map(([title, description]) => (
          <div
            className="card border border-base-content/10 bg-base-200"
            key={title}
          >
            <div className="card-body gap-1 p-4">
              <strong className="text-xs text-primary">{title}</strong>
              <p className="text-xs leading-relaxed text-base-content/75">
                {description}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Link className="btn btn-primary rounded-full" to="/local">
          Play locally <ArrowRight size={16} />
        </Link>
        <Link className="btn btn-outline rounded-full" to="/online">
          Create online room <ArrowRight size={16} />
        </Link>
      </div>
    </section>
  );
}
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/local", element: <LocalPage /> },
      { path: "/local/wifi", element: <LocalWifiPage /> },
      { path: "/local/setup", element: <LocalSetupPage /> },
      { path: "/local/reveal", element: <RevealPage /> },
      { path: "/local/discussion", element: <DiscussionPage /> },
      { path: "/local/vote", element: <VotingPage /> },
      { path: "/local/result", element: <ResultPage /> },
      { path: "/rules", element: <RulesPage /> },
      { path: "/online", element: <OnlinePage /> },
      { path: "/profile", element: <ProfilePage /> },
      { path: "/admin", element: <AdminPage /> },
      { path: "/room/:code", element: <RoomPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
export default function App() {
  return <RouterProvider router={router} />;
}
