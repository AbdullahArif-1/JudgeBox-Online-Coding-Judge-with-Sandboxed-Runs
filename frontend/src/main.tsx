import {lazy,Suspense,useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Route,Routes,Outlet,Link,NavLink,useLocation} from 'react-router-dom'
import {Activity,BookOpen,ChevronRight,ClipboardList,Code2,FlaskConical,GraduationCap,House,LayoutDashboard,LogIn,LogOut,Menu,Moon,PanelLeftClose,Sun,Trophy,UserRound} from 'lucide-react'
import {problems as initialProblems,initialSubmissions,loadValue,saveValue,sampleStudent} from './mock'
import type {Problem,Submission} from './mock'
import {Mark} from './ui'
import {Home,Dashboard,Catalogue,History,Detail,Rankings} from './student'
import {Auth,Instructor,Monitor} from './tools'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import './style.css'
type Profile = {id:string; name:string}
const Workspace=lazy(()=>import('./workspace'))
const links=[{to:'/',label:'Overview',icon:House},{to:'/dashboard',label:'Dashboard',icon:LayoutDashboard},{to:'/problems',label:'Problem catalogue',icon:BookOpen},{to:'/workspace/JB-101',label:'Coding workspace',icon:Code2},{to:'/submissions',label:'Submissions',icon:ClipboardList},{to:'/leaderboard',label:'Leaderboard',icon:Trophy},{to:'/instructor',label:'Instructor',icon:GraduationCap},{to:'/monitor',label:'System monitor',icon:Activity}]
function Shell(){
 const [dark,setDark]=useState(()=>loadValue('dark',true)),[menu,setMenu]=useState(false)
 const [problems,setProblems]=useState(()=>loadValue('problems',initialProblems)),[submissions,setSubs]=useState(()=>loadValue('submissions',initialSubmissions))
 const [profile,setProfile]=useState(()=>loadValue<Profile|null>('activeProfile',null))
 const path=useLocation().pathname,section=path.split('/')[1]
 const title=section==='workspace'?'Coding workspace':section==='login'?'Sign in':section==='register'?'Register':links.find(l=>l.to==='/'+section)?.label??'Page'
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';saveValue('dark',dark)},[dark])
 useEffect(()=>{document.title=title+' · JudgeBox'},[title])
 useEffect(()=>{if(!menu)return; const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false)};window.addEventListener('keydown',close);return ()=>window.removeEventListener('keydown',close)},[menu])
 function saveProblem(p:Problem){setProblems(prev=>{const next=prev.some(x=>x.id===p.id)?prev.map(x=>x.id===p.id?p:x):[...prev,p];saveValue('problems',next);return next})}
 function addSubmission(s:Submission){setSubs(prev=>{const next=[s,...prev];saveValue('submissions',next);return next})}
 function setSession(next:Profile|null){
  setProfile(next)
  saveValue('activeProfile',next)
 }
 function signIn(email:string, name?:string){
  const key='profile.'+email.trim().toLowerCase()
  const previous=loadValue<Profile|null>(key,null)
  const next={
   id:previous?.id ?? crypto.randomUUID(),
   name:name ?? previous?.name ?? email.split('@')[0]
  }
  saveValue(key,next)
  setSession(next)
 }
 function signOut(){setSession(null)}
 function nav(start:number,end:number){return links.slice(start,end).map(({to,label,icon:Icon})=><NavLink key={to} end={to==='/'} to={to} className={({isActive})=>isActive||(section==='workspace'&&label==='Coding workspace')?'nav-item active':'nav-item'} onClick={()=>setMenu(false)}><Icon size={17}/>{label}</NavLink>)}
 return <div className="shell"><a className="skip" href="#content">Skip to content</a>{menu&&<button aria-label="Close navigation" className="backdrop" onClick={()=>setMenu(false)}/>}
 <aside className={'rail '+(menu?'opened':'')}><Link className="brand" to="/" onClick={()=>setMenu(false)}><Mark/>JudgeBox</Link><nav aria-label="Primary"><p className="nav-label">Workspace</p>{nav(0,6)}<p className="nav-label">Administration</p>{nav(6,8)}</nav><div className="rail-foot"><div className="avatar"><UserRound size={17}/></div><div><strong>{profile?.name||'Guest session'}</strong><small>Local prototype</small></div>{profile?<button className="icon" aria-label="Sign out" onClick={signOut}><LogOut size={16}/></button>:<Link className="icon" aria-label="Sign in" to="/login" onClick={()=>setMenu(false)}><LogIn size={16}/></Link>}</div></aside>
 <div className="main-col"><header className="topbar"><button className="icon mobile-menu" aria-expanded={menu} aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}>{menu?<PanelLeftClose/>:<Menu/>}</button><span className="crumb">Lab workspace</span><ChevronRight size={14}/><strong>{title}</strong><div className="top-end"><span className="sample-note"><FlaskConical size={14}/>Sample data</span><button className="icon" aria-label={'Switch to '+(dark?'light':'dark')+' theme'} onClick={()=>setDark(!dark)}>{dark?<Sun size={17}/>:<Moon size={17}/>}</button></div></header>
 <main id="content" tabIndex={-1} className={'content '+(section==='workspace'?'wide':'')}><Suspense fallback={<p role="status">Loading workspace…</p>}><Outlet context={{problems,submissions,student:profile?.name??sampleStudent,profileId:profile?.id??sampleStudent,signedIn:!!profile,dark,saveProblem,addSubmission,signIn,signOut}}/></Suspense></main></div></div>
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Routes><Route element={<Shell/>}><Route index element={<Home/>}/><Route path="login" element={<Auth key="login"/>}/><Route path="register" element={<Auth key="register" register/>}/><Route path="dashboard" element={<Dashboard/>}/><Route path="problems" element={<Catalogue/>}/><Route path="workspace/:id" element={<Workspace/>}/><Route path="submissions" element={<History/>}/><Route path="submissions/:id" element={<Detail/>}/><Route path="leaderboard" element={<Rankings/>}/><Route path="instructor" element={<Instructor/>}/><Route path="monitor" element={<Monitor/>}/><Route path="*" element={<><h1>Page unavailable</h1><Link to="/">Return to overview</Link></>}/></Route></Routes></BrowserRouter>)
