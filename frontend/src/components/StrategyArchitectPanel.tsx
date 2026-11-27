import {FormEvent, useMemo, useState} from 'react';
import {Bot, KeyRound, Send, ShieldCheck, Trash2} from 'lucide-react';
import {
  ArchitectTurn,
  ArtifactSummary,
  RouterProfile,
  architectFollowUp,
  architectInitialTurn,
} from '../architect';
import {StrategyDefinitionV1, validateStrategyV1} from '../sdl';

const PROFILE_KEY='quant-lab-router-profile-v1';

type Props={
  narrative:string;
  artifacts:ArtifactSummary[];
  strategy:StrategyDefinitionV1|null;
  onStrategy:(strategy:StrategyDefinitionV1)=>void;
};

export default function StrategyArchitectPanel({narrative,artifacts,strategy,onStrategy}:Props){
  const [profile,setProfile]=useState<RouterProfile>(()=>{
    try{return JSON.parse(sessionStorage.getItem(PROFILE_KEY)||'null')||{baseUrl:'',model:'',apiKey:''}}catch{return {baseUrl:'',model:'',apiKey:''}}
  });
  const [useInference,setUseInference]=useState(false);
  const [turns,setTurns]=useState<ArchitectTurn[]>([]);
  const [answer,setAnswer]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const validation=useMemo(()=>strategy?validateStrategyV1(strategy):null,[strategy]);

  function saveProfile(next:RouterProfile){
    setProfile(next);
    sessionStorage.setItem(PROFILE_KEY,JSON.stringify(next));
  }
  function clearProfile(){
    sessionStorage.removeItem(PROFILE_KEY);
    setProfile({baseUrl:'',model:'',apiKey:''});
  }
  function add(role:'user'|'assistant',content:string){
    setTurns(t=>[...t,{role,content,createdAt:new Date().toISOString()}].slice(-12));
  }
  async function begin(){
    setBusy(true);setError('');
    try{
      const result=await architectInitialTurn(narrative,artifacts,useInference?profile:undefined);
      onStrategy(result.strategy);add('user',narrative);add('assistant',result.assistantMessage);
    }catch(e){setError(e instanceof Error?e.message:'Strategy Architect failed.')}finally{setBusy(false)}
  }
  async function submit(e:FormEvent){
    e.preventDefault();if(!strategy||!answer.trim())return;
    setBusy(true);setError('');
    const current=answer;setAnswer('');add('user',current);
    try{
      const result=await architectFollowUp(strategy,turns,current,useInference?profile:undefined);
      onStrategy(result.strategy);add('assistant',result.assistantMessage);
    }catch(e){setError(e instanceof Error?e.message:'Follow-up failed.')}finally{setBusy(false)}
  }
  return <div className="architectBox">
    <div className="architectHead"><div><Bot size={18}/><b>Strategy Architect</b></div><span>{useInference?'LLM-assisted':'Deterministic fallback'}</span></div>
    <label className="toggle"><input type="checkbox" checked={useInference} onChange={e=>setUseInference(e.target.checked)}/>Use an OpenAI-compatible inference router</label>
    {useInference&&<div className="routerGrid">
      <input aria-label="Router base URL" placeholder="https://router.example/v1" value={profile.baseUrl} onChange={e=>saveProfile({...profile,baseUrl:e.target.value})}/>
      <input aria-label="Model" placeholder="Model name" value={profile.model} onChange={e=>saveProfile({...profile,model:e.target.value})}/>
      <div className="keyField"><KeyRound size={15}/><input aria-label="API key" type="password" autoComplete="off" placeholder="API key, stored for this tab only" value={profile.apiKey} onChange={e=>saveProfile({...profile,apiKey:e.target.value})}/><button type="button" title="Delete stored profile" onClick={clearProfile}><Trash2 size={14}/></button></div>
      <small>The key stays in sessionStorage on this origin and is sent only to the selected router. It is not added to SDL, prompts as content, manifests, peer requests, or traces.</small>
    </div>}
    <button className="primary" type="button" disabled={busy||!narrative.trim()} onClick={begin}>{busy?'Working…':strategy?'Re-extract strategy':'Start Strategy Architect'}</button>
    {turns.length>0&&<div className="conversation" aria-live="polite">{turns.map((t,i)=><div key={`${t.createdAt}-${i}`} className={`turn ${t.role}`}><b>{t.role==='assistant'?'Architect':'You'}</b><p>{t.content}</p></div>)}</div>}
    {strategy&&validation?.questions.length!==0&&<form className="followup" onSubmit={submit}><label>Answer the architect's clarification questions</label><textarea value={answer} onChange={e=>setAnswer(e.target.value)} placeholder={validation?.questions.slice(0,4).join('\n')}/><button className="primary" disabled={busy||!answer.trim()||!useInference}><Send size={15}/>Apply answer to SDL</button>{!useInference&&<small>Enable an inference router for conversational updates, or edit the SDL fields manually.</small>}</form>}
    {strategy&&validation?.status==='ready_for_approval'&&<div className="architectReady"><ShieldCheck size={16}/>No blocking fields remain. Review provenance and approve in the validation panel.</div>}
    {error&&<div className="architectError" role="alert">{error}</div>}
  </div>
}
