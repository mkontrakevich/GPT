// Separate voluntary ratings; no link to usage token, signing key or document.
export async function ratingRequest(req,db){
 const u=new URL(req.url),path=u.pathname;
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
 try{
  const summary=async()=>{const r=await db.prepare("SELECT COUNT(*) AS count, AVG(stars) AS average FROM ratings").first();return {count:Number(r.count),average:r.average===null?null:Math.round(Number(r.average)*100)/100}};
  if(path==="/api/rating/summary"&&req.method==="GET"&&!u.search)return json(await summary());
  if(path!=="/api/rating/vote"||req.method!=="POST"||u.search)return json({error:"unsupported"},405);
  if(req.headers.get("Origin")!==u.origin||!(req.headers.get("Content-Type")||"").startsWith("application/json"))return json({error:"origin_or_type"},403);
  const reader=req.body?.getReader();if(!reader)return json({error:"body"},400);
  let length=0,bytes=new Uint8Array(256);
  while(true){const {done,value}=await reader.read();if(done)break;if(length+value.length>256){await reader.cancel();return json({error:"size"},413)}bytes.set(value,length);length+=value.length}
  let p;try{p=JSON.parse(new TextDecoder().decode(bytes.slice(0,length)))}catch(_){return json({error:"json"},400)}
  if(!p||Object.keys(p).length!==2||typeof p.token!=="string"||!/^[a-f0-9]{64}$/.test(p.token)||!Number.isInteger(p.stars)||p.stars<1||p.stars>5)return json({error:"vote"},400);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("rating-v1:"+p.token))),x=>x.toString(16).padStart(2,"0")).join("");
  await db.prepare("INSERT OR IGNORE INTO ratings(id_hash,stars) VALUES (?,?)").bind(hash,p.stars).run();
  const saved=await db.prepare("SELECT stars FROM ratings WHERE id_hash=?").bind(hash).first();
  return json({...await summary(),yourRating:Number(saved.stars)});
 }catch(_){return json({error:"rating_unavailable"},503)}
}
