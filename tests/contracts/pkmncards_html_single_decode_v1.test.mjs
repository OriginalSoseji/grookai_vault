import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const text=fs.readFileSync(new URL('../../scripts/audits/english_master_index_pkmncards_identity_gap_acquisition_v1.mjs',import.meta.url),'utf8');
const start=text.indexOf('function decodeHtml(value) {');
const end=text.indexOf('\nfunction namesCompatible',start);
const decode=vm.runInNewContext('('+text.slice(start,end)+')');
test('ordinary card names and singly encoded title text preserve identity',()=>{
  for(const [input,expected]of[['Mewtwo &amp; Mew-GX','Mewtwo & Mew-GX'],['Farfetch&#039;d',"Farfetch'd"],['Team Magma &amp; Team Aqua','Team Magma & Team Aqua'],['&#65;&#x42;&#X43;','ABC'],['&quot;A&quot; &apos;B&apos; &lt;C&gt;','"A" \'B\' <C>']])assert.equal(decode(input),expected);
});
test('an ampersand entity cannot activate a second named decode',()=>{
  assert.equal(decode('&amp;lt;script&amp;gt;'),'&lt;script&gt;');
  assert.equal(decode('&amp;quot;quoted&amp;quot;'),'&quot;quoted&quot;');
});
test('decimal and hexadecimal ampersands also decode only once',()=>{
  assert.equal(decode('&#38;lt;script&#38;gt;'),'&lt;script&gt;');
  assert.equal(decode('&#x26;lt;script&#X26;gt;'),'&lt;script&gt;');
});
test('unknown entities and existing literal entity text remain unmodified',()=>{
  assert.equal(decode('A &unknown; B &AMP; C &amp;#65;'),'A &unknown; B &AMP; C &#65;');
  assert.equal(decode(null),'');
});
