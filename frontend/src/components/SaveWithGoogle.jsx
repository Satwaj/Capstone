import { useEffect, useState } from "react";
import { api } from "../lib/api.js";

/** Lets a guest keep their work: signing in with Google moves all their projects into that account. */
export default function SaveWithGoogle({ next, className = "" }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => { api.providers().then((data) => setAvailable(data.google), () => {}); }, []);
  if (!available) return null;
  return (
    <a
      href={`/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`}
      title="Your projects, versions and chats move into your Google account"
      className={`inline-flex min-h-9 items-center justify-center rounded-md border border-line-strong px-3 text-sm font-medium whitespace-nowrap text-ink hover:bg-hover ${className}`}
    >
      Save with Google
    </a>
  );
}
