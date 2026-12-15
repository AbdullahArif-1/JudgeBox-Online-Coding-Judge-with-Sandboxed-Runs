import {CircleCheck, CircleX, CircleAlert, Layers3, Inbox} from 'lucide-react'
import type {ReactNode} from 'react'
import type {Verdict} from './mock'
export function Mark(){return <span className="mark" aria-hidden="true"><Layers3 size={23} strokeWidth={2.2}/></span>}
export function Heading({title,children,action}:{title:string;children?:ReactNode;action?:ReactNode}){return <header className="page-head"><div><h1>{title}</h1>{children&&<p>{children}</p>}</div>{action}</header>}
export function Status({value}:{value:Verdict}){const Icon=value==='Accepted'?CircleCheck:value==='Compilation failed'?CircleAlert:CircleX;return <span className={'status '+(value==='Accepted'?'good':'bad')}><Icon size={15}/>{value}</span>}
export function Empty({children}:{children:ReactNode}){return <div className="empty"><Inbox size={24}/><p>{children}</p></div>}
export function when(date:string){return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(new Date(date))+' UTC'}
