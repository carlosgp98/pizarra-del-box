const $=id=>document.getElementById(id);
function h(tag,a,...kids){const e=document.createElement(tag);for(const k in a||{}){if(k.startsWith('on'))e[k]=a[k];else if(k in e&&k!=='list')e[k]=a[k];else e.setAttribute(k,a[k])}e.append(...kids.flat().filter(x=>x!=null&&x!==false));return e}
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const bonita=s=>new Date(s+'T12:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});

const configurada=!CONFIG.url.includes('TU-PROYECTO');
const sb=configurada?supabase.createClient(CONFIG.url,CONFIG.key):null;
/* yo: undefined mientras no se sabe si hay sesión, null sin ella */
let yo,me=null,cargado=false,cargaFallida=false,atletas=[],entrenos=[],marcas=[];
let tab='hoy',dia=iso(new Date()),mes=new Date(),visto=null,borrador=null,nom=null,registro=false;

/* con el panel abierto, los avisos salen junto a su botón de guardar */
let avisoPanel='';
function avisar(t){if(apuntando){avisoPanel=t;if($('p-aviso'))$('p-aviso').textContent=t;return}const a=$('aviso');a.textContent=t;a.style.display=t?'block':'none';if(t)scrollTo(0,0)}
const fallo=e=>{console.error(e);avisar('Algo ha fallado (código: '+(e?.code||e?.status||e?.context?.status||e?.name||'ERR')+'). Comprueba tu conexión y vuelve a intentarlo.')};
/* supabase-js devuelve los errores en vez de lanzarlos */
async function q(consulta){const {data,error}=await consulta;if(error)throw error;return data}
async function hacer(consulta,mensaje){try{await q(consulta);await recargar();avisar(mensaje||'')}catch(e){fallo(e)}}

async function recargar(){
 if(!yo)return pintar();
 try{
  me=await q(sb.from('perfiles').select('*').eq('id',yo).maybeSingle());
  if(!me?.aprobado)cargado=true;
  else{
   [atletas,entrenos,marcas]=await Promise.all([
    q(sb.from('perfiles').select('*').order('nombre')),
    q(sb.from('entrenos').select('*').order('fecha',{ascending:false}).limit(1000)),
    q(sb.from('marcas').select('*').or('user_id.eq.'+(visto||yo)+',equipo.cs.{'+(visto||yo)+'}'))]);
   cargado=true;
   if(tab==='tab'){const l=await datosTablon();if(tab==='tab'){todas=l;resCargado=null}}
   await leerDia();
  }
 }catch(e){if(cargado)fallo(e);else{console.error(e);cargaFallida=true}}
 pintar()}

function reducir(file,max,tope){return new Promise((ok,no)=>{const img=new Image(),url=URL.createObjectURL(file);
 img.onload=()=>{let m=max,c,out,cal=.8;do{const k=Math.min(1,m/Math.max(img.width,img.height));c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);out=c.toDataURL('image/jpeg',cal);m*=.85;cal=Math.max(.5,cal-.08)}while(out.length>tope&&m>60);URL.revokeObjectURL(url);ok(out)};
 img.onerror=()=>no(new Error('imagen'));img.src=url})}
function campo(label,el){return h('label',{},label,el)}
function archivo(texto,fn,cls){const i=h('input',{type:'file',accept:'image/*',hidden:true,onchange:()=>i.files[0]&&fn(i.files[0])});return h('label',{className:'btn '+(cls||''),tabIndex:0,onkeydown:e=>e.key==='Enter'&&i.click()},texto,i)}
function botonBorrar(texto,fn,cls='',seguro='Pulsa otra vez para confirmar'){const b=h('button',{className:cls,onclick:async()=>{if(!b.dataset.s){b.dataset.s=1;b.textContent=seguro;b.removeAttribute('aria-label');return}b.disabled=true;try{await fn()}catch(e){b.disabled=false;fallo(e)}}},texto);return b}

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
  /* lo que se haya escrito mientras leía se conserva, con lo leído debajo */
  const deFoto=modo==='foto';
  if(deFoto){if(!b.titulo.trim())b.titulo=data.titulo||'';b.texto=[b.texto.trimEnd(),data.texto].filter(Boolean).join('\n\n');if(!data.texto)avisar('No he encontrado un entreno en la foto. Escríbelo a mano o sube otra.')}
  if(!deFoto||!b.partes?.length)b.partes=limpiarPartes(data.partes);if(!deFoto||!(b.equipo>1))b.equipo=limpiarEquipo(data.equipo)}
 catch(e){console.error(e);b.error={...(e.info||{codigo:'IA-'+(e?.name||'ERR'),texto:'Algo ha fallado.',reintentable:true}),modo}}
 b.leyendo=false;if(borrador===b)pintar()}
async function leerPizarra(file){
 avisar('');let foto;
 try{foto=await reducir(file,1400,230000)}catch(e){return avisar('No puedo abrir esa imagen. Prueba con una foto JPG o PNG.')}
 const b=borrador={fecha:dia,titulo:'',texto:'',foto,leyendo:true};pintar();procesar(b,'foto')}
const PUNTUA={'Tiempo':'Tu tiempo: 12:34','Rondas + reps':'Rondas y reps: 8 + 5','Repeticiones':'Tus reps: 120','Peso (kg)':'Tu peso: 70 kg','Calorías':'Tus calorías: 85','Distancia':'Tu distancia: 2000 m','Sin puntuación':'Nota opcional: hecho, RX, escalado…'};
function editor(){const b=borrador;
 const t=h('input',{id:'t',maxLength:100,value:b.titulo,placeholder:'Ej. Fuerza + WOD',oninput:()=>b.titulo=t.value}),x=h('textarea',{id:'x',rows:10,value:b.texto,oninput:()=>{b.texto=x.value;verCargas()}}),cg=h('p',{className:'mut'}),verCargas=()=>{const l=cargasDe(b.texto);cg.textContent=l.length?'Pesos RX detectados: '+textoRX(l)+'.':b.texto.trim()?'No veo pesos RX en el texto. Si los hay, escríbelos así: 12 deadlift 80/55 kg.':''},f=h('input',{id:'f',type:'date',value:b.fecha,oninput:()=>b.fecha=f.value});
 const ok=h('button',{id:'gd',className:'pri',disabled:b.leyendo,onclick:async()=>{if(!b.fecha||!b.texto.trim())return avisar('Pon la fecha y el entreno antes de guardar.');
  if(b.texto.length>5000)return avisar('El entreno es demasiado largo: tiene '+b.texto.length+' letras y caben 5000. Acórtalo para guardarlo.');
  if(!b.id&&!b.ok&&!(confirmadoNuevo&&b.fecha===dia)&&delDia(b.fecha).length){b.dup=true;pintar();return scrollTo(0,0)}
  ok.disabled=true;
  const fila={fecha:b.fecha,titulo:b.titulo.trim()||'Entreno',texto:b.texto,partes:limpiarPartes(b.partes),equipo:limpiarEquipo(b.equipo),puntua:limpiarPartes(b.partes)[0]?.t||'',tiene_foto:!!(b.foto||b.teniaFoto)};
  try{if(b.id&&cambianPartes(b.antes||[],partesDe(fila))&&await hayResultados(b.id)){b.bloqueado=true;pintar();return avisar('No se ha guardado. '+PARTES_FIJAS+' Pulsa Cancelar y vuelve a editarlo.')}
   const w=await q((b.id?sb.from('entrenos').update(fila).eq('id',b.id):sb.from('entrenos').insert(fila)).select().single());
   b.id=w.id;if(b.foto)await q(sb.from('fotos').upsert({entreno_id:w.id,data:b.foto}));
   dia=b.fecha;mes=new Date(dia+'T12:00');diaHoy=dia===iso(new Date())?null:dia;confirmadoNuevo=false;borrador=null;formularios.clear();avisar('');await recargar()}catch(e){ok.disabled=false;fallo(e)}}},'Guardar entreno');
 return h('div',{className:'card'},b.error&&!b.leyendo&&h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Algo ha fallado (código: '+b.error.codigo+'). '+b.error.texto),h('div',{className:'row'},b.error.reintentable&&h('button',{type:'button',className:'pri',onclick:()=>procesar(b,b.error.modo)},'Reintentar'),h('button',{type:'button',onclick:()=>{b.error=null;pintar()}},'Escribirlo a mano'))),b.dup&&h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Ya se subió el entreno de '+bonita(b.fecha)+(delDia(b.fecha).some(w=>w.tiene_foto||w.foto)?' (con foto)':'')+': «'+delDia(b.fecha).map(w=>w.titulo).join('», «')+'». ¿Quieres subir otro de todas formas?'),h('div',{className:'row'},h('button',{type:'button',className:'pri',onclick:()=>{b.ok=true;b.dup=false;pintar();$('gd')?.click()}},'Sí, subir de todas formas'),h('button',{type:'button',onclick:()=>{b.dup=false;pintar()}},'No, volver'))),h('h3',{},b.leyendo?'Leyendo la pizarra…':'Revisa el entreno'),b.foto&&h('img',{className:'foto',src:b.foto,alt:'Foto de la pizarra'}),campo('Fecha',f),campo('Título',t),campo('Entreno',x),(verCargas(),cg),editorPartes(b),h('div',{className:'row'},ok,h('button',{onclick:()=>{borrador=null;avisar('');pintar()}},'Cancelar')))}
function tarjeta(w){
 const hueco=h('div');
 const suyos=resCargado===w.fecha?todas.filter(m=>m.tipo==='dia'&&m.wod===w.id):[],propio=suyos.some(m=>m.uid===yo),mio=suyos.find(m=>m.uid===yo)||suyos.find(m=>miembros(m).includes(yo)),n=new Set(suyos.flatMap(miembros)).size;
 return h('article',{className:'entreno'},pizarra(w),hueco,
  mio&&h('div',{className:'card mio'},h('span',{className:'mut'},propio?'Tu resultado':'Lo apuntó '+nombreDe(mio.uid)),h('b',{},conComa(mio.valor)),modoDe(mio,w)&&h('span',{className:'mut'},modoDe(mio,w)+(mio.rx===false&&mio.pesos?.[yo]?': '+mio.pesos[yo]:''))),
  h('button',{className:'enlace',onclick:()=>irRanking(w.fecha,w.id)},h('span',{},'Ranking del día'),h('span',{className:'mut'},(n?n+(n===1?' atleta':' atletas'):'Ver')+' ›')),
  sugeridos(w),
  h('div',{className:'acciones'},
  w.tiene_foto&&h('button',{className:'chico',onclick:async e=>{e.target.hidden=true;try{const p=await q(sb.from('fotos').select('data').eq('entreno_id',w.id).maybeSingle());if(p&&/^data:image\/jpeg/.test(p.data))hueco.append(h('img',{className:'foto',src:p.data,alt:'Pizarra'}))}catch(err){fallo(err)}}},'Ver foto'),
   h('button',{className:'chico',onclick:()=>{borrador={id:w.id,fecha:w.fecha,titulo:w.titulo,texto:w.texto,puntua:w.puntua,equipo:w.equipo||1,partes:w.partes?.length?w.partes.map(x=>({...x})):(w.puntua?[{n:'',t:w.puntua,c:false}]:[]),teniaFoto:w.tiene_foto,antes:partesDe(w)};const b=borrador;pintar();scrollTo(0,0);hayResultados(w.id).then(si=>{if(si){b.bloqueado=true;if(borrador===b)pintar()}}).catch(()=>{})}},'Editar'),
   me.es_admin&&botonBorrar('Borrar',async()=>{await q(sb.from('entrenos').delete().eq('id',w.id));await recargar()},'chico')),
  botonApuntar(w,!propio,propio))}
const delDia=f=>entrenos.filter(w=>w.fecha===f);
function subir(){return h('div',{className:'row',style:'margin-bottom:12px'},archivo('📷 Subir foto de la pizarra',leerPizarra,'pri'),h('button',{onclick:()=>{borrador={fecha:dia,titulo:'',texto:''};pintar()}},'Escribir a mano'))}
let anadiendo=false;
/* Hoy también enseña otros días sin cambiar de sección; null es siempre el día actual */
let diaHoy=null;
async function verDia(s){diaHoy=s===iso(new Date())?null:s;confirmadoNuevo=false;anadiendo=false;avisar('');pintar();try{await leerDia()}catch(e){return fallo(e)}pintar()}
function vHoy(){const hoy=iso(new Date());dia=diaHoy||hoy;const l=delDia(dia),esHoy=dia===hoy;
 const mover=k=>()=>{const d=new Date(dia+'T12:00');d.setDate(d.getDate()+k);verDia(iso(d))};
 const f=new Date(dia+'T12:00'),lunes=new Date(f);lunes.setDate(f.getDate()-(f.getDay()+6)%7);
 return [h('div',{className:'fecha'},h('h2',{},f.toLocaleDateString('es-ES',{weekday:'long'}),h('small',{},f.toLocaleDateString('es-ES',{day:'numeric',month:'long'}))),!esHoy&&h('button',{className:'chico',onclick:()=>verDia(hoy)},'Hoy'),h('button',{id:'dia-ant','aria-label':'Día anterior',onclick:mover(-1)},'‹'),h('button',{id:'dia-sig','aria-label':'Día siguiente',onclick:mover(1)},'›')),
  h('div',{className:'tira'},['L','M','X','J','V','S','D'].map((t,i)=>{const d=new Date(lunes);d.setDate(lunes.getDate()+i);const s=iso(d),hay=delDia(s).length>0,b=h('button',{type:'button',id:'d'+s,className:(hay?'con-wod':'')+(s===hoy?' es-hoy':''),'aria-label':bonita(s)+(hay?', con entreno':''),onclick:()=>{if(s!==dia)verDia(s)}},h('small',{},t),String(d.getDate()),h('i'));if(s===dia)b.setAttribute('aria-current','date');return b})),
  !l.length?h('div',{className:'card vacio-hoy'},h('h3',{},'La pizarra está en blanco'),h('p',{className:'mut'},'Sube la foto del entreno de '+(esHoy?'hoy':'este día')+' o escríbelo a mano.'),subir()):
  confirmadoNuevo?h('div',{className:'card'},h('h3',{style:'margin-bottom:10px'},'Añadir otro entreno'),subir()):
  anadiendo&&h('div',{className:'card',style:'border:2px solid var(--acc)'},h('p',{},'⚠️ Ya se subió el entreno de '+(esHoy?'hoy':'este día')+(l.some(w=>w.tiene_foto||w.foto)?' (con foto)':'')+': «'+l.map(w=>w.titulo).join('», «')+'». ¿Quieres subir otro de todas formas?'),h('div',{className:'row'},h('button',{type:'button',className:'pri',onclick:()=>{confirmadoNuevo=true;anadiendo=false;pintar()}},'Sí, subir de todas formas'),h('button',{type:'button',onclick:()=>{anadiendo=false;pintar()}},'No'))),
  ...l.map(tarjeta),
  l.length>0&&!anadiendo&&!confirmadoNuevo&&h('div',{className:'acciones'},h('button',{className:'chico',onclick:()=>{anadiendo=true;pintar();scrollTo(0,0)}},'Añadir otro entreno'))]}
function vCal(){const y=mes.getFullYear(),m=mes.getMonth(),ini=(new Date(y,m,1).getDay()+6)%7,n=new Date(y,m+1,0).getDate();
 const g=h('div',{className:'cal'},['L','M','X','J','V','S','D'].map(d=>h('b',{},d)),Array.from({length:ini},()=>h('span')),Array.from({length:n},(_,i)=>{const f=iso(new Date(y,m,i+1)),c=delDia(f).length;return h('button',{className:(c?'has ':'')+(f===dia?'sel':''),'aria-label':bonita(f)+(c?', con entreno':''),onclick:async()=>{dia=f;pintar();try{await leerDia()}catch(e){return fallo(e)}pintar()}},String(i+1))}));
 const mover=k=>()=>{mes=new Date(y,m+k,1);pintar()};
 return [h('div',{className:'row'},h('button',{onclick:mover(-1),'aria-label':'Mes anterior'},'‹'),h('h2',{className:'grow',style:'text-align:center'},mes.toLocaleDateString('es-ES',{month:'long',year:'numeric'})),h('button',{onclick:mover(1),'aria-label':'Mes siguiente'},'›')),h('div',{className:'card'},g),h('h2',{},bonita(dia)),...(delDia(dia).length?delDia(dia).map(tarjeta):[h('p',{className:'mut'},'Sin entreno guardado este día.')]),subir()]}

/* ---- marcas ---- */
let barra=20;try{if(localStorage.getItem('barra')==='15')barra=15}catch(e){}
/* kilos, color, color del número, ancho y alto en el dibujo */
const DISCOS=[[20,'#1f5fbf','#fff',22,84],[15,'#f2c200','#17191c',20,76],[10,'#2c8a4b','#fff',18,68],[5,'#111','#fff',16,56],[2.5,'#666','#fff',15,46],[1,'#a8e6a1','#17191c',14,38],[.5,'#fff','#17191c',14,32]];
/* la barra vista de frente: el disco más pesado va junto al tope y los dos lados son iguales */
function dibujoBarra(kg,compacta){let l=(kg-barra)/2;if(l<0)return h('span',{className:'mut'},'Menos que la barra de '+barra+' kg');
 const lado=[];for(const d of DISCOS)while(l>=d[0]){lado.push(d);l-=d[0]}
 const e=compacta?.8:1,ancho=lado.reduce((s,d)=>s+d[3]*e+1.5,0),manga=Math.max(compacta?44:78,ancho+12),centro=compacta?34:110,W=2*(manga+5)+centro,H=88*e+4,cy=H/2,n=v=>String(v).replace('.',',');
 let s=`<rect class="eje" x="${manga}" y="${cy-2.5}" width="${centro+10}" height="5"/><rect class="manga" x="1" y="${cy-4.5}" width="${manga}" height="9" rx="2"/><rect class="manga" x="${W-manga-1}" y="${cy-4.5}" width="${manga}" height="9" rx="2"/><rect class="tope" x="${manga}" y="${cy-9}" width="5" height="18" rx="1.5"/><rect class="tope" x="${W-manga-5}" y="${cy-9}" width="5" height="18" rx="1.5"/>`;
 let x=1;for(const[p,fondo,letra,a,al]of lado){const w=a*e,alto=al*e;for(const izq of[W-manga+x-1,manga-x-w+1]){const cx=izq+w/2;s+=`<rect class="plato" x="${izq}" y="${cy-alto/2}" width="${w}" height="${alto}" rx="3" fill="${fondo}"/><text x="${cx}" y="${cy}" fill="${letra}" font-size="${p%1?11*e+1:14*e+1}" text-anchor="middle" dominant-baseline="central"${p%1?` transform="rotate(-90 ${cx} ${cy})"`:''}>${n(p)}</text>`}x+=w+1.5}
 return h('div',{className:'barra',role:'img','aria-label':lado.length?'Barra de '+barra+' kg con '+lado.map(d=>n(d[0])).join(' + ')+' por lado':'Solo la barra de '+barra+' kg',innerHTML:`<svg viewBox="0 0 ${W} ${H}" width="${W}">${s}</svg>`})}
/* un peso, igual en el entreno y en Mis RM: porcentaje y kilos al mismo tamaño y debajo la barra que los suma */
const filaPeso=(p,k,compacta)=>h('div',{className:'peso'},h('b',{},p+' %'),h('b',{},k+' kg'),dibujoBarra(k,compacta));
const elegirBarra=()=>h('div',{className:'row'},[20,15].map(b=>opcion('Barra '+b,barra===b,()=>{barra=b;try{localStorage.setItem('barra',String(b))}catch(e){}pintar()})));
const porcentajes=rm=>h('div',{className:'pizarra pesos',hidden:true},elegirBarra(),[95,90,85,80,75,70,65,60,55,50].map(p=>filaPeso(p,Math.round(rm*p/100),true)));
const enKg=v=>Number(v).toLocaleString('es-ES')+' kg';
const conComa=v=>String(v??'').replace(/(\d)\.(\d)/g,'$1,$2');
const abiertos=new Set();
const deQuien=()=>visto||yo;
function listaMarcas(){const rms=marcas.filter(x=>x.tipo==='rm').sort((a,b)=>a.nombre.localeCompare(b.nombre)||b.fecha.localeCompare(a.fecha));
 const quitar=x=>(x.user_id===yo||me.es_admin)&&(()=>{const b=botonBorrar('✕',async()=>{await q(sb.from('marcas').delete().eq('id',x.id));await recargar()},'','¿Borrar?');b.setAttribute('aria-label','Borrar marca');return b})();
 const porMov=new Map();for(const r of rms)porMov.set(r.nombre,[...(porMov.get(r.nombre)||[]),r]);
 const alternar=(k,t)=>{const b=h('button',{type:'button',id:'v-'+k,className:'chico',onclick:()=>{abiertos.has(k)?abiertos.delete(k):abiertos.add(k);pintar()}},t);b.setAttribute('aria-expanded',String(abiertos.has(k)));return b};
 return [visto&&h('h2',{},'RM'),rms.length?[...porMov].map(([nombre,l])=>{const mejor=l.reduce((a,b)=>Number(b.valor)>Number(a.valor)?b:a),c=porcentajes(Number(mejor.valor)),kp='p|'+nombre,kh='h|'+nombre;c.hidden=!abiertos.has(kp);
  const km='m|'+nombre,abierta=abiertos.has(km),cab=alternar(km,'');cab.className='desplegar';cab.append(h('span',{className:'grow'},h('b',{className:'mov'},nombre),h('span',{className:'mut'},'Mejor marca, '+conAno(mejor.fecha))),h('b',{className:'kilos'},enKg(mejor.valor)),h('span',{className:'flecha','aria-hidden':'true'}));
  return h('div',{className:'card marca'},cab,abierta&&h('div',{className:'detalle'},
   grafica(nombre,l),
   h('div',{className:'row'},alternar(kp,'Porcentajes'),alternar(kh,'Historial ('+l.length+')')),c,
   abiertos.has(kh)&&h('ul',{className:'historial'},l.map(r=>h('li',{},h('span',{className:'grow'},conAno(r.fecha)),h('b',{},enKg(r.valor)),quitar(r))))))}):h('p',{className:'mut'},visto?'Sin RM todavía.':'Todavía no tienes marcas. Añade la primera y verás aquí tus pesos y tu progreso.')]}
const conAno=f=>new Date(f+'T12:00').toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'});
/* progreso de un movimiento: la mejor marca de cada día, con el tiempo a escala. El historial es su versión en texto */
function grafica(nombre,l){const dias=new Map();for(const r of l)dias.set(r.fecha,Math.max(Number(r.valor),dias.get(r.fecha)||0));
 const p=[...dias].map(([f,v])=>({f,v,t:new Date(f+'T12:00').getTime()})).sort((a,b)=>a.t-b.t);
 if(p.length<2)return !visto&&h('p',{className:'mut'},'Apunta otra marca, aunque sea antigua, para ver tu progreso.');
 const W=320,H=150,izq=38,der=16,arr=22,aba=24,vs=p.map(x=>x.v),min=Math.min(...vs),max=Math.max(...vs),paso=[1,2,2.5,5,10,20,25,50,100].find(s=>Math.ceil(max/s)-Math.floor(min/s)<=3)||200;
 let y0=Math.floor(min/paso)*paso,y1=Math.ceil(max/paso)*paso;if(y0===y1){y0-=paso;y1+=paso}
 const x=t=>izq+(t-p[0].t)/(p.at(-1).t-p[0].t)*(W-izq-der),y=v=>arr+(y1-v)/(y1-y0)*(H-arr-aba),n=v=>v.toLocaleString('es-ES'),fin=p.at(-1),dif=fin.v-p[0].v;
 let s='';for(let v=y0;v<=y1+1e-9;v+=paso)s+=`<line class="rej" x1="${izq}" x2="${W-der}" y1="${y(v)}" y2="${y(v)}"/><text x="${izq-7}" y="${y(v)+4}" text-anchor="end">${n(v)}</text>`;
 s+=`<text x="${izq}" y="${H-5}">${conAno(p[0].f)}</text><text x="${W-der}" y="${H-5}" text-anchor="end">${conAno(fin.f)}</text><line class="guia" y1="${arr}" y2="${H-aba}" x1="0" x2="0" visibility="hidden"/><polyline points="${p.map(q=>x(q.t)+','+y(q.v)).join(' ')}"/>`+p.map(q=>`<circle cx="${x(q.t)}" cy="${y(q.v)}" r="5"/>`).join('');
 const resumen=(dif>0?'+'+enKg(dif):dif<0?'−'+enKg(-dif):'Sin cambios')+' desde '+conAno(p[0].f),lectura=h('p',{className:'lectura'},resumen);
 const caja=h('div',{className:'grafica',role:'img','aria-label':'Progreso en '+nombre+': de '+enKg(p[0].v)+' a '+enKg(fin.v)+'. '+resumen,innerHTML:`<svg viewBox="0 0 ${W} ${H}">${s}</svg>`});
 const elegir=e=>{const r=caja.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W;let i=0;p.forEach((q,j)=>{if(Math.abs(x(q.t)-px)<Math.abs(x(p[i].t)-px))i=j});
  lectura.textContent=conAno(p[i].f)+': '+enKg(p[i].v);const g=caja.querySelector('.guia');g.setAttribute('x1',x(p[i].t));g.setAttribute('x2',x(p[i].t));g.setAttribute('visibility','visible');caja.querySelectorAll('circle').forEach((c,j)=>c.setAttribute('r',j===i?7:5))};
 caja.onpointermove=elegir;caja.onpointerdown=elegir;
 caja.onpointerleave=e=>{if(e.pointerType!=='mouse')return;lectura.textContent=resumen;caja.querySelector('.guia').setAttribute('visibility','hidden');caja.querySelectorAll('circle').forEach(c=>c.setAttribute('r',5))};
 return h('div',{},lectura,caja)}
let nRM='Back squat',vRM='',fRM='',anadeRM=false;
function vRMs(){const s=h('select',{id:'mv',onchange:()=>nRM=s.value},['Back squat','Front squat','Overhead squat','Deadlift','Clean','Clean & jerk','Snatch','Strict press','Push press','Bench press','Thruster'].map(m=>h('option',{value:m,selected:m===nRM},m)));
 const k=h('input',{id:'kg',type:'number',min:1,step:'0.5',inputMode:'decimal',value:vRM,oninput:()=>vRM=k.value});
 const hoy=iso(new Date()),f=h('input',{id:'kf',type:'date',max:hoy,value:fRM||hoy,oninput:()=>fRM=f.value});
 const alta=h('button',{type:'button',id:'rm-alta',className:anadeRM?'':'pri',onclick:()=>{anadeRM=!anadeRM;avisar('');pintar();if(anadeRM)$('mv')?.focus()}},anadeRM?'Cancelar':'Añadir marca');alta.setAttribute('aria-expanded',String(anadeRM));
 return [h('div',{className:'row titulo'},h('h2',{className:'grow'},'Mis marcas'),alta),anadeRM&&h('div',{className:'card'},h('h3',{},'Nueva marca'),campo('Movimiento',s),h('div',{className:'duo'},campo('Peso en kg',k),campo('Fecha',f)),h('button',{className:'pri ancho',onclick:async ev=>{const v=Number(vRM),d=f.value,b=ev.currentTarget;if(!(v>0&&v<600))return avisar('Escribe un peso en kg.');if(!d||d>hoy)return avisar('Pon una fecha que no sea futura.');b.disabled=true;try{await q(sb.from('marcas').insert({tipo:'rm',nombre:nRM,valor:String(v),fecha:d}));vRM='';fRM='';anadeRM=false;await recargar();avisar('Marca guardada.')}catch(e){b.disabled=false;fallo(e)}}},'Guardar marca')),...listaMarcas()]}

/* ---- box y administración ---- */
/* por caracteres completos: un emoji ocupa dos posiciones */
const inicial=a=>([...(a.nombre||'').trim()][0]||'?').toUpperCase();
const foto=a=>a.foto&&/^data:image\/jpeg/.test(a.foto)?h('button',{type:'button',className:'ver-foto','aria-label':'Ampliar la foto de '+a.nombre,onclick:()=>ampliar(a)},h('img',{className:'av',src:a.foto,alt:''})):h('div',{className:'av'},inicial(a));
function ampliar(a){const d=h('dialog',{className:'grande','aria-label':'Foto de '+a.nombre,onclick:()=>d.close(),onclose:()=>d.remove()},h('img',{src:a.foto,alt:'Foto de '+a.nombre}),h('b',{},a.nombre),h('button',{type:'button'},'Cerrar'));document.body.append(d);d.showModal()}
const cambiar=(id,cambios,msg)=>hacer(sb.from('perfiles').update(cambios).eq('id',id),msg);
const ver=id=>{visto=id;marcas=[];recargar()};
function gestion(a){const n=h('input',{id:'r-adm',value:a.nombre,maxLength:30});
 return h('div',{className:'card'},h('h3',{},'Administrar usuario'),campo('Nombre',n),h('div',{className:'row'},
  h('button',{onclick:()=>cambiar(a.id,{nombre:n.value.trim()||'Atleta'},'Nombre actualizado.')},'Cambiar nombre'),
  a.foto&&h('button',{onclick:()=>cambiar(a.id,{foto:''})},'Quitar foto'),
  botonBorrar('Eliminar usuario',async()=>{await q(sb.rpc('eliminar_usuario',{objetivo:a.id}));visto=null;await recargar();avisar('Usuario eliminado.')})))}
let yoSec='rm';
const pendientesDe=()=>me?.es_admin?atletas.filter(a=>!a.aprobado):[];
function irYo(s){yoSec=s;avisar('');if(visto){visto=null;marcas=[];recargar()}pintar();scrollTo(0,0)}
function vYo(){const p=pendientesDe().length;
 return [h('div',{className:'tres'},[['rm','Mis RM'],['perfil','Perfil'],['box','Atletas'+(p?' ('+p+')':'')]].map(([k,t])=>opcion(t,yoSec===k,()=>irYo(k),'yo-'+k))),{rm:vRMs,perfil:vPerfil,box:vBox}[yoSec]()]}
function vPerfil(){
 const n=h('input',{id:'nom',value:nom??me.nombre,maxLength:30,oninput:()=>nom=n.value});
 return h('div',{className:'card'},h('h3',{},'Mi perfil'),h('div',{className:'row'},foto(me),archivo('Cambiar foto',async f=>{try{cambiar(yo,{foto:await reducir(f,480,38000)},'Foto actualizada.')}catch(e){avisar('No puedo abrir esa imagen.')}})),campo('Nombre o apodo',n),h('div',{className:'row'},h('button',{className:'pri',onclick:()=>{const v=(nom??me.nombre).trim()||'Atleta';nom=null;cambiar(yo,{nombre:v},'Perfil guardado.')}},'Guardar perfil'),salir()))}
function vBox(){
 if(visto){const a=atletas.find(x=>x.id===visto);if(a)return [h('button',{onclick:()=>ver(null)},'‹ Volver'),h('h2',{},a.nombre),me.es_admin&&gestion(a),...listaMarcas()]}
 const pendientes=pendientesDe();
 return [pendientes.length>0&&[h('h2',{},'Pendientes de aprobar'),pendientes.map(a=>h('div',{className:'card row'},h('b',{className:'grow'},a.nombre),h('button',{className:'pri',onclick:()=>cambiar(a.id,{aprobado:true},a.nombre+' ya puede entrar.')},'Aprobar'),botonBorrar('Rechazar',async()=>{await q(sb.rpc('eliminar_usuario',{objetivo:a.id}));await recargar()})))],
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
 const sube=rms.filter(x=>x.mejora>0).sort((x,y)=>y.mejora-x.mejora)[0];if(sube)out.push(['🚀','El subidón',[sube.a],'+'+enKg(sube.mejora)+' en '+sube.m.nombre])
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
  h('h3',{className:'rotulo'},'¡Nuevos RM! 💥'),r.rms.length?r.rms.map(x=>h('div',{className:'grito'},foto(x.a),h('div',{className:'grow'},h('div',{},h('b',{},x.a.nombre),x.mejora>0?' ha reventado su marca: ':' ha apuntado ',h('b',{},enKg(x.m.valor)),' en '+x.m.nombre),h('small',{},bonita(x.m.fecha))),x.mejora>0&&h('span',{className:'pegatina'},'+'+enKg(x.mejora)))):vacio('Las barras están esperando. ¡A por ese RM! 🏋️'),
  r.asistencia.length>0&&h('h3',{className:'rotulo'},'La pandilla'),r.asistencia.map(x=>h('div',{className:'grito'},foto(x.a),h('b',{className:'grow'},x.a.nombre),h('span',{'aria-label':x.n+(x.n===1?' día':' días')},'💪'.repeat(x.n)))))]}
let todas=[];
const atletasBox=()=>atletas.filter(a=>a.aprobado);
async function guardarResultado(w,d){await q(sb.from('marcas').upsert({...d,user_id:yo},{onConflict:'user_id,wod'}))}
const borrarResultado=m=>q(sb.from('marcas').delete().eq('id',m.id));
async function cargarTablon(){await recargar()}
async function datosTablon(){const [ini,fin]=rango();
 const [rm,dias]=await Promise.all([q(sb.from('marcas').select('*').eq('tipo','rm').order('fecha',{ascending:false}).limit(1000)),
  q(enFechas(sb.from('marcas').select('*').neq('tipo','rm'),ini,fin).limit(1000))]);
 return [...rm,...dias].map(conSuFecha)}
function botonAsistencia(){const f=iso(new Date()),mia=todas.find(m=>m.uid===yo&&m.tipo==='asistencia'&&m.fecha===f);
 return h('button',{className:mia?'':'pri',style:'width:100%;margin-bottom:12px',onclick:e=>{e.target.disabled=true;hacer(mia?sb.from('marcas').delete().eq('id',mia.id):sb.from('marcas').insert({tipo:'asistencia',nombre:'Asistencia',valor:'1',fecha:f}))}},mia?'✓ Apuntado hoy (pulsa para quitar)':'Hoy he entrenado')}
/* ---- pesos sugeridos según tu RM ---- */
const MOVS=[['Clean & jerk',/clean\s*(&|and|y|\+)\s*jerk|c\s*&\s*j/i],['Overhead squat',/overhead squat|\bohs\b|sentadilla\s+(de\s+)?(overhead|arrancada)/i],['Front squat',/front squat|sentadilla\s+(frontal|delantera)/i],['Back squat',/back squat|sentadilla/i],['Deadlift',/deadlift|peso muerto/i],['Strict press',/strict press|press estricto|press militar|shoulder press/i],['Push press',/push press/i],['Bench press',/bench press|press (de )?banca/i],['Thruster',/thruster/i],['Snatch',/snatch|arrancada/i],['Clean',/\bclean|cargada/i]];
/* variantes que contienen el nombre de otro movimiento pero no se calculan con su RM */
const SIN_RM=/\bpull\b|tir[oó]n|balance|ruman[oa]|romanian|\brdl\b|sumo|d[eé]ficit|\bgrip\b|clean deadlift|(push|split|power|squat)\s*jerk|b[uú]lgar|goblet|pistol|(sentadilla|squat)s?\s+(con\s+)?salto|inclinad|incline/i;
/* palabras que acompañan a un porcentaje sin nombrar otro ejercicio */
const RELLENO=new Set('a al de del el la los las en con y o x por cada lado hasta luego después then to of the at every on off build up rm reps rep repeticiones serie series set sets ronda rondas round rounds min mins minuto minutos seg s sec descanso rest tempo pausa emom fuerza strength trabajo peso kg semana heavy pesado single singles doble dobles triple triples e mom'.split(' '));
/* el movimiento de una línea: undefined si no nombra ninguno y sigue valiendo el anterior; null si es otro del que no hay RM */
function movDe(linea){const m=MOVS.find(([,re])=>re.test(linea));
 if(m){const resto=linea.replace(new RegExp(m[1].source,'gi'),' ');return SIN_RM.test(linea)||MOVS.some(([n,re])=>n!==m[0]&&re.test(resto))?null:m[0]}
 return(linea.toLowerCase().match(/\p{L}+/gu)||[]).every(p=>RELLENO.has(p))?undefined:null}
function porcentajesDelWod(texto){const out=new Map();let mov=null;
 for(const linea of String(texto).split('\n')){const m=linea.trim()?movDe(linea):null;if(m!==undefined)mov=m;
  for(const g of linea.matchAll(/((?:\d{2,3}\s*%?\s*[-\/–,]\s*)*\d{2,3})\s*%/g))if(mov)for(const n of g[1].match(/\d+/g)){const p=Number(n);if(p>=30&&p<=120)out.set(mov+'|'+p,{mov,p})}}
 return[...out.values()]}
function sugeridos(w){const l=porcentajesDelWod(w.texto);if(!l.length)return false;
 const rm=mov=>Math.max(0,...marcas.filter(x=>x.tipo==='rm'&&x.nombre===mov&&(!x.user_id||x.user_id===yo)).map(x=>Number(x.valor)));
 const faltan=[...new Set(l.filter(x=>!rm(x.mov)).map(x=>x.mov))];
 const movs=[...new Set(l.map(x=>x.mov))].filter(rm);
 return h('div',{className:'pizarra pesos'},h('div',{className:'row'},h('h3',{className:'grow'},'Tus pesos'),movs.length>0&&elegirBarra()),
  movs.map(mov=>h('section',{},h('h4',{},mov),h('p',{},'Tu RM: '+enKg(rm(mov))),l.filter(x=>x.mov===mov).map(x=>filaPeso(x.p,Math.round(rm(mov)*x.p/100))))),
  faltan.length>0&&h('p',{className:'falta'},'Apunta tu RM de '+faltan.join(', ')+' en Yo › Mis RM para ver tus kilos.'))}
/* ---- RX y escalado ---- */
/* pesos prescritos en el texto: «12 deadlift 80/55 kg», «thrusters (43/30)», «clean @ 60 kg» */
const NUM='\\d+(?:[.,]\\d+)?',CARGA=new RegExp(`\\(?@?\\s*(${NUM}(?:\\s*(?:kg|lb)s?)?(?:\\s*[/-]\\s*${NUM})?)\\s*(kg|lb)s?\\b\\)?|\\((${NUM}\\s*/\\s*${NUM})\\)|@\\s*(${NUM}(?:\\s*/\\s*${NUM})?)(?![\\d.,]*\\s*[%/-])`,'gi');
/* «cal row (15/12)» o «box jumps (60/50)»: sin unidad, no son kilos */
const NO_KILOS=/\bcals?\b|calor[ií]a|\bbike\b|\bbici|\bski\b|\berg\b|\brun\b|box jump|salto/i,REMO=/\brow\b|\bremo\b/i,REMO_PESO=/bent|pendlay|barra|barbell|\bdb\b|\bkb\b|mancuerna|renegade/i;
const esCarga=(linea,m)=>{if(m[2])return true;const t=linea.slice(0,m.index).split(/[+,;]/).pop()+' '+linea.slice(m.index+m[0].length).split(/[+,;]/)[0];return !NO_KILOS.test(t)&&(!REMO.test(t)||REMO_PESO.test(t))};
function cargaDe(linea){const m=[...linea.matchAll(CARGA)].find(x=>esCarga(linea,x));if(!m)return null;const u=(m[2]||'kg').toLowerCase(),rx=(m[1]||m[3]||m[4]).replace(/\s*(kg|lb)s?/gi,'').replace(/\s+/g,'')+' '+u;
 const nombre=(linea.slice(0,m.index)+' '+linea.slice(m.index+m[0].length)).replace(/^[\s•*-]*\d+(?:\s*[-–x×+]\s*\d+)*\s*(?:reps?\b|[x×]\s)?/i,'').replace(/[,;:()]/g,' ').replace(/\s+/g,' ').trim().replace(/\s+(a|con|de|@)$/i,'').slice(0,40)||'peso';
 return{nombre,rx,u,ini:m.index,fin:m.index+m[0].length}}
function cargasDe(texto){const out=new Map();for(const l of String(texto||'').split('\n')){const c=cargaDe(l);if(c&&!out.has(c.nombre))out.set(c.nombre,c)}return[...out.values()].slice(0,8)}
const textoRX=l=>l.map(c=>c.nombre+' '+c.rx).join(', ');
/* lo que usó cada persona se guarda como texto legible: «deadlift 60 kg, wall balls 6 kg, banda verde» */
function leerPesos(texto,cargas){const v={},otros=[];for(const t of String(texto||'').split(', ')){const i=cargas.findIndex(c=>t.startsWith(c.nombre+' ')&&/^\d+(,\d+)? (kg|lb)$/.test(t.slice(c.nombre.length+1)));if(i>=0)v[i]=parseFloat(t.slice(cargas[i].nombre.length+1).replace(',','.'));else if(t)otros.push(t)}return{v,otros:otros.join(', ')}}
const escribirPesos=(p,cargas)=>[...cargas.map((c,i)=>Number(p?.v[i])>0&&c.nombre+' '+String(Number(p.v[i])).replace('.',',')+' '+c.u),(p?.otros||'').trim()].filter(Boolean).join(', ').slice(0,300);
/* antes solo se preguntaba en los WOD con kilos: en los demás, un RX antiguo no dice nada */
const modoDe=(m,w)=>m.rx===false?'Escalado':m.pesos?.modo==='RX'||partesDe(w).some(p=>p.t==='Peso (kg)')?'RX':'';
/* ---- resultados y ranking (separados del calendario) ---- */
let resFiltro='';
let resDia=iso(new Date()),resWod=null,resParte=0,resCargado=null,entrenoAbierto=false,apuntando=null,panelListo=false;const formularios=new Map();
/* un resultado vale para el día de su entreno, aunque a este le hayan cambiado la fecha después */
const enFechas=(consulta,ini,fin)=>{const ids=entrenos.filter(w=>w.fecha>=ini&&w.fecha<=fin).map(w=>w.id),rango='and(fecha.gte.'+ini+',fecha.lte.'+fin+')';return consulta.or(ids.length?rango+',wod.in.('+ids.join(',')+')':rango)};
const conSuFecha=m=>({...m,uid:m.user_id,fecha:entrenos.find(w=>w.id===m.wod)?.fecha||m.fecha});
const resultadosDe=async f=>(await q(enFechas(sb.from('marcas').select('*').neq('tipo','rm'),f,f))).map(conSuFecha).filter(m=>m.fecha===f);
/* resultados del día que se está mirando */
const diaVista=()=>tab==='res'?resDia:tab==='cal'?dia:tab==='hoy'?diaHoy||iso(new Date()):null;
async function leerDia(){const d=diaVista();if(!d)return;const l=await resultadosDe(d);if(d===diaVista()){todas=l;resCargado=d}}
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
 f={equipo:m?compas(m).length>0:(w.equipo||1)>1,con:new Set(m?compas(m):[]),rx:m?m.rx!==false:true,val:new Map(),pesos:{},mio:m};
 if(m)for(const id of miembros(m))f.pesos[id]=leerPesos(m.pesos?.[id],cargasDe(w.texto));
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
const cara=a=>a.foto&&/^data:image\/jpeg/.test(a.foto)?h('img',{className:'av',src:a.foto,alt:''}):h('span',{className:'av'},inicial(a));
const opcion=(texto,activa,fn,id='')=>h('button',{type:'button',id,className:activa?'elegida':'','aria-pressed':String(activa),onclick:fn},texto);
function casillas(f,k,t,id){const s=estado(f,k);
 const num=(campo,label)=>{const i=h('input',{id:id+campo,type:'number',inputMode:UNIDAD[t]?'decimal':'numeric',min:0,step:'any',value:s[campo],placeholder:'–',oninput:()=>s[campo]=i.value});return h('label',{className:'grow casilla'},i,label)};
 if(t==='Tiempo')return[h('div',{className:'duo'},opcion('Terminado',!s.cap,()=>{s.cap=false;pintar()},id+'-fin'),opcion('Time cap',s.cap,()=>{s.cap=true;pintar()},id+'-cap')),s.cap?h('div',{className:'row'},num('c','reps completadas')):h('div',{className:'row'},num('a','minutos'),num('b','segundos'))];
 if(t==='Rondas + reps')return h('div',{className:'row'},num('a','rondas'),num('b','reps extra'));
 if(UNIDAD[t])return h('div',{className:'row'},num('a',UNIDAD[t]));
 if(t==='Sin puntuación')return h('p',{className:'mut'},'No se puntúa: se apunta como hecho.');
 const i=h('input',{id:id+'a',maxLength:60,value:s.a,placeholder:'Tu resultado',oninput:()=>s.a=i.value});return i}
/* panel de resultado: carga antes lo que ya hubiera apuntado; al cerrarlo se conserva lo escrito */
const botonApuntar=(w,principal,mio)=>!mio&&w.fecha>iso(new Date())?h('p',{className:'mut',style:'text-align:center'},'Podrás apuntar tu resultado cuando llegue el día.'):h('button',{type:'button',id:'bt'+w.id,className:principal?'pri ancho'+(tab==='hoy'?' fijo':''):'ancho',style:'margin-bottom:8px',onclick:()=>abrirPanel(w)},mio?'Editar mi resultado':'Apuntar mi resultado');
async function abrirPanel(w){avisar('');apuntando=w.id;avisoPanel='';panelListo=formularios.has(w.id);pintar();
 if(panelListo)return;
 try{const l=await resultadosDe(w.fecha);if(apuntando!==w.id)return;todas=l;resCargado=w.fecha;panelListo=true}
 catch(e){if(apuntando!==w.id)return;apuntando=null;fallo(e)}
 pintar()}
function cerrarPanel(){const id=apuntando;apuntando=null;avisoPanel='';pintar();$('bt'+id)?.focus({preventScroll:true})}
function pintarPanel(){const d=$('panel'),w=me?.aprobado&&apuntando&&entrenos.find(x=>x.id===apuntando);
 if(!w){apuntando=null;if(d.open)d.close();return d.replaceChildren()}
 const y=d.querySelector('.p-cuerpo')?.scrollTop||0;
 d.replaceChildren(h('div',{className:'p-cab'},h('div',{className:'grow'},h('h3',{},'Tu resultado'),h('div',{className:'mut'},w.titulo)),h('button',{type:'button',id:'p-x','aria-label':'Cerrar',onclick:cerrarPanel},'✕')),
  ...(panelListo?apuntar(w):[h('div',{className:'p-cuerpo'},h('p',{className:'mut'},'Cargando…'))]));
 if(!d.open)d.showModal();
 d.querySelector('.p-cuerpo').scrollTop=y}
function apuntar(w){const f=formulario(w),partes=partesDe(w),tam=w.equipo||1,cargas=cargasDe(w.texto);
 const usados=id=>f.pesos[id]||(f.pesos[id]={v:{},otros:''});
 const otros=atletasBox().filter(a=>a.id!==yo);
 const gente=()=>[{id:yo,nombre:'Tú'},...(f.equipo?otros.filter(a=>f.con.has(a.id)):[])];
 const porPersona=p=>p.c&&f.equipo;
 const elegir=id=>{if(f.con.has(id))f.con.delete(id);else{if(tam>1&&f.con.size>=tam-1){if(tam===2)f.con.clear();else return avisar('Este WOD es en equipos de '+tam+'.')}f.con.add(id)}f.eligiendo=f.con.size<tam-1;avisar('');pintar()};
 const completo=tam>1&&f.con.size>=tam-1&&!f.eligiendo;
 const guardarBtn=h('button',{type:'button',className:'pri ancho',onclick:async()=>{if(f.equipo&&!f.con.size)return avisar('Elige a tus compañeros de equipo.');
   let mal=false;const leer=(t,k)=>{const v=leerValor(t,estado(f,k));if(v===null)mal=true;return v||null};
   const res=partes.map((p,i)=>{if(!porPersona(p))return leer(p.t,i+'|');const per={};for(const a of gente()){const v=leer(p.t,i+'|'+a.id);if(v)per[a.id]=v}return Object.keys(per).length?{per}:null});
   if(mal)return avisar('Revisa los números que has escrito.');
   if(!res.some((v,i)=>v&&(partes[i].t!=='Sin puntuación'||partes.length===1)))return avisar('Rellena al menos un resultado.');
   const texto=res.map((v,i)=>v&&((partes.length>1?partes[i].n+': ':'')+(v.per?Object.entries(v.per).map(([id,x])=>nombreDe(id)+' '+x.v).join(', '):v.v))).filter(Boolean).join(' · ').slice(0,400);
   const principal=res.find(v=>v&&!v.per&&v.num!=null);
   guardarBtn.disabled=true;
   try{await guardarResultado(w,{tipo:'dia',nombre:w.titulo,fecha:w.fecha,wod:w.id,puntua:partes[0].t,res,valor:texto,num:principal?.num??null,cap:!!principal?.cap,rx:f.rx,equipo:f.equipo?[...f.con]:[],pesos:f.rx?{modo:'RX'}:Object.fromEntries(gente().map(a=>[a.id,escribirPesos(f.pesos[a.id],cargas)]).filter(x=>x[1]))},f.mio);formularios.delete(w.id);irRanking(w.fecha,w.id);avisar('Resultado guardado.')}catch(e){guardarBtn.disabled=false;fallo(e)}}},f.mio?'Actualizar mi resultado':'Guardar resultado');
 const ajeno=!f.mio&&todas.find(x=>x.tipo==='dia'&&x.wod===w.id&&compas(x).includes(yo));
 return [h('div',{className:'p-cuerpo'},
  ajeno&&h('p',{},'✅ '+nombreDe(miembros(ajeno)[0])+' ya apuntó el resultado de vuestro equipo.'),
  h('div',{className:'duo'},opcion('Individual',!f.equipo,()=>{f.equipo=false;pintar()},'p-ind'),opcion(tam===2?'En pareja':'En equipo',f.equipo,()=>{f.equipo=true;pintar()},'p-eq')),
  f.equipo&&completo&&h('div',{className:'con'},h('span',{className:'grow'},'Con ',h('b',{},[...f.con].map(nombreDe).join(', '))),h('button',{type:'button',onclick:()=>{f.eligiendo=true;pintar()}},'Cambiar')),
  f.equipo&&!completo&&tam>1&&h('p',{className:'mut'},tam===2?'WOD por parejas: elige a tu compañero.':'WOD en equipos de '+tam+': elige a '+(tam-1)+' compañeros.'),
  f.equipo&&!completo&&(otros.length?h('div',{className:'cajones'},otros.map(a=>h('button',{type:'button',id:'cj'+a.id,className:'cajon'+(f.con.has(a.id)?' elegido':''),'aria-pressed':String(f.con.has(a.id)),onclick:()=>elegir(a.id)},cara(a),h('span',{},a.nombre)))):h('p',{className:'mut'},'Todavía no hay más personas registradas.')),
  h('div',{className:'duo'},opcion('RX',f.rx,()=>{f.rx=true;pintar()},'p-rx'),opcion('Escalado',!f.rx,()=>{f.rx=false;pintar()},'p-esc')),
  f.rx&&cargas.length>0&&h('p',{className:'mut'},'Pesos RX: '+textoRX(cargas)+'.'),
  !f.rx&&gente().map(a=>{const u=usados(a.id),i=h('input',{id:'pz'+a.id,maxLength:80,value:u.otros,placeholder:'Ej. pull ups con banda',oninput:()=>u.otros=i.value});
   return h('fieldset',{className:'parte'},h('legend',{},a.id===yo?'Lo que usaste':'Lo que usó '+a.nombre),
    cargas.map((c,j)=>{const k=h('input',{id:'pc-'+j+'-'+a.id,type:'number',inputMode:'decimal',min:0,step:'any',value:u.v[j]??'',placeholder:'–',oninput:()=>u.v[j]=k.value});return h('label',{className:'usado'},h('span',{className:'grow'},c.nombre,h('small',{className:'mut'},'RX '+c.rx)),k,h('span',{className:'mut'},c.u))}),
    h('label',{},cargas.length?'Otros cambios (opcional)':'Qué cambiaste',i))}),
  partes.map((p,i)=>h('fieldset',{className:'parte'},h('legend',{},p.n||'Parte '+(i+1),p.t?' · '+p.t:''),
    porPersona(p)?gente().map((a,j)=>h('div',{},h('b',{},a.nombre),casillas(f,i+'|'+a.id,p.t,'v'+i+'-'+j))):casillas(f,i+'|',p.t,'v'+i))),
  f.mio&&botonBorrar('Borrar mi resultado',async()=>{await borrarResultado(f.mio);formularios.delete(w.id);apuntando=null;await cargarTablon();avisar('Resultado borrado.')})),
  h('div',{className:'p-pie'},h('p',{id:'p-aviso',className:'p-aviso',role:'status'},avisoPanel),guardarBtn)]}
function clasificacion(w){const partes=partesDe(w),i=Math.min(resParte,partes.length-1),p=partes[i];
 const filas=new Map();
 for(const m of todas.filter(m=>m.tipo==='dia'&&(m.wod?m.wod===w.id:m.fecha===w.fecha&&m.nombre===w.titulo))){const v=resDe(m)[i];if(!v)continue;
  if(v.per)for(const id in v.per)filas.set(id,{ids:[id],v:v.per[id],m});
  else{const ids=miembros(m);filas.set(ids.slice().sort().join('|'),{ids,v,m})}}
 const orden=(x,y)=>(x.m.rx===false)-(y.m.rx===false)||!!x.v.cap-!!y.v.cap||(x.v.num==null)-(y.v.num==null)||(p.t==='Tiempo'&&!x.v.cap?x.v.num-y.v.num:y.v.num-x.v.num);
 const tabla=(titulo,lista)=>lista.length>0&&[h('h2',{},titulo),lista.sort(orden).map(fila=>{const{ids,v,m}=fila,n=lista.findIndex(x=>orden(x,fila)===0);const quien=ids.map(id=>atletas.find(a=>a.id===id)).filter(Boolean),puesto=v.num==null?'✓':['🥇','🥈','🥉'][n]||(n+1)+'º';
   return h('div',{className:'card fila'+(ids.includes(yo)?' yo':'')},h('span',{className:'puesto-n'},puesto),h('div',{className:'caras'},quien.map(foto)),h('div',{className:'grow'},h('b',{},ids.map(nombreDe).join(' + ')),modoDe(m,w)&&h('div',{className:'mut'},modoDe(m,w)),m.rx===false&&ids.filter(id=>m.pesos?.[id]).map(id=>h('div',{className:'mut'},(ids.length>1?nombreDe(id)+': ':'')+m.pesos[id]))),h('b',{className:'valor'},conComa(v.v)))})];
 const hayDos=[...filas.values()].some(x=>x.m.rx===false)&&[...filas.values()].some(x=>modoDe(x.m,w)==='RX');
 const todasFilas=[...filas.values()].filter(x=>!hayDos||!resFiltro||modoDe(x.m,w)===resFiltro);
 return [hayDos&&h('div',{className:'tres filtro'},[['','Todos'],['RX','RX'],['Escalado','Escalado']].map(([k,t])=>opcion(t,resFiltro===k,()=>{resFiltro=k;pintar()},'fl'+k))),partes.length>1&&h('div',{className:'row',style:'margin-bottom:8px'},partes.map((x,n)=>opcion(x.n||'Parte '+(n+1),n===i,()=>{resParte=n;pintar()}))),
  todasFilas.length?[tabla('Individual',todasFilas.filter(x=>x.ids.length===1)),tabla('Equipos',todasFilas.filter(x=>x.ids.length>1))]:h('p',{className:'mut'},'Nadie ha apuntado su resultado todavía. ¡Estrénalo!')]}
/* el texto se muestra tal cual, separado por sus líneas en blanco; la primera línea corta de cada bloque hace de título */
const bloquesDe=t=>String(t||'').split(/\n\s*\n/).map(b=>b.split('\n').map(x=>x.trim()).filter(Boolean)).filter(b=>b.length).map(l=>l.length>1&&l[0].length<=48&&/^\p{L}/u.test(l[0])?{cab:l[0],lineas:l.slice(1)}:{cab:'',lineas:l});
const CORTO={'Tiempo':'tiempo','Rondas + reps':'rondas + reps','Repeticiones':'repeticiones','Peso (kg)':'kilos','Calorías':'calorías','Distancia':'metros','Sin puntuación':'no puntúa'};
/* también se resaltan los porcentajes: «5x5 al 75-80%» */
const porcentajeEn=x=>{const m=/\d{2,3}(?:\s*%?\s*[-\/–]\s*\d{2,3})*\s*%/.exec(x);return m&&{ini:m.index,fin:m.index+m[0].length}};
function pizarra(w){const eq=(w.equipo||1)>1,etiquetas=[eq&&EQUIPOS[w.equipo],...(w.partes?.length||w.puntua?partesDe(w).map(p=>(w.partes?.length&&p.n?p.n+': ':'Se puntúa: ')+(CORTO[p.t]||'libre')+(p.c&&eq?', cada uno':'')):[])].filter(Boolean);
 return h('div',{className:'pizarra'},h('h3',{},w.titulo),etiquetas.length>0&&h('div',{className:'puntos'},etiquetas.map(t=>h('span',{},t))),
  bloquesDe(w.texto).map(b=>h('section',{},b.cab&&h('h4',{},b.cab),b.lineas.map(x=>{const c=cargaDe(x)||porcentajeEn(x);return c?h('p',{},x.slice(0,c.ini),h('b',{},x.slice(c.ini,c.fin)),x.slice(c.fin)):h('p',{},x)}))))}
/* cada resultado guarda sus valores por el orden de las partes: con resultados, las partes que ya había no se quitan ni cambian de tipo */
const PARTES_FIJAS='Ya hay resultados apuntados en este entreno: puedes añadir partes o cambiarles el nombre, pero no quitar las que había ni cambiar cómo se puntúan.';
const hayResultados=async id=>(await q(sb.from('marcas').select('id').eq('wod',id).eq('tipo','dia').limit(1))).length>0;
const cambianPartes=(antes,ahora)=>antes.some((p,i)=>(p.t||'')!==(ahora[i]?.t||'')||!ahora[i]);
/* editor: formato y partes puntuables del WOD */
function editorPartes(b){b.partes=b.partes||[];
 const eq=h('select',{id:'eq',onchange:()=>{b.equipo=Number(eq.value);pintar()}},Object.entries(EQUIPOS).map(([k,v])=>h('option',{value:k,selected:(b.equipo||1)===Number(k)},v)));
 return h('div',{},campo('Formato',eq),h('div',{className:'mut'},'Qué se puntúa'),b.bloqueado&&h('p',{className:'mut'},PARTES_FIJAS),
  b.partes.map((p,i)=>{const fija=!!b.bloqueado&&i<b.antes.length,n=h('input',{id:'pn'+i,value:p.n,maxLength:40,placeholder:'Nombre: Fuerza, WOD…',oninput:()=>p.n=n.value}),t=h('select',{id:'pt'+i,disabled:fija,onchange:()=>p.t=t.value},h('option',{value:''},'Texto libre'),Object.keys(PUNTUA).map(k=>h('option',{value:k,selected:p.t===k},k))),c=h('input',{id:'pc'+i,type:'checkbox',checked:p.c,onchange:()=>p.c=c.checked});
   return h('fieldset',{className:'parte'},h('legend',{},'Parte '+(i+1)),n,t,(b.equipo||1)>1&&h('label',{className:'row'},c,'Cada uno apunta lo suyo'),!fija&&h('button',{type:'button',onclick:()=>{b.partes.splice(i,1);pintar()}},'Quitar parte'))}),
  b.partes.length<6&&h('button',{type:'button',className:'ancho',style:'margin-bottom:10px',onclick:()=>{b.partes.push({n:'',t:'',c:false});pintar()}},'+ Añadir parte'),
  h('button',{type:'button',className:'ancho',style:'margin-bottom:12px',disabled:!!b.leyendo||!!b.bloqueado,onclick:()=>{if(!b.texto.trim())return avisar('Escribe primero el entreno.');procesar(b,'texto')}},'✨ Analizar el texto con IA'))}
function irRanking(fecha,wod){apuntando=null;tab='res';resDia=fecha;resWod=wod;resParte=0;resCargado=null;formularios.clear();avisar('');scrollTo(0,0);pintar();cargarTablon()}
function vRanking(){const l=delDia(resDia),w=l.find(x=>x.id===resWod)||l[0],mio=w&&todas.some(m=>m.tipo==='dia'&&m.wod===w.id&&m.uid===yo);
 const mover=k=>()=>{const d=new Date(resDia+'T12:00');d.setDate(d.getDate()+k);irRanking(iso(d),null)};
 return [h('div',{className:'row'},h('button',{onclick:mover(-1),'aria-label':'Día anterior'},'‹'),h('h2',{className:'grow',style:'text-align:center'},bonita(resDia)),h('button',{onclick:mover(1),disabled:resDia>=iso(new Date()),'aria-label':'Día siguiente'},'›')),
  l.length>1&&h('div',{className:'row',style:'margin-bottom:12px'},l.map(x=>opcion(x.titulo,x.id===w.id,()=>irRanking(resDia,x.id)))),
  !w?h('p',{className:'mut'},'No hay WOD guardado este día.'):resCargado!==resDia?h('p',{className:'mut'},'Cargando resultados…'):[clasificacion(w),botonApuntar(w,!mio,mio)],
   w&&h('details',{className:'card',open:entrenoAbierto,ontoggle:e=>entrenoAbierto=e.target.open},h('summary',{},'Ver el entreno: '+w.titulo),pizarra(w))]}

/* ---- secciones: barra fija abajo ---- */
const SECCIONES=[
 ['hoy','Hoy','<path d="M3 9.5v5M6.5 6.5v11M17.5 6.5v11M21 9.5v5M6.5 12h11"/>'],
 ['cal','Calendario','<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 2.5V7M16 2.5V7"/>'],
 ['res','Ranking','<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.5v1.5A3.5 3.5 0 0 0 7 11M17 6h3.5v1.5A3.5 3.5 0 0 1 17 11M12 15v5M8 20.5h8"/>'],
 ['tab','Tablón','<path d="M4 10v4h3.5l9 5V5l-9 5zM7.5 14l1.5 6M20 10v4"/>'],
 ['yo','Yo','<circle cx="12" cy="8" r="4"/><path d="M4 20.5a8 8 0 0 1 16 0"/>']];
function pintarNav(){const n=$('nav'),ver=cargado&&!!me?.aprobado&&!borrador,p=pendientesDe().length;n.hidden=!ver;document.body.classList.toggle('con-nav',ver);
 n.replaceChildren(...(ver?SECCIONES:[]).map(([k,t,svg])=>{const b=h('button',{type:'button',id:'nav-'+k,onclick:()=>irA(k)},h('span',{'aria-hidden':'true',innerHTML:'<svg viewBox="0 0 24 24">'+svg+'</svg>'}),t,k==='yo'&&p>0&&h('span',{className:'globo','aria-label':p+' pendientes de aprobar'},String(p)));
  if(k===tab)b.setAttribute('aria-current','page');return b}))}
let confirmadoNuevo=false;
function irA(k){tab=k;anadeRM=false;yoSec='rm';abiertos.clear();diaHoy=null;if(k==='cal')mes=new Date(dia+'T12:00');confirmadoNuevo=false;anadiendo=false;semana=0;if(k==='res'){resDia=iso(new Date());resWod=null;resCargado=null;formularios.clear()}borrador=null;apuntando=null;nom=null;visto=null;avisar('');scrollTo(0,0);pintar();recargar()}
const VISTAS={hoy:vHoy,cal:vCal,res:vRanking,tab:vTablon,yo:vYo};
function contenido(){
 if(!configurada)return h('div',{className:'card'},'Falta configurar Supabase en config.js. Sigue los pasos del README.');
 if(yo===undefined)return h('p',{className:'mut'},'Cargando…');
 if(!yo)return vAcceso();
 if(!cargado)return cargaFallida?h('div',{className:'card'},h('p',{},'No se ha podido conectar con el box. Comprueba tu conexión y vuelve a intentarlo.'),h('div',{className:'row'},h('button',{className:'pri',onclick:()=>{cargaFallida=false;pintar();recargar()}},'Reintentar'),salir())):h('p',{className:'mut'},'Cargando…');
 if(!me?.aprobado)return h('div',{className:'card'},h('p',{},'Tu cuenta está pendiente de que el administrador la apruebe.'),h('div',{className:'row'},h('button',{className:'pri',onclick:recargar},'Comprobar de nuevo'),salir()));
 return borrador?editor():VISTAS[tab]()}
function pintar(){const activo=document.activeElement?.id,y=scrollY;
 const escrito=[...$('vista').querySelectorAll('input[id^="r"],input[id^="a"]')].map(i=>[i.id,i.value]);
 $('vista').replaceChildren(...[contenido()].flat(9).filter(Boolean));
 escrito.forEach(([i,v])=>{if($(i))$(i).value=v});
 pintarNav();pintarPanel();
 if(activo)$(activo)?.focus({preventScroll:true});scrollTo(0,y)}
/* Esc, el botón atrás de Android o un toque fuera cierran el panel */
$('panel').onclose=()=>{if(apuntando&&!$('panel').open)cerrarPanel()};
$('panel').onclick=e=>{if(e.target===$('panel'))cerrarPanel()};

if(sb){
 sb.auth.onAuthStateChange((_,sesion)=>{const id=sesion?.user.id||null;if(id===yo)return;
  yo=id;me=null;cargado=false;cargaFallida=false;registro=false;atletas=[];entrenos=[];marcas=[];visto=null;borrador=null;apuntando=null;formularios.clear();tab='hoy';avisar('');
  setTimeout(recargar,0)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!borrador)recargar()});
}
pintar();
