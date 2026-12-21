import test from 'node:test';import assert from 'node:assert/strict';
import {decodeSerebiiHtmlAttributeV1 as decode,stripSerebiiHtmlTextV1 as strip} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/serebii_html_text_v1.mjs';
import {readExactSerebiiNameCaptionV3 as caption} from '../../scripts/audits/japanese_master_index_v4/card_source_adapters/serebii_jp_v3.mjs';

test('HTML attributes decode exactly one entity layer',()=>{assert.equal(decode('&#38;lt;script&#38;gt;'),'&lt;script&gt;');assert.equal(decode('&#38;amp;'),'&amp;');assert.equal(decode('A &amp; B &#x2640; &quot;C&quot;'),'A & B ♀ "C"');assert.equal(decode('literal "quoted" <value>'),'literal "quoted" <value>');});
test('HTML parser excludes script and style content with valid whitespace end tags',()=>{assert.equal(strip('<script>ignored</script ><style>ignored</style\n>Visible <span>Name</span>'),'Visible Name');assert.equal(strip('Before<script>ignored</script data-source="x">After'),'Before After');});
test('decoded angle-bracket text is retained as text and never parsed twice',()=>{assert.equal(strip('&lt;script&gt;visible name&lt;/script&gt;'),'<script>visible name</script>');assert.equal(strip('&#38;lt;b&#38;gt;'),'&lt;b&gt;');});
test('exact card captions preserve one entity layer while excluding executable-element text',()=>{const href='/card/test/001.shtml',result=caption('<a href="'+href+'">Pikachu &#38;amp; Raichu<script>not a name</script ></a>',href);assert.equal(result.name,'Pikachu &amp; Raichu');assert.deepEqual(result.unknown_image_tokens,[]);});
