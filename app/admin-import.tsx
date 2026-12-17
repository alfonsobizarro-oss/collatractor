'use client';
import { useState } from 'react';
import { normalizeImport, parseDelimited, parseXlsx, type ImportKind } from '@/lib/importer';
export function AdminImport({ state, run, lang }: any) {
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const [kind,setKind]=useState<ImportKind>('members'); const [rows,setRows]=useState<any[]>([]); const [filename,setFilename]=useState(''); const [msg,setMsg]=useState('');
  async function load(file:File){ setFilename(file.name); try{ const raw=/\.xlsx$/i.test(file.name)?await parseXlsx(file):parseDelimited(await file.text()); const n=normalizeImport(raw,kind); setRows(n); setMsg(`${n.length} ${t('filas listas','files llestes')}`);}catch(e:any){setMsg(e.message||'Error');} }
  return <div className="card"><h3>{t('Importar de la web / Google Forms','Importar de la web / Google Forms')}</h3>
    <p className="muted">{t('Sube el CSV o Excel exportado de socios o pedidos. Se guarda sin duplicar; si el email ya está registrado, se vincula y se completa su ficha.','Puja el CSV o Excel exportat de socis o comandes. Es desa sense duplicar; si l’email ja està registrat, es vincula i es completa la seva fitxa.')}</p>
    <label>{t('Tipo','Tipus')}<select value={kind} onChange={e=>{setKind(e.target.value as ImportKind);setRows([]);}}>
      <option value="members">{t('Socios / inscripciones','Socis / inscripcions')}</option><option value="orders">{t('Pedidos tienda','Comandes botiga')}</option></select></label>
    <label>{t('Archivo CSV, TSV o Excel (.xlsx)','Arxiu CSV, TSV o Excel (.xlsx)')}<input type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={e=>e.target.files?.[0]&&load(e.target.files[0])}/></label>
    {msg&&<p>{msg}</p>}
    {rows.length>0&&<><p><small>{rows.slice(0,5).map((r:any)=>r.name||r.email).join(' · ')}{rows.length>5?'…':''}</small></p>
    <button className="big" onClick={async()=>{await run({type:'admin.import',kind,rows,filename,source:'web'},t('Importación guardada.','Importació desada.'));setRows([]);}}>{t('Importar','Importa')} {rows.length}</button></>}
    <p className="muted">{t('Ya importados','Ja importats')}: {(state.importedMembers||[]).length} {t('socios','socis')} · {(state.importedOrders||[]).length} {t('pedidos','comandes')}</p>
    {(state.importedMembers||[]).slice(0,20).map((m:any)=><p key={m.id}><small>{m.name||m.email} · {m.quota_tier} · {m.quota_paid?t('pagada','pagada'):t('pendiente','pendent')}{m.matched_user_id?' · ✓':''}</small></p>)}
  </div>;
}
