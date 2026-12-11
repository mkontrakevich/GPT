/* Personal Sign 2.8 — local semantic field candidate analyzer. No network or storage. */
(function(root){
"use strict";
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
  return Object.freeze({analyze,modules});
}
const api=createAnalyzer();
if(typeof module==="object"&&module.exports)module.exports=api;else root.PersonalSignDocumentAnalyzer=api;
})(globalThis);
