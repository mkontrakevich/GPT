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
const catalog=Object.freeze([Object.freeze({id:"school-absence",version:1,title:"Заявление на отсутствие",category:"Школьные документы",filename:"Заявление на отсутствие.docx",source:"Универсальный бланк на основе утверждённого примера №001; не является официальной формой конкретной школы.",rows})]);
const esc=s=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function documentXml(template){
 const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
 const body=template.rows.map(([line,align,caption])=>'<w:p><w:pPr><w:jc w:val="'+align+'"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="'+(caption?20:28)+'"/><w:szCs w:val="'+(caption?20:28)+'"/>'+(caption?'<w:i/>':'')+'</w:rPr><w:t xml:space="preserve">'+esc(line)+'</w:t></w:r></w:p>').join("");
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="'+ns+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
async function create(id){
 const template=catalog.find(t=>t.id===id);
 if(!template)throw Error("Шаблон не найден");
 if(!root.JSZip)throw Error("Не удалось открыть библиотеку документов");
 const zip=new root.JSZip();
 zip.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 zip.file("word/document.xml",documentXml(template));
 const bytes=await zip.generateAsync({type:"uint8array",compression:"DEFLATE"});
 return new File([bytes],template.filename,{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
const api=Object.freeze({catalog,create,documentXml});
if(typeof module==="object"&&module.exports)module.exports=api;else root.PersonalSignTemplates=api;
})(globalThis);
