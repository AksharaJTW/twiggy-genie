"use client";

import { useChat } from "@ai-sdk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProfileFields, readProfile, type Profile } from "./AuthForm";

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants", get_menu: "Reading the menu", add_to_cart: "Updating your cart",
  view_cart: "Checking your cart", preview_order: "Preparing the preview", place_order: "Placing the order",
  track_order: "Tracking your order", cancel_order: "Cancelling the order",
};
const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const SUGGESTIONS = [
  "Something spicy under ₹300 in 30 minutes",
  "What should I eat right now?",
  "Kuch meetha mangwa do, 200 ke andar",
  "Order my usual",
];

interface Cart {
  restaurant: { name: string } | null;
  items: { dish_id: string; name: string; qty: number; line_total: number }[];
  total: number;
  eta_minutes: number | null;
}
interface Order { order_id: string; restaurant: string; status: string; total: number; eta_minutes: number }

/** API errors arrive as {"error": "..."}; show just the sentence. */
function readable(message: string): string {
  try {
    return JSON.parse(message).error ?? message;
  } catch {
    return message;
  }
}

export default function Genie({ user, onProfileChange }: { user: Profile; onProfileChange: () => void }) {
  const { messages, sendMessage, status, error } = useChat();
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [listening, setListening] = useState(false);
  const speakNext = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  const refresh = useCallback(async () => {
    const [cartResponse, ordersResponse] = await Promise.all([fetch("/api/cart"), fetch("/api/orders")]);
    if (cartResponse.ok) setCart(await cartResponse.json());
    if (ordersResponse.ok) setOrder((await ordersResponse.json())[0] ?? null);
  }, []);

  // The cart panel follows every tool call the agent makes.
  const toolsDone = messages.flatMap((m) => m.parts).filter((p: any) => p.state === "output-available").length;
  useEffect(() => { refresh(); }, [refresh, toolsDone, status]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "nearest" }); }, [messages]);

  // Live tracking over server-sent events; status changes show in the chat.
  const liveId = order && !["DELIVERED", "CANCELLED"].includes(order.status) ? order.order_id : null;
  useEffect(() => {
    if (!liveId) return;
    const events = new EventSource(`/api/orders/${liveId}/stream`);
    events.onmessage = (event) => setOrder(JSON.parse(event.data));
    return () => events.close();
  }, [liveId]);

  // Voice out: read the reply aloud when the question was spoken.
  useEffect(() => {
    if (status !== "ready" || !speakNext.current) return;
    speakNext.current = false;
    const text = messages.at(-1)?.parts.map((p: any) => (p.type === "text" ? p.text : "")).join(" ").trim();
    if (text) window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }, [status, messages]);

  // Offer one-tap answers when the latest reply is a preview waiting for a yes.
  const lastParts: any[] = messages.at(-1)?.role === "assistant" ? messages.at(-1)!.parts : [];
  const worked = (name: string) => lastParts.some((p) => p.toolName === name && p.output && !p.output.error);
  const awaitingYes = status === "ready" && !!cart?.items.length && worked("preview_order") && !worked("place_order");

  function send(text: string) {
    if (!text.trim() || busy) return;
    sendMessage({ text });
    setInput("");
  }

  function listen() {
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Recognition) return alert("Voice input needs Chrome or Edge.");
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.onresult = (event: any) => {
      speakNext.current = true;
      send(event.results[0][0].transcript);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(readProfile(new FormData(event.currentTarget))),
    });
    if (response.ok) { setEditing(false); onProfileChange(); }
  }

  async function makeToken() {
    const response = await fetch("/api/token", { method: "POST" });
    if (response.ok) setToken((await response.json()).token);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    location.reload();
  }

  return (
    <>
      <header>
        <h1><span className="logo" aria-hidden>🧞</span>Twiggy Genie</h1>
        <span className="tag">📍 {user.city}</span>
        <span className="tag">{user.diet === "nonveg" ? "non-veg" : user.diet}</span>
        {!!user.allergens.length && <span className="tag warn">no {user.allergens.join(", ").replaceAll("_", " ")}</span>}
        <button className="ghost" onClick={() => setEditing(!editing)}>Profile</button>
        <button className="ghost" onClick={logout}>Log out</button>
      </header>
      <main>
        <section className="card chat">
          <div className="log" aria-live="polite">
            {!messages.length && (
              <div className="welcome">
                <span className="logo" aria-hidden>🧞</span>
                <h2>What are you craving?</h2>
                <p className="muted">I only suggest food that fits your diet and allergies, and never order without your yes.</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((s) => <button key={s} className="ghost" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {messages.map((message) => message.parts.map((part: any, i) => {
              if (part.type === "text" && part.text) {
                return <div key={`${message.id}-${i}`} className={`msg ${message.role}`}>{part.text.replace(/\*\*|^#+ /gm, "")}</div>;
              }
              if (part.type !== "dynamic-tool") return null;
              const failed = part.state === "output-error" || part.output?.error;
              return (
                <details key={`${message.id}-${i}`} className={`tool ${failed ? "failed" : part.state === "output-available" ? "done" : ""}`}>
                  <summary><b>{failed ? "!" : part.state === "output-available" ? "✓" : "…"}</b> {TOOL_LABELS[part.toolName] ?? part.toolName}</summary>
                  <pre>{part.toolName + " " + JSON.stringify({ input: part.input, output: part.output ?? part.errorText }, null, 2)}</pre>
                </details>
              );
            }))}
            {awaitingYes && (
              <div className="confirm">
                <button onClick={() => send("Yes, place it")}>Yes, place it</button>
                <button className="ghost" onClick={() => send("No, don't place it")}>Not now</button>
              </div>
            )}
            {status === "submitted" && <div className="typing" aria-label="Genie is thinking"><span /><span /><span /></div>}
            {error && <div className="error">{readable(error.message)}</div>}
            <div ref={bottom} />
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="What are you craving?" aria-label="Message" />
            <button type="button" className="ghost" onClick={listen} disabled={busy || listening}>
              {listening ? "Listening…" : "🎤"}
            </button>
            <button disabled={busy || !input.trim()}>Send</button>
          </form>
        </section>
        <aside>
          {editing && (
            <form className="card" onSubmit={saveProfile}>
              <h2>Your profile</h2>
              <ProfileFields profile={user} />
              <p><button>Save</button></p>
            </form>
          )}
          <div className="card">
            <h2>🛒 Cart {cart?.restaurant && <span className="muted">· {cart.restaurant.name}</span>}</h2>
            {!cart?.items.length && <p className="muted">Nothing here yet.</p>}
            {cart?.items.map((item) => (
              <div className="row" key={item.dish_id}><span>{item.qty} × {item.name}</span><span>₹{item.line_total}</span></div>
            ))}
            {!!cart?.items.length && (
              <div className="row total"><strong>Total · about {cart.eta_minutes} min</strong><strong>₹{cart.total}</strong></div>
            )}
          </div>
          {order && (
            <div className="card">
              <h2>🛵 Latest order</h2>
              <div className="row"><span>{order.restaurant}</span><span>₹{order.total}</span></div>
              {order.status !== "CANCELLED" && (
                <div className="steps" aria-hidden>
                  {STAGES.map((stage, i) => <i key={stage} className={i <= STAGES.indexOf(order.status) ? "on" : ""} />)}
                </div>
              )}
              <div className="row"><span className="status">{order.status.replaceAll("_", " ").toLowerCase()}</span><span className="muted">ETA {order.eta_minutes} min</span></div>
              {["PLACED", "ACCEPTED"].includes(order.status) && (
                <button className="ghost" onClick={async () => { await fetch(`/api/orders/${order.order_id}`, { method: "DELETE" }); refresh(); }}>
                  Cancel order
                </button>
              )}
            </div>
          )}
          <div className="card">
            <h2>Use from your AI assistant</h2>
            <p className="muted">Connect any MCP client to <code>/mcp</code> with your personal token.</p>
            <button className="ghost" onClick={makeToken}>Create token</button>
            {token && <p><code>{token}</code></p>}
          </div>
        </aside>
      </main>
    </>
  );
}
