(async()=>{
const out=document.getElementById("result"),checks=[];
function check(name,condition,detail){checks.push({name,pass:!!condition,detail});if(!condition)throw Error(name+": "+JSON.stringify(detail))}
try{
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);
 const key={privateKey:pair.privateKey,publicKeyJwk:await crypto.subtle.exportKey("jwk",pair.publicKey)};
 const doc=await PDFLib.PDFDocument.create();doc.addPage().drawText("Synthetic test only");
 const unsigned=await doc.save();
 const s=await PersonalSignPDFSeal.seal(doc,key);
 check("valid PDF",s.proof.status==="valid",s.proof);
 check("identity not asserted",s.proof.identityVerified===false);
 const reopened=await PersonalSignPDFSeal.verify(s.bytes);
 check("independent PDF parse",reopened.status==="valid",reopened);
 const changed=s.bytes.slice(),needle=new TextEncoder().encode("Personal Sign Device");
 let at=-1;for(let i=0;i<changed.length-needle.length;i++){if(needle.every((v,j)=>changed[i+j]===v)){at=i;break}}
 if(at<0)throw Error("test marker missing");changed[at]^=1;
 check("tampered signed bytes rejected",(await PersonalSignPDFSeal.verify(changed)).status==="invalid");
 const appended=new Uint8Array(s.bytes.length+1);appended.set(s.bytes);appended[appended.length-1]=10;
 check("extra revision rejected",(await PersonalSignPDFSeal.verify(appended)).status==="invalid");
 check("unsigned distinguished",(await PersonalSignPDFSeal.verify(unsigned)).status==="unsigned");
 const raw=String.fromCharCode(...s.bytes),m=/\/ByteRange\s*\[\s*0\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(raw);if(!m)throw Error("test range missing");
 const bad=s.bytes.slice();bad[Number(m[1])+9]=bad[Number(m[1])+9]===48?49:48;
 check("damaged CMS rejected",(await PersonalSignPDFSeal.verify(bad)).status==="invalid");
 const d=await PDFLib.PDFDocument.load(s.bytes);let blocked=false;try{await PersonalSignPDFSeal.seal(d,key)}catch(e){blocked=true}
 check("existing signature not overwritten",blocked);
 check("private key nonextractable",pair.privateKey.extractable===false);
 out.textContent=JSON.stringify({ok:true,checks,bytes:s.bytes.length},null,2);out.dataset.done="1";
}catch(e){out.textContent=JSON.stringify({ok:false,checks,error:String(e.stack||e)},null,2);out.dataset.done="1"}
})();