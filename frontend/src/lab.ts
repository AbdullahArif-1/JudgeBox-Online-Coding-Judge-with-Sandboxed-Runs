import {useOutletContext} from 'react-router-dom'
import type {Problem,Submission} from './mock'
export interface Lab {
 problems:Problem[]; submissions:Submission[]; student:string; signedIn:boolean; dark:boolean
 saveProblem:(problem:Problem)=>void; addSubmission:(submission:Submission)=>void
 signIn:(name:string)=>void; signOut:()=>void
}
export const useLab=()=>useOutletContext<Lab>()
