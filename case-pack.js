/* Offline case packs. Index the central directory and inflate only the selected
   plan. No filesystem extraction, scripts, or external resources. */
(function(root){
  'use strict';
  const maxSize=32*1024*1024,limit=512000;
  const types={chart:'原表文字',kit:'初始备料',spaced:'外移备料',pair:'台面首对',chest:'胸前装配','missing-C1':'缺料对照 · C1'};
  function describe(name){
    const m=/^([AB])-(LF\d+)-(.+)$/.exec(name);
    if(!m)return {product:'其他',station:'',kind:name,label:name};
    const product=m[1]==='A'?'甲':'乙',station=m[2],kind=Object.hasOwn(types,m[3])?types[m[3]]:m[3];
    return {product,station,kind,label:[product,station,kind].join(' · ')};
  }
  function check(ok,message='ZIP 目录或作业数据损坏'){
    if(!ok)throw Error(message);
  }
  function crc32(bytes){
    let crc=-1;
    for(const byte of bytes){
      crc^=byte;
      for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return ~crc>>>0;
  }
  async function read(bytes,entry){
    const {size,crc,method}=entry;
    let output=bytes;
    if(method===8){
      output=new Uint8Array(size);
      const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let pos=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          check(pos+value.length<=size);
          output.set(value,pos);pos+=value.length;
        }
        check(pos===size);
      }finally{await reader.cancel().catch(()=>{})}
    }
    check(output.length===size&&crc32(output)===crc,'ZIP 内的文件校验失败，请重新获取压缩包');
    return output;
  }
  function jobText(output){
    const text=new TextDecoder('utf-8',{fatal:true}).decode(output);
    check(text.trimStart().startsWith('{'),'请选择有效的 JSON 作业');
    return text;
  }
  async function archive(file,model){
    check(file.size<=maxSize,'ZIP 文件不能超过 32 MB');
    const data=await file.arrayBuffer(),v=new DataView(data);
    const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    let end=data.byteLength-22;
    const start=Math.max(0,end-65535);
    while(end>=start&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==data.byteLength))end--;
    check(end>=start);
    const count=u16(end+10),directory=u32(end+16);
    check(!u16(end+4)&&!u16(end+6)&&u16(end+8)===count&&count<=4096&&directory+u32(end+12)===end,
      '仅支持单卷普通 ZIP，最多 4096 个条目');
    const entries=[],seen=new Set(),decoder=new TextDecoder();
    let pos=directory,total=0;
    for(let i=0;i<count;i++){
      const p=pos;
      check(p+46<=end&&u32(p)===0x02014b50);
      const len=u16(p+28);
      pos+=46+len+u16(p+30)+u16(p+32);
      check(pos<=end);
      const path=decoder.decode(new Uint8Array(data,p+46,len));
      const match=model?/^((?!__MACOSX\/)(?!\/)[^\\:\0]{1,512}\.(?:urdf|stl|obj|glb))$/i.exec(path):
        /^(?:[\p{L}\d_-]+\/)?plans\/([\p{L}\d_. -]{1,120})\.json$/iu.exec(path);
      if(!match)continue;
      if(model)check(!path.split('/').some(s=>!s||s==='..'||s==='.'),'模型包内路径无效');
      const name=match[1],key=name.toLowerCase();
      check(!seen.has(key),'ZIP 内文件名称重复 · '+name);
      seen.add(key);
      const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),length=u32(p+20),size=u32(p+24),local=u32(p+42);
      check(!(flags&1)&&(method===0||method===8),'只支持未加密的存储或 Deflate 压缩文件');
      if(model){
        total+=size;
        check(total<=maxSize*2&&size<=maxSize,'模型包解压后合计不能超过 64 MB，单文件不能超过 32 MB');
      }else check(size<=limit&&length<=limit+1024,'包内单份作业不能超过 500 KB');
      check(local+30<=directory&&u32(local)===0x04034b50&&u16(local+6)===flags&&u16(local+8)===method&&u16(local+26)===len);
      const offset=local+30+len+u16(local+28);
      check(offset+length<=directory&&decoder.decode(new Uint8Array(data,local+30,len))===path);
      const bytes=new Uint8Array(data,offset,length);
      const load=()=>read(bytes,{size,crc,method});
      entries.push(model?{name,bytes:load}:{name,...describe(name),text:async()=>jobText(await load())});
    }
    check(pos===end);
    check(entries.length,model?'未找到机器人模型，请选择包含 URDF 的 ZIP':'未找到 plans 目录内的 JSON 作业');
    return entries.sort((a,b)=>a.name.localeCompare(b.name));
  }
  const api={open:file=>archive(file,false),models:file=>archive(file,true)};
  if(typeof module==='object')module.exports=api;else root.CasePack=api;
})(globalThis);
