import test from "node:test";
import assert from "node:assert/strict";
import worker,{crc32,validRom} from "./index.mjs";
test("CRC32 reference vector",()=>assert.equal(crc32(new TextEncoder().encode("123456789")),"cbf43926"));
test("NES header accepted; mismatched extension rejected",()=>{
 const b=new Uint8Array(16400);b.set([78,69,83,26,1]);
 assert.equal(validRom("nes","test.nes",b),true);
 assert.equal(validRom("nes","test.gg",b),false);
 assert.equal(validRom("nes","test.nes",new Uint8Array(512)),false);
});
test("admin fails closed without secret",async()=>{
 const r=await worker.fetch(new Request("https://example.test/api/admin/games"),{});
 assert.equal(r.status,401);
});
test("unknown route is not exposed",async()=>{
 const r=await worker.fetch(new Request("https://example.test/secret"),{});
 assert.equal(r.status,404);
});
test("draft ROM not served",async()=>{
 const env={DB:{prepare(sql){assert.match(sql,/visibility='public'/);return {bind(){return {first:async()=>null}}}}}};
 const r=await worker.fetch(new Request("https://example.test/api/library/"+"a".repeat(64)+"/rom"),env);
 assert.equal(r.status,404);
});
