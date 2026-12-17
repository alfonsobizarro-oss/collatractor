// Importador de socios/pedidos exportados de Aruba SuperSite, Google Forms
// o Excel. Solo normaliza en el navegador; el servidor vuelve a validar.
export type ImportKind = 'members' | 'orders';
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES: Record<string, string[]> = {
  name: ['nombre','nom','nombre y apellidos','nom i cognoms','name','cliente','client','soci','socio'],
  email: ['email','e mail','correo','correu','correo electronico','correu electronic','direccion de correo electronico','adreca de correu electronic'],
  phone: ['telefono','telefon','phone','movil','mobil','whatsapp'],
  dni: ['dni','nie','documento','document'],
  birth_date: ['fecha de nacimiento','data de naixement','nacimiento','naixement','birth date'],
  shirt_size: ['talla','talla camiseta','talla samarreta','talla camiseta tecnica','size'],
  quota: ['cuota','quota','tipo de cuota','tipus de quota','soci','pack','inscripcion','inscripcio'],
  paid: ['pagado','pagat','pago','pagament','estado pago','estat pagament','paid'],
  amount: ['importe','import','total','precio','preu','amount'],
  order_ref: ['pedido','comanda','numero pedido','num comanda','order','referencia','referencia pedido'],
  product: ['producto','producte','articulo','article','concepto','concepte','descripcion','descripcio'],
  qty: ['cantidad','quantitat','qty','unidades','unitats'],
  status: ['estado','estat','status'],
  date: ['fecha','data','date','marca temporal','timestamp'],
  note: ['nota','notas','notes','observaciones','observacions','comentario','comentari'],
};
function field(row: Record<string,string>, key: string) {
  const wanted = ALIASES[key].map(norm);
  for (const [h,v] of Object.entries(row)) if (wanted.includes(norm(h)) && String(v).trim()) return String(v).trim();
  return '';
}
export function parseDelimited(text: string): Record<string,string>[] {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const first = clean.split(/\r?\n/)[0];
  const delim = ['\t',';',','].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i=0;i<clean.length;i++) { const c=clean[i];
    if (quoted) { if (c==='"' && clean[i+1]==='"') { cell+='"'; i++; } else if (c==='"') quoted=false; else cell+=c; }
    else if (c==='"') quoted=true;
    else if (c===delim) { row.push(cell); cell=''; }
    else if (c==='\n') { row.push(cell); rows.push(row); row=[]; cell=''; }
    else if (c!=='\r') cell+=c;
  }
  row.push(cell); rows.push(row);
  const headers = rows[0].map(h=>h.trim());
  return rows.slice(1).filter(r=>r.some(c=>c.trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||'').trim()])));
}
const tierOf = (v:string) => { const s=norm(v); if (/soci ?4|completa|pack.*alcohol|alcohol.*pack|60/.test(s)) return 'soci4'; if (/soci ?3|alcohol|50/.test(s)) return 'soci3'; if (/soci ?2|pack|20/.test(s)) return 'soci2'; return 'soci1'; };
const paidOf = (v:string) => /^(si|sí|yes|true|1|pagado|pagat|paid|completado|completat)$/i.test(v.trim());
const dateOf = (v:string) => { const m=v.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/); if(m) return `${m[3].length===2?'20'+m[3]:m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`; const iso=v.match(/\d{4}-\d{2}-\d{2}/); return iso?iso[0]:''; };
const centsOf = (v:string) => Math.max(0, Math.round((parseFloat(v.replace(/[€\s]/g,'').replace(/\.(?=\d{3})/g,'').replace(',','.'))||0)*100));
export function normalizeImport(rows: Record<string,string>[], kind: ImportKind) {
  return rows.slice(0,2000).map((row) => {
    const email = field(row,'email').toLowerCase();
    const base = { email, name: field(row,'name'), phone: field(row,'phone'), raw: row };
    if (kind==='members') return { ...base, dni: field(row,'dni').toUpperCase(), birth_date: dateOf(field(row,'birth_date')),
      shirt_size: (field(row,'shirt_size').toUpperCase().match(/^(XS|S|M|L|XL|XXL)$/)?.[1]||'').replace('XXL','XL'),
      quota_tier: tierOf(field(row,'quota')+' '+field(row,'amount')), quota_paid: paidOf(field(row,'paid')) || centsOf(field(row,'amount'))>0 && paidOf(field(row,'status')) };
    return { ...base, order_ref: field(row,'order_ref'), product: field(row,'product'), qty: Math.min(20,Math.max(1,parseInt(field(row,'qty'))||1)),
      amount_cents: centsOf(field(row,'amount')), status: norm(field(row,'status'))||'pending', ordered_at: dateOf(field(row,'date')), note: field(row,'note') };
  }).filter((r:any)=>r.email.includes('@') || r.name);
}
// XLSX mínimo (primera hoja): unzip con DecompressionStream + XML del navegador.
export async function parseXlsx(file: File): Promise<Record<string,string>[]> {
  const buf = new Uint8Array(await file.arrayBuffer()); const view = new DataView(buf.buffer);
  const files = new Map<string,Uint8Array>();
  for (let i=0;i<buf.length-30;i++) { if (view.getUint32(i,true)!==0x04034b50) continue;
    const method=view.getUint16(i+8,true), size=view.getUint32(i+18,true), nlen=view.getUint16(i+26,true), elen=view.getUint16(i+28,true);
    const name=new TextDecoder().decode(buf.slice(i+30,i+30+nlen)); const start=i+30+nlen+elen; const data=buf.slice(start,start+size);
    if (method===0) files.set(name,data);
    else if (method===8) { const stream=new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')); files.set(name,new Uint8Array(await new Response(stream).arrayBuffer())); }
    i=start+size-1;
  }
  const xml=(name:string)=>new DOMParser().parseFromString(new TextDecoder().decode(files.get(name)||new Uint8Array()),'text/xml');
  const shared=[...xml('xl/sharedStrings.xml').getElementsByTagName('si')].map(si=>[...si.getElementsByTagName('t')].map(t=>t.textContent||'').join(''));
  const sheetName=[...files.keys()].find(n=>/^xl\/worksheets\/sheet1\.xml$/.test(n))||[...files.keys()].find(n=>n.startsWith('xl/worksheets/'));
  if(!sheetName) throw new Error('Excel sin hoja legible');
  const table:string[][]=[];
  for(const r of xml(sheetName).getElementsByTagName('row')) { const out:string[]=[];
    for(const c of r.getElementsByTagName('c')) { const ref=c.getAttribute('r')||'A1'; const col=ref.replace(/\d/g,'').split('').reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
      const v=c.getElementsByTagName('v')[0]?.textContent||[...c.getElementsByTagName('t')].map(t=>t.textContent||'').join('');
      out[col]=c.getAttribute('t')==='s'?shared[Number(v)]||'':v; }
    table.push(out.map(v=>v||'')); }
  const headers=table[0]||[];
  return table.slice(1).filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||''])));
}
