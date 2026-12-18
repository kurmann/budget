import {requireThat,pdfLimit} from '../js/server/validation.js';
import {bounded} from '../js/server/api.js';

const string={type:'string'};
export const fileSchema={type:'object',properties:{download_url:string,file_id:string,mime_type:string,file_name:string},
  required:['download_url','file_id'],additionalProperties:false};

// Fetch only short-lived OpenAI file URLs, without any application credentials.
export async function downloadReceipt(file,send=fetch) {
  requireThat(file && typeof file.file_id==='string' && file.file_id && typeof file.download_url==='string','invalid_file');
  let url;
  try { url=new URL(file.download_url); } catch {}
  requireThat(url?.protocol==='https:' && !url.port && !url.username && !url.password &&
    (url.hostname==='files.openai.com' || url.hostname==='files.oaiusercontent.com'
      || url.hostname.endsWith('.oaiusercontent.com')),
    'invalid_file_origin');
  const res=await send(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)});
  requireThat(res.ok,'file_unavailable');
  const bytes=await bounded(res,pdfLimit);
  const ext=bytes[0]===37?'pdf':bytes[0]===137?'png':'jpg';
  const name=file.file_name || 'Beleg.'+ext;
  return {name,bytes};
}
