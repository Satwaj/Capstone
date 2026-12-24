import { useEffect, useState } from "react";
import { api } from "../lib/api.js";

/**
 * Whether somebody else is using the server. Asks once, and again when the tab comes back into view.
 * It only keeps asking while someone has to wait, or while `watch` is set (for the admin's dot).
 */
export function useAvailability({ watch = false } = {}) {
  const [state, setState] = useState({ busy: false, using: 0, waiting: 0 });
  const repeat = watch || state.busy;

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      if (document.hidden) return;
      api.availability().then((next) => { if (!cancelled) setState(next); }, () => {});
    };
    check();
    document.addEventListener("visibilitychange", check);
    const timer = repeat ? setInterval(check, 20_000) : undefined;
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [repeat]);

  return state;
}
