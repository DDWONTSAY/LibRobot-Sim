const {crc32,deflateRawSync}=require('node:zlib');

function zip(entries){
  const data=[],records=[];
  let offset=0;
  for(const [path,text,method=8] of entries){
    const name=Buffer.from(path),raw=Buffer.from(text),bytes=method?deflateRawSync(raw):raw;
    const header=Buffer.alloc(30),record=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20,4);
    header.writeUInt16LE(method,8);
    header.writeUInt32LE(crc32(raw),14);
    header.writeUInt32LE(bytes.length,18);
    header.writeUInt32LE(raw.length,22);
    header.writeUInt16LE(name.length,26);
    record.writeUInt32LE(0x02014b50);
    header.copy(record,6,4);
    record.writeUInt32LE(offset,42);
    records.push(record,name);data.push(header,name,bytes);
    offset+=header.length+name.length+bytes.length;
  }
  const end=Buffer.alloc(22),directory=Buffer.concat(records);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...data,directory,end]);
}
module.exports=zip;
