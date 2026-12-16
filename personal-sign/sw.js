const CACHE="personal-sign-2.9.0-dev.8-exampleedit1";
const APP=[
"./usage.js?v=5","./rating.js?v=5",
"./","./index.html","./app.js?v=2.9.0-dev.8-paperfit2","./manifest.webmanifest","./icon.svg","./favicon.ico","./apple-touch-icon.png","./help/how-to-use.webp","./help/add-to-home-screen.webp",
"./pdf-seal.js?v=1","./document-analyzer.js","./word-fields.js?v=5","./templates.js?v=3",
"./vendor/jszip-3.10.1.min.js",
"./vendor/docx-preview-0.4.1.min.js",
"./vendor/html2canvas-1.4.1.min.js",
"./vendor/pdf-lib-1.17.1.min.js",
"./vendor/pdfjs-2.9.359.min.js",
"./vendor/pdfjs-worker-2.9.359.min.js",
"./vendor/docToText-0.1.0.js"
];
// Online requests must use the current release, never an old cached editor.
const release=CACHE.match(/canonical-([a-f0-9]{40})$/)?.[1];
self.addEventListener("install",e=>{e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(APP.map(path=>new Request(path,{cache:"reload"})));await self.skipWaiting()})())});
self.addEventListener("activate",e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("personal-sign-")&&k!==CACHE)await caches.delete(k);await self.clients.claim()})())});
self.addEventListener("fetch",e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=="GET"||u.pathname.startsWith("/api/"))return;
 e.respondWith((async()=>{
  if(u.origin!==self.location.origin)throw new Error("External network blocked");
  const c=await caches.open(CACHE);
  try{
   const r=await fetch(e.request,{cache:"no-store"});
   if(r.ok&&(!release||r.headers.get("X-Personal-Sign-Release")===release)){
    try{await c.put(e.request,r.clone())}catch(_){}
   }
   return r;
  }catch(err){
   const hit=await c.match(e.request);
   if(hit)return hit;
   if(e.request.mode==="navigate"){
    const fallback=await c.match("./index.html");if(fallback)return fallback;
   }
   throw err;
  }
 })());
});
