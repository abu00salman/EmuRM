"use client";
import { useState } from "react";
import { expandLibraryZip } from "@/lib/library/admin-zip";
import { useLocale } from "@/lib/i18n";
const FOLDERS = [
 {id:"nes",folder:"nes",name:"Nintendo NES",active:true,ext:".nes"},
 {id:"md",folder:"genesis",name:"SEGA Genesis / Mega Drive",active:true,ext:".md,.gen,.bin"},
 {id:"sms",folder:"mastersystem",name:"SEGA Master System",active:true,ext:".sms"},
 {id:"gg",folder:"gamegear",name:"SEGA Game Gear",active:true,ext:".gg"},
 {id:"snes",folder:"snes",name:"Super Nintendo",active:true,ext:".sfc,.smc"},
 {id:"gb",folder:"gb",name:"Game Boy",active:true,ext:".gb"},
 {id:"gbc",folder:"gbc",name:"Game Boy Color",active:true,ext:".gbc"},
 {id:"gba",folder:"gba",name:"Game Boy Advance",active:true,ext:".gba"},
 {id:"n64",folder:"n64",name:"Nintendo 64",active:false,ext:".n64,.z64,.v64"},
 {id:"psx",folder:"ps1",name:"PlayStation 1",active:false,ext:".chd,.cue,.bin,.pbp"},
 {id:"a2600",folder:"atari2600",name:"Atari 2600",active:false,ext:".a26,.bin"},
 {id:"msx",folder:"msx",name:"MSX / Sakhr",active:false,ext:".rom,.mx1,.mx2"},
 {id:"pce",folder:"pcengine",name:"PC Engine",active:false,ext:".pce"},
 {id:"tdo",folder:"3do",name:"3DO",active:false,ext:".chd,.cue,.iso"}
];
const API=(process.env.NEXT_PUBLIC_LIBRARY_API??"").replace(/\/$/,"");
type Game={id:string;title:string;console_id:string;visibility:"draft"|"public";license:string;rights_evidence:string;source:string};
type Result={name:string;message:string;ok:boolean};
export function LibraryAdmin(){
 const ar=useLocale()==="ar";
 const tr=(en:string,arabic:string)=>ar?arabic:en;
 const [token,setToken]=useState("");
 const [files,setFiles]=useState<File[]>([]);
 const [system,setSystem]=useState("");
 const folder=FOLDERS.find(f=>f.id===system);
 const [source,setSource]=useState("");
 const [license,setLicense]=useState("");
 const [evidence,setEvidence]=useState("");
 const [games,setGames]=useState<Game[]>([]);
 const [offset,setOffset]=useState<number|null>(null);
 const [results,setResults]=useState<Result[]>([]);
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState("");
 const [error,setError]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [autoPublish,setAutoPublish]=useState(false);
 async function request(path:string,init:RequestInit={}){
   if(!API||!token.trim())throw new Error("Library API and admin token required");
   const headers=new Headers(init.headers);headers.set("Authorization","Bearer "+token.trim());
   const r=await fetch(API+path,{...init,headers,cache:"no-store"});
   const d=await r.json();
   if(!r.ok)throw new Error(d.error??("HTTP "+r.status));
   return d;
 }
 async function load(next=0, selected=system){
   if(!selected)return;
   const d=await request("/api/admin/games?offset="+next+"&console="+encodeURIComponent(selected));
   setGames(old=>next?[...old,...d.games.filter((g:Game)=>!old.some(x=>x.id===g.id))]:d.games);
   setOffset(d.nextOffset);setConfirmed(false);
 }
 async function run(action:()=>Promise<void>){
   if(busy)return;
   setBusy(true);setError("");
   try{await action();}catch(e){setError(String(e));}finally{setBusy(false);setProgress("");}
 }
 async function upload(){
   setResults([]);
   const queue: File[]=[];
   for(const file of files){
     if(!file.name.toLowerCase().endsWith(".zip")){queue.push(file);continue;}
     setProgress(tr("Extracting ","فك ضغط ")+file.name);
     try{queue.push(...await expandLibraryZip(file,folder!.ext.split(",")));}
     catch(e){setResults(old=>[...old,{name:file.name,message:String(e),ok:false}]);}
   }
   for(let i=0;i<queue.length;i++){
     const file=queue[i];if(!file)continue;setProgress((i+1)+" / "+queue.length);
     try{
       const form=new FormData();
       form.set("file",file);form.set("title",file.name.replace(/\.[^.]+$/,"").slice(0,240));
       form.set("console",system);form.set("source",source);form.set("license",license);form.set("rightsEvidence",evidence);
       const d=await request("/api/admin/import",{method:"POST",body:form});
       if(autoPublish&&!d.duplicate)await request("/api/admin/games/"+d.id+"/publish",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmDistributionRights:true})});
       setResults(old=>[...old,{name:file.name,message:d.duplicate?tr("Duplicate","مكرر"):autoPublish?tr("Published","تم النشر"):tr("Draft created","تم الاستيراد كمسودة"),ok:true}]);
     }catch(e){setResults(old=>[...old,{name:file.name,message:String(e),ok:false}]);}
   }
   await load();
 }
 async function change(g:Game){
   const publish=g.visibility==="draft";
   if(publish&&(!confirmed||!window.confirm(tr("Publish this game to all visitors? Confirm its distribution rights.","نشر هذه اللعبة لجميع الزوار؟ تأكد من حقوق توزيعها."))))return;
   await request("/api/admin/games/"+g.id+"/"+(publish?"publish":"unpublish"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmDistributionRights:publish})});
   setGames(old=>old.map(x=>x.id===g.id?{...x,visibility:publish?"public":"draft"}:x));setConfirmed(false);
 }
 const field="glass w-full rounded-xl p-3";
 if(!API)return <p role="status">{tr("Library API is not configured.","لم يتم إعداد خدمة المكتبة بعد.")}</p>;
 return <div className="space-y-6">
 <p className="text-muted">{tr("Use a dedicated admin token over HTTPS. It is held only in memory.","استخدم رمز الإدارة المخصص عبر HTTPS؛ لا يُحفظ الرمز في المتصفح.")}</p>
 <label className="block">{tr("Admin token","رمز الإدارة")}<input className={field} type="password" autoComplete="off" disabled={busy} value={token} onChange={e=>{setToken(e.target.value);setGames([]);setOffset(null);setConfirmed(false);}}/></label>
 <nav aria-label="EmuRM folders" className="glass rounded-3xl p-5">
 <button disabled={busy} className="font-display text-2xl font-bold" onClick={()=>{setSystem("");setFiles([]);setGames([]);setOffset(null);setResults([]);setConfirmed(false);setAutoPublish(false);}}>📁 EmuRM</button>
 {folder&&<span className="ms-2 text-muted"> / {folder.folder}</span>}
 <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
 {FOLDERS.map(f=><button key={f.id} disabled={busy} aria-pressed={system===f.id} className={"glass rounded-xl p-4 text-start "+(system===f.id?"ring-2 ring-current":"")} onClick={()=>{setSystem(f.id);setFiles([]);setGames([]);setOffset(null);setResults([]);setConfirmed(false);setAutoPublish(false);setError("");if(token&&f.active)void run(()=>load(0,f.id));}}><span className="block text-2xl" aria-hidden="true">📁</span><strong className="block">{f.folder}</strong><span className="block text-xs text-muted">{f.name}</span>{!f.active&&<span className="text-xs text-muted">{tr("Import pending","الاستيراد غير مفعّل بعد")}</span>}</button>)}
 </div></nav>
 {!folder&&<p>{tr("Choose a console folder to upload or manage its games.","اختر مجلد الجهاز لإضافة الألعاب وإدارتها.")}</p>}
 {folder&&!folder.active&&<p role="status">{tr("This folder is reserved; this format is not enabled on the cloud importer yet.","هذا المجلد مخصص للجهاز، ولم يتم تفعيل استيراد صيغه السحابية بعد.")}</p>}
 {folder?.active&&<>
 <h2 className="font-display text-2xl font-bold">EmuRM / {folder.folder}</h2>
 <button className="rm-button rm-button-secondary" disabled={busy||!token} onClick={()=>void run(()=>load())}>{tr("Refresh folder","تحديث المجلد")}</button>
 <fieldset disabled={busy} className="glass space-y-4 rounded-3xl p-5">
 <legend>{tr("Bulk import","استيراد جماعي")}</legend>
 <label className="block">{tr("Select ROM or ZIP files (same console and rights)","اختر ملفات ROM أو ZIP للجهاز والحقوق نفسها")}<input key={system+"-files"} type="file" multiple accept={folder.ext+",.zip"} onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
 <label className="block">{tr("Or choose a folder","أو اختر مجلدًا")}<input key={system+"-folder"} type="file" multiple ref={el=>{el?.setAttribute("webkitdirectory","");}} onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
 <p>{files.length} {tr("files selected","ملف محدد")}</p>
 <label className="block">{tr("Source","المصدر")}<input className={field} maxLength={1024} value={source} onChange={e=>setSource(e.target.value)}/></label>
 <label className="block">{tr("License","الترخيص")}<input className={field} maxLength={160} value={license} onChange={e=>setLicense(e.target.value)}/></label>
 <label className="block">{tr("Distribution rights evidence","دليل حق التوزيع")}<textarea className={field} maxLength={2048} value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
 <label className="flex gap-2"><input type="checkbox" checked={autoPublish} onChange={e=>setAutoPublish(e.target.checked)}/>{tr("Publish immediately after upload — I confirm distribution rights for every selected file.","النشر تلقائيًا بعد الرفع — أؤكد حق توزيع جميع الملفات المحددة.")}</label>
 <button className="rm-button rm-button-primary" disabled={busy||!token||!files.length||!source.trim()||!license.trim()||!evidence.trim()} onClick={()=>void run(upload)}>{autoPublish?tr("Upload and publish","رفع ونشر"):tr("Upload as drafts","رفع كمسودات")}</button>
 </fieldset>
 {progress&&<p role="status">{progress}</p>}
 {error&&<p role="alert">{error}</p>}
 {results.length>0&&<ul className="max-h-64 overflow-auto">{results.map((r,i)=><li key={i}>{r.ok?"✓":"!"} {r.name}: {r.message}</li>)}</ul>}
 <section className="space-y-3">
 <h2 className="font-display text-2xl font-bold">{tr("Review and publish","المراجعة والنشر")}</h2>
 <label className="flex gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>{tr("I have verified distribution rights for the game I will publish.","تحققت من حقوق توزيع اللعبة التي سأنشرها.")}</label>
 {games.map(g=><article key={g.id} className="glass rounded-xl p-4"><h3 className="font-bold" dir="auto">{g.title}</h3><p>{g.console_id.toUpperCase()} · {g.visibility==="public"?tr("Public","منشورة"):tr("Draft","مسودة")}</p><p className="break-words">{g.license} · {g.source}</p><p className="break-words">{g.rights_evidence}</p><button className="rm-button rm-button-secondary mt-2" disabled={busy||(g.visibility==="draft"&&!confirmed)} onClick={()=>void run(()=>change(g))}>{g.visibility==="public"?tr("Unpublish","إلغاء النشر"):tr("Publish","نشر")}</button></article>)}
 {offset!==null&&<button className="rm-button rm-button-secondary" disabled={busy} onClick={()=>void run(()=>load(offset))}>{tr("Load more","عرض المزيد")}</button>}
 </section>
 </>}
 </div>;
}
