import {
  assertJapaneseCardAssertion,
  normalizeJapaneseCardAssertion,
} from '../card_assertion_contract_v1.mjs';

export const SEREBII_JP_CARD_PARSER_VERSION =
  'JPN-MASTER-INDEX-SEREBII-JP-CARD-PARSER-V3';
export const SEREBII_JP_SOURCE_ID = 'serebii_jp_cards';
export const SEREBII_JP_SOURCE_FAMILY = 'serebii_jp';

export function decodeSerebiiSourceTextV3(body, {contentType=null}={}) {
  if (!Buffer.isBuffer(body)) return {html:String(body),encoding:'already_decoded_string'};
  const declared = contentType?.match(/charset\s*=\s*["']?([a-z0-9_-]+)/i)?.[1]?.toLowerCase() ?? null;
  if (['iso-8859-1','latin1','windows-1252','cp1252'].includes(declared)) {
    return {html:new TextDecoder('windows-1252',{fatal:true}).decode(body),encoding:'windows-1252_from_declared_'+declared};
  }
  if (['utf-8','utf8'].includes(declared)) {
    return {html:new TextDecoder('utf-8',{fatal:true}).decode(body),encoding:'utf-8_from_declared_charset'};
  }
  if (declared) throw new Error('Serebii unsupported declared source encoding: '+declared);
  // Older synthetic/offline captures may omit headers. Retain their historical
  // UTF-8 decoding, but refuse any damaged caption below instead of guessing.
  return {html:body.toString('utf8'),encoding:'utf-8_without_declared_charset'};
}

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#039;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&eacute;', 'é')
    .replaceAll('&nbsp;', ' ');
}

function stripHtml(value) {
  return decodeHtml(
    String(value ?? '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

// A card's name can be plain text, nested font/span text, or text followed by
// an explicit semantic suffix image. Read only anchors to this exact detail.
// Thumbnail-only links and unknown name glyphs cannot manufacture a name.
export function readExactSerebiiNameCaptionV3(rowHtml, detailHref) {
  const escaped = detailHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<a\\s+href="${escaped}"[^>]*>(?<caption>[\\s\\S]*?)<\\/a>`, 'gi');
  const candidates = [];
  const knownFiles = new Set(['ex','ex2','gx','v','vmax','vstar','lvx','legend','break','star','prismstar','delta','tagteam']);
  const knownLabels = new Set(['ex','EX','GX','V','VMAX','VSTAR','LV.X','LV. X','Lv. X','LEGEND','BREAK','δ','★','☆','◇','TAG TEAM']);
  // These four exact source file/alt pairs were individually viewed. Preserve
  // printed G/C/FB badges and the official Prism Star symbol, never drop them.
  const reviewedBadges = new Map([['g|Galactic','G'],['c|Champion','C'],['fb|Frontier Brain','FB'],['prism|Prism','◇']]);
  const reviewedTypeSymbols = new Map([['fighting|Fighting','Fighting'],['darkness|Darkness','Darkness'],['fairy|Fairy','Fairy'],['grass|Grass','Grass'],['fire|Fire','Fire'],['water|Water','Water'],['electric|Electric','Electric'],['metal|Metal','Metal'],['psychic|Psychic','Psychic']]);
  const attribute = (html, name) => html.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'))?.[2] ?? null;
  for (const match of String(rowHtml).matchAll(pattern)) {
    const original = match.groups.caption;
    if (!stripHtml(original)) continue;
    const semantic = [], unknown = [];
    const text = original.replace(/<img\b[^>]*>/gi, tag => {
      const src = attribute(tag, 'src'), alt = decodeHtml(attribute(tag, 'alt')).trim();
      let url;
      try { url = new URL(src, 'https://www.serebii.net'); } catch { /* Unresolved below. */ }
      const file = url?.pathname.match(/^\/card\/image\/([a-z0-9]+)\.(?:png|gif|jpe?g)$/i)?.[1]?.toLowerCase();
      const token = {source_url: url?.href ?? src, alt};
      const reviewedBadge = reviewedBadges.get(file + '|' + alt);
      if (url?.protocol === 'https:' && url.hostname === 'www.serebii.net' && reviewedBadge) {
        semantic.push({...token,normalized_name_token:reviewedBadge,normalization_basis:'SEREBII_OBSERVED_NAME_BADGES_V1'});
        return ' ' + reviewedBadge + ' ';
      }
      const reviewedType = reviewedTypeSymbols.get(file + '|' + alt);
      if (url?.protocol === 'https:' && url.hostname === 'www.serebii.net' && reviewedType) {
        semantic.push({...token,normalized_name_token:reviewedType,normalization_basis:'SEREBII_EXPLICIT_ENERGY_NAME_SYMBOLS_V1'});
        return ' ' + reviewedType + ' ';
      }
      if (url?.protocol === 'https:' && url.hostname === 'www.serebii.net' && knownFiles.has(file) && knownLabels.has(alt)) {
        semantic.push(token);
        return ' ' + alt + ' ';
      }
      unknown.push(token);
      return ' ';
    });
    const name = stripHtml(text);
    if (name) candidates.push({name, semantic_image_tokens:semantic, unknown_image_tokens:unknown});
  }
  if (!candidates.length) return {name:null,semantic_image_tokens:[],unknown_image_tokens:[],unresolved_reason:'no_nonempty_exact_name_caption'};
  const names = new Set(candidates.map(c => c.name));
  const unknown = candidates.flatMap(c => c.unknown_image_tokens);
  const semantic = candidates.flatMap(c => c.semantic_image_tokens);
  if (candidates.some(c => c.name.includes('\uFFFD'))) return {name:null,semantic_image_tokens:semantic,unknown_image_tokens:unknown,unresolved_reason:'unresolved_caption_text_encoding'};
  if (names.size !== 1 || unknown.length) return {name:null,semantic_image_tokens:semantic,unknown_image_tokens:unknown,unresolved_reason:unknown.length?'unknown_semantic_name_image':'conflicting_exact_name_captions'};
  return {name:candidates[0].name,semantic_image_tokens:semantic,unknown_image_tokens:[],unresolved_reason:null};
}

function explicitCardComponents(rowHtml, numberMatch, caption) {
  const end = rowHtml.toLowerCase().indexOf('</td>', numberMatch.index);
  if (end < 0) throw new Error('Serebii number cell is not closed.');
  const cell = rowHtml.slice(numberMatch.index, end);
  const coordinates = cell.split(/<br\s*\/?>/i).flatMap(segment => {
    const m = segment.match(/^\s*(?<number>\d+)\s*\/\s*(?<total>\d+)\s*<img\b[^>]*src="(?<rarity>[^"]+)"[^>]*>(?<label>[\s\S]*)$/i);
    return m ? [{number:m.groups.number,total:Number(m.groups.total),rarity_image:m.groups.rarity,label:stripHtml(m.groups.label)}] : [];
  });
  if (coordinates.length <= 1) return [];
  const legend = coordinates.length === 2 && caption.semantic_image_tokens.some(t => t.alt === 'LEGEND') && coordinates[0].label.toLowerCase() === 'top' && coordinates[1].label.toLowerCase() === 'bottom';
  const vUnion = coordinates.length === 4 && /\bV-UNION\b/i.test(caption.name ?? '') && coordinates.every(c => c.label === '');
  if ((!legend && !vUnion) || new Set(coordinates.map(c=>c.total)).size !== 1 ||
      coordinates.some(c => !Number.isSafeInteger(Number(c.number)) || Number(c.number) <= 0) ||
      new Set(coordinates.map(c=>Number(c.number))).size !== coordinates.length) {
    throw new Error('Serebii unresolved compound printed-coordinate evidence.');
  }
  return coordinates.map(c=>({...c,structure:legend?'legend_top_bottom':'v_union_explicit_numbers_without_corner_labels'}));
}

function integerOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number.parseInt(String(value).replaceAll(',', ''), 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function absoluteUrl(value) {
  if (!value) return null;
  return new URL(decodeHtml(value), 'https://www.serebii.net').toString();
}

function rarityFromImage(value) {
  const match = String(value ?? '').match(/\/card\/image\/([^/?#]+)\.(?:png|gif|jpe?g)/i);
  if (!match) return null;
  return decodeURIComponent(match[1])
    .replaceAll(/[-_]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function parseSetMetadata(html, expectedSetId) {
  const name =
    stripHtml(
      html.match(/<div\s+align="center">\s*<h1>(?<name>[\s\S]*?)<\/h1>/i)
        ?.groups?.name,
    ) || null;
  const releaseDate =
    stripHtml(
      html.match(
        /<i>\s*Japanese Release Date:\s*<\/i>\s*(?<date>[^<]+)/i,
      )?.groups?.date,
    ) || null;
  const descriptionCount = integerOrNull(
    html.match(
      /<i>\s*Amount of Cards\s*<\/i>\s*:\s*(?:\?\?\s*)?\((?<count>\d+)\s+Normal/i,
    )?.groups?.count,
  );
  return {
    id: expectedSetId,
    name,
    release_date: releaseDate,
    declared_normal_card_count: descriptionCount,
  };
}

export function parseSerebiiJapaneseCardChecklist(body, expectedSetId, options={}) {
  const decoded = decodeSerebiiSourceTextV3(body,options), html = decoded.html;
  if (!expectedSetId) {
    throw new Error('Serebii Japanese checklist requires a set id.');
  }

  const set = parseSetMetadata(html, expectedSetId);
  const cards = [];
  const seen = new Set();
  const sourceRows = [];
  const escapedSetId = expectedSetId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rowPattern = new RegExp(
    `<tr\\b[^>]*>(?<body>[\\s\\S]*?<a\\s+href="/card/${escapedSetId}/(?<detail_id>[^"]+\\.shtml)"[\\s\\S]*?)<\\/tr>`,
    'gi',
  );

  for (const row of html.matchAll(rowPattern)) {
    const numberMatch = row.groups.body.match(
      new RegExp(
        `<a\\s+href="/card/${escapedSetId}/?"[^>]*>[\\s\\S]*?<br\\s*/?>\\s*(?<number>[^<]+?)\\s*\\/\\s*(?<total>\\d+|[A-Za-z]{1,4}-P)\\s*<img\\b[^>]*src="(?<rarity_image>[^"]+)"`,
        'i',
      ),
    );
    const detailMatch = row.groups.body.match(
      new RegExp(
        `<a\\s+href="(?<href>/card/${escapedSetId}/(?<detail_id>[^"]+\\.shtml))"[^>]*>\\s*<img\\b[^>]*src="(?<thumb>[^"]+)"`,
        'i',
      ),
    );
    if (!numberMatch?.groups?.number || !detailMatch?.groups?.href) continue;

    const cardNumberRaw = stripHtml(numberMatch.groups.number);
    const denominatorRaw = stripHtml(numberMatch.groups.total);
    const promoSeries = /^[A-Za-z]{1,4}-P$/.test(denominatorRaw) ? denominatorRaw : null;
    const total = promoSeries ? null : integerOrNull(denominatorRaw);
    const detailId = detailMatch.groups.detail_id.replace(/\.shtml$/i, '');
    const sourceExternalId = `${expectedSetId}:${detailId}`;
    if (seen.has(sourceExternalId.toLowerCase())) {
      throw new Error(
        `Serebii Japanese checklist repeats card ${sourceExternalId}.`,
      );
    }
    seen.add(sourceExternalId.toLowerCase());
    const caption = readExactSerebiiNameCaptionV3(row.groups.body, detailMatch.groups.href);
    const englishDisplayName = caption.name;
    const components = explicitCardComponents(row.groups.body, numberMatch, caption);
    const card = {
      source_external_id: sourceExternalId,
      source_url: absoluteUrl(detailMatch.groups.href),
      card_number_raw: cardNumberRaw,
      card_number_numerator: integerOrNull(cardNumberRaw),
      card_number_denominator: total,
      ...(promoSeries ? {source_set_code:promoSeries} : {}),
      english_display_name: englishDisplayName,
      rarity: rarityFromImage(numberMatch.groups.rarity_image),
      image_url: absoluteUrl(detailMatch.groups.thumb),
      source_fields: {
        detail_id: detailId,
        name_caption_parser: 'whole_exact_detail_anchor_v3',
        source_text_encoding: decoded.encoding,
        semantic_name_image_tokens: caption.semantic_image_tokens,
        unknown_name_image_tokens: caption.unknown_image_tokens,
        ...(caption.unresolved_reason ? {name_unresolved_reason:caption.unresolved_reason} : {}),
        ...(promoSeries ? {printed_denominator_raw:promoSeries,printed_promo_series_code:promoSeries,inventory_count_is_not_printed_total:true} : {}),
        rarity_image_url: absoluteUrl(numberMatch.groups.rarity_image),
        displayed_name_language: 'en',
        japanese_printed_name_available_on_checklist: false,
        coordinate_evidence_kind: 'community_checklist_displayed_coordinate',
        independently_verified_printed_coordinate: false,
      },
    };
    sourceRows.push(card);
    if (!components.length) cards.push(card);
    else for (const [index, component] of components.entries()) {
      const id = index === 0 ? sourceExternalId : sourceExternalId+':component:'+String(Number(component.number));
      if (index > 0) {if (seen.has(id.toLowerCase())) throw new Error('Serebii duplicate explicit component source identity.');seen.add(id.toLowerCase());}
      cards.push({...card,source_external_id:id,card_number_raw:component.number,card_number_numerator:Number(component.number),card_number_denominator:component.total,rarity:rarityFromImage(component.rarity_image),source_fields:{...card.source_fields,rarity_image_url:absoluteUrl(component.rarity_image),component_origin_source_external_id:sourceExternalId,explicit_printed_components:components,component_index:index,component_label:component.label||null,component_structure:component.structure,component_position_is_inferred:false,component_source_key_kind:index===0?'retained_original_detail_identity':'derived_from_explicit_additional_component_number',image_reference_covers_multiple_printed_components:true}});
    }
  }

  if (cards.length === 0) {
    throw new Error(
      `Serebii Japanese set ${expectedSetId} yielded zero card rows.`,
    );
  }
  for (const c of cards.filter(c=>Number.isInteger(c.source_fields.component_index)&&c.source_fields.component_index>0)) {
    if (sourceRows.some(row=>row.source_external_id!==c.source_fields.component_origin_source_external_id&&row.card_number_numerator===c.card_number_numerator&&row.card_number_denominator===c.card_number_denominator)) throw new Error('Serebii explicit component collides with a separate source row.');
  }
  return { set, cards, source_row_count:sourceRows.length, explicit_component_expansion_count:cards.length-sourceRows.length };
}

export function buildSerebiiJapaneseCardAssertion({
  card,
  checklist,
  workItem,
  snapshotMetadata,
  rawSnapshotRef,
}) {
  return assertJapaneseCardAssertion(
    normalizeJapaneseCardAssertion({
      source_id: SEREBII_JP_SOURCE_ID,
      source_family: SEREBII_JP_SOURCE_FAMILY,
      source_kind: 'structured_community_checklist',
      source_external_id: card.source_external_id,
      source_url: card.source_url,
      source_container_id: checklist.set.id,
      registry_key: workItem.registry_key,
      language: 'ja',
      parser_version: SEREBII_JP_CARD_PARSER_VERSION,
      retrieved_at: snapshotMetadata.fetched_at,
      raw_snapshot_ref: rawSnapshotRef.replaceAll('\\', '/'),
      raw_snapshot_sha256: snapshotMetadata.body_sha256,
      printed_name: null,
      english_display_name: card.english_display_name,
      card_number_raw: card.card_number_raw,
      card_number_numerator: card.card_number_numerator,
      card_number_denominator: card.card_number_denominator,
      source_set_code: card.source_set_code ?? null,
      source_set_name:
        checklist.set.name ?? workItem.source_native_name ?? null,
      rarity: card.rarity,
      image_urls: [card.image_url].filter(Boolean),
      release_date:
        checklist.set.release_date ?? workItem.source_release_date ?? null,
      source_fields: {
        ...card.source_fields,
        declared_normal_card_count:
          checklist.set.declared_normal_card_count,
        source_set_id: checklist.set.id,
      },
    }),
  );
}

export function serebiiContainerHealth({
  checklist,
  workItem,
  selectedCardCount,
  operatorCardLimit,
}) {
  const parsedCount = checklist.cards.length;
  const expected = integerOrNull(workItem.source_expected_card_count);
  const denominators = [
    ...new Set(
      checklist.cards
        .map((card) => card.card_number_denominator)
        .filter((value) => value !== null),
    ),
  ].sort((left, right) => left - right);
  let status = 'complete';
  const findings = [];

  if (expected !== null && parsedCount < expected) {
    status = 'source_count_mismatch';
    findings.push('checklist_rows_below_registry_expected_count');
  }
  if (expected !== null && parsedCount > expected) {
    findings.push('checklist_includes_secret_or_extra_numbered_cards');
  }
  if (
    checklist.set.declared_normal_card_count !== null &&
    expected !== null &&
    checklist.set.declared_normal_card_count !== expected
  ) {
    findings.push('page_normal_count_differs_from_registry_expected_count');
  }
  if (operatorCardLimit !== null && selectedCardCount < parsedCount) {
    status = 'operator_bounded_partial';
    findings.push('card_scope_limited_by_operator');
  }

  return {
    source_container_id: checklist.set.id,
    registry_key: workItem.registry_key,
    status,
    findings,
    source_expected_card_count: expected,
    page_declared_normal_card_count:
      checklist.set.declared_normal_card_count,
    parsed_card_row_count: parsedCount,
    parsed_source_reference_row_count: checklist.source_row_count ?? parsedCount,
    explicit_component_expansion_count: checklist.explicit_component_expansion_count ?? 0,
    selected_card_count: selectedCardCount,
    observed_denominators: denominators,
  };
}
