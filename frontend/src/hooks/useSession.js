import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";

export function useSession() {
  const [state, setState] = useState({ user: null, loading: true });

  useEffect(() => {
    api.me().then(({ user }) => setState({ user, loading: false }), () => setState({ user: null, loading: false }));
  }, []);

  const signInAsGuest = useCallback(async () => {
    const { user } = await api.guest();
    setState({ user, loading: false });
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    setState({ user: null, loading: false });
  }, []);

  return { ...state, signInAsGuest, signOut };
}
