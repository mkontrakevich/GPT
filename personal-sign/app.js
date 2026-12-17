(function(){
"use strict";

pdfjsLib.GlobalWorkerOptions.workerSrc="./vendor/pdfjs-worker-2.9.359.min.js";

const $=id=>document.getElementById(id);
const screens=[...document.querySelectorAll(".screen")];
const S={
  file:null,format:null,bytes:null,pdf:null,page:1,count:1,place:null,tap:null,final:null,base:null,
  signature:null,wordType:null,wordScale:1,pageDims:{},psig:null,sourceFormat:null
};
let savedTextRange=null,hyphenationOn=false;

let strokes=[],curStroke=null,penDown=false,move=null;

function clamp(a,b,v){return Math.max(a,Math.min(b,v))}
function screen(id){if(id!=="editDoc")hideWordKeyboard(false);screens.forEach(x=>x.classList.toggle("on",x.id===id));syncVisibleViewport();if(id==="home")try{window.PersonalSignRating?.homeEntered()}catch(_){}}
function prog(on,title,detail){
  $("progress").classList.toggle("on",on);
  if(title)$("ptitle").textContent=title;
  if(detail)$("pdetail").textContent=detail;
}
function base(name){return name.replace(/\.(pdf|docx|doc)$/i,"")}
function cloneStrokes(src){return src.map(st=>st.map(p=>({...p})))}

async function wipeSession(){
  try{if(S.pdf)await S.pdf.destroy()}catch(_){}
  Object.assign(S,{file:null,format:null,bytes:null,pdf:null,page:1,count:1,place:null,tap:null,final:null,base:null,signature:null,wordType:null,wordScale:1,pageDims:{},psig:null,sourceFormat:null});
  savedTextRange=null;hyphenationOn=false;try{$("editorStatus").hidden=true;$("docEditor").classList.remove("hyphenate");$("hyphenToggle").classList.remove("active");$("hyphenToggle").textContent="Переносы: выкл"}catch(_){}
  strokes=[];curStroke=null;penDown=false;move=null;
  $("sig").hidden=true;$("sigimg").removeAttribute("src");
  $("pdfc").width=1;$("pdfc").height=1;
  $("signActions").hidden=true;$("sigControls").hidden=true;$("signHint").hidden=false;
  $("docEditor").innerHTML="";$("docEditor").style.width="";$("docEditor").style.height="";
}

function dl(data,name,type){
  const blob=data instanceof Blob?data:new Blob([data],{type});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}

async function htmlCanvasToPdf(node){
  if(document.fonts&&document.fonts.ready)try{await document.fonts.ready}catch(_){}
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const oldZoom=node.style.zoom||"";
  node.style.zoom="1";
  const canvas=await html2canvas(node,{scale:Math.min(devicePixelRatio||1,2),backgroundColor:"#fff",logging:false,useCORS:true});
  node.style.zoom=oldZoom;
  const cssW=Math.max(1,node.scrollWidth),cssH=1123,ratio=canvas.width/cssW,slice=Math.round(cssH*ratio);
  const pages=Math.max(1,Math.ceil(canvas.height/slice));
  const out=await PDFLib.PDFDocument.create();
  for(let i=0;i<pages;i++){
    $("pdetail").textContent="Страница "+(i+1)+" из "+pages;
    const cc=document.createElement("canvas");cc.width=canvas.width;cc.height=slice;
    const ctx=cc.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cc.width,cc.height);
    const h=Math.min(slice,canvas.height-i*slice);
    ctx.drawImage(canvas,0,i*slice,canvas.width,h,0,0,canvas.width,h);
    const png=await out.embedPng(cc.toDataURL("image/png"));
    const p=out.addPage([595.28,841.89]);p.drawImage(png,{x:0,y:0,width:595.28,height:841.89});
  }
  return new Uint8Array(await out.save());
}

function esc(s){return String(s).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]))}

let wordView={node:null,width:0,height:0,pageHeight:0,fit:1,scale:1,available:0,availableHeight:0,windowWidth:0},wordPinch=null,wordTapGuard=0,wordResizeTimer=0,wordExporting=false;
const wordHost=()=>$("docEditor"),wordViewport=()=>wordHost().parentElement;
function wordPaper(){return wordHost().querySelector(".docx-wrapper")||wordHost().querySelector(".legacy")}
function wordAvailable(){const v=wordViewport(),s=getComputedStyle(v);return Math.max(1,v.clientWidth-parseFloat(s.paddingLeft||0)-parseFloat(s.paddingRight||0))}
function wordAvailableHeight(){const v=wordViewport(),s=getComputedStyle(v);return Math.max(1,v.clientHeight-parseFloat(s.paddingTop||0)-parseFloat(s.paddingBottom||0))}
function wordFit(w,h,available,availableHeight){return Math.min(1,Math.max(1,available-2)/Math.max(1,w),Math.max(1,availableHeight-2)/Math.max(1,h))}
function applyWordZoom(scale,point=null){
 const v=wordViewport(),host=wordHost(),node=wordView.node;if(!node||!node.isConnected)return;
 const before=node.getBoundingClientRect(),old=wordView.scale||1;
 const anchor=point?{x:(point.x-before.left)/old,y:(point.y-before.top)/old}:null;
 const next=Math.max(wordView.fit,Math.min(3,scale));
 wordView.height=node.offsetHeight;
 const scaledWidth=wordView.width*next,scaledHeight=wordView.height*next;
 host.style.width=Math.max(wordView.available,Math.ceil(scaledWidth))+"px";
 host.style.height=Math.ceil(scaledHeight)+"px";
 node.style.position="absolute";node.style.top="0";node.style.left=Math.max(0,(wordView.available-scaledWidth)/2)+"px";
 node.style.transform="scale("+next+")";
 wordView.scale=next;S.wordScale=next;
 if(anchor){const after=node.getBoundingClientRect();v.scrollLeft+=after.left+anchor.x*next-point.x;v.scrollTop+=after.top+anchor.y*next-point.y}
}
function fitWordEditor(reset=false){
 const host=wordHost(),node=wordPaper(),v=wordViewport();if(!node||!v.clientWidth||!v.clientHeight||wordExporting)return;
 const fresh=wordView.node!==node;
 // Fit once. A changed layout height, a scrollbar or keyboard must never trigger auto zoom.
 if(!fresh&&!reset)return;
 const available=wordAvailable(),availableHeight=wordAvailableHeight();
 node.style.zoom="";node.style.transform="none";node.style.position="relative";node.style.left="0";node.style.top="0";
 node.style.width=node.classList.contains("legacy")?"794px":"max-content";
 host.style.width="100%";host.style.height="auto";
 const pages=[...host.querySelectorAll("section.docx")];
 const natural=Math.max(1,...(pages.length?pages:[node]).map(p=>p.offsetWidth||p.getBoundingClientRect().width));
 node.style.width=natural+"px";
 const pageHeight=pages.length>1?pages[0].offsetHeight:node.offsetHeight;
 const fit=wordFit(natural,pageHeight,available,availableHeight);
 wordView={node,width:natural,height:node.offsetHeight,pageHeight,fit,scale:1,available,availableHeight,windowWidth:window.innerWidth};
 applyWordZoom(fit);v.scrollLeft=0;v.scrollTop=0;wordPinch=null;wordTapGuard=0;
}
function scheduleWordWidthFit(){
 clearTimeout(wordResizeTimer);
 wordResizeTimer=setTimeout(()=>{
  if(!$("editDoc").classList.contains("on")||!wordView.node?.isConnected||wordExporting||wordPinch||document.querySelector("dialog.ps-smart-dialog[open]")||Math.abs(window.innerWidth-wordView.windowWidth)<24)return;
  // A real window-width change (including device rotation) can refit once, after settling.
  const available=wordAvailable(),availableHeight=wordAvailableHeight();
  const wasFit=Math.abs(wordView.scale-wordView.fit)<.015,relative=wordView.scale/wordView.fit;
  wordView.available=available;wordView.availableHeight=availableHeight;wordView.windowWidth=window.innerWidth;
  wordView.fit=wordFit(wordView.width,wordView.pageHeight,available,availableHeight);
  applyWordZoom(wasFit?wordView.fit:wordView.fit*relative);
 },220);
}
async function initializeWordView(){
 const host=wordHost(),node=wordPaper();
 try{
  if(document.fonts?.ready)await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(node&&node===wordPaper())fitWordEditor(true);
 }finally{host.style.visibility=""}
}
(function bindWordGestures(){
 const v=wordViewport(),distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY),center=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2});
 const stop=e=>{if(e.cancelable)e.preventDefault()};
 v.addEventListener("touchstart",e=>{if(e.touches.length!==2||!wordView.node?.isConnected)return;stop(e);wordPinch={distance:Math.max(1,distance(e.touches)),scale:wordView.scale,point:center(e.touches)};wordTapGuard=performance.now()+500},{passive:false});
 v.addEventListener("touchmove",e=>{
  if(e.touches.length!==2||!wordView.node?.isConnected)return;
  stop(e);if(!wordPinch)wordPinch={distance:Math.max(1,distance(e.touches)),scale:wordView.scale,point:center(e.touches)};
  const p=center(e.touches);applyWordZoom(wordPinch.scale*distance(e.touches)/wordPinch.distance,wordPinch.point);
  v.scrollLeft+=wordPinch.point.x-p.x;v.scrollTop+=wordPinch.point.y-p.y;wordPinch.point=p;wordTapGuard=performance.now()+500;
 },{passive:false});
 const finish=e=>{if(!wordPinch)return;stop(e);wordTapGuard=performance.now()+250;if(e.touches.length<2)wordPinch=null};
 v.addEventListener("touchend",finish,{passive:false});v.addEventListener("touchcancel",finish,{passive:false});
 v.addEventListener("click",e=>{if(performance.now()<wordTapGuard){e.preventDefault();e.stopImmediatePropagation()}},true);
 v.addEventListener("gesturestart",e=>{if(wordView.node?.isConnected)stop(e)},{passive:false});
 v.addEventListener("gesturechange",e=>{if(wordView.node?.isConnected)stop(e)},{passive:false});
 // Content changes only update the scroll extent, never the fit or transform.
 if(typeof ResizeObserver==="function"){
  const extent=new ResizeObserver(()=>{
   if(wordExporting||!wordView.node?.isConnected||!$("editDoc").classList.contains("on"))return;
   const height=wordView.node.offsetHeight;
   if(height===wordView.height)return;
   wordView.height=height;wordHost().style.height=Math.ceil(height*wordView.scale)+"px";
  });
  new MutationObserver(()=>{const node=wordPaper();extent.disconnect();if(node)extent.observe(node)}).observe(wordHost(),{childList:true});
 }
})();

function rememberTextSelection(){
  const sel=window.getSelection();
  if(!sel||!sel.rangeCount)return false;
  const range=sel.getRangeAt(0),host=$("docEditor");
  if(!host.contains(range.commonAncestorContainer))return false;
  savedTextRange=range.cloneRange();
  return true;
}
function restoreTextSelection(){
  const host=$("docEditor"),range=savedTextRange;
  if(!range||!host.contains(range.startContainer)||!host.contains(range.endContainer))return false;
  const root=(range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement)?.closest('[contenteditable="true"]');
  if(!root||!host.contains(root))return false;
  try{root.focus({preventScroll:true});const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);return true}catch(_){return false}
}
function editorNotice(message){const el=$("editorStatus");el.textContent=message;el.hidden=!message}
function hideWordKeyboard(announce=true){
  const host=$("docEditor"),active=document.activeElement;
  if(host&&active&&host.contains(active)){rememberTextSelection();active.blur()}
  if(announce){try{navigator.virtualKeyboard?.hide()}catch(_){}editorNotice("Клавиатура скрыта. Коснитесь текста, чтобы продолжить.");}
  requestAnimationFrame(syncVisibleViewport)
}
let viewportPeak=0,viewportWidth=0,viewportFrame=0,tgFullscreen=false,tgTop=0,tgBottom=0,tgContentTop=0,tgContentBottom=0;
function syncVisibleViewport(){
  const vv=window.visualViewport,w=window.innerWidth,inner=window.innerHeight;
  const height=Math.round(vv&&Math.abs(vv.scale-1)<.05?Math.min(inner,vv.height):inner);
  if(!height||height<100)return;
  if(Math.abs(w-viewportWidth)>60){viewportPeak=height;viewportWidth=w}else viewportPeak=Math.max(viewportPeak,height);
  const cssHeight=height+"px";if(document.documentElement.style.getPropertyValue("--ps-visible-height")!==cssHeight)document.documentElement.style.setProperty("--ps-visible-height",cssHeight);
  $("editDoc").classList.toggle("keyboard-compact",height<550||viewportPeak-height>120);
}
function scheduleVisibleViewport(){cancelAnimationFrame(viewportFrame);viewportFrame=requestAnimationFrame(syncVisibleViewport)}
function telegramNativeEvent(name,data={}){
  try{if(typeof window.TelegramWebviewProxy?.postEvent==="function"){window.TelegramWebviewProxy.postEvent(name,JSON.stringify(data));return true}
  if(window.external&&typeof window.external.notify==="function"){window.external.notify(JSON.stringify({eventType:name,eventData:data}));return true}
  if(window.parent!==window&&document.referrer){const origin=new URL(document.referrer).origin;if(origin==="https://web.telegram.org"){window.parent.postMessage(JSON.stringify({eventType:name,eventData:data}),origin);return true}}
  }catch(_){}return false
}
function telegramBridgeAvailable(){try{return typeof window.TelegramWebviewProxy?.postEvent==="function"||typeof window.external?.notify==="function"||(window.parent!==window&&new URL(document.referrer).origin==="https://web.telegram.org")}catch(_){return false}}
function syncTelegramSafeArea(){const top=tgFullscreen?Math.max(44,tgTop+tgContentTop):0,bottom=tgFullscreen?tgBottom+tgContentBottom:0;document.documentElement.style.setProperty("--ps-tg-top",top+"px");document.documentElement.style.setProperty("--ps-tg-bottom",bottom+"px");scheduleVisibleViewport()}
function receiveTelegramEvent(name,data){
  if(typeof data==="string"){try{data=JSON.parse(data)}catch(_){return}}
  if(!data||typeof data!=="object")return;
  const inset=x=>Math.min(180,Math.max(0,Number(x)||0));
  if(name==="fullscreen_changed"){tgFullscreen=data.is_fullscreen===true;syncTelegramSafeArea();telegramNativeEvent("web_app_request_safe_area");telegramNativeEvent("web_app_request_content_safe_area")}
  else if(name==="safe_area_changed"){tgTop=inset(data.top);tgBottom=inset(data.bottom);syncTelegramSafeArea()}
  else if(name==="content_safe_area_changed"){tgContentTop=inset(data.top);tgContentBottom=inset(data.bottom);syncTelegramSafeArea()}
  else if(name==="viewport_changed")scheduleVisibleViewport();
}
function expandTelegram(full=true){if(!telegramBridgeAvailable())return;telegramNativeEvent("web_app_expand");if(full)telegramNativeEvent("web_app_request_fullscreen",{blur:false});telegramNativeEvent("web_app_request_safe_area");telegramNativeEvent("web_app_request_content_safe_area")}
function initTelegramLayout(){
  if(!telegramBridgeAvailable())return;
  const tg=window.Telegram||(window.Telegram={}),wv=tg.WebView||(tg.WebView={}),previous=wv.receiveEvent;
  wv.receiveEvent=(name,data)=>{if(typeof previous==="function")try{previous.call(wv,name,data)}catch(_){}receiveTelegramEvent(name,data)};
  if(!window.TelegramGameProxy)window.TelegramGameProxy={};
  if(typeof window.TelegramGameProxy.receiveEvent!=="function")window.TelegramGameProxy.receiveEvent=receiveTelegramEvent;
  if(!window.TelegramGameProxy_receiveEvent)window.TelegramGameProxy_receiveEvent=receiveTelegramEvent;
  window.addEventListener("message",e=>{if(e.source!==window.parent||e.origin!=="https://web.telegram.org")return;let d=e.data;try{if(typeof d==="string")d=JSON.parse(d)}catch(_){return}if(d)receiveTelegramEvent(d.eventType,d.eventData)});
  $("expandEditor").hidden=false;telegramNativeEvent("web_app_ready");expandTelegram(true)
}
$("hideKeyboard").addEventListener("pointerdown",e=>{e.preventDefault();rememberTextSelection();hideWordKeyboard()});
$("hideKeyboard").addEventListener("click",e=>{if(e.detail===0)hideWordKeyboard()});
$("expandEditor").onclick=()=>{hideWordKeyboard(false);expandTelegram(true)};
$("docEditor").addEventListener("focusin",()=>{editorNotice("");scheduleVisibleViewport()});
window.visualViewport?.addEventListener("resize",scheduleVisibleViewport);
window.visualViewport?.addEventListener("scroll",scheduleVisibleViewport);
window.addEventListener("resize",scheduleVisibleViewport);
window.addEventListener("orientationchange",()=>{viewportPeak=0;scheduleVisibleViewport()});
initTelegramLayout();syncVisibleViewport();
function updateFormatButtons(){
  document.querySelectorAll('.format-btn[data-cmd]').forEach(btn=>{
    let active=false;
    try{active=document.queryCommandState(btn.dataset.cmd)}catch(_){}
    btn.classList.toggle("active",!!active);
  });
}
function applyTextCommand(cmd){
  if(!restoreTextSelection())return;
  try{document.execCommand("styleWithCSS",false,true)}catch(_){}
  try{document.execCommand(cmd,false,null)}catch(_){}
  rememberTextSelection();updateFormatButtons();
}
function insertEditorContent(kind){
  if(!restoreTextSelection()){editorNotice("Сначала коснитесь места в тексте.");return}
  let inserted=false;
  try{
    if(kind==="nbsp")inserted=document.execCommand("insertText",false,"\u00A0");
    if(kind==="tab")inserted=document.execCommand("insertHTML",false,'<span class="ps-tab" contenteditable="false">&nbsp;</span>');
  }catch(_){}
  if(!inserted){
    const sel=window.getSelection(),host=$("docEditor");if(!sel||!sel.rangeCount)return;
    const r=sel.getRangeAt(0);if(!host.contains(r.commonAncestorContainer))return;
    const node=kind==="tab"?document.createElement("span"):document.createTextNode("\u00A0");
    if(kind==="tab"){node.className="ps-tab";node.contentEditable="false";node.textContent="\u00A0"}
    r.deleteContents();r.insertNode(node);r.setStartAfter(node);r.collapse(true);sel.removeAllRanges();sel.addRange(r)
  }
  rememberTextSelection();editorNotice("");
}
function setHyphenation(on){
  hyphenationOn=false;
  $("docEditor").classList.toggle("hyphenate",hyphenationOn);
  const b=$("hyphenToggle");
  b.classList.toggle("active",hyphenationOn);
  b.textContent=hyphenationOn?"Переносы: вкл":"Переносы: выкл";
}
document.addEventListener("selectionchange",()=>{
  if(!$("editDoc").classList.contains("on"))return;
  if(rememberTextSelection())updateFormatButtons();
});
document.querySelectorAll('.format-btn[data-cmd]').forEach(btn=>{
  const apply=e=>{e.preventDefault();applyTextCommand(btn.dataset.cmd)};
  btn.addEventListener("pointerdown",apply);
  btn.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")apply(e)});
  btn.addEventListener("click",e=>e.preventDefault());
});
document.querySelectorAll('.format-btn[data-insert]').forEach(btn=>{
  const apply=e=>{e.preventDefault();insertEditorContent(btn.dataset.insert)};
  btn.addEventListener("pointerdown",apply);
  btn.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")apply(e)});
  btn.addEventListener("click",e=>e.preventDefault());
});
$("hyphenToggle").addEventListener("pointerdown",e=>{e.preventDefault();setHyphenation(!hyphenationOn)});
$("hyphenToggle").addEventListener("click",e=>e.preventDefault());
$("docEditor").addEventListener("keydown",e=>{
  if(e.key==="Tab"&&e.target.closest?.('[contenteditable="true"]')){
    e.preventDefault();
    rememberTextSelection();
    insertEditorContent("tab");
  }
});

function configureEditorExample(exampleId){
  const button=$("editorExample");if(!button)return;
  button.hidden=!exampleId;
  button.onclick=exampleId?()=>{
    if(document.querySelector("dialog.ps-example-dialog[open]"))return;
    const dialog=document.createElement("dialog");dialog.className="ps-example-dialog";
    const top=document.createElement("div");top.className="ps-example-head";
    const title=document.createElement("strong");title.textContent="Образец заполнения";
    const close=document.createElement("button");close.type="button";close.className="btn";close.textContent="Вернуться к заполнению";close.onclick=()=>dialog.close();top.append(title,close);
    dialog.append(top,window.PersonalSignTemplates.renderExample(exampleId));document.body.append(dialog);
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
  }:null;
}
async function openEditableDocx(file,demoValues=null,exampleId=null){
  if(!window.docx)throw Error("Не удалось открыть документ Word.");
  const host=$("docEditor");host.innerHTML="";host.style.width="";host.style.height="";host.style.visibility="hidden";
  prog(true,"Открываем документ","Подготавливаем редактируемый текст");
  try{
    await docx.renderAsync(await file.arrayBuffer(),host,host,{className:"docx",inWrapper:true,breakPages:true,useBase64URL:true});
    const sections=[...host.querySelectorAll("section.docx")];
    if(!sections.length)throw Error("Не удалось отобразить документ Word.");
    sections.forEach(s=>{s.contentEditable="false";s.spellcheck=false;s.lang="ru"}); $("docEditor").lang="ru"; setHyphenation(false);
    S.file=file;S.format="docx";S.wordType="docx";$("editName").textContent=file.name;
    screen("editDoc");
    configureEditorExample(exampleId);
    PersonalSignWordFields.mount(host,editorNotice,demoValues,exampleId);
    await initializeWordView();
  }finally{host.style.visibility="";prog(false)}
}

async function openEditableDoc(file){
  if(!window.docToText)throw Error("Не удалось открыть документ Word.");
  const host=$("docEditor");host.innerHTML="";host.style.width="";host.style.height="";host.style.visibility="hidden";
  prog(true,"Открываем документ","Подготавливаем редактируемый текст");
  try{
    const ab=await file.arrayBuffer(),rich=docToText.html(ab),plain=docToText(ab);
    if(!rich&&!plain)throw Error("Этот DOC не удалось прочитать.");
    const d=document.createElement("div");d.className="legacy";d.contentEditable="false";d.spellcheck=false;
    d.innerHTML=(rich&&rich.body?rich.body:esc(plain||""));d.lang="ru";host.appendChild(d);$("docEditor").lang="ru";setHyphenation(false);
    S.file=file;S.format="doc";S.wordType="doc";$("editName").textContent=file.name;
    screen("editDoc");
    configureEditorExample(null);
    PersonalSignWordFields.mount(host,editorNotice);
    await initializeWordView();
  }finally{host.style.visibility="";prog(false)}
}

async function wordEditorToPdf(){
  const host=$("docEditor");
  if(!S.file||!S.wordType)return;
  hideWordKeyboard(false);window.getSelection()?.removeAllRanges();savedTextRange=null;
  host.classList.remove("ps-smart-active");
  prog(true,"Готовим PDF","Сохраняем ваши исправления");
  wordExporting=true;clearTimeout(wordResizeTimer);
  const paper=wordPaper();if(paper)paper.style.transform="none";host.style.overflow="visible";
  try{
    let bytes;
    if(S.wordType==="docx"){
      const sections=[...host.querySelectorAll("section.docx")];
      if(!sections.length)throw Error("Документ не найден.");
      const wrapper=wordPaper();
      if(wrapper)wrapper.style.transform="none";
      if(document.fonts&&document.fonts.ready)try{await document.fonts.ready}catch(_){}
      const out=await PDFLib.PDFDocument.create();
      for(let i=0;i<sections.length;i++){
        $("pdetail").textContent="Страница "+(i+1)+" из "+sections.length;
        const canvas=await html2canvas(sections[i],{scale:Math.min(devicePixelRatio||1,2),backgroundColor:"#fff",logging:false,useCORS:true});
        const png=await out.embedPng(canvas.toDataURL("image/png"));
        const w=sections[i].offsetWidth*72/96,h=sections[i].offsetHeight*72/96;
        const p=out.addPage([w,h]);p.drawImage(png,{x:0,y:0,width:w,height:h});
      }
      bytes=new Uint8Array(await out.save());
    }else{
      const d=host.querySelector(".legacy");if(!d)throw Error("Документ не найден.");
      bytes=await htmlCanvasToPdf(d);
    }
    const file=S.file,format=S.format;
    host.innerHTML="";
    await openPdf(bytes,file,format);
  }finally{wordExporting=false;host.style.overflow="";if(host.childNodes.length){host.classList.add("ps-smart-active");if(wordView.node?.isConnected)applyWordZoom(wordView.scale)}prog(false)}
}

async function openPdf(bytes,file,format){
  const pdf=await pdfjsLib.getDocument({data:bytes.slice()}).promise;
  try{if(S.pdf)await S.pdf.destroy()}catch(_){}
  Object.assign(S,{file,format,bytes,pdf,page:1,count:pdf.numPages,place:null,tap:null,final:null,base:null,signature:null,wordType:null,wordScale:1,pageDims:{},psig:null,sourceFormat:null});
  $("fname").textContent=file.name;$("sigWidth").value="2.6";$("sigBallpoint").checked=true;
  screen("sign");updateStep();await render();
}

async function choose(file){
  if(!file)return;
  try{
    if(/\.pdf$/i.test(file.name)||file.type==="application/pdf")return openPdf(new Uint8Array(await file.arrayBuffer()),file,"pdf");
    if(/\.docx$/i.test(file.name)||file.type.indexOf("wordprocessingml")>=0)return openEditableDocx(file);
    if(/\.doc$/i.test(file.name)||file.type==="application/msword")return openEditableDoc(file);
    throw Error("Выберите PDF, DOCX или DOC.");
  }catch(e){prog(false);alert(e.message||"Не удалось открыть документ.")}
}

function updateStep(){
  const has=!!(S.place&&S.signature);
  $("stepTitle").textContent=has?"Проверьте подпись":"Укажите место подписи";
  $("stepHelp").textContent=has
    ?"Передвиньте или измените размер. Толщину линии можно настроить ниже."
    :"Проверьте документ и коснитесь места, где должна стоять подпись.";
  $("signActions").hidden=!has;$("sigControls").hidden=!has;$("signHint").hidden=has;
}

async function render(){
  if(!S.pdf)return;
  const page=await S.pdf.getPage(S.page),baseViewport=page.getViewport({scale:1});
  S.pageDims[S.page]={w:baseViewport.width,h:baseViewport.height};
  const viewer=document.querySelector(".viewer"),width=Math.max(260,Math.min(760,viewer.clientWidth-14));
  const viewport=page.getViewport({scale:width/baseViewport.width}),dpr=Math.min(devicePixelRatio||1,2),canvas=$("pdfc");
  canvas.width=Math.round(viewport.width*dpr);canvas.height=Math.round(viewport.height*dpr);
  canvas.style.width=viewport.width+"px";canvas.style.height=viewport.height+"px";
  $("stage").style.width=viewport.width+"px";$("stage").style.height=viewport.height+"px";
  await page.render({canvasContext:canvas.getContext("2d"),viewport,transform:[dpr,0,0,dpr,0,0]}).promise;
  $("counter").textContent=S.page+" / "+S.count;$("prev").disabled=S.page<=1;$("next").disabled=S.page>=S.count;$("pageNav").hidden=S.count<=1;
  drawSignature();updateStep();
}

function syncPlaceAspect(){
  if(!S.place||!S.signature||!S.signature.aspect)return;
  const d=S.pageDims[S.place.page];
  if(!d)return;
  S.place.h=(S.place.w*d.w/S.signature.aspect)/d.h;
  S.place.x=clamp(0,Math.max(0,1-S.place.w),S.place.x);
  S.place.y=clamp(0,Math.max(0,1-S.place.h),S.place.y);
}

function drawSignature(){
  const el=$("sig");
  if(!S.place||!S.signature||S.place.page!==S.page){el.hidden=true;return}
  if(!Number.isFinite(S.place.h))syncPlaceAspect();
  el.hidden=false;
  el.style.left=(S.place.x*100)+"%";
  el.style.top=(S.place.y*100)+"%";
  el.style.width=(S.place.w*100)+"%";
  el.style.height=(S.place.h*100)+"%";
  $("sigimg").src=S.signature.url;
}

const pad=$("pad"),penWidth=$("penWidth"),ballpoint=$("ballpoint");

function psize(){
  const r=pad.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,3);
  pad.width=Math.max(1,Math.round(r.width*d));pad.height=Math.max(1,Math.round(r.height*d));predraw();
}
function pointFromEvent(e){
  const r=pad.getBoundingClientRect();
  return{x:clamp(0,1,(e.clientX-r.left)/r.width),y:clamp(0,1,(e.clientY-r.top)/r.height),t:e.timeStamp||performance.now(),p:(e.pressure&&e.pressure>0)?e.pressure:.5};
}
function appendPoint(e){
  const p=pointFromEvent(e),last=curStroke&&curStroke[curStroke.length-1];
  if(last){
    p.x=last.x*.22+p.x*.78;p.y=last.y*.22+p.y*.78;
    if(Math.hypot(p.x-last.x,p.y-last.y)<.00065)return;
  }
  curStroke.push(p);
}
function lineStyle(a,b,bw,ball,W,H){
  if(!ball)return{w:bw,a:1};
  const dx=(b.x-a.x)*W,dy=(b.y-a.y)*H,speed=Math.hypot(dx,dy)/Math.max(1,b.t-a.t);
  const pressure=clamp(.72,1.18,.82+(b.p||.5)*.44),speedFactor=clamp(.72,1.08,1.06-speed*.32);
  return{w:bw*pressure*speedFactor,a:clamp(.76,.98,.95-speed*.10)};
}
function drawStroke(ctx,st,W,H,bw,ball){
  if(!st.length)return;
  ctx.strokeStyle="#1f4e9e";ctx.fillStyle="#1f4e9e";ctx.lineCap="round";ctx.lineJoin="round";
  if(st.length===1){
    ctx.globalAlpha=.94;ctx.beginPath();ctx.arc(st[0].x*W,st[0].y*H,bw/2,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;return;
  }
  ctx.beginPath();ctx.moveTo(st[0].x*W,st[0].y*H);
  for(let i=1;i<st.length;i++){
    const a=st[i-1],b=st[i],n=st[i+1]||b,endX=((b.x+n.x)/2)*W,endY=((b.y+n.y)/2)*H,s=lineStyle(a,b,bw,ball,W,H);
    ctx.globalAlpha=s.a;ctx.lineWidth=s.w;ctx.quadraticCurveTo(b.x*W,b.y*H,endX,endY);ctx.stroke();
    ctx.beginPath();ctx.moveTo(endX,endY);
  }
  ctx.globalAlpha=1;
}
function predraw(){
  const r=pad.getBoundingClientRect();if(!r.width||!r.height)return;
  const d=pad.width/r.width,ctx=pad.getContext("2d"),bw=Number(penWidth.value)||2.6;
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,r.width,r.height);
  for(const st of (curStroke?[...strokes,curStroke]:strokes))drawStroke(ctx,st,r.width,r.height,bw,ballpoint.checked);
  $("okPad").disabled=!(strokes.length||curStroke);
}
function renderSignatureAsset(model){
  const H=900,W=Math.max(900,Math.round(H*(model.padAspect||1.8))),bw=(Number(model.width)||2.6)*4;
  let minx=1,miny=1,maxx=0,maxy=0;
  model.strokes.flat().forEach(p=>{minx=Math.min(minx,p.x);miny=Math.min(miny,p.y);maxx=Math.max(maxx,p.x);maxy=Math.max(maxy,p.y)});
  const full=document.createElement("canvas");full.width=W;full.height=H;const ctx=full.getContext("2d");
  for(const st of model.strokes)drawStroke(ctx,st,W,H,bw,model.ballpoint);
  const padPx=Math.max(18,bw*2.6),sx=Math.max(0,Math.floor(minx*W-padPx)),sy=Math.max(0,Math.floor(miny*H-padPx));
  const ex=Math.min(W,Math.ceil(maxx*W+padPx)),ey=Math.min(H,Math.ceil(maxy*H+padPx));
  const out=document.createElement("canvas");out.width=Math.max(1,ex-sx);out.height=Math.max(1,ey-sy);
  out.getContext("2d").drawImage(full,sx,sy,out.width,out.height,0,0,out.width,out.height);
  return{url:out.toDataURL("image/png"),aspect:out.width/out.height};
}
function openPad(existing){
  if(existing&&S.signature){
    strokes=cloneStrokes(S.signature.strokes);penWidth.value=String(S.signature.width);ballpoint.checked=!!S.signature.ballpoint;
  }else{
    strokes=[];penWidth.value=String($("sigWidth").value||2.6);ballpoint.checked=$("sigBallpoint").checked;
  }
  curStroke=null;penDown=false;$("modal").classList.add("on");requestAnimationFrame(psize);
}
function closePad(){$("modal").classList.remove("on")}

pad.onpointerdown=e=>{e.preventDefault();penDown=true;curStroke=[];appendPoint(e);pad.setPointerCapture?.(e.pointerId);predraw()};
pad.onpointermove=e=>{
  if(!penDown)return;e.preventDefault();
  const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];
  for(const ev of evs)appendPoint(ev);
  predraw();
};
function endStroke(e){
  if(!penDown)return;penDown=false;
  if(curStroke&&curStroke.length)strokes.push(curStroke);
  curStroke=null;predraw();try{pad.releasePointerCapture?.(e.pointerId)}catch(_){}
}
pad.onpointerup=endStroke;pad.onpointercancel=endStroke;
penWidth.oninput=predraw;ballpoint.onchange=predraw;
$("clearPad").onclick=()=>{strokes=[];curStroke=null;predraw()};
$("cancelPad").onclick=()=>{closePad();S.tap=null};

$("okPad").onclick=()=>{
  const r=pad.getBoundingClientRect();
  const model={strokes:cloneStrokes(strokes),width:Number(penWidth.value)||2.6,ballpoint:ballpoint.checked,padAspect:r.width/Math.max(1,r.height)};
  const asset=renderSignatureAsset(model);model.url=asset.url;model.aspect=asset.aspect;S.signature=model;
  $("sigWidth").value=String(model.width);$("sigBallpoint").checked=model.ballpoint;
  if(!S.place){
    const d=S.pageDims[S.page],w=.32,h=d?(w*d.w/model.aspect)/d.h:.10,t=S.tap||{x:.65,y:.72};
    S.place={page:S.page,x:clamp(0,1-w,t.x-w/2),y:clamp(0,Math.max(0,1-h),t.y-h/2),w,h};
  }
  closePad();S.tap=null;drawSignature();updateStep();
};

function refreshSignatureStyle(){
  if(!S.signature)return;
  S.signature.width=Number($("sigWidth").value)||2.6;S.signature.ballpoint=$("sigBallpoint").checked;
  const asset=renderSignatureAsset(S.signature);S.signature.url=asset.url;S.signature.aspect=asset.aspect;syncPlaceAspect();drawSignature();
}
$("sigWidth").oninput=refreshSignatureStyle;
$("sigBallpoint").onchange=refreshSignatureStyle;
$("redraw").onclick=()=>openPad(true);
$("removeSig").onclick=()=>{S.place=null;S.signature=null;$("sig").hidden=true;updateStep()};

$("stage").addEventListener("pointerup",e=>{
  if(e.target.closest(".sig")||S.signature)return;
  const r=$("stage").getBoundingClientRect();
  S.tap={x:clamp(0,1,(e.clientX-r.left)/r.width),y:clamp(0,1,(e.clientY-r.top)/r.height)};
  openPad(false);
});

$("sig").onpointerdown=e=>{
  if(e.target===$("handle")||!S.place)return;e.preventDefault();
  const r=$("stage").getBoundingClientRect();
  move={type:"m",sx:e.clientX,sy:e.clientY,x:S.place.x,y:S.place.y,r};
  e.currentTarget.setPointerCapture?.(e.pointerId);
};
$("handle").onpointerdown=e=>{
  if(!S.place||!S.signature)return;e.preventDefault();e.stopPropagation();
  const r=$("stage").getBoundingClientRect();
  move={type:"r",sx:e.clientX,sy:e.clientY,w:S.place.w,r};
  e.currentTarget.setPointerCapture?.(e.pointerId);
};

window.addEventListener("pointermove",e=>{
  if(!move||!S.place||!S.signature)return;
  if(move.type==="m"){
    S.place.x=clamp(0,1-S.place.w,move.x+(e.clientX-move.sx)/move.r.width);
    S.place.y=clamp(0,Math.max(0,1-S.place.h),move.y+(e.clientY-move.sy)/move.r.height);
  }else{
    const d=S.pageDims[S.place.page];
    const dx=(e.clientX-move.sx)/move.r.width;
    const dy=(e.clientY-move.sy)/move.r.height;
    const dyAsWidth=d?dy*S.signature.aspect*d.h/d.w:dy;
    const delta=Math.abs(dx)>=Math.abs(dyAsWidth)?dx:dyAsWidth;
    S.place.w=clamp(.10,.78,move.w+delta);
    syncPlaceAspect();
  }
  drawSignature();
});
window.addEventListener("pointerup",()=>move=null);

let signingBusy=false;
async function finalize(){
  if(signingBusy||!S.place||!S.signature||!S.bytes)return;
  signingBusy=true;$("finish").disabled=true;
  prog(true,"Подписываем документ","Добавляем подпись в PDF");
  try{
    const originalName=S.file.name,doc=await PDFLib.PDFDocument.load(S.bytes.slice()),page=doc.getPages()[S.place.page-1];
    if(doc.getForm().getFields().some(f=>f instanceof PDFLib.PDFSignature))throw Error("Этот PDF уже содержит цифровую подпись. Откройте неподписанный оригинал.");
    const image=await doc.embedPng(S.signature.url),size=page.getSize(),w=S.place.w*size.width,h=S.place.h*size.height;
    page.drawImage(image,{x:S.place.x*size.width,y:size.height-S.place.y*size.height-h,width:w,height:h});
    $("pdetail").textContent="Встраиваем цифровое подтверждение и проверяем документ";
    const localKey=await key(),sealed=await PersonalSignPDFSeal.seal(doc,localKey);
    const record=await mkpsig(sealed.bytes,S.format,localKey);
    await saveLocalProof(record);
    S.final=sealed.bytes;S.base=base(originalName)+"_signed";S.psig=record;S.sourceFormat=S.format;$("vaultSaveStatus").textContent="Цифровое подтверждение встроено. PDF готов к отправке.";
    try{if(S.pdf)await S.pdf.destroy()}catch(_){}
    S.pdf=null;S.bytes=null;S.file=null;S.format=null;S.place=null;S.tap=null;S.signature=null;
    strokes=[];curStroke=null;penDown=false;$("sig").hidden=true;$("sigimg").removeAttribute("src");
    $("pdfc").width=1;$("pdfc").height=1;pad.width=1;pad.height=1;screen("done");try{window.PersonalSignRating?.signed()}catch(_){}
  }catch(e){alert(e.message||"Не удалось подписать документ.")}
  finally{signingBusy=false;$("finish").disabled=false;prog(false)}
}

function closeHelp(){
  $("helpModal").hidden=true;
  $("helpImage").removeAttribute("src");
}
document.querySelectorAll(".help-link").forEach(btn=>btn.addEventListener("click",()=>{
  const home=btn.dataset.instruction==="home";
  $("helpInstructions").hidden=!home;
  $("helpImage").hidden=home;
  if(!home){$("helpImage").src="./help/how-to-use.webp";$("helpImage").alt="Как пользоваться Personal Sign";}
  $("helpModal").hidden=false;
  $("helpClose").focus();
}));
$("helpDone").onclick=closeHelp;
$("helpClose").onclick=closeHelp;
$("helpModal").addEventListener("click",e=>{if(e.target===$("helpModal"))closeHelp()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("helpModal").hidden)closeHelp()});

$("start").onclick=()=>$("picker").click();
(function mountTemplateLibrary(){
  const list=$("templateList"),status=$("templateStatus"),api=window.PersonalSignTemplates;
  if(!list||!status||!api)return;
  for(const template of api.catalog){
    const button=document.createElement("button");button.type="button";button.className="ps-template-item";
    const mark=document.createElement("span");mark.className="ps-template-mark";mark.textContent="▤";mark.setAttribute("aria-hidden","true");
    const copy=document.createElement("span"),title=document.createElement("b"),category=document.createElement("small"),note=document.createElement("small");
    title.textContent=template.title;category.textContent=template.category;note.textContent=template.source;copy.append(title,category,note);
    const arrow=document.createElement("span");arrow.className="ps-chevron";arrow.textContent="›";arrow.setAttribute("aria-hidden","true");button.append(mark,copy,arrow);list.append(button);
    const openTemplate=async()=>{
      const buttons=[...list.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);
      status.hidden=false;status.textContent="Подготавливаем бланк…";
      prog(true,"Открываем шаблон","Создаём чистый документ на устройстве");
      try{
        const file=await api.create(template.id,false);
        await openEditableDocx(file,null,template.id);
        status.textContent="";status.hidden=true;
      }catch(e){status.textContent=e.message||"Не удалось открыть шаблон. Повторите попытку.";}
      finally{prog(false);buttons.forEach(b=>b.disabled=false);}
    };
    button.onclick=openTemplate;
  }
})();
$("picker").onchange=e=>{choose(e.target.files[0]);e.target.value=""};
$("editBack").onclick=async()=>{await wipeSession();screen("home")};
$("editContinue").onclick=wordEditorToPdf;
$("homeBtn").onclick=async()=>{await wipeSession();screen("home")};
$("doneHome").onclick=async()=>{await wipeSession();screen("home")};
$("prev").onclick=async()=>{if(S.page>1){S.page--;await render()}};
$("next").onclick=async()=>{if(S.page<S.count){S.page++;await render()}};
$("finish").onclick=finalize;
$("getPdf").onclick=()=>{if(S.final)dl(S.final,S.base+".pdf","application/pdf")};

window.addEventListener("resize",()=>{
  if($("modal").classList.contains("on"))psize();
  if($("editDoc").classList.contains("on"))scheduleWordWidthFit();
  if(S.pdf&&$("sign").classList.contains("on"))render().catch(()=>{});
});

function hex(a){return [...a].map(x=>x.toString(16).padStart(2,"0")).join("")}
async function sha(b){return new Uint8Array(await crypto.subtle.digest("SHA-256",b instanceof Uint8Array?b:new Uint8Array(b)))}
function b64u(a){let s="";a.forEach(x=>s+=String.fromCharCode(x));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function unb64(s){s=s.replace(/-/g,"+").replace(/_/g,"/");s=s.padEnd(Math.ceil(s.length/4)*4,"=");return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
function db(){return new Promise((ok,no)=>{const r=indexedDB.open("personal-sign",2);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("keys"))d.createObjectStore("keys");if(!d.objectStoreNames.contains("vault"))d.createObjectStore("vault",{keyPath:"id"})};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function key(){const d=await db();const old=await new Promise((ok,no)=>{const r=d.transaction("keys","readonly").objectStore("keys").get("k");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});if(old)return old;const p=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);const jwk=await crypto.subtle.exportKey("jwk",p.publicKey);const rec={privateKey:p.privateKey,publicKeyJwk:jwk};await new Promise((ok,no)=>{const r=d.transaction("keys","readwrite").objectStore("keys").put(rec,"k");r.onsuccess=ok;r.onerror=()=>no(r.error)});return rec}
async function mkpsig(bytes,sourceFormat,localKey=null){const h=hex(await sha(bytes)),k=localKey||await key(),m=new TextEncoder().encode("PERSONAL-SIGN-1\n"+h),sg=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},k.privateKey,m));return{format:"PERSONAL-SIGN-1",documentSha256:h,signedAt:new Date().toISOString(),algorithm:"ECDSA-P256-SHA256",publicKeyJwk:k.publicKeyJwk,signatureBase64Url:b64u(sg),sourceFormat,appVersion:"2.9.0-dev.8"}}
async function saveLocalProof(proof){
 const d=await db();await new Promise((ok,no)=>{const tx=d.transaction("keys","readwrite");tx.objectStore("keys").put(proof,"proof:"+proof.documentSha256);tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||Error("Local proof transaction aborted"))});
}
let vaultSessionKey=null,vaultLockTimer=null;
async function keyGet(name){const d=await db();return await new Promise((ok,no)=>{const r=d.transaction("keys","readonly").objectStore("keys").get(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function keyPut(name,value){const d=await db();return await new Promise((ok,no)=>{const r=d.transaction("keys","readwrite").objectStore("keys").put(value,name);r.onsuccess=()=>ok();r.onerror=()=>no(r.error)})}
async function keyDelete(name){const d=await db();return await new Promise((ok,no)=>{const r=d.transaction("keys","readwrite").objectStore("keys").delete(name);r.onsuccess=()=>ok();r.onerror=()=>no(r.error)})}
async function deriveVaultKey(secret,salt,iterations){const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),"PBKDF2",false,["deriveKey"]);return await crypto.subtle.deriveKey({name:"PBKDF2",salt:new Uint8Array(salt),iterations,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])}
function lockVault(){vaultSessionKey=null;if(vaultLockTimer){clearTimeout(vaultLockTimer);vaultLockTimer=null}const list=$("vaultList");if(list){list.replaceChildren();if($("vault").classList.contains("on")&&$("vaultEmpty").hidden){$("vaultOpen").hidden=false;$("vaultStatus").textContent="Хранилище заблокировано."}}}
function armVaultLock(){if(vaultLockTimer)clearTimeout(vaultLockTimer);if(vaultSessionKey)vaultLockTimer=setTimeout(lockVault,120000)}
function touchVault(){if(vaultSessionKey)armVaultLock()}
async function setupVaultProtection(){let p1=await requestVaultSecret("Создай пароль хранилища","Не менее 8 символов. Запомни его: восстановить пароль нельзя.");if(p1===null)return false;if(p1.length<8){alert("Нужно минимум 8 символов.");return false}let p2=await requestVaultSecret("Повтори пароль","Введи тот же пароль ещё раз.");if(p2===null)return false;if(p1!==p2){alert("PIN/пароли не совпадают.");return false}const salt=Array.from(crypto.getRandomValues(new Uint8Array(16))),iterations=350000,k=await deriveVaultKey(p1,salt,iterations),checkIv=crypto.getRandomValues(new Uint8Array(12)),checkCipher=await crypto.subtle.encrypt({name:"AES-GCM",iv:checkIv},k,new TextEncoder().encode("PERSONAL-SIGN-VAULT-1"));const cfg={version:1,salt,iterations,checkIv:Array.from(checkIv),checkCipher:Array.from(new Uint8Array(checkCipher))};const legacy=await keyGet("vault-aes"),recs=await vaultRecords(),migrated=[];if(legacy&&recs.length){try{for(const rec of recs){const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(rec.iv)},legacy,rec.cipher),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,plain);migrated.push({...rec,iv:Array.from(iv),cipher})}}catch(e){alert("Не удалось перенести существующий Vault. Защита PIN не включена.");return false}}const d=await db();await new Promise((ok,no)=>{const tx=d.transaction(["keys","vault"],"readwrite");tx.objectStore("keys").put(cfg,"vault-pin-config");tx.objectStore("keys").delete("vault-aes");for(const rec of migrated)tx.objectStore("vault").put(rec);tx.oncomplete=ok;tx.onerror=()=>no(tx.error)});vaultSessionKey=k;armVaultLock();p1=p2="";return true}
async function unlockVault(){if(vaultSessionKey){touchVault();return true}const cfg=await keyGet("vault-pin-config");if(!cfg)return await setupVaultProtection();for(let attempt=1;attempt<=3;attempt++){let secret=await requestVaultSecret("Открой хранилище","Введи свой пароль. Он не отправляется на сервер.");if(secret===null)return false;try{const k=await deriveVaultKey(secret,cfg.salt,cfg.iterations),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(cfg.checkIv)},k,new Uint8Array(cfg.checkCipher));secret="";if(new TextDecoder().decode(plain)==="PERSONAL-SIGN-VAULT-1"){vaultSessionKey=k;armVaultLock();return true}}catch(e){}if(attempt<3)await new Promise(r=>setTimeout(r,attempt*700));alert(attempt<3?"Неверный PIN/пароль.":"Vault остаётся заблокированным.")}return false}
function bytesB64(a){let s="",step=32768;for(let i=0;i<a.length;i+=step)s+=String.fromCharCode(...a.subarray(i,Math.min(a.length,i+step)));return btoa(s)}
function b64Bytes(s){const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}
async function vaultSaveCurrent(){if(!S.final||!S.psig)return;if(!await unlockVault())throw Error("Vault заблокирован");const k=vaultSessionKey,iv=crypto.getRandomValues(new Uint8Array(12)),id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(16).slice(2)),payload=new TextEncoder().encode(JSON.stringify({name:S.base+".pdf",pdf:bytesB64(S.final),psig:S.psig,embedded:true})),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,payload),rec={id,createdAt:Date.now(),iv:Array.from(iv),cipher};const d=await db();await new Promise((ok,no)=>{const r=d.transaction("vault","readwrite").objectStore("vault").put(rec);r.onsuccess=ok;r.onerror=()=>no(r.error)});touchVault();return id}
async function vaultRecords(){const d=await db();return await new Promise((ok,no)=>{const r=d.transaction("vault","readonly").objectStore("vault").getAll();r.onsuccess=()=>ok((r.result||[]).sort((a,b)=>b.createdAt-a.createdAt));r.onerror=()=>no(r.error)})}
async function vaultDecode(rec){if(!vaultSessionKey)throw Error("Vault locked");const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(rec.iv)},vaultSessionKey,rec.cipher);touchVault();return JSON.parse(new TextDecoder().decode(plain))}
async function vaultDelete(id){if(!await unlockVault())return;const d=await db();await new Promise((ok,no)=>{const r=d.transaction("vault","readwrite").objectStore("vault").delete(id);r.onsuccess=ok;r.onerror=()=>no(r.error)});touchVault()}
async function vaultCount(){return (await vaultRecords()).length}


function requestVaultSecret(title,help){
 return new Promise(resolve=>{const d=$("vaultSecret"),f=$("vaultSecretForm"),input=$("vaultSecretInput");$("vaultSecretTitle").textContent=title;$("vaultSecretHelp").textContent=help;input.value="";
 let finished=false;function finish(value){if(finished)return;finished=true;input.value="";f.onsubmit=null;$("vaultSecretCancel").onclick=null;d.oncancel=null;d.onclose=null;if(d.open)d.close();resolve(value)}
 f.onsubmit=e=>{e.preventDefault();if(input.value.length>=8)finish(input.value)};
 $("vaultSecretCancel").onclick=()=>finish(null);d.oncancel=e=>{e.preventDefault();finish(null)};d.onclose=()=>finish(null);d.showModal();input.focus();
 });
}
async function ensurePsig(){if(!S.final)throw Error("Сначала подпиши документ.");if(!S.psig)S.psig=await mkpsig(S.final,S.sourceFormat||"PDF");return S.psig}
async function openLocalVault(){
 screen("vault");$("vaultList").replaceChildren();$("vaultStatus").textContent="Проверяем хранилище…";$("vaultOpen").hidden=true;$("vaultEmpty").hidden=true;
 try{const n=await vaultCount();if(!$("vault").classList.contains("on"))return;$("vaultEmpty").hidden=n>0;$("vaultOpen").hidden=n===0;$("vaultStatus").textContent=n?"Документов: "+n+". Открой хранилище своим паролем.":""}catch(e){$("vaultStatus").textContent="Хранилище недоступно в этом браузере."}
}
async function renderLocalVault(){
 const b=$("vaultOpen"),list=$("vaultList");b.disabled=true;list.replaceChildren();try{
 if(!await unlockVault()){$("vaultStatus").textContent="Хранилище заблокировано.";return}
 if(document.hidden||!$("vault").classList.contains("on")){lockVault();return}
 const recs=await vaultRecords();$("vaultEmpty").hidden=recs.length>0;
 for(const rec of recs){if(!vaultSessionKey||!$("vault").classList.contains("on"))break;let name="Зашифрованный документ",legacy=false;try{const payload=await vaultDecode(rec);name=payload.name||name;legacy=!payload.embedded&&!!payload.psig}catch(_){}
 if(!vaultSessionKey||!$("vault").classList.contains("on"))break;
 const item=document.createElement("article"),label=document.createElement("b"),actions=document.createElement("div");item.className="ps-vault-item";label.textContent=name;item.append(label,actions);
 for(const type of (legacy?["PDF","Старый файл проверки","Удалить"]:["PDF","Удалить"])){const btn=document.createElement("button");btn.type="button";btn.className="btn";btn.textContent=type;btn.onclick=async()=>{if(!vaultSessionKey)return;btn.disabled=true;try{if(type==="Удалить"){if(confirm("Удалить этот документ из хранилища?")){await vaultDelete(rec.id);await renderLocalVault()}}else{const payload=await vaultDecode(rec);if(!vaultSessionKey||!$("vault").classList.contains("on"))return;if(type==="PDF")dl(b64Bytes(payload.pdf),payload.name,"application/pdf");else dl(JSON.stringify(payload.psig,null,2),payload.name.replace(/\.pdf$/i,"")+".psig","application/json")}}catch(e){$("vaultStatus").textContent="Не удалось открыть документ."}finally{btn.disabled=false}};actions.append(btn)}
 list.append(item)}
 if(vaultSessionKey&&$("vault").classList.contains("on")){$("vaultStatus").textContent="Хранилище открыто. Автоблокировка через 2 минуты.";$("vaultOpen").hidden=true}
 }catch(e){$("vaultStatus").textContent="Не удалось открыть хранилище: "+(e.message||"ошибка")}finally{b.disabled=false}
}
async function verifyPair(){
 const f=$("vpdf").files[0],s=$("vpsig").files[0],out=$("vresult"),b=$("verifyRun");resetSchoolVerify();out.hidden=false;out.className="ps-result";if(!f||!s){out.textContent="Выбери оба файла.";return}if(s.size>65536||f.size>50*1024*1024){out.textContent="Файл слишком большой для проверки.";return}
 b.disabled=true;$("verifyBack").disabled=true;for(const id of ["vpdf","vpsig","schoolVerifyMessage"])$(id).disabled=true;out.textContent="Проверяем…";try{
 const o=JSON.parse(await s.text());if(o.format!=="PERSONAL-SIGN-1"||o.algorithm!=="ECDSA-P256-SHA256"||typeof o.documentSha256!=="string"||!/^[a-f0-9]{64}$/.test(o.documentSha256)||typeof o.signatureBase64Url!=="string"||o.signatureBase64Url.length>128||o.publicKeyJwk?.kty!=="EC"||o.publicKeyJwk?.crv!=="P-256"||o.publicKeyJwk.d)throw Error("Неверный формат .PSIG.");
 const h=hex(await sha(new Uint8Array(await f.arrayBuffer()))),pub=await crypto.subtle.importKey("jwk",o.publicKeyJwk,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]),m=new TextEncoder().encode("PERSONAL-SIGN-1\n"+o.documentSha256),ok=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,unb64(o.signatureBase64Url),m);
 out.className="ps-result "+(ok&&h===o.documentSha256?"ok":"err");out.textContent=!ok?"Файл проверки повреждён или подпись ключа не совпала.":h!==o.documentSha256?"PDF изменён или выбран другой документ.":"PDF совпадает с версией, зафиксированной этим ключом. Личность подписавшего не проверяется.";
 const msg=$("schoolVerifyMessage").value.trim(),v=$("schoolVerifyResult");if(msg&&ok&&h===o.documentSha256){const matched=schoolHashFromMessage(msg)===h;v.hidden=false;v.className="ps-result "+(matched?"ok":"err");v.textContent=matched?"Отпечаток из сообщения совпадает с PDF. Личность и полномочия родителя проверяет школа.":"Отпечаток из сообщения отсутствует или не совпадает. Запросите подтверждение у родителя."}
 }catch(e){out.className="ps-result err";out.textContent="Не удалось проверить: "+(e.message||"неверный файл")}finally{b.disabled=false;$("verifyBack").disabled=false;for(const id of ["vpdf","vpsig","schoolVerifyMessage"])$(id).disabled=false}
}
$("openVault").onclick=openLocalVault;
$("vaultOpen").onclick=renderLocalVault;$("vaultLock").onclick=lockVault;
$("vaultBack").onclick=()=>{lockVault();screen("home")};
$("openVerify").onclick=()=>{$("vpdf").value="";$("vpsig").value="";$("schoolVerifyMessage").value="";resetSchoolVerify();$("vresult").hidden=true;screen("verify")};
$("verifyBack").onclick=()=>{$("vpdf").value="";$("vpsig").value="";$("schoolVerifyMessage").value="";resetSchoolVerify();$("vresult").hidden=true;screen("home")};
let verifyBusy=false;
async function verifySelected(){
 if(verifyBusy)return;
 const f=$("vpdf").files[0],out=$("vresult"),b=$("verifyRun");
 resetSchoolVerify();out.hidden=false;out.className="ps-result";
 if(!f){out.textContent="Выберите PDF.";return}
 if(f.size>50*1024*1024){out.textContent="Файл слишком большой для проверки.";return}
 verifyBusy=true;b.disabled=true;$("verifyBack").disabled=true;$("vpdf").disabled=true;$("vpsig").disabled=true;
 out.textContent="Проверяем документ…";
 let legacy=false;
 try{
   const result=await PersonalSignPDFSeal.verify(new Uint8Array(await f.arrayBuffer()));
   if(result.status==="valid"){out.className="ps-result ok";out.textContent="Документ не изменён относительно встроенного цифрового подтверждения. Личность подписанта не установлена."}
   else if(result.status==="unsigned"&&$("vpsig").files[0])legacy=true;
   else if(result.status==="unsigned"){out.textContent="Поддерживаемое цифровое подтверждение не найдено. Целостность не подтверждена."}
   else{out.className="ps-result err";out.textContent="Проверка не пройдена: цифровое подтверждение повреждено, не поддерживается или документ изменён."}
 }catch(e){out.className="ps-result err";out.textContent="Не удалось проверить документ."}
 finally{verifyBusy=false;b.disabled=false;$("verifyBack").disabled=false;$("vpdf").disabled=false;$("vpsig").disabled=false}
 if(legacy)await verifyPair();
}
$("verifyRun").onclick=verifySelected;
$("openPrivacy").onclick=()=>screen("privacy");$("privacyBack").onclick=$("privacyReturn").onclick=()=>screen("home");
function doneBusy(on){for(const id of ["saveVault","doneHome","getPdf","schoolOpen"])$(id).disabled=on}
let schoolFile=null;
function resetSchoolVerify(){const out=$("schoolVerifyResult");out.hidden=true;out.textContent="";out.className="ps-result";}
function schoolHashFromMessage(message){const matches=[...String(message).matchAll(/^SHA-256:\s*([a-f0-9]{64})\s*$/gim)];return matches.length===1?matches[0][1].toLowerCase():null}
function clearSchool(){schoolFile=null;$("schoolStatus").textContent="";$("schoolZip").disabled=true;$("schoolShare").disabled=true}
function prepareSchool(){
 clearSchool();screen("school");
 if(!S.final||!S.psig){$("schoolStatus").textContent="Сначала подпишите документ.";return}
 schoolFile=new File([S.final],S.base+".pdf",{type:"application/pdf"});
 $("schoolZip").disabled=false;$("schoolShare").disabled=false;
 $("schoolStatus").textContent="PDF готов. Выберите MAX и личный чат получателя.";
}
$("schoolOpen").onclick=prepareSchool;
$("schoolBack").onclick=()=>{clearSchool();screen("done")};
$("schoolZip").onclick=()=>{if(schoolFile)dl(schoolFile,schoolFile.name,"application/pdf")};
$("schoolShare").onclick=async()=>{
 if(!schoolFile)return;
 const data={files:[schoolFile]},status=$("schoolStatus");
 let can=false;try{can=typeof navigator.share==="function"&&!!navigator.canShare?.(data)}catch(_){}
 if(!can){status.textContent="Скачайте PDF и прикрепите его в личном чате MAX вручную.";dl(schoolFile,schoolFile.name,"application/pdf");return}
 const button=$("schoolShare");button.disabled=true;$("schoolBack").disabled=true;
 try{await navigator.share(data);status.textContent="Проверьте, что PDF отправлен нужному получателю."}
 catch(e){status.textContent=e.name==="AbortError"?"Отправка отменена.":"Меню отправки недоступно. Скачайте PDF и прикрепите его вручную."}
 finally{button.disabled=false;$("schoolBack").disabled=false}
};
$("vpdf").addEventListener("change",()=>{$("vpsig").value="";resetSchoolVerify();if($("vpdf").files[0])verifySelected();else $("vresult").hidden=true});
$("vpsig").addEventListener("change",()=>{resetSchoolVerify();if($("vpdf").files[0])verifySelected()});
$("schoolVerifyMessage").addEventListener("input",()=>{resetSchoolVerify();});

$("saveVault").onclick=async()=>{doneBusy(true);try{$("vaultSaveStatus").textContent="Готовим защищённое сохранение…";await ensurePsig();await vaultSaveCurrent();$("vaultSaveStatus").textContent="Документ сохранён в хранилище."}catch(e){$("vaultSaveStatus").textContent=e.message||"Не удалось сохранить документ."}finally{doneBusy(false);lockVault()}};
document.addEventListener("visibilitychange",()=>{if(document.hidden)lockVault()});
window.addEventListener("pagehide",lockVault);

if("serviceWorker"in navigator){
 const service=navigator.serviceWorker;
 let registration=null,hadController=!!service.controller,reloading=false;
 const update=()=>{if(registration&&navigator.onLine!==false)registration.update().catch(()=>{})};
 service.addEventListener("controllerchange",()=>{
  const changed=hadController;hadController=!!service.controller;
  // Never reload an in-progress document or an open dialog.
  if(changed&&!reloading&&$("home").classList.contains("on")&&!S.file&&!$("progress").classList.contains("on")&&!document.querySelector("dialog[open]")&&navigator.onLine!==false){
   reloading=true;location.reload();
  }
 });
 const register=async()=>{try{registration=await service.register("./sw.js",{updateViaCache:"none"});update()}catch(_){}};
 if(document.readyState==="complete")register();else window.addEventListener("load",register,{once:true});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)update()});
 window.addEventListener("pageshow",update);
}
})();