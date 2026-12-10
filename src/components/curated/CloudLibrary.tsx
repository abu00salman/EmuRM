"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { importFiles } from "@/lib/library/import";
import { useLocale } from "@/lib/i18n";
import type { ConsoleId } from "@/lib/consoles/types";

const API = (process.env.NEXT_PUBLIC_LIBRARY_API ?? "").replace(/\/$/, "");
type Entry = {id:string; title:string; console_id: "nes"|"md"|"sms"|"gg"|"snes"|"gb"|"gbc"|"gba"; filename:string; byte_size:number; sha1:string};
export function CloudLibrary() {
  const ar = useLocale()==="ar";
  const router = useRouter();
  const [games,setGames]=useState<Entry[]>([]);
  const [query,setQuery]=useState("");
  const [system,setSystem]=useState("");
  const [offset,setOffset]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [playing,setPlaying]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!API)return;
    const controller=new AbortController();
    setGames([]);setOffset(null);setBusy(true);setError("");
    const timer=setTimeout(async()=>{
      try{
        const p=new URLSearchParams({q:query,console:system,limit:"48"});
        const r=await fetch(API+"/api/library?"+p,{signal:controller.signal});
        if(!r.ok)throw new Error("HTTP "+r.status);
        const d=await r.json();setGames(d.games);setOffset(d.nextOffset);
      }catch(e){if(!controller.signal.aborted)setError(String(e));}
      finally{if(!controller.signal.aborted)setBusy(false);}
    },250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,system]);
  async function more(){
    if(offset===null||busy)return;
    setBusy(true);setError("");
    try{
      const p=new URLSearchParams({q:query,console:system,limit:"48",offset:String(offset)});
      const r=await fetch(API+"/api/library?"+p);
      if(!r.ok)throw new Error("HTTP "+r.status);
      const d=await r.json();setGames(old=>[...old,...d.games.filter((g:Entry)=>!old.some(x=>x.id===g.id))]);setOffset(d.nextOffset);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function play(g:Entry){
    if(playing)return;
    setPlaying(g.id);setError("");
    try{
      const r=await fetch(API+"/api/library/"+encodeURIComponent(g.id)+"/rom");
      if(!r.ok)throw new Error("HTTP "+r.status);
      const bytes=await r.arrayBuffer();
      if(bytes.byteLength!==g.byte_size)throw new Error("ROM size mismatch");
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
      if(hash!==g.id)throw new Error("ROM integrity mismatch");
      const result=await importFiles([new File([bytes],g.filename)],{forceConsole:g.console_id as ConsoleId,chooseConsole:async()=>null,titleOverride:g.title,source:"url"});
      const game=result.added[0]??result.existing[0];
      if(!game)throw new Error(result.skipped[0]?.reason??"Import failed");
      router.push("/play/?game="+encodeURIComponent(game.id));
    }catch(e){setError(String(e));}finally{setPlaying("");}
  }
  if(!API)return null;
  return <section className="mt-8">
    <h2 className="font-display text-3xl font-extrabold">{ar?"مكتبة EmuRM العامة":"EmuRM public library"}</h2>
    <div className="mt-4 flex flex-wrap gap-3">
      <input aria-label={ar?"بحث":"Search"} className="glass rounded-xl p-3" value={query} onChange={e=>setQuery(e.target.value)} disabled={busy&&games.length>0} placeholder={ar?"ابحث عن لعبة":"Search games"}/>
      <select aria-label={ar?"الجهاز":"Console"} className="glass rounded-xl p-3" value={system} onChange={e=>setSystem(e.target.value)} disabled={busy&&games.length>0}><option value="">{ar?"جميع الأجهزة":"All consoles"}</option><option value="nes">NES</option><option value="md">Mega Drive</option><option value="sms">Master System</option><option value="gg">Game Gear</option><option value="snes">SNES</option><option value="gb">Game Boy</option><option value="gbc">Game Boy Color</option><option value="gba">Game Boy Advance</option></select>
    </div>
    {error&&<p role="alert" className="mt-3 text-sm">{error}</p>}
    {busy&&<p role="status" className="mt-3">{ar?"جاري التحميل…":"Loading…"}</p>}
    {!busy&&!games.length&&!error&&<p className="mt-4 text-muted">{ar?"لا توجد ألعاب منشورة مطابقة":"No matching published games"}</p>}
    <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{games.map(g=><li key={g.id} className="glass rounded-3xl p-4"><div className="flex aspect-[3/2] items-center justify-center rounded-xl bg-black/10 font-display text-3xl font-bold">{g.console_id.toUpperCase()}</div><h3 className="mt-3 font-display text-xl font-bold" dir="auto">{g.title}</h3><button data-nav disabled={!!playing} onClick={()=>void play(g)} className="rm-button rm-button-primary mt-3">{playing===g.id?(ar?"جاري التشغيل…":"Launching…"):(ar?"العب الآن":"Play Now")}</button></li>)}</ul>
    {offset!==null&&<button data-nav disabled={busy} onClick={()=>void more()} className="rm-button rm-button-secondary mt-5">{ar?"عرض المزيد":"Load more"}</button>}
  </section>;
}
