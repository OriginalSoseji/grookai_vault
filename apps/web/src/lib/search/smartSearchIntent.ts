import { normalizeExactGvId } from "@/lib/search/exactGvId";
import { recognizeCombinedArtist, recognizeLiteralArtist } from "./combinedArtistIntent";
import type { PublicGameScope } from "@/lib/publicGameScope";
import type { PublicLanguageScope } from "@/lib/publicLanguageScope";
import { resolveGameScopedSetSearchIntent } from "@/lib/publicSets.shared";
import { readCollectorCardQueryFilters, removeCollectorCardQueryFilters, isCollectorCardQuerySubphrase } from "./collectorCardQuery";

export type SearchQueryFilter = {
  kind: "artist" | "finish" | "year" | "stamp" | "image" | "owned" | "text" | "game" | "language" | "rarity" | "artwork" | "number" | "set" | "cameo" | "playable";
  label: string;
  sourceText: string;
  queryWithout?: string;
  removeParameter?: string;
};

export type SmartSearchIntent = {
  originalQuery: string;
  residualQuery: string;
  discoveryQuery?: string;
  releaseYearMin?: number;
  releaseYearMax?: number;
  finishKeys: string[];
  artist?: string;
  cameoSubject?: string;
  artistNames?: string[];
  artistCorrection?: { original: string; corrected: string };
  originalSpellingQuery?: string;
  artistChoices?: Array<{ name: string; query: string }>;
  queryFilters?: SearchQueryFilter[];
  gameScope?: PublicGameScope;
  languageScope?: PublicLanguageScope;
  imageState?: "exact" | "representative" | "missing" | "any";
  ownedState?: "owned" | "missing" | "any";
  playable?: boolean;
  stampLabels: string[];
  interpretedLabels: string[];
  unrecognizedTerms: string[];
  unappliedLabels: string[];
};

const FILLER_PHRASES = [
  /\bgive me\b/gi,
  /\bshow me\b/gi,
  /\bfind me\b/gi,
  /\bi want\b/gi,
  /\ball\b/gi,
  /\bevery\b/gi,
  /\bcards?\b/gi,
  /\bprintings?\b/gi,
  /\bversions?\b/gi,
  /\benglish\b/gi,
  /\bphysical\b/gi,
];

const FINISH_PATTERNS: Array<{ pattern: RegExp; key: string; label: string; residual: string }> = [
  { pattern: /\bnormal\b|\bnon[-\s]?holos?\b|\bstandard\b/gi, key: "normal", label: "Normal", residual: "normal" },
  { pattern: /\bmaster\s*ball(?:\s+reverse(?:\s+holos?)?)?\b/gi, key: "masterball", label: "Master Ball Reverse", residual: "master ball reverse" },
  { pattern: /\bpok[eé]?\s*ball(?:\s+reverse(?:\s+holos?)?)?\b/gi, key: "pokeball", label: "Poke Ball Reverse", residual: "poke ball reverse" },
  { pattern: /\brocket\s+reverse\s+holos?\b/gi, key: "rocket_reverse", label: "Rocket Reverse", residual: "rocket reverse" },
  { pattern: /\bcosmos\s+holos?\b/gi, key: "cosmos", label: "Cosmos Holo", residual: "cosmos holo" },
  { pattern: /\bcracked\s+ice(?:\s+holos?)?\b/gi, key: "cracked_ice", label: "Cracked Ice", residual: "cracked ice" },
  { pattern: /\betched(?:\s+foils?)?\b/gi, key: "etched", label: "Etched Foil", residual: "etched foil" },
  { pattern: /\b(?:reverse[-\s]*|rev[-\s]+)holos?\b/gi, key: "reverse", label: "Reverse Holo", residual: "reverse holo" },
  { pattern: /\bfoils?\b/gi, key: "foil", label: "Foil", residual: "foil" },
  { pattern: /\bholos?\b/gi, key: "holo", label: "Holo", residual: "holo" },
];

const STAMP_PATTERNS: Array<{ pattern: RegExp; label: string; residual: string }> = [
  { pattern: /\bfirst\s+partner(?:\s+series)?\b/gi, label: "First Partner Series", residual: "first partner" },
  { pattern: /\bpok[eé]\s+card\s+creator(?:\s+pack)?\b/gi, label: "Poké Card Creator Pack", residual: "poke card creator" },
  { pattern: /\b(?:build[-\s]?a[-\s]?bear|bab)(?:\s+workshop)?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Build-A-Bear Workshop Stamp", residual: "build a bear stamp" },
  { pattern: /\b(?:toys\s*r\s*us|toysrus|tru)(?:\s+stamps?|\s+stamped)?\b/gi, label: "Toys R Us Stamp", residual: "toys r us stamp" },
  { pattern: /\bburger\s+king(?:\s+stamps?|\s+stamped)?\b/gi, label: "Burger King Stamp", residual: "burger king stamp" },
  { pattern: /\bdragon\s+vault\s+(?:stamps?|stamped)\b/gi, label: "Dragon Vault Stamp", residual: "dragon vault stamp" },
  { pattern: /\bgamestop(?:\s+stamps?|\s+stamped)?\b|\bgame\s+stop(?:\s+stamps?|\s+stamped)?\b/gi, label: "GameStop Stamp", residual: "gamestop stamp" },
  { pattern: /\b(?:pokemon|pok[eé]mon)\s+cent(?:er|re)(?:\s+exclusive)?(?:(?:\s+stamps?|\s+stamped)?(?:\s+promos?)?)?\b|\bpc\s+(?:stamps?|stamped)(?:\s+promos?)?\b|\bpc\s+promos?\b/gi, label: "Pokemon Center Stamp", residual: "pokemon center stamp" },
  { pattern: /\bpokemon\s+together(?:\s+stamps?|\s+stamped)?\b/gi, label: "Pokemon Together Stamp", residual: "pokemon together stamp" },
  { pattern: /\bplay\s+pok[eé]mon(?:\s+stamps?|\s+stamped)?\b/gi, label: "Play Pokémon Stamp", residual: "play pokemon stamp" },
  { pattern: /\bplayer\s+rewards?(?:\s+crosshatch)?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Player Rewards Crosshatch Stamp", residual: "player rewards crosshatch stamp" },
  { pattern: /\binverted\s+wb\s+kids(?:\s+promos?)?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Inverted WB Kids Stamp", residual: "inverted wb kids stamp" },
  { pattern: /\bmissing\s+wb\s+kids(?:\s+promos?)?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Missing WB Kids Stamp", residual: "missing wb kids stamp" },
  { pattern: /\bwb\s+kids(?:\s+promos?)?(?:\s+stamps?|\s+stamped)?\b/gi, label: "WB Kids Stamp", residual: "wb kids stamp" },
  { pattern: /\be[-\s]?league\s+winner(?:\s+stamps?|\s+stamped)?\b/gi, label: "E-League Winner Stamp", residual: "e league winner stamp" },
  { pattern: /\be[-\s]?league(?:\s+stamps?|\s+stamped)?\b/gi, label: "E-League Stamp", residual: "e league stamp" },
  { pattern: /\bleague\s+cup\s+staff(?:\s+stamps?|\s+stamped)?\b/gi, label: "League Cup Staff Stamp", residual: "league cup staff stamp" },
  { pattern: /\bleague(?:\s+stamps?|\s+stamped)?\b/gi, label: "League Stamp", residual: "league stamp" },
  { pattern: /\bprize\s+pack(?:\s+stamps?|\s+stamped)?\b/gi, label: "Prize Pack Stamp", residual: "prize pack stamp" },
  { pattern: /\bprofessor\s+program(?:\s+stamps?|\s+stamped)?\b/gi, label: "Professor Program Stamp", residual: "professor program stamp" },
  { pattern: /\bthank\s+you(?:\s+stamps?|\s+stamped)?\b/gi, label: "Thank You Stamp", residual: "thank you stamp" },
  { pattern: /\b(?:city|state|states|national|world)\s+championships?\s+staff(?:\s+stamps?|\s+stamped)?\b/gi, label: "Championship Staff Stamp", residual: "championship staff stamp" },
  { pattern: /\b(?:city|state|states|national|world)\s+championships?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Championship Stamp", residual: "championship stamp" },
  { pattern: /\bregional\s+championships?(?:\s+stamps?|\s+stamped)?\b/gi, label: "Regional Championships Stamp", residual: "regional championships stamp" },
  { pattern: /\bwinner(?:\s+stamps?|\s+stamped)?\b/gi, label: "Winner Stamp", residual: "winner stamp" },
  { pattern: /\bquarter\s+finalist(?:\s+stamps?|\s+stamped)?\b/gi, label: "Quarter Finalist Stamp", residual: "quarter finalist stamp" },
  { pattern: /\bfinalist(?:\s+stamps?|\s+stamped)?\b/gi, label: "Finalist Stamp", residual: "finalist stamp" },
  { pattern: /\bstaff(?:\s+stamps?|\s+stamped)?\b/gi, label: "Staff Stamp", residual: "staff stamp" },
  { pattern: /\bw(?:izards?|otc)?\s+stamps?\b|\bwotc\s+stamps?\b/gi, label: "WOTC Stamp", residual: "wotc stamp" },
  { pattern: /\be3\s+(?:stamps?|stamped)\b/gi, label: "E3 Stamp", residual: "e3 stamp" },
  { pattern: /\bno\s+symbol(?:\s+errors?)?\b/gi, label: "No Symbol Error", residual: "no symbol error" },
  { pattern: /\bgold\s+border\b/gi, label: "Gold Border", residual: "gold border" },
  { pattern: /\bjapanese\s+(?:card\s+)?back\b/gi, label: "Japanese Card Back", residual: "japanese card back" },
  { pattern: /\bghost\s+stamp(?:\s+shadowless)?\b/gi, label: "Ghost Stamp Shadowless", residual: "ghost stamp shadowless" },
  { pattern: /\b(?:gray|grey)\s+stamp(?:\s+(?:1st|first)\s+edition)?\b/gi, label: "Gray Stamp First Edition", residual: "gray stamp first edition" },
  { pattern: /\bred\s+cheeks?\b/gi, label: "Red Cheeks", residual: "red cheeks" },
  { pattern: /\byellow\s+cheeks?\b/gi, label: "Yellow Cheeks", residual: "yellow cheeks" },
  { pattern: /\bshadowless\b/gi, label: "Shadowless", residual: "shadowless" },
  { pattern: /\b(?:1st|first)\s+edition\b/gi, label: "First Edition", residual: "first edition" },
  { pattern: /\bunlimited\b/gi, label: "Unlimited", residual: "unlimited" },
  { pattern: /\bblack\s+flame(?:\s+errors?)?\b/gi, label: "Black Flame Error", residual: "black flame error" },
  { pattern: /\bcorrected\s+text(?:\s+variants?)?\b/gi, label: "Corrected Text Variant", residual: "corrected text variant" },
  { pattern: /\bd\.?\s*fending(?:\s+errors?)?\b/gi, label: "D. Fending Error", residual: "d fending error" },
  { pattern: /\bmissing\s+holo\s+evolution\s+box(?:\s+errors?)?\b/gi, label: "Missing Holo Evolution Box Error", residual: "missing holo evolution box error" },
  { pattern: /\bevolution\s+box(?:\s+errors?)?\b/gi, label: "Evolution Box Error", residual: "evolution box error" },
  { pattern: /\bno\s+damage(?:\s+errors?)?\b/gi, label: "No Damage Error", residual: "no damage error" },
  { pattern: /\bno\s+hp(?:\s+errors?)?\b/gi, label: "No HP Error", residual: "no hp error" },
  { pattern: /\bnon[-\s]?holo(?:\s+errors?)?\b/gi, label: "Non-Holo Error", residual: "non holo error" },
  { pattern: /\bsideways\s+fighting\s+energy(?:\s+errors?)?\b/gi, label: "Sideways Fighting Energy Error", residual: "sideways fighting energy error" },
  { pattern: /\bstage\s+errors?\b/gi, label: "Stage Error", residual: "stage error" },
  { pattern: /\bincorrect\s+artist(?:\s+variants?)?\b/gi, label: "Incorrect Artist Variant", residual: "incorrect artist variant" },
];

// WB is a bounded shorthand for the existing Pokemon stamp family. Keep it
// separate from the full phrases so Magic color text and other games stay literal.
// Recognized error states must be consumed before the ordinary family shorthand.
const POKEMON_WB_SHORTHANDS: typeof STAMP_PATTERNS = [
  { pattern: /(?<![\p{L}\p{N}_\/-])inverted\s+wb(?:\s+(?:promos?|stamps?|stamped))?(?![\p{L}\p{N}_\/-])/giu, label: "Inverted WB Kids Stamp", residual: "inverted wb kids stamp" },
  { pattern: /(?<![\p{L}\p{N}_\/-])missing\s+wb(?:\s+(?:promos?|stamps?|stamped))?(?![\p{L}\p{N}_\/-])/giu, label: "Missing WB Kids Stamp", residual: "missing wb kids stamp" },
  { pattern: /(?<![\p{L}\p{N}_\/-])wb(?:\s+(?:promos?|stamps?|stamped))?(?![\p{L}\p{N}_\/-])/giu, label: "WB Kids Stamp", residual: "wb kids stamp" },
];

function normalizeWhitespace(value: string) {
  return value.trim().replace(/[,\s]+/g, " ");
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function isStandaloneParallelCardName(query: string, finishKey: string) {
  if (finishKey !== "pokeball" && finishKey !== "masterball") {
    return false;
  }

  const identityText = normalizeWhitespace(resolveGameScopedSetSearchIntent(query, "pokemon").remainingQuery)
    .replace(/\b(?:cards?|printings?|versions?|english|physical)\b/gi, " ")
    .replace(/\b(?:(?:hyper|ultra|secret|double|special illustration|illustration)\s+rare|uncommon|common|rare)\b/gi, " ")
    .replace(/(?:^|\s)#?\d+(?:\/\d+)?(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return finishKey === "pokeball"
    ? /^pok[eé]?\s*ball$/i.test(identityText)
    : /^master\s*ball$/i.test(identityText);
}

function parseYearRange(query: string) {
  const rangeMatch = query.match(/\b(?:from\s+)?(19\d{2}|20\d{2})\s*(?:-|to|through|thru)\s*(19\d{2}|20\d{2})\b/i)
    ?? query.match(/(?<![#\w/])\b(?:from\s+|year\s+)?(19\d{2}|20\d{2})\b(?!\/)/i);
  if (!rangeMatch) {
    return null;
  }

  const first = Number.parseInt(rangeMatch[1] ?? "", 10);
  const second = Number.parseInt(rangeMatch[2] ?? rangeMatch[1] ?? "", 10);
  if (!Number.isFinite(first) || !Number.isFinite(second)) {
    return null;
  }

  return {
    min: Math.min(first, second),
    max: Math.max(first, second),
    matchedText: rangeMatch[0],
  };
}

function normalizePokemonPlural(value: string) {
  return value.replace(/\bpikachus\b/gi, "pikachu");
}

function parseArtistIntent(query: string) {
  const artistPatterns = [
    /\b(?:illustrated|drawn|art)\s+by\s+([a-z0-9 .'-]+?)(?=\s+(?:from|between|with|that|which|and|19\d{2}|20\d{2})\b|$)/i,
    /\b(?:artist|illustrator)\s+([a-z0-9 .'-]+?)(?=\s+(?:from|between|with|that|which|and|19\d{2}|20\d{2})\b|$)/i,
  ];

  for (const pattern of artistPatterns) {
    const artistMatch = query.match(pattern);
    if (!artistMatch) {
      continue;
    }

    const artist = normalizeWhitespace(artistMatch[1] ?? "");
    if (artist) {
      return {
        artist,
        matchedText: artistMatch[0],
      };
    }
  }

  return null;
}

function parseImageStateIntent(query: string): SmartSearchIntent["imageState"] {
  if (/\b(no|missing|without)\s+(?:exact\s+)?images?\b/i.test(query) || /\bvariant\s+image\s+pending\b/i.test(query)) {
    return "missing";
  }
  if (/\brepresentative\s+images?\b/i.test(query)) {
    return "representative";
  }
  if (/\bexact\s+images?\b/i.test(query)) {
    return "exact";
  }
  return undefined;
}

function parseOwnedStateIntent(query: string): SmartSearchIntent["ownedState"] {
  if (/\b(?:not\s+owned|don'?t\s+own|do\s+not\s+own|missing\s+from\s+(?:my\s+)?(?:vault|collection))\b/i.test(query)) return "missing";
  if (/\b(missing|not\s+owned|dont\s+own|do\s+not\s+own|need)\b.*\b(vault|collection|cards?)\b/i.test(query) || /\bmissing\s+from\s+my\s+vault\b/i.test(query)) {
    return "missing";
  }
  if (/\b(i\s+own|owned|in\s+my\s+vault|my\s+vault|my\s+collection)\b/i.test(query)) {
    return "owned";
  }
  return undefined;
}

export function buildSmartSearchIntent(rawQuery: string, options: { gameScope?: PublicGameScope; protectedPhrases?: string[] } = {}): SmartSearchIntent {
  const originalQuery = normalizeWhitespace(rawQuery);
  const exactGvId = normalizeExactGvId(originalQuery);
  if (exactGvId) {
    // Finish words and set names inside an identifier are not query filters.
    return {
      originalQuery,
      residualQuery: exactGvId,
      finishKeys: [],
      stampLabels: [],
      interpretedLabels: [],
      unrecognizedTerms: [],
      unappliedLabels: [],
    };
  }
  let residual = normalizePokemonPlural(originalQuery);
  const literalArtist = recognizeLiteralArtist(residual);
  if (literalArtist) residual = residual.replace(literalArtist.matchedText, " ");
  const queryFilters: SearchQueryFilter[] = [];
  const literalText: string[] = [];
  const quotedLiteralIndexes = new Set<number>();
  residual = residual.replace(/"([^"\n]*)"/g, (_, text: string) => {
    literalText.push(text);
    quotedLiteralIndexes.add(literalText.length - 1);
    return `__literal${literalText.length - 1}__`;
  });
  // Catalog set names may contain years, numbers or finish words. Interpret
  // them as one name rather than manufacturing extra constraints from them.
  for (const phrase of options.protectedPhrases ?? []) {
    const escaped = normalizeWhitespace(phrase).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filters = (options.gameScope ?? "pokemon") === "pokemon" ? readCollectorCardQueryFilters(residual, true) : [];
    let protectedOnce = false;
    residual = residual.replace(new RegExp(escaped, "gi"), (text, index: number) => {
      if (protectedOnce || isCollectorCardQuerySubphrase(filters, index, text.length)) return text;
      protectedOnce = true;
      literalText.push(text);
      return `__literal${literalText.length - 1}__`;
    });
  }
  const gameMatch = residual.match(/\b((?<!play )pok[eé]mon(?!\s+(?:cent(?:er|re)|together))|one\s+piece|mtg|magic:\s*the\s+gathering)\b/i);
  const gameScope: PublicGameScope | undefined = gameMatch
    ? /^pok/i.test(gameMatch[0]) ? "pokemon" : /^one/i.test(gameMatch[0]) ? "one_piece" : "mtg"
    : undefined;
  if (gameMatch) {
    queryFilters.push({ kind: "game", label: `Game: ${gameScope === "pokemon" ? "Pokémon" : gameScope === "mtg" ? "Magic: The Gathering" : "One Piece"}`, sourceText: gameMatch[0] });
    residual = residual.replace(gameMatch[0], " ");
  }
  const languageMatch = residual.match(/\b(english|japanese(?!\s+(?:card\s+)?back))\b/i);
  const languageScope = languageMatch ? /^english$/i.test(languageMatch[0]) ? "en" : "ja" : undefined;
  if (languageMatch) {
    queryFilters.push({ kind: "language", label: `Language: ${languageScope === "en" ? "English" : "Japanese"}`, sourceText: languageMatch[0] });
    residual = residual.replace(languageMatch[0], " ");
  }
  // Resolve the credit before removing years/finish words that may occur in it.
  // Preserve offsets while keeping the retailer phrase "Game Stop" from being
  // consumed as the partial artist credit "GAME FREAK inc.".
  const artistQuery = residual.replace(/\bgame\s+stop\b/gi, (value) => " ".repeat(value.length));
  const combinedArtist = literalArtist ?? ((gameScope ?? options.gameScope ?? "pokemon") === "pokemon" ? recognizeCombinedArtist(artistQuery) : null);
  if (combinedArtist) {
    if (!literalArtist) residual = residual.slice(0, combinedArtist.start) + " " + residual.slice(combinedArtist.end);
    queryFilters.push({ kind: "artist", label: `Artist: ${combinedArtist.artist}`, sourceText: combinedArtist.matchedText });
  }
  const interpretedLabels: string[] = queryFilters.map((filter) => filter.label);
  const finishKeys: string[] = [];
  const stampLabels: string[] = [];
  const unappliedLabels: string[] = [];

  const playable = /\bplayables?\b/i.test(residual) || undefined;
  if (playable) {
    interpretedLabels.push("Playable: Pokémon Standard");
    for (const sourceText of residual.match(/\bplayables?\b/gi) ?? []) {
      queryFilters.push({kind: "playable", label: "Playable: Pokémon Standard", sourceText});
    }
    residual = residual.replace(/\bplayables?\b/gi, " ").replace(/\bstandard\b/gi, " ");
  }

  const imageState = parseImageStateIntent(residual);
  if (imageState && imageState !== "any") {
    interpretedLabels.push(`Image: ${imageState === "missing" ? "Missing exact image" : imageState === "representative" ? "Representative image" : "Exact image"}`);
    for (const sourceText of residual.match(/\b(?:with\s+)?(?:no|missing|without)\s+(?:exact\s+)?images?\b|\b(?:with\s+)?variant\s+image\s+pending\b|\b(?:with\s+)?representative\s+images?\b|\b(?:with\s+)?exact\s+images?\b/gi) ?? []) {
      queryFilters.push({ kind: "image", label: `Image: ${imageState}`, sourceText });
    }
    residual = residual
      .replace(/\b(?:with\s+)?(?:no|missing|without)\s+(?:exact\s+)?images?\b/gi, " ")
      .replace(/\b(?:with\s+)?variant\s+image\s+pending\b/gi, " ")
      .replace(/\b(?:with\s+)?representative\s+images?\b/gi, " ")
      .replace(/\b(?:with\s+)?exact\s+images?\b/gi, " ");
  }

  const ownedState = parseOwnedStateIntent(residual);
  if (ownedState && ownedState !== "any") {
    interpretedLabels.push(ownedState === "owned" ? "Owned" : "Missing from vault");
    for (const sourceText of residual.match(/\bmissing\s+from\s+(?:my\s+)?(?:vault|collection)\b|\b(?:not\s+owned|don'?t\s+own|do\s+not\s+own|i\s+own|owned|in\s+my\s+vault|my\s+vault|my\s+collection)\b/gi) ?? []) {
      queryFilters.push({ kind: "owned", label: ownedState === "owned" ? "Owned" : "Missing from vault", sourceText });
    }
    residual = residual
      .replace(/\bmissing\s+from\s+(?:my\s+)?(?:vault|collection)\b/gi, " ")
      .replace(/\b(not\s+owned|don'?t\s+own|do\s+not\s+own|i\s+own|owned|in\s+my\s+vault|my\s+vault|my\s+collection)\b/gi, " ");
  }

  const yearRange = parseYearRange(residual);
  if (yearRange) {
    residual = residual.replace(yearRange.matchedText, " ");
    interpretedLabels.push(`${yearRange.min}-${yearRange.max}`);
    queryFilters.push({ kind: "year", label: `Year: ${yearRange.min === yearRange.max ? yearRange.min : `${yearRange.min}-${yearRange.max}`}`, sourceText: yearRange.matchedText });
  }

  const anyHolo = residual.match(/\bany\s+holos?\b/i);
  if (anyHolo) {
    finishKeys.push("holo", "reverse");
    interpretedLabels.push("Any holo (Holo or Reverse Holo)");
    queryFilters.push({ kind: "finish", label: "Finish: Holo or Reverse Holo", sourceText: anyHolo[0] });
    residual = residual.replace(anyHolo[0], " ");
  }

  // Specific stamps/errors take precedence over generic finish words.
  const stampPatterns = (gameScope ?? options.gameScope ?? "pokemon") === "pokemon"
    ? [...STAMP_PATTERNS, ...POKEMON_WB_SHORTHANDS]
    : STAMP_PATTERNS;
  for (const stamp of stampPatterns) {
    stamp.pattern.lastIndex = 0;
    // A bare non-holo describes a finish; the error requires its qualifier.
    if (stamp.label === "Non-Holo Error" && !/\bnon[-\s]?holo\s+errors?\b/i.test(residual)) continue;
    const found = residual.match(stamp.pattern);
    if (found) {
      stampLabels.push(stamp.label);
      interpretedLabels.push(stamp.label);
      for (const sourceText of found) queryFilters.push({ kind: "stamp", label: stamp.label, sourceText });
      residual = residual.replace(stamp.pattern, " ");
    }
  }

  for (const finish of FINISH_PATTERNS) {
    finish.pattern.lastIndex = 0;
    if (finish.pattern.test(residual)) {
      if (isStandaloneParallelCardName(residual, finish.key)) {
        continue;
      }
      finish.pattern.lastIndex = 0;
      finishKeys.push(finish.key);
      interpretedLabels.push(finish.label);
      for (const sourceText of residual.match(finish.pattern) ?? []) {
        queryFilters.push({ kind: "finish", label: `Finish: ${finish.label}`, sourceText });
      }
      residual = residual.replace(finish.pattern, " ");
    }
  }

  const artistIntent = combinedArtist ?? parseArtistIntent(residual);
  if (artistIntent) {
    if (!combinedArtist) {
      residual = residual.replace(artistIntent.matchedText, " ");
      queryFilters.push({ kind: "artist", label: `Artist: ${artistIntent.artist}`, sourceText: artistIntent.matchedText });
    }
    interpretedLabels.push(`Artist: ${artistIntent.artist}`);
  }

  for (const filler of FILLER_PHRASES) {
    residual = residual.replace(filler, " ");
  }

  residual = normalizeWhitespace(residual);

  let cameoSubject: string | undefined;
  const cameo = (gameScope ?? options.gameScope ?? "pokemon") === "pokemon"
    ? /^([\p{L}\p{N} .’'♀♂-]{1,64}?)\s+cameos?$/iu.exec(residual)
    : null;
  if (cameo) {
    cameoSubject = normalizeWhitespace(cameo[1]);
    const label = `Cameo: ${cameoSubject}`;
    queryFilters.push({ kind: "cameo", label, sourceText: cameo[0] });
    interpretedLabels.push(label);
    residual = "";
  }

  // These constraints remain in the resolver text, where catalog fields are
  // matched. Expose their individual removal without maintaining a second
  // client-side interpretation. Rare Candy is a card name, not a rarity filter.
  const collectorFilters = readCollectorCardQueryFilters(residual, (gameScope ?? options.gameScope ?? "pokemon") === "pokemon");
  let displayText = removeCollectorCardQueryFilters(residual, collectorFilters);
  for (const filter of collectorFilters) {
    queryFilters.push({ kind: filter.kind, label: filter.label, sourceText: filter.sourceText });
  }
  for (const match of residual.matchAll(/(?:^|\s)(#?\d+(?:\/\d+)?)(?=\s|$)/g)) {
    queryFilters.push({ kind: "number", label: `Number: ${match[1]}`, sourceText: match[1] });
    displayText = displayText.replace(match[1], " ");
  }
  displayText = normalizeWhitespace(displayText);
  const restoreLiterals = (value: string, preserveQuotes = false) => value.replace(/__literal(\d+)__/g, (_, index: string) => {
    const text = literalText[Number(index)] ?? "";
    return preserveQuotes && quotedLiteralIndexes.has(Number(index)) ? `"${text}"` : text;
  });
  // Display text remains readable; discovery retains the user's literal syntax
  // so later collector parsing cannot reinterpret quoted SIR or Full Art text.
  const discoveryQuery = restoreLiterals(residual, true);
  residual = restoreLiterals(residual);
  displayText = restoreLiterals(displayText);

  const replaceSource = (source: string, replacement = "") => {
    const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    return normalizeWhitespace(originalQuery.replace(new RegExp(`(?<![\\p{L}\\p{N}_/])${escaped}(?![\\p{L}\\p{N}_/])`, "iu"), replacement));
  };

  return {
    originalQuery,
    residualQuery: residual,
    ...(discoveryQuery !== residual ? { discoveryQuery } : {}),
    cameoSubject,
    releaseYearMin: yearRange?.min,
    releaseYearMax: yearRange?.max,
    finishKeys: unique(finishKeys),
    artist: artistIntent?.artist,
    artistNames: combinedArtist?.names,
    artistCorrection: combinedArtist?.correction,
    originalSpellingQuery: combinedArtist?.correction
      ? replaceSource(combinedArtist.matchedText, `artist: "${combinedArtist.correction.original}"`) : undefined,
    artistChoices: combinedArtist && combinedArtist.names.length > 1
      ? combinedArtist.names.map((name) => ({ name, query: replaceSource(combinedArtist.matchedText, name) })) : undefined,
    queryFilters: [
      ...queryFilters.map((filter) => ({ ...filter, queryWithout: replaceSource(filter.sourceText) })),
      ...(displayText && queryFilters.length ? [{ kind: "text" as const, label: `Text: ${displayText}`, sourceText: displayText,
        queryWithout: queryFilters.map((filter) => filter.sourceText).join(" ") }] : []),
    ],
    gameScope,
    languageScope,
    imageState,
    ownedState,
    playable,
    stampLabels: unique(stampLabels),
    interpretedLabels: unique(interpretedLabels),
    unrecognizedTerms: [],
    unappliedLabels,
  };
}
