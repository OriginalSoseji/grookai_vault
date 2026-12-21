"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Check, Plus, Search, Trash2 } from "lucide-react";
import { allocationPreview } from "@/lib/sales/acquisitionAllocation.mjs";
import { conditions, minor, money } from "@/lib/sales/salesDesk.mjs";
import { confirmedPurchaseReceipt, purchaseRequest, validatePurchaseRequest, type PurchaseReceipt, type PurchaseRequest } from "@/lib/sales/salesPurchase.mjs";
import s from "./SalesDesk.module.css";

type Printing = { id: string; finish_label: string; printing_gv_id: string };
type Card = { id: string; name: string; set_code?: string; number?: string; image?: string | null; printings?: Printing[] };
type Line = { id: string; cardId: string; printingId: string; description: string; condition: string; image?: string | null; reference: string; allocated: string };

const blankSeller = { name: "", email: "", phone: "", wants: "", notes: "" };

type PendingPurchase = { owner: string; revision: number; request: PurchaseRequest | null };

function readPending(key: string, owner: string): PendingPurchase {
  const raw = localStorage.getItem(key);
  if (raw === null) return { owner, revision: 0, request: null };
  const saved = JSON.parse(raw);
  if (saved?.owner !== owner || !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
      saved.revision >= Number.MAX_SAFE_INTEGER || Object.keys(saved).sort().join(",") !== "owner,request,revision") {
    throw Error("The saved purchase needs review.");
  }
  const request = saved.request === null ? null : validatePurchaseRequest(saved.request);
  if (request && (request.cart.customerId !== null || request.cart.payments.length !== 1 ||
      request.cart.items.some(line => !line.addToVault))) {
    throw Error("This purchase does not belong to inventory intake.");
  }
  return { owner, revision: saved.revision, request };
}

function savePending(key: string, state: PendingPurchase) {
  const raw = JSON.stringify(state);
  localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw) throw Error("Purchase recovery storage is unavailable.");
}

export default function InventoryAcquisitionDesk({ owner }: { owner: string }) {
  return <PurchaseDesk key={owner} owner={owner} />;
}

function PurchaseDesk({ owner }: { owner: string }) {
  const [searchKey, setSearchKey] = useState({ query: "", game: "pokemon" });
  const { query, game } = searchKey;
  const [search, setSearch] = useState<{
    key: typeof searchKey; cards: Card[]; searching: boolean; error: string;
  } | null>(null);
  // A return to the same text after a switch still needs a fresh response.
  const current = search?.key === searchKey ? search : null;
  const cards = current?.cards ?? [], searching = current?.searching ?? false;
  const [formError, setError] = useState(""), [notice, setNotice] = useState("");
  const error = formError || current?.error || "";
  const [selected, setSelected] = useState<Card | null>(null), [printingId, setPrintingId] = useState(""), [condition, setCondition] = useState("NM");
  const [lines, setLines] = useState<Line[]>([]), [total, setTotal] = useState(""), [mode, setMode] = useState<"equal_split" | "weighted_reference" | "manual">("equal_split");
  const [storeName, setStoreName] = useState(""), [seller, setSeller] = useState(blankSeller), [note, setNote] = useState(""), [method, setMethod] = useState("Cash");
  const [busy, setBusy] = useState(false), [receipt, setReceipt] = useState<PurchaseReceipt | null>(null);
  const key = "grookai.inventory-purchase.v1." + owner;
  const [journal, setJournal] = useState<PendingPurchase | null>(null);
  const [stale, setStale] = useState(false);
  const submitting = useRef(false);
  const disabled = useRef(false);

  useEffect(() => {
    let live = true;
    disabled.current = false;
    function lockDesk() {
      if (!live) return;
      disabled.current = true;
      setStale(true);
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== owner) lockDesk();
    });
    function changed(event: StorageEvent) {
      if (event.key === key || event.key === null) lockDesk();
    }
    window.addEventListener("storage", changed);
    async function restore() {
      if (!owner || !navigator.locks) throw Error("Safe purchase recovery is unavailable.");
      const state = await navigator.locks.request(key, () => readPending(key, owner));
      if (live) setJournal(state);
    }
    void restore().catch(() => { if (live) setStale(true); });
    return () => { live = false; disabled.current = true; subscription.unsubscribe(); window.removeEventListener("storage", changed); };
  }, [key, owner]);
  const totalMinor = minor(total) ?? 0;
  // Preserve incomplete decimal text while editing. Only parsed cents reach a purchase.
  const amounts = useMemo(() => lines.map(line => ({
    referenceMinor: line.reference === "" ? null : minor(line.reference),
    allocatedMinor: line.allocated === "" ? 0 : minor(line.allocated),
  })), [lines]);
  const badReference = (index: number) => lines[index].reference !== "" && !amounts[index].referenceMinor;
  const invalidAmount = amounts.some((amount, index) =>
    badReference(index) || (mode === "manual" && amount.allocatedMinor === null));
  const allocations = useMemo(() => allocationPreview(totalMinor, amounts, mode), [totalMinor, amounts, mode]);
  const allocatedTotal = allocations.reduce((sum, value) => sum + value, 0);

  function changeSearch(nextQuery: string, nextGame: string) {
    if (query === nextQuery && game === nextGame) return;
    setSearchKey({ query: nextQuery, game: nextGame });
    setSelected(null);
    setPrintingId("");
  }

  useEffect(() => {
    const { query, game } = searchKey;
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      if (signal.aborted) return;
      setSearch({ key: searchKey, cards: [], searching: true, error: "" });
      try {
        const response = await fetch(`/api/sales/desk?action=catalog&q=${encodeURIComponent(query)}&game=${encodeURIComponent(game)}`, { cache: "no-store", signal });
        const data = await response.json();
        if (signal.aborted) return;
        if (!response.ok) throw Error(data.error ?? "Search failed");
        setSearch({ key: searchKey, cards: data.cards ?? [], searching: false, error: "" });
      } catch (cause) {
        if (signal.aborted) return;
        const message = cause instanceof Error ? cause.message : "Search failed";
        setSearch({ key: searchKey, cards: [], searching: false, error: message });
      }
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchKey]);

  function choose(card: Card) {
    setSelected(card); setPrintingId(card.printings?.length === 1 ? card.printings[0].id : ""); setCondition("NM"); setError("");
  }
  function addLine() {
    if (!selected || !printingId) { setError("Choose the exact printing/finish before adding the copy."); return; }
    if (lines.length >= 50) { setError("A purchase can contain up to 50 exact copies."); return; }
    const printing = selected.printings?.find(item => item.id === printingId);
    if (!printing) { setError("That printing is no longer available. Search again."); return; }
    setLines(current => [...current, { id: crypto.randomUUID(), cardId: selected.id, printingId, description: `${selected.name} · ${printing.printing_gv_id} · ${condition}`, condition, image: selected.image, reference: "", allocated: "" }]);
    setSelected(null);
    setError("");
  }
  async function submit() {
    if (disabled.current || !journal || stale || submitting.current || receipt) return;
    if (!journal.request && !lines.length) { setError("Add at least one exact card copy."); return; }
    if (!journal.request && invalidAmount) {
      setError("Correct the highlighted amounts before recording this purchase.");
      return;
    }
    if (!journal.request && (!totalMinor || allocatedTotal !== totalMinor)) {
      setError("Enter the total paid. The allocation must reconcile exactly to that total.");
      return;
    }
    submitting.current = true;
    setBusy(true); setError(""); setNotice("");
    let attempted = journal.request !== null;
    try {
      const request = journal.request ?? purchaseRequest({
        storeName: storeName.trim() || "grookai vault",
        items: lines.map((line, index) => ({ description: line.description, quantity: 1, unitMinor: allocations[index], referenceMinor: amounts[index].referenceMinor, rateBps: amounts[index].referenceMinor == null ? null : 10000, cardId: line.cardId, printingId: line.printingId, condition: line.condition, addToVault: true })),
        payments: [{ method, amountMinor: totalMinor, tenderedMinor: totalMinor }], note, customerId: null, customer: seller, confirmed: true,
      }, crypto.randomUUID());
      await navigator.locks.request(key, async () => {
        if (disabled.current) return;
        const current = readPending(key, owner);
        if (JSON.stringify(current) !== JSON.stringify(journal)) {
          setStale(true);
          return;
        }
        const pending = current.request ? current : { owner, revision: current.revision + 1, request };
        if (!current.request) {
          savePending(key, pending);
          setJournal(pending);
        }
        attempted = true;
        // A prior acknowledgement can be lost even though the purchase already created inventory.
        let recovered: unknown = null;
        if (current.request) {
          const check = await fetch("/api/sales/desk?action=recover&id=" + encodeURIComponent(request.id), {
            credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000),
          });
          if (!check.ok) throw Error("Receipt unavailable");
          recovered = (await check.json()).receipt;
        }
        let rejected = false;
        if (disabled.current) return;
        if (recovered === null) {
          const response = await fetch("/api/sales/desk", {
            method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
            signal: AbortSignal.timeout(30000), body: JSON.stringify({ action: "purchase", owner, ...request }),
          });
          const data = await response.json();
          if (!response.ok && data.rejected !== true) throw Error("Unconfirmed purchase");
          rejected = !response.ok;
          recovered = data.result;
        }
        if (disabled.current) return;
        const result = rejected ? null : confirmedPurchaseReceipt(recovered, request);
        if (JSON.stringify(readPending(key, owner)) !== JSON.stringify(pending)) {
          setStale(true);
          return;
        }
        if (rejected && current.request && !lines.length) {
          // Reload recovered only the immutable request. Restore its exact cents for correction.
          const cart = request.cart;
          const restored = cart.items.map((line, index) => {
            if (!line.cardId || !line.printingId || !line.condition) throw Error("Missing purchase identity");
            return { id: request.id + "-" + index, description: line.description, cardId: line.cardId,
              printingId: line.printingId, condition: line.condition, referenceMinor: line.referenceMinor,
              allocatedMinor: line.unitMinor };
          });
          setLines(restored.map(({ referenceMinor, allocatedMinor, ...copy }) => ({
            ...copy, reference: referenceMinor === null ? "" : money(referenceMinor), allocated: money(allocatedMinor),
          })));
          setTotal(money(restored.reduce((sum, item) => sum + item.allocatedMinor, 0)));
          setMode("manual");
          setSeller({ ...cart.customer });
          setNote(cart.note);
          setMethod(cart.payments[0].method);
        }
        const settled = { owner, revision: pending.revision + 1, request: null };
        savePending(key, settled);
        setJournal(settled);
        if (result) {
          setReceipt(result);
          setNotice("Purchase recorded. Each exact GVVI was created with its allocated COG.");
        } else {
          setError("Purchase rejected. Review availability and details before recording.");
        }
      });
    } catch (cause) {
      setError(attempted ? "Purchase not confirmed. Recover this purchase before entering another." :
        cause instanceof Error ? cause.message : "Unable to prepare this purchase.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function reset() {
    setLines([]); setTotal(""); setReceipt(null); setNotice(""); setError(""); setSeller(blankSeller);
    setNote(""); setSelected(null); setPrintingId(""); setMethod("Cash"); setMode("equal_split");
  }

  return <main className={s.shell}>
    <header className={s.header}><div><Link href="/account/store/sales"><ArrowLeft size={15}/> Sales desk</Link><h1>Buy / intake <span>Every card gets an exact GVVI cost trail.</span></h1></div><div className={s.actions}><Link href="/account/store/inventory-cost">Inventory aging & backfill</Link></div></header>
    {!stale && error && <div role="alert" className={s.error}>{error}</div>}
    {!stale && notice && <p role="status" className={s.notice}>{notice}</p>}
    {stale ? <section role="alert" className={s.saved}>
      <h2>Check saved purchases</h2>
      <p>The account or saved purchase changed, or recovery storage is unavailable. Reopen intake in this account and check receipts before recording again.</p>
    </section> : !journal ? <p role="status">Checking saved purchases…</p> : journal.request ? <section className={s.saved}>
      <h2>{busy ? "Checking purchase…" : "Recover this purchase"}</h2>
      <p>{journal.request.cart.items.length} exact copies · ${money(journal.request.cart.items.reduce((sum, item) => sum + item.unitMinor * item.quantity, 0))}</p>
      <p>Check the receipt first. If it is missing, retry the same purchase with its original ID. Do not pay the seller again.</p>
      <button className={s.primary} disabled={busy} onClick={() => void submit()}>Check receipt and retry if missing</button>
    </section> : receipt ? <section className={s.saved}><Check /><h2>Purchase recorded</h2><p>{receipt.number} · {receipt.items.length} exact copies · ${money(receipt.purchaseMinor)}</p><p>Each card is now in Vault with its GVVI, purchase COG, acquisition date, and batch link.</p><button className={s.primary} onClick={reset}>Record another purchase</button></section> : <fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}><div className={s.workspace}>
      <section className={s.inventory} aria-label="Find exact cards to buy">
        <div className={s.toolbar}><div className={s.tabs}><button aria-pressed={game === "pokemon"} onClick={() => changeSearch(query, "pokemon")}>Pokémon</button><button aria-pressed={game === "mtg"} onClick={() => changeSearch(query, "mtg")}>Magic</button><button aria-pressed={game === "one_piece"} onClick={() => changeSearch(query, "one_piece")}>One Piece</button></div></div>
        <div className={s.search}><Search size={19}/><input aria-label="Find a card to buy" placeholder="Search card, set, number" value={query} onChange={event => changeSearch(event.target.value, game)}/></div>
        <p className={s.resultBar}>{searching ? "Searching…" : query.trim().length < 2 ? "Search the canonical catalog, then choose the exact printing." : `${cards.length} matches`}</p>
        <div className={s.grid}>{cards.map(card => <article className={s.card} key={card.id}><button className={s.art} onClick={() => choose(card)}>{card.image ? <Image unoptimized width={300} height={420} src={card.image} alt={card.name}/> : <span>Artwork unavailable</span>}</button><h3>{card.name}</h3><p>{card.set_code} · {card.number}</p><button className={s.add} onClick={() => choose(card)}><Plus size={15}/> Choose exact copy</button></article>)}</div>
      </section>
      <aside className={s.cart} aria-label="Purchase batch">
        <h2>Purchase batch</h2><p className={s.muted}>Add up to 50 exact cards. The total is allocated in cents and must reconcile exactly.</p>
        {selected && <section className={s.editor}><h3>{selected.name}</h3><label>Exact printing<select value={printingId} onChange={event => setPrintingId(event.target.value)}><option value="">Choose printing / finish</option>{selected.printings?.map(printing => <option key={printing.id} value={printing.id}>{printing.finish_label} · {printing.printing_gv_id}</option>)}</select></label><label>Condition<select value={condition} onChange={event => setCondition(event.target.value)}>{conditions.map(value => <option key={value}>{value}</option>)}</select></label><button className={s.primary} onClick={addLine}><Plus size={16}/> Add exact copy</button></section>}
        <div className={s.lines}>{lines.map((line, index) => <div className={s.line} key={line.id}>{line.image && <Image unoptimized width={80} height={110} src={line.image} alt=""/>}<div><strong>{line.description}</strong><small>GVVI assigned when recorded</small><label>Reference value (optional)<input inputMode="decimal" value={line.reference} aria-describedby={badReference(index) ? `reference-${line.id}` : undefined} aria-invalid={badReference(index)} onChange={event => {
            const reference = event.target.value;
            setLines(current => current.map(item => item.id === line.id ? { ...item, reference } : item));
          }}/></label>
          {badReference(index) && <small id={`reference-${line.id}`}>Enter a positive reference with up to two decimal places, or leave it blank.</small>}{mode === "manual" && <><label>Allocated COG<input inputMode="decimal" value={line.allocated} aria-describedby={amounts[index].allocatedMinor === null ? `allocated-${line.id}` : undefined} aria-invalid={amounts[index].allocatedMinor === null} onChange={event => {
            const allocated = event.target.value;
            setLines(current => current.map(item => item.id === line.id ? { ...item, allocated } : item));
          }}/></label>
          {amounts[index].allocatedMinor === null && <small id={`allocated-${line.id}`}>Enter a cost with up to two decimal places.</small>}</>}<strong>${money(allocations[index] ?? 0)} COG</strong></div><button aria-label={`Remove ${line.description}`} onClick={() => setLines(current => current.filter(item => item.id !== line.id))}><Trash2 size={16}/></button></div>)}</div>
        <label>Total paid (USD)<input inputMode="decimal" placeholder="300.00" value={total} onChange={event => setTotal(event.target.value)}/></label>
        <label>Allocation<select value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="equal_split">Equal split across exact copies</option><option value="weighted_reference">Weighted by reference value</option><option value="manual">Manual per-copy COG</option></select></label>
        {mode === "manual" && <p className={s.muted}>Manual mode uses each line’s COG shown above; enter a reference value only for audit context. Equal split is recommended for a lot purchase.</p>}
        <label>Seller / source<input value={seller.name} placeholder="Seller name (optional)" onChange={event => setSeller({ ...seller, name: event.target.value })}/></label><label>Payment method<select value={method} onChange={event => setMethod(event.target.value)}><option>Cash</option><option>Card (external terminal)</option><option>Bank / payment app</option><option>Other</option></select></label><label>Receipt note<textarea maxLength={500} value={note} onChange={event => setNote(event.target.value)}/></label>
        <dl><dt>Exact copies</dt><dd>{lines.length}</dd><dt>Total paid</dt><dd>${money(totalMinor)}</dd><dt>Allocated COG</dt><dd>${money(allocatedTotal)}</dd></dl>
        <p className={s.muted}>Record only after receiving the cards and completing the payout.</p>
        <button className={s.primary} disabled={busy || invalidAmount || !lines.length || allocatedTotal !== totalMinor || !totalMinor} onClick={() => void submit()}>{busy ? "Recording…" : "Record purchase"}</button>
      </aside>
    </div></fieldset>}
  </main>;
}
