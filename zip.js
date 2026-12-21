// Read only Instagram relationship JSON entries directly from a local ZIP.
// Uses browser-native Blob and DecompressionStream. No dependency or upload.
const MAX_ENTRY = 64 * 1024 * 1024;
const MAX_TOTAL = 128 * 1024 * 1024;
const MAX_DIRECTORY = 32 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true});
const view = bytes => new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
const u16=(v,i)=>v.getUint16(i,true);
const u32=(v,i)=>v.getUint32(i,true);
const relationshipName = name => {
  const path=name.replace(/\\/g,'/').split('/').filter(Boolean);
  const base=path.at(-1)?.toLowerCase();
  return /^(?:followers(?:_\d+)?|following)\.json$/.test(base||'') &&
    (path.length===1||path.slice(0,-1).some(x=>x.toLowerCase()==='followers_and_following'));
};
async function read(blob,offset,length) {
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+length>blob.size)throw Error('Invalid ZIP structure.');
  return new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer());
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;
});
export function crc32(bytes){
  let c=0xffffffff;
  for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
async function inflate(blob,size){
  let stream;
  try{stream=blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));}
  catch{throw Error('Your browser cannot decompress this ZIP. Extract it and select the relationship JSON files instead.');}
  const reader=stream.getReader();
  const output=new Uint8Array(size);
  let offset=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(offset+value.byteLength>size){await reader.cancel();throw Error('Invalid ZIP entry size.');}
      output.set(value,offset);offset+=value.byteLength;
    }
  }finally{reader.releaseLock();}
  if(offset!==size)throw Error('Incomplete ZIP entry.');
  return output;
}
export async function readInstagramZip(blob){
  if(blob.size<22)throw Error('This ZIP is incomplete.');
  const tailSize=Math.min(blob.size,65557),tail=await read(blob,blob.size-tailSize,tailSize),tv=view(tail);
  let end=-1;
  for(let i=tail.length-22;i>=0;i--)if(u32(tv,i)===0x06054b50&&i+22+u16(tv,i+20)===tail.length){end=i;break;}
  if(end<0)throw Error('Invalid ZIP archive. Extract it and choose JSON files.');
  if(u16(tv,end+4)!==0||u16(tv,end+6)!==0||u16(tv,end+8)!==u16(tv,end+10))throw Error('Split ZIP archives are not supported. Extract all parts first.');
  const entries=u16(tv,end+10),dirSize=u32(tv,end+12),dirOffset=u32(tv,end+16);
  if(entries===65535||dirSize===0xffffffff||dirOffset===0xffffffff||dirSize>MAX_DIRECTORY)throw Error('This archive directory is too large. Extract the relationship JSON files instead.');
  if(dirOffset+dirSize>blob.size-tailSize+end)throw Error('Invalid ZIP directory.');
  const central=await read(blob,dirOffset,dirSize),cv=view(central);
  const selected=[];let pos=0,total=0;
  for(let i=0;i<entries;i++){
    if(pos+46>central.length||u32(cv,pos)!==0x02014b50)throw Error('Invalid ZIP directory entry.');
    const nameLength=u16(cv,pos+28),extraLength=u16(cv,pos+30),commentLength=u16(cv,pos+32),next=pos+46+nameLength+extraLength+commentLength;
    if(next>central.length)throw Error('Incomplete ZIP directory entry.');
    const name=decoder.decode(central.slice(pos+46,pos+46+nameLength));
    if(relationshipName(name)){
      const flags=u16(cv,pos+8),method=u16(cv,pos+10),crc=u32(cv,pos+16),compressed=u32(cv,pos+20),size=u32(cv,pos+24),localOffset=u32(cv,pos+42);
      if(flags&1)throw Error('Encrypted relationship ZIP entries are unsupported. Extract them first.');
      if(size>MAX_ENTRY||total+size>MAX_TOTAL||compressed===0xffffffff||localOffset===0xffffffff)throw Error('Relationship files are unusually large. Extract and select the JSON files instead.');
      if(![0,8].includes(method))throw Error('Unsupported ZIP compression. Extract the JSON files first.');
      total+=size;selected.push({name,flags,method,crc,compressed,size,localOffset});
    }
    pos=next;
  }
  if(!selected.length)throw Error('No followers/following JSON files were found. Request an all-time JSON export of followers and following.');
  const parents=new Set(selected.map(x=>x.name.replace(/\\/g,'/').split('/').slice(0,-1).join('/')));
  if(parents.size>1)throw Error('Multiple account relationship folders found. Extract the files for your own account only.');
  const files=[];
  for(const e of selected){
    const local=await read(blob,e.localOffset,30),lv=view(local);
    if(u32(lv,0)!==0x04034b50||u16(lv,8)!==e.method||u16(lv,6)&1)throw Error('Invalid ZIP local entry.');
    const dataOffset=e.localOffset+30+u16(lv,26)+u16(lv,28);
    if(dataOffset+e.compressed>dirOffset)throw Error('Invalid ZIP entry data.');
    const packed=blob.slice(dataOffset,dataOffset+e.compressed);
    const bytes=e.method===0?new Uint8Array(await packed.arrayBuffer()):await inflate(packed,e.size);
    if(bytes.length!==e.size||crc32(bytes)!==e.crc)throw Error('ZIP data integrity check failed.');
    let data;
    try{data=JSON.parse(decoder.decode(bytes));}catch{throw Error('Invalid relationship JSON inside ZIP: '+e.name);}
    files.push({name:e.name,data});
  }
  return files;
}
export async function readExportInputs(input){
  const files=[...input];
  if(!files.length)throw Error('Choose the Instagram ZIP or all relationship JSON files.');
  const archives=files.filter(f=>/\.zip$/i.test(f.name));
  if(archives.length){
    if(archives.length!==1||files.length!==1)throw Error('Choose one Instagram ZIP only, or choose the extracted JSON files.');
    return readInstagramZip(archives[0]);
  }
  return Promise.all(files.map(async file=>({name:file.name,data:JSON.parse(await file.text())})));
}
