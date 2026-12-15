/* Aggregate visits: one local boolean, no identifier is created or sent. */
(function(){
"use strict";
const number=document.getElementById("usageNumber"),note=document.getElementById("usageNote"),off=document.getElementById("usageNo");
if(!number||!note||!off)return;
const MARK="personal-sign-visit-confirmed-v2",OPT="personal-sign-visit-off",LEGACY="personal-sign-usage-v1";
let busy=false;
function local(){try{return {marked:localStorage.getItem(MARK)==="1",off:localStorage.getItem(OPT)==="1",legacy:JSON.parse(localStorage.getItem(LEGACY)||"null")}}catch(_){return null}}
const privacy=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==="1";
const excluded=s=>!s||s.off||privacy()||navigator.webdriver===true||["declined","revoke"].includes(s.legacy?.status);
function render(){const s=local();off.hidden=excluded(s);note.textContent=excluded(s)?"Статистика отключена для этого браузера.":"Счётчик хранит только общее число. Отметка о посещении остаётся в браузере."}
async function request(method="GET"){const r=await fetch(method==="GET"?"/api/usage/count":"/api/usage/visit",{method,credentials:"omit",cache:"no-store",referrerPolicy:"same-origin"});if(!r.ok){const e=Error("count HTTP "+r.status);e.rejected=r.status===403||r.status===400||r.status===405;throw e;}const d=await r.json();if(!Number.isSafeInteger(d.count)||d.count<0)throw Error("count");number.textContent=d.count.toLocaleString("ru-RU")}
async function count(){
 const s=local();
 if(excluded(s)||s.marked||s.legacy?.status==="active"||s.legacy?.status==="pending"||navigator.onLine===false){await request();return}
 // Reserve a local boolean to prevent duplicate submissions, including ambiguous network failures.
 try{localStorage.setItem(MARK,"1")}catch(_){await request();return}
 try{await request("POST")}catch(e){if(e.rejected)try{localStorage.removeItem(MARK)}catch(_){}throw e}
}
async function start(){
 if(busy||document.visibilityState==="hidden")return;
 busy=true;render();
 try{if(navigator.locks?.request)await navigator.locks.request("personal-sign-visit-count",count);else await count()}catch(e){note.textContent="Счётчик: "+e.message+". Подписание работает независимо.";try{await request()}catch(_){}}
 finally{busy=false}
}
off.onclick=()=>{try{localStorage.setItem(OPT,"1");render()}catch(_){}};
start();window.addEventListener("online",start);document.addEventListener("visibilitychange",start);window.addEventListener("focus",start);
})();