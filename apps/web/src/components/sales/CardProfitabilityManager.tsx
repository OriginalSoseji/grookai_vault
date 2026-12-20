"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, RefreshCw } from "lucide-react";
import { minor, money } from "@/lib/sales/salesDesk.mjs";
import { allocationPreview } from "@/lib/sales/acquisitionAllocation.mjs";
import { cardProfit, taxInclusivePortion } from "@/lib/sales/cardProfit.mjs";
import type { SalesTaxMode } from "@/lib/sales/cardProfit.mjs";
import { readIncomeTaxBps, writeIncomeTaxBps } from "@/lib/sales/cardProfitSettings.mjs";
import s from "./SalesDesk.module.css";

type CardRow = { instanceId: string; gvviId: string | null; name: string; setCode: string; number: string; condition: string; acquisitionDate: string; acquisitionCostMinor: number | null; saleAt: string | null; saleRequestId: string | null; saleMinor: number | null; allocatedSalesTaxMinor: number; sellingFeeMinor: number | null; sellingFeeRecorded: boolean; netRevenueMinor: number | null; grossProfitMinor: number | null; incomeTaxMinor: number | null; profitAfterTaxMinor: number | null; marketPriceMinor: number | null; marketPriceSource: string | null; marketPriceAsOf: string | null; estimatedGrossProfitMinor: number | null; squareSale?: boolean; squareTaxCollectedMinor?: number | null; requiresSaleReview?: boolean; status: "realized" | "sold_unknown_cost" | "unsold" | "needs_reconciliation" };
type Totals = { realizedRevenueMinor: number; realizedCogMinor: number; sellingFeeMinor: number; grossProfitMinor: number; incomeTaxMinor: number; profitAfterTaxMinor: number; knownSoldCount: number; unknownCostCount: number; unsoldCount: number };

const n = (value: unknown) => typeof value === "number" ? value : Number(value ?? 0);

// Parse percentages as decimal digits. A valid rate such as 2.55% is exactly 255 basis points.
function percentBps(value: string): number {
  const parsed = minor(value.trim().replace(/^\.(?=\d)/, "0."));
  return parsed != null && parsed >= 0 && parsed <= 10000 ? parsed : Number.NaN;
}

export default function CardProfitabilityManager() {
  const [rows, setRows] = useState<CardRow[]>([]), [totals, setTotals] = useState<Totals | null>(null);
  const [offers, setOffers] = useState<Record<string, string>>({});
  const [cogInputs, setCogInputs] = useState<Record<string, string>>({}), [cogDates, setCogDates] = useState<Record<string, string>>({});
  const [selectedSoldIds, setSelectedSoldIds] = useState<string[]>([]), [bulkCogInputs, setBulkCogInputs] = useState<Record<string, string>>({}), [bulkTotal, setBulkTotal] = useState(""), [bulkDate, setBulkDate] = useState(new Date().toISOString().slice(0, 10)), [bulkMode, setBulkMode] = useState<"equal_split" | "manual">("equal_split");
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [dateBasis, setDateBasis] = useState<"acquired" | "sold">("acquired"), [tax, setTax] = useState("25.00"), [salesTaxRate, setSalesTaxRate] = useState("0.00"), [taxMode, setTaxMode] = useState<SalesTaxMode>("pass_through"), [sellingFeeRate, setSellingFeeRate] = useState("0.00"), [sellingFeeFixed, setSellingFeeFixed] = useState("0.00");
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [backfilling, setBackfilling] = useState<string | null>(null), [backfillingCog, setBackfillingCog] = useState<string | null>(null);
  const selectedSoldRows = rows.filter(row => selectedSoldIds.includes(row.instanceId) && row.status === "sold_unknown_cost");
  const bulkTotalMinorValue = minor(bulkTotal);
  const bulkTotalMinor = bulkTotalMinorValue ?? 0;
  const bulkAllocations = allocationPreview(bulkTotalMinor, selectedSoldRows.map(row => ({ ...row, allocatedMinor: minor(bulkCogInputs[row.instanceId] ?? "") ?? 0 })), bulkMode);
  const bulkAllocatedTotal = bulkAllocations.reduce((sum, value) => sum + value, 0);
  const [settingsPending, setSettingsPending] = useState(true);
  const [settingsNotice, setSettingsNotice] = useState("");
  const saveQueue = useRef(Promise.resolve());
  const saveVersion = useRef(0);
  const persistSettings = (incomeTaxBps: number, mode: SalesTaxMode, salesTaxRateBps: number, feeBps = percentBps(sellingFeeRate), feeFixedMinor = minor(sellingFeeFixed)) => {
    if (![incomeTaxBps, salesTaxRateBps, feeBps].every(bps => Number.isInteger(bps) && bps >= 0 && bps <= 10000)
      || feeFixedMinor == null || feeFixedMinor < 0 || feeFixedMinor > 1000000) return;
    writeIncomeTaxBps(window.localStorage, incomeTaxBps);
    const version = ++saveVersion.current;
    const body = JSON.stringify({ action: "settings", incomeTaxBps, salesTaxMode: mode, salesTaxRateBps, sellingFeeBps: feeBps, sellingFeeFixedMinor: feeFixedMinor });
    setSettingsNotice("");
    saveQueue.current = saveQueue.current.then(async () => {
      if (version !== saveVersion.current) return;
      const result = await fetch("/api/inventory/acquisition", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body });
      if (!result.ok) throw Error("Settings not saved");
    }).catch(() => {
      if (version === saveVersion.current) setSettingsNotice("Settings could not be saved. This report uses your local estimates.");
    });
  };
  useEffect(() => {
    let active = true;
    const fallback = readIncomeTaxBps(window.localStorage);
    setTax((fallback / 100).toFixed(2));
    void fetch("/api/inventory/acquisition?action=settings", { cache: "no-store" }).then(async response => response.ok ? response.json() : null).then(settings => {
      if (!active) return;
      if (!settings) throw Error("Settings unavailable");
      const bps = Number(settings.incomeTaxBps), rateBps = Number(settings.salesTaxRateBps ?? 0), feeBps = Number(settings.sellingFeeBps ?? 0), feeFixedMinor = Number(settings.sellingFeeFixedMinor ?? 0), mode = settings.salesTaxMode === "include_in_offer" ? "include_in_offer" : "pass_through";
      if (Number.isInteger(bps) && bps >= 0 && bps <= 10000) { setTax((bps / 100).toFixed(2)); writeIncomeTaxBps(window.localStorage, bps); }
      if (Number.isInteger(rateBps) && rateBps >= 0 && rateBps <= 10000) setSalesTaxRate((rateBps / 100).toFixed(2));
      if (Number.isInteger(feeBps) && feeBps >= 0 && feeBps <= 10000) setSellingFeeRate((feeBps / 100).toFixed(2));
      if (Number.isSafeInteger(feeFixedMinor) && feeFixedMinor >= 0 && feeFixedMinor <= 1000000) setSellingFeeFixed((feeFixedMinor / 100).toFixed(2));
      setTaxMode(mode);
    }).catch(() => {
      if (active) setSettingsNotice("Saved settings could not load. Check your local estimates.");
    }).finally(() => { if (active) setSettingsPending(false); });
    return () => { active = false; };
  }, []);
  // Settings and filter changes can finish out of order. Only the latest
  // request may change the visible report or enable its CSV export.
  const reportRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++reportRequest.current;
    setLoading(true); setError("");
    try {
      const incomeTaxBps = percentBps(tax);
      if (!Number.isInteger(incomeTaxBps) || incomeTaxBps < 0 || incomeTaxBps > 10000) throw Error("Income tax must be between 0% and 100%.");
      const query = new URLSearchParams({ action: "card-pnl", dateBasis, incomeTaxBps: String(incomeTaxBps), salesTaxMode: taxMode, limit: "5000" });
      if (from) query.set("from", new Date(`${from}T00:00:00`).toISOString());
      if (to) query.set("to", new Date(`${to}T00:00:00`).toISOString());
      const response = await fetch(`/api/inventory/acquisition?${query}`, { cache: "no-store" });
      const data = await response.json();
      if (request !== reportRequest.current) return;
      if (!response.ok) throw Error(data.error ?? "Card profitability could not load");
      const feeBps = percentBps(sellingFeeRate), feeFixedMinor = minor(sellingFeeFixed);
      if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10000 || feeFixedMinor == null || feeFixedMinor < 0 || feeFixedMinor > 1000000) throw Error("Selling fees must be a percentage from 0% to 100% and a fixed fee from $0.00 to $10,000.00.");
      const items: CardRow[] = (data.items ?? []).map((row: CardRow): CardRow => {
        if (row.requiresSaleReview || row.status === "needs_reconciliation") {
          return { ...row, status: "needs_reconciliation", netRevenueMinor: null, grossProfitMinor: null, incomeTaxMinor: null, profitAfterTaxMinor: null };
        }
        const sellingFeeMinor = row.saleMinor == null ? 0 : row.sellingFeeMinor == null ? Math.round(row.saleMinor * feeBps / 10000) + feeFixedMinor : row.sellingFeeMinor;
        const netRevenueMinor = row.netRevenueMinor == null ? null : row.netRevenueMinor - sellingFeeMinor;
        const grossProfitMinor = netRevenueMinor != null && row.acquisitionCostMinor != null ? netRevenueMinor - row.acquisitionCostMinor : null;
        const incomeTaxBps = percentBps(tax);
        const incomeTaxMinor = grossProfitMinor == null ? null : grossProfitMinor > 0 ? Math.round(grossProfitMinor * incomeTaxBps / 10000) : 0;
        return { ...row, saleRequestId: row.saleRequestId ?? null, sellingFeeRecorded: Boolean(row.sellingFeeRecorded), sellingFeeMinor, netRevenueMinor, grossProfitMinor, incomeTaxMinor, profitAfterTaxMinor: grossProfitMinor == null ? null : grossProfitMinor - (incomeTaxMinor ?? 0) };
      });
      const realized = items.filter(row => row.status === "realized");
      setRows(items); setTotals({ realizedRevenueMinor: realized.reduce((sum, row) => sum + (row.netRevenueMinor ?? 0), 0), realizedCogMinor: realized.reduce((sum, row) => sum + (row.acquisitionCostMinor ?? 0), 0), sellingFeeMinor: realized.reduce((sum, row) => sum + (row.sellingFeeMinor ?? 0), 0), grossProfitMinor: realized.reduce((sum, row) => sum + (row.grossProfitMinor ?? 0), 0), incomeTaxMinor: realized.reduce((sum, row) => sum + (row.incomeTaxMinor ?? 0), 0), profitAfterTaxMinor: realized.reduce((sum, row) => sum + (row.profitAfterTaxMinor ?? 0), 0), knownSoldCount: realized.length, unknownCostCount: items.filter(row => row.status === "sold_unknown_cost").length, unsoldCount: items.filter(row => row.status === "unsold").length });
    } catch (cause) {
      if (request !== reportRequest.current) return;
      setRows([]);
      setTotals(null);
      setError(cause instanceof Error ? cause.message : "Card profitability could not load");
    } finally {
      if (request === reportRequest.current) setLoading(false);
    }
  }, [dateBasis, from, sellingFeeFixed, sellingFeeRate, tax, taxMode, to]);
  // A pending backfill must refresh with the current settings, even if
  // the user changed them while the write was in flight.
  const refreshReport = useRef(load);
  useEffect(() => {
    refreshReport.current = load;
    void load();
    return () => { reportRequest.current += 1; };
  }, [load]);
  async function backfillFee(row: CardRow) {
    if (!row.saleRequestId || row.sellingFeeRecorded) return;
    const sellingFeeBps = percentBps(sellingFeeRate);
    const sellingFeeFixedMinor = minor(sellingFeeFixed);
    if (!Number.isInteger(sellingFeeBps) || sellingFeeBps < 0 || sellingFeeBps > 10000 || sellingFeeFixedMinor == null || sellingFeeFixedMinor < 0 || sellingFeeFixedMinor > 1000000) {
      setError("Selling fee assumption must be valid before it can be locked.");
      return;
    }
    setBackfilling(row.instanceId); setError("");
    try {
      const response = await fetch("/api/inventory/acquisition", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: "backfill-selling-fee", requestId: row.saleRequestId, sellingFeeBps, sellingFeeFixedMinor }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Selling fee snapshot could not be saved");
      await refreshReport.current();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Selling fee snapshot could not be saved"); }
    finally { setBackfilling(null); }
  }
  async function backfillCog(row: CardRow) {
    const costMinor = minor(cogInputs[row.instanceId] ?? "");
    const paidDate = cogDates[row.instanceId] ?? row.acquisitionDate.slice(0, 10);
    if (costMinor == null || costMinor < 0 || costMinor > 100000000000 || !paidDate) { setError("Enter an exact non-negative COG and paid date before saving."); return; }
    setBackfillingCog(row.instanceId); setError("");
    try {
      const response = await fetch("/api/inventory/acquisition", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: "sold-cog-backfill", instanceId: row.instanceId, gvviId: row.gvviId, paidAt: new Date(`${paidDate}T12:00:00`).toISOString(), costMinor }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Sold COG backfill could not be saved");
      await refreshReport.current();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sold COG backfill could not be saved"); }
    finally { setBackfillingCog(null); }
  }
  async function backfillSoldBatch() {
    if (!selectedSoldRows.length || bulkTotalMinorValue == null || bulkTotalMinor < 0 || bulkAllocatedTotal !== bulkTotalMinor || !bulkDate || selectedSoldRows.some(row => !row.gvviId)) {
      setError("Select sold copies and enter a paid total that reconciles exactly.");
      return;
    }
    setBackfillingCog("bulk"); setError("");
    try {
      const response = await fetch("/api/inventory/acquisition", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: "sold-cog-batch", id: crypto.randomUUID(), paidAt: new Date(`${bulkDate}T12:00:00`).toISOString(), totalPaidMinor: bulkTotalMinor, lines: selectedSoldRows.map((row, index) => ({ instanceId: row.instanceId, gvviId: row.gvviId, allocatedMinor: bulkAllocations[index] })) }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Sold COG bulk backfill could not be saved");
      setSelectedSoldIds([]); setBulkCogInputs({}); setBulkTotal("");
      await refreshReport.current();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sold COG bulk backfill could not be saved"); }
    finally { setBackfillingCog(null); }
  }
  const estimatedRemainingAfterTax = rows.reduce((sum, row) => {
    const taxBps = percentBps(tax);
    if (row.status !== "unsold" || row.acquisitionCostMinor == null || row.marketPriceMinor == null || !Number.isInteger(taxBps) || taxBps < 0 || taxBps > 10000) return sum;
    const feeBps = percentBps(sellingFeeRate);
    if (!Number.isInteger(feeBps)) return sum;
    const fixedFeeMinor = minor(sellingFeeFixed);
    if (fixedFeeMinor == null || fixedFeeMinor < 0 || fixedFeeMinor > 1000000) return sum;
    const sellingFeeMinor = Math.round(row.marketPriceMinor * feeBps / 10000) + fixedFeeMinor;
    return sum + (cardProfit({ saleMinor: row.marketPriceMinor, costMinor: row.acquisitionCostMinor, incomeTaxBps: taxBps, sellingFeeMinor })?.profitAfterTaxMinor ?? 0);
  }, 0);
  function exportCsv() {
    const headers = ["GVVI", "Card", "Set", "Number", "Condition", "Acquisition date", "Sale date", "COG", "Sale", "Sales tax", "Selling fee", "Fee basis", "Net revenue", "Gross profit", "Income tax estimate", "Profit after tax", "Status", "Sale time basis"];
    const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const body = rows.map(row => [row.gvviId, row.name, row.setCode, row.number, row.condition, row.acquisitionDate, row.saleAt, row.acquisitionCostMinor == null ? "" : money(row.acquisitionCostMinor), row.saleMinor == null ? "" : money(row.saleMinor), row.saleMinor == null ? "" : money(row.squareTaxCollectedMinor ?? row.allocatedSalesTaxMinor), row.saleMinor == null ? "" : money(n(row.sellingFeeMinor)), row.saleMinor == null ? "" : row.sellingFeeRecorded ? "Recorded" : "Estimated", row.netRevenueMinor == null ? "" : money(row.netRevenueMinor), row.grossProfitMinor == null ? "" : money(row.grossProfitMinor), row.incomeTaxMinor == null ? "" : money(row.incomeTaxMinor), row.profitAfterTaxMinor == null ? "" : money(row.profitAfterTaxMinor), row.status, row.squareSale ? "Square recorded" : row.saleAt ? "Receipt" : ""].map(escape).join(","));
    const summary = totals ? [["Report date basis", dateBasis === "sold" ? "Sale date" : "Acquisition date"], ["Realized revenue", money(n(totals.realizedRevenueMinor))], ["Realized COG", money(n(totals.realizedCogMinor))], ["Selling fees", money(n(totals.sellingFeeMinor))], ["Realized gross profit", money(n(totals.grossProfitMinor))], ["Estimated income tax", money(n(totals.incomeTaxMinor))], [rows.some(row => row.squareSale && row.status === "realized" && !row.sellingFeeRecorded) ? "Estimated profit after tax" : "Realized profit after tax", money(n(totals.profitAfterTaxMinor))], ["Potential unsold profit after tax", money(estimatedRemainingAfterTax)], [], []].map(row => row.map(escape).join(",")) : [];
    const blob = new Blob([[...summary, headers.map(escape).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `grookai-card-pnl-${dateBasis}-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }
  return <main className={s.shell}>
    <header className={s.header}><div><Link href="/account/store/inventory-cost"><ArrowLeft size={15}/> Inventory aging & COG</Link><h1>Per-card P&amp;L <span>Exact GVVI cost, sale proceeds, estimated income tax, and profit after tax.</span></h1></div><div className={s.actions}><button onClick={exportCsv} disabled={settingsPending || loading || rows.length === 0}><Download size={16}/> Export CSV</button><button onClick={() => void load()} disabled={loading}><RefreshCw size={16}/> Refresh</button></div></header>
    {settingsNotice && <div role="status" className={s.error}>{settingsNotice}</div>}
    {error && <div role="alert" className={s.error}>{error}</div>}

    <section className={s.toolbar}><label>Date basis<select value={dateBasis} onChange={event => setDateBasis(event.target.value as "acquired" | "sold")}><option value="acquired">Acquisition date</option><option value="sold">Sale date</option></select></label><label>{dateBasis === "sold" ? "Sold from" : "Acquired from"}<input type="date" value={from} onChange={event => setFrom(event.target.value)}/></label><label>{dateBasis === "sold" ? "Sold to" : "Acquired to"}<input type="date" value={to} onChange={event => setTo(event.target.value)}/></label><label>Estimated income tax rate<input inputMode="decimal" disabled={settingsPending} value={tax} onChange={event => { const value = event.target.value; setTax(value); const bps = percentBps(value); if (Number.isInteger(bps) && bps >= 0 && bps <= 10000) persistSettings(bps, taxMode, percentBps(salesTaxRate)); }} aria-label="Estimated income tax rate"/><small>Used only to estimate tax on positive gross profit.</small></label><label>Selling fee rate<input inputMode="decimal" disabled={settingsPending} value={sellingFeeRate} onChange={event => { const value = event.target.value; setSellingFeeRate(value); const bps = percentBps(value); if (Number.isInteger(bps) && bps >= 0 && bps <= 10000) persistSettings(percentBps(tax), taxMode, percentBps(salesTaxRate), bps, minor(sellingFeeFixed)); }} aria-label="Selling fee rate"/><small>Estimated fee deducted before income tax.</small></label><label>Fixed fee per sold card<input inputMode="decimal" disabled={settingsPending} value={sellingFeeFixed} onChange={event => { const value = event.target.value; setSellingFeeFixed(value); const fixed = minor(value); if (fixed != null && fixed <= 1000000) persistSettings(percentBps(tax), taxMode, percentBps(salesTaxRate), percentBps(sellingFeeRate), fixed); }} aria-label="Fixed selling fee"/></label><label>Sales tax treatment<select disabled={settingsPending} value={taxMode} onChange={event => { const mode = event.target.value as SalesTaxMode; setTaxMode(mode); persistSettings(percentBps(tax), mode, percentBps(salesTaxRate)); }}><option value="pass_through">Pass-through (recommended)</option><option value="include_in_offer">Customer offer includes sales tax</option></select></label>{taxMode === "include_in_offer" && <label>Sales tax rate<input inputMode="decimal" disabled={settingsPending} value={salesTaxRate} onChange={event => { const value = event.target.value; setSalesTaxRate(value); const rateBps = percentBps(value); if (Number.isInteger(rateBps) && rateBps >= 0 && rateBps <= 10000) persistSettings(percentBps(tax), taxMode, rateBps); }} aria-label="Sales tax rate"/><small>Used for the hypothetical offer preview.</small></label>}</section>
    {totals && totals.unknownCostCount > 0 && <div className={s.details}><strong>Bulk sold COG backfill</strong><button type="button" onClick={() => setSelectedSoldIds(rows.filter(row => row.status === "sold_unknown_cost" && row.gvviId).map(row => row.instanceId))}>Select unknown sold shown</button><small>Select sold copies below, enter the lot total, and choose how the paid amount is allocated.</small><div className={s.fields}><label>Paid date<input type="date" value={bulkDate} onChange={event => setBulkDate(event.target.value)} /></label><label>Total paid (USD)<input inputMode="decimal" placeholder="300.00" value={bulkTotal} onChange={event => setBulkTotal(event.target.value)} /></label><label>Allocation<select value={bulkMode} onChange={event => setBulkMode(event.target.value as typeof bulkMode)}><option value="equal_split">Equal split</option><option value="manual">Manual per-copy</option></select></label></div>{selectedSoldRows.length > 0 && <small>{selectedSoldRows.length} selected · ${money(bulkAllocatedTotal)} allocated</small>}<button className={s.primary} type="button" disabled={backfillingCog === "bulk" || !selectedSoldRows.length || bulkTotalMinorValue == null || bulkAllocatedTotal !== bulkTotalMinor} onClick={() => void backfillSoldBatch()}>{backfillingCog === "bulk" ? "Saving lot…" : "Backfill selected sold copies"}</button></div>}
    <section className={s.inventory}><div className={s.cartHeader}><h2>Realized P&amp;L &amp; offer preview</h2><span>{loading ? "Loading…" : `${rows.length} exact cards`}</span></div>{rows.some(row => row.squareSale && row.status === "realized" && !row.sellingFeeRecorded) && <p>Square sales use the date recorded by grookai. Totals include estimated processing fees. Final net profit is unverified.</p>}{totals && <div className={s.resultBar}><span>Net revenue <strong>${money(n(totals.realizedRevenueMinor))}</strong></span><span>COG <strong>${money(n(totals.realizedCogMinor))}</strong></span><span>Selling fees <strong>${money(n(totals.sellingFeeMinor))}</strong></span><span>Gross <strong>${money(n(totals.grossProfitMinor))}</strong></span><span>Income tax est. <strong>${money(n(totals.incomeTaxMinor))}</strong></span><span>After tax <strong>${money(n(totals.profitAfterTaxMinor))}</strong></span><span>Potential after tax <strong>${money(estimatedRemainingAfterTax)}</strong></span></div>}<p className={s.muted}>Sales tax is excluded from profit when treated as pass-through. The selling fee estimate is deducted before income tax. Older sales without saved fee evidence are marked estimated; lock the current fee assumption to make their report repeatable. Sold cards with unknown COG can be completed here using the exact paid amount. Payroll, overhead, and other deductions are not included. Potential after-tax profit uses current market estimates for unsold cards with known COG. Saved prices take precedence; otherwise the governed TCGPlayer Market price is used, with eBay browse median as a fallback. For an unsold card, enter a customer offer to see the projected result before accepting it.</p><div className={s.lines}>{rows.map(row => { const offerMinor = minor(offers[row.instanceId] ?? ""); const previewTaxBps = percentBps(tax); const previewSalesTaxRate = percentBps(salesTaxRate) / 100; const previewSellingFeeBps = percentBps(sellingFeeRate); const previewSellingFeeMinor = offerMinor == null ? 0 : Math.round(offerMinor * previewSellingFeeBps / 10000) + (minor(sellingFeeFixed) ?? 0); const previewFixedFeeMinor = minor(sellingFeeFixed); const preview = row.status === "unsold" && row.acquisitionCostMinor != null && offerMinor != null && previewFixedFeeMinor != null && previewFixedFeeMinor >= 0 && previewFixedFeeMinor <= 1000000 && Number.isInteger(previewTaxBps) && previewTaxBps >= 0 && previewTaxBps <= 10000 && Number.isFinite(previewSalesTaxRate) && previewSalesTaxRate >= 0 && Number.isInteger(previewSellingFeeBps) ? cardProfit({ saleMinor: offerMinor, costMinor: row.acquisitionCostMinor, incomeTaxBps: previewTaxBps, salesTaxMode: taxMode, salesTaxMinor: taxMode === "include_in_offer" ? taxInclusivePortion(offerMinor, previewSalesTaxRate) : 0, sellingFeeMinor: previewSellingFeeMinor }) : null; return <div className={s.line} key={row.instanceId}>{row.status === "sold_unknown_cost" && <input type="checkbox" aria-label={`Select ${row.name} ${row.gvviId ?? row.instanceId} for bulk COG`} checked={selectedSoldIds.includes(row.instanceId)} onChange={() => setSelectedSoldIds(current => current.includes(row.instanceId) ? current.filter(id => id !== row.instanceId) : [...current, row.instanceId])} />}<div><strong>{row.name} · {row.setCode} · {row.number}</strong><small>{row.condition} · {row.gvviId ?? "No GVVI"} · acquired {new Date(row.acquisitionDate).toLocaleDateString()}</small>{row.status === "needs_reconciliation" || row.requiresSaleReview ? <small>Square sale under review. Excluded from profit. Verify inventory status.</small> : row.status === "realized" ? <>{row.squareSale && <small>Square · recorded {row.saleAt ? new Date(row.saleAt).toLocaleDateString() : "date unavailable"} · before fees ${money(n(row.saleMinor) - n(row.acquisitionCostMinor))} · tax collected separately ${money(n(row.squareTaxCollectedMinor))}{!row.sellingFeeRecorded && " · processing fee unverified"}</small>}<small>COG ${money(n(row.acquisitionCostMinor))} · sale ${money(n(row.saleMinor))} · fee ${money(n(row.sellingFeeMinor))} ({row.sellingFeeRecorded ? "recorded" : "estimated"}) · net revenue ${money(n(row.netRevenueMinor))} · gross ${money(n(row.grossProfitMinor))} · tax est. ${money(n(row.incomeTaxMinor))} · <strong>after tax ${money(n(row.profitAfterTaxMinor))}</strong></small>{!row.sellingFeeRecorded && row.saleRequestId && <button type="button" disabled={backfilling === row.instanceId} onClick={() => void backfillFee(row)}>{backfilling === row.instanceId ? "Locking…" : "Lock current fee assumption"}</button>}</> : row.status === "sold_unknown_cost" ? <><small>Sold ${money(n(row.saleMinor))} · COG unknown — enter the exact paid amount to complete P&amp;L.</small><label>Exact COG paid<input inputMode="decimal" placeholder="80.00" value={cogInputs[row.instanceId] ?? ""} onChange={event => setCogInputs(current => ({ ...current, [row.instanceId]: event.target.value }))}/></label><label>Paid date<input type="date" value={cogDates[row.instanceId] ?? row.acquisitionDate.slice(0, 10)} onChange={event => setCogDates(current => ({ ...current, [row.instanceId]: event.target.value }))}/></label>{selectedSoldIds.includes(row.instanceId) && bulkMode === "manual" && <label>Lot COG<input inputMode="decimal" placeholder="0.00" value={bulkCogInputs[row.instanceId] ?? ""} onChange={event => setBulkCogInputs(current => ({ ...current, [row.instanceId]: event.target.value }))} /></label>}<button type="button" disabled={backfillingCog === row.instanceId} onClick={() => void backfillCog(row)}>{backfillingCog === row.instanceId ? "Saving COG…" : "Save exact COG"}</button></> : <><small>Unsold · COG {row.acquisitionCostMinor == null ? "unknown" : `$${money(n(row.acquisitionCostMinor))}`} · market estimate {row.marketPriceMinor == null ? "unknown" : `$${money(n(row.marketPriceMinor))}${row.marketPriceSource === "tcgplayer" ? " (TCGPlayer Market)" : row.marketPriceSource === "ebay_browse" ? " (eBay median)" : ""}${row.marketPriceAsOf ? ` · as of ${new Date(row.marketPriceAsOf).toLocaleDateString()}` : ""}`}{row.estimatedGrossProfitMinor != null ? ` · estimated gross profit $${money(n(row.estimatedGrossProfitMinor))}` : ""}</small>{row.acquisitionCostMinor != null && <label>Customer offer $<input inputMode="decimal" placeholder="90.00" value={offers[row.instanceId] ?? ""} onChange={event => setOffers(current => ({ ...current, [row.instanceId]: event.target.value }))}/>{preview && <small>Projected gross ${money(preview.grossProfitMinor)} · fee ${money(previewSellingFeeMinor)} · tax est. ${money(preview.incomeTaxMinor)} · <strong>after tax ${money(preview.profitAfterTaxMinor)}</strong></small>}</label>}</>}</div></div>})}</div>{!loading && rows.length === 0 && <p className={s.empty}>No cards match this acquisition date range.</p>}</section>
  </main>;
}
