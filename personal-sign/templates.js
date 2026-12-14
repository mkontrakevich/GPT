/* Local built-in blank forms. No network, no personal data. */
(function(root){
"use strict";
const rows=Object.freeze([
  ["Директору","right"],
  ["____________________________","right"],
  ["(наименование школы)","right",true],
  ["____________________________","right"],
  ["(ФИО директора)","right",true],
  ["____________________________","right"],
  ["(ФИО)","right",true],
  ["____________________________","right"],
  ["(контактный телефон)","right",true],
  ["","left"],
  ["Заявление.","center"],
  ["","left"],
  ["Прошу разрешить отсутствовать на учебных занятиях моему(ей) сыну (дочери) __________________________________ ученику(це) ___ «___» класса в период ____________________________________________________ .","both"],
  ["","left"],
  ["Ответственность за жизнь, здоровье и прохождение учебной программы в указанный период возлагаю на себя.","both"],
  ["","left"],["","left"],
  ["«____» ________________ 20____ г.","right"],
  ["________________ /_______________________/","right"]
].map(row=>Object.freeze(row)));
const demoValues=Object.freeze({
  "school-name":Object.freeze(["ГБОУ «Школа № 1302»"]),
  "director-name":Object.freeze(["Харьковой Н. П."]),
  "parent-name":Object.freeze(["Иванова Анна Сергеевна"]),
  "contact-phone":Object.freeze(["+7 (000) 000-00-00"]),
  "student-relation":Object.freeze(["Сын"]),
  "student-name":Object.freeze(["Иванову Алексею Михайловичу"]),
  "school-class":Object.freeze(["6","А"]),
  "absence-period":Object.freeze(["2026-12-17","2026-12-18"]),
  "document-date":Object.freeze(["2026-12-14"]),
  "signature-name":Object.freeze(["Иванова Анна Сергеевна"])
});
const catalog=Object.freeze([Object.freeze({id:"school-absence",version:1,title:"Заявление на отсутствие",category:"Школьные документы",filename:"Заявление на отсутствие.docx",source:"Универсальный бланк на основе утверждённого примера №001; не является официальной формой конкретной школы.",rows})]);
const esc=s=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function documentXml(template,demo=false){
 const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
 const formRows=demo?[["ОБРАЗЕЦ — НЕ ДЛЯ ОТПРАВКИ","center",true],...template.rows]:template.rows;
 const body=formRows.map(([line,align,caption])=>'<w:p><w:pPr><w:jc w:val="'+align+'"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="'+(caption?20:28)+'"/><w:szCs w:val="'+(caption?20:28)+'"/>'+(caption?'<w:i/>':'')+'</w:rPr><w:t xml:space="preserve">'+esc(line)+'</w:t></w:r></w:p>').join("");
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="'+ns+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
async function create(id,demo=false){
 const template=catalog.find(t=>t.id===id);
 if(!template)throw Error("Шаблон не найден");
 if(!root.JSZip)throw Error("Не удалось открыть библиотеку документов");
 const zip=new root.JSZip();
 zip.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 zip.file("word/document.xml",documentXml(template,demo));
 const bytes=await zip.generateAsync({type:"uint8array",compression:"DEFLATE"});
 return new File([bytes],demo?"ОБРАЗЕЦ — "+template.filename:template.filename,{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}

function exampleText(role){
 const v=demoValues[role];if(!v)return role==="signature"?"Собственноручная подпись родителя":"";
 const date=s=>s.split("-").reverse().join(".");
 if(role==="absence-period")return "с "+date(v[0])+" по "+date(v[1]);
 if(role==="document-date"){const [y,m,d]=v[0].split("-");return "«"+d+"» "+["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"][Number(m)-1]+" "+y+" г.";}
 if(role==="school-class")return v[0]+" «"+v[1]+"»";
 return v[0];
}
function exampleRows(id,analyzer=root.PersonalSignDocumentAnalyzer){
 const template=catalog.find(t=>t.id===id);if(!template||!analyzer)throw Error("Образец недоступен");
 const blocks=template.rows.map(([text],i)=>({id:"ex"+i,page:1,text}));
 const fields=analyzer.analyze(blocks).fields;
 const edits=new Map();
 for(const f of fields){
  const v=demoValues[f.role];if(!v||f.type==="signature")continue;
  const replacements=f.selectionAction==="linked-replace"?f.replacements[v[0]]:f.type==="class"?v:[exampleText(f.role)];
  for(const [i,a] of (f.anchors||[{blockId:f.blockId,...f.anchor}]).entries()){
   const group=edits.get(a.blockId)||[];group.push({start:a.start,end:a.end,value:replacements[i]});edits.set(a.blockId,group);
  }
 }
 return template.rows.map(([text,align,caption],i)=>{
  let result=text;for(const e of (edits.get("ex"+i)||[]).sort((a,b)=>b.start-a.start))result=result.slice(0,e.start)+e.value+result.slice(e.end);
  return [result,align,caption];
 });
}
function renderExample(id,activeRole=null){
 const paper=document.createElement("div");paper.className="ps-example-paper";paper.setAttribute("aria-label","Заполненный образец с вымышленными данными");
 const stamp=document.createElement("div");stamp.className="ps-example-stamp";stamp.textContent="ОБРАЗЕЦ — НЕ ДЛЯ ОТПРАВКИ";paper.append(stamp);
 for(const [text,align,caption] of exampleRows(id)){
  const p=document.createElement("p");p.style.textAlign=align==="both"?"justify":align;
  if(caption)p.classList.add("ps-example-caption");
  const hint=activeRole?exampleText(activeRole):"";
  if(hint&&text.includes(hint)){const at=text.indexOf(hint);p.append(document.createTextNode(text.slice(0,at)));const mark=document.createElement("mark");mark.textContent=hint;p.append(mark,document.createTextNode(text.slice(at+hint.length)));}
  else p.textContent=text||"\u00a0";
  paper.append(p);
 }
 return paper;
}

const api=Object.freeze({catalog,create,documentXml,demoValues,exampleText,exampleRows,renderExample});
if(typeof module==="object"&&module.exports)module.exports=api;else root.PersonalSignTemplates=api;
})(globalThis);
