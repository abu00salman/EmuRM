"use client";
import { useState } from "react";
import { useLocale } from "@/lib/i18n";
const API=(process.env.NEXT_PUBLIC_LIBRARY_API??"").replace(/\/$/,"");
type Game={id:string;title:string;console_id:string;visibility:"draft"|"public";license:string;rights_evidence:string;source:string};
type Result={name:string;message:string;ok:boolean};
export function LibraryAdmin(){
 const ar=useLocale()==="ar";
 const tr=(en:string,arabic:string)=>ar?arabic:en;
 const [token,setToken]=useState("");
 const [files,setFiles]=useState<File[]>([]);
 const [system,setSystem]=useState("nes");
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
 async function request(path:string,init:RequestInit={}){
   if(!API||!token.trim())throw new Error("Library API and admin token required");
   const headers=new Headers(init.headers);headers.set("Authorization","Bearer "+token.trim());
   const r=await fetch(API+path,{...init,headers,cache:"no-store"});
   const d=await r.json();
   if(!r.ok)throw new Error(d.error??("HTTP "+r.status));
   return d;
 }
 async function load(next=0){
   const d=await request("/api/admin/games?offset="+next);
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
   for(let i=0;i<files.length;i++){
     const file=files[i];setProgress((i+1)+" / "+files.length);
     try{
       const form=new FormData();
       form.set("file",file);form.set("title",file.name.replace(/\.[^.]+$/,"").slice(0,240));
       form.set("console",system);form.set("source",source);form.set("license",license);form.set("rightsEvidence",evidence);
       const d=await request("/api/admin/import",{method:"POST",body:form});
       setResults(old=>[...old,{name:file.name,message:d.duplicate?tr("Duplicate","مكرر"):tr("Draft created","تم الاستيراد كمسودة"),ok:true}]);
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
 <button className="rm-button rm-button-secondary" disabled={busy||!token} onClick={()=>void run(()=>load())}>{tr("Load library","عرض المكتبة")}</button>
 <fieldset disabled={busy} className="glass space-y-4 rounded-3xl p-5">
 <legend>{tr("Bulk import","استيراد جماعي")}</legend>
 <label className="block">{tr("Console","الجهاز")}<select className={field} value={system} onChange={e=>setSystem(e.target.value)}><option value="nes">NES</option><option value="md">Mega Drive</option><option value="sms">Master System</option><option value="gg">Game Gear</option></select></label>
 <label className="block">{tr("Select ROM files (same console and rights)","اختر ملفات الألعاب للجهاز والحقوق نفسها")}<input type="file" multiple accept=".nes,.md,.gen,.bin,.sms,.gg" onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
 <label className="block">{tr("Or choose a folder","أو اختر مجلدًا")}<input type="file" multiple ref={el=>{el?.setAttribute("webkitdirectory","");}} onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
 <p>{files.length} {tr("files selected","ملف محدد")}</p>
 <label className="block">{tr("Source","المصدر")}<input className={field} maxLength={1024} value={source} onChange={e=>setSource(e.target.value)}/></label>
 <label className="block">{tr("License","الترخيص")}<input className={field} maxLength={160} value={license} onChange={e=>setLicense(e.target.value)}/></label>
 <label className="block">{tr("Distribution rights evidence","دليل حق التوزيع")}<textarea className={field} maxLength={2048} value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
 <button className="rm-button rm-button-primary" disabled={busy||!token||!files.length||!source.trim()||!license.trim()||!evidence.trim()} onClick={()=>void run(upload)}>{tr("Upload as drafts","رفع كمسودات")}</button>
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
 </div>;
}
