'use client';
import {useState} from 'react';
import M from './manifest.json';
const labels={background:'Background',skin:'Skin',outfit:'Outfits',face:'Faces',hair:'Hair',accessory:'Accessories'};
export default function CharacterPicker({chosen,setChosen}){
 const [category,setCategory]=useState('hair');
 const [color,setColor]=useState('01');
 const hairColors=[...new Set(M.layers.hair.map(a=>a.id.split('-').at(-1)))];
 const currentColor=chosen.hair?.split('-').at(-1)||color;
 const items=category==='hair'?M.layers.hair.filter(a=>a.id.endsWith('-'+currentColor)):M.layers[category];
 return <article className="card qa-studio-picker"><h2>Customize</h2><div className="qa-studio-tabs" aria-label="Customization categories">{M.layerOrder.map(k=><button type="button" key={k} aria-pressed={category===k} onClick={()=>setCategory(k)}>{labels[k]}</button>)}</div>
 {category==='hair'&&<div className="qa-studio-colors"><strong>Hair color</strong><div>{hairColors.map((c,i)=>{const asset=M.layers.hair.find(a=>a.id===chosen.hair?.replace(/-\d+$/,'-'+c))||M.layers.hair.find(a=>a.id.endsWith('-'+c));return <button type="button" key={c} title={'Hair color '+(i+1)} aria-label={'Hair color '+(i+1)} aria-pressed={currentColor===c} onClick={()=>{setColor(c);setChosen(p=>({...p,hair:asset.id}))}}><img src={'/'+asset.src} alt=""/></button>})}</div></div>}
 <div className="qa-studio-grid" aria-label={labels[category]}>{items.map((a,i)=>{const active=chosen[category]===a.id;const none=category==='accessory'&&a.id==='accessory-01';return <button type="button" key={a.id} title={none?'No accessory':labels[category]+' '+(i+1)} aria-label={none?'No accessory':labels[category]+' '+(i+1)} aria-pressed={active} onClick={()=>setChosen(p=>({...p,[category]:a.id}))}><span className={'qa-studio-art qa-studio-art-'+category}>{none?<span className="qa-studio-none">×</span>:category==='background'?<img src={'/'+a.src} alt=""/>:M.layerOrder.filter(k=>k!=='background'&&(k===category|| (category==='face'&&k==='skin')||(category==='hair'&&k==='skin')||(category==='accessory'&&k==='skin'))).map(k=><img key={k} src={'/'+(k===category?a:M.layers[k].find(v=>v.id===chosen[k])||M.layers[k][0]).src} alt=""/>)}</span>{active&&<span className="qa-studio-equipped" aria-hidden="true">✓</span>}</button>})}</div><small className="qa-studio-count">{items.length} options · Select an item to preview</small></article>
}
