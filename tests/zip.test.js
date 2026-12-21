import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {readInstagramZip,readExportInputs,crc32} from '../zip.js';
import {parseExportFiles} from '../core.js';
function makeZip(entries) {
  const chunks=[],directory=[];let offset=0;
  for(const e of entries){
    const name=Buffer.from(e.name),data=Buffer.from(JSON.stringify(e.data)),method=e.stored?0:8;
    const compressed=method===0?data:deflateRawSync(data),crc=crc32(data);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
    chunks.push(local,name,compressed);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);directory.push(central,name);offset+=local.length+name.length+compressed.length;
  }
  const dir=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...chunks,dir,end]);
}
const rel=name=>({string_list_data:[{value:name,href:'https://www.instagram.com/'+name+'/'}]});
const files=[
  {name:'connections/followers_and_following/followers_1.json',data:[rel('alice')],stored:true},
  {name:'connections/followers_and_following/following.json',data:{relationships_following:[rel('bob'),rel('alice')]}},
  {name:'messages/inbox/private.json',data:{private:true}}
];
test('local ZIP import reads only relationship JSON and supports stored and deflated entries',async()=>{
  const input=new File([makeZip(files)],'instagram.zip');
  const entries=await readExportInputs([input]);
  assert.equal(entries.length,2);
  const lists=parseExportFiles(entries);
  assert.deepEqual(lists.followers.map(x=>x.username),['alice']);
  assert.deepEqual(lists.following.map(x=>x.username),['alice','bob']);
});
test('damaged ZIP and multiple account folders fail safely',async()=>{
  const corrupt=makeZip(files);corrupt[30+Buffer.byteLength(files[0].name)]^=1;
  await assert.rejects(readInstagramZip(new Blob([corrupt])),/integrity/);
  const mixed=makeZip([...files,{name:'other/followers_and_following/followers_2.json',data:[rel('carl')]}]);
  await assert.rejects(readInstagramZip(new Blob([mixed])),/Multiple account/);
});
test('ZIP and extracted JSON cannot be mixed',async()=>{
  await assert.rejects(readExportInputs([new File([makeZip(files)],'instagram.zip'),new File(['[]'],'followers_1.json')]),/one Instagram ZIP/);
});
