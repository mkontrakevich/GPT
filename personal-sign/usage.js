/* Voluntary aggregate installation count. Never reads the document, device fingerprint or signing key. */
(function(){
"use strict";
const badge=document.getElementById("usageBadge"),number=document.getElementById("usageNumber"),panel=document.getElementById("usagePanel"),yes=document.getElementById("usageYes"),no=document.getElementById("usageNo"),note=document.getElementById("usageNote");
if(!badge||!number||!panel||!yes||!no||!note)return;
const STORE="personal-sign-usage-v1";let busy=false;
const read=()=>{try{return JSON.parse(localStorage.getItem(STORE)||"null")}catch(_){return null}};
const save=value=>{try{localStorage.setItem(STORE,JSON.stringify(value));return true}catch(_){return false}};
const request=async(method="GET",token)=>{const response=await fetch(method==="GET"?"/api/usage/count":"/api/usage/installation",{method,credentials:"omit",cache:"no-store",...(token?{headers:{"Content-Type":"application/json"},body:JSON.stringify({token})}:{})});if(!response.ok)throw Error("counter");const data=await response.json();if(!Number.isSafeInteger(data.count)||data.count<0)throw Error("counter");number.textContent=data.count.toLocaleString("ru-RU");return data.count};
function render(){const state=read();yes.hidden=!!state?.token;no.hidden=!state?.token;if(state?.status==="active")note.textContent="Учёт включён. Повторные открытия не увеличивают счётчик.";else if(state?.status==="pending")note.textContent="Включение учёта ожидает подключения.";else if(state?.status==="revoke")note.textContent="Удаление записи ожидает подключения.";else note.textContent="Учёт выключен. На работу приложения это не влияет."}
async function sync(state){if(busy)return;busy=true;yes.disabled=no.disabled=true;
 try{
  if(state?.status==="pending"&&state.token){await request("POST",state.token);save({status:"active",token:state.token})}
  else if(state?.status==="revoke"&&state.token){await request("DELETE",state.token);save({status:"declined"})}
  else await request();
  render();
 }catch(_){render();note.textContent="Счётчик временно недоступен. Подписание работает независимо."}
 finally{busy=false;yes.disabled=no.disabled=false}
}

yes.onclick=()=>{if(busy)return;let state=read();if(state?.status==="active"){render();return}
 const token=state?.token||Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
 state={status:"pending",token};if(!save(state)){note.textContent="Браузер не разрешает локальное хранение. Учёт не включён.";return}sync(state)};
no.onclick=()=>{if(busy)return;const state=read();if(state?.token){const next={status:"revoke",token:state.token};if(!save(next)){note.textContent="Не удалось сохранить настройку. Повтори попытку.";return}sync(next)}else{save({status:"declined"});render()}};
const state=read();render();sync(state);
window.addEventListener("online",()=>sync(read()));
window.addEventListener("storage",e=>{if(e.key===STORE){render();sync(read())}});
})();
