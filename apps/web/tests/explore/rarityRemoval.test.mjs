import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTestTypeScript } from "../../src/lib/playables/testTypeScriptLoader.mjs";

const { buildSmartSearchIntent } = loadTestTypeScript("lib/search/smartSearchIntent.ts");
const { default: CombinedSearchFilters } = loadTestTypeScript("components/explore/CombinedSearchFilters.tsx");

function removalLink(query, label) {
  const intent = buildSmartSearchIntent(query);
  const search = new URLSearchParams({ q: query, game: "pokemon", year: "2023", offset: "60" }).toString();
  const html = renderToStaticMarkup(createElement(CombinedSearchFilters, { intent, search, empty: false }));
  const anchor = html.match(/<a\b[^>]*>/g)?.find(tag => tag.includes(`aria-label="Remove ${label}"`));
  const href = anchor?.match(/\bhref="([^"]+)"/)?.[1];
  assert.ok(href, `Missing removal link for ${label}`);
  const url = new URL(href.replaceAll("&amp;", "&"), "https://example.test");
  assert.equal(url.pathname, "/explore");
  assert.equal(url.searchParams.has("offset"), false);
  assert.equal(url.searchParams.get("game"), "pokemon");
  assert.equal(url.searchParams.get("year"), "2023");
  return url.searchParams.get("q");
}

for (const [query, expected] of [
  ["Rare Candy rare", "Rare Candy"],
  ['"Rare Candy" rare', '"Rare Candy"'],
  ['Ultra "Rare Candy" rare', 'Ultra "Rare Candy"'],
  ['"Rare" RARE holo', '"Rare" holo'],
  ["rare Rare Candy", "Rare Candy"],
  ["Pikachu rare", "Pikachu"],
  ["rare", null],
]) {
  test(`Remove Rarity preserves the other search terms in ${query}`, () => {
    const retained = removalLink(query, "Rarity: rare");
    assert.equal(retained, expected);
    const next = buildSmartSearchIntent(retained ?? "");
    assert.equal(next.queryFilters.some(filter => filter.kind === "rarity"), false);
  });
}

for (const [query, expected] of [
  ['"Full Art" full art', '"Full Art"'],
  ['"Full-Art" full-art rare', '"Full-Art" rare'],
  ['full art "Full Art"', '"Full Art"'],
]) {
  test(`Remove Artwork preserves quoted text in ${query}`, () => {
    const retained = removalLink(query, "Artwork: Full Art");
    assert.equal(retained, expected);
    const next = buildSmartSearchIntent(retained);
    assert.equal(next.queryFilters.some(filter => filter.kind === "artwork"), false);
  });
}

test("removing another filter keeps both the card name and rarity", () => {
  assert.equal(removalLink("Rare Candy rare holo", "Finish: Holo"), "Rare Candy rare");
});
