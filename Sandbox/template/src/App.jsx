import { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md">
        <h1 className="text-4xl font-semibold tracking-tight">Your app is running</h1>
        <p className="mt-3 text-muted">
          Ask the AI for a change, or edit <code className="font-mono text-sm">src/App.jsx</code> yourself.
          The page updates as you save.
        </p>
        <button
          type="button"
          onClick={() => setCount((value) => value + 1)}
          className="mt-6 rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-85"
        >
          Clicked {count} times
        </button>
      </div>
    </main>
  );
}
