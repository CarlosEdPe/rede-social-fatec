import { prepareImage,prepareImages } from './images.js';

const nativeReady=new WeakSet();
const postQueues=new WeakMap();
function clearErrors(form){
  form.querySelectorAll('.form-error,.field-error').forEach(node=>node.remove());
  form.querySelectorAll('[aria-invalid]').forEach(node=>node.removeAttribute('aria-invalid'));
}
function showError(form,message,field){
  clearErrors(form);
  const summary=document.createElement('p');summary.className='form-error';summary.role='alert';summary.textContent=message;form.prepend(summary);
  const control=field?form.elements.namedItem(field):null;
  if(control instanceof HTMLElement){
    control.setAttribute('aria-invalid','true');
    const note=document.createElement('span');note.className='field-error';note.textContent=message;(control.closest('label')||control.parentElement).append(note);
    control.focus({preventScroll:true});
  }
}
function status(message){const target=document.getElementById('interaction-status');if(target)target.textContent=message;}
document.addEventListener('change',event=>{
  const input=event.target;
  if(input instanceof HTMLInputElement&&input.type==='file')prepareImage(input).catch(error=>showError(input.form,error.message,input.name));
});
document.addEventListener('input',event=>{if(event.target instanceof HTMLInputElement)event.target.setCustomValidity('');});
document.addEventListener('click',event=>{
  const confirmButton=event.target.closest('[data-confirm]');
  if(confirmButton&&!window.confirm(confirmButton.dataset.confirm))event.preventDefault();
  const reply=event.target.closest('[data-reply-id]');
  if(reply){
    const input=document.querySelector('input[name="reply_to_id"]');if(!input)return;
    input.value=reply.dataset.replyId;document.getElementById('reply-status').textContent=`Respondendo à mensagem #${reply.dataset.replyId}`;
    document.getElementById('cancel-reply').hidden=false;document.querySelector('textarea[name="conteudo"]').focus();
  }
  if(event.target.id==='cancel-reply'){
    document.querySelector('input[name="reply_to_id"]').value='';document.getElementById('reply-status').textContent='';event.target.hidden=true;
  }
  if(event.target.id==='copy-recovery'){
    navigator.clipboard.writeText(document.getElementById('recovery-code').textContent).then(()=>{
      document.getElementById('copy-status').textContent=' Código copiado.';
    }).catch(()=>{document.getElementById('copy-status').textContent=' Selecione o código acima e copie manualmente.';});
  }
});
document.addEventListener('submit',async event=>{
  const form=event.target;if(!(form instanceof HTMLFormElement))return;
  if(nativeReady.has(form)){nativeReady.delete(form);return;}
  if(form.dataset.busy==='true'){event.preventDefault();return;}
  const password=form.elements.namedItem('password'),confirmation=form.elements.namedItem('password_confirmation');
  if(password&&confirmation&&password.value!==confirmation.value){event.preventDefault();showError(form,'A confirmação da senha não confere.','password_confirmation');return;}
  const asynchronous=!!form.dataset.async;
  const hasImages=[...form.querySelectorAll('input[type="file"]')].some(input=>input.files.length);
  if(!asynchronous&&!hasImages)return;
  event.preventDefault();clearErrors(form);form.dataset.busy='true';form.setAttribute('aria-busy','true');
  const submitter=event.submitter;let finalLabel=submitter?.textContent;
  let release;
  if(submitter){submitter.disabled=true;submitter.textContent=hasImages?'Preparando imagem…':'Enviando…';}
  try{
    await prepareImages(form);
    if(!asynchronous){
      delete form.dataset.busy;form.removeAttribute('aria-busy');
      if(submitter){submitter.disabled=false;submitter.textContent=finalLabel;}
      // Start a new event-loop task: browsers ignore requestSubmit while the
      // original submit event is still being dispatched, even after an await.
      await new Promise(resolve=>setTimeout(resolve,0));
      nativeReady.add(form);form.requestSubmit(submitter||undefined);return;
    }
    const data=new FormData(form),submittedText=data.get('conteudo');
    const post=form.closest('[data-post-id]');
    if(post){
      const prior=postQueues.get(post)||Promise.resolve();
      const slot=new Promise(resolve=>{release=resolve;});postQueues.set(post,prior.then(()=>slot));await prior;
    }
    const target=new URL(form.action,location.href);if(target.origin!==location.origin)throw new Error('Destino do formulário inválido.');
    const response=await fetch(target,{method:'POST',body:data,headers:{Accept:'application/json'},credentials:'same-origin'});
    if(!response.headers.get('Content-Type')?.includes('application/json'))throw new Error('Não foi possível confirmar a ação. Confira antes de tentar novamente.');
    const result=await response.json();
    if(!response.ok){
      showError(form,result.error||'Não foi possível concluir a ação.',result.field);
      if(result.login){const link=document.createElement('a');link.href='/login';link.textContent='Entrar novamente';form.prepend(link);}
      return;
    }
    if(!post||!result.post||Number(post.dataset.postId)!==result.post.id)throw new Error('Atualize a página para conferir a publicação.');
    const counts=post.querySelector('[data-post-counts]');if(counts)counts.textContent=`${result.post.likes} curtidas · ${result.post.comments} comentários`;
    const like=post.querySelector('form[data-async="like"] button');
    if(like){like.textContent=result.post.liked?'Descurtir':'Curtir';like.setAttribute('aria-pressed',String(result.post.liked));if(form.dataset.async==='like')finalLabel=like.textContent;}
    if(typeof result.commentsHtml==='string')post.querySelector('[data-comments-list]').innerHTML=result.commentsHtml;
    const text=form.elements.namedItem('conteudo');if(form.dataset.async==='comment'&&text?.value===submittedText)text.value='';
    status(form.dataset.async==='comment'?'Comentário publicado.':result.post.liked?'Você curtiu a publicação.':'Curtida removida.');
  }catch(error){showError(form,error.message||'Não foi possível concluir a ação. Seu texto foi mantido.',error.field);}
  finally{
    release?.();
    delete form.dataset.busy;form.removeAttribute('aria-busy');if(submitter){submitter.disabled=false;submitter.textContent=finalLabel;}
  }
});
