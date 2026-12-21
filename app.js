const $=id=>document.getElementById(id);
function h(tag,a,...kids){const e=document.createElement(tag);for(const k in a||{}){if(k.startsWith('on'))e[k]=a[k];else if(k in e&&k!=='list')e[k]=a[k];else e.setAttribute(k,a[k])}e.append(...kids.flat().filter(x=>x!=null&&x!==false));return e}
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const bonita=s=>new Date(s+'T12:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});

const configurada=!CONFIG.url.includes('TU-PROYECTO');
const sb=configurada?supabase.createClient(CONFIG.url,CONFIG.key):null;
let yo=null,me=null,atletas=[],entrenos=[],marcas=[];
let tab='menu',dia=iso(new Date()),mes=new Date(),visto=null,borrador=null,nom=null,registro=false;

function avisar(t){const a=$('aviso');a.textContent=t;a.style.display=t?'block':'none';if(t)scrollTo(0,0)}
const fallo=e=>{console.error(e);avisar('Algo ha fallado (código: '+(e?.code||e?.status||e?.context?.status||e?.name||'ERR')+'). Comprueba tu conexión y vuelve a intentarlo.')};
/* supabase-js devuelve los errores en vez de lanzarlos */
async function q(consulta){const {data,error}=await consulta;if(error)throw error;return data}
async function hacer(consulta,mensaje){try{await q(consulta);await recargar();avisar(mensaje||'')}catch(e){fallo(e)}}

async function recargar(){
 if(!yo)return pintar();
 try{
  me=await q(sb.from('perfiles').select('*').eq('id',yo).maybeSingle());
  if(me?.aprobado){
   [atletas,entrenos,marcas]=await Promise.all([
    q(sb.from('perfiles').select('*').order('nombre')),
    q(sb.from('entrenos').select('*').order('fecha',{ascending:false}).limit(1000)),
    q(sb.from('marcas').select('*').or('user_id.eq.'+(visto||yo)+',equipo.cs.{'+(visto||yo)+'}'))]);
   if(tab==='tab')todas=await datosTablon();
   if(tab==='res')todas=(await q(sb.from('marcas').select('*').eq('fecha',resDia).neq('tipo','rm'))).map(m=>({...m,uid:m.user_id}));
  }
 }catch(e){fallo(e)}
 pintar()}

function reducir(file,max,tope){return new Promise((ok,no)=>{const img=new Image(),url=URL.createObjectURL(file);
 img.onload=()=>{let m=max,c,out,cal=.8;do{const k=Math.min(1,m/Math.max(img.width,img.height));c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);out=c.toDataURL('image/jpeg',cal);m*=.85;cal=Math.max(.5,cal-.08)}while(out.length>tope&&m>60);URL.revokeObjectURL(url);ok(out)};
 img.onerror=()=>no(new Error('imagen'));img.src=url})}
function campo(label,el){return h('label',{},label,el)}
function archivo(texto,fn,cls){const i=h('input',{type:'file',accept:'image/*',hidden:true,onchange:()=>i.files[0]&&fn(i.files[0])});return h('label',{className:'btn '+(cls||''),tabIndex:0,onkeydown:e=>e.key==='Enter'&&i.click()},texto,i)}
function botonBorrar(texto,fn){const b=h('button',{onclick:async()=>{if(!b.dataset.s){b.dataset.s=1;b.textContent='Pulsa otra vez para confirmar';return}b.disabled=true;try{await fn()}catch(e){b.disabled=false;fallo(e)}}},texto);return b}

/* ---- acceso ---- */
function vAcceso(){
 const n=h('input',{id:'an',maxLength:30,autocomplete:'nickname'}),c=h('input',{id:'ac',type:'email',autocomplete:'email',required:true}),p=h('input',{id:'ap',type:'password',minLength:8,required:true,autocomplete:registro?'new-password':'current-password'});
 return h('form',{className:'card',onsubmit:async ev=>{ev.preventDefault();avisar('');
   const cred={email:c.value.trim(),password:p.value};
   const {data,error}=registro?await sb.auth.signUp({...cred,options:{data:{nombre:n.value.trim()}}}):await sb.auth.signInWithPassword(cred);
   if(error)return avisar(registro?'No se ha podido crear la cuenta: '+error.message:'Correo o contraseña incorrectos.');
   if(!data.session)avisar('Revisa tu correo para confirmar la cuenta.')}},
  h('h3',{},registro?'Crear cuenta':'Entrar'),registro&&campo('Nombre o apodo',n),campo('Correo',c),campo('Contraseña (mínimo 8)',p),
  h('div',{className:'row'},h('button',{className:'pri',type:'submit'},registro?'Crear cuenta':'Entrar'),h('button',{type:'button',onclick:()=>{registro=!registro;avisar('');pintar()}},registro?'Ya tengo cuenta':'Soy nuevo')))}
const salir=()=>h('button',{onclick:()=>sb.auth.signOut()},'Cerrar sesión');

/* ---- entrenos ---- */
/* IA: el fallo se explica con un código y se puede reintentar */
async function errorIA(e){const est=e?.context?.status;
 if(!est)return{codigo:'IA-RED',texto:'No hay conexión con el servidor.',reintentable:true};
 const t={400:'La foto o el texto no son válidos.',401:'Tu cuenta aún no está aprobada o tu sesión ha caducado. Cierra sesión y vuelve a entrar.',429:'La IA está saturada. Espera un momento.',502:'La IA no ha podido leerlo. Suele arreglarse reintentando.'}[est]||'Error del servidor.';
 return{codigo:'IA-'+est,texto:t,reintentable:est!==400&&est!==401}}
async function llamarIA(body){for(let i=0;;i++){const{data,error}=await sb.functions.invoke('leer-pizarra',{body});if(!error)return data;
  const info=await errorIA(error);if(i<1&&info.reintentable){await new Promise(r=>setTimeout(r,1500));continue}throw Object.assign(error,{info})}}
async function procesar(b,modo){b.error=null;b.leyendo=true;avisar('');if(borrador===b)pintar();
 try{const data=await llamarIA(modo==='foto'?{imagen:b.foto.split(',')[1]}:{texto:b.texto.slice(0,5000)});
  if(modo==='foto'){b.titulo=data.titulo||'';b.texto=data.texto||'';if(!b.texto)avisar('No he encontrado un entreno en la foto. Escríbelo a mano o sube otra.')}
  b.partes=limpiarPartes(data.partes);b.equipo=limpiarEquipo(data.equipo)}
 catch(e){console.error(e);b.error={...(e.info||{codigo:'IA-'+(e?.name||'ERR'),texto:'Algo ha fallado.',reintentable:true}),modo}}
 b.leyendo=false;if(borrador===b)pintar()}
async function leerPizarra(file){
 avisar('');let foto;
 try{foto=await reducir(file,1400,230000)}catch(e){return avisar('No puedo abrir esa imagen. Prueba con una foto JPG o PNG.')}
 const b=borrador={fecha:dia,titulo:'',texto:'',foto,leyendo:true};pintar();procesar(b,'foto')}
const PUNTUA={'Tiempo':'Tu tiempo: 12:34','Rondas + reps':'Rondas y reps: 8 + 5','Repeticiones':'Tus reps: 120','Peso (kg)':'Tu peso: 70 kg','Calorías':'Tus calorías: 85','Distancia':'Tu distancia: 2000 m','Sin puntuación':'Nota opcional: hecho, RX, escalado…'};
function editor(){const b=borrador;
 const t=h('input',{id:'t',value:b.titulo,placeholder:'Ej. Fuerza + WOD',oninput:()=>b.titulo=t.value}),vp=h('div',{className:'prev'}),prev=()=>{const w={texto:b.texto,titulo:'',partes:[],equipo:1};vp.replaceChildren(...bloquesDe(b.texto).length?[h('div',{className:'mut'},'Así se verá:'),...cuerpoEntreno(w,false,true)]:[])},x=h('textarea',{id:'x',rows:10,value:b.texto,oninput:()=>{b.texto=x.value;prev()}}),f=h('input',{id:'f',type:'date',value:b.fecha,oninput:()=>b.fecha=f.value});
 const ok=h('button',{id:'gd',className:'pri',disabled:b.leyendo,onclick:async()=>{if(!b.fecha||!b.texto.trim())return avisar('Pon la fecha y el entreno antes de guardar.');
  if(!b.id&&!b.ok&&!(confirmadoNuevo&&b.fecha===iso(new Date()))&&delDia(b.fecha).length){b.dup=true;pintar();return scrollTo(0,0)}
  ok.disabled=true;
  const fila={fecha:b.fecha,titulo:b.titulo.trim()||'Entreno',texto:b.texto,partes:limpiarPartes(b.partes),equipo:limpiarEquipo(b.equipo),puntua:limpiarPartes(b.partes)[0]?.t||'',tiene_foto:!!(b.foto||b.teniaFoto)};
  try{const w=await q((b.id?sb.from('entrenos').update(fila).eq('id',b.id):sb.from('entrenos').insert(fila)).select().single());
   b.id=w.id;if(b.foto)await q(sb.from('fotos').upsert({entreno_id:w.id,data:b.foto}));
   dia=b.fecha;mes=new Date(dia+'T12:00');borrador=null;avisar('');await recargar()}catch(e){ok.disabled=false;fallo(e)}}},'Guardar entreno');
 return h('div',{className:'card'},b.error&&!b.leyendo&&h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Algo ha fallado (código: '+b.error.codigo+'). '+b.error.texto),h('div',{className:'row'},b.error.reintentable&&h('button',{type:'button',className:'pri',onclick:()=>procesar(b,b.error.modo)},'Reintentar'),h('button',{type:'button',onclick:()=>{b.error=null;pintar()}},'Escribirlo a mano'))),b.dup&&h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Ya se subió el entreno de '+bonita(b.fecha)+(delDia(b.fecha).some(w=>w.tiene_foto||w.foto)?' (con foto)':'')+': «'+delDia(b.fecha).map(w=>w.titulo).join('», «')+'». ¿Quieres subir otro de todas formas?'),h('div',{className:'row'},h('button',{type:'button',className:'pri',onclick:()=>{b.ok=true;b.dup=false;pintar();$('gd')?.click()}},'Sí, subir de todas formas'),h('button',{type:'button',onclick:()=>{b.dup=false;pintar()}},'No, volver'))),h('h3',{},b.leyendo?'Leyendo la pizarra…':'Revisa el entreno'),b.foto&&h('img',{className:'foto',src:b.foto,alt:'Foto de la pizarra'}),campo('Fecha',f),campo('Título',t),campo('Entreno',x),h('p',{className:'mut'},'Formato: «## WOD · AMRAP 12 min», y debajo una línea por ejercicio: «21 Thrusters (43/30 kg)». Deja una línea en blanco entre bloques.'),(prev(),vp),editorPartes(b),h('div',{className:'row'},ok,h('button',{onclick:()=>{borrador=null;avisar('');pintar()}},'Cancelar')))}
/* ---- entreno bonito: el texto se divide en bloques, líneas y etiquetas ---- */
const CAB=/^(calentamiento|warm.?up|movilidad|fuerza|strength|t[eé]cnica|skill|gimn[aá]sticos?|wod|metcon|finisher|accesorios?|core|cool.?down|vuelta a la calma|parte \d+|bloque \w+)\b/i;
const FORMATO=[['AMRAP',/\bAMRAP\b/i,'am'],['EMOM',/\b(?:E\d*MOM)\b/i,'em'],['For time',/\b(?:for ?time|RFT|chipper)\b/i,'ft'],['Tabata',/\btabata\b/i,'ta'],['Fuerza',/\b(?:fuerza|strength)\b|\b\d+\s*[x×]\s*\d+\b/i,'fu']];
function bloquesDe(texto){
 return String(texto||'').split(/\n\s*\n/).map(t=>t.trim()).filter(Boolean).map(b=>{const l=b.split('\n').map(x=>x.trim()).filter(Boolean);let tit='';
  if(/^#{1,3}\s/.test(l[0]))tit=l.shift().replace(/^#+\s*/,'');
  else if(l.length>1&&l[0].length<45&&CAB.test(l[0])&&!/^\d/.test(l[0]))tit=l.shift().replace(/[:：]\s*$/,'');
  const[nombre,...r]=tit.split(/\s*[·|]\s*/),todo=tit+' '+l.join(' '),f=FORMATO.find(([,re])=>re.test(todo)),
   cap=(todo.match(/(?:time ?cap|\bTC)\s*[:\-]?\s*(\d+)/i)||[])[1];
  return{nombre:nombre||'',info:r.join(' · '),formato:f?f[0]:'',clase:f?f[2]:'',cap,lineas:l}})}
function lineaEj(s){s=s.replace(/^[-•*]\s*/,'');if(/^\d+\s*(rondas?|rounds?|series|sets)\b/i.test(s))return h('div',{className:'nt'},s);
 const m=s.match(/^(\d+(?:\s*[-–+x×]\s*\d+)*)\s*(?:[x×]\s*)?(.+)$/);
 if(m&&!/^['’%:]|^min\b|^seg\b|^s\b/i.test(m[2])){let mov=m[2],peso='';
  const p=mov.match(/\s*(\([^)]*\d[^)]*\)|@\s*[\d.,\/% -]+(?:kg|lb)?)\s*$/i);if(p){peso=p[1].replace(/^\(|\)$/g,'').replace(/^@\s*/,'@ ');mov=mov.slice(0,p.index)}
  return h('div',{className:'ej'},h('b',{className:'rp'},m[1].replace(/\s+/g,'')),h('span',{className:'mv'},mov),peso&&h('span',{className:'pe'},peso))}
 if(/^(rest|descanso|nota|nb|obj|\()/i.test(s)||s.length>45||/[.:]$/.test(s))return h('div',{className:'nt'},s);
 return h('div',{className:'ej'},h('b',{className:'rp'},'•'),h('span',{className:'mv'},s))}
const fotosCache=new Map();
function miniFoto(w){const hueco=h('span',{className:'mini-h'});if(!w.tiene_foto)return hueco;
 const poner=d=>{if(d)hueco.append(h('img',{className:'mini',src:d,alt:'Pizarra: toca para ampliar',onclick:()=>ampliar({nombre:'Pizarra',foto:d})}))};
 if(fotosCache.has(w.id))poner(fotosCache.get(w.id));
 else q(sb.from('fotos').select('data').eq('entreno_id',w.id).maybeSingle()).then(p=>{const d=p&&/^data:image\/jpeg/.test(p.data)?p.data:'';fotosCache.set(w.id,d);poner(d)}).catch(()=>{});
 return hueco}
function cuerpoEntreno(w,conFoto,soloBloques){const bl=bloquesDe(w.texto),ps=partesDe(w).filter(p=>p.t||w.partes?.length),dest=new Map();let sin=0;
 ps.forEach(p=>{const n=(p.n||'').toLowerCase();let i=n?bl.findIndex(b=>b.nombre&&(b.nombre.toLowerCase().includes(n)||n.includes(b.nombre.toLowerCase()))):-1;
  if(i<0&&ps.length===1){i=bl.length-1;while(i>0&&/calent|warm|movil/i.test(bl[i].nombre))i--}
  if(i<0)sin++;else dest.set(i,[...(dest.get(i)||[]),p])});
 const cab=h('div',{className:'cab'},conFoto?miniFoto(w):false,h('h3',{},w.titulo),h('div',{className:'etq'},(w.equipo||1)>1&&h('span',{className:'et eq'},'👥 '+EQUIPOS[w.equipo]))),
  secciones=bl.map((b,i)=>h('section',{className:'bloque '+(b.clase||'')},
   (b.nombre||b.formato||b.info)&&h('div',{className:'bh'},b.nombre&&h('b',{className:'bn'},b.nombre),b.formato&&b.formato.toLowerCase()!==b.nombre.toLowerCase()&&!FORMATO.find(f=>f[0]===b.formato)[1].test(b.info)&&h('span',{className:'et f'},b.formato),b.info&&h('span',{className:FORMATO.find(f=>f[0]===b.formato)?.[1].test(b.info)?'et f':'et'},b.info),b.cap&&!/cap|TC/i.test(b.info)&&h('span',{className:'et'},'⏱ TC '+b.cap+"'")),
   b.lineas.map(lineaEj),
   dest.get(i)&&h('div',{className:'puntua'},dest.get(i).map(p=>h('span',{className:'et p'},'🎯 '+(ps.length>1&&p.n?p.n+': ':'')+(p.t||'libre')+(p.c&&w.equipo>1?' · cada uno':''))))));
 if(soloBloques)return secciones;
 return [cab,...secciones,sin>0&&queSePuntua(w),sugeridos(w)].flat(2)}
function tarjeta(w){
 return h('div',{className:'card'},cuerpoEntreno(w,true),
  h('button',{className:apuntando===w.id?'ancho':'pri ancho',style:'margin-bottom:8px',onclick:()=>{if(apuntando===w.id)apuntando=null;else{apuntando=w.id;formularios.delete(w.id);cargarTablon()}avisar('');pintar()}},apuntando===w.id?'Cerrar el resultado':'🏁 Apuntar mi resultado'),apuntando===w.id&&apuntar(w),h('button',{className:'ancho',style:'margin-bottom:8px',onclick:()=>irRanking(w.fecha,w.id)},'Ver ranking del día'),
  h('div',{className:'row'},h('button',{onclick:()=>{borrador={id:w.id,fecha:w.fecha,titulo:w.titulo,texto:w.texto,puntua:w.puntua,equipo:w.equipo||1,partes:w.partes?.length?w.partes.map(x=>({...x})):(w.puntua?[{n:'',t:w.puntua,c:false}]:[]),teniaFoto:w.tiene_foto};pintar();scrollTo(0,0)}},'Editar'),
   me.es_admin&&botonBorrar('Borrar',async()=>{await q(sb.from('entrenos').delete().eq('id',w.id));await recargar()})))}
const delDia=f=>entrenos.filter(w=>w.fecha===f);
function subir(){return h('div',{className:'row',style:'margin-bottom:12px'},archivo('Subir foto de la pizarra',leerPizarra,'pri'),h('button',{onclick:()=>{borrador={fecha:dia,titulo:'',texto:''};pintar()}},'Escribir a mano'))}
let anadiendo=false;
function vHoy(){dia=iso(new Date());const l=delDia(dia);
 return [h('h2',{},bonita(dia)),...(l.length?l.map(tarjeta):[h('p',{className:'mut'},'Aún no hay entreno hoy. Sube la foto de la pizarra.')]),
  !l.length||confirmadoNuevo?[l.length>0&&h('h3',{},'Añadir otro entreno'),subir()]:
  anadiendo?h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Ya se subió el entreno de hoy'+(l.some(w=>w.tiene_foto||w.foto)?' (con foto)':'')+': «'+l.map(w=>w.titulo).join('», «')+'». ¿Quieres subir otro de todas formas?'),h('div',{className:'row'},h('button',{type:'button',className:'pri',onclick:()=>{confirmadoNuevo=true;anadiendo=false;pintar()}},'Sí, subir de todas formas'),h('button',{type:'button',onclick:()=>{anadiendo=false;pintar()}},'No'))):
  h('button',{className:'ancho',onclick:()=>{anadiendo=true;pintar()}},'➕ Añadir otro entreno')]}
function vCal(){const y=mes.getFullYear(),m=mes.getMonth(),ini=(new Date(y,m,1).getDay()+6)%7,n=new Date(y,m+1,0).getDate();
 const g=h('div',{className:'cal'},['L','M','X','J','V','S','D'].map(d=>h('b',{},d)),Array.from({length:ini},()=>h('span')),Array.from({length:n},(_,i)=>{const f=iso(new Date(y,m,i+1)),c=delDia(f).length;return h('button',{className:(c?'has ':'')+(f===dia?'sel':''),'aria-label':bonita(f)+(c?', con entreno':''),onclick:()=>{dia=f;pintar()}},String(i+1))}));
 const mover=k=>()=>{mes=new Date(y,m+k,1);pintar()};
 return [h('div',{className:'row'},h('button',{onclick:mover(-1),'aria-label':'Mes anterior'},'‹'),h('h2',{className:'grow',style:'text-align:center'},mes.toLocaleDateString('es-ES',{month:'long',year:'numeric'})),h('button',{onclick:mover(1),'aria-label':'Mes siguiente'},'›')),h('div',{className:'card'},g),h('h2',{},bonita(dia)),subir(),...(delDia(dia).length?delDia(dia).map(tarjeta):[h('p',{className:'mut'},'Sin entreno guardado este día.')])]}

/* ---- marcas ---- */
let barra=20;try{if(localStorage.getItem('barra')==='15')barra=15}catch(e){}
const DISCOS=[[20,'#1f5fbf','#fff'],[15,'#f2c200','#17191c'],[10,'#2c8a4b','#fff'],[5,'#111','#fff'],[2.5,'#666','#fff'],[1,'#a8e6a1','#17191c'],[.5,'#fff','#17191c']];
function discos(kg){let l=(kg-barra)/2;const out=[];if(l<0)return[h('span',{className:'mut'},'menos que la barra')];
 for(const[p,fondo,letra]of DISCOS)while(l>=p){out.push(h('span',{className:'disco',style:'background:'+fondo+';color:'+letra},String(p).replace('.',',')));l-=p}
 return out.length?out:[h('span',{className:'mut'},'solo barra')]}
function porcentajes(rm){const titulo=h('div',{className:'mut'}),cuerpo=h('table');
 const botones=[20,15].map(b=>h('button',{onclick:()=>{barra=b;try{localStorage.setItem('barra',String(b))}catch(e){}pintar()}},'Barra '+b+' kg'));
 botones.forEach((e,i)=>{const sel=[20,15][i]===barra;e.className=sel?'pri':'';e.setAttribute('aria-pressed',sel)});
 titulo.textContent='Discos por lado, barra de '+barra+' kg';
 cuerpo.append(...[95,90,85,80,75,70,65,60,55,50].map(p=>{const k=Math.round(rm*p/100);return h('tr',{},h('td',{},p+'%'),h('td',{},k+' kg'),h('td',{},discos(k)))}));
 return h('div',{hidden:true},h('div',{className:'row',style:'margin:10px 0'},botones),titulo,cuerpo)}
const abiertos=new Set();
const deQuien=()=>visto||yo;
function listaMarcas(){const rms=marcas.filter(x=>x.tipo==='rm').sort((a,b)=>a.nombre.localeCompare(b.nombre)||b.fecha.localeCompare(a.fecha));
 const quitar=x=>(x.user_id===yo||me.es_admin)&&h('button',{'aria-label':'Borrar marca',onclick:()=>hacer(sb.from('marcas').delete().eq('id',x.id))},'✕');
 return [h('h2',{},'RM'),rms.length?rms.map(r=>{const c=porcentajes(Number(r.valor));c.hidden=!abiertos.has(r.id);return h('div',{className:'card'},h('div',{className:'row'},h('div',{className:'grow'},h('h3',{},r.nombre),h('div',{className:'mut'},bonita(r.fecha))),h('h2',{},r.valor+' kg'),quitar(r)),h('button',{onclick:()=>{c.hidden=!c.hidden;c.hidden?abiertos.delete(r.id):abiertos.add(r.id)}},'Ver porcentajes'),c)}):h('p',{className:'mut'},'Sin RM todavía.')]}
let nRM='Back squat',vRM='';
function vRMs(){const s=h('select',{id:'mv',onchange:()=>nRM=s.value},['Back squat','Front squat','Overhead squat','Deadlift','Clean','Clean & jerk','Snatch','Strict press','Push press','Bench press','Thruster'].map(m=>h('option',{value:m,selected:m===nRM},m)));
 const k=h('input',{id:'kg',type:'number',min:1,step:'0.5',inputMode:'decimal',value:vRM,oninput:()=>vRM=k.value});
 return [h('div',{className:'card'},h('h3',{},'Nuevo RM'),campo('Movimiento',s),campo('Peso en kg',k),h('button',{className:'pri',onclick:()=>{const v=Number(vRM);if(!(v>0&&v<600))return avisar('Escribe un peso en kg.');vRM='';hacer(sb.from('marcas').insert({tipo:'rm',nombre:nRM,valor:String(v),fecha:iso(new Date())}))}},'Guardar RM')),...listaMarcas()]}

/* ---- box y administración ---- */
const foto=a=>a.foto&&/^data:image\/jpeg/.test(a.foto)?h('button',{type:'button',className:'ver-foto','aria-label':'Ampliar la foto de '+a.nombre,onclick:()=>ampliar(a)},h('img',{className:'av',src:a.foto,alt:''})):h('div',{className:'av'},(a.nombre||'?')[0].toUpperCase());
function ampliar(a){const d=h('dialog',{className:'grande','aria-label':'Foto de '+a.nombre,onclick:()=>d.close(),onclose:()=>d.remove()},h('img',{src:a.foto,alt:'Foto de '+a.nombre}),h('b',{},a.nombre),h('button',{type:'button'},'Cerrar'));document.body.append(d);d.showModal()}
const cambiar=(id,cambios,msg)=>hacer(sb.from('perfiles').update(cambios).eq('id',id),msg);
const ver=id=>{visto=id;marcas=[];recargar()};
function gestion(a){const n=h('input',{id:'r-adm',value:a.nombre,maxLength:30});
 return h('div',{className:'card'},h('h3',{},'Administrar usuario'),campo('Nombre',n),h('div',{className:'row'},
  h('button',{onclick:()=>cambiar(a.id,{nombre:n.value.trim()||'Atleta'},'Nombre actualizado.')},'Cambiar nombre'),
  a.foto&&h('button',{onclick:()=>cambiar(a.id,{foto:''})},'Quitar foto'),
  botonBorrar('Eliminar usuario',async()=>{await q(sb.rpc('eliminar_usuario',{objetivo:a.id}));visto=null;await recargar();avisar('Usuario eliminado.')})))}
function vBox(){
 if(visto){const a=atletas.find(x=>x.id===visto);if(a)return [h('button',{onclick:()=>ver(null)},'‹ Volver'),h('h2',{},a.nombre),me.es_admin&&gestion(a),...listaMarcas()]}
 const n=h('input',{id:'nom',value:nom??me.nombre,maxLength:30,oninput:()=>nom=n.value});
 const pendientes=atletas.filter(a=>!a.aprobado);
 return [h('div',{className:'card'},h('h3',{},'Mi perfil'),h('div',{className:'row'},foto(me),archivo('Cambiar foto',async f=>{try{cambiar(yo,{foto:await reducir(f,480,38000)},'Foto actualizada.')}catch(e){avisar('No puedo abrir esa imagen.')}})),campo('Nombre o apodo',n),h('div',{className:'row'},h('button',{className:'pri',onclick:()=>{const v=(nom??me.nombre).trim()||'Atleta';nom=null;cambiar(yo,{nombre:v},'Perfil guardado.')}},'Guardar perfil'),salir())),
  me.es_admin&&pendientes.length&&[h('h2',{},'Pendientes de aprobar'),pendientes.map(a=>h('div',{className:'card row'},h('b',{className:'grow'},a.nombre),h('button',{className:'pri',onclick:()=>cambiar(a.id,{aprobado:true},a.nombre+' ya puede entrar.')},'Aprobar'),botonBorrar('Rechazar',async()=>{await q(sb.rpc('eliminar_usuario',{objetivo:a.id}));await recargar()})))],
  h('h2',{},'Atletas del box'),atletas.filter(a=>a.aprobado).map(a=>h('div',{className:'card row'},foto(a),h('b',{className:'grow'},a.nombre+(a.es_admin?' (admin)':'')),a.id!==yo&&h('button',{onclick:()=>ver(a.id)},me.es_admin?'Gestionar':'Ver RMs')))]}

/* ---- tablón semanal ---- */
let semana=0;
function rango(){const h0=new Date();h0.setHours(12,0,0,0);const l=new Date(h0);l.setDate(h0.getDate()-(h0.getDay()+6)%7+semana*7);const d=new Date(l);d.setDate(l.getDate()+6);return[iso(l),iso(d)]}
function resumen(lista,todas,ini,fin){
 const en=m=>m.fecha>=ini&&m.fecha<=fin;
 const asistencia=lista.map(a=>({a,n:new Set(todas.filter(m=>(m.uid===a.id||compas(m).includes(a.id))&&m.tipo!=='rm'&&en(m)).map(m=>m.fecha)).size})).filter(x=>x.n).sort((x,y)=>y.n-x.n);
 const mejores=new Map();
 for(const m of todas)if(m.tipo==='rm'&&en(m)){const k=m.uid+'|'+m.nombre+'|'+m.fecha;if(!mejores.has(k)||Number(m.valor)>Number(mejores.get(k).valor))mejores.set(k,m)}
 const rms=[...mejores.values()].map(m=>{const antes=todas.filter(x=>x.tipo==='rm'&&x.uid===m.uid&&x.nombre===m.nombre&&x.fecha<m.fecha).map(x=>Number(x.valor));
  return{a:lista.find(a=>a.id===m.uid),m,mejora:antes.length?Number(m.valor)-Math.max(...antes):null}}).filter(x=>x.a).sort((x,y)=>y.m.fecha.localeCompare(x.m.fecha));
 return{asistencia,rms}}
function logros({asistencia,rms}){const out=[];
 if(asistencia.length){const max=asistencia[0].n;out.push(['🏠','Vive en el box',asistencia.filter(x=>x.n===max).map(x=>x.a),max+(max===1?' día':' días')+' esta semana'])}
 const constantes=asistencia.filter(x=>x.n>=4);if(constantes.length)out.push(['🔥','En racha',constantes.map(x=>x.a),'4 días o más'])
 const sube=rms.filter(x=>x.mejora>0).sort((x,y)=>y.mejora-x.mejora)[0];if(sube)out.push(['🚀','El subidón',[sube.a],'+'+sube.mejora+' kg en '+sube.m.nombre])
 return out}
const nombres=l=>l.map(a=>a.nombre).join(', ');
function podio(as){const top=as.slice(0,3),puesto=x=>1+as.filter(y=>y.n>x.n).length;
 return h('div',{className:'podio'},[top[1],top[0],top[2]].filter(Boolean).map(x=>{const p=Math.min(puesto(x),3);
  return h('div',{className:'puesto p'+p},h('div',{className:'corona','aria-hidden':'true'},p===1?'👑':''),foto(x.a),h('b',{},x.a.nombre),h('div',{className:'peldano'},h('span',{},['🥇','🥈','🥉'][p-1]),h('small',{},x.n+(x.n===1?' día':' días'))))}))}
function vTablon(){
 const [ini,fin]=rango(),corta=f=>new Date(f+'T12:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
 const r=resumen(atletasBox(),todas,ini,fin),l=logros(r);
 const mover=k=>()=>{semana+=k;cargarTablon()},vacio=t=>h('div',{className:'nota vacio'},t);
 return [h('div',{className:'tb'},
  h('div',{className:'row'},h('button',{onclick:mover(-1),'aria-label':'Semana anterior'},'‹'),h('h2',{className:'grow rotulo'},semana===0?'¡Esta semana!':corta(ini)+' – '+corta(fin)),h('button',{onclick:mover(1),disabled:semana>=0,'aria-label':'Semana siguiente'},'›')),
  semana===0&&botonAsistencia(),
  h('h3',{className:'rotulo'},'El podio 💪'),r.asistencia.length?podio(r.asistencia):vacio('El podio está vacío… ¿quién estrena la semana? 👀'),
  l.length>0&&h('h3',{className:'rotulo'},'Las medallas'),l.length>0&&h('div',{className:'corcho'},l.map(([ico,t,quienes,det])=>h('div',{className:'nota'},h('div',{className:'ico','aria-hidden':'true'},ico),h('div',{className:'rotulo'},t),h('div',{className:'caras'},quienes.map(foto)),h('b',{},nombres(quienes)),h('div',{},det)))),
  h('h3',{className:'rotulo'},'¡Nuevos RM! 💥'),r.rms.length?r.rms.map(x=>h('div',{className:'grito'},foto(x.a),h('div',{className:'grow'},h('div',{},h('b',{},x.a.nombre),x.mejora>0?' ha reventado su marca: ':' ha apuntado ',h('b',{},x.m.valor+' kg'),' en '+x.m.nombre),h('small',{},bonita(x.m.fecha))),x.mejora>0&&h('span',{className:'pegatina'},'+'+x.mejora+' kg'))):vacio('Las barras están esperando. ¡A por ese RM! 🏋️'),
  r.asistencia.length>0&&h('h3',{className:'rotulo'},'La pandilla'),r.asistencia.map(x=>h('div',{className:'grito'},foto(x.a),h('b',{className:'grow'},x.a.nombre),h('span',{'aria-label':x.n+(x.n===1?' día':' días')},'💪'.repeat(x.n)))))]}
let todas=[];
const atletasBox=()=>atletas.filter(a=>a.aprobado);
async function guardarResultado(w,d){await q(sb.from('marcas').upsert({...d,user_id:yo},{onConflict:'user_id,wod'}))}
const borrarResultado=m=>q(sb.from('marcas').delete().eq('id',m.id));
async function cargarTablon(){await recargar()}
async function datosTablon(){const [ini,fin]=rango();
 const [rm,dias]=await Promise.all([q(sb.from('marcas').select('*').eq('tipo','rm').order('fecha',{ascending:false}).limit(1000)),
  q(sb.from('marcas').select('*').neq('tipo','rm').gte('fecha',ini).lte('fecha',fin).limit(1000))]);
 return [...rm,...dias].map(m=>({...m,uid:m.user_id}))}
function botonAsistencia(){const f=iso(new Date()),mia=todas.find(m=>m.uid===yo&&m.tipo==='asistencia'&&m.fecha===f);
 return h('button',{className:mia?'':'pri',style:'width:100%;margin-bottom:12px',onclick:e=>{e.target.disabled=true;hacer(mia?sb.from('marcas').delete().eq('id',mia.id):sb.from('marcas').insert({tipo:'asistencia',nombre:'Asistencia',valor:'1',fecha:f}))}},mia?'✓ Apuntado hoy (pulsa para quitar)':'Hoy he entrenado')}
/* ---- pesos sugeridos según tu RM ---- */
const MOVS=[['Clean & jerk',/clean\s*(&|and|y|\+)\s*jerk|c\s*&\s*j/i],['Overhead squat',/overhead squat|\bohs\b/i],['Front squat',/front squat/i],['Back squat',/back squat|sentadilla/i],['Deadlift',/deadlift|peso muerto/i],['Strict press',/strict press|press estricto|shoulder press/i],['Push press',/push press/i],['Bench press',/bench press|press (de )?banca/i],['Thruster',/thruster/i],['Snatch',/snatch|arrancada/i],['Clean',/\bclean|cargada/i]];
function porcentajesDelWod(texto){const out=new Map();let mov=null;
 for(const linea of String(texto).split('\n')){const m=MOVS.find(([,re])=>re.test(linea));if(m)mov=m[0];else if(!linea.trim())mov=null;
  for(const g of linea.matchAll(/((?:\d{2,3}\s*%?\s*[-\/–,]\s*)*\d{2,3})\s*%/g))if(mov)for(const n of g[1].match(/\d+/g)){const p=Number(n);if(p>=30&&p<=120)out.set(mov+'|'+p,{mov,p})}}
 return[...out.values()]}
function sugeridos(w){const l=porcentajesDelWod(w.texto);if(!l.length)return false;
 const rm=mov=>Math.max(0,...marcas.filter(x=>x.tipo==='rm'&&x.nombre===mov&&(!x.user_id||x.user_id===yo)).map(x=>Number(x.valor)));
 const faltan=[...new Set(l.filter(x=>!rm(x.mov)).map(x=>x.mov))];
 return h('div',{className:'sugeridos'},h('h3',{},'🏋️ Tus pesos'),
  l.filter(x=>rm(x.mov)).map(x=>{const k=Math.round(rm(x.mov)*x.p/100);return h('div',{className:'sug'},h('div',{},x.mov+' al '+x.p+'%: ',h('b',{},k+' kg')),h('div',{},h('span',{className:'mut'},'Por lado: '),discos(k)))}),
  l.length>faltan.length&&h('div',{className:'row'},[20,15].map(b=>opcion('Barra '+b+' kg',barra===b,()=>{barra=b;try{localStorage.setItem('barra',String(b))}catch(e){}pintar()}))),
  faltan.length>0&&h('p',{className:'mut'},'Apunta tu RM de '+faltan.join(', ')+' en RMs para ver tus kilos.'))}
/* ---- resultados y ranking (separados del calendario) ---- */
let resDia=iso(new Date()),resWod=null,resParte=0,apuntando=null;const formularios=new Map();
const nombreDe=id=>atletas.find(a=>a.id===id)?.nombre||'alguien que ya no está';
const compas=m=>m.equipo||(m.companero?[m.companero]:[]);
const miembros=m=>[m.uid||m.user_id||deQuien(),...compas(m)];
const UNIDAD={'Peso (kg)':'kg','Repeticiones':'reps','Calorías':'cal','Distancia':'m'};
const EQUIPOS={1:'Individual',2:'Parejas',3:'Equipos de 3',4:'Equipos de 4'};
const partesDe=w=>w.partes?.length?w.partes:[{n:'Resultado',t:w.puntua||'',c:false}];
const resDe=m=>m.res||[m.valor?{v:m.valor,num:m.num??null,cap:!!m.cap}:null];
/* lo que devuelve la IA nunca se usa sin revisar */
const limpiarPartes=l=>(Array.isArray(l)?l:[]).slice(0,6).map(x=>({n:String(x?.nombre??x?.n??'').slice(0,40),t:PUNTUA[x?.tipo??x?.t]?(x.tipo??x.t):'',c:!!(x?.cada??x?.c)}));
const limpiarEquipo=n=>[2,3,4].includes(Number(n))?Number(n):1;
function estadoParte(v){const s={a:'',b:'',c:'',cap:!!v?.cap};if(!v||v.v==='Hecho')return s;
 if(v.cap)s.c=String(v.num);else if(v.num==null)s.a=v.v;else if(/^\d+:\d\d$/.test(v.v)){s.a=String(Math.floor(v.num/60));s.b=String(v.num%60)}else if(v.v.includes('+')){s.a=String(Math.floor(v.num/10000));s.b=String(v.num%10000)}else s.a=String(v.num);return s}
function formulario(w){let f=formularios.get(w.id);if(f)return f;
 const m=todas.find(x=>x.tipo==='dia'&&x.wod===w.id&&miembros(x)[0]===yo);
 f={equipo:m?compas(m).length>0:(w.equipo||1)>1,con:new Set(m?compas(m):[]),rx:m?m.rx!==false:true,val:new Map(),pesos:{...(m?.pesos||{})},mio:m};
 if(m)resDe(m).forEach((v,i)=>{if(v?.per)for(const id in v.per)f.val.set(i+'|'+id,estadoParte(v.per[id]));else if(v)f.val.set(i+'|',estadoParte(v))});
 formularios.set(w.id,f);return f}
const estado=(f,k)=>{let s=f.val.get(k);if(!s)f.val.set(k,s={a:'',b:'',c:'',cap:false});return s};
/* undefined: sin rellenar; null: mal escrito */
function leerValor(t,s){if(t==='Sin puntuación')return{v:'Hecho',num:null};
 if(t==='Tiempo'&&s.cap){if(!s.c)return;const c=Number(s.c);return Number.isInteger(c)&&c>0?{v:'CAP · '+c+' reps',num:c,cap:true}:null}
 if(!s.a&&!s.b)return;const a=Number(s.a||0),b=Number(s.b||0),entero=x=>Number.isInteger(x)&&x>=0;
 if(t==='Tiempo')return entero(a)&&entero(b)&&b<60&&a*60+b>0&&a<600?{v:a+':'+String(b).padStart(2,'0'),num:a*60+b}:null;
 if(t==='Rondas + reps')return entero(a)&&entero(b)&&b<10000&&(a||b)?{v:a+' + '+b,num:a*10000+b}:null;
 if(UNIDAD[t])return a>0&&a<1e6?{v:a+' '+UNIDAD[t],num:a}:null;
 return{v:s.a.trim().slice(0,60),num:null}}
const cara=a=>a.foto&&/^data:image\/jpeg/.test(a.foto)?h('img',{className:'av',src:a.foto,alt:''}):h('span',{className:'av'},(a.nombre||'?')[0].toUpperCase());
const opcion=(texto,activa,fn)=>h('button',{type:'button',className:activa?'pri':'','aria-pressed':String(activa),onclick:fn},texto);
function casillas(f,k,t,id){const s=estado(f,k);
 const num=(campo,label)=>{const i=h('input',{id:id+campo,type:'number',inputMode:UNIDAD[t]?'decimal':'numeric',min:0,step:'any',value:s[campo],placeholder:'0',oninput:()=>s[campo]=i.value});return h('label',{className:'grow casilla'},i,label)};
 if(t==='Tiempo')return[h('div',{className:'duo'},opcion('✅ Terminado',!s.cap,()=>{s.cap=false;pintar()}),opcion('⏱️ Time cap',s.cap,()=>{s.cap=true;pintar()})),s.cap?h('div',{className:'row'},num('c','reps completadas')):h('div',{className:'row'},num('a','minutos'),num('b','segundos'))];
 if(t==='Rondas + reps')return h('div',{className:'row'},num('a','rondas'),num('b','reps extra'));
 if(UNIDAD[t])return h('div',{className:'row'},num('a',UNIDAD[t]));
 if(t==='Sin puntuación')return h('p',{className:'mut'},'No se puntúa: se apunta como hecho.');
 const i=h('input',{id:id+'a',maxLength:60,value:s.a,placeholder:'Tu resultado',oninput:()=>s.a=i.value});return i}
function apuntar(w){const f=formulario(w),partes=partesDe(w),tam=w.equipo||1,conPeso=partes.some(p=>p.t==='Peso (kg)');
 const otros=atletasBox().filter(a=>a.id!==yo);
 const gente=()=>[{id:yo,nombre:'Tú'},...(f.equipo?otros.filter(a=>f.con.has(a.id)):[])];
 const porPersona=p=>p.c&&f.equipo;
 const elegir=id=>{if(f.con.has(id))f.con.delete(id);else{if(tam>1&&f.con.size>=tam-1){if(tam===2)f.con.clear();else return avisar('Este WOD es en equipos de '+tam+'.')}f.con.add(id)}avisar('');pintar()};
 const guardarBtn=h('button',{type:'button',className:'pri ancho',onclick:async()=>{if(f.equipo&&!f.con.size)return avisar('Elige a tus compañeros de equipo.');
   let mal=false;const leer=(t,k)=>{const v=leerValor(t,estado(f,k));if(v===null)mal=true;return v||null};
   const res=partes.map((p,i)=>{if(!porPersona(p))return leer(p.t,i+'|');const per={};for(const a of gente()){const v=leer(p.t,i+'|'+a.id);if(v)per[a.id]=v}return Object.keys(per).length?{per}:null});
   if(mal)return avisar('Revisa los números que has escrito.');
   if(!res.some((v,i)=>v&&(partes[i].t!=='Sin puntuación'||partes.length===1)))return avisar('Rellena al menos un resultado.');
   const texto=res.map((v,i)=>v&&((partes.length>1?partes[i].n+': ':'')+(v.per?Object.entries(v.per).map(([id,x])=>nombreDe(id)+' '+x.v).join(', '):v.v))).filter(Boolean).join(' · ').slice(0,400);
   const principal=res.find(v=>v&&!v.per&&v.num!=null);
   guardarBtn.disabled=true;
   try{await guardarResultado(w,{tipo:'dia',nombre:w.titulo,fecha:w.fecha,wod:w.id,puntua:partes[0].t,res,valor:texto,num:principal?.num??null,cap:!!principal?.cap,rx:conPeso?f.rx:true,equipo:f.equipo?[...f.con]:[],pesos:!conPeso||f.rx?{}:Object.fromEntries(gente().map(a=>[a.id,(f.pesos[a.id]||'').trim().slice(0,80)]).filter(x=>x[1]))},f.mio);formularios.delete(w.id);apuntando=null;avisar('Resultado guardado.');irRanking(w.fecha,w.id)}catch(e){guardarBtn.disabled=false;fallo(e)}}},f.mio?'Actualizar mi resultado':'Guardar resultado');
 const ajeno=!f.mio&&todas.find(x=>x.tipo==='dia'&&x.wod===w.id&&compas(x).includes(yo));
 return h('div',{className:'card'},h('h3',{},'Tu resultado'),
  ajeno&&h('p',{},'✅ '+nombreDe(miembros(ajeno)[0])+' ya apuntó el resultado de vuestro equipo.'),
  h('div',{className:'duo'},opcion('🙋 Individual',!f.equipo,()=>{f.equipo=false;pintar()}),opcion('🤝 En equipo',f.equipo,()=>{f.equipo=true;pintar()})),
  f.equipo&&tam>1&&h('p',{className:'mut'},tam===2?'WOD por parejas: elige a tu compañero.':'WOD en equipos de '+tam+': elige a '+(tam-1)+' compañeros.'),
  f.equipo&&(otros.length?h('div',{className:'cajones'},otros.map(a=>h('button',{type:'button',className:'cajon'+(f.con.has(a.id)?' elegido':''),'aria-pressed':String(f.con.has(a.id)),onclick:()=>elegir(a.id)},cara(a),h('span',{},a.nombre)))):h('p',{className:'mut'},'Todavía no hay más personas registradas.')),
  conPeso&&h('div',{className:'duo'},opcion('RX',f.rx,()=>{f.rx=true;pintar()}),opcion('Escalado',!f.rx,()=>{f.rx=false;pintar()})),
  conPeso&&!f.rx&&h('div',{},h('div',{className:'mut'},gente().length>1?'Pesos de cada persona':'Tus pesos'),gente().map(a=>{const i=h('input',{id:'pz'+a.id,maxLength:80,value:f.pesos[a.id]||'',placeholder:'Ej. thruster 30 kg, banda verde',oninput:()=>f.pesos[a.id]=i.value});return h('label',{},a.nombre,i)})),
  partes.map((p,i)=>h('fieldset',{className:'parte'},h('legend',{},p.n||'Parte '+(i+1),p.t?' · '+p.t:''),
    porPersona(p)?gente().map((a,j)=>h('div',{},h('b',{},a.nombre),casillas(f,i+'|'+a.id,p.t,'v'+i+'-'+j))):casillas(f,i+'|',p.t,'v'+i))),
  guardarBtn,
  f.mio&&botonBorrar('Borrar mi resultado',async()=>{await borrarResultado(f.mio);formularios.delete(w.id);await cargarTablon()}))}
function clasificacion(w){const partes=partesDe(w),i=Math.min(resParte,partes.length-1),p=partes[i],conPeso=partes.some(x=>x.t==='Peso (kg)');
 const filas=new Map();
 for(const m of todas.filter(m=>m.tipo==='dia'&&(m.wod?m.wod===w.id:m.fecha===w.fecha&&m.nombre===w.titulo))){const v=resDe(m)[i];if(!v)continue;
  if(v.per)for(const id in v.per)filas.set(id,{ids:[id],v:v.per[id],m});
  else{const ids=miembros(m);filas.set(ids.slice().sort().join('|'),{ids,v,m})}}
 const orden=(x,y)=>(conPeso&&(x.m.rx===false)-(y.m.rx===false))||!!x.v.cap-!!y.v.cap||(x.v.num==null)-(y.v.num==null)||(p.t==='Tiempo'&&!x.v.cap?x.v.num-y.v.num:y.v.num-x.v.num);
 const tabla=(titulo,lista)=>lista.length>0&&[h('h2',{},titulo),lista.sort(orden).map(({ids,v,m},n)=>{const quien=ids.map(id=>atletas.find(a=>a.id===id)).filter(Boolean),puesto=v.num==null?'✓':['🥇','🥈','🥉'][n]||(n+1)+'º';
   return h('div',{className:'card fila'+(ids.includes(yo)?' yo':'')},h('span',{className:'puesto-n'},puesto),h('div',{className:'caras'},quien.map(foto)),h('div',{className:'grow'},h('b',{},ids.map(nombreDe).join(' + ')),conPeso&&h('div',{className:'mut'},m.rx===false?'Escalado':'RX'),conPeso&&m.rx===false&&ids.filter(id=>m.pesos?.[id]).map(id=>h('div',{className:'mut'},(ids.length>1?nombreDe(id)+': ':'')+m.pesos[id]))),h('b',{className:'valor'},v.v))})];
 const todasFilas=[...filas.values()];
 return [partes.length>1&&h('div',{className:'row',style:'margin-bottom:8px'},partes.map((x,n)=>opcion(x.n||'Parte '+(n+1),n===i,()=>{resParte=n;pintar()}))),
  todasFilas.length?[tabla('Individual',todasFilas.filter(x=>x.ids.length===1)),tabla('Equipos',todasFilas.filter(x=>x.ids.length>1))]:h('p',{className:'mut'},'Nadie ha apuntado su resultado todavía. ¡Estrénalo!')]}
const queSePuntua=w=>[(w.equipo||1)>1&&h('p',{},'👥 ',h('b',{},EQUIPOS[w.equipo])),(w.partes?.length||w.puntua)&&h('p',{},'🎯 Se puntúa: ',h('b',{},partesDe(w).map(p=>(w.partes?.length>1?p.n+' ('+(p.t||'libre')+')':p.t||'libre')+(p.c&&w.equipo>1?', cada uno':'')).join(' · ')))];
/* editor: formato y partes puntuables del WOD */
function editorPartes(b){b.partes=b.partes||[];
 const eq=h('select',{id:'eq',onchange:()=>{b.equipo=Number(eq.value);pintar()}},Object.entries(EQUIPOS).map(([k,v])=>h('option',{value:k,selected:(b.equipo||1)===Number(k)},v)));
 return h('div',{},campo('Formato',eq),h('div',{className:'mut'},'Qué se puntúa'),
  b.partes.map((p,i)=>{const n=h('input',{id:'pn'+i,value:p.n,maxLength:40,placeholder:'Nombre: Fuerza, WOD…',oninput:()=>p.n=n.value}),t=h('select',{id:'pt'+i,onchange:()=>p.t=t.value},h('option',{value:''},'Texto libre'),Object.keys(PUNTUA).map(k=>h('option',{value:k,selected:p.t===k},k))),c=h('input',{id:'pc'+i,type:'checkbox',checked:p.c,onchange:()=>p.c=c.checked});
   return h('fieldset',{className:'parte'},h('legend',{},'Parte '+(i+1)),n,t,(b.equipo||1)>1&&h('label',{className:'row'},c,'Cada uno apunta lo suyo'),h('button',{type:'button',onclick:()=>{b.partes.splice(i,1);pintar()}},'Quitar parte'))}),
  b.partes.length<6&&h('button',{type:'button',className:'ancho',style:'margin-bottom:10px',onclick:()=>{b.partes.push({n:'',t:'',c:false});pintar()}},'+ Añadir parte'),
  h('button',{type:'button',className:'ancho',style:'margin-bottom:12px',disabled:!!b.leyendo,onclick:()=>{if(!b.texto.trim())return avisar('Escribe primero el entreno.');procesar(b,'texto')}},'✨ Analizar el texto con IA'))}
function irRanking(fecha,wod){apuntando=null;tab='res';resDia=fecha;resWod=wod;resParte=0;formularios.clear();avisar('');scrollTo(0,0);pintar();cargarTablon()}
function vRanking(){const l=delDia(resDia),w=l.find(x=>x.id===resWod)||l[0];
 const mover=k=>()=>{const d=new Date(resDia+'T12:00');d.setDate(d.getDate()+k);irRanking(iso(d),null)};
 return [h('div',{className:'row'},h('button',{onclick:mover(-1),'aria-label':'Día anterior'},'‹'),h('h2',{className:'grow',style:'text-align:center'},bonita(resDia)),h('button',{onclick:mover(1),disabled:resDia>=iso(new Date()),'aria-label':'Día siguiente'},'›')),
  l.length>1&&h('div',{className:'row',style:'margin-bottom:12px'},l.map(x=>opcion(x.titulo,x.id===w.id,()=>irRanking(resDia,x.id)))),
  !w?h('p',{className:'mut'},'No hay WOD guardado este día.'):[h('div',{className:'card'},cuerpoEntreno(w,true)),clasificacion(w)]]}

/* ---- menú de inicio ---- */
const TESOROS=[['🏋️','Hoy','hoy','#c9272d'],['📅','Calendario','cal','#1f5fbf'],['🏆','Ranking','res','#b36b00'],['💪','RMs','rm','#2c8a4b'],['📣','Tablón','tab','#6b3fa0'],['👥','Box','box','#0e7c86']];
let confirmadoNuevo=false;
function irA(k){tab=k;confirmadoNuevo=false;anadiendo=false;semana=0;if(k==='res'){resDia=iso(new Date());resWod=null;formularios.clear()}borrador=null;apuntando=null;nom=null;visto=null;avisar('');scrollTo(0,0);pintar();recargar()}
const irMenu=()=>{confirmadoNuevo=false;anadiendo=false;borrador=null;apuntando=null;tab='menu';avisar('');pintar();scrollTo(0,0)};
const inicioBtn=()=>h('button',{className:'ini',onclick:irMenu},'⌂ Menú');
function vMenu(){const hoy=entrenos.filter(w=>w.fecha===iso(new Date()));
 const sub={hoy:hoy.length?hoy[0].titulo:'Sube el entreno y apunta tu marca',cal:'Todos los entrenos',res:'Resultados del día',rm:'Tus kilos y discos',tab:'Logros de la semana',box:'Perfiles del box'};
 const abrir=k=>()=>{avisar('');
  irA(k)};
 return [h('h2',{style:'margin:6px 0 12px'},'Hola, '+(atletas.find(a=>a.id===yo)?.nombre||'atleta')),h('div',{className:'menu'},TESOROS.map(([ic,t,k,c])=>h('button',{type:'button',className:'mt',style:'background:'+c,onclick:abrir(k)},h('span',{className:'ic'},ic),h('span',{},h('b',{},t),h('small',{},sub[k])))))]}
const VISTAS={menu:['Menú',vMenu],hoy:['Hoy',vHoy],cal:['Calendario',vCal],res:['Ranking',vRanking],rm:['RMs',vRMs],tab:['Tablón',vTablon],box:['Box',vBox]};
function contenido(){
 if(!configurada)return h('div',{className:'card'},'Falta configurar Supabase en config.js. Sigue los pasos del README.');
 if(!yo)return vAcceso();
 if(!me?.aprobado)return h('div',{className:'card'},h('p',{},'Tu cuenta está pendiente de que el administrador la apruebe.'),h('div',{className:'row'},h('button',{className:'pri',onclick:recargar},'Comprobar de nuevo'),salir()));
 return [tab!=='menu'&&!borrador&&inicioBtn(),borrador?editor():VISTAS[tab][1]()]}
function pintar(){const activo=document.activeElement?.id,y=scrollY;
 const escrito=[...$('vista').querySelectorAll('input[id^="r"],input[id^="a"]')].map(i=>[i.id,i.value]);
 $('vista').replaceChildren(...[contenido()].flat(9).filter(Boolean));
 escrito.forEach(([i,v])=>{if($(i))$(i).value=v});
 if(activo)$(activo)?.focus({preventScroll:true});scrollTo(0,y)}

if(sb){
 sb.auth.onAuthStateChange((_,sesion)=>{const id=sesion?.user.id||null;if(id===yo)return;
  yo=id;me=null;atletas=[];entrenos=[];marcas=[];visto=null;borrador=null;tab='menu';avisar('');
  setTimeout(recargar,0)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!borrador)recargar()});
}
pintar();
