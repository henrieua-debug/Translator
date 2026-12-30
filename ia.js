// Fala direto com o provedor escolhido. A chave sai do aparelho só para a API desse provedor.
const IA=(()=>{
const P={
 claude:{nome:'Claude (Anthropic)',criar:'https://platform.claude.com/settings/keys'},
 openai:{nome:'OpenAI',criar:'https://platform.openai.com/api-keys'},
 gemini:{nome:'Gemini (Google)',criar:'https://aistudio.google.com/apikey'}};
let cfg={p:'claude',chave:{},vivo:{},foto:{}};
try{cfg={...cfg,...JSON.parse(localStorage.getItem('entendi.ia')||'{}')}}catch{}
const gravar=()=>{try{localStorage.setItem('entendi.ia',JSON.stringify(cfg));return true}catch{return false}};
const cab=(p,k)=>({claude:{'content-type':'application/json','x-api-key':k,'anthropic-version':'2026-10-21','anthropic-dangerous-direct-browser-access':'true'},openai:{'content-type':'application/json',authorization:'Bearer '+k},gemini:{'content-type':'application/json','x-goog-api-key':k}})[p];
const b64=b=>new Promise((y,n)=>{const r=new FileReader();r.onload=()=>y(r.result.split(',')[1]);r.onerror=()=>n({code:'image_rejected'});r.readAsDataURL(b)});
async function http(url,o,signal){
 let r,j;const t=AbortSignal.timeout(120000),c=new AbortController(),ab=()=>c.abort();
 signal?.addEventListener('abort',ab);t.addEventListener('abort',ab);if(signal?.aborted)ab();
 try{r=await fetch(url,{...o,signal:c.signal,referrerPolicy:'no-referrer'});j=await r.json().catch(()=>null)}
 catch{throw{code:signal?.aborted?'cancelled':'upstream_error'}}
 finally{signal?.removeEventListener('abort',ab)}
 if(r.ok&&j)return j;
 const m=String(j?.error?.message||'').replace(/(sk-|AIza)[^\s.]*/g,'(chave)').slice(0,200),cod=j?.error?.code;
 if(/missing scopes|insufficient permissions/i.test(m))throw{code:'escopo',message:m};
 if(cod==='insufficient_quota'||cod==='credit_balance_too_low'||/credit balance|exceeded your current quota/i.test(m))throw{code:'sem_saldo'};
 if(r.status===401||/api key not valid/i.test(m))throw{code:'chave',message:m};
 if(r.status===404)throw{code:'modelo'};
 if(r.status===429||r.status===402)throw{code:'rate_limited'};
 throw{code:r.status>=500?'upstream_error':'provedor',message:m};
}
async function gerar(input,{images=[],signal,json,vivo}={}){
 const p=cfg.p,k=cfg.chave[p],m=cfg[vivo?'vivo':'foto'][p];
 if(!k)throw{code:'sem_chave'};if(!m)throw{code:'modelo'};
 const turnos=[];for(const t of typeof input==='string'?[{role:'user',content:input}]:input){const u=turnos.at(-1);if(u&&u.role===t.role)u.content+='\n\n'+t.content;else turnos.push({...t})}
 const im=await Promise.all([...images].map(b64)),fim=turnos.length-1;let url,corpo;
 if(p==='claude'){url='https://api.anthropic.com/v1/messages';
  corpo={model:m,max_tokens:16000,messages:turnos.map((t,i)=>({role:t.role,content:[...(i===fim?im.map(d=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:d}})):[]),{type:'text',text:t.content}]}))};
  if(!m.includes('-4-5'))corpo.output_config={effort:'low'}}
 else if(p==='openai'){url='https://api.openai.com/v1/responses';
  corpo={model:m,store:false,max_output_tokens:16000,input:turnos.map((t,i)=>({role:t.role,content:t.role==='assistant'?t.content:[{type:'input_text',text:t.content},...(i===fim?im.map(d=>({type:'input_image',image_url:'data:image/jpeg;base64,'+d})):[])]}))};
  if(json)corpo.text={format:{type:'json_object'}};if(/^gpt-[56]/.test(m))corpo.reasoning={effort:'low'}}
 else{url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
  corpo={contents:turnos.map((t,i)=>({role:t.role==='assistant'?'model':'user',parts:[...(i===fim?im.map(d=>({inline_data:{mime_type:'image/jpeg',data:d}})):[]),{text:t.content}]})),generationConfig:{maxOutputTokens:16000,...(json?{responseMimeType:'application/json'}:{})}}}
 const r=await http(url,{method:'POST',headers:cab(p,k),body:JSON.stringify(corpo)},signal);let t='',cortou;
 if(p==='claude'){if(r.stop_reason==='refusal')throw{code:'refused'};cortou=r.stop_reason==='max_tokens';t=(r.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('')}
 else if(p==='openai'){cortou=r.status==='incomplete';for(const c of(r.output||[]).flatMap(o=>o.content||[])){if(c.type==='refusal')throw{code:'refused'};if(c.type==='output_text')t+=c.text}}
 else{const c=r.candidates?.[0];if(!c)throw{code:'refused'};cortou=c.finishReason==='MAX_TOKENS';t=(c.content?.parts||[]).filter(x=>!x.thought).map(x=>x.text||'').join('');if(!t&&!cortou&&c.finishReason!=='STOP')throw{code:'refused'}}
 if(cortou)throw{code:'invalid_json'};if(!t.trim())throw{code:'empty_completion'};return t;
}
const sample=async(i,o={})=>{const text=await gerar(i,o);o.onText?.({text,delta:text});return{text,truncated:false}};
sample.json=async(i,o={})=>{const t=await gerar(i,{...o,json:true});try{return JSON.parse(t.slice(t.indexOf('{'),t.lastIndexOf('}')+1))}catch{throw{code:'invalid_json',text:t}}};
sample.limits=async()=>({images:{maxCount:3}});
const OUTRA=/audio|realtime|image|tts|transcribe|search|embedding|instruct|codex|live|gpt-3/;
async function modelos(){
 const p=cfg.p,k=cfg.chave[p];
 const j=await http({claude:'https://api.anthropic.com/v1/models?limit=1000',openai:'https://api.openai.com/v1/models',gemini:'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000'}[p],{headers:cab(p,k)});
 if(p==='gemini')return(j.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')).map(m=>m.name.replace('models/','')).filter(i=>i.startsWith('gemini')&&!OUTRA.test(i)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
 const d=j.data||[];return p==='claude'?d.map(m=>m.id):d.filter(m=>m.id.startsWith('gpt-')&&!OUTRA.test(m.id)).sort((a,b)=>b.created-a.created).map(m=>m.id);
}
function sugerir(l,vivo){
 const f=l.filter(i=>!/preview|exp/.test(i)),a=r=>f.find(i=>r.test(i));
 return(cfg.p==='claude'?l.find(i=>i===(vivo?'claude-haiku-5-5':'claude-opus-5-6'))||a(vivo?/haiku/:/opus/)
 :cfg.p==='openai'?(vivo&&a(/mini|nano/))||f.find(i=>!/mini|nano|pro/.test(i))
 :(vivo&&a(/flash-lite/))||f.find(i=>/flash/.test(i)&&!/lite/.test(i)))||f[0]||l[0]||'';
}
// Colar no celular costuma trazer espaço, quebra de linha, aspas ou caractere invisível.
const limpar=k=>k.replace(/[^\x21-\x7e]/g,'').replace(/^["'`]+|["'`]+$/g,'').replace(/^Bearer/i,'');
const deQuem=k=>/^sk-ant-/.test(k)?'claude':/^sk-/.test(k)?'openai':/^AIza/.test(k)?'gemini':null;
return{P,cfg,limpar,deQuem,gravar,sample,modelos,sugerir,pronto:()=>!!(cfg.chave[cfg.p]&&cfg.vivo[cfg.p]&&cfg.foto[cfg.p])};
})();
