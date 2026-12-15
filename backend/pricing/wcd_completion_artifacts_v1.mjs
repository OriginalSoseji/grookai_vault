import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const inside=(root,target)=>{const relative=path.relative(root,target);return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));};
function missing(file){try{fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
export function createWcdCompletionArtifactDirectoryV1(sourceRoot,requested){
  const source=path.resolve(sourceRoot),physicalSource=fs.realpathSync.native(source),output=path.resolve(requested);
  assert.equal(inside(source,output),false,'WCD_OUTPUT_INSIDE_SOURCE');assert.equal(missing(output),true,'WCD_OUTPUT_ALREADY_EXISTS');
  let parent=path.dirname(output),nearest=parent;const absent=[];
  while(missing(nearest)){absent.unshift(path.basename(nearest));const next=path.dirname(nearest);assert.notEqual(next,nearest);nearest=next;}
  const physicalParent=path.join(fs.realpathSync.native(nearest),...absent);
  assert.equal(inside(physicalSource,physicalParent),false,'WCD_OUTPUT_REDIRECTED_INTO_SOURCE');
  fs.mkdirSync(parent,{recursive:true});assert.equal(inside(physicalSource,fs.realpathSync.native(parent)),false,'WCD_OUTPUT_REDIRECTED_INTO_SOURCE');
  fs.mkdirSync(output);return output;
}
export function writeWcdCompletionArtifactV1(directory,name,value){
  assert.match(name,/^[a-zA-Z0-9_.-]+$/);const fd=fs.openSync(path.join(directory,name),'wx',0o600);
  try{fs.writeFileSync(fd,Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
