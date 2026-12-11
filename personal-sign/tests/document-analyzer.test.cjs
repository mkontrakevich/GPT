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
