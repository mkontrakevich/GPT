/* Local Word paragraph adapter. Logical fields may span multiple Word text runs. */
(function(root){
"use strict";
const months=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
function formatDate(iso,long){
  const [y,m,d]=iso.split("-");
  return long?"«"+d+"» "+months[Number(m)-1]+" "+y+" г.":d+"."+m+"."+y;
}
function mount(host, notice, demoValues=null, exampleId=null){
  const analyzer=root.PersonalSignDocumentAnalyzer;
  if(!analyzer)throw Error("Анализатор недоступен.");
  const pages=[...host.querySelectorAll("section.docx,.legacy")],blocks=[],runs=new Map(),byParagraph=new Map();
  for(const [page,p] of pages.entries()){
    p.contentEditable="false";
    const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT,{acceptNode(n){
      return n.parentElement?.closest("style,script,svg,[hidden]")||!n.data.length?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
    }});
    while(walker.nextNode()){
      const n=walker.currentNode, para=n.parentElement.closest("p,td,li")||n.parentElement;
      if(!p.contains(para)&&para!==p)continue;
      let b=byParagraph.get(para);
      if(!b){b={id:"p"+blocks.length,page:page+1,text:""};blocks.push(b);runs.set(b.id,[]);byParagraph.set(para,b);}
      const start=b.text.length;b.text+=n.data;runs.get(b.id).push({node:n,start,end:b.text.length});
    }
  }
  const result=analyzer.analyze(blocks), plans=[], fields=[], values=new Map();
  for(const f of result.fields){
    if(["multiChoice","checkbox"].includes(f.type)||f.selectionAction==="confirm-action")continue;
    const anchors=f.anchors||[{blockId:f.blockId,start:f.anchor.start,end:f.anchor.end}];
    const parts=anchors.map(a=>(runs.get(a.blockId)||[]).filter(r=>a.start<r.end&&r.start<a.end).map(r=>({node:r.node,start:Math.max(a.start,r.start)-r.start,end:Math.min(a.end,r.end)-r.start,span:null})));
    if(parts.some(x=>!x.length))continue;
    const entry={f,parts,original:anchors.map(a=>blocks.find(b=>b.id===a.blockId).text.slice(a.start,a.end))};
    fields.push(entry);
    for(const part of parts)for(const fragment of part)plans.push(fragment);
  }
  // Wrap from end to start so earlier text offsets remain valid after splitText.
  const nodePlans=new Map();
  for(const p of plans){const group=nodePlans.get(p.node)||[];group.push(p);nodePlans.set(p.node,group);}
  for(const [node,group] of nodePlans){
    for(const p of group.sort((a,b)=>b.start-a.start)){
      if(p.end>node.length||p.start>=p.end)throw Error("Пересечение областей документа");
      if(p.end<node.length)node.splitText(p.end);
      const selected=p.start>0?node.splitText(p.start):node;
      const span=document.createElement("span");span.className="ps-smart-field";span.setAttribute("role","button");
      selected.parentNode.insertBefore(span,selected);span.append(selected);p.span=span;
    }
  }
  const count=fields.length;
  const report=()=>notice(count?(demoValues?"Демонстрационный образец. ":"")+"Найдено областей: "+count+". Заполнено: "+values.size+". Подпись — на следующем этапе.":"Области не распознаны. Проверьте документ; автоматическое заполнение недоступно.");
  function applyPart(entry,index,value){
    const fragments=entry.parts[index],first=fragments[0].span;
    first.textContent=value;
    if(/^_{2,}$/.test(entry.original[index]))first.style.textDecoration="underline";
    for(const p of fragments.slice(1))p.span.textContent="";
  }
  function applyChoice(entry,value){
    const f=entry.f;
    if(f.selectionAction==="linked-replace"){
      f.replacements[value].forEach((v,i)=>applyPart(entry,i,v));return;
    }
    const original=entry.original[0], fragments=entry.parts[0];
    // Preserve each source run and apply selection decoration to the corresponding text ranges.
    const options=[];let pos=0;
    for(const chunk of original.split(/([/\\|])/)){
      if(f.options.includes(chunk.trim()))options.push({start:pos,end:pos+chunk.length,value:chunk.trim()});
      pos+=chunk.length;
    }
    let offset=0;
    for(const p of fragments){
      const length=p.end-p.start, end=offset+length;
      p.span.replaceChildren();
      let cursor=offset;
      for(const o of options.filter(o=>o.start<end&&offset<o.end)){
        const start=Math.max(offset,o.start),stop=Math.min(end,o.end);
        if(start>cursor)p.span.append(document.createTextNode(original.slice(cursor,start)));
        const option=document.createElement("span");option.textContent=original.slice(start,stop);
        if(f.selectionAction==="strike-unselected"&&o.value!==value)option.style.textDecoration="line-through";
        if(f.selectionAction==="underline-selected"&&o.value===value)option.style.textDecoration="underline";
        p.span.append(option);cursor=stop;
      }
      if(cursor<end)p.span.append(document.createTextNode(original.slice(cursor,end)));
      offset=end;
    }
  }
  function applyValues(entry,val){
    const {f,parts}=entry;
        if(f.type==="choice")applyChoice(entry,val[0]);
        else if(f.type==="class"){applyPart(entry,0,val[0]);applyPart(entry,1,val[1].toUpperCase());val[1]=val[1].toUpperCase();}
        else if(f.type==="period")applyPart(entry,0,"с "+formatDate(val[0],false)+" по "+formatDate(val[1],false));
        else if(f.type==="date")applyPart(entry,0,formatDate(val[0],f.dateFormat==="ru-long-quoted"));
        else applyPart(entry,0,val[0]);
        values.set(f.id,val);
        for(const part of parts)for(const p of part)p.span.classList.add("ps-smart-done");
        // Parent change invalidates prior confirmation of dependent signature name.
        for(const dependent of fields.filter(e=>e.f.dependsOn===f.id&&values.has(e.f.id))){
          if(values.get(dependent.f.id)[0]!==val[0]){
            values.delete(dependent.f.id);applyPart(dependent,0,dependent.original[0]);
            for(const part of dependent.parts)for(const p of part)p.span.classList.remove("ps-smart-done");
          }
        }
  }
  for(const entry of fields){
    const {f,parts}=entry;
    const activate=()=>{
      if(!host.classList.contains("ps-smart-active"))return;
      if(f.type==="signature"){notice("Подпись будет добавлена на этапе подписания. Нажмите «Перейти к подписи» и разместите её на отмеченной строке.");return;}
      if(document.querySelector("dialog.ps-smart-dialog[open]"))return;
      const dialog=document.createElement("dialog");dialog.className="ps-smart-dialog";
      const form=document.createElement("form");form.method="dialog";
      const current=values.get(f.id);const controls=[];
      function addControl(title,type,value=""){
        const label=document.createElement("label");label.textContent=title;
        const input=document.createElement(type==="textarea"?"textarea":type==="select"?"select":"input");
        if(type!=="textarea"&&type!=="select")input.type=type;
        input.required=true;if(type==="textarea")input.rows=4;
        label.append(input);form.append(label);controls.push(input);
        input.value=value;input.addEventListener("input",()=>input.setCustomValidity(""));return input;
      }
      if(f.type==="choice"){
        const input=addControl(f.label,"select");
        const empty=document.createElement("option");empty.value="";empty.textContent="Выберите вариант";input.append(empty);
        for(const o of f.options){const opt=document.createElement("option");opt.value=o;opt.textContent=o;input.append(opt);}
        input.value=current?.[0]||"";
      }else if(f.type==="class"){
        const number=addControl("Номер класса","text",current?.[0]||"");number.inputMode="numeric";number.pattern="[0-9]{1,2}";
        const letter=addControl("Буква класса","text",current?.[1]||"");letter.maxLength=1;letter.pattern="[А-Яа-яЁёA-Za-z]";
      }else if(f.type==="period"){
        addControl("Начало периода","date",current?.[0]||"");
        addControl("Окончание периода","date",current?.[1]||"");
      }else if(f.type==="date"){
        const old=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(f.originalValue||"");
        addControl(f.label,"date",current?.[0]||(old?old[3]+"-"+old[2]+"-"+old[1]:""));
      }else{
        const suggested=f.dependsOn?values.get(f.dependsOn)?.[0]:"";
        const input=addControl(f.label,f.type==="multiline"?"textarea":f.type==="email"?"email":f.type==="phone"?"tel":"text",current?.[0]||suggested||(f.operation==="replace"?f.originalValue:""));
        if(f.type==="number")input.inputMode="decimal";
      }
      const sample=root.PersonalSignTemplates;
      if(exampleId&&sample&&f.role){
        const hint=sample.exampleText(f.role);
        if(hint){
          const exampleValues=sample.demoValues?.[f.role];
          const canApply=Array.isArray(exampleValues)&&exampleValues.length===controls.length&&exampleValues.every(v=>typeof v==="string"&&v.length);
          const help=document.createElement(canApply?"button":"div");help.className="ps-field-example";
          if(canApply){
            help.type="button";help.classList.add("ps-field-example-action");
            help.setAttribute("aria-label","Использовать пример: "+hint);
            help.addEventListener("click",()=>{
              const previous=controls.map(c=>c.value);
              controls.forEach((c,i)=>{c.value=exampleValues[i];c.setCustomValidity("")});
              if(controls.some(c=>!c.checkValidity())||(f.type==="period"&&controls[1].value<controls[0].value)){
                controls.forEach((c,i)=>{c.value=previous[i]});return;
              }
              applyValues(entry,controls.map(c=>c.value.trim()));
              report();dialog.close();
            });
          }
          const title=document.createElement("small");title.textContent=canApply?"Пример заполнения · нажмите для подстановки":"Пример заполнения";
          const value=document.createElement("strong");value.textContent=hint;help.append(title,value);
          if(f.role==="student-name"){const note=document.createElement("small");note.textContent="ФИО ученика в дательном падеже";help.append(note);}
          if(f.role==="director-name"){const note=document.createElement("small");note.textContent="ФИО директора в дательном падеже";help.append(note);}
          form.append(help);
        }
        const details=document.createElement("details");details.className="ps-example-details";
        const summary=document.createElement("summary");summary.textContent="Посмотреть весь образец";details.append(summary,sample.renderExample(exampleId,f.role));form.append(details);
      }
      const actions=document.createElement("div");actions.className="ps-smart-actions";
      const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Отмена";cancel.onclick=()=>dialog.close();
      const apply=document.createElement("button");apply.type="submit";apply.textContent=f.confirmationRequired?"Подтвердить":"Применить";
      actions.append(cancel,apply);form.append(actions);dialog.append(form);document.body.append(dialog);
      form.onsubmit=e=>{
        e.preventDefault();if(!form.reportValidity())return;
        const val=controls.map(c=>c.value.trim());if(val.some(v=>!v))return;
        if(f.type==="period"&&val[1]<val[0]){controls[1].setCustomValidity("Дата окончания должна быть не раньше начала");controls[1].reportValidity();return;}
        applyValues(entry,val);
        report();dialog.close();
      };
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});
      dialog.showModal();
    };
    for(const part of parts)for(const [i,p] of part.entries()){
      const span=p.span;span.tabIndex=i===0?0:-1;span.setAttribute("aria-label",f.label);
      span.addEventListener("click",activate);
      span.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();activate();}});
    }
  }
  if(demoValues){
    for(const entry of fields){
      const val=demoValues[entry.f.role];
      if(entry.f.type!=="signature"&&Array.isArray(val)&&val.every(v=>typeof v==="string"&&v.length))applyValues(entry,[...val]);
    }
  }
  host.classList.add("ps-smart-active");report();
  return {count,warnings:result.warnings.length,completed:()=>values.size};
}
root.PersonalSignWordFields=Object.freeze({mount});
})(globalThis);
