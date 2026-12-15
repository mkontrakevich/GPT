/* Personal Sign feedback. Separate from class access and photos; no external AI or document uploads. */
const TITLE="Personal Sign — отзыв";
const MAX=1500, TTL=15*60*1000;
const topics=[
 ["Подписание",/подпис|роспис|подпись|печать/iu],
 ["Заполнение и шаблоны",/заполн|шаблон|заявлен|пол[ея]|текст|редактир|ворд|word|docx?/iu],
 ["Мобильный интерфейс",/масштаб|увелич|экран|айфон|iphone|андроид|android|клавиатур|кнопк|интерфейс|прокрут|телефон/iu],
 ["Сохранение и отправка",/сохран|скача|отправ|pdf|пдф|файл|хранилищ|макс|max|telegram|телеграм/iu],
 ["Рейтинг и статистика",/рейтинг|зв[её]зд|сч[её]тчик|отзыв/iu],
 ["Доступ и скорость",/загруз|открыва|долго|медлен|завис|ссылк|вход|ошиб/iu]
];
export function classifyReview(text){
 const labels=topics.filter(([,re])=>re.test(text)).map(([label])=>label);
 const critical=/не (?:могу |получается |уда[её]тся )?(?:подпис|отправ|откры|сохран|загруз)|(?:потерял|пропал).{0,30}(?:файл|документ|подпись)|не работа|вылета|сбой|ошибка/iu.test(text);
 const positive=/спасибо|удобн|отличн|хорош|супер|понравил|получилось/iu.test(text);
 const proposal=/хочется|предлага|добав|нужно|можно бы|не хватает|хотел/iu.test(text);
 return {topics:labels.length?labels:["Общее"],kind:critical?"Проблема":proposal?"Предложение":positive?"Положительный":"Общий",priority:critical?"Высокий":"Обычный"};
}
function cleanText(text){
 return String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g," ").replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,"[email скрыт]").replace(/(?:\+?\d[\s().-]*){10,15}/g,"[номер скрыт]").trim();
}
function validKey(key){return typeof key==="string"&&/^[A-Za-z0-9_-]{43,64}$/.test(key)}
export async function feedbackStorage(storage,env,op,key,arg){
 if(op==="report"){
  if(!env.STUDIO_GUEST_OWNER_ID||String(key)!==String(env.STUDIO_GUEST_OWNER_ID))throw Error("FORBIDDEN");
  const rows=await storage.list({prefix:"ps-review:",reverse:true,limit:1000});
  const reviews=[...rows.values()],counts={},kinds={};
  for(const x of reviews){for(const t of x.topics)counts[t]=(counts[t]||0)+1;kinds[x.kind]=(kinds[x.kind]||0)+1}
  return {count:reviews.length,critical:reviews.filter(x=>x.priority==="Высокий").length,topics:Object.entries(counts).sort((a,b)=>b[1]-a[1]),kinds,recent:reviews.slice(0,5).map(x=>({kind:x.kind,topics:x.topics,text:x.text.slice(0,220)}))};
 }
 if(!validKey(key))throw Error("BAD_SESSION");
 const session="ps-session:"+key;
 if(op==="begin"){await storage.put(session,{expires:Date.now()+TTL,prompt:0});return {ok:true}}
 if(op==="attach"){
  if(!Number.isSafeInteger(arg)||arg<=0)throw Error("BAD_PROMPT");
  return storage.transaction(async tx=>{const s=await tx.get(session);if(!s||s.stopped||s.expires<Date.now())return {ok:false};await tx.put(session,{...s,prompt:arg});return {ok:true}})
 }
 if(op==="stop"){await storage.put(session,{stopped:true});return {ok:true}}
 if(op==="resume"){await storage.delete(session);return {ok:true}}
 if(op==="status"){const s=await storage.get(session);if(s?.stopped)return {stopped:true};if(s&&s.expires<Date.now())await storage.delete(session);return {stopped:false}}
 if(op!=="submit")throw Error("BAD_ACTION");
 if(!arg||!Number.isSafeInteger(arg.prompt)||typeof arg.text!=="string"||arg.text.length>MAX||!arg.text.trim())return {ok:false,reason:"invalid"};
 const cleaned=cleanText(arg.text);
 if(!cleaned)return {ok:false,reason:"invalid"};
 return storage.transaction(async tx=>{
  const s=await tx.get(session);
  if(!s||s.stopped||s.expires<Date.now()||!s.prompt||s.prompt!==arg.prompt)return {ok:false,reason:"expired"};
  const time=Date.now(),analysis=classifyReview(cleaned);
  // No Telegram user id, profile, prompt id or session key in review records.
  await tx.put("ps-review:"+String(time)+":"+crypto.randomUUID(),{text:cleaned,time,...analysis});
  await tx.delete(session);
  return {ok:true};
 });
}
export async function handlePersonalSignFeedback({env,id,text,message,callback,sign,secret,telegramCall,token,owner}){
 const start=/^\/(?:feedback|ps_review)(?:@\w+)?$|^\/start(?:@\w+)?\s+ps_review$/i.test(text);
 const stop=/^\/(?:stop|unsubscribe)(?:@\w+)?$|^\/start(?:@\w+)?\s+ps_stop$/i.test(text);
 const report=/^\/ps_reviews(?:@\w+)?$/i.test(text);
 const resume=/^\/start(?:@\w+)?(?:\s+(?:studio|projects))?$|^\/projects(?:@\w+)?$/i.test(text);
 const replied=message?.reply_to_message;
 const reviewReply=typeof replied?.text==="string"&&replied.from?.is_bot===true&&replied.text.startsWith(TITLE+"\n");
 if(!start&&!stop&&!report&&!reviewReply&&!resume&&!message)return false;
 const ns=env.STUDIO_AUTH,store=ns.get(ns.idFromName("personal-sign-feedback-v1"));
 const send=(content,extra={})=>telegramCall(token,"sendMessage",{chat_id:id,text:content,...extra});
 const link="https://t.me/"+env.STUDIO_GUEST_BOT_USERNAME+"?start=ps_stop";
 if(report){
  if(id!==String(owner)){await send("Отчёт доступен только организатору.");return true}
  const a=await store.psFeedback("report",id,null);
  const lines=["Personal Sign — анализ отзывов","Последние "+a.count+" отзывов (до 1000).","Проблемы высокого приоритета: "+a.critical,"",...Object.entries(a.kinds).map(([k,v])=>k+": "+v),"","Темы:",...a.topics.map(([k,v])=>k+": "+v)];
  if(a.recent.length){lines.push("","Последние отзывы:",...a.recent.map(x=>x.kind+" · "+x.topics.join(", ")+"\n"+x.text))}
  else lines.push("Отзывов пока нет.");
  lines.push("","Классификация по ключевым словам; требуется проверка человеком.");
  await send(lines.join("\n").slice(0,3900));return true;
 }
 const key=await sign(secret,"ps-feedback-session-v1:"+id);
 if(stop){
  await store.psFeedback("stop",key,null);
  await send("Уведомления и сценарий отзывов отключены. Бот не будет сам присылать сообщения об отзывах. Полное отключение бота доступно через меню Telegram. Для возобновления — /start или /feedback.",{reply_markup:{remove_keyboard:true}});
  return true;
 }
 if(start){
  await store.psFeedback("begin",key,null);
  const prompt=await send(TITLE+"\n\nОтветьте на это сообщение одним текстом (до 1500 символов): что удобно, что не работает или что стоит улучшить.\n\nОтзыв поступит разработчику. Не указывайте имена, телефоны, данные детей и документы.\n\n<a href=\""+link+"\">Отписаться от бота</a>",{parse_mode:"HTML",reply_markup:{force_reply:true,input_field_placeholder:"Отзыв о Personal Sign",selective:false}});
  if(!Number.isSafeInteger(prompt?.message_id))throw Error("FEEDBACK_PROMPT_FAILED");
  const state=await store.psFeedback("attach",key,prompt.message_id);
  if(!state?.ok)throw Error("FEEDBACK_SESSION_FAILED");
  return true;
 }
 if(reviewReply){
  if(!text||text.length>MAX){await send("Поддерживается текст до 1500 символов. Документы и фотографии не принимаются.",{reply_markup:{inline_keyboard:[[{text:"Отписаться от бота",url:link}]]}});return true}
  const a=await store.psFeedback("submit",key,{prompt:replied.message_id,text});
  await send(a.ok?"Отзыв сохранён. Спасибо.":"Сценарий отзыва закрыт или истёк. Новый отзыв: /feedback.",{reply_markup:{inline_keyboard:[[{text:"Personal Sign",url:"https://personal-sign.kontrakevich.workers.dev/"}],[{text:"Отписаться от бота",url:link}]]}});
  return true;
 }
 if(resume){try{await store.psFeedback("resume",key,null)}catch{}return false}
 // Preserve the existing bot's explicit commands and navigation. After opt-out, suppress its ordinary fallback replies.
 if(message&&!text.startsWith("/")&&!["Новогодняя фотостудия","Новогодняя фотостудия 6-А","Получить код","Personal Sign"].includes(text)){
  try{const s=await store.psFeedback("status",key,null);if(s?.stopped)return true}catch{}
 }
 return false;
}
