/* Experimental detached CMS PDF signature. Self-issued device certificate; no identity assertion. */
(function(root){
"use strict";
const enc=s=>new TextEncoder().encode(s),hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join(""),unhex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
const join=(...parts)=>{const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){a.set(p,o);o+=p.length}return a};
const der=(tag,...parts)=>{const b=join(...parts);let n=b.length;const l=[];if(n<128)l.push(n);else{while(n){l.unshift(n&255);n=Math.floor(n/256)}l.unshift(128+l.length)}return join(Uint8Array.of(tag,...l),b)};
const seq=(...p)=>der(48,...p),set=(...p)=>der(49,...p),oid=s=>der(6,unhex(s)),oct=b=>der(4,b),bit=b=>der(3,Uint8Array.of(0),b);
function integer(b){let i=0;while(i<b.length-1&&!b[i])i++;b=b.slice(i);return der(2,...(b[0]&128?[Uint8Array.of(0),b]:[b]))}
const one=integer(Uint8Array.of(1)),zero=integer(Uint8Array.of(0));
const alg=oidHex=>seq(oid(oidHex));
const SHA256="608648016503040201",ECDSA="2a8648ce3d040302",DATA="2a864886f70d010701",SIGNED="2a864886f70d010702";
const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const name=seq(set(seq(oid("550403"),der(12,enc("Personal Sign Device (unverified)")))));
const read=(a,at=0)=>{const start=at,tag=a[at++];let len=a[at++];if(len===undefined)throw Error("DER");if(len&128){const k=len&127;if(k<1||k>4||at+k>a.length)throw Error("DER length");len=0;for(let i=0;i<k;i++)len=len*256+a[at++]}const end=at+len;if(end>a.length)throw Error("DER bounds");return {tag,start,end,data:a.slice(at,end),raw:a.slice(start,end)}};
const kids=n=>{const out=[];let p=0;while(p<n.data.length){const q=read(n.data,p);out.push(q);p=q.end}return out};
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const ecPoint=j=>join(Uint8Array.of(4),b64(j.x),b64(j.y));
const spki=j=>seq(seq(oid("2a8648ce3d0201"),oid("2a8648ce3d030107")),bit(ecPoint(j)));
const ecdsaDer=raw=>seq(integer(raw.slice(0,32)),integer(raw.slice(32)));
function rawECDSA(bytes){const r=read(bytes),k=kids(r);if(r.tag!==48||r.end!==bytes.length||k.length!==2||k.some(x=>x.tag!==2||!x.data.length||x.data.length>33))throw Error("ECDSA");return join(...k.map(x=>{let b=x.data;if(b.length===33&&b[0]===0)b=b.slice(1);if(b.length>32)throw Error("ECDSA length");const v=new Uint8Array(32);v.set(b,32-b.length);return v}))}
const digest=async b=>new Uint8Array(await crypto.subtle.digest("SHA-256",b));
const sign=async(k,b)=>ecdsaDer(new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},k,b)));
async function makeCertificate(key){
 const serial=integer(crypto.getRandomValues(new Uint8Array(16)));
 const utc=d=>der(24,enc(d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z")));
 const now=new Date(),expiry=new Date(now.getTime()+3650*86400000);
 const tbs=seq(der(160,integer(Uint8Array.of(2))),serial,alg(ECDSA),name,seq(utc(new Date(now.getTime()-86400000)),utc(expiry)),name,spki(key.publicKeyJwk));
 return {cert:seq(tbs,alg(ECDSA),bit(await sign(key.privateKey,tbs))),serial};
}
function signedData(cert,serial,signature){
 const signer=seq(one,seq(name,serial),alg(SHA256),alg(ECDSA),oct(signature));
 return seq(oid(SIGNED),der(160,seq(one,set(alg(SHA256)),seq(oid(DATA)),der(160,cert),set(signer))));
}
async function inspectCMS(cms,content){
 const top=read(cms);if(top.tag!==48||top.end!==cms.length)throw Error("CMS");
 const ci=kids(top),sd=kids(kids(ci[1])[0]),cert=kids(sd[3])[0],certParts=kids(cert),tbs=kids(certParts[0]),serial=tbs[1].raw,info=tbs[6];
 const si=kids(kids(sd[4])[0]),signature=si[4].data;
 if(!eq(cms,signedData(cert.raw,serial,signature))||!eq(tbs[3].raw,name)||!eq(tbs[5].raw,name)||!eq(certParts[1].raw,alg(ECDSA))||certParts[2].tag!==3||certParts[2].data[0]!==0)throw Error("Unsupported CMS profile");
 const pub=await crypto.subtle.importKey("spki",info.raw,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
 if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,rawECDSA(certParts[2].data.slice(1)),certParts[0].raw))throw Error("Certificate signature");
 const valid=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,rawECDSA(signature),content);
 return {valid,keyFingerprint:hex(await digest(info.raw)),identityVerified:false};
}
const PLACE="0".repeat(16384),RANGE="[ 0 1111111111 2222222222 3333333333 ]";
function ascii(bytes){let s="";for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return s}
function locate(s,needle){const i=s.indexOf(needle);if(i<0||s.indexOf(needle,i+1)>=0)throw Error("Signature placeholder is ambiguous");return i}
async function seal(doc,key,pdf=root.PDFLib){
 const {PDFName,PDFHexString,PDFString}=pdf,ctx=doc.context,form=doc.getForm();
 if(form.getFields().some(f=>f.constructor.name==="PDFSignature"||f.getName()==="PersonalSign.Device"))throw Error("PDF уже содержит цифровую подпись. Повторное подписание не поддерживается.");
 const sig=ctx.obj({Type:"Sig",Filter:"Adobe.PPKLite",SubFilter:"adbe.pkcs7.detached",ByteRange:[0,1111111111,2222222222,3333333333],Contents:PDFHexString.of(PLACE),Name:PDFString.of("Personal Sign Device")});
 const sigRef=ctx.register(sig),field=ctx.obj({FT:"Sig",T:PDFString.of("PersonalSign.Device"),V:sigRef,Ff:1});
 const fieldRef=ctx.register(field);form.acroForm.addField(fieldRef);form.acroForm.dict.set(PDFName.of("SigFlags"),ctx.obj(3));
 const bytes=new Uint8Array(await doc.save({useObjectStreams:false,updateFieldAppearances:false})),s=ascii(bytes);
 const pos=locate(s,"<"+PLACE+">"),end=pos+PLACE.length+2,br=locate(s,RANGE);
 const formatted="[ 0 "+String(pos).padStart(10," ")+" "+String(end).padStart(10," ")+" "+String(bytes.length-end).padStart(10," ")+" ]";
 if(formatted.length!==RANGE.length)throw Error("PDF too large");bytes.set(enc(formatted),br);
 const {cert,serial}=await makeCertificate(key);
 const cms=signedData(cert,serial,await sign(key.privateKey,join(bytes.slice(0,pos),bytes.slice(end))));
 const h=hex(cms);if(h.length>PLACE.length)throw Error("Signature too large");bytes.set(enc(h.padEnd(PLACE.length,"0")),pos+1);
 const result=await verify(bytes,pdf);if(result.status!=="valid")throw Error("Self-check: "+result.status);
 return {bytes,proof:result};
}
async function verify(bytes,pdf=root.PDFLib){
 try{
  if(!(bytes instanceof Uint8Array)||bytes.length>50*1024*1024)throw Error("File size");
  const doc=await pdf.PDFDocument.load(bytes,{updateMetadata:false}),fields=doc.getForm().getFields(),field=fields.find(f=>f.getName()==="PersonalSign.Device");
  if(!field)return {status:"unsigned",identityVerified:false};
  const {PDFName,PDFDict,PDFArray,PDFHexString,PDFNumber}=pdf,dict=field.acroField.dict.lookup(PDFName.of("V"),PDFDict);
  if(dict.lookup(PDFName.of("SubFilter"),PDFName).toString()!=="/adbe.pkcs7.detached")throw Error("SubFilter");
  const arr=dict.lookup(PDFName.of("ByteRange"),PDFArray);if(arr.size()!==4)throw Error("ByteRange");
  const nums=Array.from({length:4},(_,i)=>arr.lookup(i,PDFNumber).asNumber()),[start,a,b,tail]=nums;
  if(!nums.every(Number.isSafeInteger)||start!==0||a<=0||b<=a||tail<0||b+tail!==bytes.length||b-a!==PLACE.length+2)throw Error("Coverage");
  const s=ascii(bytes.slice(a,b));if(!/^<[0-9a-fA-F]+>$/.test(s))throw Error("Contents gap");
  const full=unhex(s.slice(1,-1)),stored=dict.lookup(PDFName.of("Contents"),PDFHexString).asBytes();
  if(!eq(full,stored))throw Error("Contents mismatch");
  const cms=read(full);if(full.slice(cms.end).some(x=>x!==0))throw Error("Padding");
  const result=await inspectCMS(cms.raw,join(bytes.slice(0,a),bytes.slice(b)));
  return {status:result.valid?"valid":"invalid",identityVerified:false,keyFingerprint:result.keyFingerprint};
 }catch(e){return {status:"invalid",identityVerified:false,reason:String(e.message||e)}}
}
const api=Object.freeze({seal,verify});
if(typeof module==="object"&&module.exports)module.exports=api;else root.PersonalSignPDFSeal=api;
})(globalThis);
