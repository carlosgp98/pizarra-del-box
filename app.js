const $=id=>document.getElementById(id);
function h(tag,a,...kids){const e=document.createElement(tag);for(const k in a||{}){if(k.startsWith('on'))e[k]=a[k];else if(k in e&&k!=='list')e[k]=a[k];else e.setAttribute(k,a[k])}e.append(...kids.flat().filter(x=>x!=null&&x!==false));return e}
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const bonita=s=>new Date(s+'T12:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});

const configurada=!CONFIG.url.includes('TU-PROYECTO');
const sb=configurada?supabase.createClient(CONFIG.url,CONFIG.key):null;
let yo=null,me=null,atletas=[],entrenos=[],marcas=[];
let tab='hoy',dia=iso(new Date()),mes=new Date(),visto=null,borrador=null,nom=null,registro=false;

function avisar(t){const a=$('aviso');a.textContent=t;a.style.display=t?'block':'none';if(t)scrollTo(0,0)}
const fallo=e=>{console.error(e);avisar('No se ha podido completar. Comprueba tu conexión y vuelve a intentarlo.')};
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
    q(sb.from('marcas').select('*').or('user_id.eq.'+(visto||yo)+',companero.eq.'+(visto||yo)))]);
   if(tab==='tab')todas=await datosTablon();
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
async function leerPizarra(file){
 avisar('');let foto;
 try{foto=await reducir(file,1400,230000)}catch(e){return avisar('No puedo abrir esa imagen. Prueba con una foto JPG o PNG.')}
 const b=borrador={fecha:dia,titulo:'',texto:'',foto,leyendo:true};pintar();
 try{const {data,error}=await sb.functions.invoke('leer-pizarra',{body:{imagen:foto.split(',')[1]}});
  if(error)throw error;b.titulo=data.titulo||'';b.texto=data.texto||'';b.puntua=PUNTUA[data.puntua]?data.puntua:'';
  if(!b.texto)avisar('No he encontrado un entreno en la foto. Escríbelo a mano o sube otra.')}
 catch(e){console.error(e);avisar('No se ha podido leer la foto. Puedes escribirlo a mano.')}
 b.leyendo=false;if(borrador===b)pintar()}
const PUNTUA={'Tiempo':'Tu tiempo: 12:34','Rondas + reps':'Rondas y reps: 8 + 5','Repeticiones':'Tus reps: 120','Peso (kg)':'Tu peso: 70 kg','Calorías':'Tus calorías: 85','Distancia':'Tu distancia: 2000 m','Sin puntuación':'Nota opcional: hecho, RX, escalado…'};
function editor(){const b=borrador;
 const pt=h('select',{id:'pt',onchange:()=>b.puntua=pt.value},h('option',{value:''},'Sin indicar'),Object.keys(PUNTUA).map(k=>h('option',{value:k,selected:b.puntua===k},k)));
 const t=h('input',{id:'t',value:b.titulo,placeholder:'Ej. Fuerza + WOD',oninput:()=>b.titulo=t.value}),x=h('textarea',{id:'x',rows:10,value:b.texto,oninput:()=>b.texto=x.value}),f=h('input',{id:'f',type:'date',value:b.fecha,oninput:()=>b.fecha=f.value});
 const ok=h('button',{className:'pri',disabled:b.leyendo,onclick:async()=>{if(!b.fecha||!b.texto.trim())return avisar('Pon la fecha y el entreno antes de guardar.');ok.disabled=true;
  const fila={fecha:b.fecha,titulo:b.titulo.trim()||'Entreno',texto:b.texto,puntua:b.puntua||'',tiene_foto:!!(b.foto||b.teniaFoto)};
  try{const w=await q((b.id?sb.from('entrenos').update(fila).eq('id',b.id):sb.from('entrenos').insert(fila)).select().single());
   b.id=w.id;if(b.foto)await q(sb.from('fotos').upsert({entreno_id:w.id,data:b.foto}));
   dia=b.fecha;mes=new Date(dia+'T12:00');borrador=null;avisar('');await recargar()}catch(e){ok.disabled=false;fallo(e)}}},'Guardar entreno');
 return h('div',{className:'card'},h('h3',{},b.leyendo?'Leyendo la pizarra…':'Revisa el entreno'),b.foto&&h('img',{className:'foto',src:b.foto,alt:'Foto de la pizarra'}),campo('Fecha',f),campo('Título',t),campo('Entreno',x),campo('Se puntúa',pt),h('div',{className:'row'},ok,h('button',{onclick:()=>{borrador=null;avisar('');pintar()}},'Cancelar')))}
const parejas=new Map();
const nombreDe=id=>atletas.find(a=>a.id===id)?.nombre||'alguien que ya no está';
function selectorPareja(w){const s=h('select',{id:'c'+w.id,'aria-label':'Individual o en pareja',onchange:()=>parejas.set(w.id,s.value)},h('option',{value:''},'Individual'),atletasBox().filter(a=>a.id!==yo).map(a=>h('option',{value:a.id,selected:parejas.get(w.id)===a.id},'En pareja con '+a.nombre)));return s}
function tarjeta(w){
 const hueco=h('div'),res=h('input',{id:'r'+w.id,maxLength:60,placeholder:PUNTUA[w.puntua]||'Tu marca: 12:34, 8 rondas, 70 kg…'});
 return h('div',{className:'card'},h('h3',{},w.titulo),h('pre',{},w.texto),w.puntua&&h('p',{},'🎯 Se puntúa: ',h('b',{},w.puntua)),
  w.tiene_foto&&h('button',{onclick:async e=>{e.target.hidden=true;try{const p=await q(sb.from('fotos').select('data').eq('entreno_id',w.id).maybeSingle());if(p&&/^data:image\/jpeg/.test(p.data))hueco.append(h('img',{className:'foto',src:p.data,alt:'Pizarra'}))}catch(err){fallo(err)}}},'Ver foto'),hueco,
  selectorPareja(w),
  h('div',{className:'row'},h('div',{className:'grow'},res),h('button',{className:'pri',onclick:()=>{const con=parejas.get(w.id)||null,v=res.value.trim()||(con?'Hecho':'');if(!v)return;res.value='';parejas.delete(w.id);$('c'+w.id).value='';hacer(sb.from('marcas').insert({tipo:'dia',nombre:w.titulo,valor:v,fecha:w.fecha,companero:con}),'Marca guardada en tu perfil.')}},'Guardar')),
  h('div',{className:'row'},h('button',{onclick:()=>{borrador={id:w.id,fecha:w.fecha,titulo:w.titulo,texto:w.texto,puntua:w.puntua,teniaFoto:w.tiene_foto};pintar();scrollTo(0,0)}},'Editar'),
   me.es_admin&&botonBorrar('Borrar',async()=>{await q(sb.from('entrenos').delete().eq('id',w.id));await recargar()})))}
const delDia=f=>entrenos.filter(w=>w.fecha===f);
function subir(){return h('div',{className:'row',style:'margin-bottom:12px'},archivo('Subir foto de la pizarra',leerPizarra,'pri'),h('button',{onclick:()=>{borrador={fecha:dia,titulo:'',texto:''};pintar()}},'Escribir a mano'))}
function vHoy(){dia=iso(new Date());const l=delDia(dia);
 return [h('h2',{},bonita(dia)),subir(),...(l.length?l.map(tarjeta):[h('p',{className:'mut'},'Aún no hay entreno hoy. Sube la foto de la pizarra.')])]}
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
function listaMarcas(){const rms=marcas.filter(x=>x.tipo==='rm').sort((a,b)=>a.nombre.localeCompare(b.nombre)||b.fecha.localeCompare(a.fecha)),dias=marcas.filter(x=>x.tipo==='dia').sort((a,b)=>b.fecha.localeCompare(a.fecha));
 const quitar=x=>(x.user_id===yo||me.es_admin)&&h('button',{'aria-label':'Borrar marca',onclick:()=>hacer(sb.from('marcas').delete().eq('id',x.id))},'✕');
 return [h('h2',{},'RM'),rms.length?rms.map(r=>{const c=porcentajes(Number(r.valor));c.hidden=!abiertos.has(r.id);return h('div',{className:'card'},h('div',{className:'row'},h('div',{className:'grow'},h('h3',{},r.nombre),h('div',{className:'mut'},bonita(r.fecha))),h('h2',{},r.valor+' kg'),quitar(r)),h('button',{onclick:()=>{c.hidden=!c.hidden;c.hidden?abiertos.delete(r.id):abiertos.add(r.id)}},'Ver porcentajes'),c)}):h('p',{className:'mut'},'Sin RM todavía.'),
  h('h2',{},'Marcas del día'),dias.length?dias.map(d=>h('div',{className:'card row'},h('div',{className:'grow'},h('b',{},d.valor),h('div',{className:'mut'},d.nombre+' · '+bonita(d.fecha)),d.companero&&h('div',{},'🤝 En pareja con '+nombreDe(d.uid&&d.uid!==deQuien()?d.uid:d.user_id&&d.user_id!==deQuien()?d.user_id:d.companero))),quitar(d))):h('p',{className:'mut'},'Guarda tu resultado desde cualquier entreno.')]}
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
  h('h2',{},'Atletas del box'),atletas.filter(a=>a.aprobado).map(a=>h('div',{className:'card row'},foto(a),h('b',{className:'grow'},a.nombre+(a.es_admin?' (admin)':'')),a.id!==yo&&h('button',{onclick:()=>ver(a.id)},me.es_admin?'Gestionar':'Ver marcas')))]}

/* ---- tablón semanal ---- */
let semana=0;
function rango(){const h0=new Date();h0.setHours(12,0,0,0);const l=new Date(h0);l.setDate(h0.getDate()-(h0.getDay()+6)%7+semana*7);const d=new Date(l);d.setDate(l.getDate()+6);return[iso(l),iso(d)]}
function resumen(lista,todas,ini,fin){
 const en=m=>m.fecha>=ini&&m.fecha<=fin;
 const asistencia=lista.map(a=>({a,n:new Set(todas.filter(m=>(m.uid===a.id||m.companero===a.id)&&m.tipo!=='rm'&&en(m)).map(m=>m.fecha)).size})).filter(x=>x.n).sort((x,y)=>y.n-x.n);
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
async function cargarTablon(){await recargar()}
async function datosTablon(){const [ini,fin]=rango();
 const [rm,dias]=await Promise.all([q(sb.from('marcas').select('*').eq('tipo','rm').order('fecha',{ascending:false}).limit(1000)),
  q(sb.from('marcas').select('*').neq('tipo','rm').gte('fecha',ini).lte('fecha',fin).limit(1000))]);
 return [...rm,...dias].map(m=>({...m,uid:m.user_id}))}
function botonAsistencia(){const f=iso(new Date()),mia=todas.find(m=>m.uid===yo&&m.tipo==='asistencia'&&m.fecha===f);
 return h('button',{className:mia?'':'pri',style:'width:100%;margin-bottom:12px',onclick:e=>{e.target.disabled=true;hacer(mia?sb.from('marcas').delete().eq('id',mia.id):sb.from('marcas').insert({tipo:'asistencia',nombre:'Asistencia',valor:'1',fecha:f}))}},mia?'✓ Apuntado hoy (pulsa para quitar)':'Hoy he entrenado')}
const VISTAS={hoy:['Hoy',vHoy],cal:['Calendario',vCal],rm:['Mis marcas',vRMs],tab:['Tablón',vTablon],box:['Box',vBox]};
function contenido(){
 if(!configurada)return h('div',{className:'card'},'Falta configurar Supabase en config.js. Sigue los pasos del README.');
 if(!yo)return vAcceso();
 if(!me?.aprobado)return h('div',{className:'card'},h('p',{},'Tu cuenta está pendiente de que el administrador la apruebe.'),h('div',{className:'row'},h('button',{className:'pri',onclick:recargar},'Comprobar de nuevo'),salir()));
 return borrador?editor():VISTAS[tab][1]()}
function pintar(){const activo=document.activeElement?.id,y=scrollY;
 const escrito=[...$('vista').querySelectorAll('input[id^="r"],input[id^="a"]')].map(i=>[i.id,i.value]);
 $('vista').replaceChildren(...[contenido()].flat(3).filter(Boolean));
 $('nav').replaceChildren(...(me?.aprobado?Object.entries(VISTAS).map(([k,[t]])=>h('button',{'aria-current':k===tab?'page':'false',onclick:()=>{tab=k;semana=0;borrador=null;nom=null;visto=null;avisar('');scrollTo(0,0);pintar();recargar()}},t)):[]));
 escrito.forEach(([i,v])=>{if($(i))$(i).value=v});
 if(activo)$(activo)?.focus({preventScroll:true});scrollTo(0,y)}

if(sb){
 sb.auth.onAuthStateChange((_,sesion)=>{const id=sesion?.user.id||null;if(id===yo)return;
  yo=id;me=null;atletas=[];entrenos=[];marcas=[];visto=null;borrador=null;tab='hoy';avisar('');
  setTimeout(recargar,0)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!borrador)recargar()});
}
pintar();
