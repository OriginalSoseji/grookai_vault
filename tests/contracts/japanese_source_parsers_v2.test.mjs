import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseSerebiiJapaneseCardChecklist as oldSerebii} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/serebii_jp_v1.mjs';
import {parseSerebiiJapaneseCardChecklist as serebii,buildSerebiiJapaneseCardAssertion} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/serebii_jp_v2.mjs';
import {parseOfficialJapaneseCardDetail as oldDetail,parseOfficialJapaneseCardSearchPage as oldSearch,buildOfficialJapaneseCardAssertion as oldAssertion} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/official_jp_v1.mjs';
import {parseOfficialJapaneseCardDetail as detail,parseOfficialJapaneseCardSearchPage as search,buildOfficialJapaneseCardAssertion} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/official_jp_v2.mjs';
import {parseCardHarvestArgs,runOfficialJaCardHarvest} from '../../scripts/audits/japanese_master_index_v4/card_acquisition_harvest_v1.mjs';
import {buildArtifact,writeJsonArtifact} from '../../scripts/audits/japanese_master_index_v4/deterministic_artifact_v1.mjs';
const dir=new URL('../fixtures/japanese_source_parsers_v2/',import.meta.url),read=name=>fs.readFileSync(new URL(name,dir)),manifest=JSON.parse(read('MANIFEST.json')),sha=b=>createHash('sha256').update(b).digest('hex');
const pages=manifest.files.filter(f=>f.file.startsWith('OFFICIAL_PG961_PAGE_')).map(f=>search(read(f.file),'961',Number(/PAGE_(\d+)/.exec(f.file)[1])));

test('actual retained source fixture bytes and original receipt provenance are bound',()=>{
 assert.equal(manifest.files.length,13);for(const pin of manifest.files){assert.equal(sha(read(pin.file)),pin.sha256);assert.equal(read(pin.file).length,pin.bytes);}const original=manifest.files.find(f=>f.file==='serebii_dp_p.html').original_receipt.find(r=>r.file==='SEREBII_DP_P.html');assert.equal(original.status,200);assert.equal(original.sha256,sha(read('serebii_dp_p.html')));assert.equal(original.finished_at,'2026-12-15T20:02:59.283Z');
});
test('the retained old Serebii parser still refuses the alphanumeric DP-P denominator',()=>{
 assert.throws(()=>oldSerebii(read('serebii_dp_p.html'),'dp-ppromos'),/zero card rows/);
});
test('all127 explicit DP-P source coordinates parse without an invented numeric printed total',()=>{
 const parsed=serebii(read('serebii_dp_p.html'),'dp-ppromos');assert.equal(parsed.cards.length,127);assert.equal(new Set(parsed.cards.map(c=>c.source_external_id)).size,127);assert.deepEqual(parsed.cards.map(c=>c.card_number_numerator).sort((a,b)=>a-b),Array.from({length:127},(_,i)=>i+1));assert.ok(parsed.cards.every(c=>c.card_number_denominator===null&&c.source_set_code==='DP-P'&&c.source_fields.printed_promo_series_code==='DP-P'));assert.equal(parsed.cards[0].card_number_raw,'1');assert.equal(parsed.cards[0].english_display_name,'Riolu');assert.equal(parsed.cards.find(c=>c.card_number_numerator===4).english_display_name,'Lucario Lv. X');assert.equal(parsed.cards.find(c=>c.card_number_numerator===109).english_display_name,"Real World's Giratina");
});
test('a repeated real checklist detail identity remains a refusal',()=>{
 const html=read('serebii_dp_p.html').toString('utf8').replaceAll('/dp-ppromos/002.shtml','/dp-ppromos/001.shtml');assert.throws(()=>serebii(html,'dp-ppromos'),/repeats card/);
});
test('promo assertion keeps the actual series code and derives no finish',()=>{
 const checklist=serebii(read('serebii_dp_p.html'),'dp-ppromos'),row=buildSerebiiJapaneseCardAssertion({card:checklist.cards[0],checklist,workItem:{registry_key:'jpn-release-e77abe6451c1bc0a',source_native_name:'DP-P Promotional Cards'},snapshotMetadata:{fetched_at:'2026-12-15T20:02:59.283Z',body_sha256:sha(read('serebii_dp_p.html'))},rawSnapshotRef:'tests/fixtures/japanese_source_parsers_v2/serebii_dp_p.html'});assert.equal(row.parser_version,'JPN-MASTER-INDEX-SEREBII-JP-CARD-PARSER-V2');assert.equal(row.source_set_code,'DP-P');assert.equal(row.card_number_denominator,null);assert.equal(row.printed_name,null);assert.deepEqual(row.finish_labels,[]);
});
test('actual Mega marker is retained in both official search and detail names',()=>{
 const bytes=read('official_50732.html');assert.equal(oldDetail(bytes,'50732').printed_name,'サーナイトEX');const card=detail(bytes,'50732'),brief=pages.flatMap(p=>p.cards).find(c=>c.card_id==='50732');assert.equal(card.printed_name,'MサーナイトEX');assert.equal(brief.printed_name,'MサーナイトEX');assert.equal(brief.source_fields.card_name_alt_text,'メガサーナイトEX');assert.deepEqual(card.source_fields.name_semantic_markers,['pcg-megamark:M']);assert.equal(card.hp,210);assert.equal(card.source_fields.card_kind_observed,'pokemon');
});
test('all172 actual official product rows are retained with unique source identities',()=>{
 const cards=pages.flatMap(p=>p.cards);assert.equal(cards.length,172);assert.equal(new Set(cards.map(c=>c.card_id)).size,172);assert.ok(pages.every(p=>p.hit_count===172));
});
test('unknown and nested name markers cannot silently discard identity tokens',()=>{
 const original=read('official_50732.html').toString('utf8');assert.throws(()=>detail(original.replace('pcg-megamark','pcg-unreviewed'),'50732'),/unreviewed_semantic_marker/);const nested=original.replace('<span class="pcg pcg-megamark"></span>','<span class="wrapper"><span class="pcg pcg-megamark"></span></span>');assert.equal(detail(nested,'50732').printed_name,'MサーナイトEX');assert.throws(()=>detail(original.replace('<span class="pcg pcg-megamark"></span>','<img src="/unreviewed.png" alt="unknown">'),'50732'),/unreviewed_image_token/);
});
test('explicit source sections distinguish Trainer and Energy without treating missing HP as a type',()=>{
 assert.equal(detail(read('official_50742.html'),'50742').source_fields.card_kind_observed,'trainer');assert.equal(detail(read('official_50715.html'),'50715').source_fields.card_kind_observed,'trainer');const energy=detail(read('official_50745.html'),'50745');assert.equal(energy.source_fields.card_kind_observed,'energy');assert.equal(energy.card_number_raw,null);assert.equal(energy.card_number_denominator,null);const unknown=read('official_50745.html').toString('utf8').replace('<h2 class="mt20">基本エネルギー</h2>','<h2 class="mt20">ワザ</h2>');assert.notEqual(unknown,read('official_50745.html').toString('utf8'));assert.equal(detail(unknown,'50745').source_fields.card_kind_observed,'unresolved');
});
test('new official assertions bind the new parser without turning kind evidence into finish authority',()=>{
 const card=detail(read('official_50732.html'),'50732'),brief=pages.flatMap(p=>p.cards).find(c=>c.card_id==='50732'),product=pages[0],row=buildOfficialJapaneseCardAssertion({cardBrief:brief,detail:card,product,workItem:{registry_key:'jpn-release-092086b106771722'},snapshotMetadata:{fetched_at:manifest.files.find(f=>f.file==='official_50732.html').original_receipt.finished_at,body_sha256:sha(read('official_50732.html'))},rawSnapshotRef:'tests/fixtures/japanese_source_parsers_v2/official_50732.html',detailStatus:'fetched'});assert.equal(row.parser_version,'JPN-MASTER-INDEX-OFFICIAL-JP-CARD-PARSER-V4');assert.equal(row.printed_name,'MサーナイトEX');assert.equal(row.source_fields.card_kind_observed,'pokemon');assert.deepEqual(row.finish_labels,[]);assert.equal(row.card_number_raw,'156');
});

test('bounded new-version harvest retains an unselected prior-version source assertion byte-exact',async()=>{
 const temporaryRoot=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-source-version-union-'));
 try{
  const outputDirectory=path.join(temporaryRoot,'cards'),planPath=path.join(temporaryRoot,'plan.json'),workItem={lane_id:'official_jp_cards',disposition:'scheduled',source_container_id:'961',source_expected_card_count:null,source_native_name:'拡張パック「30th CELEBRATION」',registry_key:'jpn-release-092086b106771722'},first=pages[0].cards[0],fixture='official_'+first.card_id+'.html',receipt=manifest.files.find(f=>f.file===fixture).original_receipt,legacyReceipt=manifest.files.find(f=>f.file==='official_50732.html').original_receipt,at='2026-12-15T20:41:00.000Z';
  await writeJsonArtifact(planPath,buildArtifact({packageId:'TEST-SOURCE-VERSION-UNION',generatedAt:at,retrieval:{mode:'offline_test'},content:{work_items:[workItem]}}));
  const rawRoot=path.join(outputDirectory,'raw','official_jp_cards','961');
  function snapshot(directory,id,extension,bytes,url,time){const target=path.join(rawRoot,directory);fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,id+'_v1.'+extension),bytes);fs.writeFileSync(path.join(target,id+'_v1.http.json'),JSON.stringify({source_id:id,fetched_at:time,byte_size:bytes.length,body_sha256:sha(bytes),http_status:200,request_url:url}));}
  for(const file of manifest.files.filter(f=>f.file.startsWith('OFFICIAL_PG961_PAGE_'))){const n=Number(/PAGE_(\d+)/.exec(file.file)[1]);snapshot('pages','search_page_'+n,'json',read(file.file),file.original_receipt.url,file.original_receipt.finished_at);}
  snapshot('details','card_'+first.card_id,'html',read(fixture),receipt.url,receipt.finished_at);
  snapshot('details','card_50732','html',read('official_50732.html'),legacyReceipt.url,legacyReceipt.finished_at);
  const oldProduct=oldSearch(read('OFFICIAL_PG961_PAGE_4.json'),'961',4),legacy=oldAssertion({cardBrief:oldProduct.cards.find(c=>c.card_id==='50732'),detail:oldDetail(read('official_50732.html'),'50732'),product:oldProduct,workItem,snapshotMetadata:{fetched_at:legacyReceipt.finished_at,body_sha256:sha(read('official_50732.html'))},rawSnapshotRef:'raw/official_jp_cards/961/details/card_50732_v1.html',detailStatus:'captured'});
  await writeJsonArtifact(path.join(outputDirectory,'official_jp_card_assertions_v1.json'),buildArtifact({packageId:'TEST-PRIOR-V3-SOURCE',generatedAt:at,retrieval:{mode:'offline_test'},content:{assertions:[legacy]}}));
  const options=parseCardHarvestArgs(['--source','official_jp_cards','--offline','--output-dir',outputDirectory,'--plan',planPath,'--max-cards-per-container','1','--generated-at',at]),result=await runOfficialJaCardHarvest(options),rows=result.assertionArtifact.content.assertions;
  assert.equal(rows.length,2);assert.deepEqual(rows.find(r=>r.assertion_key===legacy.assertion_key),legacy);assert.ok(rows.some(r=>r.parser_version==='JPN-MASTER-INDEX-OFFICIAL-JP-CARD-PARSER-V4'));assert.equal(result.assertionArtifact.content.summary.retained_prior_assertion_count,1);assert.deepEqual(new Set(rows.map(r=>r.raw_snapshot_sha256)),new Set([sha(read(fixture)),sha(read('official_50732.html'))]));
 }finally{assert.ok(path.resolve(temporaryRoot).startsWith(path.resolve(os.tmpdir())+path.sep+'grookai-source-version-union-'));fs.rmSync(temporaryRoot,{recursive:true,force:true});}
});
