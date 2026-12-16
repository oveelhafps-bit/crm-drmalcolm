/* CRM Dr. Malcolm Spercel — funciona em modo demonstração (dados no navegador)
   ou ligado ao servidor (Cloudflare Worker + D1), recebendo os leads do app. */
"use strict";
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const DAY=864e5, now=()=>Date.now();
const brl=v=>(+v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0});
const dfmt=(t,o={day:"2-digit",month:"2-digit"})=>new Date(t).toLocaleDateString("pt-BR",o);
const hfmt=t=>new Date(t).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
const sod=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const ago=t=>{const m=Math.round((now()-t)/6e4);if(m<1)return"agora";if(m<60)return`há ${m} min`;const h=Math.round(m/60);if(h<24)return`há ${h} h`;const d=Math.round(h/24);return d===1?"ontem":`há ${d} dias`};
const ini=n=>(n||"?").trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toUpperCase()||"?";
const digits=s=>String(s||"").replace(/\D/g,"");
const telFmt=t=>{const d=digits(t);if(d.length===11)return`(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;if(d.length===10)return`(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;return t||""};
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};

/* Endereço do servidor da clínica. Depois de publicar, coloque aqui para ninguém precisar digitar. */
const SERVIDOR_PADRAO="https://servidor-drmalcolm.oveelhafps.workers.dev";
const BLOQUEIO_MIN=30; // minutos sem uso até pedir a senha de novo

/* ───────── listas da clínica ───────── */
const ETAPAS=[
 {id:"novo",n:"Novo lead",c:"#d9bf72"},
 {id:"conversa",n:"Em conversa",c:"#7aa8e0"},
 {id:"agendado",n:"Avaliação agendada",c:"#a98bd6"},
 {id:"compareceu",n:"Compareceu",c:"#e0b04f"},
 {id:"fechado",n:"Fechou",c:"#4fbf8b"},
 {id:"perdido",n:"Perdido",c:"#e07a6a"}];
const ETP=Object.fromEntries(ETAPAS.map(e=>[e.id,e]));
ETP.historico={id:"historico",n:"Contato antigo",c:"#8a8478"}; // veio do histórico do WhatsApp; fica fora do funil
const ORIGENS={app:"App",instagram:"Instagram",indicacao:"Indicação",whatsapp:"WhatsApp direto",site:"Site",google:"Google",outro:"Outro"};
const ORIG_CLS={app:"p-app",instagram:"p-ig",indicacao:"p-ind",whatsapp:"p-wa",site:"p-site",google:"p-site",outro:"p-out"};
const RECURSOS={site:"Site",simulador:"Simulador IA",quiz:"Quiz",protocolo:"Meu protocolo",muse:"Muse",tratamento:"Página de tratamento",resultados:"Resultados",vaga:"Vaga de última hora",clube:"Clube",vip:"Lista VIP",outro:"App"};
const TRATS_PADRAO=["Injetáveis Premium®","Harmonização Facial","Toxina Botulínica","Protocolo de Lábios","Rinomodelação","Peeling Químico","Rejuvenescimento de Pele","Bioestimulador de Colágeno","Harmonização Glútea","POWER GLÚTEO","Escleroterapia","Enzimas Localizadas","Protocolos de Emagrecimento","Nutracêuticos Prescritos","Tratamento Capilar","POWER MÚSCULO","Protocolo Anticatabólico","Performance e Vitalidade","Harmonização Íntima Masculina","Harmonização Íntima Feminina","Avaliação"];
// lista em uso: os originais (menos os que a clínica escondeu) + os que a clínica acrescentou em Configurações
const TRATS=[...TRATS_PADRAO];
function syncTrats(){const x=(S.cfg||{}).trats||{},fora=new Set(x.ocultos||[]);TRATS.length=0;
  TRATS.push(...TRATS_PADRAO.filter(t=>t==="Avaliação"||!fora.has(t)),...(x.extras||[]).filter(t=>!TRATS_PADRAO.includes(t)))}
const UNIDADES=["Vila Formosa","Vila Diva"];
const MOTIVOS=["Preço","Sem retorno","Escolheu outra clínica","Não era o momento","Distância","Contraindicação","Outro"];
const STATUS_AG={agendado:"Agendado",confirmado:"Confirmado",compareceu:"Compareceu",faltou:"Faltou",cancelado:"Cancelado"};
/* Prazos de retorno sugeridos — o Dr. Malcolm confirma/ajusta em Configurações */
const RETORNO_PADRAO={"Toxina Botulínica":120,"Protocolo de Lábios":240,"Harmonização Facial":270,"Injetáveis Premium®":180,"Rinomodelação":365,"Bioestimulador de Colágeno":120,"Peeling Químico":30,"Rejuvenescimento de Pele":30,"Enzimas Localizadas":15,"Escleroterapia":30,"Tratamento Capilar":30,"Protocolos de Emagrecimento":30,"Harmonização Glútea":180,"POWER GLÚTEO":180};
const MSG_PADRAO=[
 {id:"boasvindas",n:"Primeiro contato",t:"Olá, {nome}! Aqui é da equipe do Dr. Malcolm Spercel ✨ Vi seu interesse em {tratamento}. Posso te ajudar a agendar uma avaliação? Temos horários na unidade {unidade}."},
 {id:"confirmar",n:"Confirmar consulta",t:"Olá, {nome}! Passando para confirmar sua avaliação com o Dr. Malcolm {data} às {hora}, na unidade {unidade}. Podemos confirmar? 🙏"},
 {id:"lembrete",n:"Lembrete do dia",t:"Bom dia, {nome}! Lembrando da sua consulta hoje às {hora} na unidade {unidade}. Até logo!"},
 {id:"posconsulta",n:"Pós-procedimento",t:"Olá, {nome}! Como você está se sentindo após o procedimento de {tratamento}? Qualquer dúvida, estamos por aqui."},
 {id:"retorno",n:"Hora do retorno",t:"Olá, {nome}! Já está chegando a hora do retorno de {tratamento}. Quer que eu veja um horário para você?"},
 {id:"aniversario",n:"Aniversário",t:"Feliz aniversário, {nome}! 🎉 Toda a equipe do Dr. Malcolm deseja um ano incrível para você."},
 {id:"reativar",n:"Reativar paciente",t:"Olá, {nome}! Sentimos sua falta por aqui. Que tal agendarmos uma avaliação para planejar seus próximos cuidados?"},
 {id:"faltou",n:"Faltou à consulta",t:"Olá, {nome}! Sentimos sua falta na consulta de hoje. Quer remarcar para outro dia?"},
 {id:"avaliacao",n:"Pedir avaliação no Google",t:"Olá, {nome}! Sua opinião ajuda muito a clínica. Se puder, conte como foi a sua experiência: {link}"}];

/* ───────── estado e dados ───────── */
const S={contatos:[],agenda:[],estoque:[],cfg:{},users:[],me:null,msgs:{},whatsapp:false,importacao:null};
const SESS=LS.get("crm_sess",null); // {mode:"demo"|"server", api, token, me}
let MODE=SESS?.mode||null;
const cfg=k=>{const v=({retorno:RETORNO_PADRAO,msgs:MSG_PADRAO,wa:"",...S.cfg})[k];
  return k==="msgs"?[...v,...MSG_PADRAO.filter(m=>!v.some(x=>x.id===m.id))]:v}; // textos novos aparecem mesmo para quem já salvou os antigos

async function api(path,body,method){
  const r=await fetch(SESS.api.replace(/\/$/,"")+path,{method:method||(body?"POST":"GET"),headers:{"content-type":"application/json",authorization:"Bearer "+SESS.token},body:body?JSON.stringify(body):undefined});
  if(r.status===401){LS.del("crm_sess");location.reload();throw new Error("sessão expirada")}
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).erro||("erro "+r.status));
  return r.json();
}
const DB={
  async load(){
    if(MODE==="demo"){const d=LS.get("crm_demo_v2",null)||seed();if(!d.estoque)demoExtras(d);Object.assign(S,d);S.msgs=d.msgs||{};S.importacao=d.importacao||null;S.me=SESS.me;return}
    const d=await api("/crm/dados");Object.assign(S,{contatos:d.contatos||[],agenda:d.agenda||[],estoque:d.estoque||[],cfg:d.cfg||{},users:d.users||[],me:d.me,whatsapp:!!d.whatsapp,waLigado:!!d.waLigado,ia:!!d.ia,tg:d.tg||{token:false,ligados:0},importacao:d.importacao||null});DB.since=d.agora;
  },
  saveDemo(){if(MODE==="demo")LS.set("crm_demo_v2",{contatos:S.contatos,agenda:S.agenda,estoque:S.estoque,cfg:S.cfg,msgs:S.msgs,importacao:S.importacao})},
  async put(tipo,item){item.upd=now();const L=S[tipo];const i=L.findIndex(x=>x.id===item.id);i<0?L.unshift(item):(L[i]=item);
    if(MODE==="demo")return DB.saveDemo();
    try{await api("/crm/salvar",{tipo,item})}catch(e){toast("Não foi possível salvar no servidor: "+e.message)}},
  async del(tipo,id){S[tipo]=S[tipo].filter(x=>x.id!==id);if(MODE==="demo")return DB.saveDemo();try{await api("/crm/apagar",{tipo,id})}catch(e){toast("Erro ao apagar: "+e.message)}},
  async putCfg(c){S.cfg={...S.cfg,...c};syncTrats();if(MODE==="demo")return DB.saveDemo();try{await api("/crm/config",S.cfg)}catch(e){toast("Erro: "+e.message)}},
  async poll(){if(MODE!=="server")return;try{const d=await api("/crm/dados?desde="+(DB.since||0));DB.since=d.agora;let novos=0;if(d.importacao)S.importacao=d.importacao;
    for(const t of["contatos","agenda","estoque"])for(const it of d[t]||[]){const i=S[t].findIndex(x=>x.id===it.id);if(it.apagado){if(i>=0)S[t].splice(i,1);continue}if(i<0){S[t].unshift(it);if(t==="contatos"&&it.origem==="app"&&!it.visto)novos++}else if((it.upd||0)>(S[t][i].upd||0))S[t][i]=it}
    if(novos){toast(`✦ ${novos} novo${novos>1?"s":""} lead${novos>1?"s":""} do app`);ping();avisoPC("Novo lead do app",`${novos} pessoa${novos>1?"s":""} chamou pelo app`)}
    if(CV.id&&(d.contatos||[]).some(x=>x.id===CV.id))await loadConv(CV.id);
    const al=(d.contatos||[]).filter(x=>x.alerta&&x.upd>(DB.lastAlert||0));if(al.length){DB.lastAlert=now();ping();const u=al.find(x=>x.alerta==="urgente");avisoPC(u?"⚠ Urgente no WhatsApp":"A Muse chamou a recepção",`${nomeDe(u||al[0])}: ${ALERTA[(u||al[0]).alerta]||""}`)}
    if(VIEW==="conversas"){rConvList();drawChat();counts()}
    else if(["muse","mensagens","config"].includes(VIEW)){counts();const hb=$("#histBox");if(hb&&VIEW==="muse"){hb.outerHTML=histCard();bindHist()}}  // telas com formulário não são redesenhadas (não perde o que está sendo digitado)
    else render();if(DR.id&&DR.tab==="conversa")drawChat()}catch(e){}}
};
function ping(){try{const a=new AudioContext(),o=a.createOscillator(),g=a.createGain();o.frequency.value=880;o.connect(g);g.connect(a.destination);g.gain.setValueAtTime(.0001,a.currentTime);g.gain.exponentialRampToValueAtTime(.15,a.currentTime+.02);g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.5);o.start();o.stop(a.currentTime+.5)}catch(e){}}

/* ───────── dados fictícios de demonstração ───────── */
function seed(){
  let s=20261212;const R=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296};const pick=a=>a[Math.floor(R()*a.length)];
  const NOMES=["Ana Paula Ribeiro","Bruno Carvalho","Camila Duarte","Daniela Moura","Eduardo Lins","Fernanda Rocha","Gabriela Nunes","Helena Prado","Isabela Torres","Juliana Freitas","Karina Lopes","Larissa Mendes","Marcos Tavares","Natália Barros","Olívia Campos","Patrícia Vieira","Rafaela Dias","Renata Siqueira","Sabrina Couto","Tatiane Reis","Vanessa Pires","Viviane Antunes","Beatriz Lacerda","Carolina Brito","Débora Fontes","Elaine Matos","Flávia Guedes","Giovana Paes","Priscila Amaral","Rodrigo Sales","Thaís Monteiro","Letícia Arruda","Mariana Costa","Aline Ferraz","Cláudia Peixoto","Jéssica Rangel","Lucas Barreto","Simone Teles"];
  const ORIG_W=["app","app","app","app","instagram","instagram","indicacao","indicacao","whatsapp","site","google"];
  const TOP=["Toxina Botulínica","Protocolo de Lábios","Harmonização Facial","Bioestimulador de Colágeno","Rinomodelação","Injetáveis Premium®","Enzimas Localizadas","Harmonização Glútea","Peeling Químico","Protocolos de Emagrecimento","Tratamento Capilar"];
  const VAL={"Toxina Botulínica":1400,"Protocolo de Lábios":1900,"Harmonização Facial":6500,"Bioestimulador de Colágeno":2800,"Rinomodelação":2600,"Injetáveis Premium®":3500,"Enzimas Localizadas":900,"Harmonização Glútea":7800,"Peeling Químico":700,"Protocolos de Emagrecimento":2200,"Tratamento Capilar":1200};
  const REC=[["simulador","Lábios · moderado","Protocolo de Lábios"],["simulador","Rugas da testa e olhos · sutil","Toxina Botulínica"],["simulador","Harmonização completa · moderado","Harmonização Facial"],["quiz","Objetivo: rejuvenescer · Quando: este mês"],["protocolo","Lábios + Toxina · Vila Formosa"],["muse","Dúvida: quanto tempo dura o botox?"],["tratamento","Página: Rinomodelação"],["resultados","Galeria: Harmonização Facial"]];
  const ETW=["novo","novo","conversa","conversa","conversa","agendado","agendado","compareceu","fechado","fechado","fechado","fechado","perdido","perdido"];
  const contatos=[],agenda=[];const T0=now();
  NOMES.forEach((nome,i)=>{
    const origem=i<3?"app":pick(ORIG_W);const etapa=i<3?"novo":pick(ETW);
    const aberto=["novo","conversa","agendado","compareceu"].includes(etapa);
    const criado=T0-Math.floor(R()*(aberto?12:150))*DAY-Math.floor(R()*20)*36e5-(i<3?0:DAY);
    const interesse=pick(TOP);const unidade=pick(UNIDADES);
    const c={id:"c"+i+uid(),nome,tel:"119"+String(Math.floor(R()*9e7)+1e7),email:"",nasc:"",unidade,origem,interesse,etapa,valor:VAL[interesse]||1500,resp:pick(["Recepção","Dr. Malcolm"]),criado,upd:criado,visto:i>=3,hist:[],trats:[],consentFoto:R()>.4,lgpd:true,notas:""};
    const m=new Date(1985+Math.floor(R()*20),Math.floor(R()*12),1+Math.floor(R()*27));if(i%5===0)m.setMonth(new Date().getMonth());c.nasc=m.toISOString().slice(0,10);
    if(origem==="app"){const r=pick(REC);c.recurso=r[0];c.det=r[1];if(r[2]){c.interesse=r[2];c.valor=VAL[r[2]]}if(r[0]==="tratamento")c.interesse="Rinomodelação";c.codigo=Math.floor(R()*1679616).toString(36).toUpperCase().padStart(4,"K");if(i<3){c.tel="";c.criado=T0-(i+1)*47*6e4;c.nome=i===2?"":nome}}
    if(origem==="indicacao")c.indicadoPor=pick(NOMES);
    c.hist.push({t:c.criado,tipo:origem==="app"?"app":"criado",txt:origem==="app"?`Chegou pelo app · ${RECURSOS[c.recurso]}${c.det?" — "+c.det:""}`:`Lead criado · origem ${ORIGENS[origem]}`,by:origem==="app"?"App":"Recepção"});
    const idx=ETAPAS.findIndex(e=>e.id===etapa);
    if(idx>=1&&etapa!=="perdido")c.hist.push({t:c.criado+36e5*3,tipo:"wa",txt:"Conversa iniciada no WhatsApp",by:"Recepção"});
    if(idx>=2&&etapa!=="perdido"){
      const fut=etapa==="agendado";const d=new Date(fut?T0+Math.floor(R()*6)*DAY:c.criado+Math.floor(3+R()*6)*DAY);
      d.setHours(9+Math.floor(R()*9),R()>.5?30:0,0,0);if(d.getDay()===0)d.setDate(d.getDate()+1);
      const a={id:"a"+uid(),cid:c.id,nome,trat:etapa==="agendado"?"Avaliação":interesse,unidade,inicio:d.getTime(),dur:60,status:fut?(R()>.5?"confirmado":"agendado"):"compareceu",obs:"",upd:T0};
      agenda.push(a);c.hist.push({t:c.criado+36e5*5,tipo:"agenda",txt:`Avaliação marcada para ${dfmt(a.inicio)} às ${hfmt(a.inicio)} · ${unidade}`,by:"Recepção"});
    }
    if(etapa==="fechado"){const dt=Math.min(T0-DAY,c.criado+Math.floor(5+R()*10)*DAY);c.trats.push({id:uid(),data:dt,trat:interesse,valor:c.valor,unidade,obs:""});c.hist.push({t:dt,tipo:"trat",txt:`Procedimento realizado: ${interesse} · ${brl(c.valor)}`,by:"Dr. Malcolm"});c.ultimo=dt;
      if(R()>.6){const t2=pick(TOP);const d2=dt-Math.floor(100+R()*200)*DAY;c.trats.unshift({id:uid(),data:d2,trat:t2,valor:VAL[t2]||1500,unidade,obs:""})}}
    if(etapa==="perdido"){c.motivo=pick(MOTIVOS);c.hist.push({t:c.criado+DAY*4,tipo:"etapa",txt:`Marcado como perdido · ${c.motivo}`,by:"Recepção"})}
    contatos.push(c);
  });
  // agenda da semana atual com mais horários
  const seg=sod(T0)-((new Date(T0).getDay()+6)%7)*DAY;
  for(let k=0;k<16;k++){const c=pick(contatos.filter(x=>x.etapa!=="perdido"&&x.nome));const d=new Date(seg+Math.floor(R()*6)*DAY);d.setHours(9+Math.floor(R()*10),R()>.5?30:0,0,0);
    if(agenda.some(a=>Math.abs(a.inicio-d.getTime())<36e5&&a.unidade===c.unidade))continue;
    const past=d.getTime()<T0;agenda.push({id:"a"+uid(),cid:c.id,nome:c.nome,trat:c.etapa==="fechado"?pick(TOP):"Avaliação",unidade:c.unidade,inicio:d.getTime(),dur:pick([30,60,60,90]),status:past?pick(["compareceu","compareceu","compareceu","faltou"]):pick(["agendado","confirmado"]),obs:"",upd:T0})}
  // conversas de exemplo com a Muse no WhatsApp
  const msgs={};const H=(min)=>T0-min*6e4;const byN=n=>contatos.find(c=>c.nome===n);
  const conv=(c,arr,extra)=>{if(!c)return;c.wa="55"+digits(c.tel);msgs[c.id]=arr.map(([min,de,txt,by],i)=>({id:c.id+"m"+i,cid:c.id,t:H(min),de,txt,by}));const L=msgs[c.id][msgs[c.id].length-1];
    Object.assign(c,{ultimaMsg:L.t,ultimaIn:Math.max(...msgs[c.id].filter(m=>m.de==="paciente").map(m=>m.t)),prev:L.txt.slice(0,140),prevDe:L.de,modo:"muse"},extra||{})};
  conv(byN("Rafaela Dias"),[[38,"paciente","Oi, fiz preenchimento labial ontem com o Dr. Malcolm"],[37,"muse","Oi, Rafaela! Que bom falar com você. Como você está se sentindo depois do procedimento?"],[33,"paciente","O lábio está ficando roxo num canto e dói muito, está mais inchado que ontem"],[32,"muse","Rafaela, sinto muito! Por favor, procure atendimento agora mesmo. Se piorar, ligue 192 ou vá ao pronto-socorro. Já avisei a equipe do Dr. Malcolm para falar com você imediatamente."]],
    {alerta:"urgente",modo:"humano",naoLidas:1,interesse:"Protocolo de Lábios"});
  const ju=byN("Juliana Freitas");conv(ju,[[95,"paciente","Boa tarde! Queria saber sobre preenchimento de lábios"],[94,"muse","Boa tarde! Sou a Muse, assistente do Dr. Malcolm ✨ O Protocolo de Lábios usa ácido hialurônico para dar contorno, hidratação e volume na medida certa. Leva cerca de 40 minutos e dura em média de 6 a 12 meses. Posso saber seu nome?"],[90,"paciente","Juliana! Fica natural? Tenho medo de ficar exagerado"],[89,"muse","Juliana, o objetivo é justamente respeitar o formato do seu lábio: a quantidade e a técnica são definidas pelo Dr. Malcolm na avaliação. Quer que eu veja um horário para você?"],[60,"paciente","Quero sim! Sábado de manhã na Vila Formosa seria ótimo"],[59,"muse","Perfeito, Juliana! Anotei sábado de manhã na Vila Formosa. A equipe vai confirmar o horário com você em instantes 💛"]],
    {alerta:"agendar",modo:"humano",naoLidas:0,interesse:"Protocolo de Lábios",unidade:"Vila Formosa",preferencia:"sábado de manhã"});
  if(ju)ju.hist.push({t:H(59),tipo:"muse",txt:"Muse anotou interesse: Protocolo de Lábios · unidade: Vila Formosa · prefere: sábado de manhã",by:"Muse"},{t:H(59),tipo:"muse",txt:"Quer agendar · Muse passou para a recepção",by:"Muse"});
  conv(byN("Patrícia Vieira"),[[14,"paciente","Oi! Quanto tempo dura o botox?"],[13,"muse","Oi! A toxina botulínica dura em média de 4 a 6 meses. O efeito começa entre 3 e 7 dias e fica completo em cerca de 15 dias 😊"],[6,"paciente","E quanto custa?"],[5,"muse","O valor é definido na avaliação, porque o Dr. Malcolm planeja a dose para cada pessoa. Quer que eu veja um horário de avaliação para você?"]],{interesse:"Toxina Botulínica",naoLidas:0});
  conv(byN("Bruno Carvalho"),[[300,"paciente","Bom dia, vocês atendem homens para harmonização?"],[299,"muse","Bom dia! Sim, o Dr. Malcolm atende homens e mulheres, sempre buscando um resultado natural. Posso saber seu nome?"],[290,"paciente","Bruno. Queria falar com alguém sobre um caso específico"],[289,"muse","Claro, Bruno! Já chamei alguém da equipe para falar com você 😊"],[250,"equipe","Oi Bruno, aqui é a Bia da recepção! Pode me contar um pouco mais?","Bia (recepção)"]],{modo:"humano"});
  conv(byN("Helena Prado"),[[1500,"paciente","Oi, onde fica a unidade da Vila Diva?"],[1499,"muse","Oi! A unidade Vila Diva fica na Av. Sapopemba, 4255, sala 04. Quer agendar uma avaliação por lá?"],[1490,"paciente","Obrigada! Vou ver minha agenda e volto"],[1489,"muse","Combinado! Estou por aqui quando quiser ✨"]]);
  return{contatos,agenda,cfg:{},msgs};
}

/* ───────── interface geral ───────── */
let VIEW="painel";
const TITLES={painel:["Painel","Visão geral da clínica hoje"],funil:["Funil de vendas","Arraste os cards para mudar a etapa"],leads:["Leads do app e do site","Pessoas que chamaram pelo app ou pelo site — responda rápido"],conversas:["Conversas","WhatsApp da clínica: a Muse responde e chama você quando precisa"],muse:["Muse","A assistente com IA do WhatsApp da clínica"],pacientes:["Pacientes","Todos os contatos e históricos"],agenda:["Agenda","Avaliações e procedimentos por unidade"],retornos:["Retornos","Quem chamar hoje para voltar"],mensagens:["Mensagens prontas","Textos para o WhatsApp com o nome do paciente"],financeiro:["Financeiro","Pagamentos, orçamentos e pacotes"],estoque:["Estoque","Lotes, validades e em quem cada produto foi usado"],relatorios:["Relatórios","De onde vêm as vendas"],anuncios:["Anúncios","Google Ads da Drogaria Ita Farma: quanto custou e quantos contatos trouxe"],config:["Configurações","Equipe, prazos e dados"]};
function go(v){VIEW=v;$$(".nav button").forEach(b=>b.classList.toggle("on",b.dataset.v===v));$$(".view").forEach(x=>x.classList.toggle("on",x.id==="v-"+v));
  const[t,s]=TITLES[v];$("#vTitle").firstChild.textContent=t;$("#vSub").textContent=s;$("#side").classList.remove("open");if(!DR.id)$("#scrim").classList.remove("on");if(location.hash!=="#"+v)history.replaceState(null,"","#"+v);render();$(".content").scrollTop=0}
function render(){syncTrats();counts();({painel:rPainel,funil:rFunil,leads:rLeads,conversas:rConversas,muse:rMuse,pacientes:rPacientes,agenda:rAgenda,retornos:rRetornos,mensagens:rMsgs,financeiro:rFin,estoque:rEstoque,relatorios:rRel,anuncios:rAds,config:rConfig})[VIEW]()}
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("on"),2800)}
const byC=id=>S.contatos.find(c=>c.id===id);
const isAdmin=()=>MODE==="demo"||S.me?.papel==="admin";
const nomeDe=c=>c.nome||(c.codigo?`Lead do app · ${c.codigo}`:"Sem nome");
const origPill=c=>`<span class="pill ${ORIG_CLS[c.origem]||"p-out"}"><i></i>${esc(ORIGENS[c.origem]||c.origem)}${c.origem==="app"&&c.recurso&&c.recurso!=="site"?" · "+esc(RECURSOS[c.recurso]||c.recurso):""}</span>`;
const doApp=c=>c.origem==="app"||c.origem==="site";
const novosApp=()=>S.contatos.filter(c=>doApp(c)&&!c.visto);
function counts(){const hoje=sod(now());
  $("#cLeads").textContent=novosApp().length;$("#cLeads").hidden=!novosApp().length;
  $("#cFunil").textContent=S.contatos.filter(c=>!["fechado","perdido"].includes(c.etapa)).length;
  const h=S.agenda.filter(a=>sod(a.inicio)===hoje&&a.status!=="cancelado").length;$("#cHoje").textContent=h;$("#cHoje").hidden=!h;
  const r=retornosList().filter(x=>x.urg&&!lembFeito(x)).length;$("#cRet").textContent=r;$("#cRet").hidden=!r;
  const cv=S.contatos.filter(c=>c.naoLidas||c.alerta).length;$("#cConv").textContent=cv;$("#cConv").hidden=!cv;$("#cConv").style.background=S.contatos.some(c=>c.alerta==="urgente")?"#e07a6a":"";
  const ea=estAlertas();$("#cEst").textContent=ea;$("#cEst").hidden=!ea;
  $("#cMuse").textContent=museOn()?"●":"off";$("#cMuse").style.color=museOn()?"#4fbf8b":"var(--mut)";$("#cMuse").style.background="transparent"}
function fill(tpl,c,a){const tr=a?.trat&&a.trat!=="Avaliação"?a.trat:(c?.interesse||"seu tratamento");const pn=(c?.nome||"").split(" ")[0]||"tudo bem";
  let dia="";if(a&&a.inicio){const d=Math.round((sod(a.inicio)-sod(now()))/DAY);dia=d===0?"hoje":d===1?"amanhã":"no dia "+dfmt(a.inicio,{weekday:"long",day:"2-digit",month:"2-digit"})}
  return tpl.replace(/\{nome\}/g,pn).replace(/\{tratamento\}/g,tr).replace(/\{unidade\}/g,a?.unidade||c?.unidade||UNIDADES[0]).replace(/\{data\}/g,dia).replace(/\{hora\}/g,a?hfmt(a.inicio):"").replace(/\{link\}/g,(S.cfg.auto||{}).linkGoogle||"(link do Google)")}
function wa(c,text){const d=digits(c?.tel);if(!d){toast("Cadastre o WhatsApp do paciente primeiro");openContato(c.id,"dados");return}
  const n=d.startsWith("55")&&d.length>11?d:"55"+d;window.open(`https://api.whatsapp.com/send?phone=${n}${text?"&text="+encodeURIComponent(text):""}`,"_blank","noopener");
  addHist(c,"wa",text?`Mensagem enviada: “${text.slice(0,70)}${text.length>70?"…":""}”`:"Conversa aberta no WhatsApp")}
function addHist(c,tipo,txt){c.hist=c.hist||[];c.hist.push({t:now(),tipo,txt,by:S.me?.nome||"Equipe"});c.ultimoContato=now();DB.put("contatos",c)}
function setEtapa(c,e,extra){if(c.etapa===e)return;const de=ETP[c.etapa]?.n;c.etapa=e;c.visto=true;if(extra)Object.assign(c,extra);
  addHist(c,"etapa",`Etapa: ${de} → ${ETP[e].n}${e==="perdido"&&c.motivo?" · "+c.motivo:""}`);counts()}

/* ───────── PAINEL ───────── */
function rPainel(){
  const T=now(),hoje=sod(T),m30=T-30*DAY;const C=S.contatos;
  const leads30=C.filter(c=>c.criado>=m30);const fech30=C.filter(c=>c.trats?.some(t=>t.data>=m30));
  const fat30=C.flatMap(c=>c.trats||[]).filter(t=>t.data>=m30).reduce((s,t)=>s+(+t.valor||0),0);
  const prev=C.flatMap(c=>c.trats||[]).filter(t=>t.data>=T-60*DAY&&t.data<m30).reduce((s,t)=>s+(+t.valor||0),0);
  const pipe=C.filter(c=>["conversa","agendado","compareceu"].includes(c.etapa)).reduce((s,c)=>s+(+c.valor||0),0);
  const conv=leads30.length?Math.round(100*leads30.filter(c=>c.etapa==="fechado").length/leads30.length):0;
  const ag=S.agenda.filter(a=>sod(a.inicio)===hoje&&a.status!=="cancelado").sort((a,b)=>a.inicio-b.inicio);
  const na=novosApp();const ret=retornosList().filter(r=>r.urg&&!lembFeito(r)).slice(0,5);
  const parados=C.filter(c=>["novo","conversa"].includes(c.etapa)&&T-(c.ultimoContato||c.criado)>2*DAY).slice(0,5);
  const pct=prev?Math.round(100*(fat30-prev)/prev):0;
  const alertas=C.filter(c=>c.alerta).sort((a,b)=>(b.alerta==="urgente")-(a.alerta==="urgente"));
  const convHoje=C.filter(c=>(c.ultimaMsg||0)>=hoje).length,museHoje=C.filter(c=>(c.ultimaMsg||0)>=hoje&&c.modo!=="humano").length;
  $("#v-painel").innerHTML=`
  <div class="grid kpis">
    <div class="card kpi"><span>Leads em 30 dias</span><b data-n="${leads30.length}">0</b><em>${leads30.filter(c=>c.origem==="app").length} vieram do app</em></div>
    <div class="card kpi"><span>Faturamento em 30 dias</span><b data-n="${fat30}" data-brl>R$ 0</b><em class="${pct>=0?"up":""}">${prev?(pct>=0?"▲ ":"▼ ")+Math.abs(pct)+"% vs. mês anterior":fech30.length+" procedimentos"}</em></div>
    <div class="card kpi"><span>Em negociação</span><b data-n="${pipe}" data-brl>R$ 0</b><em>${C.filter(c=>["conversa","agendado","compareceu"].includes(c.etapa)).length} pacientes no funil</em></div>
    <div class="card kpi"><span>Conversão (30 dias)</span><b data-n="${conv}" data-pct>0%</b><em>lead → fechou</em></div>
  </div>
  <div class="card" style="margin-top:14px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;background:linear-gradient(110deg,rgba(200,168,78,.1),rgba(255,255,255,.02) 60%)">
    <div style="font-size:26px;color:var(--gold)">✦</div><div style="flex:1;min-width:200px"><h3 style="margin:0">Muse no WhatsApp ${museOn()?'<span class="pill" style="color:var(--ok);vertical-align:2px"><i></i>respondendo</span>':'<span class="pill" style="vertical-align:2px">desligada</span>'}</h3><div class="sub" style="margin:2px 0 0">${convHoje} conversas hoje · ${museHoje} com a Muse · ${alertas.length} esperando a recepção</div></div>
    ${alertas.slice(0,3).map(c=>`<button class="btn btn-o btn-sm" data-cvgo="${c.id}">${esc((c.nome||"Lead").split(" ")[0])} ${alPill(c)}</button>`).join("")}
    <button class="btn btn-g btn-sm" data-go="conversas">Ver conversas</button></div>
  <div class="grid row2" style="margin-top:14px">
    <div class="card"><h3>Agenda de hoje</h3><div class="sub">${dfmt(T,{weekday:"long",day:"2-digit",month:"long"})}</div>
      <div class="list">${ag.length?ag.map(a=>{const c=byC(a.cid);return`<div class="li clickable" data-ag="${a.id}"><div style="width:52px;font-weight:700;font-size:15px;color:var(--gold3)">${hfmt(a.inicio)}</div><div class="t"><b>${esc(a.nome)}</b><small>${esc(a.trat)} · ${esc(a.unidade)}</small></div><span class="pill s-${a.status}"><i></i>${STATUS_AG[a.status]}</span>${c&&a.status==="agendado"?`<button class="btn btn-sm btn-wa" data-conf="${a.id}">Confirmar</button>`:""}</div>`}).join(""):`<div class="empty">Nenhum horário hoje.</div>`}</div></div>
    <div class="card"><h3>Novos do app <span class="pill p-app" style="vertical-align:4px">${na.length}</span></h3><div class="sub">Responder em até 15 minutos aumenta muito o agendamento</div>
      <div class="list">${na.slice(0,5).map(c=>`<div class="li clickable" data-c="${c.id}"><div class="av sm">${esc(ini(c.nome||"✦"))}</div><div class="t"><b>${esc(nomeDe(c))}</b><small>${esc(RECURSOS[c.recurso]||"App")}${c.det?" · "+esc(c.det):""}</small></div><small class="muted">${ago(c.criado)}</small></div>`).join("")||`<div class="empty">Tudo respondido ✦</div>`}</div>
      ${na.length?`<button class="btn btn-o btn-sm" style="margin-top:10px" data-go="leads">Ver todos</button>`:""}</div>
  </div>
  <div class="grid row2" style="margin-top:14px">
    <div class="card"><h3>Funil agora</h3><div class="sub">Quantos pacientes em cada etapa</div><div class="fun">${ETAPAS.map(e=>{const n=C.filter(c=>c.etapa===e.id).length;return`<div class="fun-row"><span>${e.n}</span><div class="fun-bar"><i style="width:0;background:linear-gradient(90deg,${e.c}aa,${e.c})" data-w="${Math.max(3,100*n/Math.max(1,C.length))}"></i></div><b>${n}</b></div>`}).join("")}</div></div>
    <div class="card"><h3>Precisa de atenção</h3><div class="sub">Sem resposta há mais de 2 dias e retornos vencendo</div><div class="list">
      ${parados.map(c=>`<div class="li clickable" data-c="${c.id}"><div class="av sm">${esc(ini(c.nome))}</div><div class="t"><b>${esc(nomeDe(c))}</b><small class="stale" style="color:var(--warn)">Parado ${ago(c.ultimoContato||c.criado)} · ${ETP[c.etapa].n}</small></div></div>`).join("")}
      ${ret.map(r=>`<div class="li clickable" data-c="${r.c.id}"><div class="av sm">${esc(ini(r.c.nome))}</div><div class="t"><b>${esc(r.c.nome)}</b><small>${esc(r.txt)}</small></div></div>`).join("")||(!parados.length?`<div class="empty">Nada pendente.</div>`:"")}
    </div></div>
  </div>`;
  countUp($("#v-painel"));
}
function countUp(root){$$("[data-n]",root).forEach(el=>{const n=+el.dataset.n,isB="brl"in el.dataset,isP="pct"in el.dataset,t0=performance.now();const f=t=>{const k=Math.min(1,(t-t0)/900),e=1-Math.pow(1-k,3),v=Math.round(n*e);el.textContent=isB?brl(v):isP?v+"%":v.toLocaleString("pt-BR");if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)});
  requestAnimationFrame(()=>$$("[data-w]",root).forEach(i=>i.style.width=i.dataset.w+"%"))}

/* ───────── FUNIL (kanban) ───────── */
let FUN_F={origem:"",unidade:""};
function rFunil(){
  const L=S.contatos.filter(c=>(!FUN_F.origem||c.origem===FUN_F.origem)&&(!FUN_F.unidade||c.unidade===FUN_F.unidade));
  $("#v-funil").innerHTML=`<div class="filters"><button class="chip ${!FUN_F.origem?"on":""}" data-fo="">Todas as origens</button>${Object.entries(ORIGENS).map(([k,v])=>`<button class="chip ${FUN_F.origem===k?"on":""}" data-fo="${k}">${v}</button>`).join("")}
   <span style="width:12px"></span>${["",...UNIDADES].map(u=>`<button class="chip ${FUN_F.unidade===u?"on":""}" data-fu="${u}">${u||"Todas as unidades"}</button>`).join("")}</div>
  <div class="kb">${ETAPAS.map(e=>{const items=L.filter(c=>c.etapa===e.id).sort((a,b)=>(b.upd||0)-(a.upd||0));const tot=items.reduce((s,c)=>s+(+c.valor||0),0);
    return`<div class="col"><div class="col-h"><span class="dot" style="background:${e.c};box-shadow:0 0 10px ${e.c}"></span><b>${e.n}</b><small>${items.length}<br>${brl(tot)}</small></div>
    <div class="col-b" data-drop="${e.id}">${items.map(dealHTML).join("")||`<div class="empty" style="padding:18px">Solte aqui</div>`}</div></div>`}).join("")}</div>`;
  $$("[data-fo]").forEach(b=>b.onclick=()=>{FUN_F.origem=b.dataset.fo;rFunil()});$$("[data-fu]").forEach(b=>b.onclick=()=>{FUN_F.unidade=b.dataset.fu;rFunil()});
  $$(".deal").forEach(d=>{d.ondragstart=e=>{e.dataTransfer.setData("text/plain",d.dataset.c);d.classList.add("drag")};d.ondragend=()=>d.classList.remove("drag")});
  $$("[data-drop]").forEach(z=>{z.ondragover=e=>{e.preventDefault();z.classList.add("over")};z.ondragleave=()=>z.classList.remove("over");
    z.ondrop=e=>{e.preventDefault();z.classList.remove("over");moveTo(byC(e.dataTransfer.getData("text/plain")),z.dataset.drop)}});
}
function dealHTML(c){const T=now();const st=["novo","conversa"].includes(c.etapa)&&T-(c.ultimoContato||c.criado)>2*DAY;const i=ETAPAS.findIndex(e=>e.id===c.etapa);
  return`<div class="deal" draggable="true" data-c="${c.id}"><div class="n"><div class="av sm">${esc(ini(c.nome||"✦"))}</div>${esc(nomeDe(c))}</div>
  <div class="tr">${esc(c.interesse||"—")}</div>${c.alerta?`<div style="margin:-2px 0 8px">${alPill(c)}</div>`:""}<div class="ft">${origPill(c)}<span class="${st?"stale":""}">${st?"⚠ ":""}${ago(c.ultimoContato||c.criado)}</span><span class="v">${c.valor?brl(c.valor):""}</span></div>
  ${c.etapa==="perdido"&&c.motivo?`<div class="ft" style="margin-top:6px">Motivo: ${esc(c.motivo)}</div>`:""}
  <div class="deal-mv">${i>0?`<button class="btn btn-o btn-sm" data-mv="-1">‹ Voltar</button>`:""}${i<4?`<button class="btn btn-o btn-sm" data-mv="1" style="margin-left:auto">Avançar ›</button>`:""}</div></div>`}
function moveTo(c,e){if(!c||c.etapa===e)return;
  if(e==="perdido")return modalPerdido(c);
  if(e==="agendado"&&!S.agenda.some(a=>a.cid===c.id&&a.inicio>now()&&a.status!=="cancelado")){setEtapa(c,e);toast("Escolha o horário da avaliação");return modalAgenda({cid:c.id})}
  if(e==="fechado"&&!(c.trats||[]).some(t=>t.data>now()-7*DAY)){setEtapa(c,e);render();return modalTrat(c)}
  setEtapa(c,e);toast(`${nomeDe(c)} → ${ETP[e].n}`);render()}

/* ───────── LEADS DO APP ───────── */
function rLeads(){const L=S.contatos.filter(doApp).sort((a,b)=>b.criado-a.criado);const na=L.filter(c=>!c.visto),vis=L.filter(c=>c.visto).slice(0,20);
  const card=c=>`<div class="card" style="display:grid;gap:10px">
    <div style="display:flex;gap:12px;align-items:center"><div class="av">${esc(ini(c.nome||"✦"))}</div><div style="flex:1;min-width:0"><b style="font-size:15px">${esc(nomeDe(c))}</b><div class="muted" style="font-size:12px">${ago(c.criado)} · ${dfmt(c.criado)} ${hfmt(c.criado)}</div></div>${c.codigo?`<span class="pill p-app" title="O paciente envia este código na mensagem do WhatsApp">Código ${esc(c.codigo)}</span>`:""}</div>
    <div class="kv" style="margin:0"><div><small>Veio por</small>${esc(RECURSOS[c.recurso]||"App")}</div><div><small>Interesse</small>${esc(c.interesse||"—")}</div>${c.det?`<div style="grid-column:1/-1"><small>Detalhes</small>${esc(c.det)}</div>`:""}${c.lang&&c.lang!=="pt"?`<div><small>Idioma</small>${c.lang==="en"?"Inglês":"Espanhol"}</div>`:""}${c.indicadoPor?`<div><small>Indicação de</small>${esc(c.indicadoPor)}</div>`:""}</div>
    <div class="actions" style="margin:0">${c.tel?`<button class="btn btn-wa btn-sm" data-wa1="${c.id}">Responder no WhatsApp</button>`:`<button class="btn btn-g btn-sm" data-tel="${c.id}">Achei no WhatsApp: cadastrar número</button>`}<button class="btn btn-o btn-sm" data-c="${c.id}">Abrir ficha</button>${!c.visto?`<button class="btn btn-o btn-sm" data-ok="${c.id}">Marcar como atendido</button>`:""}</div></div>`;
  $("#v-leads").innerHTML=`<div class="lgpd" style="margin-bottom:14px">Como funciona: quando alguém toca em WhatsApp no app, o lead aparece aqui na hora, com o que a pessoa fez no app. A mensagem que chega no WhatsApp traz um <b style="color:var(--gold3)">código</b>; busque o código lá em cima para achar a ficha e cadastrar o número.</div>
  <div class="eyebrow" style="margin-bottom:10px">Aguardando resposta · ${na.length}</div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">${na.map(card).join("")||`<div class="card empty">Nenhum lead novo agora ✦</div>`}</div>
  <div class="eyebrow" style="margin:26px 0 10px">Já atendidos (recentes)</div>
  <div class="card" style="padding:6px 14px"><div class="list">${vis.map(c=>`<div class="li clickable" data-c="${c.id}"><div class="av sm">${esc(ini(c.nome))}</div><div class="t"><b>${esc(nomeDe(c))}</b><small>${esc(RECURSOS[c.recurso]||"App")}${c.det?" · "+esc(c.det):""}</small></div><span class="pill" style="color:${ETP[c.etapa].c}"><i></i>${ETP[c.etapa].n}</span></div>`).join("")||`<div class="empty">—</div>`}</div></div>`;
  $$("[data-ok]").forEach(b=>b.onclick=e=>{e.stopPropagation();const c=byC(b.dataset.ok);c.visto=true;if(c.etapa==="novo")setEtapa(c,"conversa");else DB.put("contatos",c);render();toast("Lead atendido")});
  $$("[data-tel]").forEach(b=>b.onclick=()=>openContato(b.dataset.tel,"dados"));
  $$("[data-wa1]").forEach(b=>b.onclick=()=>{const c=byC(b.dataset.wa1);wa(c,fill(cfg("msgs").find(m=>m.id==="boasvindas")?.t||"",c));c.visto=true;if(c.etapa==="novo")setEtapa(c,"conversa");render()});
}

/* ───────── PACIENTES ───────── */
let PAC_F={etapa:"",q:""};
function rPacientes(){const q=PAC_F.q.toLowerCase();
  const L=S.contatos.filter(c=>(!PAC_F.etapa||c.etapa===PAC_F.etapa)&&(!q||(nomeDe(c)+" "+c.tel+" "+(c.interesse||"")).toLowerCase().includes(q))).sort((a,b)=>(b.upd||0)-(a.upd||0));
  $("#v-pacientes").innerHTML=`<div class="filters"><button class="chip ${!PAC_F.etapa?"on":""}" data-pe="">Todos · ${S.contatos.length}</button>${ETAPAS.map(e=>`<button class="chip ${PAC_F.etapa===e.id?"on":""}" data-pe="${e.id}">${e.n}</button>`).join("")}${S.contatos.some(c=>c.etapa==="historico")?`<button class="chip ${PAC_F.etapa==="historico"?"on":""}" data-pe="historico">Contatos antigos · ${S.contatos.filter(c=>c.etapa==="historico").length}</button>`:""}<span style="flex:1"></span>${isAdmin()?`<button class="btn btn-o btn-sm" id="csvBtn">Exportar planilha</button>`:""}</div>
  <div class="card" style="padding:0;overflow:auto"><table class="tbl"><thead><tr><th>Paciente</th><th class="hide-m">WhatsApp</th><th>Interesse</th><th class="hide-m">Origem</th><th>Etapa</th><th class="hide-m">Unidade</th><th class="hide-m">Último contato</th></tr></thead><tbody>
  ${L.map(c=>`<tr class="clk" data-c="${c.id}"><td><div class="nm"><div class="av sm">${esc(ini(c.nome||"✦"))}</div><b style="font-weight:500">${esc(nomeDe(c))}</b></div></td><td class="hide-m">${esc(telFmt(c.tel))||'<span class="muted">—</span>'}</td><td>${esc(c.interesse||"—")}</td><td class="hide-m">${origPill(c)}</td><td><span class="pill" style="color:${ETP[c.etapa].c}"><i></i>${ETP[c.etapa].n}</span></td><td class="hide-m">${esc(c.unidade||"")}</td><td class="hide-m muted">${ago(c.ultimoContato||c.criado)}</td></tr>`).join("")||`<tr><td colspan="7" class="empty">Nenhum paciente encontrado</td></tr>`}
  </tbody></table></div>`;
  $$("[data-pe]").forEach(b=>b.onclick=()=>{PAC_F.etapa=b.dataset.pe;rPacientes()});const cb=$("#csvBtn");if(cb)cb.onclick=exportCSV;
}
function exportCSV(){const H=["Nome","WhatsApp","E-mail","Nascimento","Unidade","Origem","Recurso do app","Interesse","Etapa","Valor","Criado em","Procedimentos"];
  const rows=S.contatos.map(c=>[nomeDe(c),telFmt(c.tel),c.email,c.nasc,c.unidade,ORIGENS[c.origem],RECURSOS[c.recurso]||"",c.interesse,ETP[c.etapa].n,c.valor,dfmt(c.criado,{}),(c.trats||[]).map(t=>`${dfmt(t.data,{})} ${t.trat}`).join(" | ")]);
  const csv="﻿"+[H,...rows].map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(";")).join("\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download=`pacientes-${new Date().toISOString().slice(0,10)}.csv`;a.click()}

/* ───────── FICHA DO PACIENTE ───────── */
let DR={id:null,tab:"resumo"};
function openContato(id,tab){const c=byC(id);if(!c)return;DR={id,tab:tab||"resumo"};if(doApp(c)&&!c.visto){c.visto=true;DB.put("contatos",c);counts()}drawContato();$("#drawer").classList.add("on");$("#scrim").classList.add("on")}
function closeDrawer(){$("#drawer").classList.remove("on");$("#scrim").classList.remove("on");DR.id=null;render()}
function drawContato(){const c=byC(DR.id);if(!c)return closeDrawer();const i=ETAPAS.findIndex(e=>e.id===c.etapa);
  const prox=S.agenda.filter(a=>a.cid===c.id&&a.inicio>now()&&a.status!=="cancelado").sort((a,b)=>a.inicio-b.inicio)[0];
  const total=(c.trats||[]).reduce((s,t)=>s+(+t.valor||0),0);
  const tabs={resumo:"Resumo",...(temConversa(c)?{conversa:"Conversa"}:{}),historico:"Histórico",trats:"Procedimentos",fin:"Financeiro",fotos:"Fotos",dados:"Dados"};
  let body="";
  if(DR.tab==="resumo")body=`
    <div class="kv"><div><small>Etapa</small><span style="color:${ETP[c.etapa].c}">${ETP[c.etapa].n}</span></div><div><small>Origem</small>${esc(ORIGENS[c.origem])}${c.recurso?" · "+esc(RECURSOS[c.recurso]):""}</div>
    <div><small>Interesse</small>${esc(c.interesse||"—")}</div><div><small>Valor estimado</small>${c.valor?brl(c.valor):"—"}</div>
    <div><small>Próximo horário</small>${prox?`${dfmt(prox.inicio,{weekday:"short",day:"2-digit",month:"2-digit"})} · ${hfmt(prox.inicio)}`:"—"}</div><div><small>Já investiu</small>${brl(total)}</div>
    ${c.alerta?`<div style="grid-column:1/-1"><small>Aviso da Muse</small>${alPill(c)} <a href="#" data-tab-go="conversa" style="color:var(--gold3);font-size:12.5px;margin-left:6px">ver conversa</a></div>`:""}${c.preferencia?`<div style="grid-column:1/-1"><small>Horário preferido (Muse)</small>${esc(c.preferencia)}</div>`:""}
    ${c.det?`<div style="grid-column:1/-1"><small>O que fez no app</small>${esc(c.det)}</div>`:""}${c.indicadoPor?`<div style="grid-column:1/-1"><small>Indicado por</small>${esc(c.indicadoPor)}</div>`:""}</div>
    <div class="eyebrow" style="margin-bottom:8px">Mover etapa</div>
    <div class="filters">${ETAPAS.map(e=>`<button class="chip ${c.etapa===e.id?"on":""}" data-et="${e.id}">${e.n}</button>`).join("")}</div>
    <div class="eyebrow" style="margin:6px 0 8px">Anotações</div>
    <div class="form"><textarea id="dNota" placeholder="Ex.: prefere horários à tarde, tem medo de agulha, quer resultado natural…">${esc(c.notas||"")}</textarea></div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn btn-o btn-sm" id="dNotaSave">Salvar anotação</button></div>`;
  if(DR.tab==="conversa")body=`<div id="drChat"></div>`;
  if(DR.tab==="historico")body=`<div class="form" style="margin-bottom:16px;grid-template-columns:1fr auto;display:grid"><input id="hTxt" placeholder="Registrar contato, ligação ou observação…"><button class="btn btn-g" id="hAdd">Adicionar</button></div>
    <div class="tl">${[...(c.hist||[])].sort((a,b)=>b.t-a.t).map(h=>`<div class="ev ${h.tipo==="app"?"app":h.tipo==="wa"?"wa":h.tipo==="nota"?"note":""}">${esc(h.txt)}<small>${dfmt(h.t,{day:"2-digit",month:"2-digit",year:"2-digit"})} ${hfmt(h.t)} · ${esc(h.by||"")}</small></div>`).join("")}</div>`;
  if(DR.tab==="trats")body=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span class="muted">${(c.trats||[]).length} procedimento(s) · ${brl(total)}</span><button class="btn btn-g btn-sm" id="tAdd">Registrar procedimento</button></div>
    <div class="list">${[...(c.trats||[])].sort((a,b)=>b.data-a.data).map(t=>{const rd=cfg("retorno")[t.trat];const rt=rd?t.data+rd*DAY:null;return`<div class="li"><div class="t"><b>${esc(t.trat)}</b><small>${dfmt(t.data,{day:"2-digit",month:"2-digit",year:"numeric"})} · ${esc(t.unidade||"")}${t.obs?" · "+esc(t.obs):""}${t.lote?" · "+esc(t.produto||"produto")+" lote "+esc(t.lote):""}${t.pacote?" · sessão de pacote":""}${rt?` · retorno ${rt<now()?"vencido em":"em"} ${dfmt(rt,{day:"2-digit",month:"2-digit",year:"2-digit"})}`:""}</small></div><b>${brl(t.valor)}</b><button class="icon" data-tdel="${t.id}" title="Remover"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>`}).join("")||`<div class="empty">Nenhum procedimento registrado.</div>`}</div>
    <p class="note" style="margin-top:14px">Registro comercial (o quê, quando, valor). O prontuário clínico continua no sistema que a clínica já usa.</p>`;
  if(DR.tab==="fin")body=finTab(c);
  if(DR.tab==="fotos")body=fotosTab(c);
  if(DR.tab==="dados")body=`<div class="form">
    <label>Nome completo<input id="fNome" value="${esc(c.nome)}"></label>
    <div class="f2"><label>WhatsApp<input id="fTel" inputmode="tel" value="${esc(telFmt(c.tel))}" placeholder="(11) 90000-0000"></label><label>Nascimento<input id="fNasc" type="date" value="${esc(c.nasc||"")}"></label></div>
    <label>E-mail<input id="fEmail" type="email" value="${esc(c.email||"")}"></label>
    <div class="f2"><label>Unidade<select id="fUni">${UNIDADES.map(u=>`<option ${c.unidade===u?"selected":""}>${u}</option>`).join("")}</select></label><label>Origem<select id="fOrig">${Object.entries(ORIGENS).map(([k,v])=>`<option value="${k}" ${c.origem===k?"selected":""}>${v}</option>`).join("")}</select></label></div>
    <div class="f2"><label>Interesse<select id="fInt">${[...new Set([...TRATS,c.interesse].filter(Boolean))].map(t=>`<option ${c.interesse===t?"selected":""}>${t}</option>`).join("")}</select></label><label>Valor estimado (R$)<input id="fVal" inputmode="numeric" value="${esc(c.valor||"")}"></label></div>
    <label>Indicado por<input id="fInd" value="${esc(c.indicadoPor||"")}"></label>
    <label style="display:flex;gap:10px;align-items:center;color:var(--txt)"><input type="checkbox" id="fLgpd" ${c.lgpd?"checked":""} style="width:18px;height:18px"> Autorizou contato pelo WhatsApp (LGPD)</label>
    <label style="display:flex;gap:10px;align-items:center;color:var(--txt)"><input type="checkbox" id="fSemAuto" ${c.semAuto?"checked":""} style="width:18px;height:18px"> Não enviar mensagens automáticas da Muse para este paciente</label>
    <p class="note" style="margin:0">Fotos de antes e depois: ${c.consentFoto?"autorizadas":"ainda não autorizadas"}. A autorização é registrada na aba Fotos.</p>
    </div><div class="mfoot" style="justify-content:space-between">${isAdmin()?`<button class="btn btn-o btn-x btn-sm" id="fDel">Apagar contato</button>`:"<span></span>"}<button class="btn btn-g" id="fSave">Salvar dados</button></div>
    <p class="note" style="margin-top:14px">${isAdmin()?"Se o paciente pedir para apagar os dados (LGPD), use “Apagar contato”: remove a ficha, a conversa, o histórico e os horários.":"Pedido de apagar os dados (LGPD): avise o administrador, que pode apagar a ficha."}</p>`;
  $("#drawer").innerHTML=`<div class="dr-h"><div class="av lg">${esc(ini(c.nome||"✦"))}</div><div style="min-width:0"><h2>${esc(nomeDe(c))}</h2><div class="muted" style="font-size:12.5px;margin-top:6px">${esc(telFmt(c.tel))||"Sem WhatsApp"} · desde ${dfmt(c.criado,{day:"2-digit",month:"short",year:"numeric"})}</div></div><button class="xbtn x" id="drX" aria-label="Fechar" style="margin-left:auto">${XSVG}</button></div>
  <div class="dr-b"><div class="actions"><button class="btn btn-wa btn-sm" id="dWa"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-3.3-.8-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.2 1.3z"/></svg>WhatsApp</button><button class="btn btn-o btn-sm" id="dTpl">Mensagem pronta</button><button class="btn btn-o btn-sm" id="dAg">Agendar</button><button class="btn btn-o btn-sm" id="dTr">Registrar procedimento</button></div>
  <div class="tabs">${Object.entries(tabs).map(([k,v])=>`<button class="${DR.tab===k?"on":""}" data-tab="${k}">${v}</button>`).join("")}</div>${body}</div>`;
  if(DR.tab==="conversa"){drawChat();loadConv(c.id).then(()=>{if(DR.tab==="conversa")drawChat()})}
  $("#drX").onclick=closeDrawer;$$("[data-tab]").forEach(b=>b.onclick=()=>{DR.tab=b.dataset.tab;drawContato()});$$("[data-tab-go]").forEach(b=>b.onclick=e=>{e.preventDefault();DR.tab=b.dataset.tabGo;drawContato()});
  $("#dWa").onclick=()=>{wa(c);if(c.etapa==="novo")setEtapa(c,"conversa");drawContato()};$("#dTpl").onclick=()=>modalTpl(c);$("#dAg").onclick=()=>modalAgenda({cid:c.id});$("#dTr").onclick=()=>modalTrat(c);
  $$("[data-et]").forEach(b=>b.onclick=()=>{moveTo(c,b.dataset.et);drawContato()});
  const ns=$("#dNotaSave");if(ns)ns.onclick=()=>{c.notas=$("#dNota").value;DB.put("contatos",c);toast("Anotação salva")};
  const ha=$("#hAdd");if(ha){const f=()=>{const v=$("#hTxt").value.trim();if(!v)return;addHist(c,"nota",v);drawContato()};ha.onclick=f;$("#hTxt").onkeydown=e=>{if(e.key==="Enter")f()}}
  const ta=$("#tAdd");if(ta)ta.onclick=()=>modalTrat(c);
  if(DR.tab==="fin")bindFin(c);if(DR.tab==="fotos")bindFotos(c);
  $$("[data-tdel]").forEach(b=>b.onclick=()=>{if(!confirm("Remover este procedimento?"))return;c.trats=c.trats.filter(t=>t.id!==b.dataset.tdel);DB.put("contatos",c);drawContato()});
  const fs=$("#fSave");if(fs)fs.onclick=()=>{Object.assign(c,{nome:$("#fNome").value.trim(),tel:digits($("#fTel").value),nasc:$("#fNasc").value,email:$("#fEmail").value.trim(),unidade:$("#fUni").value,origem:$("#fOrig").value,interesse:$("#fInt").value,valor:+digits($("#fVal").value)||0,indicadoPor:$("#fInd").value.trim(),lgpd:$("#fLgpd").checked,semAuto:$("#fSemAuto").checked});
    addHist(c,"nota","Dados atualizados");toast("Dados salvos");DR.tab="resumo";drawContato()};
  const fd=$("#fDel");if(fd)fd.onclick=()=>{if(!confirm(`Apagar ${nomeDe(c)} e todo o histórico? Não dá para desfazer.`))return;S.agenda.filter(a=>a.cid===c.id).forEach(a=>DB.del("agenda",a.id));DB.del("contatos",c.id);toast("Contato apagado");closeDrawer()};
}

/* ───────── MODAIS ───────── */
const XSVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function modal(html,onOpen){$("#mbox").innerHTML=`<button class="xbtn" data-close aria-label="Fechar">${XSVG}</button>`+html;$("#modal").classList.add("on");$$("[data-close]",$("#mbox")).forEach(b=>b.onclick=closeModal);onOpen&&onOpen();setTimeout(()=>$("#mbox input:not([type=checkbox]),#mbox select")?.focus(),60)}
function closeModal(){$("#modal").classList.remove("on")}
function modalNovo(){modal(`<h3>Novo contato</h3><div class="form">
  <label>Nome<input id="nNome" placeholder="Nome do paciente"></label><div class="f2"><label>WhatsApp<input id="nTel" inputmode="tel" placeholder="(11) 90000-0000"></label><label>Unidade<select id="nUni">${UNIDADES.map(u=>`<option>${u}</option>`).join("")}</select></label></div>
  <div class="f2"><label>Origem<select id="nOrig">${Object.entries(ORIGENS).filter(([k])=>k!=="app").map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label><label>Interesse<select id="nInt">${TRATS.map(t=>`<option>${t}</option>`).join("")}</select></label></div>
  <label>Indicado por (opcional)<input id="nInd"></label>
  <label style="display:flex;gap:10px;align-items:center;color:var(--txt)"><input type="checkbox" id="nLgpd" checked style="width:18px;height:18px"> Paciente autorizou contato pelo WhatsApp</label></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="nGo">Criar</button></div>`,()=>{
  $("#nGo").onclick=()=>{const nome=$("#nNome").value.trim();if(!nome)return toast("Digite o nome");const o=$("#nOrig").value;
    const c={id:"c"+uid(),nome,tel:digits($("#nTel").value),unidade:$("#nUni").value,origem:o,interesse:$("#nInt").value,etapa:"novo",valor:0,criado:now(),visto:true,lgpd:$("#nLgpd").checked,indicadoPor:$("#nInd").value.trim(),hist:[{t:now(),tipo:"criado",txt:`Lead criado · origem ${ORIGENS[o]}`,by:S.me?.nome||"Equipe"}],trats:[]};
    DB.put("contatos",c);closeModal();toast("Contato criado");render();openContato(c.id)}})}
function modalPerdido(c){modal(`<h3>Por que perdemos?</h3><p class="muted" style="margin:-8px 0 14px">Saber o motivo ajuda a melhorar as vendas.</p><div class="filters">${MOTIVOS.map(m=>`<button class="chip" data-mt="${m}">${m}</button>`).join("")}</div><div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button></div>`,()=>{
  $$("[data-mt]").forEach(b=>b.onclick=()=>{setEtapa(c,"perdido",{motivo:b.dataset.mt});closeModal();render();if(DR.id)drawContato();toast("Marcado como perdido")})})}
function modalTrat(c){const hoje=new Date().toISOString().slice(0,10);modal(`<h3>Registrar procedimento</h3><div class="form">
  <label>Paciente<input value="${esc(nomeDe(c))}" disabled></label><div class="f2"><label>Procedimento<select id="tTr">${TRATS.filter(t=>t!=="Avaliação").map(t=>`<option ${c.interesse===t?"selected":""}>${t}</option>`).join("")}</select></label><label>Data<input id="tDt" type="date" value="${hoje}"></label></div>
  <div class="f2"><label>Valor (R$)<input id="tVal" inputmode="numeric" value="${esc(c.valor||"")}"></label><label>Unidade<select id="tUni">${UNIDADES.map(u=>`<option ${c.unidade===u?"selected":""}>${u}</option>`).join("")}</select></label></div>
  <div class="f2"><label>Pagamento<select id="tPg"><option value="pago">Pago agora</option><option value="aberto">Fica em aberto</option>${((c.fin||{}).pacotes||[]).filter(p=>p.usadas<p.total).map(p=>`<option value="pac:${p.id}">Sessão do pacote · ${esc(p.trat)} (faltam ${p.total-p.usadas})</option>`).join("")}<option value="nao">Não lançar no financeiro</option></select></label><label>Forma<select id="tFm">${FORMAS.map(x=>`<option>${x}</option>`).join("")}</select></label></div>
  <div class="f2"><label>Produto usado (opcional)<select id="tEs"><option value="">Nenhum</option>${estUsaveis().map(e=>`<option value="${e.id}">${esc(e.produto)} · lote ${esc(e.lote)} · ${+e.qtd} ${esc(e.un||"")}</option>`).join("")}</select></label><label>Quantidade usada<input id="tEq" inputmode="decimal" value="1"></label></div>
  <label>Observação<input id="tObs" placeholder="Ex.: 1 ml, retorno em 15 dias"></label></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="tGo">Registrar</button></div>`,()=>{
  $("#tPg").onchange=()=>{$("#tFm").disabled=$("#tPg").value!=="pago"};
  $("#tGo").onclick=()=>{const t={id:uid(),trat:$("#tTr").value,data:new Date($("#tDt").value+"T12:00").getTime(),valor:+digits($("#tVal").value)||0,unidade:$("#tUni").value,obs:$("#tObs").value.trim()};
    const pg=$("#tPg").value,f=finDe(c);const lote=S.estoque.find(e=>e.id===$("#tEs").value),lq=parseFloat($("#tEq").value.replace(",","."));
    if(lote){if(!(lq>0))return toast("Digite a quantidade usada do produto");if(lq>+lote.qtd)return toast("Não há essa quantidade desse lote no estoque");if(valDias(lote)<0)return toast("Esse lote está vencido")}
    if(pg.startsWith("pac:")){const p=f.pacotes.find(x=>x.id===pg.slice(4));if(p){p.usadas++;t.valor=0;t.pacote=p.id}}
    else if(pg!=="nao"){t.cob=true;if(pg==="pago"&&t.valor)f.pags.push({id:uid(),t:t.data,valor:t.valor,forma:$("#tFm").value,obs:t.trat,by:S.me?.nome||"Equipe"})}
    if(lote){Object.assign(t,{produto:lote.produto,lote:lote.lote,qtdUsada:lq});baixar(lote,lq,c,t.trat)}
    c.trats=c.trats||[];c.trats.push(t);c.ultimo=Math.max(c.ultimo||0,t.data);if(c.etapa!=="fechado"){c.etapa="fechado"}c.visto=true;
    addHist(c,"trat",`Procedimento realizado: ${t.trat} · ${t.pacote?"sessão de pacote":brl(t.valor)}${t.lote?` · ${t.produto} lote ${t.lote}`:""}`);closeModal();toast("Procedimento registrado ✦");render();if(DR.id){DR.tab="trats";drawContato()}}})}
function modalTpl(c,a){const M=cfg("msgs");modal(`<h3>Mensagem pronta</h3><div class="grid" style="gap:10px">${M.map(m=>`<div class="tpl clickable" data-tp="${m.id}"><b>${esc(m.n)}</b><p>${esc(fill(m.t,c,a))}</p></div>`).join("")}</div><div class="mfoot"><button class="btn btn-o" data-close>Fechar</button></div>`,()=>{
  $$("[data-tp]").forEach(b=>b.onclick=()=>{const m=M.find(x=>x.id===b.dataset.tp);closeModal();wa(c,fill(m.t,c,a));if(c.etapa==="novo")setEtapa(c,"conversa");if(DR.id)drawContato()})})}
function modalAgenda(o){const a=o.id?S.agenda.find(x=>x.id===o.id):null;const c=byC(a?.cid||o.cid);
  const base=new Date(a?.inicio||o.inicio||Math.ceil(now()/36e5)*36e5+DAY);if(!a&&!o.inicio){if(base.getDay()===0)base.setDate(base.getDate()+1);const hr=base.getHours();if(hr<9||hr>18)base.setHours(10,0,0,0)}const d=base.toISOString().slice(0,10);
  const tz=new Date(base.getTime()-base.getTimezoneOffset()*6e4).toISOString();const dd=tz.slice(0,10),hh=tz.slice(11,16);
  const pac=S.contatos.filter(x=>x.nome&&x.etapa!=="perdido").sort((x,y)=>x.nome.localeCompare(y.nome));
  modal(`<h3>${a?"Horário":"Novo horário"}</h3><div class="form">
   <label>Paciente${c?`<input value="${esc(nomeDe(c))}" disabled>`:`<select id="aC"><option value="">Escolha…</option>${pac.map(x=>`<option value="${x.id}">${esc(x.nome)}</option>`).join("")}</select>`}</label>
   <div class="f2"><label>Data<input id="aD" type="date" value="${dd}"></label><label>Hora<input id="aH" type="time" step="900" value="${hh}"></label></div>
   <div class="f2"><label>Procedimento<select id="aT">${TRATS.map(t=>`<option ${(a?.trat||"Avaliação")===t?"selected":""}>${t}</option>`).join("")}</select></label><label>Duração<select id="aDur">${[30,45,60,90,120].map(m=>`<option value="${m}" ${(a?.dur||60)===m?"selected":""}>${m} min</option>`).join("")}</select></label></div>
   <div class="f2"><label>Unidade<select id="aU">${UNIDADES.map(u=>`<option ${(a?.unidade||o.unidade||c?.unidade)===u?"selected":""}>${u}</option>`).join("")}</select></label>${a?`<label>Status<select id="aS">${Object.entries(STATUS_AG).map(([k,v])=>`<option value="${k}" ${a.status===k?"selected":""}>${v}</option>`).join("")}</select></label>`:"<span></span>"}</div>
   <label>Observação<input id="aO" value="${esc(a?.obs||o.obs||"")}"></label></div>
   <div class="mfoot" style="justify-content:space-between">${a?`<span style="display:flex;gap:8px"><button class="btn btn-o btn-x btn-sm" id="aDel">Excluir</button>${c?`<button class="btn btn-wa btn-sm" id="aWa">Confirmar no WhatsApp</button>`:""}</span>`:"<span></span>"}<span style="display:flex;gap:8px"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="aGo">Salvar</button></span></div>`,()=>{
   $("#aGo").onclick=()=>{const cc=c||byC($("#aC").value);if(!cc)return toast("Escolha o paciente");const t0=new Date($("#aD").value+"T"+$("#aH").value).getTime();if(isNaN(t0))return toast("Data inválida");
     const U=$("#aU").value,dur=+$("#aDur").value;const clash=S.agenda.find(x=>x.id!==a?.id&&x.unidade===U&&x.status!=="cancelado"&&t0<x.inicio+x.dur*6e4&&x.inicio<t0+dur*6e4);
     if(clash&&!confirm(`Já existe ${clash.nome} às ${hfmt(clash.inicio)} nessa unidade. Marcar mesmo assim?`))return;
     const it=a||{id:"a"+uid(),cid:cc.id,status:"agendado"};const old=a?.status;Object.assign(it,{nome:cc.nome,inicio:t0,dur,trat:$("#aT").value,unidade:U,obs:$("#aO").value.trim()});if(a)it.status=$("#aS").value;
     DB.put("agenda",it);
     if(!a){addHist(cc,"agenda",`${it.trat} marcada para ${dfmt(t0)} às ${hfmt(t0)} · ${U}`);if(["novo","conversa"].includes(cc.etapa))setEtapa(cc,"agendado")}
     else if(old!==it.status){addHist(cc,"agenda",`${it.trat} de ${dfmt(t0)}: ${STATUS_AG[it.status]}`);if(it.status==="compareceu"&&["novo","conversa","agendado"].includes(cc.etapa))setEtapa(cc,"compareceu")}
     closeModal();toast("Agenda atualizada");render();if(DR.id)drawContato()};
   const dl=$("#aDel");if(dl)dl.onclick=()=>{if(!confirm("Excluir este horário?"))return;DB.del("agenda",a.id);closeModal();render()};
   const aw=$("#aWa");if(aw)aw.onclick=()=>{closeModal();confirmar(a)}})}
function confirmar(a){const c=byC(a.cid);if(!c)return;wa(c,fill(cfg("msgs").find(m=>m.id==="confirmar").t,c,a))}

/* ───────── AGENDA (semana) ───────── */
let AG={seg:null,uni:UNIDADES[0]};
function rAgenda(){if(!AG.seg){const t=now();AG.seg=sod(t)-((new Date(t).getDay()+6)%7)*DAY}
  const days=[...Array(6)].map((_,i)=>AG.seg+i*DAY);const H0=8,H1=20;const hoje=sod(now());
  const its=S.agenda.filter(a=>(!AG.uni||a.unidade===AG.uni)&&a.inicio>=AG.seg&&a.inicio<AG.seg+6*DAY);
  let g=`<div></div>`+days.map(d=>`<div class="hd ${d===hoje?"today":""}">${dfmt(d,{weekday:"short"}).replace(".","")}<b>${new Date(d).getDate()}</b></div>`).join("");
  for(let h=H0;h<H1;h++){g+=`<div class="tm">${String(h).padStart(2,"0")}:00</div>`;g+=days.map(d=>{const t0=d+h*36e5;const inside=its.filter(a=>a.inicio>=t0&&a.inicio<t0+36e5);
    return`<div class="sl" data-slot="${t0}">${inside.map(a=>{const top=2+(new Date(a.inicio).getMinutes()/60)*52;const hgt=Math.max(24,a.dur/60*52-4);return`<div class="ap s-${a.status}" data-ag="${a.id}" style="top:${top}px;height:${hgt}px"><b>${esc(a.nome)}</b><small>${hfmt(a.inicio)} · ${AG.uni?"":esc((a.unidade||"").replace("Vila ","V. "))+" · "}${esc(a.trat)}</small></div>`}).join("")}</div>`}).join("")}
  const tot=its.filter(a=>a.status!=="cancelado").length,falt=its.filter(a=>a.status==="faltou").length;
  $("#v-agenda").innerHTML=`<div class="ag-h"><button class="icon" id="agP">‹</button><h3>${dfmt(AG.seg,{day:"2-digit",month:"short"})} – ${dfmt(AG.seg+5*DAY,{day:"2-digit",month:"short",year:"numeric"})}</h3><button class="icon" id="agN">›</button><button class="btn btn-o btn-sm" id="agH">Hoje</button>
   <span style="flex:1"></span><button class="chip ${!AG.uni?"on":""}" data-au="">Todas</button>${UNIDADES.map(u=>`<button class="chip ${AG.uni===u?"on":""}" data-au="${u}">${u}</button>`).join("")}<span class="muted" style="font-size:12px">${tot} horários${falt?` · ${falt} falta${falt>1?"s":""}`:""}</span></div>
   <div class="ag">${g}</div><p class="note" style="margin-top:10px">Toque num espaço vazio para marcar. Cores: <span class="s-agendado">agendado</span> · <span class="s-confirmado">confirmado</span> · <span class="s-compareceu">compareceu</span> · <span class="s-faltou">faltou</span>.</p>`;
  $("#agP").onclick=()=>{AG.seg-=7*DAY;rAgenda()};$("#agN").onclick=()=>{AG.seg+=7*DAY;rAgenda()};$("#agH").onclick=()=>{AG.seg=null;rAgenda()};
  $$("[data-au]").forEach(b=>b.onclick=()=>{AG.uni=b.dataset.au;rAgenda()});
  $$("[data-slot]").forEach(s=>s.onclick=e=>{if(e.target.closest(".ap"))return;modalAgenda({inicio:+s.dataset.slot,unidade:AG.uni||undefined})});
}

/* ───────── RETORNOS ───────── */
function retornosList(){const T=now(),out=[];const RD=cfg("retorno");const mes=new Date().getMonth(),dia=new Date().getDate(),ano=new Date().getFullYear();
  const au=autoDe(),hoje=sod(T),ym=new Date().toISOString().slice(0,7);
  for(const c of S.contatos){if(!c.nome)continue;const futuro=S.agenda.some(a=>a.cid===c.id&&a.inicio>T&&a.status!=="cancelado");
    const last={};(c.trats||[]).forEach(t=>{if(!last[t.trat]||t.data>last[t.trat].data)last[t.trat]=t});
    for(const t of Object.values(last)){const d=RD[t.trat];if(!d)continue;const due=t.data+d*DAY;const dif=Math.round((due-T)/DAY);
      if(dif<=21&&dif>=-90&&!futuro)out.push({c,k:`ret:${t.trat}:${t.data}`,tipo:"retorno",ord:dif,urg:dif<=7,tpl:"retorno",trat:t.trat,txt:`Retorno de ${t.trat} ${dif<0?`venceu há ${-dif} dias`:dif===0?"vence hoje":`em ${dif} dias`}`})}
    for(const t of c.trats||[]){const dd=Math.round((hoje-sod(t.data))/DAY);
      if(dd>=1&&dd<=2)out.push({c,k:`pos:${t.trat}:${t.data}`,tipo:"pos",ord:dd,urg:false,tpl:"posconsulta",trat:t.trat,txt:`Fez ${t.trat} ${dd===1?"ontem":"anteontem"}`});
      if(au.linkGoogle&&dd>=au.diasAvaliacao&&dd<=au.diasAvaliacao+3)out.push({c,k:`aval:${t.data}`,tipo:"avaliacao",ord:dd,urg:false,tpl:"avaliacao",trat:t.trat,txt:`${t.trat} há ${dd} dias`})}
    if(c.nasc){const n=new Date(c.nasc+"T12:00");if(n.getMonth()===mes){const dd=n.getDate()-dia;if(dd>=-3&&dd<=7)out.push({c,k:`aniv:${ano}`,tipo:"aniversario",ord:dd,urg:dd===0,tpl:"aniversario",txt:dd===0?"Faz aniversário hoje 🎉":dd>0?`Aniversário dia ${n.getDate()}`:`Fez aniversário dia ${n.getDate()}`})}}
    const lastT=Math.max(c.ultimo||0,...(c.trats||[]).map(t=>t.data));if(c.etapa==="fechado"&&lastT&&T-lastT>150*DAY&&!futuro)out.push({c,k:`inat:${ym}`,tipo:"inativo",ord:50,urg:false,tpl:"reativar",txt:`Sem vir há ${Math.round((T-lastT)/DAY/30)} meses`});
  }
  const am=hoje+DAY;S.agenda.filter(a=>sod(a.inicio)===am&&a.status==="agendado").forEach(a=>{const c=byC(a.cid);if(c)out.push({c,a,k:`conf:${a.id}`,tipo:"confirmar",ord:a.inicio,urg:true,tpl:"confirmar",txt:`${a.trat} amanhã às ${hfmt(a.inicio)}`})});
  S.agenda.filter(a=>sod(a.inicio)===hoje&&a.inicio>T&&["agendado","confirmado"].includes(a.status)).forEach(a=>{const c=byC(a.cid);if(c)out.push({c,a,k:`lemb:${a.id}`,tipo:"lembrete",ord:a.inicio,urg:false,tpl:"lembrete",txt:`${a.trat} hoje às ${hfmt(a.inicio)}`})});
  S.agenda.filter(a=>a.status==="faltou"&&T-a.inicio<14*DAY).forEach(a=>{const c=byC(a.cid);if(c&&!S.agenda.some(x=>x.cid===c.id&&x.inicio>T))out.push({c,a,k:`falt:${a.id}`,tipo:"faltou",ord:a.inicio,urg:true,tpl:"faltou",txt:`Faltou em ${dfmt(a.inicio)}: remarcar`})});
  return out.sort((a,b)=>a.ord-b.ord)}
const LEMB_GRUPOS=[["confirmar","Confirmar consultas de amanhã"],["lembrete","Lembrete de quem vem hoje"],["pos","Pós-procedimento"],["faltou","Faltaram: remarcar"],["retorno","Retornos de procedimento"],["avaliacao","Pedir avaliação no Google"],["aniversario","Aniversariantes"],["inativo","Pacientes para reativar"]];
const lembFeito=r=>!!(r.c.lemb||{})[r.k];
const lembMsg=r=>{const m=cfg("msgs").find(x=>x.id===r.tpl);return fill(m?m.t:"",r.c,r.a||(r.trat?{trat:r.trat}:null))};
function lembMarcar(r,txt){const L={...(r.c.lemb||{})};const lim=now()-400*DAY;for(const k in L)if(L[k]<lim)delete L[k];L[r.k]=now();r.c.lemb=L;wa(r.c,txt)}
function rRetornos(){const L=retornosList();
  const html=LEMB_GRUPOS.map(([k,t])=>{const it=L.filter(x=>x.tipo===k);if(!it.length)return"";const pend=it.filter(r=>!lembFeito(r)),feitos=it.length-pend.length;
    return`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:6px 0 10px"><div class="eyebrow" style="margin:0">${t} · ${pend.length}${feitos?` <span style="color:var(--ok)">(${feitos} ${feitos>1?"enviadas":"enviada"} ✓)</span>`:""}</div>${pend.length>1?`<button class="btn btn-wa btn-sm" data-seq="${k}" style="margin-left:auto">Enviar uma por uma (${pend.length})</button>`:""}</div>
    <div class="card" style="padding:6px 14px;margin-bottom:20px"><div class="list">${pend.map(r=>`<div class="li"><div class="av sm">${esc(ini(r.c.nome))}</div><div class="t clickable" data-c="${r.c.id}"><b>${esc(r.c.nome)}</b><small style="${r.urg?"color:var(--warn)":""}">${esc(r.txt)}</small></div><button class="btn btn-wa btn-sm" data-rw="${esc(r.k)}|${r.c.id}">Enviar</button></div>`).join("")||`<div class="empty" style="padding:14px 0">Tudo enviado ✓</div>`}</div></div>`}).join("");
  $("#v-retornos").innerHTML=(html?`<p class="muted" style="margin:0 0 16px;max-width:70ch">Cada mensagem já vem escrita. Toque em <b>Enviar</b>: o WhatsApp abre com o texto pronto, é só apertar enviar lá. Depois de enviada, ela sai da lista. Os textos ficam em Mensagens prontas.</p>`:"")+(html||`<div class="card empty">Nenhum lembrete para hoje ✦</div>`);
  const achar=v=>{const[k,cid]=v.split("|");return L.find(r=>r.k===k&&r.c.id===cid)};
  $$("[data-rw]").forEach(b=>b.onclick=()=>{const r=achar(b.dataset.rw);if(!r)return;lembMarcar(r,lembMsg(r));setTimeout(rRetornos,300)});
  $$("[data-seq]").forEach(b=>b.onclick=()=>lembSeq(L.filter(x=>x.tipo===b.dataset.seq&&!lembFeito(x)),(LEMB_GRUPOS.find(g=>g[0]===b.dataset.seq)||[])[1]));
  counts&&counts()}
/* envia uma por uma: mostra a mensagem, abre o WhatsApp e passa para a próxima */
function lembSeq(F,titulo){let i=0,env=0;
  const tela=()=>{if(i>=F.length){$("#mbox").innerHTML=`<button class="xbtn" data-close aria-label="Fechar">${XSVG}</button><h3>Pronto!</h3><p class="muted" style="margin-top:8px">${env} ${env===1?"mensagem aberta":"mensagens abertas"} no WhatsApp${F.length-env?`, ${F.length-env} ${F.length-env===1?"pulada":"puladas"}`:""}.</p><div class="actions" style="margin-top:16px"><button class="btn btn-g" data-close>Fechar</button></div>`;$$("[data-close]",$("#mbox")).forEach(b=>b.onclick=()=>{closeModal();rRetornos()});return}
    const r=F[i];$("#mbox").innerHTML=`<button class="xbtn" data-close aria-label="Fechar">${XSVG}</button>
      <div class="eyebrow">${esc(titulo||"Lembretes")} · ${i+1} de ${F.length}</div><h3 style="margin-top:6px">${esc(r.c.nome)}</h3><div class="muted" style="font-size:13px;margin-top:4px">${esc(r.txt)}${r.c.tel?" · "+esc(telFmt(r.c.tel)):" · sem WhatsApp cadastrado"}</div>
      <div class="form" style="margin-top:14px"><label>Mensagem (pode mudar antes de enviar)<textarea id="sqT" style="height:120px">${esc(lembMsg(r))}</textarea></label></div>
      <div class="actions" style="margin-top:14px;justify-content:space-between"><button class="btn btn-o" id="sqP">Pular</button><button class="btn btn-wa" id="sqE" ${r.c.tel?"":"disabled"}>Abrir no WhatsApp e ir para a próxima</button></div>`;
    $$("[data-close]",$("#mbox")).forEach(b=>b.onclick=()=>{closeModal();rRetornos()});
    $("#sqP").onclick=()=>{i++;tela()};$("#sqE").onclick=()=>{lembMarcar(r,$("#sqT").value);env++;i++;tela()}};
  modal("",tela)}
/* ───────── MENSAGENS ───────── */
function rMsgs(){const M=cfg("msgs");const ex={nome:"Ana Paula",interesse:"Protocolo de Lábios",unidade:"Vila Formosa"};const exA={trat:"Avaliação",inicio:sod(now())+DAY+15*36e5,unidade:"Vila Formosa"};
  $("#v-mensagens").innerHTML=`<p class="muted" style="margin-bottom:14px">Use <b style="color:var(--gold3)">{nome}</b>, <b style="color:var(--gold3)">{tratamento}</b>, <b style="color:var(--gold3)">{unidade}</b>, <b style="color:var(--gold3)">{data}</b> e <b style="color:var(--gold3)">{hora}</b>: o CRM troca pelos dados do paciente.</p>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">${M.map((m,i)=>`<div class="card"><div class="form"><label>Nome<input data-mn="${i}" value="${esc(m.n)}"></label><label>Texto<textarea data-mt="${i}">${esc(m.t)}</textarea></label></div><p class="note" style="margin-top:8px">Exemplo: ${esc(fill(m.t,ex,["confirmar","lembrete"].includes(m.id)?exA:null))}</p></div>`).join("")}</div>
  <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button class="btn btn-o" id="mRes">Restaurar textos originais</button><button class="btn btn-g" id="mSave">Salvar mensagens</button></div>`;
  $("#mSave").onclick=()=>{const N=M.map((m,i)=>({...m,n:$(`[data-mn="${i}"]`).value,t:$(`[data-mt="${i}"]`).value}));DB.putCfg({msgs:N});toast("Mensagens salvas");rMsgs()};
  $("#mRes").onclick=()=>{if(confirm("Voltar aos textos originais?")){DB.putCfg({msgs:MSG_PADRAO});rMsgs()}}}

/* ───────── RELATÓRIOS ───────── */
let REL=90;
/* ───────── ANÚNCIOS (Google Ads) ─────────
   Os números chegam uma vez por dia por um script gratuito que roda dentro do Google Ads e manda para o servidor.
   Ninguém precisa digitar nada; o CRM só lê. */
let ADS=null,ADSP=30,ADSCHAVE="",ADSCFG=false;
const ADS_META={metaContatos:50,metaCPA:26,verbaSemanal:300};
const adsMeta=()=>({...ADS_META,...(S.cfg.ads||{})});
function adsDemo(){const L=[],hoje=new Date();for(let i=59;i>=0;i--){const d=new Date(hoje);d.setDate(d.getDate()-i);const iso=d.toISOString().slice(0,10),f=Math.min(1,(60-i)/21),dom=d.getDay()===0?.45:1;
    const cl=Math.round((9+Math.sin(i)*3+5*f)*dom),cv=Math.max(0,Math.round(cl*(.05+.05*f)+(i%3===0?1:0)));
    L.push({data:iso,campanha:"Pesquisa – Farmácia Grimaldi",impr:cl*14,cliques:cl,custo:+(cl*(2.9-.5*f)).toFixed(2),conv:cv,tipos:{"Ligação":Math.round(cv*.4),"WhatsApp":cv-Math.round(cv*.4)}});
    const c2=Math.round((7+4*f)*dom),v2=Math.max(0,Math.round(c2*.08*f+(i%4===0?1:0)));L.push({data:iso,campanha:"PMax – Metas de loja",impr:c2*40,cliques:c2,custo:+(c2*1.15).toFixed(2),conv:v2,tipos:{"Rota até a loja":v2}})}
  return{dias:L,termos:[["farmácia perto",64,148.2,9],["farmácia aberta domingo",41,96.1,7],["farmácia popular",38,77.4,6],["farmácia delivery",33,90.3,5],["drogaria jardim grimaldi",22,41.8,5],["aplicar injeção farmácia",14,30.9,3],["la roche posay",19,52.6,1],["fralda pampers",17,35.2,0]].map(([termo,cliques,custo,conv])=>({termo,cliques,custo,conv})),ultimo:Date.now()-3*36e5,chave:true,conta:"Drogaria Ita Farma (demonstração)"}}
const ADS_SCRIPT=(url,chave)=>`// Envia as métricas do Google Ads para o CRM, uma vez por dia.
// Onde colar: Google Ads > Ferramentas > Ações em massa > Scripts > botão + > Novo script.
// Depois: Autorizar, Executar uma vez para testar e, em Frequência, escolher "Diariamente".
// Só manda números de campanha (impressões, cliques, custo, conversões) e termos de pesquisa.
var URL = "${url}/ads/receber";
var CHAVE = "${chave}";

function main() {
  var dias = {}, it, r, k;
  it = AdsApp.search("SELECT segments.date, campaign.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS");
  while (it.hasNext()) {
    r = it.next(); k = r.segments.date + "|" + r.campaign.name;
    dias[k] = { data: r.segments.date, campanha: r.campaign.name, impr: +r.metrics.impressions || 0, cliques: +r.metrics.clicks || 0,
      custo: (+r.metrics.costMicros || 0) / 1e6, conv: +r.metrics.conversions || 0, tipos: {} };
  }
  it = AdsApp.search("SELECT segments.date, campaign.name, segments.conversion_action_name, metrics.conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS AND metrics.conversions > 0");
  while (it.hasNext()) {
    r = it.next(); k = r.segments.date + "|" + r.campaign.name;
    if (dias[k]) { var n = r.segments.conversionActionName; dias[k].tipos[n] = (dias[k].tipos[n] || 0) + (+r.metrics.conversions || 0); }
  }
  var termos = {};
  try {
    it = AdsApp.search("SELECT search_term_view.search_term, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date DURING LAST_30_DAYS AND metrics.clicks > 0");
    while (it.hasNext()) {
      r = it.next(); var t = r.searchTermView.searchTerm; termos[t] = termos[t] || { termo: t, cliques: 0, custo: 0, conv: 0 };
      termos[t].cliques += +r.metrics.clicks || 0; termos[t].custo += (+r.metrics.costMicros || 0) / 1e6; termos[t].conv += +r.metrics.conversions || 0;
    }
  } catch (e) { Logger.log("Termos de pesquisa: " + e); }
  var lista = Object.keys(termos).map(function (k) { return termos[k]; }).sort(function (a, b) { return b.cliques - a.cliques; }).slice(0, 50);
  var conta = AdsApp.currentAccount();
  var resp = UrlFetchApp.fetch(URL, { method: "post", contentType: "application/json", headers: { "x-ads-chave": CHAVE }, muteHttpExceptions: true,
    payload: JSON.stringify({ conta: conta.getName(), moeda: conta.getCurrencyCode(), dias: Object.keys(dias).map(function (k) { return dias[k]; }), termos: lista }) });
  Logger.log("CRM respondeu " + resp.getResponseCode() + ": " + resp.getContentText());
}
`;
async function adsCarrega(){if(MODE==="demo"){ADS=ADS||adsDemo();return}try{ADS=await api("/crm/ads",{})}catch(e){ADS={dias:[],termos:[],erro:e.message}}}
function rAds(){const el=$("#v-anuncios");if(!ADS){el.innerHTML=`<div class="card empty">Carregando…</div>`;adsCarrega().then(()=>VIEW==="anuncios"&&rAds());return}
  const M=adsMeta(),adm=isAdmin(),hoje=new Date(),iso=d=>d.toISOString().slice(0,10);
  const de=new Date(hoje);de.setDate(de.getDate()-ADSP);const ini=iso(de);
  const D=(ADS.dias||[]).filter(d=>d.data>ini);const soma=(L,k)=>L.reduce((s,x)=>s+(+x[k]||0),0);
  const custo=soma(D,"custo"),cl=soma(D,"cliques"),im=soma(D,"impr"),cv=soma(D,"conv");
  const cpc=cl?custo/cl:0,cpa=cv?custo/cv:0,ctr=im?100*cl/im:0;
  const fator=ADSP/30.4,metaCv=Math.round(M.metaContatos*fator),verba=M.verbaSemanal*ADSP/7;
  const temDados=(ADS.dias||[]).length>0;
  const kp=(t,v,sub,cor)=>`<div class="card kpi"><span>${t}</span><b style="${cor?`color:${cor}`:""}">${v}</b><em>${sub}</em></div>`;
  const ok=c=>c?"var(--ok)":"var(--warn)";
  // por dia
  const porDia={};D.forEach(d=>{const x=porDia[d.data]||(porDia[d.data]={custo:0,conv:0,cl:0});x.custo+=d.custo;x.conv+=d.conv;x.cl+=d.cliques});
  const dias=[];for(let i=ADSP-1;i>=0;i--){const d=new Date(hoje);d.setDate(d.getDate()-i);const k=iso(d);dias.push({k,...(porDia[k]||{custo:0,conv:0,cl:0})})}
  const W=1000,Hh=200,bw=W/dias.length,mxC=Math.max(1,...dias.map(d=>d.custo)),mxV=Math.max(1,...dias.map(d=>d.conv));
  const passo=Math.ceil(dias.length/(innerWidth<600?4:8));
  const svg=`<svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" style="width:100%;height:200px;display:block;margin-top:10px" role="img" aria-label="Investimento e contatos por dia">
    ${dias.map((d,i)=>{const h=(Hh-16)*d.custo/mxC;return`<rect x="${i*bw+bw*.15}" y="${Hh-h}" width="${bw*.7}" height="${Math.max(0,h)}" fill="var(--gold2)" opacity=".55"><title>${d.k.slice(8)}/${d.k.slice(5,7)}: ${brl(d.custo)} · ${Math.round(d.conv)} contatos</title></rect>`}).join("")}
    <polyline fill="none" stroke="var(--ok)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" points="${dias.map((d,i)=>`${i*bw+bw/2},${Hh-(Hh-16)*d.conv/mxV}`).join(" ")}"/></svg>
    <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--mut);margin-top:6px">${dias.filter((d,i)=>i%passo===0).map(d=>`<span>${d.k.slice(8)}/${d.k.slice(5,7)}</span>`).join("")}</div>`;
  // por campanha
  const camp={};D.forEach(d=>{const x=camp[d.campanha]||(camp[d.campanha]={custo:0,cl:0,cv:0,im:0});x.custo+=d.custo;x.cl+=d.cliques;x.cv+=d.conv;x.im+=d.impr});
  const tipos={};D.forEach(d=>Object.entries(d.tipos||{}).forEach(([k,v])=>tipos[k]=(tipos[k]||0)+v));
  const tipoRows=Object.entries(tipos).sort((a,b)=>b[1]-a[1]);const mxT=Math.max(1,...tipoRows.map(r=>r[1]));
  const T=(ADS.termos||[]).slice(0,12);
  const ult=ADS.ultimo?new Date(ADS.ultimo).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";
  const config=adm?`<details class="card" id="adsCfg" style="margin-top:14px" ${!temDados||ADSCFG||ADSCHAVE?"open":""}><summary style="cursor:pointer;font-weight:600">${temDados?"Ligação com o Google Ads e metas":"Como ligar o Google Ads a esta tela"}</summary>
    <div style="display:grid;gap:14px;margin-top:12px;font-size:13.5px;line-height:1.6">
      ${MODE==="server"?`<ol style="margin:0;padding-left:20px;display:grid;gap:6px">
        <li>Aperte <b>Gerar chave e script</b>. A chave aparece uma vez só, já dentro do script.</li>
        <li>No Google Ads, vá em <b>Ferramentas → Ações em massa → Scripts</b>, clique em <b>+</b> e cole o script.</li>
        <li>Clique em <b>Autorizar</b>, depois em <b>Executar</b>. Os números aparecem aqui em seguida.</li>
        <li>Em <b>Frequência</b>, escolha <b>Diariamente</b>. Pronto: todo dia ele atualiza sozinho.</li></ol>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn btn-g btn-sm" id="adsK">${ADS.chave?"Gerar nova chave e script":"Gerar chave e script"}</button>${ADS.chave?`<span class="muted" style="font-size:12.5px">Já existe uma chave. Gerar outra desliga a antiga: troque no script também.</span>`:""}</div>
      ${ADSCHAVE?`<label style="display:grid;gap:6px">Script para colar no Google Ads<textarea id="adsS" readonly style="height:180px;font-family:ui-monospace,monospace;font-size:12px">${esc(ADS_SCRIPT(SESS.api.replace(/\/$/,""),ADSCHAVE))}</textarea></label><div><button class="btn btn-o btn-sm" id="adsC">Copiar script</button></div>`:""}`:`<div class="muted">No modo demonstração os números são de exemplo. Com o servidor, esta parte mostra o script para colar no Google Ads.</div>`}
      <div class="form"><div class="f2" style="grid-template-columns:repeat(3,1fr)"><label>Meta de contatos por mês<input id="adsM1" inputmode="numeric" value="${M.metaContatos}"></label><label>Custo máximo por contato (R$)<input id="adsM2" inputmode="decimal" value="${M.metaCPA}"></label><label>Verba por semana (R$)<input id="adsM3" inputmode="decimal" value="${M.verbaSemanal}"></label></div>
      <div style="margin-top:10px"><button class="btn btn-g btn-sm" id="adsMs">Salvar metas</button></div></div></div></details>`:"";
  el.innerHTML=`<div class="filters">${[7,30,90].map(d=>`<button class="chip ${ADSP===d?"on":""}" data-ap="${d}">${d} dias</button>`).join("")}${ult?`<span class="muted" style="margin-left:auto;font-size:12.5px">Atualizado em ${ult}${ADS.conta?" · "+esc(ADS.conta):""}</span>`:""}</div>
  ${temDados?`<div class="grid kpis">
    ${kp("Investido",brl(custo),`de ${brl(verba)} previstos no período`)}
    ${kp("Contatos",String(Math.round(cv)),`meta ${metaCv} no período`,ok(cv>=metaCv))}
    ${kp("Custo por contato",cv?brl(cpa):"—",`meta até ${brl(M.metaCPA)}`,cv?ok(cpa<=M.metaCPA):"")}
    ${kp("Cliques",String(Math.round(cl)),`R$ ${cpc.toFixed(2).replace(".",",")} por clique · ${ctr.toFixed(1).replace(".",",")}% de quem viu clicou`)}</div>
  <div class="card" style="margin-top:14px"><h3>Investimento e contatos por dia</h3><div class="sub"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:var(--gold2);opacity:.55;vertical-align:middle"></span> investido &nbsp; <span style="display:inline-block;width:14px;height:2px;background:var(--ok);vertical-align:middle"></span> contatos (ligação, WhatsApp e rota)</div>${svg}</div>
  <div class="grid row3" style="margin-top:14px;grid-template-columns:1.4fr 1fr">
    <div class="card"><h3>Por campanha</h3><div style="overflow-x:auto"><table class="tbl" style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left;color:var(--mut)"><th style="padding:6px 4px">Campanha</th><th style="padding:6px 4px;text-align:right">Investido</th><th style="padding:6px 4px;text-align:right">Cliques</th><th style="padding:6px 4px;text-align:right">Contatos</th><th style="padding:6px 4px;text-align:right">Custo/contato</th></tr></thead>
      <tbody>${Object.entries(camp).sort((a,b)=>b[1].custo-a[1].custo).map(([n,x])=>`<tr style="border-top:1px solid var(--line)"><td style="padding:8px 4px">${esc(n)}</td><td style="padding:8px 4px;text-align:right">${brl(x.custo)}</td><td style="padding:8px 4px;text-align:right">${Math.round(x.cl)}</td><td style="padding:8px 4px;text-align:right">${Math.round(x.cv)}</td><td style="padding:8px 4px;text-align:right;color:${x.cv?ok(x.custo/x.cv<=M.metaCPA):"var(--warn)"}">${x.cv?brl(x.custo/x.cv):"—"}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><h3>Tipo de contato</h3><div class="hbars">${tipoRows.map(([k,v])=>`<div class="hb"><span>${esc(k)}</span><b>${Math.round(v)}</b><i style="--w:${100*v/mxT}%"></i></div>`).join("")||`<div class="empty">Sem contatos no período</div>`}</div></div></div>
  <div class="card" style="margin-top:14px"><h3>O que as pessoas pesquisaram</h3><div class="sub">Últimos 30 dias. Termo com muito clique e nenhum contato é candidato a palavra negativa.</div><div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left;color:var(--mut)"><th style="padding:6px 4px">Pesquisa</th><th style="padding:6px 4px;text-align:right">Cliques</th><th style="padding:6px 4px;text-align:right">Custo</th><th style="padding:6px 4px;text-align:right">Contatos</th></tr></thead>
    <tbody>${T.map(t=>`<tr style="border-top:1px solid var(--line)"><td style="padding:8px 4px">${esc(t.termo)}${t.cliques>=15&&!t.conv?` <span style="color:var(--warn);font-size:12px">· sem contato</span>`:""}</td><td style="padding:8px 4px;text-align:right">${Math.round(t.cliques)}</td><td style="padding:8px 4px;text-align:right">${brl(t.custo)}</td><td style="padding:8px 4px;text-align:right">${Math.round(t.conv)}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">Sem termos ainda</td></tr>`}</tbody></table></div></div>`
  :`<div class="card empty" style="text-align:left;line-height:1.6">Nenhum número do Google Ads chegou ainda.${adm?" Siga os passos abaixo quando a conta de anúncios estiver criada.":" Peça ao administrador para ligar o Google Ads."}${ADS.erro?`<br><span style="color:var(--warn)">${esc(ADS.erro)}</span>`:""}</div>`}
  ${config}`;
  $$("[data-ap]").forEach(b=>b.onclick=()=>{ADSP=+b.dataset.ap;rAds()});
  const k=$("#adsK");if(k)k.onclick=async()=>{if(ADS.chave&&!confirm("Gerar uma chave nova? A antiga para de funcionar e o script no Google Ads precisa ser trocado."))return;try{const r=await api("/crm/ads-chave",{});ADSCHAVE=r.chave;ADS.chave=true;rAds();toast("Script pronto: copie e cole no Google Ads")}catch(e){toast(e.message)}};
  const c=$("#adsC");if(c)c.onclick=async()=>{const t=$("#adsS");t.focus();t.select();let ok=false;try{ok=document.execCommand("copy")}catch{}if(!ok)try{await navigator.clipboard.writeText(t.value);ok=true}catch{}toast(ok?"Script copiado":"Selecione o texto e aperte Ctrl+C")};
  const ms=$("#adsMs");if(ms)ms.onclick=async()=>{const n=v=>Math.max(0,+String(v).replace(/\./g,"").replace(",",".")||0);await DB.putCfg({ads:{metaContatos:Math.round(n($("#adsM1").value)),metaCPA:n($("#adsM2").value),verbaSemanal:n($("#adsM3").value)}});ADSCFG=true;toast("Metas salvas");rAds()}}
function rRel(){const T=now(),de=T-REL*DAY;const C=S.contatos.filter(c=>c.criado>=de);const TR=S.contatos.flatMap(c=>(c.trats||[]).map(t=>({...t,c}))).filter(t=>t.data>=de);
  const fat=TR.reduce((s,t)=>s+(+t.valor||0),0);const pac=new Set(TR.map(t=>t.c.id)).size;const tk=pac?fat/pac:0;
  const ag=S.agenda.filter(a=>a.inicio>=de&&a.inicio<T&&a.status!=="cancelado");const comp=ag.length?Math.round(100*ag.filter(a=>a.status==="compareceu").length/ag.length):0;
  const conv=C.length?Math.round(100*C.filter(c=>c.etapa==="fechado").length/C.length):0;
  const grp=(arr,key,val=()=>1)=>{const m={};arr.forEach(x=>{const k=key(x);if(k)m[k]=(m[k]||0)+val(x)});return Object.entries(m).sort((a,b)=>b[1]-a[1])};
  const bars=(rows,fmtv=v=>v,color)=>{const mx=Math.max(1,...rows.map(r=>r[1]));return`<div class="hbars">${rows.slice(0,8).map(([k,v])=>`<div class="hb"><span>${esc(k)}</span><b>${fmtv(v)}</b><i style="--w:${100*v/mx}%;${color?`--c:${color}`:""}"></i></div>`).join("")||`<div class="empty">Sem dados no período</div>`}</div>`};
  const porOrigem=grp(C,c=>ORIGENS[c.origem]);const vendOrigem=grp(TR,t=>ORIGENS[t.c.origem],t=>+t.valor||0);
  const appRec=grp(C.filter(c=>c.origem==="app"),c=>RECURSOS[c.recurso]||"App");
  const appFech=C.filter(c=>c.origem==="app");const appConv=appFech.length?Math.round(100*appFech.filter(c=>c.etapa==="fechado").length/appFech.length):0;
  const porTrat=grp(TR,t=>t.trat,t=>+t.valor||0);const porUni=grp(TR,t=>t.unidade,t=>+t.valor||0);const perd=grp(S.contatos.filter(c=>c.etapa==="perdido"&&c.criado>=de),c=>c.motivo||"Sem motivo");
  const meses=[...Array(6)].map((_,i)=>{const d=new Date();d.setDate(1);d.setHours(0,0,0,0);d.setMonth(d.getMonth()-5+i);const e=new Date(d);e.setMonth(e.getMonth()+1);
    return{n:d.toLocaleDateString("pt-BR",{month:"short"}).replace(".",""),v:S.contatos.flatMap(c=>c.trats||[]).filter(t=>t.data>=d.getTime()&&t.data<e.getTime()).reduce((s,t)=>s+(+t.valor||0),0)}});const mx=Math.max(1,...meses.map(m=>m.v));
  $("#v-relatorios").innerHTML=`<div class="filters">${[30,90,180,365].map(d=>`<button class="chip ${REL===d?"on":""}" data-rp="${d}">${d===365?"12 meses":d+" dias"}</button>`).join("")}</div>
  <div class="grid kpis"><div class="card kpi"><span>Faturamento</span><b data-n="${Math.round(fat)}" data-brl>0</b><em>${TR.length} procedimentos</em></div><div class="card kpi"><span>Ticket médio por paciente</span><b data-n="${Math.round(tk)}" data-brl>0</b><em>${pac} pacientes atendidos</em></div><div class="card kpi"><span>Conversão de leads</span><b data-n="${conv}" data-pct>0</b><em>${C.length} leads no período</em></div><div class="card kpi"><span>Comparecimento</span><b data-n="${comp}" data-pct>0</b><em>${ag.length} horários passados</em></div></div>
  <div class="card" style="margin-top:14px"><h3>Faturamento por mês</h3><div class="sub">Últimos 6 meses</div><div style="display:flex;align-items:flex-end;gap:14px;height:190px;padding-top:10px">${meses.map(m=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:8px;height:100%;justify-content:flex-end"><small style="font-size:11px;color:var(--mut)">${m.v?brl(m.v).replace(/\s/g," "):""}</small><div style="width:100%;max-width:64px;height:${Math.max(2,100*m.v/mx)}%;border-radius:10px 10px 4px 4px;background:linear-gradient(180deg,var(--gold3),var(--gold2) 60%,#8a6f2b)"></div><span style="font-size:12px;text-transform:capitalize">${m.n}</span></div>`).join("")}</div></div>
  <div class="grid row3" style="margin-top:14px">
    <div class="card"><h3>Leads por origem</h3><div class="sub">De onde as pessoas chegam</div>${bars(porOrigem)}</div>
    <div class="card"><h3>Vendas por origem</h3><div class="sub">Quanto cada canal trouxe em R$</div>${bars(vendOrigem,brl,"#4fbf8b")}</div>
    <div class="card"><h3>O app vende?</h3><div class="sub">${appFech.length} leads do app · ${appConv}% fecharam</div>${bars(appRec,v=>v,"#f5e6b8")}</div>
    <div class="card"><h3>Mais vendidos</h3><div class="sub">Procedimentos em R$</div>${bars(porTrat,brl)}</div>
    <div class="card"><h3>Por unidade</h3><div class="sub">Vila Formosa × Vila Diva</div>${bars(porUni,brl,"#7aa8e0")}</div>
    <div class="card"><h3>Por que perdemos</h3><div class="sub">Motivos marcados no funil</div>${bars(perd,v=>v,"#e07a6a")}</div>
  </div>
  <div class="card" style="margin-top:14px;padding:0;overflow:auto"><div style="padding:18px 20px 6px"><h3>De onde vêm os pacientes</h3><div class="sub">Quantos chegaram por cada canal, quantos fecharam e quanto cada canal faturou no período</div></div>
   <table class="tbl"><thead><tr><th>Origem</th><th>Chegaram</th><th>Fecharam</th><th>Conversão</th><th>Faturamento</th><th class="hide-m">Por paciente que fechou</th></tr></thead><tbody>${Object.entries(ORIGENS).map(([k,n])=>{const L=C.filter(c=>c.origem===k),f=L.filter(c=>c.etapa==="fechado").length,v=TR.filter(t=>t.c.origem===k).reduce((s,t)=>s+(+t.valor||0),0),pc=new Set(TR.filter(t=>t.c.origem===k).map(t=>t.c.id)).size;return{k,n,l:L.length,f,v,pc}}).filter(x=>x.l||x.v).sort((a,b)=>b.v-a.v||b.l-a.l).map(x=>`<tr><td><span class="pill ${ORIG_CLS[x.k]||"p-out"}"><i></i>${esc(x.n)}</span></td><td>${x.l}</td><td>${x.f}</td><td>${x.l?Math.round(100*x.f/x.l)+"%":"—"}</td><td><b style="font-weight:600">${brl(x.v)}</b></td><td class="hide-m">${x.pc?brl(x.v/x.pc):"—"}</td></tr>`).join("")||`<tr><td colspan="6" class="empty">Sem dados no período</td></tr>`}</tbody></table></div>`;
  $$("[data-rp]").forEach(b=>b.onclick=()=>{REL=+b.dataset.rp;rRel()});countUp($("#v-relatorios"));
}

/* ───────── CONFIGURAÇÕES ───────── */
function rConfig(){const RD=cfg("retorno");const admin=MODE==="demo"||S.me?.papel==="admin";
  $("#v-config").innerHTML=`<div class="grid row2">
  <div class="card"><h3>Conexão</h3><div class="sub">${MODE==="demo"?"Modo demonstração: os dados ficam só neste navegador.":"Ligado ao servidor da clínica: todos da equipe veem os mesmos dados."}</div>
    ${MODE==="demo"?`<p class="note" style="margin-bottom:12px">Para usar de verdade, publique o servidor (LEIA-ME) e entre com o usuário da clínica. Os leads do app passam a cair aqui sozinhos.</p><div class="actions"><button class="btn btn-g btn-sm" id="cfServer">Entrar no servidor</button><button class="btn btn-o btn-sm" id="cfReset">Recriar dados de exemplo</button></div>`:`<p class="muted" style="font-size:12.5px;margin-bottom:12px">Servidor: ${esc(SESS.api)}<br>Usuário: ${esc(S.me?.nome)} (${S.me?.papel==="admin"?"administrador":"equipe"})</p>`}
    <div class="actions" style="margin-top:6px">${isAdmin()?`<button class="btn btn-o btn-sm" id="cfBackup">Baixar cópia de segurança</button>`:""}<button class="btn btn-o btn-sm" id="cfOut">Sair</button></div></div>
  <div class="card"><h3>Equipe</h3><div class="sub">Quem pode entrar no CRM</div>
    ${MODE==="server"?`<div class="list">${S.users.map(u=>`<div class="li"><div class="av sm">${esc(ini(u.nome))}</div><div class="t"><b>${esc(u.nome)}</b><small>${esc(u.email)} · ${u.papel==="admin"?"administrador":"equipe"}</small></div>${admin&&u.email!==S.me?.email?`<button class="btn btn-o btn-x btn-sm" data-udel="${esc(u.email)}">Remover</button>`:""}</div>`).join("")}</div>
    ${admin?`<div class="form" style="margin-top:12px"><div class="f2"><input id="uNome" placeholder="Nome"><input id="uEmail" placeholder="E-mail"></div><div class="f2"><input id="uPass" type="password" placeholder="Senha (8+, letras e números)"><select id="uPapel"><option value="equipe">Equipe (recepção)</option><option value="admin">Administrador</option></select></div><button class="btn btn-g btn-sm" id="uAdd" style="justify-self:end">Adicionar pessoa</button></div>`:""}`
    :`<p class="note">No servidor, cada pessoa da equipe tem o seu login. A recepção vê funil, agenda e pacientes; o administrador também gerencia a equipe.</p>`}</div>
  </div>
  ${MODE==="server"?`<div class="grid row2" style="margin-top:14px"><div class="card"><h3>Minha senha</h3><div class="sub">Use pelo menos 8 caracteres, com letras e números</div>
    <div class="form"><input id="pwA" type="password" placeholder="Senha atual" autocomplete="current-password"><div class="f2"><input id="pwN" type="password" placeholder="Nova senha" autocomplete="new-password"><input id="pwN2" type="password" placeholder="Repita a nova senha" autocomplete="new-password"></div></div>
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn btn-g btn-sm" id="pwGo">Trocar senha</button></div></div>
    <div class="card"><h3>Segurança</h3><div class="sub">Como os dados dos pacientes ficam protegidos</div><div class="rules">
    <div>Cada pessoa da equipe tem o próprio login. Remover alguém corta o acesso na hora</div><div>Senhas guardadas cifradas: nem o administrador consegue vê-las</div>
    <div>Depois de ${BLOQUEIO_MIN} minutos sem uso, o CRM bloqueia e pede a senha de novo</div><div>Muitas senhas erradas seguidas bloqueiam novas tentativas por 15 minutos</div>
    <div>Só o administrador apaga fichas e exporta os dados</div><div>Os dados ficam no servidor, não no computador: nenhuma ficha de paciente fica salva no PC</div></div></div></div>`:""}
  <div class="card" style="margin-top:14px"><h3>Prazos de retorno</h3><div class="sub">Quantos dias depois do procedimento o CRM avisa para chamar o paciente · <b style="color:var(--warn)">confirmar com o Dr. Malcolm</b></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px">${TRATS.filter(t=>t!=="Avaliação").map(t=>`<label class="form" style="display:grid;grid-template-columns:1fr 78px;align-items:center;gap:8px;font-size:12.5px;color:var(--txt)">${esc(t)}<input data-rd="${esc(t)}" inputmode="numeric" value="${RD[t]||""}" placeholder="—" style="height:36px;text-align:center"></label>`).join("")}</div>
    <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-g btn-sm" id="rdSave">Salvar prazos</button></div></div>
  <div class="card" style="margin-top:14px"><h3>Tutorial</h3><div class="sub">O passo a passo de cada aba, para quem está começando</div><div class="actions"><button class="btn btn-g btn-sm" id="tuBtn">Ver o tutorial</button></div></div>
  <div class="card" style="margin-top:14px" id="prBox"><h3>Procedimentos</h3><div class="sub">A lista que aparece no funil, na agenda, na ficha e nos relatórios. Acrescente os que faltam ou tire os que a clínica não faz</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px">${TRATS.filter(t=>t!=="Avaliação").map(t=>`<span class="chip on" style="cursor:default;display:inline-flex;align-items:center;gap:8px;padding-right:6px">${esc(t)}<button data-prx="${esc(t)}" title="Tirar ${esc(t)} da lista" aria-label="Tirar ${esc(t)} da lista" style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:rgba(0,0,0,.25);color:inherit;font-size:14px;line-height:1">×</button></span>`).join("")}</div>
    <div class="form" style="margin-top:14px"><div class="f2"><label>Novo procedimento<input id="prN" maxlength="60" placeholder="Ex.: Fios de PDO"></label><label>Retorno em quantos dias (opcional)<input id="prD" inputmode="numeric" placeholder="Ex.: 180"></label></div></div>
    <div class="actions" style="justify-content:flex-end;margin-top:10px">${((S.cfg.trats||{}).ocultos||[]).length?`<button class="btn btn-o btn-sm" id="prRes">Trazer de volta os ${(S.cfg.trats.ocultos).length} que foram tirados</button>`:""}<button class="btn btn-g btn-sm" id="prAdd">Adicionar procedimento</button></div>
    <p class="note" style="margin-top:10px">Tirar da lista não apaga nada: o que já foi registrado nas fichas continua lá com o nome antigo. Para a Muse falar de um procedimento novo, descreva-o em Muse → Informações extras.</p></div>
  ${gcalCard()}
  ${noPrograma()?`<div class="card" style="margin-top:14px"><h3>Programa</h3><div class="sub" id="progSub">${progTexto()}</div><div class="actions"><button class="btn btn-o btn-sm" id="progBusca">Procurar atualização agora</button></div></div>`:""}`;
  const on=(id,f)=>{const e=$("#"+id);if(e)e.onclick=f};
  on("cfServer",()=>sair());
  on("cfReset",()=>{if(confirm("Apagar os dados de exemplo e criar outros?")){LS.del("crm_demo_v2");location.reload()}});
  on("cfOut",()=>sair());
  on("cfBackup",()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({contatos:S.contatos,agenda:S.agenda,cfg:S.cfg},null,1)],{type:"application/json"}));a.download=`crm-backup-${new Date().toISOString().slice(0,10)}.json`;a.click()});
  on("pwGo",async()=>{const a=$("#pwA").value,n=$("#pwN").value;if(n!==$("#pwN2").value)return toast("As duas senhas novas não são iguais");
    try{await api("/crm/senha",{atual:a,nova:n});toast("Senha trocada");$("#pwA").value=$("#pwN").value=$("#pwN2").value=""}catch(e){toast(e.message)}});
  on("progBusca",async()=>{toast("Procurando atualização…");const i=await progInfo("procurar");const s=$("#progSub");if(s)s.textContent=progTexto();
    const r=i?.ultima?.resultado;
    if(r==="pronta")progFaixa(true);else toast(r==="em-dia"?"O CRM já está na versão mais nova":r==="precisa-instalador"?"Essa atualização precisa do instalador novo do programa":r==="recusada"?"Atualização recusada por segurança. Avise quem cuida do CRM":"Não consegui procurar agora. Confira a internet")});
  if(noPrograma()&&!progInfo.i)progInfo().then(()=>{const s=$("#progSub");if(s)s.textContent=progTexto()});
  bindGcal();on("tuBtn",()=>tourAbrir());
  const trCfg=()=>({extras:[...((S.cfg.trats||{}).extras||[])],ocultos:[...((S.cfg.trats||{}).ocultos||[])]});
  on("prAdd",async()=>{const n=$("#prN").value.replace(/\s+/g," ").trim();if(n.length<2)return toast("Digite o nome do procedimento");
    const x=trCfg(),igual=t=>t.toLowerCase()===n.toLowerCase();if(TRATS.some(igual))return toast("Esse procedimento já está na lista");
    const orig=TRATS_PADRAO.find(igual);if(orig)x.ocultos=x.ocultos.filter(t=>t!==orig);else{if(x.extras.length>=60)return toast("Limite de 60 procedimentos novos");x.extras.push(n)}
    const d=+digits($("#prD").value);await DB.putCfg({trats:x,...(d?{retorno:{...cfg("retorno"),[orig||n]:d}}:{})});toast("Procedimento adicionado");rConfig()});
  $$("[data-prx]").forEach(b=>b.onclick=async()=>{const n=b.dataset.prx;if(!confirm(`Tirar “${n}” da lista? O que já foi registrado continua nas fichas.`))return;
    const x=trCfg();if(TRATS_PADRAO.includes(n)){if(!x.ocultos.includes(n))x.ocultos.push(n)}else x.extras=x.extras.filter(t=>t!==n);await DB.putCfg({trats:x});toast("Tirado da lista");rConfig()});
  on("prRes",async()=>{const x=trCfg();x.ocultos=[];await DB.putCfg({trats:x});toast("Procedimentos de volta na lista");rConfig()});
  on("rdSave",()=>{const R={};$$("[data-rd]").forEach(i=>{const v=+digits(i.value);if(v)R[i.dataset.rd]=v});DB.putCfg({retorno:R});toast("Prazos salvos")});
  on("uAdd",async()=>{try{await api("/crm/usuarios",{nome:$("#uNome").value.trim(),email:$("#uEmail").value.trim(),senha:$("#uPass").value,papel:$("#uPapel").value});const d=await api("/crm/dados");S.users=d.users;toast("Pessoa adicionada");rConfig()}catch(e){toast(e.message)}});
  $$("[data-udel]").forEach(b=>b.onclick=async()=>{if(!confirm("Remover acesso de "+b.dataset.udel+"?"))return;try{await api("/crm/usuarios",{email:b.dataset.udel,remover:true});S.users=S.users.filter(u=>u.email!==b.dataset.udel);rConfig()}catch(e){toast(e.message)}});
}

/* ───────── MUSE · CONVERSAS DO WHATSAPP ───────── */
const CONV={};let CV={id:null,f:"todas"};
const museOn=()=>(S.cfg.muse||{}).ligada!==false;
const temConversa=c=>!!(c.ultimaMsg||(S.msgs&&S.msgs[c.id]?.length));
const ALERTA={urgente:"⚠ Urgente",agendar:"Quer agendar",humano:"Pediu atendimento"};
const alPill=c=>c.alerta?`<span class="al al-${esc(c.alerta)}">${ALERTA[c.alerta]||esc(c.alerta)}</span>`:"";
const precisa=c=>!!c.alerta||(c.modo==="humano"&&c.prevDe==="paciente");
function getMsgs(cid){return MODE==="demo"?(S.msgs[cid]||[]):(CONV[cid]||[])}
async function loadConv(cid){const c=byC(cid);if(MODE==="server"){try{const d=await api("/crm/conversa?cid="+encodeURIComponent(cid));CONV[cid]=d.msgs}catch(e){toast(e.message)}}
  if(c&&c.naoLidas){c.naoLidas=0;if(MODE==="demo")DB.saveDemo();counts()}}
function pushMsg(cid,m){if(MODE==="demo"){(S.msgs[cid]=S.msgs[cid]||[]).push(m);}else (CONV[cid]=CONV[cid]||[]).push(m)}
function resumo(c,m){c.ultimaMsg=m.t;c.prev=m.txt.slice(0,140);c.prevDe=m.de;if(m.de==="paciente")c.ultimaIn=m.t}
async function sendMsg(c,txt){txt=txt.trim();if(!txt)return;
  if(MODE==="server"){try{const d=await api("/crm/enviar",{cid:c.id,texto:txt});pushMsg(c.id,d.msg);Object.assign(c,d.contato)}catch(e){return toast(e.message)}}
  else{const m={id:uid(),cid:c.id,t:now(),de:"equipe",txt,by:S.me?.nome||"Recepção"};pushMsg(c.id,m);resumo(c,m);if(c.modo!=="humano")c.hist.push({t:now(),tipo:"wa",txt:"Recepção assumiu a conversa · Muse pausada",by:S.me?.nome||"Recepção"});c.modo="humano";c.alerta="";DB.put("contatos",c)}
  drawChat();counts()}
async function setModo(c,modo){
  if(MODE==="server"){try{const d=await api("/crm/modo",{cid:c.id,modo});Object.assign(c,d.contato)}catch(e){return toast(e.message)}}
  else{c.modo=modo;if(modo==="muse")c.alerta="";c.hist.push({t:now(),tipo:"wa",txt:modo==="muse"?"Conversa devolvida para a Muse":"Recepção assumiu a conversa · Muse pausada",by:S.me?.nome||"Recepção"});DB.put("contatos",c)}
  toast(modo==="muse"?"A Muse volta a responder esta conversa":"Você assumiu: a Muse não responde mais aqui");drawChat();counts()}

/* respostas de demonstração (no servidor quem responde é a IA de verdade) */
function demoMuse(txt,c){const t=txt.toLowerCase();const pn=(c?.nome||"").split(" ")[0];const oi=pn?pn+", ":"";
  if(/d[oó]i|roxo|arroxead|inchad|febre|vermelh|falta de ar|vis[aã]o|al[eé]rgi|pus/.test(t))return{resposta:`${oi}sinto muito! Por favor, procure atendimento agora mesmo. Se for grave, ligue 192 ou vá ao pronto-socorro. Já avisei a equipe do Dr. Malcolm para falar com você imediatamente.`,urgente:true,passar_humano:true,motivo:"Relatou sintoma depois de procedimento"};
  if(/marcar|agendar|agenda|hor[aá]rio|vaga|consulta|avalia/.test(t)){const un=/diva/.test(t)?"Vila Diva":/formosa/.test(t)?"Vila Formosa":"";const pref=((t.match(/(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)(-feira)?( de manh[ãa]| [àa] tarde| de tarde| [àa] noite)?/)||[])[0]||"");
    return{resposta:`Perfeito${pn?", "+pn:""}! ${un?`Anotei a unidade ${un}${pref?` e ${pref}`:""}.`:"Qual unidade fica melhor: Vila Formosa ou Vila Diva?"} A equipe vai confirmar o horário com você em instantes 💛`,quer_agendar:true,unidade:un,preferencia_horario:pref,motivo:"Quer agendar avaliação"}}
  if(/pre[cç]o|valor|quanto custa|custa/.test(t))return{resposta:`O valor é definido na avaliação, porque o Dr. Malcolm planeja a quantidade e a técnica para cada pessoa. Quer que eu veja um horário de avaliação para você?`};
  if(/l[aá]bio/.test(t))return{resposta:`O Protocolo de Lábios usa ácido hialurônico para dar contorno, hidratação e volume na medida certa. Leva cerca de 40 minutos, com inchaço nos primeiros 2 a 3 dias, e dura em média de 6 a 12 meses. Quer agendar uma avaliação?`,interesse:"Protocolo de Lábios"};
  if(/botox|toxina|ruga/.test(t))return{resposta:`A toxina botulínica suaviza as rugas de expressão mantendo a sua expressão natural. O efeito começa entre 3 e 7 dias e dura em média de 4 a 6 meses. Posso te ajudar a marcar uma avaliação?`,interesse:"Toxina Botulínica"};
  if(/endere[cç]o|onde fica|unidade|local/.test(t))return{resposta:`Temos duas unidades em São Paulo:\n• Vila Formosa: Av. Regente Feijó, 944\n• Vila Diva: Av. Sapopemba, 4255, sala 04\nQual fica melhor para você?`};
  if(/atendente|pessoa|humano|falar com algu/.test(t))return{resposta:`Claro! Já chamei alguém da equipe para falar com você 😊`,passar_humano:true,motivo:"Pediu para falar com uma pessoa"};
  return{resposta:`Oi${pn?", "+pn:""}! Eu sou a Muse, assistente do Dr. Malcolm ✨ Posso tirar dúvidas sobre os tratamentos ou ver um horário de avaliação. Em que posso te ajudar?`}}
function aplicaDemo(c,r){const m={id:uid(),cid:c.id,t:now(),de:"muse",txt:r.resposta};pushMsg(c.id,m);resumo(c,m);
  const notes=[];if(r.interesse&&c.interesse!==r.interesse){c.interesse=r.interesse;notes.push("interesse: "+r.interesse)}if(r.unidade&&c.unidade!==r.unidade){c.unidade=r.unidade;notes.push("unidade: "+r.unidade)}if(r.preferencia_horario){c.preferencia=r.preferencia_horario;notes.push("prefere: "+r.preferencia_horario)}
  if(notes.length)c.hist.push({t:now(),tipo:"muse",txt:"Muse anotou "+notes.join(" · "),by:"Muse"});
  if(c.etapa==="novo")c.etapa="conversa";
  if(r.urgente){c.alerta="urgente";c.modo="humano";c.hist.push({t:now(),tipo:"muse",txt:"⚠ URGENTE: "+r.motivo,by:"Muse"});ping()}
  else if(r.quer_agendar||r.passar_humano){c.alerta=r.quer_agendar?"agendar":"humano";c.modo="humano";c.hist.push({t:now(),tipo:"muse",txt:(r.quer_agendar?"Quer agendar":"Pediu atendimento")+" · Muse passou para a recepção",by:"Muse"});ping()}
  DB.put("contatos",c)}
function demoPaciente(c,txt){const m={id:uid(),cid:c.id,t:now(),de:"paciente",txt};pushMsg(c.id,m);resumo(c,m);if(CV.id!==c.id)c.naoLidas=(c.naoLidas||0)+1;DB.put("contatos",c);drawChat();counts();
  if(!museOn()||c.modo==="humano")return;setTimeout(()=>{CV.typing=c.id;drawChat()},500);
  setTimeout(()=>{CV.typing=null;aplicaDemo(c,demoMuse(txt,c));drawChat();counts();if(VIEW==="conversas")rConvList()},2100)}

function rConversas(){const el=$("#v-conversas");
  if(!$(".cv",el))el.innerHTML=`<div class="cv" id="cv"><div class="cv-l"><div class="filters" id="cvF"></div><div class="cv-items" id="cvItems"></div></div><div class="cv-r" id="cvR"></div></div>`;
  rConvList();drawChat()}
function rConvList(){const box=$("#cvItems");if(!box)return;const all=S.contatos.filter(temConversa);
  const F={todas:["Todas",()=>true],precisa:["Precisam de você",precisa],muse:["Muse atendendo",c=>c.modo!=="humano"]};
  $("#cvF").innerHTML=Object.entries(F).map(([k,[n,f]])=>`<button class="chip ${CV.f===k?"on":""}" data-cvf="${k}">${n} · ${all.filter(f).length}</button>`).join("");
  $$("[data-cvf]").forEach(b=>b.onclick=()=>{CV.f=b.dataset.cvf;rConvList()});
  const L=all.filter(F[CV.f][1]).sort((a,b)=>(b.alerta==="urgente")-(a.alerta==="urgente")||(b.ultimaMsg||0)-(a.ultimaMsg||0));
  box.innerHTML=L.map(c=>`<div class="cvi ${CV.id===c.id?"on":""}" data-cv="${c.id}"><div class="av sm">${esc(ini(c.nome||"✦"))}</div><div class="t"><b><span>${esc(nomeDe(c))}</span>${alPill(c)}</b><p>${c.prevDe==="muse"?"<em>✦ Muse:</em> ":c.prevDe==="equipe"?"<em>Você:</em> ":""}${esc(c.prev||"")}</p></div><div class="rt">${c.ultimaMsg?(sod(c.ultimaMsg)===sod(now())?hfmt(c.ultimaMsg):dfmt(c.ultimaMsg)):""}${c.naoLidas?`<span class="unr">${c.naoLidas}</span>`:`<span class="md ${c.modo!=="humano"?"muse":""}">${c.modo!=="humano"?"✦ Muse":"Recepção"}</span>`}</div></div>`).join("")||`<div class="empty">Nenhuma conversa aqui.</div>`;
  $$("[data-cv]",box).forEach(d=>d.onclick=()=>openChat(d.dataset.cv))}
async function openChat(id){CV.id=id;$("#cv")?.classList.add("open");drawChat();await loadConv(id);drawChat();rConvList()}
function chatHTML(c,compact){const M=getMsgs(c.id);let last=0,b="";
  for(const m of M){if(sod(m.t)!==last){last=sod(m.t);const d=sod(now())-last;b+=`<div class="dsep">${d===0?"Hoje":d===DAY?"Ontem":dfmt(m.t,{day:"2-digit",month:"long"})}</div>`}
    b+=`<div class="bub ${m.de}">${m.de==="muse"?'<span class="who">✦ MUSE</span>':m.de==="equipe"?`<span class="who">${esc(m.by||"Equipe")}</span>`:""}${esc(m.txt)}<small>${hfmt(m.t)}</small></div>`}
  if(CV.typing===c.id)b+=`<div class="typing">✦ Muse está escrevendo…</div>`;
  const ban=c.alerta==="urgente"?`<div class="ch-ban urgente"><b>⚠ Possível intercorrência.</b> A Muse orientou procurar atendimento. Ligue para o paciente agora.${c.tel?`<a class="btn btn-sm" style="background:#e07a6a;color:#fff;text-decoration:none" href="tel:+55${digits(c.tel)}">Ligar</a>`:""}<button class="btn btn-o btn-sm" data-ok-al>Resolvido</button></div>`
    :c.alerta==="agendar"?`<div class="ch-ban agendar"><b>Quer agendar.</b> ${c.preferencia?"Prefere "+esc(c.preferencia)+". ":""}${c.unidade?"Unidade "+esc(c.unidade)+".":""}<button class="btn btn-g btn-sm" data-ag-al>Marcar horário</button></div>`
    :c.alerta==="humano"?`<div class="ch-ban humano"><b>Pediu atendimento da equipe.</b> A Muse está pausada nesta conversa.</div>`:"";
  const fora=MODE==="server"&&c.ultimaIn&&now()-c.ultimaIn>24*36e5;
  return`${ban}${(c.interesse||c.preferencia)&&!compact?`<div class="ch-note">${c.interesse?`<span class="pill p-app"><i></i>${esc(c.interesse)}</span>`:""}${c.unidade?`<span class="pill">${esc(c.unidade)}</span>`:""}${c.preferencia?`<span class="pill">Prefere ${esc(c.preferencia)}</span>`:""}</div>`:""}
  <div class="ch-b" id="chB" style="${compact?"max-height:420px;border:1px solid var(--line);border-radius:14px":""}">${b||`<div class="ch-empty">Ainda sem mensagens.</div>`}</div>
  <div class="ch-f"><textarea id="chT" rows="1" placeholder="${c.modo==="humano"?"Responder como recepção…":"Escrever assume a conversa (a Muse pausa)…"}"></textarea><button class="btn btn-g" id="chS">Enviar</button>
  ${MODE==="demo"?`<div class="note">Demonstração: <a href="#" id="chSim" style="color:var(--gold3)">simular mensagem do paciente</a> para ver a Muse responder.</div>`:fora?`<div class="note" style="color:var(--warn)">Passaram 24 h desde a última mensagem do paciente: pela regra do WhatsApp, responda pelo celular da clínica.</div>`:!S.whatsapp?`<div class="note" style="color:var(--warn)">O WhatsApp oficial ainda não foi ligado no servidor.</div>`:""}</div>`}
function drawChat(){const r=$("#cvR");const c=CV.id&&byC(CV.id);
  if(r){if(!c){r.innerHTML=`<div class="ch-empty"><div><div style="font-size:34px;color:var(--gold)">✦</div><p style="margin-top:8px">Escolha uma conversa.<br>A Muse responde sozinha e chama você quando precisa.</p></div></div>`}
    else{r.innerHTML=`<div class="ch-h"><button class="icon mnav" id="chBack" aria-label="Voltar">‹</button><div class="av sm">${esc(ini(c.nome||"✦"))}</div><div class="t"><b>${esc(nomeDe(c))}</b><small>${esc(telFmt(c.tel))} · ${ETP[c.etapa].n}</small></div>
      <button class="btn btn-o btn-sm" data-c="${c.id}">Abrir ficha</button>${c.modo==="humano"?`<button class="btn btn-g btn-sm" id="chModo" data-m="muse">✦ Devolver para a Muse</button>`:`<button class="btn btn-o btn-sm" id="chModo" data-m="humano">Assumir conversa</button>`}</div>${chatHTML(c)}`;
      const bk=$("#chBack");if(bk)bk.onclick=()=>{CV.id=null;$("#cv").classList.remove("open");rConvList();drawChat()};
      $("#chModo").onclick=e=>setModo(c,e.currentTarget.dataset.m)}}
  const fr=$("#drChat");if(fr&&DR.id){const cc=byC(DR.id);fr.innerHTML=chatHTML(cc,true);bindChat(cc,fr)}
  if(r&&c)bindChat(c,r)}
function bindChat(c,root){const b=$("#chB",root);if(b)b.scrollTop=b.scrollHeight;const t=$("#chT",root);if(!t)return;
  const go=()=>{const v=t.value;t.value="";sendMsg(c,v)};$("#chS",root).onclick=go;t.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();go()}};
  t.oninput=()=>{t.style.height="auto";t.style.height=Math.min(140,t.scrollHeight)+"px"};
  const sim=$("#chSim",root);if(sim)sim.onclick=e=>{e.preventDefault();const EX=["Quanto tempo dura o botox?","Quanto custa o preenchimento labial?","Quero marcar sábado de manhã na Vila Diva","Meu lábio ficou roxo e está doendo","Quero falar com uma pessoa"];
    modal(`<h3>Simular mensagem do paciente</h3><p class="muted" style="margin:-8px 0 12px">Só na demonstração: veja como a Muse reage.</p><div class="filters" style="flex-wrap:wrap;margin:0 0 12px;padding:0">${EX.map((x,i)=>`<button class="chip" data-ex="${i}">${esc(x)}</button>`).join("")}</div><div class="form"><input id="simT" placeholder="Ou escreva uma mensagem…"></div><div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="simGo">Enviar</button></div>`,()=>{
      const go=v=>{v=(v||"").trim();if(!v)return;closeModal();demoPaciente(c,v)};$$("[data-ex]").forEach(b=>b.onclick=()=>go(EX[+b.dataset.ex]));$("#simGo").onclick=()=>go($("#simT").value);$("#simT").onkeydown=e=>{if(e.key==="Enter")go($("#simT").value)}})};
  const okA=$("[data-ok-al]",root);if(okA)okA.onclick=()=>{c.alerta="";c.hist.push({t:now(),tipo:"nota",txt:"Alerta resolvido",by:S.me?.nome||"Equipe"});DB.put("contatos",c);drawChat();counts();rConvList()};
  const agA=$("[data-ag-al]",root);if(agA)agA.onclick=()=>{c.alerta="";DB.put("contatos",c);modalAgenda({cid:c.id,obs:c.preferencia?"Prefere "+c.preferencia:""})}}

/* ───────── HISTÓRICO DO WHATSAPP (importação da coexistência) ───────── */
function histCard(){const st=S.importacao;const dt=t=>dfmt(t,{day:"2-digit",month:"2-digit",year:"numeric"})+" às "+hfmt(t);
  let corpo;
  if(st&&st.erro)corpo=`<p class="note" style="color:var(--warn);font-size:13px">${st.erro==="recusado"?"O compartilhamento do histórico foi desligado no WhatsApp Business do celular, então as conversas antigas não vieram. Para tentar de novo, o número precisa ser ligado outra vez pelo parceiro, aceitando compartilhar o histórico.":"A Meta avisou um erro ao mandar o histórico: "+esc(st.erroMsg||"")}</p>`;
  else if(st){const pct=Math.min(100,st.fim?100:Math.round((st.progresso||0)*.9+(st.naFila?0:10)));
    corpo=`<div style="display:flex;align-items:center;gap:12px;margin:4px 0 12px"><div class="fun-bar" style="flex:1;height:12px"><i style="width:${pct}%"></i></div><b style="min-width:44px;text-align:right">${pct}%</b></div>
    <div class="mini"><div><b>${(st.conversas||0).toLocaleString("pt-BR")}</b><span>conversas</span></div><div><b>${(st.mensagens||0).toLocaleString("pt-BR")}</b><span>mensagens</span></div><div><b>${(st.novos||0).toLocaleString("pt-BR")}</b><span>contatos antigos novos</span></div><div><b>${(st.nomes||0).toLocaleString("pt-BR")}</b><span>nomes da agenda</span></div></div>
    <p class="note" style="margin-top:10px">${st.fim?`Concluído em ${dt(st.fim)}. As conversas estão em Conversas e na ficha de cada paciente; quem não era paciente ficou como “Contato antigo”, fora do funil.`:`Importando… começou em ${dt(st.inicio)}${st.naFila?` · ${st.naFila} parte${st.naFila>1?"s":""} na fila`:""}. Continua sozinho a cada minuto, mesmo com o CRM fechado.`}${st.demo?" (exemplo de demonstração)":""}</p>
    ${MODE==="server"&&st.naFila&&isAdmin()?`<button class="btn btn-o btn-sm" id="hiGo" style="margin-top:8px">Importar mais agora</button>`:""}`}
  else corpo=`<p class="note" style="font-size:13px;margin-bottom:10px">Quando o número da clínica for ligado à API, o WhatsApp manda <b style="color:var(--gold3)">uma única vez</b> as conversas dos últimos 6 meses e os nomes salvos no celular. O CRM importa tudo sozinho: cada conversa vai para a ficha do paciente.</p>
    <div class="rules"><div>Deixe o servidor publicado e pronto <b>antes</b> de ligar o número</div><div>No celular, aceite compartilhar o histórico quando o WhatsApp perguntar</div><div>Pelo parceiro (360dialog): salve o webhook em até 24 horas depois de ligar o número</div><div>Fotos e áudios antigos aparecem como “[mídia]”; grupos não vêm</div></div>
    ${MODE==="demo"?`<button class="btn btn-o btn-sm" id="hiDemo" style="margin-top:12px">Ver como fica (exemplo)</button>`:""}`;
  return`<div class="card" id="histBox" style="margin-top:14px"><h3>Histórico do WhatsApp</h3><div class="sub">Conversas antigas importadas para o CRM</div>${corpo}</div>`}
function bindHist(){const hi=$("#hiGo");if(hi)hi.onclick=async()=>{hi.disabled=true;hi.textContent="Importando…";try{const d=await api("/crm/importar",{});S.importacao=d.importacao;await DB.poll()}catch(e){toast(e.message)}const hb=$("#histBox");if(hb){hb.outerHTML=histCard();bindHist()}};
  const hd=$("#hiDemo");if(hd)hd.onclick=demoImport}
function demoImport(){const old=[["Luciana Prado","Protocolo de Lábios",[[150,"paciente","Oi! Quanto tempo dura o preenchimento labial?"],[150,"equipe","Oi Luciana! Em média de 6 a 12 meses. Quer agendar uma avaliação?"],[149,"paciente","Vou ver minha agenda e te aviso 😊"]]],
  ["Simone Araújo","Toxina Botulínica",[[95,"paciente","Bom dia, vocês atendem sábado?"],[95,"equipe","Bom dia, Simone! Atendemos sim, nas duas unidades."],[94,"paciente","[mídia]"]]],
  ["Carlos Mendonça","Harmonização Facial",[[40,"paciente","Queria saber sobre harmonização masculina"],[40,"equipe","Oi Carlos! O Dr. Malcolm atende homens e mulheres, sempre buscando um resultado natural."]]]];
  let n=0;const upd=()=>{const hb=$("#histBox");if(hb&&VIEW==="muse"){hb.outerHTML=histCard();bindHist()}};S.importacao={inicio:now(),conversas:0,mensagens:0,novos:0,nomes:212,progresso:0,naFila:3,demo:true};DB.saveDemo();upd();
  const passo=()=>{if(n>=old.length){S.importacao={...S.importacao,progresso:100,naFila:0,fim:now()};DB.saveDemo();counts();upd();toast("Histórico importado (exemplo)");return}
    const[nome,int,ms]=old[n++];const id="h"+uid();const tel="11 9"+String(70000000+n*1234567).slice(0,8);
    const c={id,nome,tel:digits(tel),wa:"55"+digits(tel),origem:"whatsapp",interesse:int,etapa:"historico",valor:0,criado:now()-ms[0][0]*DAY,visto:true,lgpd:true,trats:[],modo:"muse",histImportado:true,
      hist:[{t:now(),tipo:"wa",txt:"Histórico do WhatsApp importado (últimos 6 meses)",by:"WhatsApp"}]};
    S.msgs[id]=ms.map(([d,de,txt],i)=>({id:id+"m"+i,cid:id,t:now()-d*DAY+i*6e4,de,txt,by:de==="equipe"?"WhatsApp da clínica":undefined,hist:true}));
    const L=S.msgs[id][S.msgs[id].length-1];Object.assign(c,{ultimaMsg:L.t,prev:L.txt,prevDe:L.de,ultimaIn:Math.max(...S.msgs[id].filter(m=>m.de==="paciente").map(m=>m.t))});
    S.contatos.push(c);Object.assign(S.importacao,{conversas:n,mensagens:S.importacao.mensagens+ms.length,novos:n,progresso:Math.round(n/old.length*100),naFila:old.length-n});DB.saveDemo();upd();setTimeout(passo,900)};
  setTimeout(passo,700)}

/* ───────── MUSE (ajustes) ───────── */
let MT=[];
function rMuse(){const m=S.cfg.muse||{};const hoje=sod(now());const C=S.contatos;
  const conv=C.filter(c=>(c.ultimaMsg||0)>=hoje).length;const pass=C.flatMap(c=>c.hist||[]).filter(h=>h.t>=hoje&&/passou para a recepção/.test(h.txt)).length;
  const urg=C.filter(c=>c.alerta==="urgente").length;const novos=C.filter(c=>c.origem==="whatsapp"&&c.criado>=hoje).length;
  const st=MODE==="demo"?"Demonstração: as respostas são exemplos. No servidor quem responde é a IA, com o conhecimento da clínica.":S.whatsapp?"● Ligada ao WhatsApp oficial da clínica":"Falta ligar o WhatsApp oficial no servidor (veja o LEIA-ME).";
  $("#v-muse").innerHTML=`<div class="grid row2">
  <div class="card"><div style="display:flex;align-items:center;gap:14px"><div style="flex:1"><h3>Muse no WhatsApp</h3><div class="sub" style="margin:0">${esc(st)}</div></div><div class="sw ${museOn()?"on":""}" id="mSw" role="switch" aria-checked="${museOn()}"></div></div>
    <p class="note" style="margin:12px 0">${museOn()?"A Muse responde sozinha, anota tudo na ficha e chama a recepção quando a pessoa quer agendar, pede alguém ou relata um problema.":"Desligada: as mensagens continuam chegando nas Conversas, mas ninguém responde automaticamente."}</p>
    <div class="mini"><div><b>${conv}</b><span>conversas hoje</span></div><div><b>${novos}</b><span>contatos novos</span></div><div><b>${pass}</b><span>passadas para a recepção</span></div><div><b style="${urg?"color:#ff9d8f":""}">${urg}</b><span>urgentes abertas</span></div></div></div>
  <div class="card"><h3>Teste a Muse</h3><div class="sub">Escreva como se fosse um paciente${MODE==="demo"?" (respostas de exemplo)":""}</div>
    <div class="ch-b" id="mtB" style="height:220px;border:1px solid var(--line);border-radius:14px;margin-bottom:10px">${MT.map(x=>`<div class="bub ${x.de}">${x.de==="muse"?'<span class="who">✦ MUSE</span>':""}${esc(x.txt)}${x.flags?`<small style="text-align:left;color:var(--warn)">${esc(x.flags)}</small>`:""}</div>`).join("")||`<div class="ch-empty" style="font-size:12.5px">Ex.: “Quanto custa o botox?” · “Quero marcar sábado” · “Meu lábio ficou roxo”</div>`}</div>
    <div class="ch-f" style="padding:0;border:0"><textarea id="mtT" rows="1" placeholder="Mensagem de teste…"></textarea><button class="btn btn-g" id="mtS">Enviar</button></div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn btn-o btn-sm" id="mtC">Limpar teste</button></div></div></div>
  ${histCard()}
  ${waCard()}
  ${autoCard()}
  ${drCard()}
  <div class="grid row2" style="margin-top:14px">
  <div class="card"><h3>Informações extras para a Muse</h3><div class="sub">O que ela ainda não sabe: horário de funcionamento, valores que podem ser informados, estacionamento, formas de pagamento, promoções</div>
    <div class="form"><textarea id="mEx" style="height:180px" placeholder="Ex.:\nHorário: segunda a sexta, 9h às 19h; sábado, 9h às 14h.\nEstacionamento conveniado na unidade Vila Formosa.\nParcelamos em até 10x no cartão.">${esc(m.extras||"")}</textarea></div>
    <p class="note" style="margin-top:8px">A Muse só fala de preço se estiver escrito aqui. Revisar com o Dr. Malcolm.</p>
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn btn-g btn-sm" id="mExS">Salvar informações</button></div></div>
  <div class="card"><h3>Regras que a Muse sempre segue</h3><div class="sub">Já vêm no servidor e não podem ser desligadas pela conversa</div><div class="rules">
    <div>Não dá diagnóstico, não diz se a pessoa “precisa” de algo e não promete resultado</div>
    <div>Não confirma horário sozinha: anota a preferência e chama a recepção</div>
    <div>Relato de problema depois de procedimento: orienta procurar atendimento e abre alerta urgente</div>
    <div>Menor de 18, reclamação ou pedido para falar com alguém: passa para a recepção</div>
    <div>Responde só com o que está nos tratamentos do app e nas informações extras</div>
    <div>Não pede exames, documentos nem fotos íntimas</div>
    <div>Se a recepção responder (pelo CRM ou pelo celular), a Muse para naquela conversa</div></div>
    <p class="note" style="margin-top:12px">Ela já conhece os 20 tratamentos do app (como funciona, sessão, resultado, duração, cuidados e perguntas frequentes) e as duas unidades.</p></div></div>`;
  bindHist();bindAuto();bindDr();bindWa();bindTg();
  $("#mSw").onclick=()=>{DB.putCfg({muse:{...m,ligada:!museOn()}});counts();rMuse();toast(museOn()?"Muse ligada":"Muse desligada")};
  $("#mExS").onclick=()=>{DB.putCfg({muse:{...m,ligada:museOn(),extras:$("#mEx").value}});toast("Informações salvas")};
  $("#mtC").onclick=()=>{MT=[];rMuse()};
  const send=async()=>{const v=$("#mtT").value.trim();if(!v)return;MT.push({de:"paciente",txt:v});rMuse();$("#mtB").insertAdjacentHTML("beforeend",'<div class="typing">✦ Muse está escrevendo…</div>');$("#mtB").scrollTop=1e6;
    let r;try{r=MODE==="server"?await api("/crm/muse-teste",{msgs:MT,extras:$("#mEx").value}):(await new Promise(ok=>setTimeout(ok,900)),demoMuse(v,{}))}catch(e){r={resposta:"(erro: "+e.message+")"}}
    const fl=[r.urgente&&"⚠ abriria alerta urgente",r.quer_agendar&&"chamaria a recepção para agendar",r.passar_humano&&!r.urgente&&!r.quer_agendar&&"passaria para a recepção",r.interesse&&"anotaria interesse: "+r.interesse].filter(Boolean).join(" · ");
    MT.push({de:"muse",txt:r.resposta,flags:fl});rMuse();$("#mtB").scrollTop=1e6;$("#mtT").focus()};
  $("#mtS").onclick=send;$("#mtT").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}};$("#mtB").scrollTop=1e6;
}

/* ───────── busca ───────── */
function search(q){const r=$("#qres");q=q.trim().toLowerCase();if(!q){r.hidden=true;return}const qd=digits(q);
  const L=S.contatos.filter(c=>nomeDe(c).toLowerCase().includes(q)||(qd.length>=3&&digits(c.tel).includes(qd))||(c.codigo&&c.codigo.toLowerCase()===q.replace(/^#/,""))).slice(0,7);
  r.innerHTML=L.map(c=>`<button data-c="${c.id}"><div class="av sm">${esc(ini(c.nome||"✦"))}</div><div><b style="font-weight:500">${esc(nomeDe(c))}</b><div class="muted" style="font-size:11.5px">${esc(telFmt(c.tel))} ${ETP[c.etapa].n}</div></div></button>`).join("")||`<div class="empty" style="padding:14px">Nada encontrado</div>`;r.hidden=false}

/* ───────── login ───────── */
function showLogin(){$("#login").hidden=false;const api0=LS.get("crm_api","")||SERVIDOR_PADRAO;$("#lgApi").value=api0;$("#lgUser").value=LS.get("crm_email","");
  if(api0){$("#lgApiBox").hidden=true;$("#lgSrv").hidden=false}
  const msg=LS.get("crm_msg","");if(msg){$("#lgMsg").textContent=msg;$("#lgMsg").hidden=false;LS.del("crm_msg")}
  $("#lgSrv").onclick=()=>{$("#lgApiBox").hidden=false;$("#lgSrv").hidden=true;$("#lgApi").focus()};
  $("#lgEye").onclick=()=>{const i=$("#lgPass"),on=i.type==="password";i.type=on?"text":"password";$("#lgEye").classList.toggle("on",on)};
  $("#lgDemo").onclick=()=>{LS.set("crm_sess",{mode:"demo",me:{nome:"Recepção",papel:"admin"}});location.reload()};
  setTimeout(()=>($("#lgUser").value?$("#lgPass"):$("#lgUser")).focus(),50);
  const go=async()=>{const api=$("#lgApi").value.trim().replace(/\/$/,"");$("#lgErr").textContent="";
    if(!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1))/.test(api)){$("#lgApiBox").hidden=false;return $("#lgErr").textContent="Digite o endereço do servidor (começa com https://)"}
    const email=$("#lgUser").value.trim();if(!email||!$("#lgPass").value)return $("#lgErr").textContent="Digite e-mail e senha";
    $("#lgGo").disabled=true;$("#lgGo").textContent="Entrando…";
    try{const r=await fetch(api+"/crm/entrar",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,senha:$("#lgPass").value})});const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.erro||"Não foi possível entrar");LS.set("crm_api",api);LS.set("crm_email",email);LS.set("crm_sess",{mode:"server",api,token:d.token,me:d.me});location.reload()}
    catch(e){$("#lgErr").textContent=/fetch|network|Failed/i.test(e.message)?"Sem conexão com o servidor. Confira a internet e o endereço.":e.message;$("#lgPass").value="";$("#lgPass").focus()}
    finally{$("#lgGo").disabled=false;$("#lgGo").textContent="Entrar"}};
  // Primeiro acesso: cria o login do administrador com o código de instalação (o ADMIN_TOKEN do servidor)
  $("#lgPrim").onclick=()=>{modal(`<h3>Primeiro acesso</h3><p class="muted" style="margin:-8px 0 14px">Crie o login do administrador. Use o código de instalação que recebeu de quem montou o CRM.</p><div class="form">
    <label>Endereço do servidor<input id="pmApi" value="${esc($("#lgApi").value)}" placeholder="https://…workers.dev" autocomplete="off" spellcheck="false"></label>
    <label>Código de instalação<input id="pmTok" autocomplete="off" spellcheck="false"></label>
    <label>Nome<input id="pmNome" value="Dr. Malcolm" autocomplete="name"></label>
    <label>E-mail<input id="pmEmail" type="email" autocomplete="username" spellcheck="false"></label>
    <div class="f2"><label>Senha<input id="pmS1" type="password" autocomplete="new-password"></label><label>Repita a senha<input id="pmS2" type="password" autocomplete="new-password"></label></div></div>
    <p class="note" style="margin-top:8px">A senha precisa ter pelo menos 8 caracteres, com letras e números. Só quem cria sabe a senha.</p>
    <p class="note" id="pmErr" style="color:var(--bad)"></p>
    <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="pmGo">Criar e entrar</button></div>`,()=>{
    $("#pmGo").onclick=async()=>{const api=$("#pmApi").value.trim().replace(/\/$/,""),email=$("#pmEmail").value.trim(),s1=$("#pmS1").value,err=t=>$("#pmErr").textContent=t;err("");
      if(!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1))/.test(api))return err("Digite o endereço do servidor (começa com https://)");
      if(!$("#pmTok").value.trim()||!$("#pmNome").value.trim()||!email)return err("Preencha todos os campos");
      if(s1!==$("#pmS2").value)return err("As duas senhas não são iguais");
      $("#pmGo").disabled=true;$("#pmGo").textContent="Criando…";
      try{const post=(p,b)=>fetch(api+p,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.erro||"Não foi possível");return d});
        await post("/crm/setup",{token:$("#pmTok").value.trim(),nome:$("#pmNome").value.trim(),email,senha:s1});
        const d=await post("/crm/entrar",{email,senha:s1});
        LS.set("crm_api",api);LS.set("crm_email",email);LS.set("crm_sess",{mode:"server",api,token:d.token,me:d.me});location.reload()}
      catch(e){err(e.message==="Token inválido"?"Código de instalação incorreto":/fetch|network|Failed/i.test(e.message)?"Sem conexão com o servidor. Confira a internet e o endereço.":e.message)}
      finally{$("#pmGo").disabled=false;$("#pmGo").textContent="Criar e entrar"}}})};
  $("#lgGo").onclick=go;$("#lgPass").onkeydown=e=>{if(e.key==="Enter")go()};$("#lgUser").onkeydown=e=>{if(e.key==="Enter")$("#lgPass").focus()}}

/* sair: no servidor o token é cancelado na hora */
async function sair(msg){if(MODE==="server"){try{await api("/crm/sair",{})}catch(e){}}
  LS.del("crm_sess");if(msg)LS.set("crm_msg",msg);location.reload()}
/* bloqueio automático: depois de BLOQUEIO_MIN minutos sem uso, pede a senha de novo */
function bloqueioAuto(){if(MODE!=="server")return;let ult=Date.now();const mexeu=()=>{ult=Date.now()};
  ["mousemove","mousedown","keydown","touchstart","wheel","scroll"].forEach(ev=>document.addEventListener(ev,mexeu,{passive:true,capture:true}));
  setInterval(()=>{if(Date.now()-ult>BLOQUEIO_MIN*6e4)sair(`Por segurança, o CRM foi bloqueado depois de ${BLOQUEIO_MIN} minutos sem uso. Digite sua senha para continuar.`)},20000)}
/* aviso do computador para lead novo e urgência (quando o CRM está minimizado) */
function avisoPC(titulo,corpo){try{if(!("Notification"in window)||!document.hidden)return;if(Notification.permission==="granted")new Notification(titulo,{body:corpo,icon:"logo-ms.png"});else if(Notification.permission!=="denied")Notification.requestPermission()}catch(e){}}

/* ───────── início ───────── */
document.addEventListener("click",e=>{
  const c=e.target.closest("[data-c]");if(c&&!e.target.closest("button:not([data-c])")){$("#qres").hidden=true;$("#q").value="";
    if(c.classList.contains("deal")){const mv=e.target.closest("[data-mv]");if(mv){const cc=byC(c.dataset.c);const i=ETAPAS.findIndex(x=>x.id===cc.etapa);moveTo(cc,ETAPAS[i+ +mv.dataset.mv].id);return}}
    openContato(c.dataset.c);return}
  const mv=e.target.closest("[data-mv]");if(mv){const d=mv.closest(".deal");const cc=byC(d.dataset.c);const i=ETAPAS.findIndex(x=>x.id===cc.etapa);moveTo(cc,ETAPAS[i+ +mv.dataset.mv].id);return}
  const cf=e.target.closest("[data-conf]");if(cf){e.stopPropagation();confirmar(S.agenda.find(x=>x.id===cf.dataset.conf));return}
  const a=e.target.closest("[data-ag]");if(a){modalAgenda({id:a.dataset.ag});return}
  const cg=e.target.closest("[data-cvgo]");if(cg){go("conversas");openChat(cg.dataset.cvgo);return}
  const g=e.target.closest("[data-go]");if(g){go(g.dataset.go);return}
  if(!e.target.closest(".search"))$("#qres").hidden=true;
},true);
$$(".nav button").forEach(b=>b.onclick=()=>go(b.dataset.v));
$("#scrim").onclick=()=>{if($("#side").classList.contains("open")){$("#side").classList.remove("open");$("#scrim").classList.remove("on")}else closeDrawer()};
$("#modal").onclick=e=>{if(e.target.id==="modal")closeModal()};
$("#mBtn").onclick=()=>{$("#side").classList.add("open");$("#scrim").classList.add("on")};
$("#sideX").onclick=()=>{$("#side").classList.remove("open");$("#scrim").classList.remove("on")};
$("#qX").onclick=()=>{$("#q").value="";$("#qX").hidden=true;$("#qres").hidden=true;$("#q").focus()};
$("#newBtn").onclick=()=>VIEW==="agenda"?modalAgenda({unidade:AG.uni}):modalNovo();
$("#q").oninput=e=>{search(e.target.value);$("#qX").hidden=!e.target.value};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if($("#modal").classList.contains("on"))closeModal();else if(DR.id)closeDrawer()}if(e.key==="/"&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();$("#q").focus()}});

/* ───────── dados de exemplo das telas novas (só no modo demonstração) ───────── */
function demoExtras(d){const T=now();const iso=t=>new Date(t).toISOString().slice(0,10);
  d.estoque=[
    {id:"e"+uid(),produto:"Toxina botulínica 100U",lote:"TB2611A",validade:iso(T+210*DAY),qtd:6,un:"frasco",unidade:"Vila Formosa",min:2,usos:[]},
    {id:"e"+uid(),produto:"Ácido hialurônico 1 ml",lote:"AH2609C",validade:iso(T+18*DAY),qtd:9,un:"seringa",unidade:"Vila Formosa",min:3,usos:[]},
    {id:"e"+uid(),produto:"Bioestimulador de colágeno",lote:"BC2605F",validade:iso(T+400*DAY),qtd:1,un:"frasco",unidade:"Vila Diva",min:2,usos:[]},
    {id:"e"+uid(),produto:"Enzimas localizadas",lote:"EZ2512B",validade:iso(T-6*DAY),qtd:4,un:"ampola",unidade:"Vila Diva",min:2,usos:[]}];
  const fech=d.contatos.filter(c=>c.etapa==="fechado"&&(c.trats||[]).length);
  fech.slice(0,3).forEach((c,i)=>{const t=c.trats[c.trats.length-1];t.cob=true;
    c.fin={orcs:[],pags:i===1?[{id:uid(),t:t.data,valor:Math.round((+t.valor||0)/2),forma:"Pix",obs:"Entrada"}]:[{id:uid(),t:t.data,valor:+t.valor||0,forma:i?"Cartão de crédito":"Pix",obs:""}],pacotes:i===2?[{id:uid(),t:T-20*DAY,trat:"Enzimas Localizadas",total:6,usadas:2,valor:1800}]:[]};
    if(i===2)c.fin.pags.push({id:uid(),t:T-20*DAY,valor:1800,forma:"Cartão de crédito",obs:"Pacote de enzimas"})});
  const aval=d.contatos.filter(c=>["compareceu","agendado"].includes(c.etapa)).slice(0,2);
  aval.forEach((c,i)=>{c.fin={orcs:[{id:uid(),t:T-(2+i)*DAY,desc:c.interesse||"Protocolo completo",valor:i?3200:4800,status:"aberto"}],pags:[],pacotes:[]}});
  return d}

/* ───────── FINANCEIRO ───────── */
const FORMAS=["Pix","Cartão de crédito","Cartão de débito","Dinheiro","Transferência"];
const ORC_ST={aberto:["Aguardando resposta","#e0b04f"],aceito:["Aceito","#4fbf8b"],recusado:["Recusado","#e07a6a"]};
const finDe=c=>{c.fin=c.fin||{};for(const k of["orcs","pags","pacotes"])c.fin[k]=c.fin[k]||[];return c.fin};
const finTot=c=>{const f=c.fin||{};const cob=(c.trats||[]).filter(t=>t.cob).reduce((s,t)=>s+(+t.valor||0),0)+(f.pacotes||[]).reduce((s,p)=>s+(+p.valor||0),0);const rec=(f.pags||[]).reduce((s,p)=>s+(+p.valor||0),0);return{cob,rec,aberto:Math.max(0,cob-rec),credito:Math.max(0,rec-cob)}};
const dia=t=>dfmt(t,{day:"2-digit",month:"2-digit",year:"2-digit"});
const lixo='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const reais=s=>{const v=parseFloat(String(s||"").replace(/[^\d,.-]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",","."));return isFinite(v)&&v>0?Math.round(v*100)/100:0};

function finTab(c){const f=finDe(c),t=finTot(c);
  return`<div class="kv" style="grid-template-columns:repeat(3,1fr)"><div><small>Cobrado</small>${brl(t.cob)}</div><div><small>Recebido</small><span style="color:#4fbf8b">${brl(t.rec)}</span></div><div><small>${t.credito?"Crédito do paciente":"Em aberto"}</small><span style="color:${t.aberto?"var(--warn)":"inherit"}">${brl(t.credito||t.aberto)}</span></div></div>
  <div class="actions"><button class="btn btn-g btn-sm" id="fnPag">Registrar pagamento</button><button class="btn btn-o btn-sm" id="fnOrc">Novo orçamento</button><button class="btn btn-o btn-sm" id="fnPac">Vender pacote</button></div>
  <div class="eyebrow" style="margin:6px 0 8px">Orçamentos</div><div class="list">${[...f.orcs].sort((a,b)=>b.t-a.t).map(o=>`<div class="li"><div class="t"><b>${esc(o.desc)}</b><small>${dia(o.t)} · <span style="color:${ORC_ST[o.status][1]}">${ORC_ST[o.status][0]}</span></small></div><b>${brl(o.valor)}</b>${o.status==="aberto"?`<button class="btn btn-o btn-sm" data-oac="${o.id}">Aceitou</button><button class="btn btn-o btn-sm" data-orc="${o.id}">Recusou</button>`:""}<button class="icon" data-odel="${o.id}" title="Remover orçamento" aria-label="Remover orçamento">${lixo}</button></div>`).join("")||`<div class="empty">Nenhum orçamento.</div>`}</div>
  <div class="eyebrow" style="margin:16px 0 8px">Pacotes de sessões</div><div class="list">${f.pacotes.map(p=>{const r=p.total-p.usadas;return`<div class="li"><div class="t"><b>${esc(p.trat)}</b><small>${dia(p.t)} · ${p.usadas} de ${p.total} sessões usadas${r?` · <span style="color:var(--gold3)">faltam ${r}</span>`:" · concluído"}</small></div><b>${brl(p.valor)}</b><button class="icon" data-pdel="${p.id}" title="Remover pacote" aria-label="Remover pacote">${lixo}</button></div>`}).join("")||`<div class="empty">Nenhum pacote.</div>`}</div>
  <div class="eyebrow" style="margin:16px 0 8px">Pagamentos</div><div class="list">${[...f.pags].sort((a,b)=>b.t-a.t).map(p=>`<div class="li"><div class="t"><b>${esc(p.forma)}</b><small>${dia(p.t)}${p.obs?" · "+esc(p.obs):""}${p.by?" · "+esc(p.by):""}</small></div><b style="color:#4fbf8b">${brl(p.valor)}</b>${isAdmin()?`<button class="icon" data-gdel="${p.id}" title="Remover pagamento" aria-label="Remover pagamento">${lixo}</button>`:""}</div>`).join("")||`<div class="empty">Nenhum pagamento registrado.</div>`}</div>
  <p class="note" style="margin-top:14px">“Cobrado” soma os procedimentos registrados a partir de agora e os pacotes vendidos. Controle comercial: não substitui a nota fiscal nem a contabilidade.</p>`}
function bindFin(c){const f=finDe(c);const salvar=(txt)=>{addHist(c,"nota",txt);drawContato()};
  $("#fnPag").onclick=()=>modalPag(c);$("#fnOrc").onclick=()=>modalOrc(c);$("#fnPac").onclick=()=>modalPac(c);
  $$("[data-oac]").forEach(b=>b.onclick=()=>{const o=f.orcs.find(x=>x.id===b.dataset.oac);o.status="aceito";salvar(`Orçamento aceito: ${o.desc} · ${brl(o.valor)}`)});
  $$("[data-orc]").forEach(b=>b.onclick=()=>{const o=f.orcs.find(x=>x.id===b.dataset.orc);o.status="recusado";salvar(`Orçamento recusado: ${o.desc}`)});
  $$("[data-odel]").forEach(b=>b.onclick=()=>{if(!confirm("Remover este orçamento?"))return;f.orcs=f.orcs.filter(x=>x.id!==b.dataset.odel);DB.put("contatos",c);drawContato()});
  $$("[data-pdel]").forEach(b=>b.onclick=()=>{if(!confirm("Remover este pacote? As sessões já usadas continuam no histórico."))return;f.pacotes=f.pacotes.filter(x=>x.id!==b.dataset.pdel);DB.put("contatos",c);drawContato()});
  $$("[data-gdel]").forEach(b=>b.onclick=()=>{const p=f.pags.find(x=>x.id===b.dataset.gdel);if(!confirm(`Remover o pagamento de ${brl(p.valor)}?`))return;f.pags=f.pags.filter(x=>x.id!==p.id);salvar(`Pagamento removido: ${brl(p.valor)} (${p.forma})`)})}
function modalPag(c){const t=finTot(c);const hoje=new Date().toISOString().slice(0,10);modal(`<h3>Registrar pagamento</h3><div class="form">
  <label>Paciente<input value="${esc(nomeDe(c))}" disabled></label>
  <div class="f2"><label>Valor (R$)<input id="pgV" inputmode="decimal" value="${t.aberto||""}" placeholder="0,00"></label><label>Forma<select id="pgF">${FORMAS.map(x=>`<option>${x}</option>`).join("")}</select></label></div>
  <div class="f2"><label>Data<input id="pgD" type="date" value="${hoje}"></label><label>Observação<input id="pgO" placeholder="Ex.: entrada, 2ª parcela"></label></div></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="pgGo">Registrar</button></div>`,()=>{
  $("#pgGo").onclick=()=>{const v=reais($("#pgV").value);if(!v)return toast("Digite o valor");const p={id:uid(),t:new Date($("#pgD").value+"T12:00").getTime()||now(),valor:v,forma:$("#pgF").value,obs:$("#pgO").value.trim(),by:S.me?.nome||"Equipe"};
    finDe(c).pags.push(p);addHist(c,"nota",`Pagamento recebido: ${brl(v)} · ${p.forma}`);closeModal();toast("Pagamento registrado");render();if(DR.id){DR.tab="fin";drawContato()}}})}
function modalOrc(c){modal(`<h3>Novo orçamento</h3><div class="form"><label>Paciente<input value="${esc(nomeDe(c))}" disabled></label>
  <label>O que foi orçado<input id="orD" value="${esc(c.interesse&&c.interesse!=="Avaliação"?c.interesse:"")}" placeholder="Ex.: Harmonização facial completa"></label>
  <label>Valor (R$)<input id="orV" inputmode="decimal" value="${esc(c.valor||"")}" placeholder="0,00"></label></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="orGo">Salvar orçamento</button></div>`,()=>{
  $("#orGo").onclick=()=>{const d=$("#orD").value.trim(),v=reais($("#orV").value);if(!d||!v)return toast("Preencha o que foi orçado e o valor");
    finDe(c).orcs.push({id:uid(),t:now(),desc:d,valor:v,status:"aberto"});c.valor=c.valor||v;addHist(c,"nota",`Orçamento enviado: ${d} · ${brl(v)}`);closeModal();toast("Orçamento salvo");render();if(DR.id){DR.tab="fin";drawContato()}}})}
function modalPac(c){modal(`<h3>Vender pacote de sessões</h3><div class="form"><label>Paciente<input value="${esc(nomeDe(c))}" disabled></label>
  <div class="f2"><label>Procedimento<select id="pcT">${TRATS.filter(t=>t!=="Avaliação").map(t=>`<option ${c.interesse===t?"selected":""}>${t}</option>`).join("")}</select></label><label>Sessões<select id="pcN">${[2,3,4,5,6,8,10,12].map(n=>`<option ${n===4?"selected":""}>${n}</option>`).join("")}</select></label></div>
  <label>Valor total do pacote (R$)<input id="pcV" inputmode="decimal" placeholder="0,00"></label></div>
  <p class="note" style="margin-top:10px">Depois, ao registrar cada procedimento, escolha “Sessão do pacote” para descontar uma sessão.</p>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="pcGo">Vender</button></div>`,()=>{
  $("#pcGo").onclick=()=>{const v=reais($("#pcV").value);if(!v)return toast("Digite o valor do pacote");const p={id:uid(),t:now(),trat:$("#pcT").value,total:+$("#pcN").value,usadas:0,valor:v};
    finDe(c).pacotes.push(p);if(c.etapa!=="fechado")c.etapa="fechado";addHist(c,"nota",`Pacote vendido: ${p.total} sessões de ${p.trat} · ${brl(v)}`);closeModal();toast("Pacote vendido ✦");render();if(DR.id){DR.tab="fin";drawContato()}}})}

function rFin(){const T=now();const m0=new Date();m0.setDate(1);m0.setHours(0,0,0,0);
  const P=S.contatos.flatMap(c=>((c.fin||{}).pags||[]).map(p=>({...p,c})));const mes=P.filter(p=>p.t>=m0.getTime());
  const rec=mes.reduce((s,p)=>s+p.valor,0);const dev=S.contatos.map(c=>({c,...finTot(c)})).filter(x=>x.aberto>0).sort((a,b)=>b.aberto-a.aberto);
  const orcs=S.contatos.flatMap(c=>((c.fin||{}).orcs||[]).filter(o=>o.status==="aberto").map(o=>({...o,c}))).sort((a,b)=>a.t-b.t);
  const pacs=S.contatos.flatMap(c=>((c.fin||{}).pacotes||[]).filter(p=>p.usadas<p.total).map(p=>({...p,c})));
  const porForma={};mes.forEach(p=>porForma[p.forma]=(porForma[p.forma]||0)+p.valor);const F=Object.entries(porForma).sort((a,b)=>b[1]-a[1]),mx=Math.max(1,...F.map(x=>x[1]));
  const lin=(c,t,sub,val,cor)=>`<div class="li clickable" data-fc="${c.id}"><div class="av sm">${esc(ini(c.nome||"✦"))}</div><div class="t"><b>${esc(t)}</b><small>${sub}</small></div><b style="${cor?"color:"+cor:""}">${val}</b></div>`;
  $("#v-financeiro").innerHTML=`<div class="grid kpis"><div class="card kpi"><span>Recebido este mês</span><b data-n="${Math.round(rec)}" data-brl>0</b><em>${mes.length} pagamento${mes.length===1?"":"s"}</em></div><div class="card kpi"><span>Em aberto</span><b data-n="${Math.round(dev.reduce((s,x)=>s+x.aberto,0))}" data-brl>0</b><em>${dev.length} paciente${dev.length===1?"":"s"}</em></div><div class="card kpi"><span>Orçamentos aguardando</span><b data-n="${Math.round(orcs.reduce((s,o)=>s+o.valor,0))}" data-brl>0</b><em>${orcs.length} orçamento${orcs.length===1?"":"s"}</em></div><div class="card kpi"><span>Pacotes em andamento</span><b data-n="${pacs.length}">0</b><em>${pacs.reduce((s,p)=>s+p.total-p.usadas,0)} sessões a usar</em></div></div>
  <div class="grid row2" style="margin-top:14px">
   <div class="card"><h3>Em aberto</h3><div class="sub">Quem ainda tem valor a pagar</div><div class="list">${dev.map(x=>lin(x.c,nomeDe(x.c),`cobrado ${brl(x.cob)} · recebido ${brl(x.rec)}`,brl(x.aberto),"var(--warn)")).join("")||`<div class="empty">Ninguém com valor em aberto ✦</div>`}</div></div>
   <div class="card"><h3>Orçamentos aguardando resposta</h3><div class="sub">Vale um contato para fechar</div><div class="list">${orcs.map(o=>lin(o.c,nomeDe(o.c),`${esc(o.desc)} · ${ago(o.t)}`,brl(o.valor))).join("")||`<div class="empty">Nenhum orçamento aberto.</div>`}</div></div>
   <div class="card"><h3>Pacotes em andamento</h3><div class="sub">Sessões já pagas que faltam usar</div><div class="list">${pacs.map(p=>lin(p.c,nomeDe(p.c),`${esc(p.trat)} · ${p.usadas} de ${p.total} usadas`,`faltam ${p.total-p.usadas}`,"var(--gold3)")).join("")||`<div class="empty">Nenhum pacote em andamento.</div>`}</div></div>
   <div class="card"><h3>Recebido por forma de pagamento</h3><div class="sub">Este mês</div><div class="hbars">${F.map(([k,v])=>`<div class="hb"><span>${esc(k)}</span><b>${brl(v)}</b><i style="--w:${100*v/mx}%;--c:#4fbf8b"></i></div>`).join("")||`<div class="empty">Nenhum pagamento neste mês.</div>`}</div></div>
  </div><p class="note" style="margin-top:12px">Os pagamentos, orçamentos e pacotes são lançados na ficha de cada paciente, na aba Financeiro.</p>`;
  $$("[data-fc]").forEach(b=>b.onclick=()=>openContato(b.dataset.fc,"fin"));countUp($("#v-financeiro"))}

/* ───────── ESTOQUE (lote, validade e em quem foi usado) ───────── */
let EST={f:"todos"};
const valDias=e=>e.validade?Math.floor((new Date(e.validade+"T23:59:59").getTime()-now())/DAY):9999;
const estSit=e=>{const d=valDias(e);return d<0?"vencido":d<=30?"vencendo":(+e.qtd||0)<=(+e.min||0)?"acabando":"ok"};
const estAlertas=()=>(S.estoque||[]).filter(e=>(+e.qtd||0)>0?estSit(e)!=="ok":(+e.min||0)>0).length;
const estUsaveis=()=>(S.estoque||[]).filter(e=>(+e.qtd||0)>0&&valDias(e)>=0).sort((a,b)=>valDias(a)-valDias(b));
function rEstoque(){const L=[...(S.estoque||[])].sort((a,b)=>valDias(a)-valDias(b));const n=k=>L.filter(e=>estSit(e)===k).length;
  const V=L.filter(e=>EST.f==="todos"||estSit(e)===EST.f);const cor={vencido:"#e07a6a",vencendo:"var(--warn)",acabando:"#7aa8e0",ok:"#4fbf8b"},nome={vencido:"Vencido",vencendo:"Vence em breve",acabando:"Acabando",ok:"Em dia"};
  $("#v-estoque").innerHTML=`<div class="filters"><button class="chip ${EST.f==="todos"?"on":""}" data-ef="todos">Todos · ${L.length}</button><button class="chip ${EST.f==="vencido"?"on":""}" data-ef="vencido">Vencidos · ${n("vencido")}</button><button class="chip ${EST.f==="vencendo"?"on":""}" data-ef="vencendo">Vencem em 30 dias · ${n("vencendo")}</button><button class="chip ${EST.f==="acabando"?"on":""}" data-ef="acabando">Acabando · ${n("acabando")}</button><span style="flex:1"></span><button class="btn btn-g btn-sm" id="esNovo">Novo lote</button></div>
  <div class="card" style="padding:0;overflow:auto"><table class="tbl"><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th>Quantidade</th><th class="hide-m">Unidade</th><th>Situação</th><th></th></tr></thead><tbody>
  ${V.map(e=>{const s=estSit(e),d=valDias(e);return`<tr><td><b style="font-weight:500">${esc(e.produto)}</b></td><td>${esc(e.lote||"—")}</td><td>${e.validade?dfmt(new Date(e.validade+"T12:00"),{day:"2-digit",month:"2-digit",year:"numeric"}):"—"}${s==="vencendo"?` <span class="muted">(${d===0?"hoje":d+" dias"})</span>`:""}</td><td>${+e.qtd||0} ${esc(e.un||"")}${e.min?` <span class="muted">· mín. ${e.min}</span>`:""}</td><td class="hide-m">${esc(e.unidade||"")}</td><td><span class="pill" style="color:${cor[s]}"><i></i>${nome[s]}</span></td><td style="text-align:right;white-space:nowrap"><button class="btn btn-o btn-sm" data-eb="${e.id}">${s==="vencido"&&(+e.qtd||0)>0?"Descartar":"Dar baixa"}</button> <button class="btn btn-o btn-sm" data-ee="${e.id}">Abrir</button></td></tr>`}).join("")||`<tr><td colspan="7" class="empty">${L.length?"Nenhum lote nessa situação.":"Nenhum lote cadastrado. Clique em Novo lote."}</td></tr>`}
  </tbody></table></div><p class="note" style="margin-top:10px">Cada baixa guarda o paciente e a data. Abrindo um lote, você vê em quem ele foi usado. Lote vencido não pode ser usado.</p>`;
  $$("[data-ef]").forEach(b=>b.onclick=()=>{EST.f=b.dataset.ef;rEstoque()});$("#esNovo").onclick=()=>modalLote();
  $$("[data-ee]").forEach(b=>b.onclick=()=>modalLote(S.estoque.find(e=>e.id===b.dataset.ee)));$$("[data-eb]").forEach(b=>b.onclick=()=>modalBaixa(S.estoque.find(e=>e.id===b.dataset.eb)))}
function modalLote(e){const U=["frasco","seringa","ampola","unidade","caixa","ml"];modal(`<h3>${e?"Lote":"Novo lote"}</h3><div class="form">
  <label>Produto<input id="elP" value="${esc(e?.produto||"")}" placeholder="Ex.: Toxina botulínica 100U" list="elPs"><datalist id="elPs">${[...new Set((S.estoque||[]).map(x=>x.produto))].map(p=>`<option value="${esc(p)}">`).join("")}</datalist></label>
  <div class="f2"><label>Lote<input id="elL" value="${esc(e?.lote||"")}" placeholder="Como está na embalagem"></label><label>Validade<input id="elV" type="date" value="${esc(e?.validade||"")}"></label></div>
  <div class="f2"><label>Quantidade<input id="elQ" inputmode="decimal" value="${e?+e.qtd||0:""}"></label><label>Medida<select id="elU">${U.map(u=>`<option ${(e?.un||"frasco")===u?"selected":""}>${u}</option>`).join("")}</select></label></div>
  <div class="f2"><label>Unidade da clínica<select id="elC">${UNIDADES.map(u=>`<option ${e?.unidade===u?"selected":""}>${u}</option>`).join("")}</select></label><label>Avisar quando chegar a<input id="elM" inputmode="numeric" value="${e?.min??""}" placeholder="Ex.: 2"></label></div></div>
  ${e?`<div class="eyebrow" style="margin:16px 0 8px">Em quem este lote foi usado · ${(e.usos||[]).length}</div><div class="list" style="max-height:180px;overflow:auto">${[...(e.usos||[])].sort((a,b)=>b.t-a.t).map(u=>`<div class="li"><div class="t"><b>${esc(u.nome||(u.trat&&u.trat.startsWith("Descarte")?"Descarte":"Sem paciente"))}</b><small>${dia(u.t)}${u.trat?" · "+esc(u.trat):""}${u.by?" · "+esc(u.by):""}</small></div><b>${u.qtd} ${esc(e.un||"")}</b></div>`).join("")||`<div class="empty">Ainda não foi usado.</div>`}</div>`:""}
  <div class="mfoot" style="justify-content:space-between">${e&&isAdmin()?`<button class="btn btn-o btn-x btn-sm" id="elDel">Excluir lote</button>`:"<span></span>"}<span style="display:flex;gap:8px"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="elGo">Salvar</button></span></div>`,()=>{
  $("#elGo").onclick=()=>{const p=$("#elP").value.trim();if(!p)return toast("Digite o produto");if(!$("#elL").value.trim()||!$("#elV").value)return toast("Lote e validade são obrigatórios");
    const it=e||{id:"e"+uid(),usos:[],criado:now()};Object.assign(it,{produto:p,lote:$("#elL").value.trim(),validade:$("#elV").value,qtd:Math.max(0,parseFloat($("#elQ").value.replace(",","."))||0),un:$("#elU").value,unidade:$("#elC").value,min:+digits($("#elM").value)||0});
    DB.put("estoque",it);closeModal();toast("Estoque atualizado");render()};
  const dl=$("#elDel");if(dl)dl.onclick=()=>{if(!confirm("Excluir este lote? O registro de quem recebeu também some."))return;DB.del("estoque",e.id);closeModal();render()}})}
function baixar(e,q,c,trat){e.qtd=Math.max(0,Math.round(((+e.qtd||0)-q)*100)/100);(e.usos=e.usos||[]).push({id:uid(),t:now(),cid:c?.id||"",nome:c?nomeDe(c):"",qtd:q,trat:trat||"",by:S.me?.nome||"Equipe"});DB.put("estoque",e)}
function modalBaixa(e){if(!e)return;if(!((+e.qtd||0)>0))return toast("Este lote está zerado. Para repor, clique em Abrir e mude a quantidade");
  const venc=valDias(e)<0;const pac=venc?[]:S.contatos.filter(x=>x.nome&&x.etapa!=="perdido").sort((x,y)=>String(x.nome).localeCompare(String(y.nome)));modal(`<h3>${venc?"Descartar lote vencido":"Dar baixa"}</h3><p class="muted" style="margin:-8px 0 14px">${esc(e.produto)} · lote ${esc(e.lote)} · ${+e.qtd} ${esc(e.un||"")} no estoque</p><div class="form">
  ${venc?`<p class="note" style="margin:0">Lote vencido não pode ser usado em paciente. A baixa fica registrada como descarte.</p>`:""}
  <label>Paciente<select id="bxC"><option value="">${venc?"Descarte por vencimento":"Sem paciente (perda, quebra, vencimento)"}</option>${pac.map(x=>`<option value="${x.id}">${esc(x.nome)}</option>`).join("")}</select></label>
  <label>Quantidade ${venc?"descartada":"usada"} (${esc(e.un||"")})<input id="bxQ" inputmode="decimal" value="${venc?+e.qtd:1}"></label></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="bxGo">Dar baixa</button></div>`,()=>{
  $("#bxGo").onclick=()=>{const q=parseFloat($("#bxQ").value.replace(",","."));if(!(q>0))return toast("Digite a quantidade");if(q>+e.qtd)return toast("Não há essa quantidade no estoque");
    const c=byC($("#bxC").value);baixar(e,q,c,c?"":(venc?"Descarte por vencimento":"Baixa sem paciente"));if(c)addHist(c,"nota",`Produto usado: ${e.produto} · lote ${e.lote} · ${q} ${e.un||""}`);closeModal();toast("Baixa registrada");render()}})}

/* ───────── FOTOS DE ANTES E DEPOIS + AUTORIZAÇÃO ───────── */
const FOTOS={};const USO_FOTO={prontuario:"Só para acompanhamento, dentro da clínica",anonimo:"Pode divulgar sem mostrar quem é",divulgar:"Pode divulgar"};
const fotosDemo=()=>LS.get("crm_demo_fotos",{});
async function reduzFoto(file,max=1400){const url=URL.createObjectURL(file);try{const img=await new Promise((ok,er)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>er(new Error("Não consegui abrir essa imagem"));i.src=url});
    const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const cv=document.createElement("canvas");cv.width=Math.round(img.naturalWidth*k);cv.height=Math.round(img.naturalHeight*k);
    const g=cv.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,cv.width,cv.height);g.drawImage(img,0,0,cv.width,cv.height);
    let q=.82,d=cv.toDataURL("image/jpeg",q);while(d.length>900000&&q>.4){q-=.12;d=cv.toDataURL("image/jpeg",q)}return d}finally{URL.revokeObjectURL(url)}}
async function fotoSrc(c,f){if(FOTOS[f.id])return FOTOS[f.id];if(MODE==="demo")return FOTOS[f.id]=fotosDemo()[f.id]||"";
  const d=await api(`/crm/foto?cid=${encodeURIComponent(c.id)}&id=${encodeURIComponent(f.id)}`);return FOTOS[f.id]=d.data}
function fotosTab(c){const F=c.fotos||[];const grupo=(tipo,tit)=>{const L=F.filter(f=>f.tipo===tipo).sort((a,b)=>b.t-a.t);return`<div class="eyebrow" style="margin:16px 0 8px">${tit} · ${L.length}</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px">${L.map(f=>`<button data-foto="${f.id}" style="position:relative;aspect-ratio:3/4;border-radius:12px;overflow:hidden;border:1px solid var(--line);background:var(--card2);padding:0" aria-label="Abrir foto de ${dia(f.t)}"><img alt="" data-fimg="${f.id}" style="width:100%;height:100%;object-fit:cover;display:block"><span style="position:absolute;left:0;right:0;bottom:0;padding:14px 8px 6px;font-size:11px;color:#fff;text-align:left;background:linear-gradient(transparent,rgba(0,0,0,.75))">${dia(f.t)}${f.trat?"<br>"+esc(f.trat):""}</span></button>`).join("")||`<div class="empty" style="grid-column:1/-1">Nenhuma.</div>`}</div>`};
  const ok=c.consentFoto;
  return`<div class="card" style="padding:14px 16px;border-color:${ok?"rgba(79,191,139,.35)":"var(--line2)"}"><b style="color:${ok?"#4fbf8b":"var(--warn)"}">${ok?"Fotos autorizadas pelo paciente":"Paciente ainda não autorizou fotos"}</b>
    <div class="muted" style="font-size:12.5px;margin-top:4px;line-height:1.5">${ok?`${esc(USO_FOTO[c.consentFotoUso]||USO_FOTO.prontuario)}${c.consentFotoEm?" · registrado em "+dia(c.consentFotoEm):""}${c.consentFotoPor?" por "+esc(c.consentFotoPor):""}${c.consentFotoComo?" · "+esc(c.consentFotoComo):""}`:"Sem autorização registrada, o CRM não guarda fotos de antes e depois. Peça o termo assinado e registre aqui."}</div>
    <div class="actions" style="margin-top:10px">${ok?`<button class="btn btn-o btn-sm" id="ftAut">Alterar autorização</button><button class="btn btn-o btn-x btn-sm" id="ftRev">Paciente retirou a autorização</button>`:`<button class="btn btn-g btn-sm" id="ftAut">Registrar autorização</button>`}<button class="btn btn-o btn-sm" data-fup="termo">Guardar foto do termo assinado</button></div></div>
  ${ok?`<div class="actions" style="margin-top:14px"><button class="btn btn-g btn-sm" data-fup="antes">Adicionar foto de antes</button><button class="btn btn-g btn-sm" data-fup="depois">Adicionar foto de depois</button></div>`:""}
  ${grupo("antes","Antes")}${grupo("depois","Depois")}${grupo("termo","Termo de autorização")}
  <input type="file" id="ftFile" accept="image/*" hidden>
  <p class="note" style="margin-top:14px">${MODE==="demo"?"Na demonstração as fotos ficam só neste navegador.":"As fotos ficam no servidor da clínica e só aparecem para quem está logado. Só o administrador apaga."} Para divulgar uma foto, confira antes se a autorização permite.</p>`}
function bindFotos(c){
  $$("[data-fimg]").forEach(async im=>{const f=(c.fotos||[]).find(x=>x.id===im.dataset.fimg);try{im.src=await fotoSrc(c,f)}catch(e){im.alt="não carregou"}});
  $$("[data-foto]").forEach(b=>b.onclick=()=>modalFoto(c,(c.fotos||[]).find(x=>x.id===b.dataset.foto)));
  const inp=$("#ftFile");let tipo="antes";$$("[data-fup]").forEach(b=>b.onclick=()=>{tipo=b.dataset.fup;inp.value="";inp.click()});
  inp.onchange=async()=>{const file=inp.files[0];if(!file)return;toast("Guardando a foto…");
    try{const data=await reduzFoto(file);const ult=[...(c.trats||[])].sort((a,b)=>b.data-a.data)[0];const trat=tipo==="termo"?"":(ult?.trat||(c.interesse!=="Avaliação"&&c.interesse)||"");
      if(MODE==="demo"){const D=fotosDemo();if(Object.keys(D).length>=8)return toast("Na demonstração cabem até 8 fotos");const f={id:"f"+uid(),tipo,t:now(),trat,by:S.me?.nome||"Equipe"};D[f.id]=data;LS.set("crm_demo_fotos",D);if(!fotosDemo()[f.id])return toast("Sem espaço neste navegador para mais fotos");FOTOS[f.id]=data;c.fotos=[...(c.fotos||[]),f];addHist(c,"nota",tipo==="termo"?"Termo de autorização de imagem guardado":`Foto de ${tipo} guardada`)}
      else{const r=await api("/crm/foto",{cid:c.id,tipo,data,trat});FOTOS[r.foto.id]=data;const i=S.contatos.findIndex(x=>x.id===c.id);if(i>=0)S.contatos[i]=r.contato}
      toast("Foto guardada");drawContato()}catch(e){toast(e.message)}};
  const au=$("#ftAut");if(au)au.onclick=()=>modalAutFoto(c);
  const rv=$("#ftRev");if(rv)rv.onclick=()=>{if(!confirm("Registrar que o paciente retirou a autorização? As fotos continuam guardadas até o administrador apagar, mas não podem mais ser divulgadas."))return;
    Object.assign(c,{consentFoto:false,consentFotoUso:"",consentFotoEm:0});addHist(c,"nota","Paciente retirou a autorização de uso de fotos");drawContato()}}
function modalAutFoto(c){modal(`<h3>Autorização de fotos</h3><p class="muted" style="margin:-8px 0 14px">Registre o que ${esc((c.nome||"o paciente").split(" ")[0])} autorizou. Guarde também a foto do termo assinado.</p><div class="form">
  <label>O que foi autorizado<select id="afU">${Object.entries(USO_FOTO).map(([k,v])=>`<option value="${k}" ${c.consentFotoUso===k?"selected":""}>${v}</option>`).join("")}</select></label>
  <label>Como autorizou<select id="afC">${["Termo assinado","Por escrito no WhatsApp","Por e-mail"].map(x=>`<option ${c.consentFotoComo===x?"selected":""}>${x}</option>`).join("")}</select></label></div>
  <div class="mfoot"><button class="btn btn-o" data-close>Cancelar</button><button class="btn btn-g" id="afGo">Registrar</button></div>`,()=>{
  $("#afGo").onclick=()=>{Object.assign(c,{consentFoto:true,consentFotoUso:$("#afU").value,consentFotoComo:$("#afC").value,consentFotoEm:now(),consentFotoPor:S.me?.nome||"Equipe"});
    addHist(c,"nota",`Autorização de fotos registrada: ${USO_FOTO[c.consentFotoUso]} (${c.consentFotoComo})`);closeModal();toast("Autorização registrada");drawContato()}})}
function modalFoto(c,f){if(!f)return;modal(`<h3>${f.tipo==="termo"?"Termo de autorização":"Foto de "+f.tipo}</h3><p class="muted" style="margin:-8px 0 12px">${dia(f.t)}${f.trat?" · "+esc(f.trat):""}${f.by?" · guardada por "+esc(f.by):""}</p>
  <img id="mfI" alt="" style="width:100%;max-height:62vh;object-fit:contain;border-radius:12px;background:#000">
  <div class="mfoot" style="justify-content:space-between">${isAdmin()?`<button class="btn btn-o btn-x btn-sm" id="mfDel">Apagar foto</button>`:"<span></span>"}<button class="btn btn-o" data-close>Fechar</button></div>`,async()=>{
  try{$("#mfI").src=await fotoSrc(c,f)}catch(e){toast(e.message)}
  const dl=$("#mfDel");if(dl)dl.onclick=async()=>{if(!confirm("Apagar esta foto de vez?"))return;
    try{if(MODE==="demo"){const D=fotosDemo();delete D[f.id];LS.set("crm_demo_fotos",D);c.fotos=c.fotos.filter(x=>x.id!==f.id);DB.put("contatos",c)}else{const r=await api("/crm/foto-apagar",{cid:c.id,id:f.id});const i=S.contatos.findIndex(x=>x.id===c.id);if(i>=0)S.contatos[i]=r.contato}
      delete FOTOS[f.id];closeModal();toast("Foto apagada");drawContato()}catch(e){toast(e.message)}}})}

/* ───────── AUTOMAÇÕES DA MUSE ───────── */
const AUTO_PADRAO={confirmar:true,retorno:true,pos:true,avaliacao:false,linkGoogle:"",diasAvaliacao:7,modelos:{}};
const autoDe=()=>({...AUTO_PADRAO,...(S.cfg.auto||{}),modelos:{...((S.cfg.auto||{}).modelos||{})}});
const AUTOS=[["confirmar","Confirmar consulta","Um dia antes, pede a confirmação. “Sim” marca Confirmado na agenda; “preciso remarcar” chama a recepção."],["retorno","Chamar para o retorno","Quando o prazo de retorno do procedimento está chegando, convida a marcar."],["pos","Pós-procedimento","No dia seguinte, pergunta como a pessoa está."],["avaliacao","Pedir avaliação no Google","Alguns dias depois, envia o link para avaliar a clínica."]];
function autoCard(){const a=autoDe();const srv=MODE==="server";
  return`<div class="card" style="margin-top:14px" id="autoBox"><h3>Mensagens automáticas</h3><div class="sub">A Muse envia sozinha, das 10h às 19h, de segunda a sábado, só para quem autorizou contato pelo WhatsApp</div>
  <div class="list">${AUTOS.map(([k,n,d])=>`<div class="li" style="align-items:flex-start"><div class="t"><b>${n}</b><small style="white-space:normal;line-height:1.45">${d}</small>${isAdmin()?`<input data-am="${k}" value="${esc(a.modelos[k]||"")}" placeholder="Nome do modelo aprovado no WhatsApp" aria-label="Nome do modelo aprovado para ${n}" style="display:block;margin-top:8px;width:100%;max-width:340px;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:8px 10px;color:var(--txt);font:inherit;font-size:12.5px">`:""}</div><div class="sw ${a[k]?"on":""}" data-asw="${k}" role="switch" aria-checked="${!!a[k]}" aria-label="${n}" tabindex="0"></div></div>`).join("")}</div>
  <div class="form" style="margin-top:12px"><div class="f2"><label>Link de avaliação no Google<input id="auL" value="${esc(a.linkGoogle||"")}" placeholder="https://g.page/r/…/review"></label><label>Pedir avaliação depois de quantos dias<input id="auD" inputmode="numeric" value="${a.diasAvaliacao}"></label></div></div>
  <p class="note" style="margin-top:10px">Regra do WhatsApp: depois de 24 horas sem o paciente escrever, só é possível enviar um <b>modelo aprovado</b>. Cadastre os modelos no parceiro do WhatsApp e escreva o nome de cada um acima. Sem modelo, a mensagem não sai e o aviso continua em Retornos para a recepção enviar. Quem responder “parar” deixa de receber. Os textos são os de Mensagens prontas.</p>
  <div class="actions" style="justify-content:flex-end;margin-top:10px">${isAdmin()?`<button class="btn btn-o btn-sm" id="auRun">${srv?"Enviar agora o que estiver pendente":"Ver exemplo na demonstração"}</button>`:""}<button class="btn btn-g btn-sm" id="auS">Salvar automações</button></div></div>`}
function bindAuto(){const ler=()=>{const a=autoDe();$$("[data-asw]").forEach(s=>a[s.dataset.asw]=s.classList.contains("on"));$$("[data-am]").forEach(i=>a.modelos[i.dataset.am]=i.value.trim().toLowerCase().replace(/[^a-z0-9_]/g,""));
    const l=$("#auL").value.trim();a.linkGoogle=/^https:\/\/\S+$/.test(l)?l:"";a.diasAvaliacao=Math.min(30,Math.max(2,+digits($("#auD").value)||7));return{a,linkRuim:!!l&&!a.linkGoogle}};
  $$("[data-asw]").forEach(s=>{const f=()=>{s.classList.toggle("on");s.setAttribute("aria-checked",s.classList.contains("on"))};s.onclick=f;s.onkeydown=e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();f()}}});
  $("#auS").onclick=async()=>{const{a,linkRuim}=ler();if(linkRuim)return toast("O link do Google precisa começar com https://");if(a.avaliacao&&!a.linkGoogle)return toast("Para pedir avaliação, cole o link do Google");await DB.putCfg({auto:a});toast("Automações salvas")};
  const rn=$("#auRun");if(rn)rn.onclick=async()=>{if(MODE==="demo")return demoAuto();rn.disabled=true;
    try{const r=await api("/crm/auto-rodar",{});toast(r.motivo?"Nada enviado: "+r.motivo:`${r.enviadas} enviada${r.enviadas===1?"":"s"}${r.semModelo?` · ${r.semModelo} sem modelo aprovado`:""}${r.erros?` · ${r.erros} com erro`:""}`)}catch(e){toast(e.message)}rn.disabled=false}}
function demoAuto(){const am=sod(now())+DAY;const a=S.agenda.find(x=>sod(x.inicio)===am&&x.status==="agendado"&&byC(x.cid)?.tel)||S.agenda.find(x=>x.inicio>now()&&x.status==="agendado"&&byC(x.cid)?.tel);
  if(!a)return toast("Marque um horário para amanhã e tente de novo");const c=byC(a.cid);const txt=fill(cfg("msgs").find(m=>m.id==="confirmar").t,c,a);
  const m1={id:uid(),cid:c.id,t:now(),de:"muse",txt,auto:"confirmar"};pushMsg(c.id,m1);resumo(c,m1);addHist(c,"muse","Muse pediu a confirmação do horário");
  setTimeout(()=>{demoPacienteAuto(c,a)},1800);toast("Exemplo: a Muse pediu a confirmação para "+nomeDe(c).split(" ")[0]);CV.id=c.id;go("conversas")}
function demoPacienteAuto(c,a){const m2={id:uid(),cid:c.id,t:now(),de:"paciente",txt:"Sim, confirmado!"};pushMsg(c.id,m2);resumo(c,m2);
  a.status="confirmado";DB.put("agenda",a);const m3={id:uid(),cid:c.id,t:now()+1,de:"muse",txt:`Confirmado! Esperamos você às ${hfmt(a.inicio)}, na unidade ${a.unidade}. ✨`,auto:"resposta"};pushMsg(c.id,m3);resumo(c,m3);
  addHist(c,"muse","Confirmou pelo WhatsApp · agenda marcada como Confirmado");DB.saveDemo();if(VIEW==="conversas"){rConvList();drawChat()}counts();ping()}

/* ───────── AGENDA NO GOOGLE ───────── */
function gcalCard(){return MODE==="server"&&isAdmin()?`<div class="card" style="margin-top:14px"><h3>Agenda no Google Agenda</h3><div class="sub">Veja os horários da clínica no Google Agenda do celular</div><div id="gcBox"><p class="note">Carregando…</p></div></div>`:
  MODE==="demo"?`<div class="card" style="margin-top:14px"><h3>Agenda no Google Agenda</h3><div class="sub">Veja os horários da clínica no Google Agenda do celular</div><p class="note">Disponível quando o CRM está ligado ao servidor: o administrador cria um link secreto e assina no Google Agenda.</p></div>`:""}
async function bindGcal(){const box=$("#gcBox");if(!box)return;const pinta=d=>{if(!$("#gcBox"))return;
    $("#gcBox").innerHTML=d.ligado?`<div class="form"><label>Link secreto da agenda<input id="gcU" readonly value="${esc(d.url)}"></label>
      <label>O que aparece no Google<select id="gcM"><option value="discreto" ${d.modo==="discreto"?"selected":""}>Discreto: só o primeiro nome e a unidade</option><option value="completo" ${d.modo==="completo"?"selected":""}>Completo: nome e procedimento</option></select></label></div>
      <p class="note" style="margin-top:8px">No computador, abra o Google Agenda → “Outras agendas” → “+” → “Do URL” e cole o link. O Google atualiza sozinho, mas pode levar algumas horas. Quem tiver este link vê a agenda: não compartilhe. Se vazar, troque o link.</p>
      <div class="actions" style="margin-top:8px"><button class="btn btn-g btn-sm" id="gcC">Copiar link</button><button class="btn btn-o btn-sm" id="gcN">Trocar o link</button><button class="btn btn-o btn-x btn-sm" id="gcOff">Desligar</button></div>`
      :`<p class="note" style="margin-bottom:10px">Cria um link secreto que o Google Agenda lê. Os horários passam a aparecer lá, só para leitura.</p><div class="actions"><button class="btn btn-g btn-sm" id="gcOn">Criar link da agenda</button></div>`;
    const on=(id,f)=>{const e=$("#"+id);if(e)e.onclick=f};const chama=async b=>{try{pinta(await api("/crm/agenda-link",b))}catch(e){toast(e.message)}};
    on("gcOn",()=>chama({}));on("gcN",()=>{if(confirm("Trocar o link? O link antigo para de funcionar e será preciso assinar de novo no Google."))chama({novo:true})});on("gcOff",()=>{if(confirm("Desligar a agenda no Google?"))chama({desligar:true})});
    on("gcC",async()=>{try{await navigator.clipboard.writeText(d.url);toast("Link copiado")}catch(e){$("#gcU").select();toast("Selecione e copie o link")}});
    const m=$("#gcM");if(m)m.onchange=()=>chama({modo:m.value});const gu=$("#gcU");if(gu)gu.onfocus=()=>gu.select()};
  try{pinta(await api("/crm/agenda-link"))}catch(e){box.innerHTML=`<p class="note">Não consegui carregar: ${esc(e.message)}</p>`}}

/* ───────── LIGAR O WHATSAPP OFICIAL ───────── */
function waCard(){if(MODE!=="server"||!isAdmin())return"";const ok=(b,t)=>`<li style="display:flex;gap:10px;align-items:baseline"><b style="color:${b?"var(--ok)":"var(--warn)"};width:16px">${b?"✓":"○"}</b><span>${t}</span></li>`;
  return`<div class="card" style="margin-top:14px" id="waBox"><h3>WhatsApp oficial</h3><div class="sub">O que falta para as mensagens chegarem aqui e a Muse responder</div>
  <ul style="list-style:none;display:grid;gap:8px;margin:6px 0 12px;font-size:13.5px">${ok(S.whatsapp,"Token e número do WhatsApp na Cloudflare (WA_TOKEN e WA_PHONE_ID)")}${ok(S.ia,"Inteligência artificial ligada")}${ok(S.waLigado,"Número ligado a este servidor")}</ul>
  <div class="actions"><button class="btn ${S.waLigado?"btn-o":"btn-g"} btn-sm" id="waGo" ${S.whatsapp?"":"disabled"}>${S.waLigado?"Ligar de novo":"Ligar o WhatsApp"}</button></div>
  <p class="note" style="margin-top:8px">${S.whatsapp?"O botão cadastra este servidor na Meta, liga a conta do WhatsApp e registra o número. Pode apertar de novo sem problema.":"Primeiro coloque WA_TOKEN, WA_PHONE_ID, WA_APP_SECRET e WA_VERIFY_TOKEN na Cloudflare, em Variables and Secrets. Depois atualize esta página."} Para testar com calma, deixe a Muse desligada: as mensagens chegam em Conversas e ninguém responde sozinho.</p></div>`}
function bindWa(){const b=$("#waGo");if(!b)return;b.onclick=async()=>{b.disabled=true;b.textContent="Ligando…";
  try{const r=await api("/crm/wa-ligar",{});S.waLigado=true;toast("WhatsApp ligado! Mande uma mensagem para o número do CRM para testar");rMuse()}catch(e){toast(e.message);b.disabled=false;b.textContent="Ligar o WhatsApp"}}}
/* ───────── MUSE DO DOUTOR: o Dr. Malcolm consulta e atualiza o CRM pelo WhatsApp ───────── */
const drDe=()=>{const d={ligado:false,numeros:[],...(((S.cfg.muse||{}).doutor)||{})};d.avisos={resumo:true,hora:7,leads:true,...(d.avisos||{})};return d};
function drCard(){const d=drDe(),adm=isAdmin();const fmt=n=>{const l=String(n).replace(/^55/,"");return l.length>=10?`(${l.slice(0,2)}) ${l.slice(2,-4)}-${l.slice(-4)}`:n};
  return`<div class="card" style="margin-top:14px" id="drBox"><div style="display:flex;align-items:center;gap:14px"><div style="flex:1"><h3>Muse do doutor</h3><div class="sub" style="margin:0">O Dr. Malcolm manda mensagem para o robô do Telegram e a Muse consulta ou atualiza o CRM</div></div>${adm?`<div class="sw ${d.ligado?"on":""}" id="drSw" role="switch" aria-checked="${d.ligado}" aria-label="Ligar Muse do doutor" tabindex="0"></div>`:`<span class="pill" style="color:${d.ligado?"var(--ok)":"var(--mut)"}"><i></i>${d.ligado?"ligada":"desligada"}</span>`}</div>
  <div class="form" style="margin-top:12px">${tgBloco()}
  <fieldset style="border:0;padding:0;margin:12px 0 0;display:grid;gap:8px"><legend style="font-size:13px;font-weight:600;margin-bottom:6px">A Muse avisa sozinha no Telegram</legend>
    <div style="display:flex;align-items:flex-start;gap:10px;font-size:13.5px"><input type="checkbox" id="drAvR" ${d.avisos.resumo?"checked":""} ${adm?"":"disabled"} style="width:18px;height:18px;flex:none;margin-top:2px" aria-describedby="drAvRt"><span id="drAvRt"><label for="drAvR" style="display:inline;font-size:13.5px;color:inherit;margin:0">Resumo do dia (agenda, quem falta confirmar, retornos e quem está devendo), às</label>
      <select id="drAvH" ${adm?"":"disabled"} aria-label="Hora do resumo" style="width:auto;display:inline-block;padding:4px 8px;margin-left:4px">${Array.from({length:18},(_,i)=>i+5).map(h=>`<option value="${h}" ${h===+d.avisos.hora?"selected":""}>${h}h</option>`).join("")}</select></span></div>
    <label style="display:flex;align-items:flex-start;gap:10px;font-size:13.5px"><input type="checkbox" id="drAvL" ${d.avisos.leads?"checked":""} ${adm?"":"disabled"} style="width:18px;height:18px;flex:none;margin-top:2px">Contato novo que chegar pelo site ou pelo app</label></fieldset>
  <label style="margin-top:12px">WhatsApp do doutor (opcional, só se usar o WhatsApp oficial; até 5, separados por vírgula)<input id="drN" ${adm?"":"disabled"} value="${esc(d.numeros.map(fmt).join(", "))}" placeholder="(11) 98150-7047" inputmode="tel"></label></div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px;margin-top:12px">${["Quem tenho amanhã?","Marca a Juliana Freitas quinta 15h na Vila Diva, botox","A Ana Souza fez lábios hoje, 1.800 no Pix","A Bia pagou 500 no cartão","Anota na ficha da Carla: alérgica a lidocaína","Contato novo: Paula, 11 98888-7777, harmonização","Quem está devendo?","Quem precisa de retorno?"].map(x=>`<div class="tpl" style="padding:10px 12px;font-size:12.5px">“${x}”</div>`).join("")}</div>
  <p class="note" style="margin-top:10px">Só funciona a partir dos aparelhos ligados acima. Consultas respondem na hora; para gravar qualquer coisa a Muse mostra um resumo e espera o doutor responder <b>SIM</b>. Nada é apagado por mensagem. Tudo fica no histórico da ficha como “Dr. Malcolm (Telegram)”.${adm?"":" Só o administrador muda esta configuração."}</p>
  ${adm?`<div class="actions" style="justify-content:flex-end;margin-top:10px"><button class="btn btn-g btn-sm" id="drS">Salvar</button></div>`:""}</div>`}
function bindDr(){const sw=$("#drSw");if(!sw)return;const f=()=>{sw.classList.toggle("on");sw.setAttribute("aria-checked",sw.classList.contains("on"))};sw.onclick=f;sw.onkeydown=e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();f()}};
  $("#drS").onclick=async()=>{const nums=$("#drN").value.split(/[,;\n]/).map(x=>x.replace(/\D/g,"")).filter(Boolean);
    if(nums.some(n=>n.length<10||n.length>13))return toast("Confira os números: cada um com DDD");if(nums.length>5)return toast("No máximo 5 números");
    const lig=sw.classList.contains("on");if(lig&&!nums.length&&!(S.tg&&S.tg.ligados))return toast("Ligue o Telegram do doutor antes (botão acima)");
    await DB.putCfg({muse:{...(S.cfg.muse||{}),ligada:museOn(),doutor:{ligado:lig,numeros:nums,avisos:{resumo:$("#drAvR").checked,hora:+$("#drAvH").value,leads:$("#drAvL").checked}}}});toast(lig?"Muse do doutor ligada":"Muse do doutor salva (desligada)");rMuse()}}
/* Telegram do doutor: liga o robô e gera um link de uso único para o celular dele */
let TGLINK="";
function tgBloco(){if(MODE!=="server")return"";const t=S.tg||{},adm=isAdmin();
  if(!t.token)return`<div class="tpl" style="padding:12px 14px;font-size:13px;line-height:1.55"><b>Telegram ainda não configurado.</b> Crie o robô no @BotFather (/newbot) e coloque o token na Cloudflare, em Variables and Secrets, com o nome <b>TG_TOKEN</b>. Depois atualize esta página.</div>`;
  const lig=t.ligados>0;
  return`<div class="tpl" style="padding:12px 14px;font-size:13px;line-height:1.55;display:grid;gap:10px">
    <div><b style="color:${lig?"var(--ok)":"var(--warn)"}">${lig?"✓":"○"}</b> ${lig?`Telegram ligado: ${esc((t.nomes||[]).join(", "))}`:"Nenhum celular ligado ao robô ainda"}${t.bot?` <span style="color:var(--mut)">(@${esc(t.bot)})</span>`:""}</div>
    ${TGLINK?`<div style="display:grid;gap:8px"><div>Abra este link <b>no celular do doutor</b> e toque em <b>Começar</b>. Vale por 1 hora e só uma vez.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="tgLk" readonly value="${esc(TGLINK)}" style="flex:1 1 280px;min-width:0;font-size:13px" aria-label="Link para o celular do doutor"><button class="btn btn-g btn-sm" id="tgCp">Copiar link</button></div></div>`:""}
    ${adm?`<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ${lig?"btn-o":"btn-g"} btn-sm" id="tgGo">${TGLINK?"Gerar outro link":lig?"Ligar outro celular":"Ligar o Telegram"}</button>${lig?`<button class="btn btn-o btn-sm" id="tgOff">Desligar todos</button>`:""}</div>`:""}</div>`}
function bindTg(){const g=$("#tgGo"),o=$("#tgOff"),c=$("#tgCp");
  const lk=$("#tgLk");if(lk)lk.onfocus=lk.onclick=()=>lk.select();
  if(c)c.onclick=async()=>{let ok=false;lk.focus();lk.select();try{ok=document.execCommand("copy")}catch{}
    if(!ok)try{await navigator.clipboard.writeText(TGLINK);ok=true}catch{}
    toast(ok?"Link copiado. Cole no WhatsApp do doutor":"Selecione o link na caixa e aperte Ctrl+C")};
  if(g)g.onclick=async()=>{g.disabled=true;g.textContent="Ligando…";try{const r=await api("/crm/tg-ligar",{});TGLINK=r.link;S.tg={...S.tg,bot:r.bot};rMuse();toast("Link pronto: abra no celular do doutor")}catch(e){toast(e.message);g.disabled=false;g.textContent="Ligar o Telegram"}};
  if(o)o.onclick=async()=>{if(!confirm("Desligar o Telegram? O doutor não vai mais conseguir mexer no CRM pelo robô até ligar de novo."))return;try{await api("/crm/tg-desligar",{});S.tg={...S.tg,ligados:0,nomes:[]};TGLINK="";rMuse();toast("Telegram desligado")}catch(e){toast(e.message)}}}
async function tgAtualiza(){if(MODE!=="server"||!TGLINK)return;try{const t=await api("/crm/tg-status",{});if(t.ligados>(S.tg.ligados||0)){S.tg=t;TGLINK="";toast("Telegram do doutor ligado!");if(document.getElementById("drBox"))rMuse()}}catch{}}
setInterval(tgAtualiza,5000);
/* ───────── TUTORIAL: passo a passo pelas abas, com "Entendi" e "Pular" ───────── */
const TOUR=[
 ["painel","Painel","O resumo do dia: horários de hoje, quem precisa de resposta, retornos e vendas do mês. Comece o dia por aqui."],
 ["#newBtn","Botão Novo","Cadastra um contato novo: nome, WhatsApp e o que a pessoa procura. Ele entra no Funil de vendas."],
 ["#q","Busca","Digite um nome ou telefone para achar a ficha de qualquer paciente na hora."],
 ["funil","Funil de vendas","Cada contato é um cartão. Arraste de coluna conforme avança: novo, em conversa, agendado, compareceu e fechado."],
 ["leads","Leads do app e do site","Quem tocou em WhatsApp no app ou no site aparece aqui sozinho, com o que estava olhando e um código."],
 ["conversas","Conversas","O WhatsApp da clínica. A Muse responde e chama a equipe quando precisa. Clique em Assumir para responder você."],
 ["pacientes","Pacientes","Todas as fichas. Abrindo uma ficha você vê histórico, procedimentos, financeiro, fotos e dados."],
 ["agenda","Agenda","Os horários da semana nas duas unidades. Clique num espaço vazio para marcar e num horário para confirmar ou remarcar."],
 ["retornos","Retornos","Quem já está na hora de voltar, como o retoque do botox. Um toque e a mensagem pronta abre no WhatsApp."],
 ["financeiro","Financeiro","Recebido no mês, quem está em aberto, orçamentos e pacotes. Os pagamentos são lançados na ficha do paciente."],
 ["estoque","Estoque","Cada lote com validade e quantidade. Dê baixa ao usar e o CRM lembra em qual paciente foi."],
 ["relatorios","Relatórios","De onde vêm os pacientes, o que mais vende e quanto cada canal faturou."],
 ["muse","Muse","A assistente do WhatsApp: liga e desliga, o que ela sabe e as mensagens automáticas, como confirmar consulta."],
 ["config","Configurações","Equipe e senhas, procedimentos, prazos de retorno e a agenda no Google. Aqui também dá para ver este tutorial de novo."]];
const tourChave=()=>"crm_tour_v1_"+(MODE==="demo"?"demo":(S.me?.email||S.me?.nome||"u"));
let TR=null;
function tourAbrir(){if(TR)return;closeModal();const cel=innerWidth<=860;
  const o=document.createElement("div");o.id="tour";o.setAttribute("role","dialog");o.setAttribute("aria-modal","true");o.setAttribute("aria-labelledby","trT");
  o.style.cssText="position:fixed;inset:0;z-index:95";
  o.innerHTML=`<div id="trBack" style="position:absolute;inset:0"></div><div id="trSpot" style="position:fixed;border-radius:14px;box-shadow:0 0 0 3px var(--gold2),0 0 0 9999px rgba(0,0,0,.72);transition:all .35s var(--ease);pointer-events:none"></div>
   <div id="trCard" style="position:fixed;width:min(330px,calc(100vw - 24px));background:#141317;border:1px solid var(--line2);border-radius:18px;padding:18px 18px 14px;box-shadow:0 24px 60px rgba(0,0,0,.7);transition:top .35s var(--ease),left .35s var(--ease)">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span id="trN" style="font-size:12px;color:var(--gold3);font-weight:600"></span><div id="trDots" style="display:flex;gap:4px"></div></div>
    <h3 id="trT" style="font-size:18px;margin:0 0 6px"></h3><p id="trP" style="color:var(--mut);font-size:13.5px;line-height:1.55;margin:0 0 14px"></p>
    <div style="display:flex;gap:8px;align-items:center"><button class="btn btn-o btn-sm" id="trPular">Pular</button><span style="flex:1"></span><button class="btn btn-o btn-sm" id="trVolta">Voltar</button><button class="btn btn-g btn-sm" id="trOk">Entendi</button></div></div>`;
  document.body.append(o);TR={i:0,cel,el:o};
  $("#trDots").innerHTML=TOUR.map(()=>`<i style="width:6px;height:6px;border-radius:50%;background:var(--line2);display:block"></i>`).join("");
  $("#trPular").onclick=()=>tourFim();$("#trOk").onclick=()=>TR.i<TOUR.length-1?tourIr(TR.i+1):tourFim(true);$("#trVolta").onclick=()=>TR.i&&tourIr(TR.i-1);
  o.addEventListener("keydown",e=>{if(e.key==="Escape")tourFim();if(e.key==="ArrowRight")$("#trOk").click();if(e.key==="ArrowLeft")$("#trVolta").click()});
  TR.onR=()=>tourPor();addEventListener("resize",TR.onR);tourIr(0)}
function tourAlvo(k){return k.startsWith("#")?$(k):$(`.nav button[data-v="${k}"]`)}
function tourIr(i){TR.i=i;const [k,t,p]=TOUR[i];
  if(!k.startsWith("#"))go(k);
  const precisaMenu=TR.cel&&!k.startsWith("#");$("#side").classList.toggle("open",precisaMenu);
  $("#trN").textContent=`${i+1} de ${TOUR.length}`;$("#trT").textContent=t;$("#trP").textContent=p;
  $$("#trDots i").forEach((d,j)=>d.style.background=j===i?"var(--gold2)":j<i?"var(--gold3)":"var(--line2)");
  $("#trVolta").hidden=i===0;$("#trOk").textContent=i===TOUR.length-1?"Concluir":"Entendi";
  const a=tourAlvo(k);if(a)a.scrollIntoView({block:"nearest"});
  tourPor();setTimeout(tourPor,precisaMenu?430:60);$("#trOk").focus()}
function tourPor(){if(!TR)return;const a=tourAlvo(TOUR[TR.i][0]),sp=$("#trSpot"),c=$("#trCard");
  if(!a||!a.offsetParent){sp.style.cssText+=";left:50%;top:50%;width:0;height:0";c.style.left=(innerWidth-c.offsetWidth)/2+"px";c.style.top=(innerHeight-c.offsetHeight)/2+"px";return}
  const r=a.getBoundingClientRect(),m=6;Object.assign(sp.style,{left:r.left-m+"px",top:r.top-m+"px",width:r.width+2*m+"px",height:r.height+2*m+"px"});
  const cw=c.offsetWidth,ch=c.offsetHeight,W=innerWidth,H=innerHeight;let x,y;
  if(r.right+16+cw<=W){x=r.right+16;y=r.top+r.height/2-ch/2}            // à direita do item
  else if(r.bottom+14+ch<=H){x=r.left+r.width/2-cw/2;y=r.bottom+14}       // embaixo
  else{x=r.left+r.width/2-cw/2;y=r.top-14-ch}                             // em cima
  c.style.left=Math.max(12,Math.min(W-cw-12,x))+"px";c.style.top=Math.max(12,Math.min(H-ch-12,y))+"px"}
function tourFim(ok){if(!TR)return;LS.set(tourChave(),Date.now());removeEventListener("resize",TR.onR);TR.el.remove();if(TR.cel)$("#side").classList.remove("open");
  TR=null;go("painel");if(ok)toast("Pronto! O tutorial fica em Configurações se precisar de novo")}
/* ── Programa do computador: mostra a versão em uso e avisa quando uma atualização chega ── */
function noPrograma(){return location.protocol==="app:"}
async function progInfo(acao){try{const r=await fetch("__programa/"+(acao||"info"),{method:acao?"POST":"GET"});if(r.ok)progInfo.i=await r.json()}catch(e){}return progInfo.i||null}
function progTexto(){const i=progInfo.i;return i?`Versão ${i.versao} em uso · as atualizações chegam sozinhas pela internet`:"As atualizações chegam sozinhas pela internet"}
function progFaixa(forcar){const i=progInfo.i;let f=$("#progFaixa");
  const pend=i&&i.pendente,inst=i&&i.precisaInstalador&&!pend;
  if(!pend&&!inst){if(f)f.remove();return}
  const chave=pend?"v"+pend.versao:"instalador";
  if(!forcar&&progFaixa.depois===chave)return;
  if(f)f.remove();
  f=document.createElement("div");f.id="progFaixa";f.setAttribute("role","status");
  f.style.cssText="position:fixed;right:16px;bottom:16px;z-index:9999;width:min(340px,calc(100vw - 32px));background:#17130c;border:1px solid var(--line2);border-radius:14px;padding:14px 16px;box-shadow:0 18px 50px rgba(0,0,0,.6);display:grid;gap:10px;font-size:13px;color:var(--txt)";
  const t=document.createElement("b");t.style.cssText="font-size:14px;color:var(--gold3)";t.textContent=pend?"Atualização do CRM pronta":"Há um programa novo do CRM";
  const d=document.createElement("span");d.style.cssText="color:var(--mut);line-height:1.45";
  d.textContent=pend?`Versão ${pend.versao}.${pend.notas?" "+pend.notas:""} Leva dois segundos. Se estiver preenchendo alguma ficha, salve antes.`:"Para receber as próximas novidades, instale o programa novo. Peça o instalador para quem cuida do CRM.";
  const a=document.createElement("div");a.style.cssText="display:flex;gap:8px;justify-content:flex-end";
  const mais=document.createElement("button");mais.className="btn btn-o btn-sm";mais.textContent=pend?"Depois":"Entendi";mais.onclick=()=>{progFaixa.depois=chave;f.remove()};a.append(mais);
  if(pend){const ok=document.createElement("button");ok.className="btn btn-g btn-sm";ok.textContent="Atualizar agora";ok.onclick=async()=>{ok.disabled=true;ok.textContent="Atualizando…";try{await fetch("__programa/aplicar",{method:"POST"})}catch(e){}};a.append(ok)}
  f.append(t,d,a);document.body.append(f)}
if(noPrograma()){progInfo().then(()=>progFaixa());setInterval(()=>progInfo().then(()=>progFaixa()),60000)}

(async function boot(){
  if(!SESS)return showLogin();
  try{await DB.load()}catch(e){toast("Erro ao carregar: "+e.message)}
  $("#meName").textContent=S.me?.nome||"Equipe";$("#meAv").textContent=ini(S.me?.nome);$("#meRole").textContent=MODE==="demo"?"Demonstração":S.me?.papel==="admin"?"Administrador":"Equipe";
  $("#modeBox").innerHTML=MODE==="demo"?`<b>Modo demonstração</b><br>Pacientes e valores fictícios, só neste navegador.`:`<b>● Ao vivo</b><br>Leads do app chegam sozinhos.`;
  const h=location.hash.slice(1);go(TITLES[h]?h:"painel");
  if(!LS.get(tourChave(),0))setTimeout(tourAbrir,900);                // primeira vez: mostra o tutorial
  if(MODE==="server"){setInterval(DB.poll,8000);bloqueioAuto();try{if("Notification"in window&&Notification.permission==="default")Notification.requestPermission()}catch(e){}}
  $("#outBtn").onclick=()=>{if(MODE==="demo"||confirm("Sair do CRM?"))sair()};
})();
