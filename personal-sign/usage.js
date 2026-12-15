/* Aggregate visits: one local boolean, no identifier is created or sent. */
(function(){
"use strict";
const number=document.getElementById("usageNumber"),note=document.getElementById("usageNote"),off=document.getElementById("usageNo");
if(!number||!note||!off)return;
const MARK="personal-sign-visit-counted",OPT="personal-sign-visit-off",LEGACY="personal-sign-usage-v1";
let busy=false;
function local(){try{return {marked:localStorage.getItem(MARK)==="1",off:localStorage.getItem(OPT)==="1",legacy:JSON.parse(localStorage.getItem(LEGACY)||"null")}}catch(_){return null}}
const privacy=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==="1";
const excluded=s=>!s||s.off||privacy()||navigator.webdriver===true||["declined","revoke"].includes(s.legacy?.status);
function render(){const s=local();off.hidden=excluded(s);note.textContent=excluded(s)?"Статистика отключена для этого браузера.":"Счётчик хранит только общее число. Отметка о посещении остаётся в браузере."}
async function request(method="GET"){const r=await fetch(method==="GET"?"/api/usage/count":"/api/usage/visit",{method,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});if(!r.ok)throw Error("count");const d=await r.json();if(!Number.isSafeInteger(d.count)||d.count<0)throw Error("count");number.textContent=d.count.toLocaleString("ru-RU")}
async function count(){
 const s=local();
 if(excluded(s)||s.marked||s.legacy?.status==="active"||s.legacy?.status==="pending"||navigator.onLine===false){await request();return}
 // Store only a constant flag before transmission; no token, IP or fingerprint is submitted.
 // Do not retry an ambiguous POST result: this prevents double increments.
 try{localStorage.setItem(MARK,"1")}catch(_){await request();return}
 await request("POST");
}
async function start(){
 if(busy||document.visibilityState==="hidden")return;
 busy=true;render();
 try{if(navigator.locks?.request)await navigator.locks.request("personal-sign-visit-count",count);else await count()}catch(_){note.textContent="Счётчик временно недоступен. Подписание работает независимо."}
 finally{busy=false}
}
off.onclick=()=>{try{localStorage.setItem(OPT,"1");render()}catch(_){}};
start();window.addEventListener("online",start);document.addEventListener("visibilitychange",start);window.addEventListener("focus",start);
})();