import {test,expect} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {mkdir} from 'node:fs/promises'

const pages=[['/','Programming lab','overview'],['/dashboard','Student dashboard','dashboard'],['/problems','Problem catalogue','catalogue'],['/workspace/JB-101','Sum of two integers','workspace'],['/submissions','Submission history','history'],['/submissions/2038','Submission S-2038','detail'],['/leaderboard','Leaderboard','leaderboard'],['/instructor','Instructor dashboard','instructor'],['/monitor','System monitor','monitor'],['/login','Sign in','login'],['/register','Create a demo profile','register']]
for(const [size,width,height] of [['desktop',1440,1000],['tablet',768,1024],['mobile',390,844]] as const){
 test(size+' routes, themes, layout and screenshots',async({page})=>{
  test.setTimeout(240000)
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setViewportSize({width,height})
  await mkdir('artifacts/screenshots',{recursive:true})
  await page.goto('/')
  for(const theme of ['dark','light']){
   if(theme==='light')await page.getByRole('button',{name:'Switch to light theme'}).click()
   for(const [url,title,name] of pages){
    await page.goto(url)
    await expect(page.getByRole('heading',{level:1,name:title,exact:true})).toBeVisible()
    if(name==='workspace')await expect(page.locator('.monaco-editor').first()).toBeVisible()
    await page.evaluate(()=>document.fonts.ready)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),name+' overflow').toBe(true)
    await page.screenshot({path:'artifacts/screenshots/'+size+'-'+theme+'-'+name+'.png',fullPage:true,animations:'disabled'})
   }
  }
  if(size!=='desktop'){await page.getByRole('button',{name:'Toggle navigation'}).click();await page.getByRole('link',{name:'Problem catalogue',exact:true}).click();await expect(page).toHaveURL(/problems$/)}
  expect(errors).toEqual([])
 })
}
test('catalogue filtering, pagination, sorting and navigation',async({page})=>{
 await page.goto('/');await page.getByRole('link',{name:'Browse problems'}).click()
 await page.getByRole('button',{name:'Next page'}).click();await expect(page.getByRole('link',{name:'First unique byte'})).toBeVisible()
 await page.getByRole('combobox',{name:'Difficulty'}).selectOption('Medium');await expect(page.getByRole('link',{name:'Balanced brackets'})).toBeVisible()
 await page.getByRole('combobox',{name:'Sort problems'}).selectOption('Title')
 await page.getByRole('textbox',{name:'Search problems'}).fill('not-in-catalogue')
 await expect(page.getByText('No matching problems.')).toBeVisible()
})
test('editable Monaco, shortcuts, sample verdicts, drafts and history',async({page})=>{
 await page.goto('/workspace/JB-101');const editor=page.locator('.monaco-editor').first();await expect(editor).toBeVisible()
 const separator=page.getByRole('separator',{name:'Resize problem panel'});await separator.focus();await page.keyboard.press('ArrowRight');await expect(separator).toHaveAttribute('aria-valuenow','39')
 await page.getByRole('combobox',{name:'Editor language'}).selectOption('C++')
 await editor.locator('.view-lines').click({position:{x:80,y:15}});await page.keyboard.press('Control+End');await page.keyboard.type('// local edit')
 await page.keyboard.press('Control+Enter');await expect(page.locator('.result')).toContainText('Accepted');await expect(page.locator('.console')).toContainText('42')
 await page.getByRole('combobox',{name:'Simulated result'}).selectOption('Compilation failed');await page.getByRole('button',{name:'Submit solution'}).click()
 await expect(page.locator('.console')).toContainText('expected a semicolon')
 await page.getByRole('link',{name:'View saved submission'}).click();await expect(page.locator('.code-block').first()).toContainText('// local edit')
 await page.goto('/submissions');await page.getByRole('combobox',{name:'Filter verdict'}).selectOption('Compilation failed')
 await expect(page.locator('tbody tr')).toHaveCount(2)
 await page.goto('/workspace/JB-101');await page.getByRole('combobox',{name:'Editor language'}).selectOption('C++')
 await expect(page.locator('.view-lines')).toContainText('local edit')
 await page.getByRole('textbox',{name:'Test input'}).fill('unknown');await page.getByRole('button',{name:'Run code'}).click();await expect(page.getByRole('alert').filter({hasText:'No fixture matches this input.'})).toHaveText('No fixture matches this input. Use a sample test case or add one in Instructor.')
})
test('prototype registration, validation and empty student dashboard',async({page})=>{
 await page.goto('/register');await page.getByRole('button',{name:'Create demo profile'}).click();await expect(page.getByText('Enter a display name.')).toBeVisible()
 await page.getByLabel('Display name').fill('Lab visitor');await page.getByLabel('Demo email').fill('visitor@example.test')
 await page.getByLabel('Demo password',{exact:true}).fill('demo-only-123');await page.getByRole('button',{name:'Show password'}).click();await expect(page.locator('#auth-password')).toHaveAttribute('type','text')
 await page.getByRole('button',{name:'Create demo profile'}).click();await expect(page).toHaveURL(/dashboard$/);await expect(page.getByText('No submissions yet.')).toBeVisible()
 await page.getByRole('button',{name:'Sign out'}).click();await expect(page.getByText('Guest session')).toBeVisible()
 expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('demo-only-123')
})
test('instructor test cases, editing, result review and monitor filters',async({page})=>{
 await page.goto('/instructor');await page.getByRole('button',{name:'Create problem'}).click()
 for(const [label,value] of Object.entries({'Problem title':'Byte counter',Topic:'Bytes',Description:'Count bytes.','Input format':'One word','Output format':'One integer',Constraints:'At most 10 bytes','Test input':'abc','Expected output':'3'}))await page.getByLabel(label,{exact:true}).fill(value)
 await page.getByRole('button',{name:'Add test case'}).click();await page.getByRole('group',{name:'Case 2'}).getByLabel('Test input').fill('a');await page.getByRole('group',{name:'Case 2'}).getByLabel('Expected output').fill('1')
 await page.getByRole('button',{name:'Save problem'}).click();await page.getByRole('button',{name:'Edit Byte counter'}).click();await expect(page.getByRole('group',{name:'Case 2'})).toBeVisible()
 await page.getByRole('group',{name:'Case 2'}).getByRole('button',{name:'Remove case'}).click();await page.getByRole('button',{name:'Save problem'}).click()
 await page.getByRole('button',{name:'Student submissions'}).click();await page.getByRole('link',{name:'S-2038'}).click();await expect(page.getByRole('heading',{name:'Submission S-2038'})).toBeVisible()
 await page.goto('/monitor');await page.getByLabel('Worker status').selectOption('Running');await expect(page.locator('table').first().locator('tbody tr')).toHaveCount(1)
})
test('automated accessibility scan for all screens in both themes',async({page})=>{
 test.setTimeout(240000);await page.goto('/')
 for(const theme of ['dark','light']){
  if(theme==='light')await page.getByRole('button',{name:'Switch to light theme'}).click()
  for(const [url,title] of pages){
   await page.goto(url);await expect(page.getByRole('heading',{level:1,name:title,exact:true})).toBeVisible()
   if(url.includes('workspace'))await expect(page.locator('.monaco-editor').first()).toBeVisible()
   const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
   expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),url+' '+theme).toEqual([])
  }
 }
})
