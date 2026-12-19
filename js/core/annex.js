// Local rendering only. Keep full sheets separate and pair small scans.
export function layout(pages) {
  const sheets=[];
  for(const page of pages) {
    const last=sheets.at(-1);
    if(page.small && last?.length===1 && last[0].small) last.push(page);
    else sheets.push([page]);
  }
  return sheets;
}

async function pagesFor(file,bytes,mode) {
  if(file.ext==='pdf') {
    const pdf=await import('../pdf/pdf.min.mjs');
    if(location.protocol==='finanzwerkstatt:') await import('../pdf/pdf.worker.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc=new URL('../pdf/pdf.worker.min.mjs',import.meta.url).href;
    const task=pdf.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:true});
    task.onPassword=()=>task.destroy();
    try {
      const doc=await task.promise;
      const pages=[];
      for(let i=1;i<=doc.numPages;i++) {
        const page=await doc.getPage(i);
        const base=page.getViewport({scale:1});
        const view=page.getViewport({scale:Math.min(2.5,2400/Math.max(base.width,base.height))});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(view.width);
        canvas.height=Math.ceil(view.height);
        await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
        pages.push({file,canvas,index:i,small:mode==='pair' || (mode!=='single' && base.width<390 && base.height<390)});
        page.cleanup();
      }
      return pages;
    } finally {await task.destroy();}
  }
  if(!['jpg','jpeg','png','webp'].includes(file.ext)) throw Error('Dateiformat');
  const image=new Image();
  image.src=URL.createObjectURL(new Blob([bytes]));
  try {
    await image.decode();
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,2400/Math.max(image.width,image.height));
    canvas.width=image.width*scale;
    canvas.height=image.height*scale;
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const aspect=Math.min(image.width/image.height,image.height/image.width);
    return [{file,canvas,index:1,small:mode==='pair'||(mode!=='single' && Math.abs(aspect-0.707)>0.06)}];
  } finally {URL.revokeObjectURL(image.src);}
}
export async function annex(files,get,settings) {
  const pages=[],failed=[];
  for(const f of files) {
    const mode=settings[f.sha256]||'auto';
    if(mode==='skip') continue;
    try {
      const parts=await pagesFor(f,await get(f.sha256),mode);
      if(!parts.length) throw Error();
      for(const part of parts) {
        if(mode==='rotate') {
          const c=document.createElement('canvas');
          c.width=part.canvas.height;
          c.height=part.canvas.width;
          const ctx=c.getContext('2d');
          ctx.translate(c.width,0);
          ctx.rotate(Math.PI/2);
          ctx.drawImage(part.canvas,0,0);
          part.canvas=c;
          part.small=false;
        }
        pages.push(part);
      }
    } catch {failed.push(f.name);}
  }
  if(failed.length) throw Error('Nicht druckbar. Dateien prüfen oder abwählen – '+failed.join(', '));
  const result=document.createDocumentFragment();
  for(const sheet of layout(pages)) {
    const section=document.createElement('section');
    section.className='annex'+(sheet.length===2?' pair':'');
    for(const {file,canvas,index} of sheet) {
      const label=document.createElement('div');
      label.textContent='B'+file.number+' · '+file.name+' · '+index;
      section.append(label,canvas);
    }
    result.append(section);
  }
  return result;
}
