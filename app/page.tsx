"use client";

import { useCallback, useEffect, useState } from "react";
import AuthForm, { type Profile } from "./components/AuthForm";
import Genie from "./components/Genie";

export default function Home() {
  const [user, setUser] = useState<Profile | null | undefined>(undefined);
  const load = useCallback(async () => {
    const response = await fetch("/api/profile");
    setUser(response.ok ? await response.json() : null);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (user === undefined) return <p className="auth muted">Loading…</p>;
  if (user === null) return <AuthForm onDone={load} />;
  return <Genie user={user} onProfileChange={load} />;
}
