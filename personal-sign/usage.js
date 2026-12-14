/* First-party cumulative browser count. No document, device fingerprint or signing key. */
(function(){
"use strict";
const number=document.getElementById("usageNumber"),yes=document.getElementById("usageYes"),no=document.getElementById("usageNo"),note=document.getElementById("usageNote");
if(!number||!yes||!no||!note)return;
const STORE="personal-sign-usage-v1";let busy=false;
const read=()=>{try{return JSON.parse(localStorage.getItem(STORE)||"null")}catch(_){return null}};
const save=value=>{try{localStorage.setItem(STORE,JSON.stringify(value));return true}catch(_){return false}};
const privacySignal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==="1";
const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const request=async(method="GET",token)=>{const response=await fetch(method==="GET"?"/api/usage/count":"/api/usage/installation",{method,credentials:"omit",cache:"no-store",...(token?{headers:{"Content-Type":"application/json"},body:JSON.stringify({token})}:{})});if(!response.ok)throw Error("counter");const data=await response.json();if(!Number.isSafeInteger(data.count)||data.count<0)throw Error("counter");number.textContent=data.count.toLocaleString("ru-RU");return data.count};
function render(){const state=read();yes.hidden=!!state?.token||privacySignal();no.hidden=!state?.token;if(state?.status==="active")note.textContent="Этот браузер учтён. Повторные открытия не увеличивают счётчик.";else if(state?.status==="pending")note.textContent="Счётчик обновится при подключении.";else if(state?.status==="revoke")note.textContent="Удаление записи ожидает подключения.";else note.textContent="Статистика этого браузера не учитывается. На работу приложения это не влияет."}
async function sync(state){if(busy)return;busy=true;yes.disabled=no.disabled=true;
 try{
  if(state?.status==="pending"&&state.token){await request("POST",state.token);const latest=read();if(latest?.token===state.token&&latest.status==="pending")save({status:"active",token:state.token})}
  else if(state?.status==="revoke"&&state.token){await request("DELETE",state.token);const latest=read();if(latest?.token===state.token&&latest.status==="revoke")save({status:"declined"})}
  else await request();
  render();
 }catch(_){render();note.textContent="Счётчик временно недоступен. Подписание работает независимо."}
 finally{busy=false;yes.disabled=no.disabled=false;const latest=read();if(latest?.status==="revoke"&&state?.status!=="revoke")void sync(latest)}
}
function start(){
 if(document.visibilityState==="hidden"||busy)return;
 let state=read();
 if(privacySignal()&&state?.token&&state.status!=="revoke"){const next={status:"revoke",token:state.token};if(save(next))state=next;else{render();return void sync(null)}}
 if(!state&&!privacySignal()&&!navigator.webdriver){
  const next={status:"pending",token:newToken()};
  if(save(next))state=read()||next;
 }
 render();void sync(state);
}
yes.onclick=()=>{if(busy||privacySignal())return;const state=read();if(state?.token)return;const next={status:"pending",token:newToken()};if(save(next))void sync(next);else note.textContent="Локальное хранилище недоступно."};
no.onclick=()=>{if(busy)return;const state=read();if(state?.token){const next={status:"revoke",token:state.token};if(save(next))void sync(next);else note.textContent="Не удалось сохранить настройку. Повтори попытку."}else{save({status:"declined"});render()}};
start();window.addEventListener("online",start);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")start()});
window.addEventListener("storage",e=>{if(e.key===STORE&&!busy){render();void sync(read())}});
})();