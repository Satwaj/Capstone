import { useEffect, useState } from "react";
import Logo from "../components/Logo.jsx";
import { Button, Notice } from "../components/ui.jsx";
import { api } from "../lib/api.js";

const parts = [
  ["Describe it", "Say what you want in plain words, in any language. The AI writes the React code and fixes its own compile errors."],
  ["Change it", "Use the code editor and a real terminal next to a live preview. Every version is saved, so you can go back."],
  ["Publish it", "One click builds the app and gives you a public link that keeps working after you close the editor."],
];

export default function HomePage({ session }) {
  const [providers, setProviders] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).has("error") ? "Sign-in did not finish. Please try again." : null);

  useEffect(() => { api.providers().then(setProviders, (failure) => setError(failure.message)); }, []);

  const enterAsGuest = async () => {
    setBusy(true);
    try {
      await session.signInAsGuest();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col px-6">
        <header className="py-6"><Logo /></header>
        <main className="flex-1 py-16 sm:py-24">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-ink sm:text-6xl sm:leading-[1.05]">
            Say what you want to build. Watch it run.
          </h1>
          <p className="mt-6 max-w-xl text-lg">
            A complete React workspace in your browser, with an AI engineer that works in the same files as you.
          </p>

          <div className="mt-10 flex max-w-md flex-col gap-3">
            {error && <Notice onClose={() => setError(null)}>{error}</Notice>}
            <div className="flex flex-wrap gap-3">
              {providers?.google && (
                <a href="/api/auth/google" className="inline-flex min-h-11 items-center rounded-md bg-ink px-5 text-sm font-medium text-base hover:bg-white">
                  Continue with Google
                </a>
              )}
              {providers?.guest && (
                <Button variant={providers.google ? "secondary" : "primary"} className="min-h-11 px-5" busy={busy} onClick={enterAsGuest}>
                  Try it as a guest
                </Button>
              )}
            </div>
            {providers && !providers.google && !providers.guest && <Notice>No sign-in method is set up on this server yet.</Notice>}
          </div>

          <dl className="mt-24 grid gap-10 border-t border-line pt-10 sm:grid-cols-3">
            {parts.map(([title, text]) => (
              <div key={title}>
                <dt className="font-medium text-ink">{title}</dt>
                <dd className="mt-2 text-sm leading-relaxed">{text}</dd>
              </div>
            ))}
          </dl>
        </main>
      </div>
    </div>
  );
}
