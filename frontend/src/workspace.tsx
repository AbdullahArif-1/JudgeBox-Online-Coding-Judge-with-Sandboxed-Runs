import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {Link,useParams} from 'react-router-dom'
import {BookOpen,Clock3,Code2,FileCode2,FlaskConical,GripVertical,HardDrive,Play,Send,Terminal} from 'lucide-react'
import {useLab} from './lab'
import {loadValue,saveValue,scenarios,simulate,starter} from './mock'
import type {Language,Problem,Verdict} from './mock'
import {Empty,Status} from './ui'
import {opt} from './student'
const Editor=lazy(()=>import('./Editor'))
type Result=Awaited<ReturnType<typeof simulate>>
export default function Workspace(){const {id}=useParams(),lab=useLab(),p=lab.problems.find(x=>x.id===id);return p?<Bench key={p.id+lab.profileId} p={p}/>:<Empty>Problem unavailable. <Link to="/problems">Browse catalogue</Link></Empty>}
function Bench({p}:{p:Problem}){
 const {student,profileId,dark,addSubmission}=useLab(),[lang,L]=useState<Language>('C'),[input,I]=useState(p.cases[0].input),[scenario,S]=useState<Verdict>('Accepted'),[tab,T]=useState('Test input'),[result,R]=useState<Result|null>(null),[error,E]=useState(''),[busy,B]=useState(false),[saved,A]=useState(''),[width,W]=useState(37)
 const workspace=useRef<HTMLDivElement>(null),pending=useRef(false),alive=useRef(true)
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
 const draftKey='draft.'+profileId+'.'+p.id+'.'+lang,initial=loadValue(draftKey,starter(p,lang)),draft=useRef(initial)
 function language(v:Language){L(v);draft.current=loadValue('draft.'+profileId+'.'+p.id+'.'+v,starter(p,v));R(null);A('');E('')}
 async function execute(submit:boolean){
  if(pending.current)return
  A('');E('')
  if(!draft.current.trim()){E('Enter source code before running a fixture.');return}
  const source=draft.current
  pending.current=true;B(true)
  try{const r=await simulate(p,input,scenario);if(!alive.current)return;R(r);T(r.diagnostic?'Diagnostics':'Output')
   if(submit){const id=crypto.randomUUID();addSubmission({id,problem:p.id,student,profileId,language:lang,verdict:r.verdict,runtime:r.runtime,memory:r.memory,date:new Date().toISOString(),source,diagnostic:r.diagnostic});A(id)}
  }catch(e){if(alive.current){E((e as Error).message);R(null);T('Test input')}}finally{pending.current=false;if(alive.current)B(false)}
 }
 function resize(x:number){const rect=workspace.current?.getBoundingClientRect();if(rect)W(Math.min(65,Math.max(25,(x-rect.left)/rect.width*100)))}
 return <><div className="bench-head"><div><span className="kicker mono">{p.id} <span>/</span> {p.topic}</span><h1>{p.title}</h1></div><Link className="btn" to="/problems"><BookOpen/>Catalogue</Link></div>
 <div className="bench" ref={workspace} style={{gridTemplateColumns:width+'% 12px minmax(0,1fr)'}}>
 <section className="statement panel"><div className="pane-title"><BookOpen size={16}/>Problem statement <span className="right meta">{p.level}</span></div><div className="statement-body"><p>{p.description}</p>{[['Input format',p.input],['Output format',p.output],['Constraints',p.constraints]].map(([title,text])=><section key={title}><h3>{title}</h3><p>{text}</p></section>)}{p.cases.map((c,i)=><section key={i}><h3>Sample {i+1}</h3><div className="example"><span>Input</span><pre>{c.input}</pre><span>Output</span><pre>{c.output}</pre></div><button disabled={busy} className="text-btn" onClick={()=>{I(c.input);T('Test input')}}>Use this input</button></section>)}</div></section>
 <div className="splitter" role="separator" tabIndex={0} aria-label="Resize problem panel" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={65} aria-valuenow={Math.round(width)} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(e.clientX)}} onPointerUp={e=>e.currentTarget.releasePointerCapture(e.pointerId)} onKeyDown={e=>{if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){e.preventDefault();W(e.key==='Home'?25:e.key==='End'?65:Math.min(65,Math.max(25,width+(e.key==='ArrowLeft'?-2:2))))}}}><GripVertical size={14}/></div>
 <section className="editor-stack panel"><div className="pane-title"><FileCode2 size={16}/>{lang==='C'?'main.c':'main.cpp'}<select aria-label="Editor language" disabled={busy} className="right" value={lang} onChange={e=>language(e.target.value as Language)}>{['C','C++'].map(opt)}</select></div>
 <Suspense fallback={<div className="editor-host loading">Loading editor…</div>}><Editor key={draftKey} language={lang} initial={initial} dark={dark} change={v=>{draft.current=v;saveValue(draftKey,v)}} run={()=>void execute(false)} submit={()=>void execute(true)}/></Suspense>
 <div className="runbar"><button className="btn" disabled={busy} onClick={()=>void execute(false)}><Play/>{busy?'Running…':'Run code'}</button><button className="btn primary" disabled={busy} onClick={()=>void execute(true)}><Send/>Submit solution</button></div>
 <div className="mockbar"><FlaskConical size={15}/><label>Simulated result <select disabled={busy} value={scenario} onChange={e=>S(e.target.value as Verdict)}>{scenarios.map(opt)}</select></label></div>
 <div className="tabs" aria-label="Console views">{['Test input','Output','Diagnostics'].map(t=><button key={t} aria-pressed={t===tab} onClick={()=>T(t)}>{t}</button>)}</div>
 <div className="console">{tab==='Test input'?<textarea aria-label="Test input" disabled={busy} value={input} onChange={e=>I(e.target.value)} maxLength={32768}/>:<pre>{tab==='Diagnostics'?(result?.diagnostic||'No diagnostics.'):(result?.output||'No output.')}</pre>}</div>
 {error&&<p className="inline-error" role="alert">{error}</p>}{result&&<div className="result"><Status value={result.verdict}/><span><Clock3/>{result.runtime===null?'—':result.runtime+' ms'}</span><span><HardDrive/>{result.memory===null?'—':result.memory+' KiB'}</span></div>}{saved&&<Link className="saved" to={'/submissions/'+saved}>View saved submission</Link>}
 </section></div><p className="footnote"><Terminal size={15}/>Fixture replay only. Source stays in this browser. <span><Code2 size={15}/> Ctrl/Cmd + Enter to run</span></p></>
}
