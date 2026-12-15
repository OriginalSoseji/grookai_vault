import {parseFragment} from 'parse5';

// HTML attributes decode one entity layer. Escaping literal delimiter quotes
// keeps the value inside this attribute; decoded text is never parsed again.
export function decodeSerebiiHtmlAttributeV1(value){
 const encoded=String(value??'').replaceAll('"','&quot;');
 const node=parseFragment('<span data-source-value="'+encoded+'"></span>').childNodes[0];
 return node.attrs.find(a=>a.name==='data-source-value').value;
}

export function stripSerebiiHtmlTextV1(value){
 const fragment=parseFragment(String(value??''));
 function text(node){
  if(node.nodeName==='#text')return node.value;
  if(node.tagName==='script'||node.tagName==='style')return '';
  return(node.childNodes??[]).map(text).join(' ');
 }
 return text(fragment).replace(/\s+/g,' ').trim();
}
