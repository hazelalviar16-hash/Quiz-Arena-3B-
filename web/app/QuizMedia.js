'use client';
import {useState,useEffect,useRef} from 'react';
function database(){return new Promise((resolve,reject)=>{const req=indexedDB.open('quiz-arena-media',1);req.onupgradeneeded=()=>req.result.createObjectStore('images');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function access(mode,fn){const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('images',mode);const req=fn(tx.objectStore('images'));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{db.close()}}
export async function saveQuizImages(entries) {
  if (entries.length) await access('readwrite', store => {
    let request;
    for (const [key, blob] of entries) request = store.put(blob, key);
    return request;
  });
}
export function Photo({id,className='',alt='Quiz image'}){const [url,setUrl]=useState('');useEffect(()=>{let active=true,object='';setUrl('');if(id)access('readonly',s=>s.get(id)).then(blob=>{if(active&&blob){object=URL.createObjectURL(blob);setUrl(object)}}).catch(()=>{});return()=>{active=false;if(object)URL.revokeObjectURL(object)}},[id]);return url?<img className={'quiz-photo '+className} src={url} alt={alt}/>:id?<small>Image unavailable on this device.</small>:null}
export function Upload({id, onChange, compact = false, label, icon, imageFor}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const target = imageFor ? ' photo for ' + imageFor : ' optional image';
  const action = (id ? 'Replace' : 'Add') + target;
  const removeLabel = imageFor ? 'Remove photo for ' + imageFor : undefined;

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function load(file) {
    if (!file || busy) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WEBP up to 5 MB.');
      return;
    }
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .82));
      if (!blob) throw Error('Image encoding failed');
      if (!active.current) return;
      const key = crypto.randomUUID();
      await access('readwrite', store => store.put(blob, key));
      if (active.current) onChange(key);
      else await access('readwrite', store => store.delete(key));
    } catch {
      if (active.current) setError('Could not save this image locally.');
    } finally {
      if (active.current) setBusy(false);
    }
  }

  const photo = id && <Photo id={id} alt={imageFor ? 'Photo for ' + imageFor : undefined}/>;
  return (
    <div className={['qe-upload', compact && 'compact', icon && 'qe-upload-icon'].filter(Boolean).join(' ')}
      onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        load(event.dataTransfer.files[0]);
      }}>
      {!icon && photo}
      <label className="qe-file" title={icon ? action : undefined} data-busy={busy}>
        {icon || (busy ? 'Saving…' : id ? 'Replace image' : label || (compact ? '＋ Image' : 'Upload image'))}
        <input type="file" aria-label={action} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
          load(event.currentTarget.files[0]);
          event.currentTarget.value = '';
        }}/>
      </label>
      {icon && photo}
      {id && <button type="button" disabled={busy} aria-label={removeLabel} onClick={() => onChange(null)}>Remove image</button>}
      {!compact && <small>JPG, PNG, WEBP · up to 5 MB</small>}
      {busy && icon && <small role="status">Saving photo…</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
