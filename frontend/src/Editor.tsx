import {useEffect,useRef} from 'react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
self.MonacoEnvironment={getWorker:()=>new EditorWorker()}
// Use Monaco's theme API so selections, focus and cursor remain native.
monaco.editor.defineTheme('judge-black', {
 base: 'vs-dark', inherit: true,
 rules: [
  {token: 'keyword', foreground: '63EAC0'},
  {token: 'number', foreground: 'FFC985'},
  {token: 'string', foreground: 'FFBC94'},
  {token: 'comment', foreground: '8D9B98'},
  {token: 'identifier', foreground: 'E4ECE9'},
 ],
 colors: {
  'editor.background': '#070909',
  'editor.foreground': '#E4ECE9',
  'editorLineNumber.foreground': '#7F8C8A',
  'editorLineNumber.activeForeground': '#85F2CD',
  'editorCursor.foreground': '#5FF5BB',
  'editor.lineHighlightBackground': '#0F1917',
  'editor.lineHighlightBorder': '#0F1917',
  'editor.selectionBackground': '#185445',
  'editorIndentGuide.background1': '#1E2C29',
  'focusBorder': '#59DBAD',
 }
})
export default function Editor({initial,dark,language,change,run,submit}:{initial:string;dark:boolean;language:string;change:(value:string)=>void;run:()=>void;submit:()=>void}){
 const host=useRef<HTMLDivElement>(null),first=useRef({initial,dark,language}),callbacks=useRef({change,run,submit})
 useEffect(()=>{callbacks.current={change,run,submit}},[change,run,submit])
 useEffect(()=>{
  if(!host.current)return
  const props=first.current
  // Avoid a rejected word-highlight request when switching views immediately after typing.
  const editor=monaco.editor.create(host.current,{value:props.initial,language:props.language==='C'?'c':'cpp',theme:props.dark?'judge-black':'vs',automaticLayout:true,occurrencesHighlight:'off',minimap:{enabled:false},fontFamily:'JetBrains Mono Variable, monospace',fontSize:14,lineHeight:23,padding:{top:14},scrollBeyondLastLine:false,lineNumbersMinChars:3,overviewRulerLanes:0,accessibilitySupport:'on',ariaLabel:'Solution source editor',tabSize:4,tabFocusMode:true,wordWrap:'on'})
  const change=editor.onDidChangeModelContent(()=>callbacks.current.change(editor.getValue()))
  editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.Enter,()=>callbacks.current.run())
  editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyMod.Shift|monaco.KeyCode.Enter,()=>callbacks.current.submit())
  return ()=>{change.dispose();const model=editor.getModel();editor.dispose();model?.dispose()}
 },[])
 useEffect(()=>{monaco.editor.setTheme(dark?'judge-black':'vs')},[dark])
 return <div className="editor-host" ref={host}/>
}
