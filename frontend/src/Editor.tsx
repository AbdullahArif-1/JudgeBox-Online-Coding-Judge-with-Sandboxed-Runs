import {useEffect,useRef} from 'react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
self.MonacoEnvironment={getWorker:()=>new EditorWorker()}
export default function Editor({initial,dark,language,change,run,submit}:{initial:string;dark:boolean;language:string;change:(value:string)=>void;run:()=>void;submit:()=>void}){
 const host=useRef<HTMLDivElement>(null),first=useRef({initial,dark,language}),callbacks=useRef({change,run,submit})
 useEffect(()=>{callbacks.current={change,run,submit}},[change,run,submit])
 useEffect(()=>{
  if(!host.current)return
  const props=first.current
  // Avoid a rejected word-highlight request when switching views immediately after typing.
  const editor=monaco.editor.create(host.current,{value:props.initial,language:props.language==='C'?'c':'cpp',theme:props.dark?'vs-dark':'vs',automaticLayout:true,occurrencesHighlight:'off',minimap:{enabled:false},fontFamily:'JetBrains Mono Variable, monospace',fontSize:14,lineHeight:23,padding:{top:14},scrollBeyondLastLine:false,lineNumbersMinChars:3,overviewRulerLanes:0,accessibilitySupport:'on',ariaLabel:'Solution source editor',tabSize:4,tabFocusMode:true,wordWrap:'on'})
  const change=editor.onDidChangeModelContent(()=>callbacks.current.change(editor.getValue()))
  editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.Enter,()=>callbacks.current.run())
  editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyMod.Shift|monaco.KeyCode.Enter,()=>callbacks.current.submit())
  return ()=>{change.dispose();const model=editor.getModel();editor.dispose();model?.dispose()}
 },[])
 useEffect(()=>{monaco.editor.setTheme(dark?'vs-dark':'vs')},[dark])
 return <div className="editor-host" ref={host}/>
}
