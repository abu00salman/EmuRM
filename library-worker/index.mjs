// Standalone Cloudflare Worker. No changes to the existing emulator or static deployment.
const MAX = 16 * 1024 * 1024;
const formats = {nes: ["nes"], md: ["md","gen","bin"], sms: ["sms"], gg: ["gg"], snes: ["sfc","smc"], gb: ["gb"], gbc: ["gbc"], gba: ["gba"]};
const json = (data, status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
function crc32(bytes) {
  let c = -1;
  for(const b of bytes){c ^= b;for(let j=0;j<8;j++) c=(c>>>1)^((c&1)?0xedb88320:0);}
  return ((c^-1)>>>0).toString(16).padStart(8,"0");
}
function textField(form,key,max) {
  const v=form.get(key);
  if(typeof v!=="string"||!v.trim()||v.length>max) throw new Error("Invalid "+key);
  return v.trim();
}
function validRom(consoleId, filename, bytes) {
  const ext=filename.split(".").pop().toLowerCase();
  if(!Object.hasOwn(formats,consoleId)||!formats[consoleId].includes(ext)) return false;
  if(consoleId==="nes") return bytes.length>=16 && bytes[0]===78 && bytes[1]===69 && bytes[2]===83 && bytes[3]===26;
  if(consoleId==="md") return bytes.length>=512 && String.fromCharCode(...bytes.slice(256,260))==="SEGA";
  if(consoleId==="gb"||consoleId==="gbc")return bytes.length>=32768&&bytes[260]===0xce&&bytes[261]===0xed&&(consoleId!=="gbc"||[0x80,0xc0].includes(bytes[323]));
  if(consoleId==="gba")return bytes.length>=192&&bytes[178]===0x96&&bytes[4]===0x24&&bytes[5]===0xff;
  if(consoleId==="snes")return bytes.length>=32768&&[0,512].includes(bytes.length%32768);
  return bytes.length>=1024 && [8192,16384,32768,65536,131072,262144,524288,1048576].includes(bytes.length);
}
async function authorized(request,env){
  if(!env.LIBRARY_ADMIN_TOKEN || env.LIBRARY_ADMIN_TOKEN.length<32) return false;
  const actual=request.headers.get("Authorization")||"";
  const expected="Bearer "+env.LIBRARY_ADMIN_TOKEN;
  const enc=new TextEncoder();
  const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(actual)));
  const b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(expected)));
  let diff=0;for(let i=0;i<a.length;i++) diff|=a[i]^b[i];return diff===0;
}
export default {
 async fetch(request,env){
  const url=new URL(request.url), path=url.pathname, method=request.method;
  const origin=request.headers.get("Origin");
  const allowed=origin && (env.ALLOWED_ORIGINS||"").split(",").map(x=>x.trim()).includes(origin);
  const finish=response=>{
    if(allowed){response.headers.set("Access-Control-Allow-Origin",origin);response.headers.append("Vary","Origin");}
    return response;
  };
  if(method==="OPTIONS") return finish(new Response(null,{status:allowed?204:403,headers:{"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Max-Age":"600"}}));
  try{
    if(path==="/api/library" && method==="GET"){
      const limit=Math.min(100,Math.max(1,Number.parseInt(url.searchParams.get("limit")||"50",10)||50));
      const offset=Math.min(100000,Math.max(0,Number.parseInt(url.searchParams.get("offset")||"0",10)||0));
      const consoleId=url.searchParams.get("console")||"";
      if(consoleId&&!Object.hasOwn(formats,consoleId))return finish(json({error:"Invalid console"},400));
      const q=(url.searchParams.get("q")||"").slice(0,100);
      const result=await env.DB.prepare("SELECT id,sha1,crc32,title,console_id,filename,byte_size,license,source FROM library_games WHERE visibility='public' AND (?='' OR console_id=?) AND instr(lower(title),lower(?))>0 ORDER BY title,id LIMIT ? OFFSET ?").bind(consoleId,consoleId,q,limit+1,offset).all();
      const games=result.results.slice(0,limit);
      return finish(json({games,nextOffset:result.results.length>limit?offset+limit:null}));
    }
    const rom=path.match(/^\/api\/library\/([a-f0-9]{64})\/rom$/);
    if(rom && method==="GET"){
      const row=await env.DB.prepare("SELECT object_key,filename FROM library_games WHERE id=? AND visibility='public'").bind(rom[1]).first();
      if(!row)return finish(json({error:"Not found"},404));
      const obj=await env.ROMS.get(row.object_key);
      if(!obj)return finish(json({error:"Not found"},404));
      return finish(new Response(obj.body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(obj.size),"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(row.filename),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}}));
    }
    if(!path.startsWith("/api/admin/"))return finish(json({error:"Not found"},404));
    if(!(await authorized(request,env)))return finish(json({error:"Unauthorized"},401));
    if(path==="/api/admin/games" && method==="GET"){
      const offset=Math.min(100000,Math.max(0,Number.parseInt(url.searchParams.get("offset")||"0",10)||0));
      const consoleId=url.searchParams.get("console")||"";
      if(consoleId&&!Object.hasOwn(formats,consoleId))return finish(json({error:"Invalid console"},400));
      const result=await env.DB.prepare("SELECT id,title,console_id,filename,visibility,license,rights_evidence,source FROM library_games WHERE (?='' OR console_id=?) ORDER BY created_at DESC,id LIMIT 101 OFFSET ?").bind(consoleId,consoleId,offset).all();
      return finish(json({games:result.results.slice(0,100),nextOffset:result.results.length>100?offset+100:null}));
    }
    if(path==="/api/admin/import" && method==="POST"){
      const rawLength=request.headers.get("Content-Length");
      if(rawLength!==null && (!Number.isFinite(Number(rawLength))||Number(rawLength)<=0||Number(rawLength)>MAX+65536))return finish(json({error:"Invalid upload length"},413));
      if(!request.body)return finish(json({error:"Missing body"},400));
      const reader=request.body.getReader();
      const chunks=[];let total=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX+65536){await reader.cancel();return finish(json({error:"Upload too large"},413));}chunks.push(value);}}
      finally{reader.releaseLock();}
      const form=await new Response(new Blob(chunks),{headers:{"Content-Type":request.headers.get("Content-Type")||""}}).formData();
      let title,consoleId,source,license,evidence;
      try{title=textField(form,"title",240);consoleId=textField(form,"console",8);source=textField(form,"source",1024);license=textField(form,"license",160);evidence=textField(form,"rightsEvidence",2048);}catch(e){return finish(json({error:e.message},400));}
      const file=form.get("file");
      if(!(file instanceof File)||file.size<=0||file.size>MAX||!/^[^/\\\x00-\x1f]{1,200}$/.test(file.name))return finish(json({error:"Invalid file"},400));
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(!validRom(consoleId,file.name,bytes))return finish(json({error:"Unsupported ROM format or header"},400));
      const id=hex(await crypto.subtle.digest("SHA-256",bytes));
      const sha1=hex(await crypto.subtle.digest("SHA-1",bytes)),crc=crc32(bytes);
      const folder={md:"genesis",sms:"mastersystem",gg:"gamegear"}[consoleId]||consoleId;
      const key="EmuRM/"+folder+"/"+id;
      await env.ROMS.put(key,bytes,{httpMetadata:{contentType:"application/octet-stream"}});
      const result=await env.DB.prepare("INSERT OR IGNORE INTO library_games(id,sha1,crc32,title,console_id,filename,byte_size,object_key,source,license,rights_evidence) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(id,sha1,crc,title,consoleId,file.name,file.size,key,source,license,evidence).run();
      if(result.meta.changes)await env.DB.prepare("INSERT INTO library_audit(game_id,action) VALUES(?,?)").bind(id,"import").run();
      return finish(json({id,sha1,crc32:crc,duplicate:!result.meta.changes},result.meta.changes?201:200));
    }
    const action=path.match(/^\/api\/admin\/games\/([a-f0-9]{64})\/(publish|unpublish)$/);
    if(action&&method==="POST"){
      const [_,id,verb]=action;
      if(verb==="publish"){
        const data=await request.json();
        if(data?.confirmDistributionRights!==true)return finish(json({error:"Explicit distribution rights confirmation required"},400));
      }
      const row=await env.DB.prepare("SELECT id FROM library_games WHERE id=?").bind(id).first();
      if(!row)return finish(json({error:"Not found"},404));
      await env.DB.batch([env.DB.prepare("UPDATE library_games SET visibility=?,published_at=? WHERE id=?").bind(verb==="publish"?"public":"draft",verb==="publish"?Math.floor(Date.now()/1000):null,id),env.DB.prepare("INSERT INTO library_audit(game_id,action) VALUES(?,?)").bind(id,verb)]);
      return finish(json({id,visibility:verb==="publish"?"public":"draft"}));
    }
    return finish(json({error:"Not found"},404));
  }catch(e){console.error("Library request failed",e);return finish(json({error:"Library request failed"},500));}
 }
};
export {crc32,validRom};
