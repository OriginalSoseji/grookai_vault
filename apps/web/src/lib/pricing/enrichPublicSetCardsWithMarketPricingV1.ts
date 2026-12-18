import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicSetCard } from "@/lib/publicSets.shared";
import {
  getMarketPricingReadModelV1,
  indexExactMarketPricingByCardPrintingId,
} from "@/lib/pricing/marketPricingReadModelV1";

type PricingClient = Pick<SupabaseClient, "rpc">;

function identityConflict(left: unknown, right: unknown, uuid = false) {
  if (left == null || right == null) return false;
  if (typeof left !== "string" || typeof right !== "string") return true;
  const a = left.trim();
  const b = right.trim();
  if (!a || !b) return false;
  return uuid ? a.toLowerCase() !== b.toLowerCase() : a !== b;
}

export async function enrichPublicSetCardsWithMarketPricingV1(
  client: PricingClient,
  cards: PublicSetCard[],
): Promise<PublicSetCard[]> {
  const cardPrintingIds = cards.flatMap((card) =>
    (card.printings ?? [])
      .map((printing) => printing.id?.trim() ?? "")
      .filter(Boolean),
  );
  if (cardPrintingIds.length === 0) {
    return cards;
  }

  const records = await getMarketPricingReadModelV1(client, {
    cardPrintingIds,
  });
  const pricingByPrintingId =
    indexExactMarketPricingByCardPrintingId(records);

  return cards.map((card) => ({
    ...card,
    printings: card.printings?.map((printing) => {
      const printingId = printing.id?.trim() ?? "";
      const pricing = printingId
        ? pricingByPrintingId.get(printingId)
        : undefined;
      if (!pricing && (!printingId || !printing.pricing)) return printing;
      // Exact printing lookup must not attach a quote to a different card.
      // Missing optional metadata alone does not invalidate a retained quote.
      if (
        !pricing ||
        identityConflict(card.id, pricing.card_print_id, true) ||
        identityConflict(card.gv_id, pricing.gv_id) ||
        identityConflict(printing.printing_gv_id, pricing.printing_gv_id) ||
        identityConflict(printing.finish_key, pricing.finish_key)
      ) {
        const unpriced = { ...printing };
        delete unpriced.pricing;
        return unpriced;
      }

      return {
        ...printing,
        pricing: {
          pricing_scope: "card_printing" as const,
          market_close: pricing.market_close,
          currency: "USD" as const,
          source_label: pricing.source_label,
          observed_at: pricing.observed_at,
          published_at: pricing.published_at,
          provenance_id: pricing.provenance_id,
          is_from_price: false as const,
        },
      };
    }),
  }));
}
