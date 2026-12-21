import "server-only";
import { isCollectorAcquisition } from "./collectorAcquisitionDate";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerAdminClient } from "@/lib/supabase/admin";
import { assertAuthenticatedVaultUser } from "@/lib/vault/assertAuthenticatedVaultUser";
import { getPublicCardPrintingOptions } from "@/lib/cards/getPublicCardPrintingOptions";
import { parseCollectorMoney, splitCollectorCost } from "./collectorMoney";
import { executeOwnerWriteV1 } from "@/lib/contracts/execute_owner_write_v1";
import {assertJungleEditionSelection,getJungleEditionResolution} from "@/lib/cards/jungleEditionResolution";

export class VaultReviewConflict extends Error {
  constructor() {
    super("This request belongs to another review. Check your vault before adding another copy.");
  }
}

export async function addReviewedCardToVault(
  { client, userId, cardPrintId, name, formData }: {
    client: SupabaseClient;
    userId: string;
    cardPrintId: string;
    name: string;
    formData: FormData;
  },
) {
  await assertAuthenticatedVaultUser(client, userId);
  return executeOwnerWriteV1({
    execution_name: "add_reviewed_card_to_vault",
    actor_id: userId,
    write: async () => {
      const id = String(formData.get("request_id") ?? "");
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
          .test(id)
      ) throw new Error("Reload the add form and try again.");
      const offsetValue = formData.get("acquired_utc_offset_minutes");
      const offset = typeof offsetValue === "string" && /^-?[0-9]{1,4}$/.test(offsetValue) ? Number(offsetValue) : Number.NaN;
      const acquisition = {
        acquired_on: String(formData.get("acquired_on") ?? ""),
        acquired_at: String(formData.get("acquired_at") ?? ""),
        acquired_utc_offset_minutes: offset,
      };
      if (!isCollectorAcquisition(acquisition)) throw new Error("Choose a valid acquisition date.");
      const printingId = String(formData.get("card_printing_id") ?? "").trim();
      assertJungleEditionSelection(await getJungleEditionResolution(client,cardPrintId),cardPrintId,printingId);
      const quantity = Number(formData.get("quantity"));
      const cost = parseCollectorMoney(
        String(formData.get("total_paid") ?? ""),
      );
      const costs = splitCollectorCost(cost, quantity);
      const condition = String(formData.get("condition") ?? "Unspecified");
      if (
        !["Unspecified", "NM", "LP", "MP", "HP", "DMG"].includes(condition)
      ) throw new Error("Choose a supported condition.");
      if (formData.get("reviewed") !== "on") {
        throw new Error("Review this addition before saving.");
      }
      const admin = createServerAdminClient();
      const printings = await getPublicCardPrintingOptions(admin, [
        cardPrintId,
      ]);
      if (
        !printings.some((printing) => printing.id === printingId)
      ) throw new Error("Choose an exact governed printing.");
      const call = async (action: string, payload: Record<string, unknown>, allowMissing = false) => {
        const { data, error } = await admin.rpc("vault_intake_request_v1", {
          p_actor_user_id: userId,
          p_action: action,
          p_payload: payload,
        });
        if (error || data?.version !== 1 || typeof data.ok !== "boolean" ||
          typeof data.operation_id !== "string") {
          throw new Error("Saving is unavailable. Your review can be retried.");
        }
        if (!data.ok) {
          if (allowMissing && data.error?.code === "not_found") return null;
          throw new Error(data.error?.code === "intake_writes_disabled"
            ? "Saving is temporarily paused. Your review is retained."
            : "The addition could not be confirmed. Keep this review and retry.");
        }
        if (!Object.prototype.hasOwnProperty.call(data, "result")) {
          throw new Error("Saving could not be confirmed. Keep this review and retry.");
        }
        return data.result;
      };
      // The existing batch lock makes retries safe after a lost response or refresh.
      const previous = await call("batch.get", { id }, true);
      // A retry may recover a receipt, but cannot turn it into a different review.
      const matchesReview = (batch: {
        id: string; currency: string; acquired_on: string;
        snapshot?: {acquired_at: string; acquired_utc_offset_minutes: number; items?: {
          id: string; card_id: string; card_printing_id: string; quantity: number;
          condition: string; copy_costs_cents: (number | null)[];
        }[]};
      }) => {
        const item = batch?.snapshot?.items?.[0];
        return batch?.id === id && batch.currency === "USD" &&
          batch.acquired_on === acquisition.acquired_on &&
          batch.snapshot?.acquired_at === acquisition.acquired_at &&
          batch.snapshot?.acquired_utc_offset_minutes === offset &&
          batch.snapshot?.items?.length === 1 && item?.id === id &&
          item.card_id === cardPrintId && item.card_printing_id === printingId &&
          item.quantity === quantity && item.condition === condition &&
          Array.isArray(item.copy_costs_cents) && item.copy_costs_cents.length === quantity &&
          costs.every((value, index) => item.copy_costs_cents[index] === value);
      };
      if (previous) {
        const priorItem = previous.snapshot?.items?.[0];
        if (previous.id !== id || previous.snapshot?.items?.length !== 1 ||
            priorItem?.id !== id || priorItem.card_id !== cardPrintId ||
            priorItem.card_printing_id !== printingId ||
            (previous.state === "saved" && !matchesReview(previous))) {
          throw new VaultReviewConflict();
        }
      }
      let revision = previous?.revision ?? 0;
      if (previous?.state !== "saved") {
        const snapshot = {
          acquired_at: acquisition.acquired_at,
          acquired_utc_offset_minutes: acquisition.acquired_utc_offset_minutes,
          items: [{
            id,
            card_id: cardPrintId,
            card_printing_id: printingId,
            quantity,
            condition,
            state: "confirmed",
            notes: "",
            copy_costs_cents: costs,
            allocation: {
              method: cost === null ? "unknown_cost_v1" : "manual_row_total_v1",
              quantity,
            },
          }],
          allocation_reviewed: true,
        };
        const saved = await call("batch.save", {
          id,
          revision,
          lot_id: null,
          title: `${name} · manual add`,
          currency: "USD",
          acquired_on: acquisition.acquired_on,
          tags: [],
          snapshot,
        });
        revision = saved.revision;
      }
      const committed = await call("batch.commit", { id, revision });
      const saved = committed?.saved_items;
      if (!matchesReview(committed?.batch) || committed.batch.state !== "saved" ||
          !Array.isArray(saved) || saved.length !== 1 || saved[0]?.item_id !== id ||
          !Array.isArray(saved[0].instance_ids)) {
        throw new Error("The saved review could not be confirmed.");
      }
      const instanceIds: string[] = saved[0].instance_ids;
      if (instanceIds.length !== quantity || new Set(instanceIds).size !== quantity ||
          instanceIds.some(value => typeof value !== "string" || !value.trim())) {
        throw new Error("The saved copy count could not be confirmed.");
      }
      const { data: copies, error } = await admin.from("vault_item_instances")
        .select("id,gv_vi_id,card_print_id,card_printing_id").eq("user_id", userId).in("id", instanceIds);
      if (error || !copies || copies.length !== quantity || copies.some(copy =>
        copy.card_print_id !== cardPrintId || copy.card_printing_id !== printingId ||
        typeof copy.gv_vi_id !== "string" || !copy.gv_vi_id.trim()
      )) {
        throw new Error("Copies were saved. Retry to load their identities.");
      }
      // PostgREST does not guarantee the order of an IN filter.
      const byId = new Map(copies.map(copy => [copy.id, copy.gv_vi_id]));
      const identities = instanceIds.map(instanceId => {
        const identity = byId.get(instanceId);
        if (!identity) throw new Error("An exact copy was not returned.");
        return identity;
      });
      if (new Set(identities).size !== quantity) throw new Error("Duplicate copy identities.");
      return {
        success: true as const,
        gvvi_id: identities[0],
        gvvi_ids: identities,
        quantity: instanceIds.length,
      };
    },
  });
}
