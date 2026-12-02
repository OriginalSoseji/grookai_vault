import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const web = path.resolve('apps/web/src');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const module = { exports: {} }; cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: (id) => {
    let target = id.startsWith('@/') ? path.join(web, id.slice(2)) : path.resolve(path.dirname(file), id);
    if (!fs.existsSync(target)) target += '.ts';
    return load(target);
  } }, { filename: file });
  return module.exports;
}
const { buildSmartSearchIntent: parse } = load(path.join(web, 'lib/search/smartSearchIntent.ts'));
const plain = (value) => JSON.parse(JSON.stringify(value));

test('Pokemon WB shorthand uses the existing governed stamp family and specific error states', () => {
  for (const [query, label, residual] of [
    ['WB', 'WB Kids Stamp', ''],
    ['wb stamped', 'WB Kids Stamp', ''],
    ['WB promos Pikachu', 'WB Kids Stamp', 'Pikachu'],
    ['inverted WB Pikachu', 'Inverted WB Kids Stamp', 'Pikachu'],
    ['missing WB Dragonite', 'Missing WB Kids Stamp', 'Dragonite'],
    ['WB Kids Stamp Pikachu', 'WB Kids Stamp', 'Pikachu'],
  ]) {
    const result = parse(query, { gameScope: 'pokemon' });
    assert.deepEqual(plain(result.stampLabels), [label], query);
    assert.equal(result.residualQuery, residual, query);
    const chip = result.queryFilters.find(filter => filter.kind === 'stamp');
    assert.ok(chip, query);
    assert.deepEqual(plain(parse(chip.queryWithout, { gameScope: 'pokemon' }).stampLabels), [], query);
  }
});

test('WB shorthand preserves other games, quoted literals, identifiers and protected catalog phrases', () => {
  for (const [query, options, residual] of [
    ['WB', { gameScope: 'mtg' }, 'WB'],
    ['WB', { gameScope: 'one_piece' }, 'WB'],
    ['MTG WB', { gameScope: 'pokemon' }, 'WB'],
    ['One Piece WB', { gameScope: 'pokemon' }, 'WB'],
    ['"WB" Pikachu', { gameScope: 'pokemon' }, 'WB Pikachu'],
    ['WB-001', { gameScope: 'pokemon' }, 'WB-001'],
    ['WBé', { gameScope: 'pokemon' }, 'WBé'],
    ['WB', { gameScope: 'pokemon', protectedPhrases: ['WB'] }, 'WB'],
  ]) {
    const result = parse(query, options);
    assert.deepEqual(plain(result.stampLabels), [], query);
    assert.equal(result.residualQuery, residual, query);
  }
});

test('WB shorthand retains finish, year and unknown name constraints independently', () => {
  const result = parse('WB Pikachu unknown reverse holo 1999-2000', { gameScope: 'pokemon' });
  assert.deepEqual(plain(result.stampLabels), ['WB Kids Stamp']);
  assert.deepEqual(plain(result.finishKeys), ['reverse']);
  assert.equal(result.releaseYearMin, 1999);
  assert.equal(result.releaseYearMax, 2000);
  assert.equal(result.residualQuery, 'Pikachu unknown');
  const withoutStamp = parse(result.queryFilters.find(filter => filter.kind === 'stamp').queryWithout);
  assert.deepEqual(plain(withoutStamp.stampLabels), []);
  assert.deepEqual(plain(withoutStamp.finishKeys), ['reverse']);
  assert.equal(withoutStamp.residualQuery, 'Pikachu unknown');
});

test('artwork cameo intent is separate from card-name text and preserves finish/year filters', () => {
  for (const query of ['Gengar cameo', 'show me all Gengar cameos', 'Gengar cameos 2022-2024 reverse holo']) {
    const result = parse(query);
    assert.equal(result.cameoSubject, 'Gengar');
    assert.equal(result.residualQuery, '');
    assert.equal(result.queryFilters.find(f => f.kind === 'cameo').label, 'Cameo: Gengar');
  }
  const combined = parse('Gengar cameos 2022-2024 reverse holo');
  assert.deepEqual(plain(combined.finishKeys), ['reverse']);
  assert.equal(combined.releaseYearMin, 2022); assert.equal(combined.releaseYearMax, 2024);
  assert.equal(parse('Gengar').cameoSubject, undefined);
  assert.equal(parse('"Gengar cameo"').cameoSubject, undefined);
  assert.equal(parse('Gengar cameo', { gameScope: 'one_piece' }).cameoSubject, undefined);
  const byArtist = parse('Gengar cameo Ken Sugimori');
  assert.equal(byArtist.cameoSubject, 'Gengar');
  assert.equal(byArtist.artist, 'Ken Sugimori');
});

test('image filters consume their connecting word without losing card names', () => {
  for (const [query, state, residual] of [
    ['all cards with no exact image', 'missing', ''],
    ['Pikachu with missing images', 'missing', 'Pikachu'],
    ['Pikachu with exact images', 'exact', 'Pikachu'],
    ['Pikachu with representative image', 'representative', 'Pikachu'],
  ]) {
    const intent = parse(query);
    assert.equal(intent.imageState, state, query);
    assert.equal(intent.residualQuery, residual, query);
    const image = intent.queryFilters.find(filter => filter.kind === 'image');
    assert.match(image.sourceText, /^with /i);
    assert.equal(parse(image.queryWithout).imageState, undefined);
    assert.doesNotMatch(parse(image.queryWithout).residualQuery, /\bwith\b/i);
  }
  assert.equal(parse('"With No Exact Image"').residualQuery, 'With No Exact Image');
});

test('Game Stop is a retailer phrase, while a separate artist retains its exact span', () => {
  for (const q of ['gamestop', 'Game Stop', 'GAME STOP stamped']) {
    const result = parse(q);
    assert.equal(result.artist, undefined);
    assert.deepEqual(plain(result.stampLabels), ['GameStop Stamp']);
    assert.equal(result.residualQuery, '');
    const chip = result.queryFilters.find(f => f.kind === 'stamp');
    assert.deepEqual(plain(parse(chip.queryWithout).stampLabels), []);
  }
  const combined = parse('Game Stop Naoyo Kimura Dragonite');
  assert.equal(combined.artist, 'Naoyo Kimura');
  assert.equal(combined.residualQuery, 'Dragonite');
  assert.deepEqual(plain(combined.stampLabels), ['GameStop Stamp']);
});

test('artist, card and finish combine independently of order, case and commas', () => {
  for (const q of ['Yuka Morii Wurmple reverse holo', 'Wurmple reverse holo Yuka Morii',
    'reverse holo, Wurmple, YUKA MORII', 'artist Yuka Morii Wurmple reverse holo',
    'Wurmple illustrated by Yuka Morii reverse holo', 'Morii Wurmple reverse holo']) {
    const result = parse(q);
    assert.equal(result.artist, 'Yuka Morii', q);
    assert.equal(result.residualQuery.toLowerCase(), 'wurmple', q);
    assert.deepEqual(plain(result.finishKeys), ['reverse'], q);
    assert.deepEqual(plain(result.artistNames), ['Yuka Morii'], q);
  }
});

test('a high confidence full-name typo has a visible reversible correction', () => {
  const result = parse('Yuka Morri Wurmple');
  assert.equal(result.artist, 'Yuka Morii');
  assert.equal(result.residualQuery, 'Wurmple');
  assert.deepEqual(plain(result.artistCorrection), { original: 'Yuka Morri', corrected: 'Yuka Morii' });
  const literal = parse('"Yuka Morri" Wurmple');
  assert.equal(literal.artist, undefined);
  assert.equal(literal.residualQuery, 'Yuka Morri Wurmple');
});

test('partial first names retain ambiguity instead of arbitrarily selecting an artist', () => {
  const result = parse('Yuka, wurmple, holo');
  assert.equal(result.artist, 'Yuka');
  assert.deepEqual(plain(result.artistNames), ['Yuka Morii', 'Yuka Tanaka']);
  assert.equal(result.residualQuery, 'wurmple');
  assert.deepEqual(plain(result.finishKeys), ['holo']);
});

test('correction undo restores the literal artist while retaining the other constraints', () => {
  const corrected = parse('Wurmple Yuka Morri reverse holo');
  const restored = parse(corrected.originalSpellingQuery);
  assert.equal(restored.artist, 'Yuka Morri');
  assert.deepEqual(plain(restored.artistNames), ['Yuka Morri']);
  assert.equal(restored.artistCorrection, undefined);
  assert.equal(restored.residualQuery, 'Wurmple');
  assert.deepEqual(plain(restored.finishKeys), ['reverse']);
  const chip = restored.queryFilters.find((filter) => filter.kind === 'artist');
  assert.equal(parse(chip.queryWithout).artist, undefined);
  assert.equal(parse(chip.queryWithout).residualQuery, 'Wurmple');
  assert.equal(parse('artist: "Yuka Morri" Wurmple').artist, 'Yuka Morri');
  assert.equal(parse('"Yuka Morri" Wurmple').artist, undefined);
});

test('normal, holo, reverse holo and explicit any holo have disjoint intended meanings', () => {
  for (const [term, keys] of [['non-holo', ['normal']], ['non holo', ['normal']], ['holo', ['holo']],
    ['reverse holo', ['reverse']], ['any holo', ['holo', 'reverse']]]) {
    const result = parse(`Yuka Morii Wurmple ${term}`);
    assert.deepEqual(plain(result.finishKeys), keys, term);
    assert.equal(result.residualQuery, 'Wurmple', term);
    assert.deepEqual(plain(result.stampLabels), [], term);
  }
  const error = parse('Wurmple non-holo error');
  assert.deepEqual(plain(error.finishKeys), []);
  assert.deepEqual(plain(error.stampLabels), ['Non-Holo Error']);
});

test('single years and year ranges combine; artist credits and exact IDs are protected', () => {
  const result = parse('2007 Yuka Morii Wurmple');
  assert.equal(result.releaseYearMin, 2007); assert.equal(result.releaseYearMax, 2007);
  assert.equal(result.residualQuery, 'Wurmple');
  const range = parse('Yuka Morii Wurmple 2010-2007');
  assert.equal(range.releaseYearMin, 2007); assert.equal(range.releaseYearMax, 2010);
  for (const q of ['GV-PK-MEW-001-REVERSE-HOLO', 'GV-PK-WCD-2023-PSYCHIC_ELEGANCE-17-BRILLIANT_STARS-137-COLLAPSED_STADIUM']) {
    const exact = parse(q); assert.equal(exact.residualQuery, q); assert.equal(exact.artist, undefined);
    assert.equal(exact.releaseYearMin, undefined); assert.deepEqual(plain(exact.finishKeys), []);
  }
});

test('ordinary names, literal card names and unknown descriptions survive interpretation', () => {
  for (const q of ['Pikachu', 'Charizard', 'N', 'Master Ball', 'Poke Ball', 'Pikachu 58', 'sv1 25']) {
    const result = parse(q); assert.equal(result.artist, undefined, q); assert.equal(result.residualQuery, q, q);
  }
  assert.equal(parse('Yuka Morii Wurmple sparkly lightning background').residualQuery, 'Wurmple sparkly lightning background');
  assert.equal(parse('Yuka Morii "Master Ball"').residualQuery, 'Master Ball');
});

test('removing a collector number cannot change digits in a release year', () => {
  const result = parse('Yuka Morii 2007 Wurmple 7 reverse holo');
  const number = result.queryFilters.find((filter) => filter.kind === 'number');
  assert.equal(number.queryWithout, 'Yuka Morii 2007 Wurmple reverse holo');
});

test('game, language, numeric fractions and stamp phrases retain their meaning', () => {
  const result = parse('Japanese Pokemon Yuka Morii Wurmple 7/1019 reverse-holo');
  assert.equal(result.gameScope, 'pokemon'); assert.equal(result.languageScope, 'ja');
  assert.equal(result.residualQuery, 'Wurmple 7/1019');
  assert.deepEqual(plain(result.finishKeys), ['reverse']);
  assert.equal(parse('Pikachu Play Pokemon stamp').gameScope, undefined);
  assert.deepEqual(plain(parse('Pikachu Play Pokemon stamp').stampLabels), ['Play Pokémon Stamp']);
  assert.equal(parse('Yuka Morii Wurmple #2007').releaseYearMin, undefined);
  assert.equal(parse('Yuka Morii Wurmple 2007/2020').releaseYearMin, undefined);
  assert.equal(parse('MTG Lightning Bolt').gameScope, 'mtg');
});

test('negative ownership does not become positive ownership', () => {
 for (const q of ["Yuka Morii Wurmple not owned", "Yuka Morii Wurmple don't own", "Yuka Morii Wurmple missing from my collection"]) { const i=parse(q);assert.equal(i.ownedState,'missing');assert.equal(i.residualQuery,'Wurmple');assert.ok(i.queryFilters.some(f=>f.kind==='owned')); }
});

test('Master Ball remains a card name alongside rarity, number and set constraints', () => {for(const q of ['Master Ball common 2024', 'Master Ball Base Set 7', 'Poke Ball uncommon']){const i=parse(q);assert.equal(i.finishKeys.length,0,q);assert.match(i.residualQuery,/ball/i);}});

test('explicit artists outside the inventory remain constraints alongside a cameo subject',()=>{
 const intent=parse('Gengar cameo artist Nobody');
 assert.equal(intent.cameoSubject,'Gengar');assert.equal(intent.artist,'Nobody');
 assert.equal(intent.artistNames,undefined);
 assert.ok(intent.queryFilters.some(f=>f.kind==='artist'&&f.label==='Artist: Nobody'));
 assert.equal(intent.residualQuery,'');
});
