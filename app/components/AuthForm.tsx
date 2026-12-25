"use client";

import { useState } from "react";

export interface Profile {
  email?: string; diet: string; allergens: string[]; city: string; address: string; budget: number;
}

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];

export function ProfileFields({ profile }: { profile?: Profile }) {
  return (
    <>
      <label htmlFor="diet">Diet</label>
      <select id="diet" name="diet" defaultValue={profile?.diet ?? "veg"}>
        <option value="veg">Vegetarian</option>
        <option value="jain">Jain</option>
        <option value="eggetarian">Eggetarian</option>
        <option value="nonveg">Non-vegetarian</option>
      </select>
      <label>Allergies</label>
      <div className="chips">
        {ALLERGENS.map((a) => (
          <label key={a}>
            <input type="checkbox" name="allergens" value={a} style={{ width: "auto" }}
              defaultChecked={profile?.allergens.includes(a)} /> {a.replace("_", " ")}
          </label>
        ))}
      </div>
      <label htmlFor="city">City</label>
      <select id="city" name="city" defaultValue={profile?.city ?? "Bengaluru"}>
        {CITIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <label htmlFor="address">Delivery address</label>
      <input id="address" name="address" defaultValue={profile?.address} required />
      <label htmlFor="budget">Usual budget per order (₹)</label>
      <input id="budget" name="budget" type="number" min={1} defaultValue={profile?.budget ?? 500} required />
    </>
  );
}

export function readProfile(form: FormData) {
  return {
    diet: form.get("diet"), allergens: form.getAll("allergens"), city: form.get("city"),
    address: form.get("address"), budget: Number(form.get("budget")),
  };
}

export default function AuthForm({ onDone }: { onDone: () => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const account = { email: form.get("email"), password: form.get("password") };
    setBusy(true);
    setError("");
    const response = await fetch(`/api/auth/${signup ? "signup" : "login"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signup ? { ...account, ...readProfile(form) } : account),
    });
    setBusy(false);
    if (response.ok) onDone();
    else setError((await response.json()).error);
  }

  return (
    <div className="auth card">
      <div className="brandline">
        <span className="logo" aria-hidden>🧞</span>
        <div><strong>Twiggy Genie</strong><div className="muted">Food that fits you, ordered by chat</div></div>
      </div>
      <h2>{signup ? "Create your Twiggy account" : "Log in to Twiggy Genie"}</h2>
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <label htmlFor="password">Password (8+ characters)</label>
        <input id="password" name="password" type="password" minLength={8} required
          autoComplete={signup ? "new-password" : "current-password"} />
        {signup && <ProfileFields />}
        {error && <p className="error">{error}</p>}
        <p><button disabled={busy}>{signup ? "Sign up" : "Log in"}</button></p>
      </form>
      <button className="ghost" onClick={() => setSignup(!signup)}>
        {signup ? "I already have an account" : "Create an account"}
      </button>
    </div>
  );
}
