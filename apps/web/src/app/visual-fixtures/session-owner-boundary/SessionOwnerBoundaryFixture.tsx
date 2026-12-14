"use client";

import { useEffect, useState } from "react";
import { RouteSurface } from "@/components/layout/RouteSurface";
import { supabase } from "@/lib/supabaseClient";

// Deliberately synthetic local browser fixtures, never real credentials or
// evidence of backend authentication. The server page is fail-closed outside
// the existing local visual-fixture mode.
function syntheticSession(owner: 1 | 2) {
  const sub = `00000000-0000-0000-0000-${String(owner).padStart(12, "0")}`;
  const payload = btoa(JSON.stringify({ exp: 4000000000, sub }))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return { access_token: `e30.${payload}.fixture`, refresh_token: "fixture-refresh" };
}

export default function SessionOwnerBoundaryFixture() {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState("");
  useEffect(() => { setReady(true); }, []);
  async function change(owner: 1 | 2) {
    const { error } = await supabase.auth.setSession(syntheticSession(owner));
    setStatus(error ? "Fixture Auth failed" : "Fixture Auth complete");
  }
  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    setStatus(error ? "Fixture Auth failed" : "Fixture Auth complete");
  }
  return (
    <>
      <div aria-label="Synthetic session controls">
        <button type="button" disabled={!ready} onClick={() => void change(1)}>Same owner session</button>
        <button type="button" disabled={!ready} onClick={() => void change(2)}>Replace owner session</button>
        <button type="button" disabled={!ready} onClick={() => void signOut()}>End owner session</button>
        <p role="status">{status}</p>
      </div>
      <RouteSurface>
        <h1>Owner A private content</h1>
        <label>Private draft<input value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
      </RouteSurface>
    </>
  );
}
