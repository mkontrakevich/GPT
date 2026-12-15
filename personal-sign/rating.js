/* Optional rating from the header or once after signing; separate token created only when voting. */
(function(){
"use strict";
const $=id=>document.getElementById(id),dialog=$("ratingDialog"),badge=$("ratingBadge"),stars=$("ratingStars"),submit=$("ratingSubmit"),skip=$("ratingSkip"),title=$("ratingTitle"),desc=$("ratingDescription"),status=$("ratingStatus");
if(!dialog||!badge||!stars||!submit||!skip||!title||!desc||!status)return;
const STORE="personal-sign-rating-v1";
let selected=0,busy=false,mode="view",summarySeq=0,memoryState=null,storageOK=true;
const read=()=>{try{return JSON.parse(localStorage.getItem(STORE)||"null")}catch(_){storageOK=false;return memoryState}};
const save=s=>{memoryState=s;try{localStorage.setItem(STORE,JSON.stringify(s));return true}catch(_){storageOK=false;return false}};
const request=async(method="GET",body)=>{const r=await fetch(method==="GET"?"/api/rating/summary":"/api/rating/vote",{method,credentials:"omit",cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});if(!r.ok)throw Error("rating");const d=await r.json();if(!Number.isSafeInteger(d.count)||d.count<0||(d.count===0?d.average!==null:(!Number.isFinite(d.average)||d.average<1||d.average>5)))throw Error("rating");return d};
function paint(d){
 const average=d.count?d.average.toFixed(2).replace(".",","):"—";
 $("ratingAverage").textContent=average;
 $("ratingCount").textContent=d.count?d.count.toLocaleString("ru-RU")+" · оценок":"Пока нет оценок";
 $("ratingNumber").textContent=average;
}
async function refresh(){const seq=++summarySeq;try{const d=await request();if(seq===summarySeq)paint(d)}catch(_){if(seq===summarySeq)$("ratingCount").textContent="Рейтинг временно недоступен"}}
function renderStars(){
 const s=read(),locked=s?.status==="voted",pending=s?.status==="pending";
 for(const b of stars.querySelectorAll("button")){
  const n=Number(b.dataset.rating);b.classList.toggle("selected",n<=selected);b.setAttribute("aria-pressed",String(n===selected));b.disabled=busy||locked||pending;
 }
 submit.hidden=locked;submit.disabled=busy||!selected||locked;
}
function open(modeNext){
 if(dialog.open)return;
 mode=modeNext;status.textContent="";
 const s=read(),rate=mode==="rate",voted=s?.status==="voted",pending=s?.status==="pending";
 selected=voted||pending?s.stars:0;
 title.textContent=rate?"Как тебе Personal Sign?":"Рейтинг Personal Sign";
 desc.textContent=voted?"Твоя оценка: "+s.stars+" из 5.":pending?"Твоя оценка ожидает отправки.":"Выбери от одной до пяти звёзд.";
 stars.hidden=false;submit.hidden=voted;submit.textContent=pending?"Повторить отправку":"Оценить";
 skip.textContent=rate&&!voted?"Не сейчас":"Закрыть";
 renderStars();dialog.showModal();refresh();
}
function homeEntered(){
 const s=read();
 if(s?.status!=="eligible"||!storageOK||dialog.open)return;
 // Persist the fact that the prompt was shown before opening it.
 if(!save({status:"shown"}))return;
 open("rate");
}
function signed(){
 if(!read()&&storageOK)save({status:"eligible"});
}
async function sendPending(){
 const s=read();if(busy||s?.status!=="pending")return;
 busy=true;renderStars();skip.disabled=true;status.textContent="Сохраняем оценку…";
 try{
  const d=await request("POST",{token:s.token,stars:s.stars});
  if(!Number.isInteger(d.yourRating)||d.yourRating<1||d.yourRating>5)throw Error("rating");
  ++summarySeq;paint(d);save({status:"voted",token:s.token,stars:d.yourRating});
  mode="view";selected=d.yourRating;title.textContent="Спасибо за оценку";desc.textContent="Твоя оценка: "+d.yourRating+" из 5.";stars.hidden=false;submit.hidden=true;skip.textContent="Закрыть";status.textContent="";
 }catch(_){status.textContent="Оценка сохранена на устройстве. Отправим при следующем подключении.";if(dialog.open){submit.hidden=false;submit.textContent="Повторить отправку"}}
 finally{busy=false;skip.disabled=false;renderStars()}
}
for(const b of stars.querySelectorAll("button"))b.onclick=()=>{if(busy||["pending","voted"].includes(read()?.status))return;selected=Number(b.dataset.rating);renderStars()};
submit.onclick=()=>{if(busy||!selected)return;const s=read();if(s?.status==="pending"){sendPending();return}if(s?.status==="voted")return;const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");if(!save({status:"pending",token,stars:selected})){status.textContent="Не удалось сохранить оценку на устройстве.";return}sendPending()};
skip.onclick=()=>{if(!busy)dialog.close()};
dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault()});
badge.onclick=()=>open("view");
window.PersonalSignRating=Object.freeze({signed,homeEntered});
window.addEventListener("online",()=>{refresh();sendPending()});
window.addEventListener("storage",e=>{if(e.key===STORE&&read()?.status==="voted"&&mode==="rate"&&dialog.open)dialog.close()});
refresh();sendPending();homeEntered();
})();
