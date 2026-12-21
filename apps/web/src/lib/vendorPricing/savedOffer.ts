import type { PricingWorkspace } from "./types";

export type SavedOffer = {
  instanceId: string;
  selection: string;
  revision: number;
  amountMinor: number;
};

// Automatic repricing and stock holds can change a copy without a revision bump.
export function matchesSavedOffer(copy: PricingWorkspace["copy"], offer: SavedOffer): boolean {
  return Boolean(copy && copy.instance_id === offer.instanceId &&
    Number.isSafeInteger(offer.amountMinor) && offer.amountMinor > 0 &&
    copy.revision === offer.revision && copy.resolved_minor === offer.amountMinor &&
    copy.state === (offer.selection === "manual" ? "fixed" : "ready") &&
    (offer.selection === "manual" || offer.selection === "default"
      ? copy.mode === offer.selection
      : copy.mode === "preset" && copy.rule_id === offer.selection));
}
