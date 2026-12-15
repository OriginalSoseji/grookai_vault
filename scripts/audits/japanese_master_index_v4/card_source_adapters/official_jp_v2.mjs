import * as previous from './official_jp_v1.mjs';
import {normalizeJapaneseCardAssertion,assertJapaneseCardAssertion} from '../card_assertion_contract_v1.mjs';

// Previous parser and artifacts remain available byte-for-byte. This version
// retains the actual semantic Mega glyph instead of silently dropping it.
export const OFFICIAL_JP_CARD_PARSER_VERSION='JPN-MASTER-INDEX-OFFICIAL-JP-CARD-PARSER-V4';
export const OFFICIAL_JP_SOURCE_ID=previous.OFFICIAL_JP_SOURCE_ID;
export const OFFICIAL_JP_SOURCE_FAMILY=previous.OFFICIAL_JP_SOURCE_FAMILY;
export const officialContainerHealth=previous.officialContainerHealth;
const text=v=>String(v??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
function semanticNameMarkup(markup){
 const raw=String(markup??'');
 if(/<img\b/i.test(raw))throw new Error('official_name_unreviewed_image_token');
 const rendered=raw.replace(/<span\b(?<attrs>[^>]*)>(?<body>\s*)<\/span>/gi,(whole,attrs,body)=>{
  const classes=/\bclass="([^"]*)"/i.exec(attrs)?.[1].split(/\s+/)??[];
  if(classes.includes('pcg-megamark')){if(text(body))throw new Error('official_mega_marker_unexpected_text');return 'M';}
  if(classes.includes('pcg')&&!text(body))throw new Error('official_name_unreviewed_semantic_marker');
  return whole;
 });
 if(/<span\b[^>]*\bclass="[^"]*\bpcg(?:-|\s|")/i.test(rendered))throw new Error('official_name_unreviewed_semantic_marker');
 return rendered.replace(/<\/?span\b[^>]*>/gi,'');
}
export function parseOfficialJapaneseCardSearchPage(body,expectedProductId,expectedPage=null){
 const payload=typeof body==='string'||Buffer.isBuffer(body)?JSON.parse(String(body)):body;
 const sourceRows=new Map((payload.cardList??[]).map(r=>[String(r.cardID),r]));
 const rendered={...payload,cardList:(payload.cardList??[]).map(row=>({...row,cardNameViewText:semanticNameMarkup(row.cardNameViewText??row.cardNameAltText)}))};
 const parsed=previous.parseOfficialJapaneseCardSearchPage(rendered,expectedProductId,expectedPage);
 for(const card of parsed.cards){const row=sourceRows.get(card.card_id);if(/pcg-megamark/.test(row.cardNameViewText??''))card.source_fields.name_semantic_markers=['pcg-megamark:M'];}
 return parsed;
}
export function parseOfficialJapaneseCardDetail(body,expectedCardId){
 const html=Buffer.isBuffer(body)?body.toString('utf8'):String(body),match=/<h1\b[^>]*class="[^"]*\bHeading1\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
 const transformed=match?html.replace(match[0],match[0].replace(match[1],semanticNameMarkup(match[1]))):html;
 const detail=previous.parseOfficialJapaneseCardDetail(transformed,expectedCardId);
 const headings=[...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map(m=>text(m[1]));
 const trainer=headings.find(h=>['グッズ','サポート','スタジアム','ポケモンのどうぐ','トレーナー','トレーナーズ'].includes(h));
 const energy=headings.find(h=>['基本エネルギー','特殊エネルギー','エネルギー'].includes(h));
 const pokemon=Number.isSafeInteger(detail.hp)&&detail.hp>0&&['たね','1進化','2進化','レベルアップ','伝説','M進化','BREAK進化','V進化'].includes(String(detail.category??'').replace(/\s/g,''));
 if((trainer&&energy)||(pokemon&&(trainer||energy)))throw new Error('official_card_kind_conflicting_source_sections');
 detail.source_fields={...detail.source_fields,card_kind_observed:trainer?'trainer':energy?'energy':pokemon?'pokemon':'unresolved',card_kind_observation_basis:trainer??energy??(pokemon?{hp:detail.hp,category:detail.category}:null),card_kind_is_not_finish_authority:true};
 if(match&&/pcg-megamark/.test(match[1])){detail.source_fields.name_semantic_markers=['pcg-megamark:M'];detail.source_fields.printed_name_original_markup=match[1];}
 return detail;
}
export function buildOfficialJapaneseCardAssertion(options){
 const row=previous.buildOfficialJapaneseCardAssertion(options);
 return assertJapaneseCardAssertion(normalizeJapaneseCardAssertion({...row,parser_version:OFFICIAL_JP_CARD_PARSER_VERSION}));
}
