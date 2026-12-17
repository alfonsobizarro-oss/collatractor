"use client";
import { useEffect, useState } from 'react';
import type { AppState } from '@/lib/types';
import { logoOficial, mascotaOficial } from './branding-data';
export type Lang='es'|'ca';
const dt=(v:string,lang:Lang)=>v?new Date(v).toLocaleString(lang==='ca'?'ca-ES':'es-ES',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
const mapLink=(place:string,url?:string)=>url||`https://www.openstreetmap.org/search?query=${encodeURIComponent(place+' Lliçà de Vall')}`;

export function Announcements({state,lang}:{state:AppState,lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es; const list=state.announcements||[];
 const [unread,setUnread]=useState(0); const [msg,setMsg]=useState('');
 const setBadge=async(n:number)=>{ try{ const nav=navigator as any;
   if(n>0 && nav.setAppBadge) await nav.setAppBadge(n);
   else if(nav.clearAppBadge) await nav.clearAppBadge(); }catch{} };
 useEffect(()=>{ let seen:string[]=[]; try{ seen=JSON.parse(localStorage.getItem('colla-avisos-vistos')||'[]'); }catch{}
   const n=list.filter((a:any)=>!seen.includes(a.id)).length; setUnread(n); setBadge(n);
   const a=list[0]; if(a && !seen.includes(a.id) && 'Notification' in window && Notification.permission==='granted'
     && localStorage.getItem('colla-aviso')!==a.id){ new Notification(a.title,{body:a.body||'',icon:'/icon.svg',badge:'/icon.svg'} as any);
     localStorage.setItem('colla-aviso',a.id); }
 },[list]);
 const markRead=async()=>{ try{ localStorage.setItem('colla-avisos-vistos',JSON.stringify(list.map((a:any)=>a.id))); }catch{}
   setUnread(0); await setBadge(0); setMsg(t('Avisos marcados como leídos: número del icono quitado.','Avisos marcats com a llegits: número de la icona tret.')); };
 const activate=async()=>{ if(!('Notification' in window)){ setMsg(t('Este navegador no admite avisos. Instala la app en la pantalla de inicio.','Aquest navegador no admet avisos. Instal·la l’app a la pantalla d’inici.')); return; }
   const p=await Notification.requestPermission();
   if(p==='granted'){ await setBadge(unread||1); setMsg(t('Avisos activados. Mira el icono de la app: debe salir el número de avisos sin leer. Al marcarlos leídos se quita.','Avisos activats. Mira la icona de l’app: hi ha de sortir el número d’avisos sense llegir. En marcar-los llegits es treu.')); }
   else setMsg(t('Permiso no concedido: actívalo en los ajustes del móvil para esta app.','Permís no concedit: activa’l als ajustos del mòbil per a aquesta app.')); };
 return <div className="card"><h3>📣 {t('Avisos','Avisos')}{unread>0&&<> <span className="badge">{unread} {t('sin leer','sense llegir')}</span></>}</h3>
 {list.length===0&&<p className="muted">{t('Sin avisos todavía.','Sense avisos encara.')}</p>}
 {list.slice(0,5).map((a:any)=><p key={a.id}><strong>{a.title}</strong>{a.body&&<><br/>{a.body}</>}<br/><small className="muted">{dt(a.created_at,lang)}</small></p>)}
 {unread>0&&<button className="big secondary" onClick={markRead}>{t('Marcar avisos como leídos','Marca els avisos com a llegits')}</button>}
 <button className="big secondary" onClick={activate}>{t('Activar avisos y número en el icono','Activa avisos i número a la icona')}</button>
 <small className="muted">{t('Para que salga el número en el icono: instala la app en la pantalla de inicio (iPhone: Compartir → Añadir a pantalla de inicio; Android: menú ⋮ → Instalar app) y activa los avisos. En iPhone hace falta iOS 16.4 o superior.','Perquè surti el número a la icona: instal·la l’app a la pantalla d’inici (iPhone: Compartir → Afegeix a la pantalla d’inici; Android: menú ⋮ → Instal·la l’app) i activa els avisos. A iPhone cal iOS 16.4 o superior.')}</small>
 {msg&&<p role="status">{msg}</p>}</div>;
}

export function ProgramAndShifts({state,run,lang}:{state:AppState,run:any,lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es;
 return <><div className="card"><h3>🗓️ {t('Programa de la fiesta','Programa de la festa')}</h3>
 {(state.program||[]).length===0&&<p className="muted">{t('Administración publicará aquí horarios y lugares.','Administració publicarà aquí horaris i llocs.')}</p>}
 {(state.program||[]).map((p:any)=><p key={p.id}><strong>{dt(p.starts_at,lang)}</strong> · {p.title}{p.place&&<> · <a href={mapLink(p.place,p.map_url)} target="_blank" rel="noreferrer">📍 {p.place}</a></>}{p.description&&<><br/><small>{p.description}</small></>}</p>)}
 {state.parties.map((p:any)=>(p.zone||p.map_url)&&<p key={p.id}>📍 <strong>{p.title}</strong>: {p.zone||p.place} <a href={mapLink(p.zone||p.place,p.map_url)} target="_blank" rel="noreferrer">{t('Ver mapa / cómo llegar','Veure mapa / com arribar-hi')}</a></p>)}
 </div>
 <div className="card"><h3>🍻 {t('Turnos de barra y cocina','Torns de barra i cuina')}</h3>
 {(state.shifts||[]).length===0&&<p className="muted">{t('Sin turnos publicados todavía.','Sense torns publicats encara.')}</p>}
 {(state.shifts||[]).map((s:any)=>{const sign=(state.shiftSignups||[]).filter((x:any)=>x.shift_id===s.id);const mine=sign.some((x:any)=>x.user_id===state.me.id);
  return <div key={s.id} style={{borderBottom:'1px solid var(--border)',padding:'10px 0'}}><strong>{s.title}</strong> <span className="badge">{s.area}</span><br/>
  <small>{dt(s.starts_at,lang)}{s.ends_at?` – ${dt(s.ends_at,lang)}`:''} · {sign.length}/{s.slots} {t('apuntados','apuntats')}</small>
  {mine?<button className="big secondary" onClick={()=>run({type:'shift.cancel',shiftId:s.id},t('Turno cancelado.','Torn cancel·lat.'))}>{t('Estoy apuntado · cancelar','Estic apuntat · cancel·la')}</button>
  :<button className="big" disabled={sign.length>=s.slots} onClick={()=>run({type:'shift.signup',shiftId:s.id},t('¡Apuntado al turno!','Apuntat al torn!'))}>{sign.length>=s.slots?t('Completo','Complet'):t('Apuntarme','Apunta’m')}</button>}</div>;})}
 </div></>;
}

export function Competition({state,run,lang}:{state:AppState,run:any,lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es;
 const collas=state.collas||[], events=state.events||[], results=state.results||[];
 const table=collas.map((c:any)=>({...c,points:results.filter((r:any)=>r.colla_id===c.id).reduce((a:number,r:any)=>a+(r.points||0),0),
   wins:results.filter((r:any)=>r.colla_id===c.id&&r.position===1).length})).sort((a:any,b:any)=>b.points-a.points);
 const name=(id:string)=>collas.find((c:any)=>c.id===id)?.name||'—';
 return <section><h2>🏆 {t('Competiciones entre collas','Competicions entre colles')}</h2>
 <div className="card"><h3>{t('Clasificación en directo','Classificació en directe')}</h3>
 {table.length===0&&<p className="muted">{t('Administración añadirá las collas participantes.','Administració afegirà les colles participants.')}</p>}
 {table.map((c:any,i:number)=><p key={c.id} style={{fontSize:19}}><strong>{i+1}. <span style={{color:c.color}}>●</span> {c.name}</strong> — {c.points} {t('puntos','punts')} · {c.wins} {t('victorias','victòries')}</p>)}
 </div>
 {events.length===0&&<p className="muted">{t('Sin pruebas publicadas todavía.','Sense proves publicades encara.')}</p>}
 {events.map((e:any)=>{const rs=results.filter((r:any)=>r.event_id===e.id).sort((a:any,b:any)=>(a.position||99)-(b.position||99));
  const my=(state.myBets||[]).find((b:any)=>b.event_id===e.id); const bets=(state.bets||[]).filter((b:any)=>b.event_id===e.id);
  return <article key={e.id} className="card"><h3 style={{marginTop:0}}>{e.title} <span className={`badge ${e.status==='live'?'bad':e.status==='done'?'ok':''}`}>{e.status==='live'?t('EN DIRECTO','EN DIRECTE'):e.status==='done'?t('Terminada','Acabada'):t('Pendiente','Pendent')}</span></h3>
  <p className="muted">{dt(e.starts_at,lang)}{e.place&&` · ${e.place}`}</p>{e.description&&<p>{e.description}</p>}
  {rs.map((r:any)=><p key={r.id}>{r.position?`${r.position}. `:''}<strong>{name(r.colla_id)}</strong> — {r.points} {t('puntos','punts')}{r.note&&` · ${r.note}`}</p>)}
  <h4>🎲 {t('Porra: ¿quién gana?','Porra: qui guanya?')}</h4>
  <div className="row">{collas.map((c:any)=><button key={c.id} className={`btn ${my?.colla_id===c.id?'on':''}`} disabled={e.status==='done'}
    onClick={()=>run({type:'bet.set',eventId:e.id,collaId:c.id},t('Porra guardada.','Porra desada.'))}>{c.name} ({bets.filter((b:any)=>b.colla_id===c.id).length})</button>)}</div>
  {my&&<small>{t('Tu porra','La teva porra')}: <strong>{name(my.colla_id)}</strong></small>}
  </article>;})}
 <History state={state} lang={lang}/></section>;
}

export function History({state,lang}:{state:AppState,lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es; const list=state.trophies||[];
 return <div className="card"><h3>🏅 {t('Historial y trofeos desde 2009','Historial i trofeus des del 2009')}</h3>
 {list.length===0&&<p className="muted">{t('Administración irá añadiendo años, trofeos y recuerdos de la colla.','Administració anirà afegint anys, trofeus i records de la colla.')}</p>}
 {list.map((x:any)=><p key={x.id}><strong>{x.year}</strong> · {x.title}{x.position&&` · ${x.position}`}{x.description&&<><br/><small>{x.description}</small></>}</p>)}</div>;
}

export function Branding({lang}:{lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es;
 const items=[[logoOficial,t('Logo oficial','Logo oficial')],[mascotaOficial,t('Mascota oficial','Mascota oficial')]];
 return <section><h2>🎨 {t('Imagen corporativa oficial','Imatge corporativa oficial')}</h2>
 <p className="muted">{t('Logo y mascota elegidos por la colla: engranaje, tractor y esqueleto en naranja y negro, desde 2009.','Logo i mascota triats per la colla: engranatge, tractor i esquelet en taronja i negre, des del 2009.')}</p>
 <div className="grid">{items.map(([src,label])=><figure key={label} className="card" style={{margin:0,textAlign:'center'}}><img src={src} alt={label} style={{width:'100%',maxHeight:340,objectFit:'contain',borderRadius:12}}/><figcaption><strong>{label}</strong></figcaption></figure>)}</div>
 <div className="card"><h3>{t('Colores y uso','Colors i ús')}</h3><p><span className="badge" style={{background:'#ff6a00',color:'#fff'}}>{t('Naranja colla','Taronja colla')}</span>{' '}<span className="badge" style={{background:'#111',color:'#fff'}}>{t('Negro','Negre')}</span>{' '}<span className="badge">{t('Blanco','Blanc')}</span></p>
 <p className="muted">{t('Mismo logo para app, carnet, camiseta, vaso y carteles. La mascota acompaña en inicio y contacto.','Mateix logo per a app, carnet, samarreta, got i cartells. La mascota acompanya a inici i contacte.')}</p></div></section>;
}

export function PhotoSubmit({state,run,lang,staff}:{state:AppState,run:any,lang:Lang,staff:boolean}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es; const [title,setTitle]=useState(''); const [year,setYear]=useState(new Date().getFullYear()); const [url,setUrl]=useState('');
 const photos=state.photos||[]; const years=[...new Set(photos.filter((p:any)=>p.status==='approved').map((p:any)=>p.year))].sort((a:any,b:any)=>b-a);
 const onFile=(f:File)=>{const img=new Image();const obj=URL.createObjectURL(f);img.onload=()=>{const c=document.createElement('canvas');const scale=Math.min(1,1200/img.width);c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d')?.drawImage(img,0,0,c.width,c.height);setUrl(c.toDataURL('image/jpeg',0.82));URL.revokeObjectURL(obj);};img.src=obj;};
 return <><div className="card"><h3>📸 {t('Sube fotos de la fiesta','Puja fotos de la festa')}</h3>
 <p className="muted">{t('Quedan pendientes hasta que administración las apruebe.','Queden pendents fins que administració les aprovi.')}</p>
 <label>{t('Título','Títol')}<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label>{t('Año','Any')}<input type="number" value={year} onChange={e=>setYear(Number(e.target.value))}/></label>
 <label>{t('Foto del móvil','Foto del mòbil')}<input type="file" accept="image/*" onChange={e=>e.target.files?.[0]&&onFile(e.target.files[0])}/></label>
 <label>{t('…o enlace de la foto','…o enllaç de la foto')}<input value={url.startsWith('data:')?'':url} onChange={e=>setUrl(e.target.value)} placeholder="https://…"/></label>
 {url&&<img src={url} alt="" style={{maxWidth:'100%',borderRadius:12}}/>}
 <button className="big green" disabled={!url} onClick={async()=>{await run({type:'photo.submit',title,year,image_url:url},t('Foto enviada para aprobación.','Foto enviada per a aprovació.'));setUrl('');setTitle('');}}>{t('Enviar foto','Envia la foto')}</button>
 {photos.filter((p:any)=>p.user_id===state.me.id&&p.status!=='approved').map((p:any)=><p key={p.id}><span className="badge">{p.status}</span> {p.title||p.year}</p>)}
 </div>
 {years.map((y:any)=><div key={y}><h3>{t('Álbum','Àlbum')} {y}</h3><div className="grid gallery">{photos.filter((p:any)=>p.status==='approved'&&p.year===y).map((p:any)=><figure key={p.id} className="card" style={{margin:0}}><img src={p.image_url} alt={p.title} loading="lazy"/><figcaption className="muted">{p.title}</figcaption></figure>)}</div></div>)}
 {staff&&photos.some((p:any)=>p.status==='pending')&&<div className="card"><h3>{t('Fotos pendientes de moderar','Fotos pendents de moderar')}</h3>
 {photos.filter((p:any)=>p.status==='pending').map((p:any)=><div key={p.id}><img src={p.image_url} alt="" style={{maxWidth:260,borderRadius:12}}/><p>{p.title} · {p.year}</p>
 <div className="row"><button className="btn primary" onClick={()=>run({type:'admin.record',table:'photos',row:{id:p.id,status:'approved'}},t('Foto aprobada.','Foto aprovada.'))}>{t('Aprobar','Aprova')}</button>
 <button className="btn" onClick={()=>run({type:'admin.record',table:'photos',row:{id:p.id,status:'rejected'}},t('Foto rechazada.','Foto rebutjada.'))}>{t('Rechazar','Rebutja')}</button></div></div>)}</div>}
 </>;
}

const CONFIG:any={
 program:{es:'Programa',ca:'Programa',fields:[['title','Título','Títol'],['starts_at','Fecha/hora','Data/hora','datetime'],['place','Lugar','Lloc'],['map_url','Enlace mapa','Enllaç mapa'],['description','Descripción','Descripció']]},
 collas:{es:'Collas participantes',ca:'Colles participants',fields:[['name','Nombre','Nom'],['color','Color','Color','color']]},
 events:{es:'Pruebas',ca:'Proves',fields:[['title','Prueba','Prova'],['starts_at','Fecha/hora','Data/hora','datetime'],['place','Lugar','Lloc'],['status','Estado','Estat','status'],['description','Descripción','Descripció']]},
 results:{es:'Resultados',ca:'Resultats',fields:[['event_id','Prueba','Prova','event'],['colla_id','Colla','Colla','colla'],['position','Posición','Posició','number'],['points','Puntos','Punts','number'],['note','Nota','Nota']]},
 shifts:{es:'Turnos barra/cocina',ca:'Torns barra/cuina',fields:[['title','Turno','Torn'],['area','Zona','Zona','area'],['starts_at','Inicio','Inici','datetime'],['ends_at','Fin','Fi','datetime'],['slots','Plazas','Places','number']]},
 announcements:{es:'Avisos',ca:'Avisos',fields:[['title','Título','Títol'],['body','Texto','Text']]},
 trophies:{es:'Historial/trofeos',ca:'Historial/trofeus',fields:[['year','Año','Any','number'],['title','Trofeo/recuerdo','Trofeu/record'],['position','Posición','Posició'],['description','Descripción','Descripció']]},
};
export function AdminRecords({state,run,lang}:{state:AppState,run:any,lang:Lang}){
 const t=(es:string,ca:string)=>lang==='ca'?ca:es; const [table,setTable]=useState('program'); const [form,setForm]=useState<any>({});
 const cfg=CONFIG[table]; const rows=(state as any)[table]||[];
 const label=(r:any)=>r.title||r.name||`${state.events?.find((e:any)=>e.id===r.event_id)?.title||''} · ${state.collas?.find((c:any)=>c.id===r.colla_id)?.name||''} · ${r.points??''}`;
 const field=(f:any)=>{const [key,es,ca,type]=f;const v=form[key]??'';
  if(type==='event')return <select value={v} onChange={e=>setForm({...form,[key]:e.target.value})}><option value="">—</option>{(state.events||[]).map((x:any)=><option key={x.id} value={x.id}>{x.title}</option>)}</select>;
  if(type==='colla')return <select value={v} onChange={e=>setForm({...form,[key]:e.target.value})}><option value="">—</option>{(state.collas||[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select>;
  if(type==='status')return <select value={v||'pending'} onChange={e=>setForm({...form,[key]:e.target.value})}><option value="pending">{t('Pendiente','Pendent')}</option><option value="live">{t('En directo','En directe')}</option><option value="done">{t('Terminada','Acabada')}</option></select>;
  if(type==='area')return <select value={v||'barra'} onChange={e=>setForm({...form,[key]:e.target.value})}>{['barra','cocina','puerta','montaje','otro'].map(x=><option key={x}>{x}</option>)}</select>;
  return <input type={type==='datetime'?'datetime-local':type==='number'?'number':type==='color'?'color':'text'} value={type==='datetime'&&v?String(v).slice(0,16):v} onChange={e=>setForm({...form,[key]:type==='number'?Number(e.target.value):e.target.value})}/>;};
 return <div className="card"><h3>🎉 {t('Fiestas, competiciones y avisos','Festes, competicions i avisos')}</h3>
 <div className="row">{Object.keys(CONFIG).map(k=><button key={k} className={`btn ${table===k?'on':''}`} onClick={()=>{setTable(k);setForm({});}}>{t(CONFIG[k].es,CONFIG[k].ca)}</button>)}</div>
 {rows.map((r:any)=><p key={r.id}><strong>{label(r)}</strong> <button className="btn" onClick={()=>setForm({...r})}>{t('Editar','Edita')}</button>{' '}
 <button className="btn" onClick={()=>run({type:'admin.record',table,row:{id:r.id,remove:true}},t('Eliminado.','Eliminat.'))}>{t('Eliminar','Elimina')}</button></p>)}
 {cfg.fields.map((f:any)=><label key={f[0]}>{t(f[1],f[2])}{field(f)}</label>)}
 <button className="big" onClick={async()=>{const row={...form};for(const f of cfg.fields)if(f[3]==='datetime'&&row[f[0]])row[f[0]]=new Date(row[f[0]]).toISOString();
  await run({type:'admin.record',table,row},t('Guardado.','Desat.'));setForm({});}}>{form.id?t('Guardar cambios','Desa els canvis'):t('Añadir','Afegeix')}</button>
 </div>;
}
