import { esc } from './core.js';

const attribute=(tag,name)=>tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
export function restoreForm(c,html){
  let found=false;
  const banner=`<p class="form-error" role="alert">${esc(c.validationError.message)}</p>`;
  const result=html.replace(/<form\b([^>]*\baction="([^"]+)"[^>]*)>([\s\S]*?)<\/form>/g,(match,attributes,action,body)=>{
    const method=attribute(body.match(/<input\b[^>]*name="_method"[^>]*>/)?.[0]||'','value')||'POST';
    if(action!==c.failedAction||method!==(c.method||'POST'))return match;found=true;
    const value=name=>{const raw=c.form.get(name);return typeof raw==='string'?raw.slice(0,10000):null;};
    const invalid=(name,tag)=>{
      if(c.validationError.field!==name)return tag;
      return tag.replace(/^(<(?:input|select|textarea)\b)/,'$1 aria-invalid="true"')+`<span class="field-error">${esc(c.validationError.message)}</span>`;
    };
    body=body.replace(/<input\b[^>]*>/g,tag=>{
      const name=attribute(tag,'name'),type=attribute(tag,'type')||'text';
      if(['hidden','submit','button'].includes(type))return tag;
      if(type==='checkbox')tag=tag.replace(/\schecked(?:="[^"]*")?/g,'');
      if(type==='checkbox'&&c.form.has(name))tag=tag.replace(/>$/,' checked>');
      else if(!['password','file','checkbox'].includes(type)&&value(name)!==null){tag=tag.replace(/\svalue="[^"]*"/g,'').replace(/>$/,` value="${esc(value(name))}">`);}
      return invalid(name,tag);
    });
    body=body.replace(/(<textarea\b[^>]*name="([^"]+)"[^>]*>)[\s\S]*?(<\/textarea>)/g,(whole,open,name,close)=>{
      const text=value(name);const tag=open+(text===null?whole.slice(open.length,-close.length):esc(text))+close;
      if(c.validationError.field!==name)return tag;
      return tag.replace('<textarea','<textarea aria-invalid="true"')+`<span class="field-error">${esc(c.validationError.message)}</span>`;
    });
    body=body.replace(/(<select\b[^>]*name="([^"]+)"[^>]*>)([\s\S]*?)(<\/select>)/g,(whole,open,name,options,close)=>{
      const selected=value(name);
      if(selected!==null)options=options.replace(/<option\b[^>]*>/g,tag=>{tag=tag.replace(/\sselected(?:="[^"]*")?/g,'');return attribute(tag,'value')===esc(selected)?tag.replace(/>$/,' selected>'):tag;});
      const tag=open+options+close;
      return c.validationError.field===name?tag.replace('<select','<select aria-invalid="true"')+`<span class="field-error">${esc(c.validationError.message)}</span>`:tag;
    });
    return `<form${attributes}>${banner}${body}</form>`;
  });
  return found?result:banner+result;
}
