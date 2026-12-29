// Store originals without recompressing already compressed media. ZIP32, UTF-8.
const table=Uint32Array.from({length:256},(_,x)=>{
 for(let i=0;i<8;i++)x=x&1?0xedb88320^(x>>>1):x>>>1
 return x
})
function fields(...values){
 const a=[]
 for(const [v,n] of values)for(let i=0;i<n;i++)a.push(v>>>(i*8)&255)
 return new Uint8Array(a)
}
export async function archive(items,get,sink){
 const center=[],parts=[]
 let offset=0
 const write=async a=>{if(sink)await sink.write(a);else parts.push(a);offset+=a.length}
 for(const [i,x] of items.entries()){
  const data=new Uint8Array(await (await get(x,i)).arrayBuffer())
  const name=new TextEncoder().encode(String(i+1).padStart(4,'0')+'-'+x.name)
  let crc=-1
  for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8)
  const common=fields([20,2],[2048,2],[0,2],[0,2],[33,2],[~crc,4],[data.length,4],[data.length,4],[name.length,2],[0,2])
  center.push(fields([0x02014b50,4],[20,2]),common,fields([0,10],[offset,4]),name)
  await write(fields([0x04034b50,4]));await write(common);await write(name);await write(data)
 }
 const start=offset
 for(const a of center)await write(a)
 await write(fields([0x06054b50,4],[0,4],[items.length,2],[items.length,2],[offset-start,4],[start,4],[0,2]))
 if(sink)await sink.close()
 else return new Blob(parts,{type:'application/zip'})
}
