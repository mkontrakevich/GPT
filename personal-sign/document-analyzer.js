/* Personal Sign 2.8 — local semantic field candidate analyzer. No network or storage. */
(function(root){
"use strict";
function structuredAnalyze(blocks, fallback) {
  const base=fallback(blocks);
  const fields=[], warnings=[];
  const compact=s=>String(s??"").replace(/\s+/g," ").trim();
  const anchors=(b,start,end)=>({blockId:b.id,page:b.page??null,start,end});
  function add(role,type,module,label,parts,extra={}){
    const first=parts[0], b=blocks.find(x=>x.id===first.blockId);
    if(parts.some(a=>a.end<=a.start))return;
    if(fields.some(f=>f.anchors.some(a=>parts.some(p=>p.blockId===a.blockId&&p.start<a.end&&a.start<p.end))))return;
    fields.push({id:`${role}:${first.blockId}:${first.start}`,role,blockId:first.blockId,page:first.page,anchor:{start:first.start,end:first.end},anchors:parts,type,module,label,operation:"insert",confidence:"high",required:null,defaultValue:null,originalValue:"",source:"structure",...extra});
  }
  const lines=blocks.filter(b=>compact(b.text));
  let parent=null;
  for(let i=0;i<lines.length;i++){
    const b=lines[i],t=b.text, next=lines[i+1], nextText=next&&next.page===b.page?compact(next.text):"";
    const blank=/^\s*(_{2,})\s*$/u.exec(t);
    if(blank&&/^\(\s*наименование школы\s*\)$/iu.test(nextText)){
      const a=t.indexOf(blank[1]);add("school-name","text","text-input","Наименование школы",[anchors(b,a,a+blank[1].length)],{stylePolicy:"inherit",keepLine:true});
    }else if(blank&&/^\(\s*фио директора\s*\)$/iu.test(nextText)){
      const a=t.indexOf(blank[1]);add("director-name","name","name-input","ФИО директора (в дательном падеже)",[anchors(b,a,a+blank[1].length)],{stylePolicy:"inherit",keepLine:true});
    }else if(blank&&/^\(\s*(?:фио(?: родителя)?|ф\.\s*и\.\s*о\.)\s*\)$/iu.test(nextText)){
      const a=t.indexOf(blank[1]);add("parent-name","name","name-input","ФИО родителя",[anchors(b,a,a+blank[1].length)],{stylePolicy:"inherit",keepLine:true});
      parent=fields.at(-1)?.id??null;
    }else if(blank&&/^\(\s*(?:контактный\s+)?телефон\s*\)$/iu.test(nextText)){
      const a=t.indexOf(blank[1]);add("contact-phone","phone","tel-input","Контактный телефон",[anchors(b,a,a+blank[1].length)],{stylePolicy:"inherit",keepLine:true});
    }
    const body=/(моему\s*\(\s*ей\s*\)\s*сыну\s*\(\s*дочери\s*\))(\s+)(_{2,})(\s+)(ученику\s*\(\s*це\s*\))(\s+)(_{2,})(\s*«\s*)(_{2,})(\s*»\s*класса)/iu.exec(t);
    if(body){
      let pos=body.index;const offsets={};for(let k=1;k<body.length;k++){offsets[k]=anchors(b,pos,pos+body[k].length);pos+=body[k].length;}
      add("student-relation","choice","linked-choice","Сын или дочь",[offsets[1],offsets[5]],{operation:"choose",selectionAction:"linked-replace",options:["Сын","Дочь"],replacements:{"Сын":["моему сыну","ученику"],"Дочь":["моей дочери","ученице"]},stylePolicy:"inherit"});
      add("student-name","name","name-input","ФИО ребёнка",[offsets[3]],{stylePolicy:"inherit",keepLine:true});
      add("school-class","class","class-input","Класс",[offsets[7],offsets[9]],{stylePolicy:"inherit",keepLine:true});
    }
    const period=/(?:в\s+период|на\s+период)\s+(_{2,})/giu;
    for(const m of t.matchAll(period)){
      const start=m.index+m[0].lastIndexOf(m[1]);add("absence-period","period","date-range","Период отсутствия",[anchors(b,start,start+m[1].length)],{stylePolicy:"inherit",keepLine:true});
    }
    const date=/«\s*_{2,}\s*»\s+_{2,}\s+(?:20\d{0,2}_{1,}|_{2,})\s*(?:г\.?)/iu.exec(t);
    if(date&&compact(t)===compact(date[0])){
      add("document-date","date","date-picker","Дата заявления",[anchors(b,date.index,date.index+date[0].length)],{dateFormat:"ru-long-quoted",stylePolicy:"inherit"});
    }
    const signature=/^\s*(_{2,})\s*\/(_{2,})\/\s*$/u.exec(t);
    if(signature&&fields.some(f=>f.role==="document-date"&&f.page===(b.page??null))){
      const first=t.indexOf(signature[1]),second=t.indexOf(signature[2],first+signature[1].length);
      add("signature","signature","signature-placement","Подпись",[anchors(b,first,first+signature[1].length)],{operation:"sign",stylePolicy:"inherit",keepLine:true});
      add("signature-name","name","confirmed-name","Расшифровка подписи",[anchors(b,second,second+signature[2].length)],{dependsOn:parent,confirmationRequired:true,stylePolicy:"inherit",keepLine:true});
    }
  }
  const unmatched=base.fields.filter(f=>!fields.some(g=>g.anchors.some(a=>a.blockId===f.blockId&&a.start<f.anchor.end&&f.anchor.start<a.end)));
  const order=new Map(blocks.map((b,i)=>[b.id,i]));
  const all=[...fields,...unmatched].sort((a,b)=>order.get(a.blockId)-order.get(b.blockId)||a.anchor.start-b.anchor.start);
  return {...base,fields:all,warnings:[...base.warnings.filter(w=>w.code!=="NO_RECOGNIZED_FIELDS"||!all.length),...warnings]};
}
function createAnalyzer() {
  const modules=Object.freeze({text:"text-input",multiline:"multiline-input",name:"name-input",date:"date-picker",period:"date-range",number:"number-input",phone:"tel-input",email:"email-input",choice:"single-choice",multiChoice:"multi-choice",signature:"signature-placement",checkbox:"checkbox"});
  function classify(context) {
    if(/подпись|расписаться/i.test(context))return "signature";
    if(/период|срок\s+с|с\s+даты\s+по/i.test(context))return "period";
    if(/дата|число\s+месяц\s+год/i.test(context))return "date";
    if(/фио|ф\.?\s*и\.?\s*о\.?|фамили[яию]|отчество|имя\s+реб[её]нка/i.test(context))return "name";
    if(/телефон|мобильный/i.test(context))return "phone";
    if(/e-?mail|электронная\s+почта/i.test(context))return "email";
    if(/количество|сумма|номер\s+документа/i.test(context))return "number";
    if(/причина|объяснение|комментарий|адрес/i.test(context))return "multiline";
    return "text";
  }
  function analyze(blocks) {
    if(!Array.isArray(blocks))throw new TypeError("blocks must be an array");
    const fields=[], warnings=[], ids=new Set();
    for(const block of blocks) {
      if(!block||typeof block.id!=="string"||!block.id||ids.has(block.id)||typeof block.text!=="string")throw new TypeError("Unique block.id and text required");
      ids.add(block.id);
      const text=block.text, candidates=[];
      function add(start,end,type,label,operation,confidence,extra={}) {
        if(!modules[type]||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||end<start)return;
        candidates.push({id:`${block.id}:${start}:${end}`,blockId:block.id,page:block.page??null,anchor:{start,end},type,module:modules[type],label:label.trim().slice(0,120),originalValue:operation==="insert"?"":text.slice(start,end),operation,confidence,required:null,defaultValue:null,...extra});
      }
      for(const field of block.nativeFields??[]) {
        add(field.start,field.end,field.type,field.label||"Поле документа",field.operation||"replace","high",{source:"native",nativeId:field.nativeId??null,required:typeof field.required==="boolean"?field.required:null,options:field.options??[],selectionAction:field.selectionAction??null});
      }
      const instructions=String(block.instruction??"")+" "+text;
      const selectionAction=/зачеркн\w*|зач[её]ркив/i.test(instructions)?"strike-unselected":/подчеркн\w*|подч[её]ркив/i.test(instructions)?"underline-selected":null;
      for(const m of text.matchAll(/(?:не\s+согласен\s*[/\\|]\s*согласен|согласен\s*[/\\|]\s*не\s+согласен|да\s*[/\\|]\s*нет|нет\s*[/\\|]\s*да|разрешаю\s*[/\\|]\s*не\s+разрешаю)/giu)) {
        const before=text.slice(0,m.index),after=text.slice(m.index+m[0].length);
        if(/[\p{L}]/u.test(before.slice(-1))||/[\p{L}]/u.test(after.slice(0,1)))continue;
        if(!selectionAction&&!/выбер|отмет|согласие|вариант|^\s*$/i.test(String(block.instruction??"")+" "+before)) {
          warnings.push({blockId:block.id,code:"AMBIGUOUS_CHOICE",start:m.index});continue;
        }
        const options=m[0].split(/\s*[/\\|]\s*/).map(s=>s.trim());
        add(m.index,m.index+m[0].length,"choice","Выберите вариант","choose",selectionAction?"high":"review",{source:"pattern",options,selectionAction:selectionAction||"confirm-action"});
      }
      for(const m of text.matchAll(/_{2,}|\.{4,}|…{2,}|\[(?:введите[^\]\r\n]*|укажите[^\]\r\n]*|фио|дата|подпись|телефон|адрес)\]/giu)) {
        const prefix=text.slice(Math.max(0,m.index-90),m.index).split(/[\r\n;]/).pop();
        const context=prefix+" "+m[0];
        const type=classify(context);
        add(m.index,m.index+m[0].length,type,prefix.trim()||m[0],"insert","high",{source:"placeholder",selectionAction:type==="signature"?"place-signature":null});
      }
      for(const m of text.matchAll(/(?:^|[\r\n])\s*(ФИО(?:\s+(?:родителя|ученика|реб[её]нка))?|Ф\.?\s*И\.?\s*О\.?|Дата(?:\s+(?:рождения|заявления))?|Телефон|Электронная почта|E-mail|Адрес|Причина|Комментарий|Номер документа|Сумма)\s*:[ \t]*([^\r\n;]+)/giu)) {
        const value=m[2].trimEnd(),start=m.index+m[0].lastIndexOf(m[2]);
        if(!value||/^[_\s.…]+$/u.test(value)||/\[[^\]]+\]/u.test(value))continue;
        add(start,start+value.length,classify(m[1]),m[1],"replace","review",{source:"label"});
      }
      candidates.sort((a,b)=>(b.source==="native")-(a.source==="native")||a.anchor.start-b.anchor.start||b.anchor.end-a.anchor.end);
      const accepted=[];
      for(const f of candidates) {
        if(accepted.some(g=>f.anchor.start<g.anchor.end&&g.anchor.start<f.anchor.end||f.anchor.start===g.anchor.start&&f.anchor.end===g.anchor.end))continue;
        accepted.push(f);
      }
      fields.push(...accepted.sort((a,b)=>a.anchor.start-b.anchor.start));
    }
    if(!fields.length)warnings.push({code:"NO_RECOGNIZED_FIELDS"});
    return {schemaVersion:1,fields,warnings};
  }
  return Object.freeze({analyze:blocks=>structuredAnalyze(blocks,analyze),modules});
}
const api=createAnalyzer();
if(typeof module==="object"&&module.exports)module.exports=api;else root.PersonalSignDocumentAnalyzer=api;
})(globalThis);
