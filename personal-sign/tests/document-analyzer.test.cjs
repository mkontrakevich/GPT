const api=require("../document-analyzer.js");
function testAnalyzer(api) {
 const run=(text,instruction)=>api.analyze([{id:"p1",text,instruction}]);
 const tests=[
 ["empty name",()=>run("ФИО родителя: __________").fields[0]?.type==="name"],
 ["date",()=>run("Дата: ____").fields[0]?.module==="date-picker"],
 ["replace exact",()=>{const t="Дата рождения: 01.01.2015";const f=run(t).fields[0];return f.operation==="replace"&&t.slice(f.anchor.start,f.anchor.end)==="01.01.2015"&&f.defaultValue===null}],
 ["choice no default",()=>{const f=run("Согласен / не согласен","Ненужное зачеркнуть").fields[0];return f?.selectionAction==="strike-unselected"&&f.options.length===2&&f.defaultValue===null}],
 ["underline",()=>run("да / нет","Нужное подчеркнуть").fields[0]?.selectionAction==="underline-selected"],
 ["signature",()=>run("Подпись: _______").fields[0]?.type==="signature"],
 ["immutable prose",()=>run("Директору школы. Прошу рассмотреть заявление.").fields.length===0],
 ["ambiguous choice",()=>run("В тексте встречается да / нет и другие слова.").fields.length===0],
 ["no overlap",()=>run("ФИО: ____").fields.length===1],
 ["native field priority",()=>api.analyze([{id:"p",text:"Дата: ____",nativeFields:[{start:6,end:10,type:"date",label:"Дата",required:true}]}]).fields[0]?.source==="native"],
 ["multiline",()=>run("Причина: ____").fields[0]?.module==="multiline-input"],
 ["duplicate anchor rejected",()=>{try{api.analyze([{id:"x",text:""},{id:"x",text:""}]);return false}catch{return true}}]
 ];
 const results=tests.map(([name,fn])=>({name,pass:!!fn()}));
 if(results.some(r=>!r.pass))throw new Error(JSON.stringify(results));
 return results;
}
console.log(testAnalyzer(api));

// Approved example 001: anonymized structural fixture, no real personal data.
const assert=require("node:assert/strict");
const example001=[
  {
    "id": "p0",
    "page": 1,
    "text": "Директору школы"
  },
  {
    "id": "p1",
    "page": 1,
    "text": "___________________________ "
  },
  {
    "id": "p2",
    "page": 1,
    "text": " (ФИО)"
  },
  {
    "id": "p3",
    "page": 1,
    "text": "___________________________ "
  },
  {
    "id": "p4",
    "page": 1,
    "text": " (контактный телефон)"
  },
  {
    "id": "p5",
    "page": 1,
    "text": "Заявление."
  },
  {
    "id": "p6",
    "page": 1,
    "text": "Прошу разрешить отсутствовать на учебных занятиях моему(ей) сыну (дочери) __________________________________ ученику(це) ___ «___» класса в период ____________________________________________________ ."
  },
  {
    "id": "p7",
    "page": 1,
    "text": "Ответственность за жизнь, здоровье и прохождение учебной программы в указанный период возлагаю на себя."
  },
  {
    "id": "p8",
    "page": 1,
    "text": "«____» ________________ 202__ г."
  },
  {
    "id": "p9",
    "page": 1,
    "text": "________________ /_______________________/"
  }
];
const exampleFields=api.analyze(example001).fields;
assert.deepEqual(exampleFields.map(f=>f.role),["parent-name","contact-phone","student-relation","student-name","school-class","absence-period","document-date","signature","signature-name"]);
const relation=exampleFields.find(f=>f.role==="student-relation");
assert.deepEqual(relation.replacements["Сын"],["моему сыну","ученику"]);
assert.deepEqual(relation.replacements["Дочь"],["моей дочери","ученице"]);
assert.equal(relation.anchors.length,2);
assert.equal(exampleFields.find(f=>f.role==="school-class").anchors.length,2);
assert.equal(exampleFields.find(f=>f.role==="document-date").dateFormat,"ru-long-quoted");
assert.equal(exampleFields.find(f=>f.role==="signature-name").dependsOn,exampleFields[0].id);
assert.ok(exampleFields.every(f=>f.defaultValue===null));
assert.ok(exampleFields.every(f=>f.anchors.every(a=>a.start>=0&&a.end<=example001.find(b=>b.id===a.blockId).text.length&&a.end>a.start)));
console.log("Example 001: all nine modules and compound anchors passed");

// Built-in template: all recipient and approved example 001 modules.
const templateApi=require("../templates.js");
const builtIn=templateApi.catalog.find(t=>t.id==="school-absence");
const builtInFields=api.analyze(builtIn.rows.map(([text],i)=>({id:"t"+i,page:1,text}))).fields;
assert.deepEqual(builtInFields.map(f=>f.role),["school-name","director-name","parent-name","contact-phone","student-relation","student-name","school-class","absence-period","document-date","signature","signature-name"]);
assert.ok(templateApi.documentXml(builtIn).includes("<w:sectPr>"));
console.log("Built-in school absence template: 11 logical modules passed");
