/* Experimental Word DOM adapter. No network, persistence or document-wide editing. */
(function(root){
"use strict";
function mount(host, notice){
  const analyzer=root.PersonalSignDocumentAnalyzer;
  if(!analyzer)throw Error("Анализатор недоступен.");
  const pages=[...host.querySelectorAll("section.docx,.legacy")];
  const blocks=[], nodes=new Map();
  for(const [page,p] of pages.entries()){
    p.contentEditable="false";
    const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT,{acceptNode(n){
      return n.parentElement?.closest("style,script,svg,[hidden]")||!n.data.trim()?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
    }});
    while(walker.nextNode()){
      const n=walker.currentNode, id="b"+blocks.length;
      const para=n.parentElement.closest("p,td,li")||n.parentElement;
      const style=getComputedStyle(n.parentElement);
      blocks.push({id,page:page+1,text:n.data,instruction:para.textContent,style:{fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,fontStyle:style.fontStyle,color:style.color,textDecorationLine:style.textDecorationLine}});
      nodes.set(id,n);
    }
  }
  const result=analyzer.analyze(blocks), byNode=new Map();
  for(const f of result.fields){
    // Unsupported actions are not silently approximated.
    if(["signature","period","multiChoice","checkbox"].includes(f.type)||f.selectionAction==="confirm-action")continue;
    const group=byNode.get(f.blockId)||[];group.push(f);byNode.set(f.blockId,group);
  }
  let count=0, completed=0;
  const report=()=>notice(count?"Найдено областей: "+count+". Заполнено: "+completed+".":"Области не распознаны. Проверьте документ; автоматическое заполнение недоступно.");
  for(const [id,fields] of byNode){
    const original=nodes.get(id);
    for(const f of fields.sort((a,b)=>b.anchor.start-a.anchor.start)){
      if(f.anchor.end<=f.anchor.start||f.anchor.end>original.length)continue;
      const span=document.createElement("span");
      span.className="ps-smart-field";
      span.tabIndex=0;
      span.setAttribute("role","button");
      span.setAttribute("aria-label",f.label);
      const text=original.data.slice(f.anchor.start,f.anchor.end);
      const range=document.createRange();range.setStart(original,f.anchor.start);range.setEnd(original,f.anchor.end);
      range.surroundContents(span);
      count++;
      let current=f.operation==="replace"?text:"", done=false;
      const activate=()=>{
        if(!host.classList.contains("ps-smart-active"))return;
        const dialog=document.createElement("dialog");dialog.className="ps-smart-dialog";
        const form=document.createElement("form");form.method="dialog";
        const label=document.createElement("label");label.textContent=f.label||"Введите данные";
        let input;
        if(f.type==="choice"){
          input=document.createElement("select");
          const empty=document.createElement("option");empty.value="";empty.textContent="Выберите вариант";input.append(empty);
          for(const o of f.options){const opt=document.createElement("option");opt.value=o;opt.textContent=o;input.append(opt);}
        }else if(f.type==="multiline"){input=document.createElement("textarea");input.rows=4;}
        else{input=document.createElement("input");input.type=f.type==="email"?"email":f.type==="phone"?"tel":"text";if(f.type==="number")input.inputMode="decimal";if(f.type==="date")input.placeholder="ДД.ММ.ГГГГ";}
        input.value=current;input.required=true;
        label.append(input);form.append(label);
        const actions=document.createElement("div");actions.className="ps-smart-actions";
        const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Отмена";cancel.onclick=()=>dialog.close();
        const apply=document.createElement("button");apply.type="submit";apply.textContent="Применить";
        actions.append(cancel,apply);form.append(actions);dialog.append(form);document.body.append(dialog);
        form.onsubmit=e=>{
          e.preventDefault();if(!input.reportValidity())return;
          const val=input.value.trim();if(!val)return;
          if(f.type==="date"){
            const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(val);
            if(!m){input.setCustomValidity("Введите дату в формате ДД.ММ.ГГГГ");input.reportValidity();return;}
            const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
            if(d.getUTCFullYear()!==+m[3]||d.getUTCMonth()!==+m[2]-1||d.getUTCDate()!==+m[1]){input.setCustomValidity("Проверьте дату");input.reportValidity();return;}
          }
          if(f.type==="choice"){
            span.replaceChildren();
            const parts=text.split(/([/\\|])/);
            for(const part of parts){
              const value=part.trim();
              if(!f.options.includes(value)){span.append(document.createTextNode(part));continue;}
              const option=document.createElement("span");option.textContent=part;
              if(f.selectionAction==="strike-unselected"&&value!==val)option.style.textDecoration="line-through";
              if(f.selectionAction==="underline-selected"&&value===val)option.style.textDecoration="underline";
              span.append(option);
            }
          }else{
            span.textContent=val;
            if(/^_{2,}$/.test(text))span.style.textDecoration="underline";
          }
          current=val;if(!done){done=true;completed++;}
          span.classList.add("ps-smart-done");report();dialog.close();
        };
        input.addEventListener("input",()=>input.setCustomValidity(""));
        dialog.addEventListener("close",()=>dialog.remove(),{once:true});
        dialog.showModal();
      };
      span.addEventListener("click",activate);
      span.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();activate();}});
    }
  }
  host.classList.add("ps-smart-active");report();
  return {count, warnings:result.warnings.length, completed:()=>completed};
}
root.PersonalSignWordFields=Object.freeze({mount});
})(globalThis);
