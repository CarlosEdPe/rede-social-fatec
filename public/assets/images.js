const pending=new WeakMap();
const limits={avatar:512,capa:1600,imagem:1600};

export async function prepareImage(input){
  const file=input.files?.[0];if(!file)return;
  const previous=pending.get(input);if(previous?.file===file)return previous.promise;
  const job={file,promise:null};
  job.promise=(async()=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||typeof createImageBitmap!=='function')return;
    if(file.size>20*1024*1024)throw new Error('Selecione uma imagem de até 20 MB para preparar o envio.');
    let bitmap;
    try{bitmap=await createImageBitmap(file);}catch{throw new Error('Não foi possível abrir a imagem selecionada. Use JPEG, PNG ou WebP.');}
    try{
      const bound=limits[input.name]||1600,scale=Math.min(1,bound/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');if(!context)return;
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
      if(!blob||blob.type!=='image/webp'||(scale===1&&blob.size>=file.size)||input.files?.[0]!==file)return;
      const optimized=new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:blob.type,lastModified:file.lastModified});
      try{const transfer=new DataTransfer();transfer.items.add(optimized);input.files=transfer.files;}catch{return;}
      pending.set(input,{file:optimized,promise:Promise.resolve()});
      const label=input.closest('label');
      if(label){
        let note=label.querySelector('.image-feedback');if(!note){note=document.createElement('small');note.className='image-feedback';label.append(note);}
        note.textContent=`Imagem preparada: ${canvas.width} × ${canvas.height}, ${Math.ceil(optimized.size/1024)} KB${optimized.size<file.size?` (antes: ${Math.ceil(file.size/1024)} KB)`:''}.`;
      }
    }finally{bitmap.close();}
  })();
  pending.set(input,job);return job.promise;
}
export async function prepareImages(form){
  for(const input of form.querySelectorAll('input[type="file"]')){
    try{await prepareImage(input);}catch(error){error.field=input.name;throw error;}
  }
}
