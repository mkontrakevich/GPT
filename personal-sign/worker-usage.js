// Anonymous aggregate counter. New visits have no individual server record. Legacy voluntary registration remains for old clients.
export async function usageRequest(req,db){
 const u=new URL(req.url),path=u.pathname;
 if(!path.startsWith("/api/usage/"))return null;
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
 try{
  const total=async()=>Number((await db.prepare("SELECT (SELECT total FROM aggregate_visits WHERE singleton=1)+(SELECT COUNT(*) FROM installations) AS count").first()).count);
  if(path==="/api/usage/count"&&req.method==="GET"&&!u.search)return json({count:await total()});
  if(path==="/api/usage/visit"&&req.method==="POST"&&!u.search){
   if(req.headers.get("Origin")!==u.origin||req.headers.get("Sec-Fetch-Site")==="cross-site")return json({error:"invalid_origin"},403);
   // Cloudflare may represent a bodyless POST as an empty readable stream.
   if(req.body){const reader=req.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;if(value?.length){await reader.cancel();return json({error:"unexpected_body"},400)}}}
   if(req.headers.get("Sec-GPC")==="1"||req.headers.get("DNT")==="1")return json({count:await total()});
   await db.prepare("UPDATE aggregate_visits SET total=total+1 WHERE singleton=1").run();
   return json({count:await total()});
  }
  if(path!=="/api/usage/installation"||!["POST","DELETE"].includes(req.method)||u.search)return json({error:"unsupported"},405);
  if(req.headers.get("Origin")!==u.origin||!(req.headers.get("Content-Type")||"").startsWith("application/json"))return json({error:"origin_or_type"},403);
  const reader=req.body?.getReader();if(!reader)return json({error:"body"},400);
  let length=0,bytes=new Uint8Array(256);
  while(true){const {done,value}=await reader.read();if(done)break;if(length+value.length>256){await reader.cancel();return json({error:"size"},413)}bytes.set(value,length);length+=value.length}
  const parsed=JSON.parse(new TextDecoder().decode(bytes.slice(0,length)));
  if(!parsed||Object.keys(parsed).length!==1||typeof parsed.token!=="string"||!/^[a-f0-9]{64}$/.test(parsed.token))return json({error:"token"},400);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parsed.token))),x=>x.toString(16).padStart(2,"0")).join("");
  await db.prepare(req.method==="POST"?"INSERT OR IGNORE INTO installations(id_hash) VALUES (?)":"DELETE FROM installations WHERE id_hash=?").bind(hash).run();
  return json({count:await total()});
 }catch(e){return json({error:"counter_unavailable"},503)}
}
