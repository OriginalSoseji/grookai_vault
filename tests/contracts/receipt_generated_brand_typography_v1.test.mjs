import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReceipt,receiptText,receiptHtml} from '../../apps/web/src/lib/receipts/receiptBook.mjs';
const receipt=()=>createReceipt({storeName:"Grookai's Fixture Shop",confirmed:true,method:'Cash',customer:{name:'Fixture customer',email:'',phone:'',wants:'',notes:''},items:[{description:'Synthetic card',quantity:'1',price:'12.34'}],discount:'0',tax:'0',note:''},'bfbe9e7a-8550-4cb3-b0d9-8ba33d2dd373','2026-12-01T18:00:00.000Z');
test('standalone receipt embeds the approved full-glyph Roboto face without a font download',()=>{
 const html=receiptHtml(receipt()),matches=[...html.matchAll(/url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g)];assert.equal(matches.length,1);const font=Buffer.from(matches[0][1],'base64');assert.equal(font.subarray(0,4).toString(),'wOF2');assert.equal(font.readUInt32BE(8),font.length);assert.equal(createHash('sha256').update(font).digest('hex'),'67a5b7b3fdad45c74c526242799fb2a95c251a29666f99d2f8b26d1cb118eba0');assert.match(html,/font-family:"Roboto",sans-serif/);assert.match(html,/font-weight:400/);assert.match(html,/font-synthesis:none/);assert.doesNotMatch(html,/system-ui|fonts\.googleapis|fonts\.gstatic|src:local\(/);assert.ok(Buffer.byteLength(html)<110000);assert.match(html,/Apache License/);
});
test('payment disclaimer uses canonical product casing and preserves the external-payment boundary',()=>{
 const value=receipt(),text=receiptText(value);assert.match(text,/not a grookai-processed payment/);assert.doesNotMatch(text,/not a Grookai-processed payment/);assert.match(text,/Payment received and recorded by the vendor/);assert.equal(value.totalMinor,1234);assert.equal(value.method,'Cash');
});
test('canonical fixed copy does not rewrite merchant names or saved receipt identity',()=>{
 const value=receipt();assert.equal(value.storeName,"Grookai's Fixture Shop");assert.match(receiptHtml(value),/Grookai&#39;s Fixture Shop/);assert.equal(value.id,'bfbe9e7a-8550-4cb3-b0d9-8ba33d2dd373');assert.match(receiptText(value),/\$12\.34/);
});
test('untrusted merchant text stays escaped outside the trusted bundled typography',()=>{
 const value={...receipt(),storeName:'<img src=x onerror=alert(1)>',note:'</pre><script>alert(1)</script>'};const html=receiptHtml(value);assert.doesNotMatch(html,/<script|<img/);assert.match(html,/&lt;script&gt;/);assert.equal((html.match(/@font-face/g)||[]).length,1);
});
