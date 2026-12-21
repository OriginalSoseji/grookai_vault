"use server";

import {
  buildIdentitySearchText,
  getVariantKeyForFilter,
  isIdentityFilterActive,
  matchesIdentityFilter,
  normalizeIdentityFilterKey,
  type IdentityFilterKey,
} from "@/lib/cards/identitySearch";
import { resolveCardImageFieldsV1 } from "@/lib/canon/resolveCardImageFieldsV1";
import {
  getPublicPricingByCardIds,
  PublicPricingSortUnavailableError,
  type PublicPricingRecord,
} from "@/lib/pricing/getPublicPricingByCardIds";
import { getChildDisplayImageFallbacks } from "@/lib/cards/childDisplayImageFallbacks";
import {
  STRUCTURED_CARD_SET_ALIAS_MAP,
  normalizeSetQuery,
  resolveGameScopedSetSearchIntent,
  tokenizeSetWords,
} from "@/lib/publicSets.shared";
import {
  matchesPublicLanguageScope,
  type PublicLanguageScope,
} from "@/lib/publicLanguageScope";
import {
  normalizeQuery,
  type NormalizedQueryPacket,
} from "@/lib/resolver/normalizeQuery";
import { NAME_SHORTHANDS } from "@/lib/resolver/shorthand";
import {
  getPrimaryFamilyTokensFromTokens,
  queryContainsNameDecoratorTokens,
  rowMatchesNameFamily,
} from "@/lib/resolver/nameFamily";
import { createServerComponentClient } from "@/lib/supabase/server";
import { getCardPrintingFinishLabel } from "@/lib/cards/displayDiscriminator";
import { getPublicCardPrintingOptions } from "@/lib/cards/getPublicCardPrintingOptions";
import { governedStampCandidateFilter } from "@/lib/search/stampCandidateFilter";
import { fetchConfirmedCameoGvIds } from "@/lib/search/confirmedCameoSearch";
import { withMtgPrintReleaseDates, fetchMtgPrintDateCandidates } from "@/lib/cards/mtgPrintReleaseDates";
import type { ExploreResultCard } from "@/components/explore/exploreResultTypes";
import type { VariantFlags } from "@/lib/cards/variantPresentation";
import type { PublicGameScope } from "@/lib/publicGameScope";
import { normalizeSearchText } from "@/lib/search/normalizeSearchText";
import { readCollectorCardQueryFilters, removeCollectorCardQueryFilters } from "@/lib/search/collectorCardQuery";
import { hasVerifiedCatalogFullArt } from "@/lib/search/catalogArtworkClassification";
import { mergeSmartVariantScopeRows } from "@/lib/search/smartVariantSearchPolicy";
import { fetchPokemonArtistRows, isKnownArtistQuery } from "@/lib/search/artistSearch";
import { fetchCompleteNamedCardRows } from "@/lib/search/completeNamedCardSearch";
import type { SearchSet } from "@/lib/search/catalogSetSearch";
import { getPokemonPlayables } from "@/lib/playables/getPokemonPlayables";
import { applyPlayableSignals } from "@/lib/playables/publicPlayables";


const SEARCH_LIMIT = 64;
const SET_FETCH_PAGE_SIZE = 500;
const TOKEN_SEARCH_LIMIT = 32;
const SET_CARD_SEARCH_LIMIT = 30;
const SMART_FILTER_DISCOVERY_LIMIT = 160;
const EXPLICIT_EDITION_DISCOVERY_LIMIT = 1000;
const MAX_STRUCTURED_PARENT_CANDIDATES = 2048;
const PRE_ENRICHMENT_RELEVANCE_LIMIT = SEARCH_LIMIT + 24;
const VALUE_SORT_CANDIDATE_LIMIT = SEARCH_LIMIT;
const SPECIES_FAMILY_SEARCH_LIMIT = 360;
const MAX_SIGNIFICANT_TEXT_TOKENS = 4;
const MAX_SET_CANDIDATES = 6;
const GENERIC_TOKENS = new Set([
  "set",
  "card",
  "pokemon",
  "pokmon",
  "the",
  "and",
]);
const VARIANT_QUERY_CUE_TOKENS = new Set([
  "alt",
  "alternate",
  "art",
  "rainbow",
  "promo",
  "holo",
  "reverse",
  "full",
  "masterball",
  "pokeball",
]);
const DECORATOR_STOPWORDS_FOR_SEARCH = new Set([
  "ex",
  "gx",
  "v",
  "vmax",
  "vstar",
  "lv",
  "x",
  "break",
]);
const PROMO_SET_CODE_PATTERN =
  /^(?:swshp|svp|smp|basep|bwp|xyp|dpp|pr-[a-z0-9]+)$/i;
const EXACT_NAME_MATCH_WITH_DISAMBIGUATOR_BONUS = 900;
const EXACT_NAME_MATCH_BASE_BONUS = 2200;
const EXACT_COMBINED_MATCH_WITH_DISAMBIGUATOR_BONUS = 760;
const EXACT_COMBINED_MATCH_BASE_BONUS = 1900;
const PREFIX_NAME_MATCH_WITH_DISAMBIGUATOR_BONUS = 520;
const PREFIX_NAME_MATCH_BASE_BONUS = 1500;
const EXPECTED_SET_CODE_MATCH_BONUS = 1040;
const EXPECTED_SET_CODE_MISS_PENALTY = -420;
const ALL_SET_TOKENS_MATCH_BONUS = 320;
const NO_SET_TOKEN_MATCH_PENALTY = -220;
const EXACT_NUMBER_MATCH_BONUS = 1850;
const DIGIT_NUMBER_MATCH_BONUS = 1250;
const PARTIAL_NUMBER_MATCH_BONUS = 760;
const NUMBER_MISS_PENALTY = -680;
const EXACT_FRACTION_MATCH_BONUS = 980;
const FRACTION_MISS_PENALTY = -560;
const PROMO_TOKEN_MATCH_BONUS = 760;
const PROMO_TOKEN_MISS_PENALTY = -360;
const STRUCTURED_QUERY_WITHOUT_STRUCTURED_MATCH_PENALTY = -260;
const VARIANT_MISS_PENALTY = -320;
const RARITY_INTENT_MATCH_BONUS = 140;
const RARITY_INTENT_PARTIAL_BONUS = 70;
const RARITY_INTENT_MISS_PENALTY = -90;
const TRAIT_INTENT_MATCH_BONUS = 110;
const TRAIT_INTENT_PARTIAL_BONUS = 60;
const TRAIT_INTENT_MISS_PENALTY = -80;
const NAME_FAMILY_MATCH_BONUS = 140;
const CLEAN_SINGLE_NAME_MATCH_BONUS = 360;
const TRUSTED_SPECIES_PRINTED_NAME_MATCH_BONUS = 1900;
const TRUSTED_SPECIES_DECORATED_PRINTED_NAME_BONUS = 1250;
const DECORATED_NAME_FALLBACK_PENALTY = -220;
const NO_TEXT_TOKEN_MATCH_PENALTY = -1600;
const FAMILY_DIVERSITY_PROMOTION_LIMIT = 4;
const EXACT_IMAGE_RELEVANCE_QUALITY = 4;
const REPRESENTATIVE_IMAGE_RELEVANCE_QUALITY = 1;
const MISSING_IMAGE_RELEVANCE_QUALITY = 0;
const KNOWN_SET_RELEVANCE_QUALITY = 3;
const COLLECTOR_NUMBER_RELEVANCE_QUALITY = 2;
const RARITY_RELEVANCE_QUALITY = 1;
const JAPANESE_SPECIES_ALIASES_BY_SLUG = new Map<string, string[]>([
  ["pikachu", ["ピカチュウ"]],
]);

type VariantCue =
  | "alt_art"
  | "rainbow"
  | "gold"
  | "promo"
  | "full_art"
  | "holo"
  | "masterball"
  | "pokeball"
  | "reverse";

type CollectorNumberExpectation = {
  token: string;
  digits?: string;
  exact_only: boolean;
};

type ExploreRow = ExploreResultCard & {
  printed_total?: number;
  search_family_tokens?: string[];
  search_family_slug?: string | null;
  search_family_printed_name_match?: boolean;
};

type BuildExploreRowsOptions = {
  skipChildDisplayImageFallbacks?: boolean;
};

type SearchRpcRow = {
  id: string;
};

type PrintIdentitySearchRpcRow = {
  search_document_id: string | null;
  object_type: "parent_print" | "child_printing" | string | null;
  parent_gv_id: string | null;
  printing_gv_id: string | null;
  display_discriminator: string | null;
  route_query: string | null;
  matched_fields: string[] | null;
  rank_score: number | null;
};

type DirectChildPrintingLookupRow = {
  id: string | null;
  card_print_id: string | null;
  printing_gv_id: string | null;
  finish_key: string | null;
  card_prints:
    | {
        gv_id: string | null;
        name: string | null;
      }
    | Array<{
        gv_id: string | null;
        name: string | null;
      }>
    | null;
};

type CardPrintingImageLookupRow = {
  id: string;
  card_print_id: string | null;
  printing_gv_id: string | null;
  finish_key: string | null;
  image_url: string | null;
  image_alt_url: string | null;
  image_source?: string | null;
  image_path?: string | null;
  image_status?: string | null;
  image_note?: string | null;
};

type CardPrintingSmartLookupRow = CardPrintingImageLookupRow & {
  card_prints: CardPrintLookupRow | CardPrintLookupRow[] | null;
};

type CardPrintLookupRow = {
  id: string;
  gv_id: string | null;
  name: string | null;
  number: string | null;
  number_plain?: string | null;
  printed_total?: number | null;
  set_name?: string | null;
  rarity: string | null;
  artist?: string | null;
  image_url: string | null;
  image_alt_url: string | null;
  image_source?: string | null;
  image_path?: string | null;
  representative_image_url?: string | null;
  image_status?: string | null;
  image_note?: string | null;
  set_code?: string | null;
  printed_set_abbrev?: string | null;
  external_ids?: { tcgdex?: string | null } | null;
  variant_key?: string | null;
  printed_identity_modifier?: string | null;
  variants?: VariantFlags;
  search_object_type?: "parent_print" | "child_printing";
  search_document_id?: string | null;
  search_card_printing_id?: string | null;
  printing_gv_id?: string | null;
  selected_printing_gv_id?: string | null;
  finish_key?: string | null;
  finish_label?: string | null;
  display_discriminator?: string | null;
  route_query?: string | null;
  search_rank_score?: number | null;
  search_family_tokens?: string[];
  search_family_slug?: string | null;
  search_family_printed_name_match?: boolean;
  release_date?: string | null;
  release_year?: number | null;
  release_date_scope?: "individual_print";
  release_date_source?: "scryfall";
};

type DexSpeciesSearchRow = {
  species_id: string | null;
  display_name: string | null;
  slug: string | null;
};

type DexSpeciesCardPrintRow = {
  card_print_id: string | null;
  gv_id?: string | null;
  name?: string | null;
  species_slug: string | null;
  species_display_name: string | null;
  source?: string | null;
  evidence?: {
    resolution_method?: string | null;
    printed_name_species_matches?: Array<{
      species_slug?: string | null;
      evidence_keys?: string[] | null;
      evidence_names?: string[] | null;
    }> | null;
  } | null;
};

type TcgdexSetRow = {
  tcgdex_set_id: string | null;
  name: string | null;
};

type TcgdexCardRow = {
  tcgdex_card_id: string | null;
};

type SetMetadataLookupRow = {
  code: string | null;
  name: string | null;
  printed_total: number | null;
  release_date: string | null;
  identity_model: string | null;
};

type SortMode =
  | "relevance"
  | "newest"
  | "oldest"
  | "set_order"
  | "number"
  | "value_high"
  | "value_low";

type SmartFilterImageState = "exact" | "representative" | "missing" | "any";

type SmartFilterDiscoveryOptions = {
  signal?: AbortSignal;
  gameScope?: PublicGameScope;
  searchSets?: SearchSet[];
  namedFirstPage?: import("@/lib/search/completeNamedCardSearch").NamedCardFirstPage;
  searchTimings?: Partial<Record<"name_pages" | "parent_read", number>>;
  sortMode: SortMode;
  textQuery?: string;
  cameoSubject?: string;
  cameoArtistNames?: string[];
  exactSetCode?: string;
  exactSetCodes?: string[];
  exactReleaseYear?: number;
  exactIllustrator?: string;
  identityFilter?: IdentityFilterKey;
  releaseYearMin?: number;
  releaseYearMax?: number;
  finishKeys?: string[];
  stampLabels?: string[];
  imageState?: SmartFilterImageState;
  languageScope?: PublicLanguageScope;
  includePricing?: boolean;
};

type PublicSetMetadata = {
  set_code: string;
  set_name?: string;
  printed_total?: number;
  release_date?: string;
  release_year?: number;
  identity_model?: string;
};

type IntentLookupRow = {
  name?: string | null;
  number?: string | null;
  rarity?: string | null;
  variant_key?: string | null;
  printed_identity_modifier?: string | null;
  variants?: VariantFlags;
  set_code?: string | null;
  set_name?: string | null;
  finish_key?: string | null;
  finish_label?: string | null;
  display_discriminator?: string | null;
  printing_gv_id?: string | null;
};

type ResolverQuery = {
  raw: string;
  normalized: string;
  tokens: string[];
  textTokens: string[];
  significantTextTokens: string[];
  numberTokens: string[];
  numberDigitTokens: string[];
  fractionTokens: string[];
  promoTokens: string[];
  setTokens: string[];
  expectedSetCodes: string[];
  rarityIntent: string[];
  traitIntent: string[];
  variantCues: VariantCue[];
  hasStrongDisambiguator: boolean;
  directGvId: string | null;
};

type RemoteTimingSnapshot = {
  remote_ms: number;
  db_ms: number;
  network_ms: number;
  request_count: number;
};

type ExploreStageTiming = RemoteTimingSnapshot & {
  total_ms: number;
  app_ms: number;
};

export type ExploreRowsTiming = RemoteTimingSnapshot & {
  total_ms: number;
  app_ms: number;
  normalize_ms: number;
  postprocess_ms: number;
  top_match: {
    gv_id: string;
    score: number;
    second_score: number | null;
    score_gap_to_second: number | null;
    components: Record<string, number>;
    evidence: {
      text: boolean;
      text_required: boolean;
      expected_set: boolean;
      number: boolean;
      fraction: boolean;
      promo: boolean;
      rarity: boolean;
      traits: string[];
      variants: VariantCue[];
    };
  } | null;
  stages: {
    build_query: ExploreStageTiming;
    fetch_candidates: ExploreStageTiming;
    fetch_exact_rows: ExploreStageTiming;
    fallback_fetch: ExploreStageTiming;
    exact_filters: ExploreStageTiming;
    fetch_set_metadata: ExploreStageTiming;
    fetch_pricing: ExploreStageTiming;
    build_rows: ExploreStageTiming;
    release_year_filter: ExploreStageTiming;
    sort_rows: ExploreStageTiming;
  };
};

type ResolverTimingCollector = {
  snapshot: () => RemoteTimingSnapshot;
};

function roundTiming(value: number) {
  return Math.round(value * 100) / 100;
}

function emptyRemoteTiming(): RemoteTimingSnapshot {
  return {
    remote_ms: 0,
    db_ms: 0,
    network_ms: 0,
    request_count: 0,
  };
}

function emptyStageTiming(): ExploreStageTiming {
  return {
    total_ms: 0,
    app_ms: 0,
    ...emptyRemoteTiming(),
  };
}

function getTimingCollector() {
  return (
    (
      globalThis as typeof globalThis & {
        __grookaiResolverTiming?: ResolverTimingCollector;
      }
    ).__grookaiResolverTiming ?? null
  );
}

function snapshotRemoteTiming(): RemoteTimingSnapshot {
  return getTimingCollector()?.snapshot() ?? emptyRemoteTiming();
}

function diffRemoteTiming(
  start: RemoteTimingSnapshot,
  end: RemoteTimingSnapshot,
): RemoteTimingSnapshot {
  return {
    remote_ms: roundTiming(Math.max(0, end.remote_ms - start.remote_ms)),
    db_ms: roundTiming(Math.max(0, end.db_ms - start.db_ms)),
    network_ms: roundTiming(Math.max(0, end.network_ms - start.network_ms)),
    request_count: Math.max(0, end.request_count - start.request_count),
  };
}

function finalizeStageTiming(
  startMs: number,
  startRemote: RemoteTimingSnapshot,
): ExploreStageTiming {
  const remote = diffRemoteTiming(startRemote, snapshotRemoteTiming());
  const totalMs = roundTiming(performance.now() - startMs);

  return {
    total_ms: totalMs,
    remote_ms: remote.remote_ms,
    db_ms: remote.db_ms,
    network_ms: remote.network_ms,
    request_count: remote.request_count,
    app_ms: roundTiming(Math.max(0, totalMs - remote.remote_ms)),
  };
}

async function measureStage<T>(
  operation: () => Promise<T> | T,
): Promise<{ value: T; timing: ExploreStageTiming }> {
  const startMs = performance.now();
  const startRemote = snapshotRemoteTiming();
  const value = await operation();

  return {
    value,
    timing: finalizeStageTiming(startMs, startRemote),
  };
}

function normalizeSetCode(value?: string | null) {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized || "";
}

function normalizeIllustrator(value?: string | null) {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function trimNonAsciiAlphaNumericBoundaries(value: string) {
  let start = 0;
  let end = value.length;
  const isAsciiAlphaNumeric = (code: number) =>
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122);

  while (start < end && !isAsciiAlphaNumeric(value.charCodeAt(start))) {
    start += 1;
  }
  while (end > start && !isAsciiAlphaNumeric(value.charCodeAt(end - 1))) {
    end -= 1;
  }

  return value.slice(start, end);
}

function filterRowsByReleaseYear(
  rows: CardPrintLookupRow[],
  setMetadataByCode: Map<string, PublicSetMetadata>,
  releaseYearMin?: number,
  releaseYearMax?: number,
) {
  if (
    typeof releaseYearMin !== "number" &&
    typeof releaseYearMax !== "number"
  ) {
    return rows;
  }

  return rows.filter((row) => {
    const releaseYear = row.release_date_scope === "individual_print"
      ? row.release_year
      : setMetadataByCode.get(row.set_code ?? "")?.release_year;
    if (typeof releaseYear !== "number") return false;
    if (typeof releaseYearMin === "number" && releaseYear < releaseYearMin) {
      return false;
    }
    if (typeof releaseYearMax === "number" && releaseYear > releaseYearMax) {
      return false;
    }
    return true;
  });
}

function uniqueValues(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function hasCandidateForGvId(
  candidates: Iterable<CardPrintLookupRow>,
  gvId?: string | null,
) {
  if (!gvId) {
    return false;
  }
  for (const candidate of candidates) {
    if (candidate.gv_id === gvId) {
      return true;
    }
  }
  return false;
}

function suppressParentOnlyRowsWhenChildMatchExists(
  rows: CardPrintLookupRow[],
) {
  const gvIdsWithChildMatches = new Set(
    rows
      .filter(
        (row) =>
          row.search_object_type === "child_printing" &&
          Boolean(row.selected_printing_gv_id || row.printing_gv_id),
      )
      .map((row) => row.gv_id)
      .filter((value): value is string => Boolean(value)),
  );

  if (gvIdsWithChildMatches.size === 0) {
    return rows;
  }

  return rows.filter(
    (row) =>
      !row.gv_id ||
      !gvIdsWithChildMatches.has(row.gv_id) ||
      row.search_object_type === "child_printing",
  );
}

function getReleaseYear(releaseDate?: string | null) {
  if (!releaseDate) return undefined;
  const match = releaseDate.match(/^(\d{4})/);
  if (!match) return undefined;
  const parsedYear = Number(match[1]);
  return Number.isFinite(parsedYear) ? parsedYear : undefined;
}

function normalizeTextForMatch(value?: string | null) {
  return normalizeSearchText(value);
}

function normalizeCollectorToken(value?: string | null) {
  return (value ?? "")
    .trim()
    .split("/", 1)[0]
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function normalizeDigits(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^0+/, "");
  return digits || "0";
}

function tokenizeNormalizedQuery(value?: string | null) {
  return normalizeTextForMatch(value).match(/[a-z0-9]+/g) ?? [];
}

function tokenizeQuerySegments(value?: string | null) {
  return normalizeTextForMatch(value).match(/[a-z0-9/]+/g) ?? [];
}

function mapVariantTokensToCues(
  variantTokens: NormalizedQueryPacket["variantTokens"],
): VariantCue[] {
  const cues = new Set<VariantCue>();

  for (const token of variantTokens) {
    if (token === "alt art") {
      cues.add("alt_art");
    } else if (token === "full art") {
      cues.add("full_art");
    } else if (token === "promo") {
      cues.add("promo");
    } else if (token === "holo") {
      cues.add("holo");
    } else if (token === "masterball") {
      cues.add("masterball");
    } else if (token === "pokeball") {
      cues.add("pokeball");
    } else if (token === "rainbow") {
      cues.add("rainbow");
    } else if (token === "gold") {
      cues.add("gold");
    } else if (token === "reverse") {
      cues.add("reverse");
    }
  }

  return [...cues];
}

function buildEffectiveExpectedSetCodes(
  expectedSetCodes: string[],
  promoTokens: string[],
  variantCues: VariantCue[],
  traitIntent: string[],
) {
  const normalizedExpectedSetCodes =
    normalizeExpectedSetCodes(expectedSetCodes);
  const hasPromoIntent =
    promoTokens.length > 0 ||
    variantCues.includes("promo") ||
    traitIntent.includes("promo");

  if (!hasPromoIntent) {
    return normalizedExpectedSetCodes;
  }

  const promoScopedSetCodes = normalizedExpectedSetCodes.filter((code) =>
    PROMO_SET_CODE_PATTERN.test(code),
  );
  return promoScopedSetCodes.length > 0
    ? promoScopedSetCodes
    : normalizedExpectedSetCodes;
}

function buildResolverQuery(packet: NormalizedQueryPacket): ResolverQuery {
  const normalized = packet.normalizedQuery;
  const collectorExpectations = packet.collectorExpectations.map(
    (expectation) => ({
      token: expectation.token,
      digits: expectation.digits,
      exact_only: expectation.exactOnly,
    }),
  );
  const variantCues = mapVariantTokensToCues(packet.variantTokens);
  const expectedSetCodes = buildEffectiveExpectedSetCodes(
    packet.expectedSetCodes,
    packet.promoTokens,
    variantCues,
    packet.traitIntent,
  );
  const tokens = packet.expandedSearchTokens;
  const fractionNumberTokens = new Set(
    packet.fractionTokens
      .flatMap((fraction) => fraction.split("/"))
      .map((token) => normalizeTextForMatch(token)),
  );
  // Both the printed form (081) and normalized form (81) are collector
  // evidence. Neither belongs in a name filter.
  const collectorNumberTokens = new Set(
    [...packet.numberTokens, ...packet.numberDigitTokens].map(normalizeTextForMatch),
  );
  const consumedTokenSet = new Set([
    ...packet.setConsumedTokens,
    ...packet.rarityConsumedTokens,
    ...packet.traitConsumedTokens,
    ...packet.variantConsumedTokens,
  ]);
  const textTokens = uniqueValues(
    tokens.filter(
      (token) =>
        !collectorNumberTokens.has(token) &&
        !fractionNumberTokens.has(token) &&
        !VARIANT_QUERY_CUE_TOKENS.has(token) &&
        !consumedTokenSet.has(token),
    ),
  );
  const significantTextTokens = [...textTokens]
    .filter((token) => token.length >= 3 && !GENERIC_TOKENS.has(token))
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_SIGNIFICANT_TEXT_TOKENS);

  return {
    raw: packet.rawQuery,
    normalized,
    tokens,
    textTokens,
    significantTextTokens,
    numberTokens: collectorExpectations.map((expectation) => expectation.token),
    numberDigitTokens: packet.numberDigitTokens,
    fractionTokens: packet.fractionTokens,
    promoTokens: packet.promoTokens,
    setTokens: packet.setConsumedTokens,
    expectedSetCodes,
    rarityIntent: packet.rarityIntent,
    traitIntent: packet.traitIntent,
    variantCues,
    hasStrongDisambiguator: packet.hasStrongDisambiguator,
    directGvId: packet.normalizedGvId,
  };
}

function normalizeSearchObjectType(value?: string | null): "parent_print" | "child_printing" | undefined {
  return value === "parent_print" || value === "child_printing" ? value : undefined;
}

function applyPrintIdentityContext(
  row: CardPrintLookupRow,
  doc?: PrintIdentitySearchRpcRow,
): CardPrintLookupRow {
  if (!doc) {
    return row;
  }

  const searchObjectType = normalizeSearchObjectType(doc.object_type);
  const displayDiscriminator = doc.display_discriminator?.trim() || null;

  return {
    ...row,
    search_object_type: searchObjectType,
    search_document_id: doc.search_document_id,
    search_card_printing_id: doc.printing_gv_id,
    printing_gv_id: doc.printing_gv_id,
    selected_printing_gv_id: doc.printing_gv_id,
    finish_label: displayDiscriminator,
    display_discriminator: displayDiscriminator,
    route_query: doc.route_query,
    search_rank_score: doc.rank_score,
  };
}

function extractTcgdexCardId(externalIds?: { tcgdex?: string | null } | null) {
  const tcgdexId = externalIds?.tcgdex;
  return tcgdexId && typeof tcgdexId === "string" ? tcgdexId : undefined;
}

function extractTcgdexSetId(tcgdexCardId?: string) {
  if (!tcgdexCardId) return undefined;
  const separatorIndex = tcgdexCardId.lastIndexOf("-");
  return separatorIndex > 0 ? tcgdexCardId.slice(0, separatorIndex) : undefined;
}

function toNumberDigits(value?: string | null) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits || undefined;
}

function buildBigrams(value: string) {
  const normalized = value.trim().toLowerCase();
  if (normalized.length < 2) {
    return new Set(normalized ? [normalized] : []);
  }

  const grams = new Set<string>();
  for (let index = 0; index < normalized.length - 1; index += 1) {
    grams.add(normalized.slice(index, index + 2));
  }
  return grams;
}

function diceCoefficient(a: string, b: string) {
  const left = buildBigrams(a);
  const right = buildBigrams(b);
  if (left.size === 0 || right.size === 0) return 0;

  let overlap = 0;
  for (const gram of left) {
    if (right.has(gram)) overlap += 1;
  }

  return (2 * overlap) / (left.size + right.size);
}

function bestTokenSimilarity(token: string, candidates: string[]) {
  let best = 0;

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate === token) return 1;
    if (candidate.startsWith(token) || token.startsWith(candidate)) {
      best = Math.max(best, 0.96);
      continue;
    }
    if (candidate.includes(token) || token.includes(candidate)) {
      best = Math.max(best, 0.88);
      continue;
    }

    if (token.length >= 4 && candidate.length >= 4) {
      best = Math.max(best, diceCoefficient(token, candidate));
    }
  }

  return best;
}

function rankSetCandidates(setRows: TcgdexSetRow[], query: ResolverQuery) {
  const querySetTokens =
    query.setTokens.length > 0 ? query.setTokens : query.significantTextTokens;

  return setRows
    .map((row) => {
      const setName = row.name ?? "";
      const setTokens = tokenizeNormalizedQuery(setName);
      const normalizedSetName = normalizeTextForMatch(setName);
      let score = 0;
      let matchedTokens = 0;

      for (const token of querySetTokens) {
        const similarity = bestTokenSimilarity(token, setTokens);
        if (similarity >= 1) {
          score += 140;
          matchedTokens += 1;
        } else if (similarity >= 0.96) {
          score += 110;
          matchedTokens += 1;
        } else if (similarity >= 0.88) {
          score += 85;
          matchedTokens += 1;
        } else if (similarity >= 0.72) {
          score += 55;
        }
      }

      if (query.normalized && normalizedSetName.includes(query.normalized)) {
        score += 180;
      }

      if (matchedTokens === querySetTokens.length && matchedTokens > 0) {
        score += 120;
      }

      return {
        tcgdex_set_id: row.tcgdex_set_id,
        name: setName,
        score,
      };
    })
    .filter((row) => row.tcgdex_set_id && row.score > 0)
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    })
    .slice(0, MAX_SET_CANDIDATES);
}

async function buildExploreRows(
  lookupRows: CardPrintLookupRow[],
  setNameById: Map<string, string>,
  setMetadataByCode: Map<string, PublicSetMetadata>,
  pricingByCardId: Map<string, PublicPricingRecord>,
  options: BuildExploreRowsOptions = {},
) {
  const rows = lookupRows.filter(
    (row): row is CardPrintLookupRow & { gv_id: string } => Boolean(row.gv_id),
  );
  const childDisplayImageFallbacks = options.skipChildDisplayImageFallbacks
    ? new Map()
    : await getChildDisplayImageFallbacks(
        await createServerComponentClient(),
        rows,
      );

  const builtRows = await Promise.all(
    rows.map(async (row) => {
      const tcgdexCardId = extractTcgdexCardId(row.external_ids);
      const tcgdexSetId = extractTcgdexSetId(tcgdexCardId);
      const setMetadata = row.set_code
        ? setMetadataByCode.get(row.set_code)
        : undefined;
      const imageFields = await resolveCardImageFieldsV1(row);
      const childDisplayImageFallback = childDisplayImageFallbacks.get(row.id);
      const fallbackDisplayImage = !imageFields.display_image_url
        ? childDisplayImageFallback
        : undefined;
      const displayImageUrl = imageFields.display_image_url ?? fallbackDisplayImage?.display_image_url;

      return {
        id: row.id,
        gv_id: row.gv_id,
        name: row.name ?? "Unknown",
        number: row.number ?? "",
        set_name:
          setMetadata?.set_name ??
          (tcgdexSetId ? setNameById.get(tcgdexSetId) : undefined),
        printed_total: setMetadata?.printed_total,
        rarity: row.rarity ?? undefined,
        artist: row.artist ?? undefined,
        image_url: imageFields.image_url ?? undefined,
        representative_image_url: imageFields.representative_image_url ?? undefined,
        image_source: imageFields.image_source ?? undefined,
        display_image_url: displayImageUrl ?? undefined,
        display_image_fallback_url: childDisplayImageFallback?.display_image_url ?? undefined,
        external_image_fallback_url:
          imageFields.external_image_fallback_url ?? undefined,
        display_image_kind: fallbackDisplayImage
          ? fallbackDisplayImage.display_image_kind
          : imageFields.display_image_kind,
        image_status: fallbackDisplayImage
          ? fallbackDisplayImage.image_status
          : imageFields.image_status ?? undefined,
        image_note: fallbackDisplayImage
          ? fallbackDisplayImage.image_note
          : imageFields.image_note ?? undefined,
        release_date: row.release_date_scope === "individual_print"
          ? row.release_date ?? undefined : setMetadata?.release_date,
        release_year: row.release_date_scope === "individual_print"
          ? row.release_year ?? undefined : setMetadata?.release_year,
        release_date_scope: row.release_date_scope,
        release_date_source: row.release_date_source,
        set_code: row.set_code ?? undefined,
        set_identity_model: setMetadata?.identity_model,
        printed_set_abbrev: row.printed_set_abbrev ?? undefined,
        tcgdex_set_id: tcgdexSetId,
        raw_price: pricingByCardId.get(row.id)?.raw_price ?? undefined,
        raw_price_source:
          pricingByCardId.get(row.id)?.raw_price_source ?? undefined,
        raw_price_ts: pricingByCardId.get(row.id)?.raw_price_ts ?? undefined,
        raw_price_published_at:
          pricingByCardId.get(row.id)?.raw_price_published_at ?? undefined,
        pricing_provenance_id:
          pricingByCardId.get(row.id)?.pricing_provenance_id ?? undefined,
        pricing_source_label:
          pricingByCardId.get(row.id)?.pricing_source_label ?? undefined,
        pricing_scope:
          pricingByCardId.get(row.id)?.pricing_scope ?? undefined,
        pricing_is_from_price:
          pricingByCardId.get(row.id)?.pricing_is_from_price ?? undefined,
        eligible_printing_count:
          pricingByCardId.get(row.id)?.eligible_printing_count ?? undefined,
        latest_price: pricingByCardId.get(row.id)?.latest_price ?? undefined,
        confidence: pricingByCardId.get(row.id)?.confidence ?? undefined,
        listing_count: pricingByCardId.get(row.id)?.listing_count ?? undefined,
        price_source: pricingByCardId.get(row.id)?.price_source ?? undefined,
        updated_at: pricingByCardId.get(row.id)?.updated_at ?? undefined,
        active_price_updated_at:
          pricingByCardId.get(row.id)?.active_price_updated_at ?? undefined,
        last_snapshot_at:
          pricingByCardId.get(row.id)?.last_snapshot_at ?? undefined,
        variant_key: row.variant_key?.trim() || undefined,
        printed_identity_modifier:
          row.printed_identity_modifier?.trim() || undefined,
        variants: row.variants ?? undefined,
        search_object_type: row.search_object_type,
        search_card_printing_id: row.search_card_printing_id ?? undefined,
        printing_gv_id: row.printing_gv_id ?? undefined,
        selected_printing_gv_id: row.selected_printing_gv_id ?? undefined,
        finish_key: row.finish_key ?? undefined,
        finish_label: row.finish_label ?? undefined,
        display_discriminator: row.display_discriminator ?? undefined,
        route_query: row.route_query ?? undefined,
        search_family_tokens: row.search_family_tokens,
        search_family_slug: row.search_family_slug,
        search_family_printed_name_match: row.search_family_printed_name_match,
      };
    }),
  );
  return applyPlayableSignals(builtRows, await getPokemonPlayables());
}

function lookupRowToPreRankExploreRow(row: CardPrintLookupRow): ExploreRow {
  const tcgdexCardId = extractTcgdexCardId(row.external_ids);
  const tcgdexSetId = extractTcgdexSetId(tcgdexCardId);

  return {
    id: row.id,
    gv_id: row.gv_id ?? "",
    name: row.name ?? "Unknown",
    number: row.number ?? "",
    set_name: row.printed_set_abbrev ?? row.set_code ?? undefined,
    rarity: row.rarity ?? undefined,
    artist: row.artist ?? undefined,
    image_url: row.image_url ?? undefined,
    representative_image_url: row.representative_image_url ?? undefined,
    image_status: row.image_status ?? undefined,
    image_source: row.image_source ?? undefined,
    set_code: row.set_code ?? undefined,
    printed_set_abbrev: row.printed_set_abbrev ?? undefined,
    tcgdex_set_id: tcgdexSetId,
    variant_key: row.variant_key?.trim() || undefined,
    printed_identity_modifier: row.printed_identity_modifier?.trim() || undefined,
    variants: row.variants ?? undefined,
    search_object_type: row.search_object_type,
    search_card_printing_id: row.search_card_printing_id ?? undefined,
    printing_gv_id: row.printing_gv_id ?? undefined,
    selected_printing_gv_id: row.selected_printing_gv_id ?? undefined,
    finish_key: row.finish_key ?? undefined,
    finish_label: row.finish_label ?? undefined,
    display_discriminator: row.display_discriminator ?? undefined,
    route_query: row.route_query ?? undefined,
    search_family_tokens: row.search_family_tokens,
    search_family_slug: row.search_family_slug,
    search_family_printed_name_match: row.search_family_printed_name_match,
  };
}

function limitRowsBeforeEnrichment(
  rows: CardPrintLookupRow[],
  query: ResolverQuery,
  sortMode: SortMode,
) {
  const valueSort = sortMode === "value_high" || sortMode === "value_low";
  const candidateLimit = valueSort
    ? VALUE_SORT_CANDIDATE_LIMIT
    : PRE_ENRICHMENT_RELEVANCE_LIMIT;
  if (valueSort && rows.length > candidateLimit) {
    throw new PublicPricingSortUnavailableError(
      "candidate_limit_exceeded",
      rows.length,
      candidateLimit,
    );
  }
  if (
    (sortMode !== "relevance" && !valueSort) ||
    rows.length <= candidateLimit
  ) {
    return rows;
  }

  return rows
    .map((row, index) => ({
      row,
      index,
      sortableRow: lookupRowToPreRankExploreRow(row),
    }))
    .sort((left, right) => {
      const leftScore = scoreRow(left.sortableRow, query);
      const rightScore = scoreRow(right.sortableRow, query);
      if (leftScore !== rightScore) return rightScore - leftScore;

      const qualityCompare = compareRowsByDataQuality(
        left.sortableRow,
        right.sortableRow,
      );
      if (qualityCompare !== 0) return qualityCompare;

      const nameCompare = left.sortableRow.name.localeCompare(right.sortableRow.name);
      if (nameCompare !== 0) return nameCompare;

      const setCompare = (left.sortableRow.set_code ?? "").localeCompare(right.sortableRow.set_code ?? "");
      if (setCompare !== 0) return setCompare;

      const numberCompare = left.sortableRow.number.localeCompare(right.sortableRow.number, undefined, {
        numeric: true,
      });
      if (numberCompare !== 0) return numberCompare;

      const gvCompare = left.sortableRow.gv_id.localeCompare(right.sortableRow.gv_id);
      if (gvCompare !== 0) return gvCompare;

      return left.index - right.index;
    })
    .slice(0, candidateLimit)
    .map(({ row }) => row);
}

function assertValueSortPricingEnabled(
  sortMode: SortMode,
  includePricing: boolean,
) {
  if (
    (sortMode === "value_high" || sortMode === "value_low") &&
    !includePricing
  ) {
    throw new PublicPricingSortUnavailableError(
      "pricing_read_incomplete",
      0,
      VALUE_SORT_CANDIDATE_LIMIT,
    );
  }
}

function getRowVariantCueSet(row: ExploreRow) {
  const combined = normalizeTextForMatch(
    [row.rarity, row.variant_key, row.finish_key, row.finish_label, row.display_discriminator]
      .filter(Boolean)
      .join(" "),
  );
  const cues = new Set<VariantCue>();

  if (
    row.variant_key?.toLowerCase().includes("alt") ||
    combined.includes("alternate art") ||
    combined.includes("special illustration")
  ) {
    cues.add("alt_art");
  }

  if (combined.includes("rainbow")) {
    cues.add("rainbow");
  }

  if (combined.includes("gold")) {
    cues.add("gold");
  }

  if (combined.includes("full art")) {
    cues.add("full_art");
  }

  if (
    row.variants?.holo ||
    row.variants?.reverse ||
    row.variants?.reverseHolo ||
    combined.includes("holo") ||
    combined.includes("master ball") ||
    combined.includes("poke ball") ||
    combined.includes("pokeball")
  ) {
    cues.add("holo");
  }

  if (combined.includes("master ball") || combined.includes("masterball")) {
    cues.add("masterball");
  }

  if (combined.includes("poke ball") || combined.includes("pokeball")) {
    cues.add("pokeball");
  }

  if (
    row.variants?.reverse ||
    row.variants?.reverseHolo ||
    combined.includes("reverse")
  ) {
    cues.add("reverse");
  }

  if (
    PROMO_SET_CODE_PATTERN.test(row.set_code ?? "") ||
    combined.includes("promo") ||
    normalizeTextForMatch(row.set_name).includes("black star")
  ) {
    cues.add("promo");
  }

  return cues;
}

function getNumberMatchStrength(row: ExploreRow, query: ResolverQuery) {
  const normalizedNumber = normalizeCollectorToken(row.number);
  const numberDigits = normalizeDigits(row.number ?? "");
  const normalizedGvId = row.gv_id.toUpperCase();
  let bestStrength = 0;

  for (const numberToken of query.numberTokens) {
    const normalizedToken = normalizeCollectorToken(numberToken);
    if (!normalizedToken) continue;

    if (normalizedNumber === normalizedToken) {
      bestStrength = Math.max(bestStrength, 1);
      continue;
    }

    if (
      /^\d+$/.test(normalizedNumber) &&
      /^\d+$/.test(normalizedToken) &&
      normalizeDigits(normalizedNumber) === normalizeDigits(normalizedToken)
    ) {
      bestStrength = Math.max(bestStrength, 1);
      continue;
    }

    if (normalizedGvId.includes(`-${normalizedToken}`)) {
      bestStrength = Math.max(bestStrength, 0.72);
    }
  }

  for (const digitToken of query.numberDigitTokens) {
    if (!digitToken) continue;
    if (numberDigits === digitToken) {
      bestStrength = Math.max(bestStrength, 0.86);
    }
  }

  return bestStrength;
}

function getFractionMatchStrength(row: ExploreRow, query: ResolverQuery) {
  if (
    query.fractionTokens.length === 0 ||
    typeof row.printed_total !== "number"
  ) {
    return 0;
  }

  const normalizedNumber = normalizeCollectorToken(row.number);
  const normalizedPrintedTotal = normalizeDigits(String(row.printed_total));

  for (const fractionToken of query.fractionTokens) {
    const match = fractionToken.match(
      /^([A-Z]*\d+[A-Z]?)\/([A-Z]*\d+[A-Z]?)$/i,
    );
    if (!match) continue;

    const printedNumber = normalizeCollectorToken(match[1]);
    const printedTotalDigits = normalizeDigits(match[2]);
    const samePrintedNumber =
      normalizedNumber === printedNumber ||
      (/^\d+$/.test(normalizedNumber) &&
        /^\d+$/.test(printedNumber) &&
        normalizeDigits(normalizedNumber) === normalizeDigits(printedNumber));
    if (
      samePrintedNumber &&
      normalizedPrintedTotal === printedTotalDigits
    ) {
      return 1;
    }
  }

  return 0;
}

function isPromoFamilyRow(row: IntentLookupRow) {
  return (
    PROMO_SET_CODE_PATTERN.test(row.set_code ?? "") ||
    normalizeTextForMatch(row.set_name).includes("black star")
  );
}

function getPromoMatchStrength(row: IntentLookupRow, query: ResolverQuery) {
  if (query.promoTokens.length === 0) {
    return 0;
  }

  const normalizedNumber = normalizeCollectorToken(row.number);
  for (const promoToken of query.promoTokens) {
    if (normalizedNumber === normalizeCollectorToken(promoToken)) {
      return 1;
    }
  }

  if (isPromoFamilyRow(row)) {
    return 0.5;
  }

  return 0;
}

function phraseMatchesNormalizedText(text: string, phrase: string) {
  const normalizedPhrase = normalizeTextForMatch(phrase);
  if (!text || !normalizedPhrase) {
    return false;
  }

  return ` ${text} `.includes(` ${normalizedPhrase} `);
}

function buildRowTraitSearchText(row: IntentLookupRow) {
  return normalizeTextForMatch(
    [
      row.name,
      row.rarity,
      row.variant_key,
      row.printed_identity_modifier,
      row.set_name,
      "finish_label" in row ? row.finish_label : undefined,
      "display_discriminator" in row ? row.display_discriminator : undefined,
      buildIdentitySearchText(row),
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function getRarityIntentMatchStrength(row: IntentLookupRow, intent: string) {
  const normalizedIntent = normalizeTextForMatch(intent);
  const normalizedRarity = normalizeTextForMatch(row.rarity);
  const rowTraitText = buildRowTraitSearchText(row);

  if (!normalizedIntent) {
    return 0;
  }

  if (normalizedIntent === "illustration rare") {
    return normalizedRarity === "illustration rare" ? 1 : 0;
  }

  if (normalizedIntent === "special illustration rare") {
    return normalizedRarity === "special illustration rare" ? 1 : 0;
  }

  if (normalizedIntent === "hyper rare") {
    return normalizedRarity === "hyper rare" ? 1 : 0;
  }

  if (phraseMatchesNormalizedText(rowTraitText, normalizedIntent)) {
    return 1;
  }

  return 0;
}

function getTraitIntentMatchStrength(row: IntentLookupRow, intent: string) {
  const normalizedIntent = normalizeTextForMatch(intent);
  const rowTraitText = buildRowTraitSearchText(row);
  const normalizedRarity = normalizeTextForMatch(row.rarity);

  if (!normalizedIntent) {
    return 0;
  }

  if (normalizedIntent === "promo") {
    return isPromoFamilyRow(row) ||
      phraseMatchesNormalizedText(rowTraitText, "promo")
      ? 1
      : 0;
  }

  if (normalizedIntent === "stamp") {
    if (row.variants?.stamped) {
      return 1;
    }

    return phraseMatchesNormalizedText(rowTraitText, "stamp") ||
      phraseMatchesNormalizedText(rowTraitText, "stamped")
      ? 1
      : 0;
  }

  if (normalizedIntent === "felt hat") {
    return phraseMatchesNormalizedText(rowTraitText, normalizedIntent) ? 1 : 0;
  }

  if (normalizedIntent === "baby shiny") {
    if (phraseMatchesNormalizedText(rowTraitText, normalizedIntent)) {
      return 1;
    }

    return normalizedRarity === "shiny rare" ||
      normalizedRarity === "shiny holo rare"
      ? 0.85
      : 0;
  }

  if (normalizedIntent === "shiny") {
    return phraseMatchesNormalizedText(rowTraitText, normalizedIntent) ? 1 : 0;
  }

  return phraseMatchesNormalizedText(rowTraitText, normalizedIntent) ? 1 : 0;
}

type RowScoreDetail = {
  score: number;
  components: Record<string, number>;
  evidence: {
    text: boolean;
    text_required: boolean;
    expected_set: boolean;
    number: boolean;
    fraction: boolean;
    promo: boolean;
    rarity: boolean;
    traits: string[];
    variants: VariantCue[];
  };
};

function addScoreComponent(
  components: Record<string, number>,
  key: string,
  value: number,
) {
  if (!value) return;
  components[key] = (components[key] ?? 0) + value;
}

function hasKnownSetName(row: Pick<ExploreRow, "set_name" | "set_code" | "printed_set_abbrev">) {
  const visibleSetName = row.set_name?.trim();
  if (
    visibleSetName &&
    visibleSetName.toLowerCase() !== "unknown set"
  ) {
    return true;
  }

  return Boolean(row.set_code?.trim() || row.printed_set_abbrev?.trim());
}

function getImageRelevanceQuality(row: Pick<ExploreRow, "display_image_kind" | "image_status" | "display_image_url" | "image_url">) {
  const displayKind = row.display_image_kind?.trim().toLowerCase();
  const imageStatus = row.image_status?.trim().toLowerCase();

  if (displayKind === "exact" || imageStatus === "exact") {
    return EXACT_IMAGE_RELEVANCE_QUALITY;
  }

  if (
    displayKind === "representative" ||
    displayKind === "missing_variant_visual" ||
    imageStatus?.startsWith("representative") ||
    imageStatus === "missing_variant_visual"
  ) {
    return REPRESENTATIVE_IMAGE_RELEVANCE_QUALITY;
  }

  return row.display_image_url || row.image_url
    ? REPRESENTATIVE_IMAGE_RELEVANCE_QUALITY
    : MISSING_IMAGE_RELEVANCE_QUALITY;
}

function getRowRelevanceQualityScore(row: ExploreRow) {
  return (
    getImageRelevanceQuality(row) +
    (hasKnownSetName(row) ? KNOWN_SET_RELEVANCE_QUALITY : 0) +
    (row.number?.trim() ? COLLECTOR_NUMBER_RELEVANCE_QUALITY : 0) +
    (row.rarity?.trim() ? RARITY_RELEVANCE_QUALITY : 0)
  );
}

function compareRowsByDataQuality(a: ExploreRow, b: ExploreRow) {
  const qualityCompare =
    getRowRelevanceQualityScore(b) - getRowRelevanceQualityScore(a);
  if (qualityCompare !== 0) return qualityCompare;

  const imageCompare =
    getImageRelevanceQuality(b) - getImageRelevanceQuality(a);
  if (imageCompare !== 0) return imageCompare;

  if (hasKnownSetName(a) !== hasKnownSetName(b)) {
    return hasKnownSetName(a) ? -1 : 1;
  }

  if (Boolean(a.number?.trim()) !== Boolean(b.number?.trim())) {
    return a.number?.trim() ? -1 : 1;
  }

  if (Boolean(a.rarity?.trim()) !== Boolean(b.rarity?.trim())) {
    return a.rarity?.trim() ? -1 : 1;
  }

  return 0;
}

// Resolver Quality Pass V1:
// Ranking must strongly respect explicit disambiguators already present in the user query
// (number tokens, set tokens, and variant cues) instead of over-dominating on name-only matches.
function scoreRowDetail(row: ExploreRow, query: ResolverQuery): RowScoreDetail {
  const normalizedName = normalizeTextForMatch(row.name);
  const normalizedSetName = normalizeTextForMatch(row.set_name);
  const normalizedCombined = [normalizedName, normalizedSetName]
    .filter(Boolean)
    .join(" ");
  const nameTokens = tokenizeNormalizedQuery(row.name);
  const identityTokens = tokenizeNormalizedQuery(buildIdentitySearchText(row));
  const familyTokens = row.search_family_tokens ?? [];
  const finishTokens = tokenizeNormalizedQuery(
    [row.finish_key, row.finish_label, row.display_discriminator, row.printing_gv_id]
      .filter(Boolean)
      .join(" "),
  );
  const primaryFamilyTokens = getPrimaryFamilyTokensFromTokens(query.textTokens);
  const matchesSpeciesFamily =
    familyTokens.length > 0 &&
    primaryFamilyTokens.length > 0 &&
    primaryFamilyTokens.every((token) => familyTokens.includes(token));
  const matchesNameFamily =
    rowMatchesNameFamily(row.name, query.textTokens) || matchesSpeciesFamily;
  const setTokens = uniqueValues([
    ...tokenizeNormalizedQuery(row.set_name),
    ...tokenizeNormalizedQuery(row.set_code),
    ...tokenizeNormalizedQuery(row.printed_set_abbrev),
    ...tokenizeNormalizedQuery(row.tcgdex_set_id),
  ]);
  const gvTokens = uniqueValues(
    [row.gv_id, row.printing_gv_id].join(" ").toLowerCase().match(/[a-z0-9]+/g) ?? [],
  );
  const rowVariantCues = getRowVariantCueSet(row);
  const components: Record<string, number> = {};
  let matchedTextTokens = 0;
  let exactNameMatches = 0;
  let matchedSetTokens = 0;

  if (query.directGvId && row.gv_id.toUpperCase() === query.directGvId) {
    addScoreComponent(components, "direct_gv_id", 6000);
  }

  if (query.normalized && normalizedName === query.normalized.toLowerCase()) {
    addScoreComponent(
      components,
      "exact_name_match",
      query.hasStrongDisambiguator
        ? EXACT_NAME_MATCH_WITH_DISAMBIGUATOR_BONUS
        : EXACT_NAME_MATCH_BASE_BONUS,
    );
  } else if (
    query.normalized &&
    normalizedCombined === query.normalized.toLowerCase()
  ) {
    addScoreComponent(
      components,
      "exact_combined_match",
      query.hasStrongDisambiguator
        ? EXACT_COMBINED_MATCH_WITH_DISAMBIGUATOR_BONUS
        : EXACT_COMBINED_MATCH_BASE_BONUS,
    );
  } else if (
    query.normalized &&
    normalizedName.startsWith(query.normalized.toLowerCase())
  ) {
    addScoreComponent(
      components,
      "prefix_name_match",
      query.hasStrongDisambiguator
        ? PREFIX_NAME_MATCH_WITH_DISAMBIGUATOR_BONUS
        : PREFIX_NAME_MATCH_BASE_BONUS,
    );
  }

  for (const token of query.textTokens) {
    const nameSimilarity = bestTokenSimilarity(token, nameTokens);
    const identitySimilarity = bestTokenSimilarity(token, identityTokens);
    const familySimilarity = bestTokenSimilarity(token, familyTokens);
    const setSimilarity = bestTokenSimilarity(token, setTokens);
    const gvSimilarity = bestTokenSimilarity(token, gvTokens);
    const bestSimilarity = Math.max(
      nameSimilarity,
      identitySimilarity,
      familySimilarity,
      bestTokenSimilarity(token, finishTokens),
      setSimilarity,
      gvSimilarity,
    );
    const bestSource =
      familySimilarity > nameSimilarity &&
      familySimilarity >= identitySimilarity &&
      familySimilarity >= setSimilarity
        ? "family"
        : nameSimilarity >= identitySimilarity && nameSimilarity >= setSimilarity
        ? "name"
        : identitySimilarity >= setSimilarity
          ? "identity"
          : "set";

    if (bestSimilarity >= 1) {
      addScoreComponent(
        components,
        bestSource === "name"
          ? "text_token_exact_name"
          : bestSource === "family"
            ? "text_token_exact_species_family"
          : bestSource === "identity"
            ? "text_token_exact_identity"
            : "text_token_exact_set",
        bestSource === "name"
          ? query.hasStrongDisambiguator
            ? 240
            : 280
          : bestSource === "family"
            ? query.hasStrongDisambiguator
              ? 220
              : 270
          : bestSource === "identity"
            ? 250
            : 260,
      );
      matchedTextTokens += 1;
      if (nameSimilarity >= 1 || familySimilarity >= 1) exactNameMatches += 1;
      continue;
    }

    if (bestSimilarity >= 0.96) {
      addScoreComponent(
        components,
        bestSource === "name"
          ? "text_token_prefix_name"
          : bestSource === "family"
            ? "text_token_prefix_species_family"
          : bestSource === "identity"
            ? "text_token_prefix_identity"
            : "text_token_prefix_set",
        bestSource === "name"
          ? query.hasStrongDisambiguator
            ? 180
            : 220
          : bestSource === "family"
            ? query.hasStrongDisambiguator
              ? 170
              : 210
          : bestSource === "identity"
            ? 190
            : 210,
      );
      matchedTextTokens += 1;
      continue;
    }

    if (bestSimilarity >= 0.88) {
      addScoreComponent(
        components,
        bestSource === "name"
          ? "text_token_partial_name"
          : bestSource === "family"
            ? "text_token_partial_species_family"
          : bestSource === "identity"
            ? "text_token_partial_identity"
            : "text_token_partial_set",
        bestSource === "name"
          ? query.hasStrongDisambiguator
            ? 120
            : 150
          : bestSource === "family"
            ? query.hasStrongDisambiguator
              ? 120
              : 145
          : bestSource === "identity"
            ? 140
            : 150,
      );
      matchedTextTokens += 1;
      continue;
    }

    if (bestSimilarity >= 0.72) {
      addScoreComponent(components, "text_token_weak_overlap", 70);
    }
  }

  if (
    query.textTokens.length > 0 &&
    matchedTextTokens === query.textTokens.length
  ) {
    addScoreComponent(components, "all_text_tokens_matched", 360);
  }

  if (query.textTokens.length > 0 && matchedTextTokens === 0) {
    addScoreComponent(
      components,
      "text_tokens_missing",
      NO_TEXT_TOKEN_MATCH_PENALTY,
    );
  }

  if (query.textTokens.length > 0 && exactNameMatches > 0) {
    addScoreComponent(
      components,
      "exact_name_presence",
      query.hasStrongDisambiguator ? 80 : 140,
    );
  }

  if (row.search_family_printed_name_match && query.textTokens.length > 0) {
    addScoreComponent(
      components,
      "trusted_species_printed_name_match",
      query.hasStrongDisambiguator
        ? Math.round(TRUSTED_SPECIES_PRINTED_NAME_MATCH_BONUS * 0.45)
        : TRUSTED_SPECIES_PRINTED_NAME_MATCH_BONUS,
    );

    if (
      !queryContainsNameDecoratorTokens(query.tokens) &&
      tokenizeNormalizedQuery(row.name).some((token) =>
        DECORATOR_STOPWORDS_FOR_SEARCH.has(token),
      )
    ) {
      addScoreComponent(
        components,
        "trusted_species_decorated_printed_name_match",
        query.hasStrongDisambiguator
          ? Math.round(TRUSTED_SPECIES_DECORATED_PRINTED_NAME_BONUS * 0.35)
          : TRUSTED_SPECIES_DECORATED_PRINTED_NAME_BONUS,
      );
    }
  }

  if (
    query.textTokens.length > 0 &&
    matchesNameFamily &&
    normalizedName !== query.normalized.toLowerCase()
  ) {
    addScoreComponent(components, "name_family_match", NAME_FAMILY_MATCH_BONUS);
  }

  if (
    query.significantTextTokens.length === 1 &&
    (normalizedName === query.significantTextTokens[0] ||
      familyTokens.includes(query.significantTextTokens[0]))
  ) {
    addScoreComponent(components, "clean_single_name_match", CLEAN_SINGLE_NAME_MATCH_BONUS);
  } else if (
    query.significantTextTokens.length === 1 &&
    matchesNameFamily &&
    !queryContainsNameDecoratorTokens(query.tokens) &&
    tokenizeNormalizedQuery(row.name).length > 1
  ) {
    addScoreComponent(components, "decorated_name_fallback", DECORATED_NAME_FALLBACK_PENALTY);
  }

  for (const setToken of query.setTokens) {
    const setSimilarity = bestTokenSimilarity(setToken, setTokens);
    if (setSimilarity >= 1) {
      addScoreComponent(components, "set_token_exact", 260);
      matchedSetTokens += 1;
      continue;
    }

    if (setSimilarity >= 0.96) {
      addScoreComponent(components, "set_token_prefix", 220);
      matchedSetTokens += 1;
      continue;
    }

    if (setSimilarity >= 0.88) {
      addScoreComponent(components, "set_token_partial", 150);
    }
  }

  const hasExpectedSetCode = query.expectedSetCodes.length > 0;
  const matchesExpectedSetCode =
    hasExpectedSetCode &&
    query.expectedSetCodes.includes(normalizeSetCode(row.set_code));
  if (matchesExpectedSetCode) {
    addScoreComponent(
      components,
      "expected_set_code_match",
      EXPECTED_SET_CODE_MATCH_BONUS,
    );
    addScoreComponent(components, "expected_set_code_visibility_boost", 0.25);
  } else if (hasExpectedSetCode) {
    addScoreComponent(
      components,
      "expected_set_code_miss",
      EXPECTED_SET_CODE_MISS_PENALTY,
    );
  }

  if (
    query.setTokens.length > 0 &&
    matchedSetTokens === query.setTokens.length
  ) {
    addScoreComponent(
      components,
      "all_set_tokens_matched",
      ALL_SET_TOKENS_MATCH_BONUS,
    );
  } else if (query.setTokens.length > 0 && matchedSetTokens === 0) {
    addScoreComponent(
      components,
      "set_tokens_missing",
      NO_SET_TOKEN_MATCH_PENALTY,
    );
  }

  const numberMatchStrength = getNumberMatchStrength(row, query);
  if (numberMatchStrength >= 1) {
    addScoreComponent(
      components,
      "collector_number_exact",
      EXACT_NUMBER_MATCH_BONUS,
    );
  } else if (numberMatchStrength >= 0.86) {
    addScoreComponent(
      components,
      "collector_number_digits",
      DIGIT_NUMBER_MATCH_BONUS,
    );
  } else if (numberMatchStrength >= 0.72) {
    addScoreComponent(
      components,
      "collector_number_partial",
      PARTIAL_NUMBER_MATCH_BONUS,
    );
  } else if (
    query.numberTokens.length > 0 ||
    query.numberDigitTokens.length > 0
  ) {
    addScoreComponent(
      components,
      "collector_number_missing",
      NUMBER_MISS_PENALTY,
    );
  }

  const fractionMatchStrength = getFractionMatchStrength(row, query);
  if (fractionMatchStrength >= 1) {
    addScoreComponent(
      components,
      "collector_fraction_exact",
      EXACT_FRACTION_MATCH_BONUS,
    );
  } else if (query.fractionTokens.length > 0) {
    addScoreComponent(
      components,
      "collector_fraction_missing",
      FRACTION_MISS_PENALTY,
    );
  }

  const promoMatchStrength = getPromoMatchStrength(row, query);
  if (promoMatchStrength >= 1) {
    addScoreComponent(components, "promo_token_exact", PROMO_TOKEN_MATCH_BONUS);
  } else if (promoMatchStrength >= 0.5) {
    addScoreComponent(
      components,
      "promo_family_match",
      Math.round(PROMO_TOKEN_MATCH_BONUS * 0.55),
    );
  } else if (query.promoTokens.length > 0) {
    addScoreComponent(
      components,
      "promo_token_missing",
      PROMO_TOKEN_MISS_PENALTY,
    );
  }

  const matchedRarityIntent: string[] = [];
  let partialRarityIntentMatchCount = 0;
  for (const intent of query.rarityIntent) {
    const rarityMatchStrength = getRarityIntentMatchStrength(row, intent);
    if (rarityMatchStrength >= 1) {
      matchedRarityIntent.push(intent);
      addScoreComponent(
        components,
        `rarity_intent_${intent.replace(/\s+/g, "_")}`,
        RARITY_INTENT_MATCH_BONUS,
      );
      continue;
    }

    if (rarityMatchStrength >= 0.75) {
      partialRarityIntentMatchCount += 1;
      addScoreComponent(
        components,
        `rarity_intent_partial_${intent.replace(/\s+/g, "_")}`,
        RARITY_INTENT_PARTIAL_BONUS,
      );
    }
  }

  if (
    query.rarityIntent.length > 0 &&
    matchedRarityIntent.length === 0 &&
    partialRarityIntentMatchCount === 0
  ) {
    addScoreComponent(
      components,
      "rarity_intent_missing",
      RARITY_INTENT_MISS_PENALTY,
    );
  }

  const matchedTraitIntent: string[] = [];
  let partialTraitIntentMatchCount = 0;
  for (const intent of query.traitIntent) {
    const traitMatchStrength = getTraitIntentMatchStrength(row, intent);
    if (traitMatchStrength >= 1) {
      matchedTraitIntent.push(intent);
      addScoreComponent(
        components,
        `trait_intent_${intent.replace(/\s+/g, "_")}`,
        TRAIT_INTENT_MATCH_BONUS,
      );
      continue;
    }

    if (traitMatchStrength >= 0.75) {
      partialTraitIntentMatchCount += 1;
      addScoreComponent(
        components,
        `trait_intent_partial_${intent.replace(/\s+/g, "_")}`,
        TRAIT_INTENT_PARTIAL_BONUS,
      );
    }
  }

  if (
    query.traitIntent.length > 0 &&
    matchedTraitIntent.length === 0 &&
    partialTraitIntentMatchCount === 0
  ) {
    addScoreComponent(
      components,
      "trait_intent_missing",
      TRAIT_INTENT_MISS_PENALTY,
    );
  }

  const matchedVariantCues: VariantCue[] = [];
  for (const cue of query.variantCues) {
    if (!rowVariantCues.has(cue)) continue;
    matchedVariantCues.push(cue);

    switch (cue) {
      case "alt_art":
        addScoreComponent(components, "variant_alt_art", 720);
        break;
      case "rainbow":
        addScoreComponent(components, "variant_rainbow", 620);
        break;
      case "promo":
        addScoreComponent(components, "variant_promo", 520);
        break;
      case "gold":
        addScoreComponent(components, "variant_gold", 420);
        break;
      case "full_art":
        addScoreComponent(components, "variant_full_art", 360);
        break;
      case "holo":
        addScoreComponent(components, "variant_holo", 220);
        break;
      case "masterball":
        addScoreComponent(components, "variant_masterball", 520);
        break;
      case "pokeball":
        addScoreComponent(components, "variant_pokeball", 520);
        break;
      case "reverse":
        addScoreComponent(components, "variant_reverse", 420);
        break;
    }
  }

  if (query.variantCues.length > 0 && matchedVariantCues.length === 0) {
    addScoreComponent(components, "variant_missing", VARIANT_MISS_PENALTY);
  }

  const hasStructuredMatch =
    matchesExpectedSetCode ||
    numberMatchStrength >= 0.72 ||
    fractionMatchStrength >= 1 ||
    promoMatchStrength >= 0.5 ||
    matchedVariantCues.length > 0;
  if (query.hasStrongDisambiguator && !hasStructuredMatch) {
    addScoreComponent(
      components,
      "structured_query_without_structured_match",
      STRUCTURED_QUERY_WITHOUT_STRUCTURED_MATCH_PENALTY,
    );
  }

  const score = Object.values(components).reduce(
    (sum, value) => sum + value,
    0,
  );
  return {
    score,
    components,
    evidence: {
      text: matchedTextTokens > 0,
      text_required: query.textTokens.length > 0,
      expected_set: matchesExpectedSetCode,
      number: numberMatchStrength >= 0.72,
      fraction: fractionMatchStrength >= 1,
      promo: promoMatchStrength >= 0.5,
      rarity:
        matchedRarityIntent.length > 0 || partialRarityIntentMatchCount > 0,
      traits: matchedTraitIntent,
      variants: matchedVariantCues,
    },
  };
}

function scoreRow(row: ExploreRow, query: ResolverQuery) {
  return scoreRowDetail(row, query).score;
}

function getTopMatchTrace(
  rows: ExploreRow[],
  query: ResolverQuery,
): ExploreRowsTiming["top_match"] {
  const topRow = rows[0];
  if (!topRow) {
    return null;
  }

  const detail = scoreRowDetail(topRow, query);
  const secondRow = rows[1];
  const secondScore = secondRow ? scoreRow(secondRow, query) : null;
  return {
    gv_id: topRow.gv_id,
    score: detail.score,
    second_score: secondScore,
    score_gap_to_second:
      secondScore === null ? null : detail.score - secondScore,
    components: detail.components,
    evidence: detail.evidence,
  };
}

function rankRows(rows: ExploreRow[], query: ResolverQuery) {
  const rankedRows = [...rows].sort((a, b) => {
    const scoreA = scoreRow(a, query);
    const scoreB = scoreRow(b, query);
    if (scoreA !== scoreB) return scoreB - scoreA;

    const qualityCompare = compareRowsByDataQuality(a, b);
    if (qualityCompare !== 0) return qualityCompare;

    const nameCompare = a.name.localeCompare(b.name);
    if (nameCompare !== 0) return nameCompare;

    const setCompare = (a.set_name ?? "").localeCompare(b.set_name ?? "");
    if (setCompare !== 0) return setCompare;

    const numberCompare = a.number.localeCompare(b.number, undefined, {
      numeric: true,
    });
    if (numberCompare !== 0) return numberCompare;

    return a.gv_id.localeCompare(b.gv_id);
  });

  return promoteDecoratedFamilyRows(rankedRows, query);
}

function promoteDecoratedFamilyRows(rows: ExploreRow[], query: ResolverQuery) {
  const primaryFamilyTokens = getPrimaryFamilyTokensFromTokens(
    query.textTokens,
  );
  if (
    rows.length === 0 ||
    query.hasStrongDisambiguator ||
    query.textTokens.length === 0 ||
    primaryFamilyTokens.length === 0 ||
    queryContainsNameDecoratorTokens(query.textTokens)
  ) {
    return rows;
  }

  const normalizedQueryName = query.normalized.toLowerCase();
  // Ranking moves individual results, including distinct finishes of one parent.
  // Parent IDs cannot identify which result has already been moved.
  const promotedResults = new Set<ExploreRow>();
  const decoratedNameKeys = new Set<string>();
  const promotedRows: ExploreRow[] = [];

  const leadExactRow = rows.find(
    (row) => normalizeTextForMatch(row.name) === normalizedQueryName,
  );
  if (leadExactRow) {
    promotedRows.push(leadExactRow);
    promotedResults.add(leadExactRow);
  }

  for (const row of rows) {
    if (
      promotedRows.length >=
      FAMILY_DIVERSITY_PROMOTION_LIMIT + (leadExactRow ? 1 : 0)
    ) {
      break;
    }

    if (promotedResults.has(row)) {
      continue;
    }

    const normalizedRowName = normalizeTextForMatch(row.name);
    if (!normalizedRowName || normalizedRowName === normalizedQueryName) {
      continue;
    }

    if (!rowMatchesNameFamily(row.name, primaryFamilyTokens)) {
      continue;
    }

    if (decoratedNameKeys.has(normalizedRowName)) {
      continue;
    }

    decoratedNameKeys.add(normalizedRowName);
    promotedRows.push(row);
    promotedResults.add(row);
  }

  if (promotedRows.length <= (leadExactRow ? 1 : 0)) {
    return rows;
  }

  return [
    ...promotedRows,
    ...rows.filter((row) => !promotedResults.has(row)),
  ];
}

function normalizeExpectedSetCodes(expectedSetCodes: string[]) {
  return uniqueValues(
    expectedSetCodes.map((code) => normalizeSetCode(code)).filter(Boolean),
  );
}

function compareRowsByRelevance(
  a: ExploreRow,
  b: ExploreRow,
  query: ResolverQuery,
) {
  const scoreA = scoreRow(a, query);
  const scoreB = scoreRow(b, query);
  if (scoreA !== scoreB) return scoreB - scoreA;

  const qualityCompare = compareRowsByDataQuality(a, b);
  if (qualityCompare !== 0) return qualityCompare;

  const nameCompare = a.name.localeCompare(b.name);
  if (nameCompare !== 0) return nameCompare;

  const setCompare = (a.set_name ?? "").localeCompare(b.set_name ?? "");
  if (setCompare !== 0) return setCompare;

  const numberCompare = a.number.localeCompare(b.number, undefined, {
    numeric: true,
  });
  if (numberCompare !== 0) return numberCompare;

  return a.gv_id.localeCompare(b.gv_id);
}

function sortRows(
  rows: ExploreRow[],
  query: ResolverQuery,
  sortMode: SortMode,
) {
  if (sortMode === "relevance") {
    return rankRows(rows, query);
  }

  if (
    (sortMode === "value_high" || sortMode === "value_low") &&
    rows.length > 0 &&
    !rows.some(
      (row) =>
        typeof row.raw_price === "number" && Number.isFinite(row.raw_price),
    )
  ) {
    throw new PublicPricingSortUnavailableError(
      "pricing_values_unavailable",
      rows.length,
      VALUE_SORT_CANDIDATE_LIMIT,
    );
  }

  return [...rows].sort((a, b) => {
    if (sortMode === "value_high" || sortMode === "value_low") {
      const leftPrice = typeof a.raw_price === "number" && Number.isFinite(a.raw_price) ? a.raw_price : null;
      const rightPrice = typeof b.raw_price === "number" && Number.isFinite(b.raw_price) ? b.raw_price : null;

      if (leftPrice !== null && rightPrice === null) return -1;
      if (leftPrice === null && rightPrice !== null) return 1;
      if (leftPrice !== null && rightPrice !== null && leftPrice !== rightPrice) {
        return sortMode === "value_high" ? rightPrice - leftPrice : leftPrice - rightPrice;
      }

      return compareRowsByRelevance(a, b, query);
    }

    if (sortMode === "number") {
      const setCompare = (a.set_name ?? "").localeCompare(b.set_name ?? "");
      if (setCompare !== 0) return setCompare;

      const numberCompare = a.number.localeCompare(b.number, undefined, {
        numeric: true,
      });
      if (numberCompare !== 0) return numberCompare;

      return compareRowsByRelevance(a, b, query);
    }

    const leftDate = a.release_date ? Date.parse(a.release_date) : Number.NaN;
    const rightDate = b.release_date ? Date.parse(b.release_date) : Number.NaN;
    const leftHasDate = Number.isFinite(leftDate);
    const rightHasDate = Number.isFinite(rightDate);

    if (leftHasDate && !rightHasDate) return -1;
    if (!leftHasDate && rightHasDate) return 1;

    if (leftHasDate && rightHasDate && leftDate !== rightDate) {
      return sortMode === "oldest"
        ? leftDate - rightDate
        : rightDate - leftDate;
    }

    if (sortMode === "set_order") {
      const setCompare = (a.set_name ?? "").localeCompare(b.set_name ?? "");
      if (setCompare !== 0) return setCompare;

      const numberCompare = a.number.localeCompare(b.number, undefined, {
        numeric: true,
      });
      if (numberCompare !== 0) return numberCompare;
    }

    return compareRowsByRelevance(a, b, query);
  });
}

async function fetchRpcIds(query: ResolverQuery, signal?: AbortSignal) {
  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const rpcPromises = [
    supabase.rpc("search_card_prints_v1", {
      q: query.normalized,
      limit_in: SEARCH_LIMIT,
    }),
  ];

  for (const token of query.significantTextTokens) {
    rpcPromises.push(
      supabase.rpc("search_card_prints_v1", {
        q: token,
        limit_in: TOKEN_SEARCH_LIMIT,
      }),
    );
  }

  const primaryNumberToken = query.numberTokens[0];
  if (primaryNumberToken) {
    if (query.significantTextTokens.length > 0) {
      for (const token of query.significantTextTokens.slice(0, 2)) {
        rpcPromises.push(
          supabase.rpc("search_card_prints_v1", {
            q: token,
            number_in: primaryNumberToken,
            limit_in: TOKEN_SEARCH_LIMIT,
          }),
        );
      }
    } else {
      rpcPromises.push(
        supabase.rpc("search_card_prints_v1", {
          number_in: primaryNumberToken,
          limit_in: TOKEN_SEARCH_LIMIT,
        }),
      );
    }
  }

  const rpcResults = await Promise.all(
    rpcPromises.map((request) => (signal ? request.abortSignal(signal) : request)),
  );
  signal?.throwIfAborted();
  const rpcError = rpcResults.find((result) => result.error);
  if (rpcError?.error) {
    throw new Error(rpcError.error.message);
  }

  return uniqueValues(
    rpcResults.flatMap((result) =>
      ((result.data ?? []) as SearchRpcRow[])
        .map((row) => row.id)
        .filter(Boolean),
    ),
  );
}

async function fetchPrintIdentitySearchRows(query: ResolverQuery, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const primaryNumberToken = query.numberTokens[0] ?? query.numberDigitTokens[0] ?? null;
  const exactSetCode =
    query.expectedSetCodes.length === 1 ? query.expectedSetCodes[0] : null;

  const identityRequest = supabase.rpc("search_print_identity_v1", {
    q: query.normalized || null,
    set_code_in: exactSetCode,
    number_in: primaryNumberToken,
    object_type_in: null,
    limit_in: SEARCH_LIMIT,
    offset_in: 0,
  });
  const { data, error } = await (signal ? identityRequest.abortSignal(signal) : identityRequest);
  signal?.throwIfAborted();

  if (error) {
    if (
      error.message.includes("search_print_identity_v1") ||
      error.message.includes("Could not find the function") ||
      error.message.includes("function public.search_print_identity_v1")
    ) {
      if (process.env.NODE_ENV !== "production") {
        console.warn("[print-identity-search] V1 RPC unavailable; falling back to legacy resolver.");
      }
      return [] as PrintIdentitySearchRpcRow[];
    }

    throw new Error(error.message);
  }

  const candidateRows = ((data ?? []) as PrintIdentitySearchRpcRow[]).filter((row) =>
    Boolean(row.parent_gv_id),
  );
  const childRows = candidateRows.filter(
    (row) => row.object_type === "child_printing" && Boolean(row.printing_gv_id),
  );
  let rows = candidateRows;
  if (childRows.length > 0) {
    const parentGvIds = uniqueValues(
      childRows.map((row) => row.parent_gv_id ?? "").filter(Boolean),
    );
    const parentRowsRequest = supabase
      .from("card_prints")
      .select("id,gv_id")
      .in("gv_id", parentGvIds);
    const { data: parentRows, error: parentError } = await (signal ? parentRowsRequest.abortSignal(signal) : parentRowsRequest);
    signal?.throwIfAborted();
    if (parentError) {
      throw new Error(parentError.message);
    }
    const parentIds = ((parentRows ?? []) as Array<{ id?: string | null }>)
      .map((row) => row.id?.trim() ?? "")
      .filter(Boolean);
    signal?.throwIfAborted();
    const publicOptions = await getPublicCardPrintingOptions(supabase, parentIds);
    const publicPrintingGvIds = new Set(
      publicOptions.map((option) => option.printing_gv_id?.trim()).filter(Boolean),
    );
    rows = candidateRows.filter(
      (row) =>
        row.object_type !== "child_printing" ||
        publicPrintingGvIds.has(row.printing_gv_id?.trim() ?? ""),
    );
  }

  if (rows.length > 0 || !query.directGvId) {
    return rows;
  }

  const directChildRowsRequest = supabase
    .from("card_printings")
    .select("id,card_print_id,printing_gv_id,finish_key,card_prints(gv_id,name)")
    .eq("printing_gv_id", query.directGvId)
    .limit(1);
  const { data: directChildRows, error: directChildError } = await (signal ? directChildRowsRequest.abortSignal(signal) : directChildRowsRequest);
  signal?.throwIfAborted();

  if (directChildError) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[print-identity-search] direct child printing fallback failed closed", {
        message: directChildError.message,
      });
    }
    return rows;
  }

  const directChild = ((directChildRows ?? []) as DirectChildPrintingLookupRow[])[0];
  const parent = Array.isArray(directChild?.card_prints)
    ? directChild.card_prints[0]
    : directChild?.card_prints;
  const parentGvId = parent?.gv_id?.trim();
  const cardPrintId = directChild?.card_print_id?.trim();
  const cardPrintingId = directChild?.id?.trim();
  const printingGvId = directChild?.printing_gv_id?.trim();
  if (!parentGvId || !cardPrintId || !cardPrintingId || !printingGvId) {
    return rows;
  }
  signal?.throwIfAborted();
  const directPublicOptions = await getPublicCardPrintingOptions(supabase, [
    cardPrintId,
  ]);
  if (!directPublicOptions.some((option) => option.id === cardPrintingId)) {
    return rows;
  }

  const finishLabel = getCardPrintingFinishLabel({
    finishKey: directChild.finish_key,
  });

  return [
    {
      search_document_id: `child:${printingGvId}`,
      object_type: "child_printing",
      parent_gv_id: parentGvId,
      printing_gv_id: printingGvId,
      display_discriminator: finishLabel,
      route_query: `printing=${printingGvId}`,
      matched_fields: ["printing_gv_id", "direct_child_printing_fallback"],
      rank_score: 20050,
    },
  ];
}

function rowMatchesScopedTextTokens(
  row: CardPrintLookupRow,
  query: ResolverQuery,
) {
  const scopedTokens =
    query.significantTextTokens.length > 0
      ? query.significantTextTokens
      : query.textTokens;
  if (scopedTokens.length === 0) {
    return true;
  }

  const nameTokens = tokenizeNormalizedQuery(row.name);
  const identityTokens = tokenizeNormalizedQuery(buildIdentitySearchText(row));
  const familyTokens = row.search_family_tokens ?? [];
  const setTokens = uniqueValues([
    ...tokenizeNormalizedQuery(row.set_code),
    ...tokenizeNormalizedQuery(row.printed_set_abbrev),
  ]);
  const identifierTokens = uniqueValues([
    ...tokenizeNormalizedQuery(row.gv_id),
    ...tokenizeNormalizedQuery(row.number),
  ]);

  if (rowMatchesNameFamily(row.name, scopedTokens)) {
    return true;
  }

  return scopedTokens.some((token) => {
    const bestSimilarity = Math.max(
      bestTokenSimilarity(token, nameTokens),
      bestTokenSimilarity(token, identityTokens),
      bestTokenSimilarity(token, familyTokens),
      bestTokenSimilarity(token, setTokens),
      bestTokenSimilarity(token, identifierTokens),
    );
    return bestSimilarity >= 0.88;
  });
}

function observeRankedRead<T extends object>(request: T, signal?: AbortSignal): T {
  signal?.throwIfAborted();
  if (signal && "abortSignal" in request && typeof request.abortSignal === "function") {
    request.abortSignal(signal);
  }
  return request;
}

async function fetchReprintAnthologySetCodes(signal?: AbortSignal) {
  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const { data, error } = await observeRankedRead(supabase
    .from("sets")
    .select("code")
    .eq("identity_model", "reprint_anthology"), signal);

  if (error) {
    throw new Error(error.message);
  }

  return uniqueValues(
    ((data ?? []) as Array<{ code?: string | null }>)
      .map((row) => normalizeSetCode(row.code))
      .filter(Boolean),
  );
}

async function addIdentityFilterRequests(
  filterKey: IdentityFilterKey,
  selectClause: string,
  addRequest: (
    builderPromise: PromiseLike<{
      data: unknown;
      error: { message: string } | null;
    }>,
  ) => void,
  signal?: AbortSignal,
) {
  const normalizedFilter = normalizeIdentityFilterKey(filterKey);
  if (normalizedFilter === "all") {
    return;
  }

  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const variantKey = getVariantKeyForFilter(normalizedFilter);
  if (variantKey) {
    addRequest(
      supabase
        .from("v_card_prints_discovery_v1")
        .select(selectClause)
        .eq("variant_key", variantKey)
        .limit(160),
    );
    return;
  }

  if (normalizedFilter === "classic_collection") {
    addRequest(
      supabase
        .from("v_card_prints_discovery_v1")
        .select(selectClause)
        .eq("variant_key", "cc")
        .limit(160),
    );
    const anthologySetCodes = await fetchReprintAnthologySetCodes(signal);
    signal?.throwIfAborted();
    if (anthologySetCodes.length > 0) {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .in("set_code", anthologySetCodes)
          .limit(200),
      );
    }
  }
}

async function fetchNameFamilyRows(query: ResolverQuery, selectClause: string, signal?: AbortSignal) {
  const familyTokens = getPrimaryFamilyTokensFromTokens(
    query.significantTextTokens.length > 0
      ? query.significantTextTokens
      : query.textTokens,
  ).filter((token) => token.length >= 3);

  if (familyTokens.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const normalizedExpectedSetCodes = normalizeExpectedSetCodes(
    query.expectedSetCodes,
  );
  type LookupQueryResult = {
    data: CardPrintLookupRow[] | null;
    error: { message: string } | null;
  };
  const requests: Array<Promise<LookupQueryResult>> = [];
  const addRequest = (
    builderPromise: PromiseLike<{
      data: unknown;
      error: { message: string } | null;
    }>,
  ) => {
    requests.push(
      Promise.resolve(observeRankedRead(builderPromise, signal)).then((result) => ({
        data: ((result.data ?? []) as CardPrintLookupRow[]) ?? [],
        error: result.error,
      })),
    );
  };

  for (const token of familyTokens.slice(0, 2)) {
    let request = supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .ilike("name", `%${token}%`)
      .limit(120);

    if (normalizedExpectedSetCodes.length > 0) {
      request = request.in("set_code", normalizedExpectedSetCodes);
    }

    addRequest(request);
  }

  const results = await Promise.all(requests);
  signal?.throwIfAborted();
  const lookupError = results.find((result) => result.error);
  if (lookupError?.error) {
    throw new Error(lookupError.error.message);
  }

  const deduped = new Map<string, CardPrintLookupRow>();
  for (const row of results.flatMap(
    (result) => (result.data ?? []) as CardPrintLookupRow[],
  )) {
    if (!rowMatchesNameFamily(row.name, familyTokens)) {
      continue;
    }

    deduped.set(row.id, row);
  }

  return [...deduped.values()];
}

async function fetchIntentScopedRows(
  query: ResolverQuery,
  selectClause: string,
  signal?: AbortSignal,
) {
  if (query.expectedSetCodes.length > 0) {
    return [] as CardPrintLookupRow[];
  }

  const hasCollectorIntent =
    query.rarityIntent.length > 0 ||
    query.traitIntent.length > 0 ||
    query.variantCues.length > 0;
  if (!hasCollectorIntent) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  type LookupQueryResult = {
    data: CardPrintLookupRow[] | null;
    error: { message: string } | null;
  };

  const requests: Array<Promise<LookupQueryResult>> = [];
  const addRequest = (
    builderPromise: PromiseLike<{
      data: unknown;
      error: { message: string } | null;
    }>,
  ) => {
    requests.push(
      Promise.resolve(observeRankedRead(builderPromise, signal)).then((result) => ({
        data: ((result.data ?? []) as CardPrintLookupRow[]) ?? [],
        error: result.error,
      })),
    );
  };

  for (const intent of query.rarityIntent) {
    if (
      intent === "illustration rare" ||
      intent === "special illustration rare" ||
      intent === "hyper rare"
    ) {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", `%${intent}%`)
          .limit(120),
      );
    }
  }

  for (const intent of query.traitIntent) {
    if (intent === "promo") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%promo%")
          .limit(120),
      );
      continue;
    }

    if (intent === "stamp") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("variant_key", "%stamp%")
          .limit(120),
      );
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .eq("variants->>stamped", "true")
          .limit(120),
      );
      continue;
    }

    if (intent === "felt hat") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("name", "%felt hat%")
          .limit(120),
      );
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("variant_key", "%felt hat%")
          .limit(120),
      );
      continue;
    }

    if (intent === "baby shiny") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%shiny rare%")
          .limit(120),
      );
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("name", "%baby shiny%")
          .limit(120),
      );
      continue;
    }

    if (intent === "shiny") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%shiny%")
          .limit(120),
      );
      continue;
    }

    if (
      intent === "classic collection" ||
      intent === "pokemon together stamp" ||
      intent === "trainer gallery" ||
      intent === "radiant collection" ||
      intent === "prerelease" ||
      intent === "staff"
    ) {
      await addIdentityFilterRequests(
        normalizeIdentityFilterKey(intent),
        selectClause,
        addRequest,
        signal,
      );
      signal?.throwIfAborted();
      continue;
    }

    if (intent === "delta species") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .eq("printed_identity_modifier", "delta_species")
          .limit(120),
      );
    }
  }

  for (const cue of query.variantCues) {
    if (cue === "alt_art") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("variant_key", "%alt%")
          .limit(120),
      );
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%special illustration rare%")
          .limit(120),
      );
      continue;
    }

    if (cue === "gold" || cue === "rainbow") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%hyper rare%")
          .limit(120),
      );
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("variant_key", `%${cue}%`)
          .limit(120),
      );
      continue;
    }

    if (cue === "promo") {
      addRequest(
        supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .ilike("rarity", "%promo%")
          .limit(120),
      );
    }
  }

  if (requests.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const results = await Promise.all(requests);
  signal?.throwIfAborted();
  const fetchError = results.find((result) => result.error);
  if (fetchError?.error) {
    throw new Error(fetchError.error.message);
  }

  const deduped = new Map<string, CardPrintLookupRow>();
  for (const row of results.flatMap(
    (result) => (result.data ?? []) as CardPrintLookupRow[],
  )) {
    if (!rowMatchesScopedTextTokens(row, query)) {
      continue;
    }

    deduped.set(row.id, row);
  }

  return [...deduped.values()];
}

async function fetchSetAwareTcgdexCardIds(query: ResolverQuery, signal?: AbortSignal) {
  if (query.expectedSetCodes.length > 0) {
    return {
      setNameById: new Map<string, string>(),
      tcgdexCardIds: [] as string[],
    };
  }

  if (query.significantTextTokens.length === 0) {
    return {
      setNameById: new Map<string, string>(),
      tcgdexCardIds: [] as string[],
    };
  }

  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const { data: setRows, error: setError } = await observeRankedRead(supabase
    .from("tcgdex_sets")
    .select("tcgdex_set_id,name"), signal);
  if (setError) {
    throw new Error(setError.message);
  }

  const allSetRows = (setRows ?? []) as TcgdexSetRow[];
  const setNameById = new Map(
    allSetRows
      .filter(
        (row): row is TcgdexSetRow & { tcgdex_set_id: string; name: string } =>
          Boolean(row.tcgdex_set_id && row.name),
      )
      .map((row) => [row.tcgdex_set_id, row.name]),
  );
  const rankedSets = rankSetCandidates(allSetRows, query);
  const topSetIds = rankedSets
    .map((row) => row.tcgdex_set_id)
    .filter((value): value is string => Boolean(value));

  if (topSetIds.length === 0) {
    return { setNameById, tcgdexCardIds: [] as string[] };
  }

  const tcgdexCardPromises = [];
  const primaryNumberToken = query.numberTokens[0];

  for (const token of query.significantTextTokens.slice(0, 2)) {
    tcgdexCardPromises.push(
      supabase
        .from("tcgdex_cards")
        .select("tcgdex_card_id")
        .in("tcgdex_set_id", topSetIds)
        .ilike("name", `%${token}%`)
        .limit(SET_CARD_SEARCH_LIMIT),
    );

    if (primaryNumberToken) {
      tcgdexCardPromises.push(
        supabase
          .from("tcgdex_cards")
          .select("tcgdex_card_id")
          .in("tcgdex_set_id", topSetIds)
          .ilike("name", `%${token}%`)
          .or(
            `local_number.eq.${primaryNumberToken},printed_number.eq.${primaryNumberToken}`,
          )
          .limit(SET_CARD_SEARCH_LIMIT),
      );
    }
  }

  if (primaryNumberToken) {
    tcgdexCardPromises.push(
      supabase
        .from("tcgdex_cards")
        .select("tcgdex_card_id")
        .in("tcgdex_set_id", topSetIds)
        .or(
          `local_number.eq.${primaryNumberToken},printed_number.eq.${primaryNumberToken}`,
        )
        .limit(SET_CARD_SEARCH_LIMIT),
    );
  }

  const tcgdexResults = await Promise.all(tcgdexCardPromises.map((r) => observeRankedRead(r, signal)));
  signal?.throwIfAborted();
  const tcgdexError = tcgdexResults.find((result) => result.error);
  if (tcgdexError?.error) {
    throw new Error(tcgdexError.error.message);
  }

  return {
    setNameById,
    tcgdexCardIds: uniqueValues(
      tcgdexResults.flatMap((result) =>
        ((result.data ?? []) as TcgdexCardRow[])
          .map((row) => row.tcgdex_card_id)
          .filter((value): value is string => Boolean(value)),
      ),
    ),
  };
}

async function fetchExactCardRows(
  ids: string[],
  printIdentityRows: PrintIdentitySearchRpcRow[],
  tcgdexCardIds: string[],
  directGvId: string | null,
  expectedSetCodes: string[],
  query: ResolverQuery,
  signal?: AbortSignal,
) {
  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const normalizedExpectedSetCodes =
    normalizeExpectedSetCodes(expectedSetCodes);
  const hasExpectedSetScope = normalizedExpectedSetCodes.length > 0;
  const printIdentityParentGvIds = uniqueValues(
    printIdentityRows
      .map((row) => row.parent_gv_id ?? "")
      .filter(Boolean),
  );

  const [
    lookupById,
    lookupByPrintIdentityGvId,
    lookupByTcgdex,
    directLookup,
    expectedSetRows,
    intentScopedRows,
    nameFamilyRows,
  ] = await Promise.all([
    ids.length > 0
      ? hasExpectedSetScope
        ? observeRankedRead(supabase
            .from("v_card_prints_discovery_v1")
            .select(selectClause)
            .in("set_code", normalizedExpectedSetCodes)
            .in("id", ids), signal)
        : observeRankedRead(supabase.from("v_card_prints_discovery_v1").select(selectClause).in("id", ids), signal)
      : Promise.resolve({ data: [] as CardPrintLookupRow[], error: null }),
    printIdentityParentGvIds.length > 0
      ? hasExpectedSetScope
        ? observeRankedRead(supabase
            .from("card_prints")
            .select(selectClause)
            .in("set_code", normalizedExpectedSetCodes)
            .in("gv_id", printIdentityParentGvIds), signal)
        : observeRankedRead(supabase
            .from("card_prints")
            .select(selectClause)
            .in("gv_id", printIdentityParentGvIds), signal)
      : Promise.resolve({ data: [] as CardPrintLookupRow[], error: null }),
    tcgdexCardIds.length > 0
      ? hasExpectedSetScope
        ? observeRankedRead(supabase
            .from("v_card_prints_discovery_v1")
            .select(selectClause)
            .in("set_code", normalizedExpectedSetCodes)
            .in("external_ids->>tcgdex", tcgdexCardIds), signal)
        : observeRankedRead(supabase
            .from("v_card_prints_discovery_v1")
            .select(selectClause)
            .in("external_ids->>tcgdex", tcgdexCardIds), signal)
      : Promise.resolve({ data: [] as CardPrintLookupRow[], error: null }),
    directGvId
      ? hasExpectedSetScope
        ? observeRankedRead(supabase
            .from("card_prints")
            .select(selectClause)
            .in("set_code", normalizedExpectedSetCodes)
            .eq("gv_id", directGvId)
            .limit(1), signal)
        : observeRankedRead(supabase
            .from("card_prints")
            .select(selectClause)
            .eq("gv_id", directGvId)
            .limit(1), signal)
      : Promise.resolve({ data: [] as CardPrintLookupRow[], error: null }),
    hasExpectedSetScope
      ? observeRankedRead(supabase
          .from("v_card_prints_discovery_v1")
          .select(selectClause)
          .in("set_code", normalizedExpectedSetCodes)
          .limit(250), signal)
      : Promise.resolve({ data: [] as CardPrintLookupRow[], error: null }),
    fetchIntentScopedRows(query, selectClause, signal).then((data) => ({
      data,
      error: null,
    })),
    fetchNameFamilyRows(query, selectClause, signal).then((data) => ({
      data,
      error: null,
    })),
  ]);

  signal?.throwIfAborted();
  const lookupError =
    lookupById.error ??
    lookupByPrintIdentityGvId.error ??
    lookupByTcgdex.error ??
    directLookup.error ??
    expectedSetRows.error;
  if (lookupError) {
    throw new Error(lookupError.message);
  }

  const parentRowsById = new Map<string, CardPrintLookupRow>();
  for (const row of [
    ...((directLookup.data ?? []) as CardPrintLookupRow[]),
    ...((lookupById.data ?? []) as CardPrintLookupRow[]),
    ...((lookupByPrintIdentityGvId.data ?? []) as CardPrintLookupRow[]),
    ...((lookupByTcgdex.data ?? []) as CardPrintLookupRow[]),
    ...((expectedSetRows.data ?? []) as CardPrintLookupRow[]),
    ...((intentScopedRows.data ?? []) as CardPrintLookupRow[]),
    ...((nameFamilyRows.data ?? []) as CardPrintLookupRow[]),
  ]) {
    parentRowsById.set(row.id, row);
  }

  const deduped = new Map<string, CardPrintLookupRow>();
  for (const doc of printIdentityRows) {
    if (!doc.parent_gv_id) {
      continue;
    }

    const parentRow = [...parentRowsById.values()].find((row) => row.gv_id === doc.parent_gv_id);
    if (!parentRow) {
      continue;
    }

    const key = doc.printing_gv_id
      ? `${doc.parent_gv_id}:${doc.printing_gv_id}`
      : doc.parent_gv_id;
    deduped.set(key, applyPrintIdentityContext(parentRow, doc));
  }

  for (const [key, row] of deduped.entries()) {
    if (
      row.gv_id &&
      row.search_object_type !== "child_printing" &&
      hasCandidateForGvId(
        [...deduped.values()].filter(
          (candidate) => candidate.search_object_type === "child_printing",
        ),
        row.gv_id,
      )
    ) {
      deduped.delete(key);
    }
  }

  for (const row of parentRowsById.values()) {
    if (!deduped.has(row.id) && !hasCandidateForGvId(deduped.values(), row.gv_id)) {
      deduped.set(row.id, row);
    }
  }

  return suppressParentOnlyRowsWhenChildMatchExists([...deduped.values()]);
}

async function fetchCardRowsBySetCode(setCode: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rows: CardPrintLookupRow[] = [];

  for (let offset = 0; ; offset += SET_FETCH_PAGE_SIZE) {
    signal?.throwIfAborted();
    const request = supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .eq("set_code", setCode)
      .order("id", { ascending: true })
      .range(offset, offset + SET_FETCH_PAGE_SIZE - 1);
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    signal?.throwIfAborted();

    if (error) {
      throw new Error(error.message);
    }

    const page = (data ?? []) as CardPrintLookupRow[];
    rows.push(...page);
    if (page.length < SET_FETCH_PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

async function fetchCardRowsByStructuredTextQuery(query: ResolverQuery) {
  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();

  if (query.directGvId) {
    const { data, error } = await supabase
      .from("card_prints")
      .select(selectClause)
      .eq("gv_id", query.directGvId)
      .limit(1);

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as unknown as CardPrintLookupRow[]) {
      rowsById.set(row.id, row);
    }
  }

  const tokens = query.significantTextTokens.length > 0
    ? query.significantTextTokens
    : query.textTokens.filter((token) => token.length >= 2 && !GENERIC_TOKENS.has(token));

  if (tokens.length === 0) {
    return [...rowsById.values()];
  }

  let request = supabase
    .from("v_card_prints_discovery_v1")
    .select(selectClause)
    .limit(500);

  for (const token of tokens.slice(0, 3)) {
    request = request.ilike("name", `%${token}%`);
  }

  const { data, error } = await request;
  if (error) {
    throw new Error(error.message);
  }

  for (const row of (data ?? []) as CardPrintLookupRow[]) {
    rowsById.set(row.id, row);
  }

  return [...rowsById.values()];
}

async function fetchCardRowsByIdentityFilter(filterKey: IdentityFilterKey) {
  const normalizedFilter = normalizeIdentityFilterKey(filterKey);
  if (normalizedFilter === "all") {
    return [] as CardPrintLookupRow[];
  }

  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const supabase = await createServerComponentClient();
  const results = new Map<string, CardPrintLookupRow>();

  const variantKey = getVariantKeyForFilter(normalizedFilter);
  if (variantKey) {
    const { data, error } = await supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .eq("variant_key", variantKey)
      .limit(200);
    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as unknown as CardPrintLookupRow[]) {
      results.set(row.id, row);
    }
  }

  if (normalizedFilter === "classic_collection") {
    const { data: ccRows, error: ccError } = await supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .eq("variant_key", "cc")
      .limit(200);
    if (ccError) {
      throw new Error(ccError.message);
    }

    for (const row of (ccRows ?? []) as CardPrintLookupRow[]) {
      results.set(row.id, row);
    }

    const anthologySetCodes = await fetchReprintAnthologySetCodes();
    if (anthologySetCodes.length > 0) {
      const { data: anthologyRows, error: anthologyError } = await supabase
        .from("v_card_prints_discovery_v1")
        .select(selectClause)
        .in("set_code", anthologySetCodes)
        .limit(250);
      if (anthologyError) {
        throw new Error(anthologyError.message);
      }

      for (const row of (anthologyRows ?? []) as CardPrintLookupRow[]) {
        results.set(row.id, row);
      }
    }
  }

  return [...results.values()].filter((row) =>
    matchesIdentityFilter(row, normalizedFilter),
  );
}

async function fetchCardRowsByIllustrator(
  illustrator: string,
  languageScope: PublicLanguageScope = "all",
) {
  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  return await fetchPokemonArtistRows(supabase, selectClause, illustrator, {
    exact: true,
    languageScope,
  }) as unknown as CardPrintLookupRow[];
}

async function fetchSetCodesByReleaseYear(year: number) {
  const supabase = await createServerComponentClient();
  const start = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  const { data, error } = await supabase
    .from("sets")
    .select("code")
    .gte("release_date", start)
    .lt("release_date", end);

  if (error) {
    throw new Error(error.message);
  }

  return uniqueValues(
    ((data ?? []) as Array<{ code?: string | null }>)
      .map((row) => row.code ?? "")
      .filter(Boolean),
  );
}

async function fetchSetCodesByReleaseYearRange(minYear?: number, maxYear?: number) {
  const startYear = typeof minYear === "number" ? minYear : 1999;
  const endYear = typeof maxYear === "number" ? maxYear : new Date().getFullYear() + 1;
  const supabase = await createServerComponentClient();
  const { data, error } = await supabase
    .from("sets")
    .select("code")
    .gte("release_date", `${startYear}-01-01`)
    .lt("release_date", `${endYear + 1}-01-01`);

  if (error) {
    throw new Error(error.message);
  }

  return uniqueValues(
    ((data ?? []) as Array<{ code?: string | null }>)
      .map((row) => row.code ?? "")
      .filter(Boolean),
  );
}

async function fetchCardRowsByReleaseYear(year: number) {
  const supabase = await createServerComponentClient();
  const setCodes = await fetchSetCodesByReleaseYear(year);
  if (setCodes.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const { data, error } = await supabase
    .from("v_card_prints_discovery_v1")
    .select(selectClause)
    .in("set_code", setCodes)
    .limit(250);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as CardPrintLookupRow[];
}

async function fetchCardRowsByReleaseYearRange(minYear?: number, maxYear?: number) {
  const supabase = await createServerComponentClient();
  const setCodes = await fetchSetCodesByReleaseYearRange(minYear, maxYear);
  if (setCodes.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const { data, error } = await supabase
    .from("v_card_prints_discovery_v1")
    .select(selectClause)
    .in("set_code", setCodes)
    .limit(300);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as CardPrintLookupRow[];
}

async function fetchCardRowsByIds(cardPrintIds: string[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  const ids = uniqueValues(cardPrintIds.map((id) => id.trim()).filter(Boolean));
  if (ids.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,printed_total,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();

  for (const idChunk of chunkArray(ids, 200)) {
    signal?.throwIfAborted();
    const request = supabase
      .from("card_prints")
      .select(selectClause)
      .in("id", idChunk);
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    signal?.throwIfAborted();

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as CardPrintLookupRow[]) {
      rowsById.set(row.id, row);
    }
  }

  return [...rowsById.values()];
}

function chunkArray<T>(values: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

function getSmartStampSearchTokens(stampLabels: string[]) {
  return uniqueValues(
    stampLabels.flatMap((label) =>
      normalizeTextForMatch(label)
        .split(" ")
        .filter(
          (token) =>
            (token.length >= 3 || token === "e3") &&
            token !== "stamp" &&
            token !== "stamped" &&
            token !== "workshop",
        ),
    ),
  );
}

function getExplicitEditionModifiers(stampLabels: string[]) {
  const normalizedLabels = stampLabels.map((label) => normalizeTextForMatch(label));
  const modifiers: string[] = [];
  if (normalizedLabels.some((label) => label.includes("first edition"))) {
    modifiers.push("edition:first_edition");
  }
  if (normalizedLabels.includes("unlimited")) {
    modifiers.push("edition:unlimited");
  }
  return modifiers;
}

async function fetchExplicitEditionParentRows(stampLabels: string[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  const modifiers = getExplicitEditionModifiers(stampLabels);
  if (modifiers.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const request = supabase
    .from("card_prints")
    .select(selectClause)
    .in("printed_identity_modifier", modifiers)
    .limit(EXPLICIT_EDITION_DISCOVERY_LIMIT);
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  signal?.throwIfAborted();

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as CardPrintLookupRow[];
}

function mergeCardPrintLookupRows(...groups: CardPrintLookupRow[][]) {
  const rowsById = new Map<string, CardPrintLookupRow>();
  for (const row of groups.flat()) {
    rowsById.set(row.id, row);
  }
  return [...rowsById.values()];
}

function hasSmartLabel(stampLabels: string[], phrase: string) {
  const normalizedPhrase = normalizeTextForMatch(phrase);
  return stampLabels.some((label) =>
    normalizeTextForMatch(label).includes(normalizedPhrase),
  );
}

function getSpecialSetCodesForSmartLabels(stampLabels: string[]) {
  const setCodes: string[] = [];
  if (hasSmartLabel(stampLabels, "first partner")) {
    setCodes.push("mep");
  }
  if (hasSmartLabel(stampLabels, "poke card creator")) {
    setCodes.push("ex5.5");
  }
  return uniqueValues(setCodes);
}

function rowMatchesSmartStampLabels(row: CardPrintLookupRow, stampLabels?: string[]) {
  const labels = stampLabels ?? [];
  if (labels.length === 0) {
    return true;
  }

  const searchableIdentity = normalizeTextForMatch(
    [
      row.variant_key,
      row.printed_identity_modifier,
      ...(Array.isArray(row.variants) ? row.variants : []),
    ]
      .filter(Boolean)
      .join(" "),
  );

  return labels.every((label) => {
    if (getSpecialSetCodesForSmartLabels([label]).includes(normalizeSetCode(row.set_code))) return true;
    const tokens = getSmartStampSearchTokens([label]);
    return tokens.length > 0 && tokens.every((token) => searchableIdentity.includes(token));
  });
}

function applySmartStampParentFilter(rows: CardPrintLookupRow[], stampLabels?: string[]) {
  if ((stampLabels ?? []).length === 0) {
    return rows;
  }

  return rows.filter((row) => rowMatchesSmartStampLabels(row, stampLabels));
}

function normalizeFinishKeys(finishKeys?: string[]) {
  return uniqueValues(
    (finishKeys ?? [])
      .map((key) => key.trim().toLowerCase())
      .filter(Boolean),
  );
}

function getSmartDiscoveryTextTokens(textQuery?: string) {
  return uniqueValues(
    (normalizeCombinedText(textQuery).match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((token) => token.length >= 1 && !GENERIC_TOKENS.has(token)),
  );
}

function normalizeCombinedText(value?: string | null) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function rowMatchesSmartDiscoveryText(
  row: Partial<CardPrintLookupRow> & { set_name?: string | null },
  textQuery?: string,
) {
  const fraction = textQuery?.match(/\b(\d+)\/(\d+)\b/);
  if (fraction) {
    if (Number((row.number ?? "").split("/")[0]) !== Number(fraction[1]) ||
        row.printed_total !== Number(fraction[2])) return false;
  }
  let remainingText = (fraction ? textQuery?.replace(fraction[0], " ") : textQuery) ?? "";
  const collectorFilters = readCollectorCardQueryFilters(remainingText, row.gv_id?.startsWith("GV-PK-") === true);
  const rarity = normalizeCombinedText(row.rarity);
  for (const filter of collectorFilters) {
    if (filter.kind === "rarity") {
      // IR and SIR are distinct categories; Common cannot match Uncommon.
      const exactCategory = ["common", "uncommon", "illustration rare", "special illustration rare"].includes(filter.value);
      if (exactCategory ? rarity !== filter.value : !filter.value.split(" ").every((word) => rarity.split(" ").includes(word))) return false;
    } else {
      // Artwork must be explicit catalog metadata, never inferred from rarity,
      // the card's name, price, or shared gameplay membership.
      const artwork = normalizeTextForMatch([row.rarity, row.variant_key, row.printed_identity_modifier, row.display_discriminator].filter(Boolean).join(" "));
      if (!/(?:^| )full art(?: |$)/.test(artwork) && !hasVerifiedCatalogFullArt(row)) return false;
    }
  }
  remainingText = removeCollectorCardQueryFilters(remainingText, collectorFilters);
  const tokens = getSmartDiscoveryTextTokens(remainingText);
  if (tokens.length === 0) {
    return true;
  }

  const haystack = normalizeCombinedText(
    [
      row.name,
      row.number,
      row.set_name,
      row.gv_id,
      row.set_code,
      row.printed_set_abbrev,
      row.rarity,
      row.artist,
      row.variant_key,
      row.printed_identity_modifier,
      row.printing_gv_id,
      row.finish_key,
      row.finish_label,
      row.display_discriminator,
    ]
      .filter(Boolean)
      .join(" "),
  );

  return tokens.every((token) => {
    if (/^\d+$/.test(token)) {
      const printedNumber = (row.number ?? "").split("/")[0].replace(/^0+(?=\d)/, "");
      return printedNumber === token.replace(/^0+(?=\d)/, "");
    }
    if (["common", "uncommon", "rare"].includes(token) &&
        !(token === "rare" && /\brare\s+candy\b/i.test(textQuery ?? ""))) {
      return normalizeTextForMatch(row.rarity).split(" ").includes(token);
    }
    return haystack.includes(token);
  });
}

function rowMatchesLanguageScope(
  row: { gv_id?: string | null },
  languageScope: PublicLanguageScope = "all",
) {
  return matchesPublicLanguageScope(row, languageScope);
}

function applyLanguageScopeRows<T extends { gv_id?: string | null }>(
  rows: T[],
  languageScope: PublicLanguageScope = "all",
) {
  if (languageScope === "all") {
    return rows;
  }

  return rows.filter((row) => rowMatchesLanguageScope(row, languageScope));
}

function applyLanguageScopeQuery<
  T extends {
    ilike: (column: string, pattern: string) => T;
    not: (column: string, operator: string, value: string) => T;
  },
>(request: T, languageScope: PublicLanguageScope = "all") {
  if (languageScope === "ja") {
    return request.ilike("gv_id", "GV-PK-JPN-%");
  }

  if (languageScope === "en") {
    return request.not("gv_id", "ilike", "GV-PK-JPN-%");
  }

  return request;
}

function getSpeciesSearchTokens(query: ResolverQuery) {
  return uniqueValues(
    (query.significantTextTokens.length > 0
      ? query.significantTextTokens
      : query.textTokens
    )
      .filter((token) => token.length >= 3 && !GENERIC_TOKENS.has(token))
      .slice(0, 2),
  );
}

function sanitizeSpeciesSearchToken(token: string) {
  return token.replace(/[^a-z0-9-]/gi, "").toLowerCase();
}

function buildSpeciesFamilyTokens(row: {
  species_display_name?: string | null;
  display_name?: string | null;
  species_slug?: string | null;
  slug?: string | null;
}) {
  return uniqueValues([
    ...tokenizeNormalizedQuery(row.species_display_name),
    ...tokenizeNormalizedQuery(row.display_name),
    ...tokenizeNormalizedQuery(row.species_slug),
    ...tokenizeNormalizedQuery(row.slug),
  ]);
}

function normalizeNonLatinAlias(value: string | null | undefined) {
  const normalized = (value ?? "").trim().toLowerCase();
  return /[^\u0000-\u007f]/.test(normalized) ? normalized : "";
}

function getPrintedNameEvidenceValues(row: DexSpeciesCardPrintRow) {
  return (row.evidence?.printed_name_species_matches ?? [])
    .filter((match) => match.species_slug === row.species_slug)
    .flatMap((match) => [
      ...(match.evidence_keys ?? []),
      ...(match.evidence_names ?? []),
    ])
    .map(normalizeNonLatinAlias)
    .filter(Boolean);
}

function buildTrustedPrintedNameAliasesBySlug(rows: DexSpeciesCardPrintRow[]) {
  const countsBySlug = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const slug = row.species_slug?.trim().toLowerCase();
    if (!slug) {
      continue;
    }

    const aliasCounts = countsBySlug.get(slug) ?? new Map<string, number>();
    for (const alias of uniqueValues(getPrintedNameEvidenceValues(row))) {
      aliasCounts.set(alias, (aliasCounts.get(alias) ?? 0) + 1);
    }
    countsBySlug.set(slug, aliasCounts);
  }

  const trustedBySlug = new Map<string, Set<string>>();
  for (const [slug, aliasCounts] of countsBySlug.entries()) {
    const trustedAliases = [...aliasCounts.entries()]
      .filter(([, count]) => count >= 3)
      .map(([alias]) => alias);
    if (trustedAliases.length > 0) {
      trustedBySlug.set(slug, new Set(trustedAliases));
    }
  }

  return trustedBySlug;
}

function rowMatchesTrustedPrintedNameAlias(
  row: DexSpeciesCardPrintRow,
  trustedAliasesBySlug: Map<string, Set<string>>,
) {
  const slug = row.species_slug?.trim().toLowerCase();
  if (!slug) {
    return false;
  }

  const trustedAliases = trustedAliasesBySlug.get(slug);
  const explicitAliases = JAPANESE_SPECIES_ALIASES_BY_SLUG.get(slug);
  const aliases = explicitAliases
    ? new Set(explicitAliases.map(normalizeNonLatinAlias).filter(Boolean))
    : trustedAliases;
  if (!aliases || aliases.size === 0) {
    return false;
  }

  const normalizedName = normalizeNonLatinAlias(row.name);
  if (!normalizedName) {
    return false;
  }

  return [...aliases].some((alias) => normalizedName.includes(alias));
}

function isReliableSpeciesSearchMapping(
  row: DexSpeciesCardPrintRow,
  query: ResolverQuery,
  trustedAliasesBySlug: Map<string, Set<string>>,
) {
  const scopedTokens = getSpeciesSearchTokens(query);
  const rowNameTokens = tokenizeNormalizedQuery(row.name);
  if (
    scopedTokens.some((token) =>
      bestTokenSimilarity(token, rowNameTokens) >= 0.88,
    )
  ) {
    return true;
  }

  return rowMatchesTrustedPrintedNameAlias(row, trustedAliasesBySlug);
}

async function fetchSpeciesFamilyRows(
  query: ResolverQuery,
  languageScope: PublicLanguageScope,
  selectClause: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const tokens = getSpeciesSearchTokens(query);
  if (tokens.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const speciesBySlug = new Map<string, DexSpeciesSearchRow>();

  for (const token of tokens) {
    signal?.throwIfAborted();
    const safeToken = sanitizeSpeciesSearchToken(token);
    if (!safeToken) {
      continue;
    }

    const request = supabase
      .from("v_grookai_dex_species_v1")
      .select("species_id,display_name,slug")
      .eq("active", true)
      .or(`display_name.ilike.${safeToken}%,slug.ilike.${safeToken}%`)
      .limit(8);
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    signal?.throwIfAborted();

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as DexSpeciesSearchRow[]) {
      const slug = row.slug?.trim().toLowerCase();
      if (slug) {
        speciesBySlug.set(slug, row);
      }
    }
  }

  if (speciesBySlug.size === 0) {
    return [] as CardPrintLookupRow[];
  }

  let mappingRequest = supabase
    .from("v_grookai_dex_card_prints_v1")
    .select("card_print_id,gv_id,name,species_slug,species_display_name,source,evidence")
    .in("species_slug", [...speciesBySlug.keys()])
    .eq("mapping_active", true)
    .eq("counts_for_completion", true)
    .in("role", [
      "primary",
      "tag_team",
      "multi_subject",
      "trainer_owned",
      "form_subject",
      "manual_override",
    ])
    .limit(SPECIES_FAMILY_SEARCH_LIMIT);

  mappingRequest = applyLanguageScopeQuery(mappingRequest, languageScope);
  signal?.throwIfAborted();
  const { data: mappingRows, error: mappingError } = await (signal ? mappingRequest.abortSignal(signal) : mappingRequest);
  signal?.throwIfAborted();
  if (mappingError) {
    throw new Error(mappingError.message);
  }

  const mappedRows = (mappingRows ?? []) as DexSpeciesCardPrintRow[];
  const trustedAliasesBySlug = buildTrustedPrintedNameAliasesBySlug(mappedRows);
  const familyTokensByCardPrintId = new Map<string, string[]>();
  const printedNameMatchByCardPrintId = new Map<string, boolean>();
  for (const row of mappedRows) {
    const printedNameMatch = rowMatchesTrustedPrintedNameAlias(
      row,
      trustedAliasesBySlug,
    );
    if (!isReliableSpeciesSearchMapping(row, query, trustedAliasesBySlug)) {
      continue;
    }

    const cardPrintId = row.card_print_id?.trim();
    const slug = row.species_slug?.trim().toLowerCase();
    if (!cardPrintId || !slug) {
      continue;
    }

    const familyTokens = uniqueValues([
      ...(familyTokensByCardPrintId.get(cardPrintId) ?? []),
      ...buildSpeciesFamilyTokens(row),
      ...buildSpeciesFamilyTokens(speciesBySlug.get(slug) ?? row),
    ]);
    familyTokensByCardPrintId.set(cardPrintId, familyTokens);
    if (printedNameMatch) {
      printedNameMatchByCardPrintId.set(cardPrintId, true);
    }
  }

  const cardPrintIds = [...familyTokensByCardPrintId.keys()];
  if (cardPrintIds.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const rowsById = new Map<string, CardPrintLookupRow>();
  for (const idChunk of chunkArray(cardPrintIds, 200)) {
    signal?.throwIfAborted();
    const request = supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .in("id", idChunk);
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    signal?.throwIfAborted();

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as unknown as CardPrintLookupRow[]) {
      const familyTokens = familyTokensByCardPrintId.get(row.id) ?? [];
      rowsById.set(row.id, {
        ...row,
        search_family_tokens: familyTokens,
        search_family_slug: null,
        search_family_printed_name_match:
          printedNameMatchByCardPrintId.get(row.id) ?? false,
      });
    }
  }

  return applyLanguageScopeRows([...rowsById.values()], languageScope);
}

function buildStructuredFastSearchOrExpression(token: string) {
  const safeToken = token.replace(/[^a-z0-9-]/gi, "");
  if (!safeToken) {
    return null;
  }

  const normalizedLower = safeToken.toLowerCase();
  const normalizedUpper = safeToken.toUpperCase();
  const expressions = new Set<string>();
  expressions.add(`gv_id.ilike.${safeToken}%`);
  expressions.add(`set_code.eq.${normalizedLower}`);
  expressions.add(`printed_set_abbrev.ilike.${safeToken}%`);

  if (/^[a-z]*\d+[a-z0-9-]*$/i.test(safeToken)) {
    expressions.add(`number.eq.${normalizedUpper}`);
    const digits = safeToken.replace(/\D/g, "");
    if (digits) {
      expressions.add(`number.eq.${digits}`);
      expressions.add(`number.eq.${digits.padStart(3, "0")}`);
    }
  }

  return Array.from(expressions).join(",");
}

function cleanFastSearchToken(token: string) {
  return token.replace(/[^a-z0-9-]/gi, "");
}

async function fetchLanguageScopedTextRows(
  query: ResolverQuery,
  languageScope: PublicLanguageScope,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const tokens = (query.significantTextTokens.length > 0
    ? query.significantTextTokens
    : query.textTokens
  )
    .filter((token) => token.length >= 2 && !GENERIC_TOKENS.has(token))
    .slice(0, 4);

  if (
    tokens.length === 0 &&
    !query.directGvId &&
    query.expectedSetCodes.length === 0
  ) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();

  if (query.directGvId) {
    const directRequest = applyLanguageScopeQuery(
      supabase
        .from("card_prints")
        .select(selectClause)
        .eq("gv_id", query.directGvId)
        .limit(1),
      languageScope,
    );
    const { data, error } = await (signal ? directRequest.abortSignal(signal) : directRequest);
    signal?.throwIfAborted();
    if (error) {
      throw new Error(error.message);
    }
    for (const row of (data ?? []) as CardPrintLookupRow[]) {
      rowsById.set(row.id, row);
    }

    if (rowsById.size > 0) {
      return applyLanguageScopeRows([...rowsById.values()], languageScope);
    }
  }

  if (query.expectedSetCodes.length > 0) {
    const setRows = (
      await Promise.all(
        normalizeExpectedSetCodes(query.expectedSetCodes).map((setCode) =>
          fetchCardRowsBySetCode(setCode, signal),
        ),
      )
    ).flat();
    signal?.throwIfAborted();

    const languageScopedSetRows = applyLanguageScopeRows(setRows, languageScope);
    if (tokens.length === 0) {
      return languageScopedSetRows;
    }

    for (const row of languageScopedSetRows) {
      if (rowMatchesScopedTextTokens(row, query)) {
        rowsById.set(row.id, row);
      }
    }
  }

  const runTokenRequest = async (token: string, mode: "name" | "broad") => {
    signal?.throwIfAborted();
    const safeToken = cleanFastSearchToken(token);
    if (!safeToken) {
      return [] as CardPrintLookupRow[];
    }

    const baseRequest = supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .limit(languageScope === "ja" ? 96 : 80);
    const scopedRequest = applyLanguageScopeQuery(baseRequest, languageScope);
    const request =
      mode === "name"
        ? scopedRequest.ilike("name", `%${safeToken}%`)
        : scopedRequest.or(
            buildStructuredFastSearchOrExpression(safeToken) ??
              `gv_id.ilike.${safeToken}%`,
          );
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    signal?.throwIfAborted();
    if (error) {
      throw new Error(error.message);
    }

    return (data ?? []) as CardPrintLookupRow[];
  };

  const tokenResults = await Promise.all(
    tokens.map(async (token) => {
      const safeToken = cleanFastSearchToken(token);
      if (!safeToken) {
        return [] as CardPrintLookupRow[];
      }

      const nameRows = await runTokenRequest(safeToken, "name");
      return nameRows.length > 0 ? nameRows : runTokenRequest(safeToken, "broad");
    }),
  );
  signal?.throwIfAborted();

  for (const candidateRows of tokenResults) {
    for (const row of candidateRows) {
      if (rowMatchesScopedTextTokens(row, query)) {
        rowsById.set(row.id, row);
      }
    }
  }

  const speciesFamilyRows = await fetchSpeciesFamilyRows(
    query,
    languageScope,
    selectClause,
    signal,
  );
  signal?.throwIfAborted();
  for (const row of speciesFamilyRows) {
    if (rowMatchesScopedTextTokens(row, query)) {
      rowsById.set(row.id, row);
    }
  }

  return applyLanguageScopeRows([...rowsById.values()], languageScope);
}

export async function getExploreRowsForArtistSearch(
  artist: string,
  options: SmartFilterDiscoveryOptions & { exactArtist: boolean; artistNames?: string[] },
): Promise<ExploreRow[]> {
  options.signal?.throwIfAborted();
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  const supabase = await createServerComponentClient();
  const parentRows = await fetchPokemonArtistRows(
    supabase,
    "id,gv_id,name,number,printed_total,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants",
    artist,
    { exact: options.exactArtist, names: options.artistNames, languageScope: options.languageScope, complete: true, signal: options.signal },
  ) as unknown as CardPrintLookupRow[];
  options.signal?.throwIfAborted();
  return enrichCompleteSearchParents(parentRows, options, supabase);
}

export async function getExploreRowsForCombinedSearch(
  options: SmartFilterDiscoveryOptions & { gameScope?: PublicGameScope },
): Promise<ExploreRow[]> {
  options.signal?.throwIfAborted();
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  const supabase = await createServerComponentClient();
  const gameScope = options.gameScope ?? "pokemon";
  if (options.cameoSubject) {
    if (gameScope !== "pokemon") return [];
    const gvIds = await fetchConfirmedCameoGvIds(supabase, options.cameoSubject, options.signal);
    const parents: CardPrintLookupRow[] = [];
    for (const ids of chunkArray(gvIds, 200)) {
      options.signal?.throwIfAborted();
      const request = supabase.from("v_card_prints_discovery_v1")
        .select("id,gv_id,name,number,printed_total,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants")
        .in("gv_id", ids);
      const { data, error } = await (options.signal ? request.abortSignal(options.signal) : request);
      options.signal?.throwIfAborted();
      if (error) throw new Error(error.message);
      parents.push(...(data ?? []) as unknown as CardPrintLookupRow[]);
    }
    const artists = (options.cameoArtistNames ?? []).map(normalizeTextForMatch);
    const artistScoped = artists.length
      ? parents.filter((row) => artists.includes(normalizeTextForMatch(row.artist)))
      : parents;
    return enrichCompleteSearchParents(artistScoped, options, supabase);
  }
  const explicitEditionRowsPromise = gameScope === "pokemon"
    ? fetchExplicitEditionParentRows(options.stampLabels ?? [], options.signal)
    : Promise.resolve([] as CardPrintLookupRow[]);
  // The name read can abort first; retain the edition error for the normal
  // await while ensuring its speculative rejection is always observed.
  void explicitEditionRowsPromise.catch(() => {});
  const namePagesStarted = Date.now();
  const namedRows = await fetchCompleteNamedCardRows(supabase, { ...options, gameScope });
  if (options.searchTimings) options.searchTimings.name_pages = Date.now() - namePagesStarted;
  const explicitEditionRows = await explicitEditionRowsPromise;
  options.signal?.throwIfAborted();
  if (namedRows !== null) {
    // V4 enforces the same visibility predicates as card_prints SELECT and
    // already returns these parent fields. It omits printed_total, so fraction
    // searches still hydrate the exact card denominator (including anthologies).
    const fields = ["id", "gv_id", "name", "number", "rarity", "artist", "image_url", "image_alt_url",
      "image_source", "image_path", "representative_image_url", "image_status", "image_note", "set_code",
      "printed_set_abbrev", "external_ids", "variant_key", "printed_identity_modifier", "variants"];
    const completeParents = namedRows.every((row): row is CardPrintLookupRow =>
      fields.every((field) => Object.hasOwn(row, field)));
    const parentReadStarted = Date.now();
    const parents = completeParents && !/\b\d+\/\d+\b/.test(options.textQuery ?? "")
      ? namedRows
      : await fetchCardRowsByIds(namedRows.map((row) => row.id), options.signal);
    options.signal?.throwIfAborted();
    if (options.searchTimings) options.searchTimings.parent_read = Date.now() - parentReadStarted;
    return enrichCompleteSearchParents(
      mergeCardPrintLookupRows(parents, explicitEditionRows),
      options,
      supabase,
    );
  }
  const parents: CardPrintLookupRow[] = [];
  const printYearMin = options.exactReleaseYear ?? options.releaseYearMin;
  const printYearMax = options.exactReleaseYear ?? options.releaseYearMax;
  if (gameScope === "mtg" && (printYearMin !== undefined || printYearMax !== undefined)) {
    const datedParents = await fetchMtgPrintDateCandidates(supabase,
      "id,gv_id,name,number,printed_total,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants",
      { minYear: printYearMin, maxYear: printYearMax,
        setCodes: options.exactSetCode ? [options.exactSetCode] : options.exactSetCodes });
    return enrichCompleteSearchParents(datedParents as CardPrintLookupRow[], options, supabase);
  }
  const tokens = getSmartDiscoveryTextTokens(options.textQuery);
  const firstToken = tokens.find((token) => !/^\d+$/.test(token));
  const stampCandidateFilter = !firstToken ? governedStampCandidateFilter(options.stampLabels) : null;
  // Set names are part of the searchable text too. If the narrowing token
  // occurs in a set name, keep its parents eligible regardless of card name.
  const matchingSets: string[] = [];
  if (firstToken) {
    for (let offset = 0; ; offset += 500) {
      options.signal?.throwIfAborted();
      const setRequest = supabase.from("sets").select("code")
        .eq("game", gameScope).ilike("name", `%${firstToken.replace(/[\\%_]/g, "\\$&")}%`)
        .order("id").range(offset, offset + 499);
      const { data, error } = await (options.signal ? setRequest.abortSignal(options.signal) : setRequest);
      options.signal?.throwIfAborted();
      if (error) throw new Error(error.message);
      matchingSets.push(...(data ?? []).map((set) => set.code));
      if ((data ?? []).length < 500) break;
    }
  }
  let afterId: string | undefined;
  for (;;) {
    options.signal?.throwIfAborted();
    let request = supabase.from("v_card_prints_discovery_v1")
      .select("id,gv_id,name,number,printed_total,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants")
      .like("gv_id", gameScope === "pokemon" ? "GV-PK-%" : gameScope === "mtg" ? "GV-MTG-%" : "GV-OP-%")
      .order("id", { ascending: true }).limit(500);
    if (afterId) request = request.gt("id", afterId);
    if (options.exactSetCode) request = request.eq("set_code", options.exactSetCode);
    else if (options.exactSetCodes?.length) request = request.in("set_code", options.exactSetCodes);
    if (options.languageScope === "ja") request = request.like("gv_id", "GV-PK-JPN-%");
    if (options.languageScope === "en") request = request.not("gv_id", "like", "GV-PK-JPN-%");
    if (stampCandidateFilter) request = request.or(stampCandidateFilter);
    if (firstToken && matchingSets.length <= 80) {
      // Candidate narrowing only. AND semantics, exact numbers and finishes are
      // applied below to the complete candidate set, before response paging.
      const literal = firstToken.replace(/[\\%_]/g, "\\$&").replace(/["(),.]/g, "");
      const alternatives = ["name", "rarity", "set_code", "artist", "variant_key", "printed_identity_modifier", "gv_id", "number", "printed_set_abbrev"]
        .map((field) => `${field}.ilike.%${literal}%`);
      if (matchingSets.length) alternatives.push(`set_code.in.(${matchingSets.map((code) => `"${code.replace(/["\\]/g, "\\$&")}"`).join(",")})`);
      request = request.or(alternatives.join(","));
    }
    const { data, error } = await (options.signal ? request.abortSignal(options.signal) : request);
    options.signal?.throwIfAborted();
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as CardPrintLookupRow[];
    parents.push(...page);
    if (page.length < 500) break;
    const nextId = page.at(-1)?.id;
    if (!nextId || nextId === afterId) throw new Error("Combined search could not advance to the next catalog page");
    afterId = nextId;
  }
  options.signal?.throwIfAborted();
  return enrichCompleteSearchParents(
    mergeCardPrintLookupRows(parents, explicitEditionRows),
    options,
    supabase,
  );
}

async function enrichCompleteSearchParents(
  parentRows: CardPrintLookupRow[],
  options: SmartFilterDiscoveryOptions,
  supabase: Awaited<ReturnType<typeof createServerComponentClient>>,
): Promise<ExploreRow[]> {
  options.signal?.throwIfAborted();
  if (parentRows.length === 0) return [];
  if (options.gameScope === "mtg") {
    parentRows = await withMtgPrintReleaseDates(supabase, parentRows);
  }
  options.signal?.throwIfAborted();
  const metadata = await fetchPublicSetMetadata(uniqueValues(
    parentRows.map((row) => row.set_code ?? "").filter(Boolean),
  ), options.searchSets);
  options.signal?.throwIfAborted();
  const parentsWithSetMetadata = parentRows.map((row) => {
    const set = metadata.get(row.set_code ?? "");
    return { ...row, set_name: set?.set_name,
      printed_total: row.printed_total ?? (set?.identity_model === "reprint_anthology" ? undefined : set?.printed_total) };
  });
  const scopedParents = await filterSmartDiscoveryRowsByScope(
    applySmartStampParentFilter(parentsWithSetMetadata.filter((row) => {
      const year = row.release_date_scope === "individual_print"
        ? row.release_year ?? Number.NaN
        : Number(metadata.get(row.set_code ?? "")?.release_date?.slice(0, 4));
      const min = options.exactReleaseYear ?? options.releaseYearMin;
      const max = options.exactReleaseYear ?? options.releaseYearMax;
      return (min === undefined || year >= min) && (max === undefined || year <= max);
    }), options.stampLabels),
    { ...options, exactReleaseYear: undefined, releaseYearMin: undefined, releaseYearMax: undefined },
  );
  options.signal?.throwIfAborted();
  if (scopedParents.length === 0) return [];
  const requireChildren = normalizeFinishKeys(options.finishKeys).length > 0 ||
    Boolean(options.imageState && options.imageState !== "any");
  const candidates = requireChildren
    ? await fetchSmartDiscoveryChildRows(options, scopedParents, true)
    : scopedParents;
  options.signal?.throwIfAborted();
  const query = await buildResolverQuery(normalizeQuery(options.textQuery ?? ""));
  options.signal?.throwIfAborted();
  const valueSort = options.sortMode === "value_high" || options.sortMode === "value_low";
  // Value sorts retain their existing completeness guard. Ordinary artist
  // browsing must never be trimmed to the relevance candidate budget.
  if (valueSort) limitRowsBeforeEnrichment(candidates, query, options.sortMode);
  const pricing = options.includePricing
    ? await getPublicPricingByCardIds(supabase, candidates.map((row) => row.id), { requireComplete: valueSort })
    : new Map<string, PublicPricingRecord>();
  options.signal?.throwIfAborted();
  const rows = await buildExploreRows(candidates, new Map(), metadata, pricing, {
    skipChildDisplayImageFallbacks: candidates.length > 24 && !valueSort,
  });
  options.signal?.throwIfAborted();
  return sortRows(rows, query, options.sortMode);
}

async function fetchCollectorScopedTextRows(
  query: ResolverQuery,
  languageScope: PublicLanguageScope,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const collectorCandidates = new Set(
    query.numberTokens.map((token) => normalizeCollectorToken(token)).filter(Boolean),
  );
  for (const token of collectorCandidates) {
    if (/^\d+$/.test(token)) {
      collectorCandidates.add(token.padStart(3, "0"));
    }
  }
  for (const fraction of query.fractionTokens) {
    const match = fraction.match(/^([A-Z]*\d+[A-Z]?)\/([A-Z]*\d+[A-Z]?)$/i);
    if (!match) continue;
    const printedNumber = normalizeCollectorToken(match[1]);
    const printedTotal = match[2].trim().toUpperCase();
    collectorCandidates.add(printedNumber);
    collectorCandidates.add(`${printedNumber}/${printedTotal}`);
    if (/^\d+$/.test(printedNumber)) {
      const paddedNumber = printedNumber.padStart(3, "0");
      collectorCandidates.add(paddedNumber);
      collectorCandidates.add(`${paddedNumber}/${printedTotal}`);
    }
  }
  const collectorTokens = [...collectorCandidates];
  if (collectorTokens.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const nameTokens = (
    query.significantTextTokens.length > 0
      ? query.significantTextTokens
      : query.textTokens
  )
    .map(cleanFastSearchToken)
    .filter((token) => token.length >= 2 && !GENERIC_TOKENS.has(token))
    .slice(0, 3);
  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,number_plain,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();

  const requests = ["number", "number_plain"].flatMap((field) =>
    collectorTokens.map(async (collectorToken) => {
      signal?.throwIfAborted();
      let scopedRequest = applyLanguageScopeQuery(
        supabase.from("card_prints").select(selectClause),
        languageScope,
      );
      // Push known collector-family constraints down before case-insensitive
      // number/name matching; a global scan can exhaust the database budget.
      if (query.expectedSetCodes.length > 0) {
        scopedRequest = scopedRequest.in("set_code", query.expectedSetCodes);
      }
      let request = /^\d+$/.test(collectorToken)
        ? scopedRequest.eq(field, collectorToken)
        : scopedRequest.ilike(field, collectorToken.replace(/[\\%_]/g, "\\$&"));
      for (const nameToken of nameTokens) {
        request = request.ilike("name", `%${nameToken}%`);
      }

      const limitedRequest = request.limit(SEARCH_LIMIT);
      const { data, error } = await (signal ? limitedRequest.abortSignal(signal) : limitedRequest);
      signal?.throwIfAborted();
      if (error) {
        throw new Error(error.message);
      }
      return (data ?? []) as CardPrintLookupRow[];
    }),
  );
  for (const candidateRows of await Promise.all(requests)) {
    signal?.throwIfAborted();
    for (const row of candidateRows) {
      if (rowMatchesScopedTextTokens(row, query)) {
        rowsById.set(row.id, row);
      }
    }
  }

  return [...rowsById.values()];
}

export async function getExploreRowsForLanguageScopedTextSearch(
  rawQuery: string,
  languageScope: PublicLanguageScope,
  sortMode: SortMode,
  includePricing = false,
  signal?: AbortSignal,
): Promise<ExploreRow[]> {
  signal?.throwIfAborted();
  const packet = normalizeQuery(rawQuery);
  const query = await buildResolverQuery(packet);
  signal?.throwIfAborted();
  const originalQueryTokens = new Set(
    packet.normalizedTokens.map((token) => normalizeTextForMatch(token)),
  );
  const canonicalNicknameTokens = query.textTokens.filter(
    (token) => !originalQueryTokens.has(normalizeTextForMatch(token)),
  );
  const canonicalNicknameSource =
    canonicalNicknameTokens.length === 1
      ? query.textTokens.find(
          (token) =>
            originalQueryTokens.has(normalizeTextForMatch(token)) &&
            (NAME_SHORTHANDS[normalizeTextForMatch(token)] ?? []).includes(
              canonicalNicknameTokens[0],
            ),
        )
      : undefined;
  const boundedTextTokens =
    canonicalNicknameSource
      ? query.textTokens.filter((token) => token !== canonicalNicknameSource)
      : query.textTokens;
  const canUseBoundedSetSearch =
    query.expectedSetCodes.length === 1 &&
    sortMode === "relevance" &&
    boundedTextTokens.length <= 1 &&
    query.variantCues.length === 0 &&
    query.rarityIntent.length === 0 &&
    query.traitIntent.length === 0;
  const boundedSetCode = canUseBoundedSetSearch
    ? query.expectedSetCodes[0]
    : "";
  const boundedNumberTokens = query.numberTokens.filter(
    (token) => !query.setTokens.includes(normalizeTextForMatch(token)),
  );
  const boundedQuery = boundedSetCode
    ? [...boundedTextTokens, ...boundedNumberTokens].join(" ").trim()
    : rawQuery;
  const artistQuery = isKnownArtistQuery(rawQuery);
  const useCompletePokemonPath =
    artistQuery ||
    Boolean(query.directGvId) ||
    query.numberTokens.length > 0 ||
    query.fractionTokens.length > 0 ||
    (query.expectedSetCodes.length > 0 && !canUseBoundedSetSearch) ||
    sortMode === "value_high" ||
    sortMode === "value_low";
  if (useCompletePokemonPath) {
    assertValueSortPricingEnabled(sortMode, includePricing);
    const exactRows = artistQuery
      ? await fetchPokemonArtistRows(
          await createServerComponentClient(),
          "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants",
          rawQuery,
          { languageScope, signal },
        ) as unknown as CardPrintLookupRow[]
      : query.numberTokens.length > 0 || query.fractionTokens.length > 0
        ? await fetchCollectorScopedTextRows(query, languageScope, signal)
        : await fetchLanguageScopedTextRows(query, languageScope, signal);
    const enrichmentRows = limitRowsBeforeEnrichment(exactRows, query, sortMode);
    signal?.throwIfAborted();
    const setMetadataByCode = await fetchPublicSetMetadata(
      uniqueValues(enrichmentRows.map((row) => row.set_code ?? "").filter(Boolean)),
    );
    const supabase = await createServerComponentClient();
    signal?.throwIfAborted();
    const valueSort = sortMode === "value_high" || sortMode === "value_low";
    const pricingByCardId = includePricing
      ? await getPublicPricingByCardIds(
          supabase,
          enrichmentRows.map((row) => row.id),
          { requireComplete: valueSort },
        )
      : new Map<string, PublicPricingRecord>();
    const rows = await buildExploreRows(
      enrichmentRows,
      new Map<string, string>(),
      setMetadataByCode,
      pricingByCardId,
      {
        skipChildDisplayImageFallbacks:
          enrichmentRows.length > 24 && !valueSort,
      },
    );

    signal?.throwIfAborted();

    return sortRows(rows, query, sortMode).slice(0, SEARCH_LIMIT);
  }

  return getExploreRowsForGameScopedTextSearch(
    boundedQuery,
    "pokemon",
    sortMode,
    {
      includePricing,
      signal,
      languageScope,
      exactSetCode: boundedSetCode || undefined,
    },
  );
}

export async function getExploreRowsForGameScopedTextSearch(
  rawQuery: string,
  gameScope: PublicGameScope,
  sortMode: SortMode,
  options: Omit<
    SmartFilterDiscoveryOptions,
    "sortMode" | "textQuery"
  > = {},
): Promise<ExploreRow[]> {
  options.signal?.throwIfAborted();
  assertValueSortPricingEnabled(sortMode, options.includePricing ?? false);
  const supabase = await createServerComponentClient();
  options.signal?.throwIfAborted();

  const selectClause =
    "id,gv_id,name,number,number_plain,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const normalizedSetCode = options.exactSetCode?.trim().toLowerCase() ?? "";
  let searchText = rawQuery.trim().replace(/\s+/g, " ");
  let inferredSetCodes = normalizedSetCode ? [normalizedSetCode] : [];
  if (inferredSetCodes.length === 0) {
    const setIntent = resolveGameScopedSetSearchIntent(searchText, gameScope);
    if (setIntent.setCodes.length > 0) {
      inferredSetCodes = setIntent.setCodes;
      searchText = setIntent.remainingQuery.replace(/\bfrom\b\s*$/i, "").trim();
    }
  }
  if (inferredSetCodes.length === 0 && searchText) {
    const [firstToken, ...remainder] = searchText.split(" ");
    const setRequest = supabase
      .from("sets")
      .select("code")
      .eq("game", gameScope)
      .ilike("code", firstToken)
      .limit(2);
    const { data: setRows, error: setError } = await (options.signal ? setRequest.abortSignal(options.signal) : setRequest);
    options.signal?.throwIfAborted();
    if (setError) throw new Error(setError.message);
    if ((setRows ?? []).length === 1) {
      inferredSetCodes = [String(setRows?.[0]?.code ?? "").trim().toLowerCase()];
      searchText = remainder.join(" ").trim();
    }
  }
  const inferredSetCode = inferredSetCodes.length === 1 ? inferredSetCodes[0] : "";

  const normalizeCollectorToken = (value: string) => {
    const normalized =
      value.trim().replace(/^#/, "").split("/", 1)[0]?.trim().toLowerCase() ?? "";
    return /^[a-z0-9★†]+(?:-[a-z0-9★†]+)*$/i.test(normalized) &&
      /[0-9★†]/.test(normalized)
      ? normalized
      : "";
  };
  const searchTokens = searchText.split(/\s+/).filter(Boolean);
  const collectorSourceToken = [...searchTokens]
    .reverse()
    .find((token) => Boolean(normalizeCollectorToken(token)));
  const collectorToken = collectorSourceToken
    ? normalizeCollectorToken(collectorSourceToken)
    : "";
  const nameText = collectorSourceToken
    ? searchTokens.filter((token) => token !== collectorSourceToken).join(" ").trim()
    : searchText;

  const exactIllustrator = options.exactIllustrator?.trim() ?? "";
  const identityFilter = normalizeIdentityFilterKey(options.identityFilter);
  const variantKey = getVariantKeyForFilter(identityFilter);
  const exactReleaseYear = options.exactReleaseYear;
  const releaseYearMin = exactReleaseYear ?? options.releaseYearMin;
  const releaseYearMax = exactReleaseYear ?? options.releaseYearMax;
  const shouldRequireChildScope =
    normalizeFinishKeys(options.finishKeys).length > 0 ||
    Boolean(options.imageState && options.imageState !== "any");
  const valueSortRequested =
    sortMode === "value_high" || sortMode === "value_low";
  const directGvIdSearch = searchText.toUpperCase().startsWith("GV-");
  const canUseBoundedGameRpc =
    !valueSortRequested &&
    !variantKey &&
    identityFilter !== "classic_collection" &&
    (options.stampLabels?.length ?? 0) === 0;

  if (canUseBoundedGameRpc) {
    const expandCandidateWindow =
      Boolean(nameText || collectorToken) &&
      (shouldRequireChildScope ||
        typeof releaseYearMin === "number" ||
        typeof releaseYearMax === "number");
    const maxCandidates = expandCandidateWindow
      ? MAX_STRUCTURED_PARENT_CANDIDATES
      : SEARCH_LIMIT;
    const runBoundedSearch = async (
      queryText: string | null,
      numberText: string | null,
      setCode: string | null,
    ) => {
      const boundedRows: CardPrintLookupRow[] = [];
      for (
        let offset = 0;
        offset < maxCandidates;
        offset += SEARCH_LIMIT
      ) {
        options.signal?.throwIfAborted();
        const request = supabase.rpc("search_game_card_prints_v4", {
          game_code_in: gameScope,
          q: queryText,
          set_code_in: setCode,
          number_in: numberText,
          illustrator_in: exactIllustrator || null,
          language_scope_in:
            gameScope === "pokemon" ? options.languageScope ?? "all" : "all",
          limit_in: SEARCH_LIMIT,
          offset_in: offset,
        });
        const { data, error } = await (options.signal ? request.abortSignal(options.signal) : request);
        options.signal?.throwIfAborted();
        if (error) return { data: [] as CardPrintLookupRow[], error };
        const pageRows = (data ?? []) as CardPrintLookupRow[];
        boundedRows.push(...pageRows);
        if (pageRows.length < SEARCH_LIMIT) break;
      }
      return { data: boundedRows, error: null };
    };
    const boundedSetCodes = inferredSetCodes.length > 0 ? inferredSetCodes : [null];
    const initialSearches = await Promise.all(boundedSetCodes.map((setCode) =>
      runBoundedSearch(nameText || null, collectorToken || null, setCode)));
    options.signal?.throwIfAborted();
    const initialError = initialSearches.find((result) => result.error)?.error;
    if (initialError) throw new Error(initialError.message);
    let data = initialSearches.flatMap((result) => result.data ?? []);

    // A single alphanumeric token can be either a collector number or a card
    // name (for example Porygon2). Prefer the collector-number interpretation,
    // then retry it as a name only when that exact lookup returns nothing.
    if ((data ?? []).length === 0 && collectorSourceToken && !nameText) {
      const nameRetries = await Promise.all(boundedSetCodes.map((setCode) =>
        runBoundedSearch(searchText, null, setCode)));
      const retryError = nameRetries.find((result) => result.error)?.error;
      if (retryError) throw new Error(retryError.message);
      data = nameRetries.flatMap((result) => result.data ?? []);
    }

    // One Piece canonical names can preserve franchise punctuation such as
    // `Monkey.D.Luffy`, while collectors naturally type `Monkey D. Luffy`.
    // Retry the bounded, set-scoped lookup with the final identity token; the
    // RPC still enforces game and release visibility.
    if (
      (data ?? []).length === 0 &&
      gameScope === "one_piece" &&
      nameText.includes(".")
    ) {
      const punctuationToken = nameText.split(/\s+/).at(-1) ?? "";
      const punctuationFallback =
        trimNonAsciiAlphaNumericBoundaries(punctuationToken);
      if (punctuationFallback.length >= 3) {
        const nameRetries = await Promise.all(boundedSetCodes.map((setCode) =>
          runBoundedSearch(punctuationFallback, null, setCode)));
        const retryError = nameRetries.find((result) => result.error)?.error;
        if (retryError) throw new Error(retryError.message);
        data = nameRetries.flatMap((result) => result.data ?? []);
      }
    }

    let parentRows = [...new Map(
      ((data ?? []) as CardPrintLookupRow[]).map((row) => [row.id, row]),
    ).values()];
    if (parentRows.length === 0) return [];
    if (gameScope === "mtg") parentRows = await withMtgPrintReleaseDates(supabase, parentRows);
    const setMetadataByCode = await fetchPublicSetMetadata(
      uniqueValues(parentRows.map((row) => row.set_code ?? "").filter(Boolean)),
    );
    options.signal?.throwIfAborted();
    const releaseScopedParentRows = filterRowsByReleaseYear(
      parentRows,
      setMetadataByCode,
      releaseYearMin,
      releaseYearMax,
    );
    if (releaseScopedParentRows.length === 0) return [];
    const lookupRows = shouldRequireChildScope
      ? await fetchSmartDiscoveryChildRows(
          { ...options, sortMode },
          releaseScopedParentRows,
        )
      : releaseScopedParentRows;
    options.signal?.throwIfAborted();
    const pricingByCardId = options.includePricing
      ? await getPublicPricingByCardIds(supabase, lookupRows.map((row) => row.id), {
          requireComplete: false,
        })
      : new Map<string, PublicPricingRecord>();
    options.signal?.throwIfAborted();
    const rows = await buildExploreRows(
      lookupRows,
      new Map<string, string>(),
      setMetadataByCode,
      pricingByCardId,
      {
        skipChildDisplayImageFallbacks:
          lookupRows.length > 24 ||
          lookupRows.every((row) =>
            Boolean(
              row.image_path ||
                row.image_url ||
                row.representative_image_url,
            ),
          ),
      },
    );
    const resolverQuery = await buildResolverQuery(normalizeQuery(rawQuery));
    options.signal?.throwIfAborted();
    return sortRows(rows, resolverQuery, sortMode).slice(0, SEARCH_LIMIT);
  }

  options.signal?.throwIfAborted();
  const gameRequest = supabase
    .from("games")
    .select("id")
    .eq("code", gameScope);
  const { data: gameRow, error: gameError } = await (options.signal ? gameRequest.abortSignal(options.signal) : gameRequest).maybeSingle();
  options.signal?.throwIfAborted();
  if (gameError) throw new Error(gameError.message);
  const gameId = typeof gameRow?.id === "string" ? gameRow.id.trim() : "";
  if (!gameId) return [];

  let releaseScopedSetCodes: string[] | null = null;
  if (gameScope !== "mtg" && (typeof releaseYearMin === "number" || typeof releaseYearMax === "number")) {
    let setQuery = supabase.from("sets").select("code").eq("game", gameScope);
    if (typeof releaseYearMin === "number") {
      setQuery = setQuery.gte("release_date", `${releaseYearMin}-01-01`);
    }
    if (typeof releaseYearMax === "number") {
      setQuery = setQuery.lt("release_date", `${releaseYearMax + 1}-01-01`);
    }
    const releaseRequest = setQuery.limit(2000);
    const { data: releaseSets, error: releaseSetError } = await (options.signal ? releaseRequest.abortSignal(options.signal) : releaseRequest);
    options.signal?.throwIfAborted();
    if (releaseSetError) throw new Error(releaseSetError.message);
    releaseScopedSetCodes = uniqueValues(
      (releaseSets ?? [])
        .map((row) => String(row.code ?? "").trim())
        .filter(Boolean),
    );
    if (releaseScopedSetCodes.length === 0) return [];
  }

  if (
    inferredSetCodes.length > 0 &&
    releaseScopedSetCodes &&
    inferredSetCodes.every((inferredCode) => !releaseScopedSetCodes.some(
      (setCode) => setCode.toLowerCase() === inferredCode,
    ))
  ) {
    return [];
  }

  const runLookup = async (field?: "name" | "number" | "number_plain" | "gv_id", value?: string,
    contains = false) => {
    const releaseSetChunks =
      inferredSetCodes.length === 0 && releaseScopedSetCodes
        ? chunkArray(releaseScopedSetCodes, 200)
        : inferredSetCodes.length > 0
          ? inferredSetCodes
          : [null];
    const resultRows: CardPrintLookupRow[] = [];
    for (const releaseSetChunk of releaseSetChunks) {
      options.signal?.throwIfAborted();
      let query = supabase.from(directGvIdSearch ? "card_prints" : "v_card_prints_discovery_v1").select(selectClause).eq("game_id", gameId);
      if (typeof releaseSetChunk === "string") query = query.ilike("set_code", releaseSetChunk);
      if (Array.isArray(releaseSetChunk)) query = query.in("set_code", releaseSetChunk);
      if (exactIllustrator) query = query.ilike("artist", exactIllustrator);
      if (variantKey) query = query.eq("variant_key", variantKey);
      if (identityFilter === "classic_collection") query = query.eq("variant_key", "cc");
      if (field && value) {
        query = query.ilike(field, contains ? `%${value}%` : value);
      }
      const request = query
        .order("name", { ascending: true })
        .limit(valueSortRequested ? VALUE_SORT_CANDIDATE_LIMIT + 1 : SEARCH_LIMIT);
      const { data, error } = await (options.signal ? request.abortSignal(options.signal) : request);
      options.signal?.throwIfAborted();
      if (error) throw new Error(error.message);
      resultRows.push(...((data ?? []) as CardPrintLookupRow[]));
    }
    return resultRows;
  };

  const lookups: Array<Promise<CardPrintLookupRow[]>> = [];
  if (nameText) lookups.push(runLookup("name", nameText, true));
  if (collectorToken) {
    lookups.push(runLookup("number", collectorToken));
    lookups.push(runLookup("number_plain", collectorToken));
  }
  if (directGvIdSearch) {
    lookups.push(runLookup("gv_id", searchText, true));
  }
  if (lookups.length === 0) lookups.push(runLookup());

  const rowsById = new Map<string, CardPrintLookupRow>();
  for (const rows of await Promise.all(lookups)) {
    options.signal?.throwIfAborted();
    for (const row of rows) rowsById.set(row.id, row);
  }
  options.signal?.throwIfAborted();
  for (const row of await fetchExplicitEditionParentRows(options.stampLabels ?? [], options.signal)) {
    rowsById.set(row.id, row);
  }
  options.signal?.throwIfAborted();
  const normalizedNameText = nameText.toLowerCase();
  const normalizedCollectorToken = collectorToken.toLowerCase();
  let scopedParentRows = applyLanguageScopeRows(
    [...rowsById.values()],
    gameScope === "pokemon" ? options.languageScope : "all",
  ).filter((row) => {
    const nameMatches =
      !normalizedNameText ||
      (row.name ?? "").trim().toLowerCase().includes(normalizedNameText);
    const collectorMatches =
      directGvIdSearch ||
      !normalizedCollectorToken ||
      [row.number, row.number_plain].some(
        (value) => normalizeCollectorToken(value ?? "") === normalizedCollectorToken,
      );
    const illustratorMatches =
      !exactIllustrator ||
      normalizeIllustrator(row.artist) === normalizeIllustrator(exactIllustrator);
    const identityMatches = matchesIdentityFilter(row, identityFilter);
    return nameMatches && collectorMatches && illustratorMatches && identityMatches;
  });
  if (gameScope === "mtg") {
    scopedParentRows = await withMtgPrintReleaseDates(supabase, scopedParentRows);
    options.signal?.throwIfAborted();
    scopedParentRows = filterRowsByReleaseYear(scopedParentRows, new Map(), releaseYearMin, releaseYearMax);
  }
  const resolverQuery = await buildResolverQuery(normalizeQuery(rawQuery));
  options.signal?.throwIfAborted();
  const parentRows = limitRowsBeforeEnrichment(
    scopedParentRows,
    resolverQuery,
    sortMode,
  );
  const lookupRows = shouldRequireChildScope
    ? await fetchSmartDiscoveryChildRows({ ...options, sortMode }, parentRows)
    : parentRows;
  options.signal?.throwIfAborted();
  const setMetadataByCode = await fetchPublicSetMetadata(
    uniqueValues(lookupRows.map((row) => row.set_code ?? "").filter(Boolean)),
  );
  options.signal?.throwIfAborted();
  const pricingByCardId = options.includePricing
    ? await getPublicPricingByCardIds(supabase, lookupRows.map((row) => row.id), {
        requireComplete: sortMode === "value_high" || sortMode === "value_low",
      })
    : new Map<string, PublicPricingRecord>();
  options.signal?.throwIfAborted();
  const rows = await buildExploreRows(
    lookupRows,
    new Map<string, string>(),
    setMetadataByCode,
    pricingByCardId,
  );
  options.signal?.throwIfAborted();
  return sortRows(rows, resolverQuery, sortMode).slice(0, SEARCH_LIMIT);
}

async function fetchCardRowsBySmartText(textQuery?: string) {
  const tokens = getSmartDiscoveryTextTokens(textQuery);
  if (tokens.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();
  const searchTokens = tokens
    .filter((token) => token.length >= 3)
    .slice(0, 3);
  const tokenChunks = searchTokens.length > 0 ? chunkArray(searchTokens, 3) : [tokens.slice(0, 1)];

  for (const tokenChunk of tokenChunks) {
    const orExpression = tokenChunk
      .flatMap((token) => [
        `name.ilike.%${token}%`,
        `number.ilike.%${token}%`,
        `gv_id.ilike.%${token}%`,
      ])
      .join(",");
    const { data, error } = await supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .or(orExpression)
      .limit(SMART_FILTER_DISCOVERY_LIMIT);

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as CardPrintLookupRow[]) {
      if (rowMatchesSmartDiscoveryText(row, textQuery)) {
        rowsById.set(row.id, row);
      }
    }
  }

  return [...rowsById.values()];
}

async function fetchCardRowsByStampLabels(stampLabels: string[]) {
  const tokens = getSmartStampSearchTokens(stampLabels);
  if (tokens.length === 0) {
    return [] as CardPrintLookupRow[];
  }

  const supabase = await createServerComponentClient();
  const selectClause =
    "id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants";
  const rowsById = new Map<string, CardPrintLookupRow>();

  for (const tokenChunk of chunkArray(tokens, 3)) {
    const orExpression = tokenChunk
      .flatMap((token) => [
        `variant_key.ilike.%${token}%`,
        `printed_identity_modifier.ilike.%${token}%`,
      ])
      .join(",");
    const { data, error } = await supabase
      .from("v_card_prints_discovery_v1")
      .select(selectClause)
      .or(orExpression)
      .limit(250);

    if (error) {
      throw new Error(error.message);
    }

    for (const row of (data ?? []) as CardPrintLookupRow[]) {
      rowsById.set(row.id, row);
    }
  }

  return [...rowsById.values()];
}

async function fetchSmartDiscoverySeedParentRows(
  options: SmartFilterDiscoveryOptions,
) {
  const exactSetCode = normalizeSetCode(options.exactSetCode);
  const exactIllustrator = options.exactIllustrator?.trim();
  const identityFilter = normalizeIdentityFilterKey(options.identityFilter);
  let parentRows: CardPrintLookupRow[] = [];

  if (exactSetCode) {
    parentRows = await fetchCardRowsBySetCode(exactSetCode);
  } else if (getSmartDiscoveryTextTokens(options.textQuery).length > 0) {
    parentRows = await fetchCardRowsBySmartText(options.textQuery);
  } else if (typeof options.exactReleaseYear === "number") {
    parentRows = await fetchCardRowsByReleaseYear(options.exactReleaseYear);
  } else if (
    typeof options.releaseYearMin === "number" ||
    typeof options.releaseYearMax === "number"
  ) {
    parentRows = await fetchCardRowsByReleaseYearRange(
      options.releaseYearMin,
      options.releaseYearMax,
    );
  } else if (exactIllustrator) {
    parentRows = await fetchCardRowsByIllustrator(exactIllustrator, options.languageScope);
  } else if (isIdentityFilterActive(identityFilter)) {
    parentRows = await fetchCardRowsByIdentityFilter(identityFilter);
  } else if ((options.stampLabels ?? []).length > 0) {
    parentRows = await fetchCardRowsByStampLabels(options.stampLabels ?? []);
  }

  const explicitEditionRows = await fetchExplicitEditionParentRows(options.stampLabels ?? []);
  parentRows = mergeCardPrintLookupRows(parentRows, explicitEditionRows);

  return applySmartStampParentFilter(parentRows, options.stampLabels);
}

async function filterSmartDiscoveryRowsByScope(
  rows: CardPrintLookupRow[],
  options: SmartFilterDiscoveryOptions,
) {
  const exactSetCode = normalizeSetCode(options.exactSetCode);
  const exactIllustrator = options.exactIllustrator?.trim().toLowerCase();
  const identityFilter = normalizeIdentityFilterKey(options.identityFilter);
  let allowedSetCodes: Set<string> | null = null;

  if (typeof options.exactReleaseYear === "number") {
    allowedSetCodes = new Set(await fetchSetCodesByReleaseYear(options.exactReleaseYear));
  } else if (
    typeof options.releaseYearMin === "number" ||
    typeof options.releaseYearMax === "number"
  ) {
    allowedSetCodes = new Set(
      await fetchSetCodesByReleaseYearRange(
        options.releaseYearMin,
        options.releaseYearMax,
      ),
    );
  }

  return rows.filter((row) => {
    if (!rowMatchesLanguageScope(row, options.languageScope)) {
      return false;
    }

    if (!rowMatchesSmartDiscoveryText(row, options.textQuery)) {
      return false;
    }

    if (exactSetCode && normalizeSetCode(row.set_code) !== exactSetCode) {
      return false;
    }
    if (!exactSetCode && options.exactSetCodes?.length && !options.exactSetCodes.includes(normalizeSetCode(row.set_code))) return false;

    if (allowedSetCodes && !allowedSetCodes.has(row.set_code ?? "")) {
      return false;
    }

    if (
      exactIllustrator &&
      (row.artist ?? "").trim().toLowerCase() !== exactIllustrator
    ) {
      return false;
    }

    if (isIdentityFilterActive(identityFilter) && !matchesIdentityFilter(row, identityFilter)) {
      return false;
    }

    return true;
  });
}

function getParentFromSmartChild(row: CardPrintingSmartLookupRow) {
  return Array.isArray(row.card_prints) ? row.card_prints[0] : row.card_prints;
}

function mapSmartChildRowToCardPrintLookupRow(
  row: CardPrintingSmartLookupRow,
): CardPrintLookupRow | null {
  const parent = getParentFromSmartChild(row);
  if (!parent?.id || !parent.gv_id) {
    return null;
  }

  const finishLabel = getCardPrintingFinishLabel({
    finishKey: row.finish_key,
  });
  const childHasImage = Boolean(
    row.image_path?.trim() ||
      row.image_url?.trim() ||
      row.image_alt_url?.trim(),
  );
  const parentRepresentativeImageUrl =
    parent.representative_image_url?.trim() ||
    parent.image_url?.trim() ||
    parent.image_alt_url?.trim() ||
    null;
  const shouldUseParentRepresentativeImage =
    !childHasImage && Boolean(parentRepresentativeImageUrl);

  return {
    ...parent,
    image_url: row.image_url,
    image_alt_url: row.image_alt_url,
    image_source: row.image_source,
    image_path: row.image_path,
    representative_image_url: shouldUseParentRepresentativeImage
      ? parentRepresentativeImageUrl
      : parent.representative_image_url,
    image_status:
      row.image_status ??
      (shouldUseParentRepresentativeImage
        ? "representative_missing_variant_visual"
        : undefined),
    image_note:
      row.image_note ??
      (shouldUseParentRepresentativeImage
        ? "Correct printing. Displaying a representative/base image until exact variant imagery is available."
        : undefined),
    search_object_type: "child_printing",
    search_card_printing_id: row.id,
    printing_gv_id: row.printing_gv_id ?? undefined,
    selected_printing_gv_id: row.printing_gv_id ?? undefined,
    finish_key: row.finish_key ?? undefined,
    finish_label: finishLabel,
    display_discriminator: finishLabel,
    route_query: row.printing_gv_id ? `printing=${row.printing_gv_id}` : undefined,
  };
}

function applySmartDiscoveryImageQueryFilter<
  T extends {
    eq: (column: string, value: string) => T;
    in: (column: string, values: string[]) => T;
    neq: (column: string, value: string) => T;
  },
>(request: T, imageState?: SmartFilterImageState) {
  if (imageState === "exact") {
    return request.eq("image_status", "exact");
  }

  if (imageState === "representative") {
    return request.in("image_status", [
      "representative_shared",
      "representative_shared_collision",
      "representative_shared_stamp",
      "representative_missing_variant_visual",
      "missing_variant_visual",
    ]);
  }

  if (imageState === "missing") {
    return request.neq("image_status", "exact");
  }

  return request;
}

async function fetchSmartDiscoveryChildRows(
  options: SmartFilterDiscoveryOptions,
  parentRows: CardPrintLookupRow[],
  complete = false,
  preserveOwned = false,
) {
  const supabase = await createServerComponentClient();
  const selectClause =
    "id,card_print_id,printing_gv_id,finish_key,image_source,image_path,image_url,image_alt_url,image_status,image_note,card_prints(id,gv_id,name,number,rarity,artist,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,set_code,printed_set_abbrev,external_ids,variant_key,printed_identity_modifier,variants)";
  const finishKeys = normalizeFinishKeys(options.finishKeys);
  const parentIds = uniqueValues(parentRows.map((row) => row.id).filter(Boolean));
  const rowsByKey = new Map<string, CardPrintLookupRow>();

  const runChildQuery = async (scopedParentIds?: string[]) => {
    for (let offset = 0; ; offset += 500) {
      let request = supabase
        .from(preserveOwned ? "card_printings" : "v_card_printings_discovery_v1")
        .select(selectClause)
        .order("printing_gv_id", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + (complete ? 500 : SMART_FILTER_DISCOVERY_LIMIT) - 1);

      if (scopedParentIds && scopedParentIds.length > 0) {
        request = request.in("card_print_id", scopedParentIds);
      }

      if (finishKeys.length > 0) {
        request = request.in("finish_key", finishKeys);
      }

      request = applySmartDiscoveryImageQueryFilter(request, options.imageState);

      const { data, error } = await request;
      if (error) {
        throw new Error(error.message);
      }

      const childRows = (data ?? []) as CardPrintingSmartLookupRow[];
      const publicOptions = await getPublicCardPrintingOptions(
        supabase,
        childRows
          .map((row) => row.card_print_id?.trim() ?? "")
          .filter(Boolean),
      );
      const publicOptionIds = new Set(publicOptions.map((row) => row.id));
      for (const childRow of childRows) {
        if (!publicOptionIds.has(childRow.id)) {
          continue;
        }
        const mapped = mapSmartChildRowToCardPrintLookupRow(childRow);
        if (!mapped) {
          continue;
        }
        rowsByKey.set(mapped.printing_gv_id ?? mapped.search_card_printing_id ?? mapped.id, mapped);
      }
      if (!complete || childRows.length < 500) break;
    }
  };

  if (parentIds.length > 0) {
    // Keep the encoded GET (UUIDs plus nested select) below proxy URI limits.
    for (const parentIdChunk of chunkArray(parentIds, 80)) {
      await runChildQuery(parentIdChunk);
    }
  } else {
    await runChildQuery();
  }

  const projectedParents = new Map(parentRows.filter(row => row.release_date_scope === "individual_print")
    .map(row => [row.id, row]));
  const rows = [...rowsByKey.values()].map(row => {
    const parent = projectedParents.get(row.id);
    return parent ? { ...row, release_date: parent.release_date,
      release_year: parent.release_year, release_date_scope: parent.release_date_scope,
      release_date_source: parent.release_date_source } : row;
  });
  return complete ? rows : rows.slice(0, SMART_FILTER_DISCOVERY_LIMIT);
}

export async function getExploreRowsForSmartFilterDiscovery(
  options: SmartFilterDiscoveryOptions,
): Promise<ExploreRow[]> {
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  const parentRows = applyLanguageScopeRows(
    await fetchSmartDiscoverySeedParentRows(options),
    options.languageScope,
  );
  const childScopedRows = await fetchSmartDiscoveryChildRows(options, parentRows);
  const shouldRequireChildScope =
    normalizeFinishKeys(options.finishKeys).length > 0 ||
    Boolean(options.imageState && options.imageState !== "any");
  const scopedRows = mergeSmartVariantScopeRows(
    parentRows,
    childScopedRows,
    shouldRequireChildScope,
  );
  const exactRows = await filterSmartDiscoveryRowsByScope(
    scopedRows,
    options,
  );
  const query = await buildResolverQuery(normalizeQuery(""));
  const enrichmentRows = limitRowsBeforeEnrichment(
    exactRows.slice(0, SMART_FILTER_DISCOVERY_LIMIT),
    query,
    options.sortMode,
  );
  const setMetadataByCode = await fetchPublicSetMetadata(
    uniqueValues(enrichmentRows.map((row) => row.set_code ?? "").filter(Boolean)),
  );
  const supabase = await createServerComponentClient();
  const pricingByCardId = options.includePricing
      ? await getPublicPricingByCardIds(
        supabase,
        enrichmentRows.map((row) => row.id),
        {
          requireComplete:
            options.sortMode === "value_high" ||
            options.sortMode === "value_low",
        },
      )
    : new Map<string, PublicPricingRecord>();
  const rows = await buildExploreRows(
    enrichmentRows,
    new Map<string, string>(),
    setMetadataByCode,
    pricingByCardId,
  );

  return sortRows(rows, query, options.sortMode).slice(0, SMART_FILTER_DISCOVERY_LIMIT);
}

export async function getExploreRowsForSmartStructuredTextSearch(
  rawQuery: string,
  options: SmartFilterDiscoveryOptions,
): Promise<ExploreRow[]> {
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  const packet = normalizeQuery(rawQuery);
  const query = await buildResolverQuery(packet);

  if (!query.normalized) {
    return getExploreRowsForSmartFilterDiscovery(options);
  }

  let parentRows = await fetchLanguageScopedTextRows(
    query,
    options.languageScope ?? "all",
    options.signal,
  );

  const exactSetCode = normalizeSetCode(options.exactSetCode);
  const identityFilter = normalizeIdentityFilterKey(options.identityFilter);
  const exactIllustrator = options.exactIllustrator?.trim();
  const expectedSetCodes = new Set(query.expectedSetCodes.map((code) => normalizeSetCode(code)));

  if (expectedSetCodes.size > 0) {
    parentRows = parentRows.filter((row) => expectedSetCodes.has(normalizeSetCode(row.set_code)));
  }

  if (exactSetCode) {
    parentRows = parentRows.filter((row) => normalizeSetCode(row.set_code) === exactSetCode);
  }

  if (exactIllustrator) {
    parentRows = parentRows.filter(
      (row) => normalizeIllustrator(row.artist) === normalizeIllustrator(exactIllustrator),
    );
  }

  if (isIdentityFilterActive(identityFilter)) {
    parentRows = parentRows.filter((row) => matchesIdentityFilter(row, identityFilter));
  }

  parentRows = applySmartStampParentFilter(parentRows, options.stampLabels);

  const childScopedRows = await fetchSmartDiscoveryChildRows(options, parentRows);
  const shouldRequireChildScope =
    normalizeFinishKeys(options.finishKeys).length > 0 ||
    Boolean(options.imageState && options.imageState !== "any");
  const scopedRows = mergeSmartVariantScopeRows(
    parentRows,
    childScopedRows,
    shouldRequireChildScope,
  );
  if (scopedRows.length === 0) {
    return [];
  }

  const enrichmentRows = limitRowsBeforeEnrichment(
    scopedRows.slice(0, SMART_FILTER_DISCOVERY_LIMIT),
    query,
    options.sortMode,
  );
  const setMetadataByCode = await fetchPublicSetMetadata(
    uniqueValues(enrichmentRows.map((row) => row.set_code ?? "").filter(Boolean)),
  );
  const supabase = await createServerComponentClient();
  const pricingByCardId = options.includePricing
      ? await getPublicPricingByCardIds(
        supabase,
        enrichmentRows.map((row) => row.id),
        {
          requireComplete:
            options.sortMode === "value_high" ||
            options.sortMode === "value_low",
        },
      )
    : new Map<string, PublicPricingRecord>();
  const rows = await buildExploreRows(
    enrichmentRows,
    new Map<string, string>(),
    setMetadataByCode,
    pricingByCardId,
  );
  const releaseFilteredRows = rows.filter((row) => {
    if (typeof options.exactReleaseYear === "number") {
      return row.release_year === options.exactReleaseYear;
    }
    if (
      typeof options.releaseYearMin === "number" &&
      (typeof row.release_year !== "number" || row.release_year < options.releaseYearMin)
    ) {
      return false;
    }
    if (
      typeof options.releaseYearMax === "number" &&
      (typeof row.release_year !== "number" || row.release_year > options.releaseYearMax)
    ) {
      return false;
    }
    return true;
  });

  const textFilteredRows = releaseFilteredRows.filter((row) =>
    rowMatchesSmartDiscoveryText(row, rawQuery),
  );

  return sortRows(textFilteredRows, query, options.sortMode).slice(0, SMART_FILTER_DISCOVERY_LIMIT);
}

export async function getExploreRowsForOwnedSmartFilterDiscovery(
  ownedCardPrintIds: string[],
  options: SmartFilterDiscoveryOptions,
): Promise<ExploreRow[]> {
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  const parentRows = await fetchCardRowsByIds(ownedCardPrintIds);
  const shouldUseChildScope =
    normalizeFinishKeys(options.finishKeys).length > 0 ||
    Boolean(options.imageState && options.imageState !== "any");
  const exactRows = await filterSmartDiscoveryRowsByScope(
    shouldUseChildScope
      ? await fetchSmartDiscoveryChildRows(options, parentRows, false, true)
      : applyLanguageScopeRows(parentRows, options.languageScope),
    options,
  );
  const query = await buildResolverQuery(normalizeQuery(""));
  const enrichmentRows = limitRowsBeforeEnrichment(
    exactRows.slice(0, SMART_FILTER_DISCOVERY_LIMIT),
    query,
    options.sortMode,
  );
  const setMetadataByCode = await fetchPublicSetMetadata(
    uniqueValues(enrichmentRows.map((row) => row.set_code ?? "").filter(Boolean)),
  );
  const supabase = await createServerComponentClient();
  const pricingByCardId = options.includePricing
      ? await getPublicPricingByCardIds(
        supabase,
        enrichmentRows.map((row) => row.id),
        {
          requireComplete:
            options.sortMode === "value_high" ||
            options.sortMode === "value_low",
        },
      )
    : new Map<string, PublicPricingRecord>();
  const rows = await buildExploreRows(
    enrichmentRows,
    new Map<string, string>(),
    setMetadataByCode,
    pricingByCardId,
  );

  return sortRows(rows, query, options.sortMode).slice(0, SMART_FILTER_DISCOVERY_LIMIT);
}

export async function getExploreRowsForPlayableCards(
  members: Array<{card_print_id: string; gv_id: string}>,
  options: SmartFilterDiscoveryOptions,
): Promise<ExploreRow[]> {
  assertValueSortPricingEnabled(options.sortMode, Boolean(options.includePricing));
  if (!members.length) return [];
  // This module exposes server actions: serialized caller arguments cannot
  // grant positive membership, even when the canonical IDs themselves are public.
  const snapshot = await getPokemonPlayables();
  const positives = new Map(snapshot?.rows.map(member => [member.card_print_id, member.gv_id]) ?? []);
  const expected = new Map(members.filter(member => positives.get(member.card_print_id) === member.gv_id)
    .map(member => [member.card_print_id, member.gv_id]));
  if (!expected.size) return [];
  let parents = (await fetchCardRowsByIds([...expected.keys()]))
    .filter(row => expected.get(row.id) === row.gv_id);
  const supabase = await createServerComponentClient();
  if (options.cameoSubject) {
    const cameos = new Set(await fetchConfirmedCameoGvIds(supabase, options.cameoSubject));
    parents = parents.filter(row => cameos.has(row.gv_id ?? ""));
  }
  return enrichCompleteSearchParents(parents, {...options, gameScope: "pokemon"}, supabase);
}

async function fetchPublicSetMetadata(setCodes: string[], searchSets?: SearchSet[], signal?: AbortSignal) {
  if (setCodes.length === 0) {
    return new Map<string, PublicSetMetadata>();
  }

  // Reuse only this request's caller-visible catalog. Unknown codes still use
  // the existing RLS-protected lookup (including cross-game fallback rows).
  const requestedCodes = new Set(setCodes);
  const data: SetMetadataLookupRow[] = (searchSets ?? [])
    .filter((set) => requestedCodes.has(set.code))
    .map((set) => ({ code: set.code, name: set.name, printed_total: set.printed_total ?? null,
      release_date: set.release_date ?? null, identity_model: set.identity_model ?? null }));
  const availableCodes = new Set(data.map((set) => set.code));
  const missingCodes = uniqueValues(setCodes).filter((code) => !availableCodes.has(code));
  const supabase = missingCodes.length ? await createServerComponentClient() : undefined;
  for (const codes of chunkArray(missingCodes, 80)) {
    signal?.throwIfAborted();
    const result = await observeRankedRead(supabase!.from("sets")
      .select("code,name,printed_total,release_date,identity_model").in("code", codes), signal);
    signal?.throwIfAborted();
    if (result.error) throw new Error(result.error.message);
    data.push(...(result.data ?? []) as SetMetadataLookupRow[]);
  }

  return new Map(
    ((data ?? []) as SetMetadataLookupRow[])
      .filter((row): row is SetMetadataLookupRow & { code: string } =>
        Boolean(row.code),
      )
      .map((row) => [
        row.code,
        {
          set_code: row.code,
          set_name: row.name ?? undefined,
          printed_total:
            typeof row.printed_total === "number"
              ? row.printed_total
              : undefined,
          release_date: row.release_date ?? undefined,
          release_year: getReleaseYear(row.release_date),
          identity_model: row.identity_model ?? undefined,
        },
      ]),
  );
}

export async function getExploreRowsPacketWithTiming(
  packet: NormalizedQueryPacket,
  sortMode: SortMode,
  exactSetCode: string,
  exactReleaseYear?: number,
  exactIllustrator?: string,
  identityFilter: IdentityFilterKey = "all",
  releaseYearMin?: number,
  releaseYearMax?: number,
  languageScope: PublicLanguageScope = "all",
  includePricing = false,
  signal?: AbortSignal,
): Promise<{ rows: ExploreRow[]; timing: ExploreRowsTiming }> {
  assertValueSortPricingEnabled(sortMode, includePricing);
  const totalStartMs = performance.now();
  const totalStartRemote = snapshotRemoteTiming();
  signal?.throwIfAborted();
  const buildQueryStage = await measureStage(() => buildResolverQuery(packet));
  const query = buildQueryStage.value;

  const fetchCandidatesStage = emptyStageTiming();
  const fetchExactRowsStage = emptyStageTiming();
  const fallbackFetchStage = emptyStageTiming();
  const exactFiltersStage = emptyStageTiming();
  const fetchSetMetadataStage = emptyStageTiming();
  const fetchPricingStage = emptyStageTiming();
  const buildRowsStage = emptyStageTiming();
  const releaseYearFilterStage = emptyStageTiming();
  const sortRowsStage = emptyStageTiming();

  if (
    !query.normalized &&
    !exactSetCode &&
    !exactReleaseYear &&
    !releaseYearMin &&
    !releaseYearMax &&
    !exactIllustrator &&
    !isIdentityFilterActive(identityFilter)
  ) {
    const totalRemote = diffRemoteTiming(
      totalStartRemote,
      snapshotRemoteTiming(),
    );
    const totalMs = roundTiming(performance.now() - totalStartMs);

    return {
      rows: [],
      timing: {
        total_ms: totalMs,
        remote_ms: totalRemote.remote_ms,
        db_ms: totalRemote.db_ms,
        network_ms: totalRemote.network_ms,
        request_count: totalRemote.request_count,
        app_ms: roundTiming(Math.max(0, totalMs - totalRemote.remote_ms)),
        normalize_ms: buildQueryStage.timing.total_ms,
        postprocess_ms: roundTiming(
          Math.max(
            0,
            totalMs - buildQueryStage.timing.total_ms - totalRemote.remote_ms,
          ),
        ),
        top_match: null,
        stages: {
          build_query: buildQueryStage.timing,
          fetch_candidates: fetchCandidatesStage,
          fetch_exact_rows: fetchExactRowsStage,
          fallback_fetch: fallbackFetchStage,
          exact_filters: exactFiltersStage,
          fetch_set_metadata: fetchSetMetadataStage,
          fetch_pricing: fetchPricingStage,
          build_rows: buildRowsStage,
          release_year_filter: releaseYearFilterStage,
          sort_rows: sortRowsStage,
        },
      },
    };
  }

  let exactRows: CardPrintLookupRow[] = [];
  let setAwareResults = {
    setNameById: new Map<string, string>(),
    tcgdexCardIds: [] as string[],
  };

  if (query.normalized) {
    signal?.throwIfAborted();
    const timedCandidates = await measureStage(async () =>
      Promise.all([
        fetchRpcIds(query, signal),
        fetchPrintIdentitySearchRows(query, signal),
        fetchSetAwareTcgdexCardIds(query, signal),
      ]),
    );
    Object.assign(fetchCandidatesStage, timedCandidates.timing);

    const [rpcIds, printIdentityRows, resolvedSetAwareResults] = timedCandidates.value;
    setAwareResults = resolvedSetAwareResults;

    signal?.throwIfAborted();
    const timedExactRows = await measureStage(() =>
      fetchExactCardRows(
        rpcIds,
        printIdentityRows,
        resolvedSetAwareResults.tcgdexCardIds,
        query.directGvId,
        query.expectedSetCodes,
        query,
        signal,
      ),
    );
    Object.assign(fetchExactRowsStage, timedExactRows.timing);
    exactRows = timedExactRows.value;
  }

  if (!query.normalized) {
    signal?.throwIfAborted();
    const timedFallbackRows = await measureStage(async () => {
      if (exactSetCode) {
        return fetchCardRowsBySetCode(exactSetCode);
      }

      if (exactIllustrator) {
        return fetchCardRowsByIllustrator(exactIllustrator, languageScope);
      }

      if (exactReleaseYear) {
        return fetchCardRowsByReleaseYear(exactReleaseYear);
      }

      if (typeof releaseYearMin === "number" || typeof releaseYearMax === "number") {
        return fetchCardRowsByReleaseYearRange(releaseYearMin, releaseYearMax);
      }

      if (isIdentityFilterActive(identityFilter)) {
        return fetchCardRowsByIdentityFilter(identityFilter);
      }

      return [] as CardPrintLookupRow[];
    });

    Object.assign(fallbackFetchStage, timedFallbackRows.timing);
    exactRows = timedFallbackRows.value;
  }

  const timedExactFilters = await measureStage(() => {
    let filteredRows = applyLanguageScopeRows(exactRows, languageScope);

    if (query.expectedSetCodes.length > 0) {
      const expectedSetCodeSet = new Set(
        query.expectedSetCodes.map((code) => normalizeSetCode(code)),
      );
      filteredRows = filteredRows.filter((row) =>
        expectedSetCodeSet.has(normalizeSetCode(row.set_code)),
      );
    }

    if (query.rarityIntent.length > 0) {
      const rarityScopedRows = filteredRows.filter((row) =>
        query.rarityIntent.some(
          (intent) => getRarityIntentMatchStrength(row, intent) >= 1,
        ),
      );
      if (rarityScopedRows.length > 0) {
        filteredRows = rarityScopedRows;
      }
    }

    if (query.traitIntent.length > 0) {
      const traitScopedRows = filteredRows.filter((row) =>
        query.traitIntent.some(
          (intent) => getTraitIntentMatchStrength(row, intent) >= 1,
        ),
      );
      if (traitScopedRows.length > 0) {
        filteredRows = traitScopedRows;
      }
    }

    if (exactSetCode) {
      filteredRows = filteredRows.filter(
        (row) => normalizeSetCode(row.set_code) === exactSetCode,
      );
    }

    if (exactIllustrator) {
      filteredRows = filteredRows.filter(
        (row) =>
          normalizeIllustrator(row.artist) ===
          normalizeIllustrator(exactIllustrator),
      );
    }

    if (isIdentityFilterActive(identityFilter)) {
      filteredRows = filteredRows.filter((row) =>
        matchesIdentityFilter(row, identityFilter),
      );
    }

    return filteredRows;
  });
  Object.assign(exactFiltersStage, timedExactFilters.timing);
  exactRows = timedExactFilters.value;

  const valueSort = sortMode === "value_high" || sortMode === "value_low";
  const shouldLimitBeforeEnrichment =
    valueSort ||
    (sortMode === "relevance" &&
      typeof exactReleaseYear !== "number" &&
      typeof releaseYearMin !== "number" &&
      typeof releaseYearMax !== "number");
  if (shouldLimitBeforeEnrichment) {
    exactRows = limitRowsBeforeEnrichment(exactRows, query, sortMode);
  }

  signal?.throwIfAborted();
  const timedSetMetadata = await measureStage(() =>
    fetchPublicSetMetadata(
      uniqueValues(exactRows.map((row) => row.set_code ?? "").filter(Boolean)),
      undefined,
      signal,
    ),
  );
  Object.assign(fetchSetMetadataStage, timedSetMetadata.timing);
  const setMetadataByCode = timedSetMetadata.value;

  signal?.throwIfAborted();
  const supabase = await createServerComponentClient();
  signal?.throwIfAborted();
  const timedPricing = await measureStage(() =>
    includePricing
      ? getPublicPricingByCardIds(
          supabase,
          exactRows.map((row) => row.id),
          { requireComplete: valueSort },
        )
      : Promise.resolve(new Map<string, PublicPricingRecord>()),
  );
  Object.assign(fetchPricingStage, timedPricing.timing);
  const pricingByCardId = timedPricing.value;

  const timedBuildRows = await measureStage(() =>
    buildExploreRows(
      exactRows,
      setAwareResults.setNameById,
      setMetadataByCode,
      pricingByCardId,
    ),
  );
  Object.assign(buildRowsStage, timedBuildRows.timing);
  const rows = timedBuildRows.value;

  const timedReleaseYearFilter = await measureStage(() => {
    if (typeof exactReleaseYear === "number") {
      return rows.filter((row) => row.release_year === exactReleaseYear);
    }

    if (typeof releaseYearMin === "number" || typeof releaseYearMax === "number") {
      return rows.filter((row) => {
        if (typeof row.release_year !== "number") {
          return false;
        }
        if (typeof releaseYearMin === "number" && row.release_year < releaseYearMin) {
          return false;
        }
        if (typeof releaseYearMax === "number" && row.release_year > releaseYearMax) {
          return false;
        }
        return true;
      });
    }

    return rows;
  });
  Object.assign(releaseYearFilterStage, timedReleaseYearFilter.timing);
  const filteredRows = timedReleaseYearFilter.value;

  const timedSortRows = await measureStage(() =>
    sortRows(filteredRows, query, sortMode),
  );
  Object.assign(sortRowsStage, timedSortRows.timing);

  const totalRemote = diffRemoteTiming(
    totalStartRemote,
    snapshotRemoteTiming(),
  );
  const totalMs = roundTiming(performance.now() - totalStartMs);

  return {
    rows: timedSortRows.value,
    timing: {
      total_ms: totalMs,
      remote_ms: totalRemote.remote_ms,
      db_ms: totalRemote.db_ms,
      network_ms: totalRemote.network_ms,
      request_count: totalRemote.request_count,
      app_ms: roundTiming(Math.max(0, totalMs - totalRemote.remote_ms)),
      normalize_ms: buildQueryStage.timing.total_ms,
      postprocess_ms: roundTiming(
        Math.max(
          0,
          totalMs - buildQueryStage.timing.total_ms - totalRemote.remote_ms,
        ),
      ),
      top_match: getTopMatchTrace(timedSortRows.value, query),
      stages: {
        build_query: buildQueryStage.timing,
        fetch_candidates: fetchCandidatesStage,
        fetch_exact_rows: fetchExactRowsStage,
        fallback_fetch: fallbackFetchStage,
        exact_filters: exactFiltersStage,
        fetch_set_metadata: fetchSetMetadataStage,
        fetch_pricing: fetchPricingStage,
        build_rows: buildRowsStage,
        release_year_filter: releaseYearFilterStage,
        sort_rows: sortRowsStage,
      },
    },
  };
}

export async function getExploreRowsWithTiming(
  rawQuery: string,
  sortMode: SortMode,
  exactSetCode: string,
  exactReleaseYear?: number,
  exactIllustrator?: string,
  releaseYearMin?: number,
  releaseYearMax?: number,
  includePricing = false,
): Promise<{ rows: ExploreRow[]; timing: ExploreRowsTiming }> {
  return getExploreRowsPacketWithTiming(
    normalizeQuery(rawQuery),
    sortMode,
    exactSetCode,
    exactReleaseYear,
    exactIllustrator,
    "all",
    releaseYearMin,
    releaseYearMax,
    "all",
    includePricing,
  );
}

export async function getExploreRows(
  rawQuery: string,
  sortMode: SortMode,
  exactSetCode: string,
  exactReleaseYear?: number,
  exactIllustrator?: string,
  releaseYearMin?: number,
  releaseYearMax?: number,
  includePricing = false,
): Promise<ExploreRow[]> {
  return (
    await getExploreRowsWithTiming(
      rawQuery,
      sortMode,
      exactSetCode,
      exactReleaseYear,
      exactIllustrator,
      releaseYearMin,
      releaseYearMax,
      includePricing,
    )
  ).rows;
}
