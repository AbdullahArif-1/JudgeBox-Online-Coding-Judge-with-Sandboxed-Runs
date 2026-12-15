export type Difficulty = 'Easy' | 'Medium' | 'Hard'
export type Language = 'C' | 'C++'
export type Verdict = 'Accepted' | 'Wrong answer' | 'Compilation failed'
export type Example = {input: string; output: string}
export type Problem = {id: string; title: string; level: Difficulty; topic: string; description: string; input: string; output: string; constraints: string; cases: Example[]}
export type Submission = {id: string; problem: string; student: string; profileId?: string; language: Language; verdict: Verdict; runtime: number | null; memory: number | null; date: string; source?: string; diagnostic?: string}
const problem = (id: number, title: string, level: Difficulty, topic: string, description: string, input: string, output: string, constraints: string, sample: string, answer: string): Problem => ({
  id: 'JB-' + id, title, level, topic, description, input, output, constraints, cases: [{input: sample, output: answer}]
})
export const problems: Problem[] = [
  problem(101,'Sum of two integers','Easy','Arithmetic','Read two signed integers and print their sum.','One line containing two space-separated integers.','Print their sum followed by a newline.','−10⁶ ≤ a, b ≤ 10⁶','12 30','42'),
  problem(102,'Reverse a sequence','Easy','Arrays','Print the supplied integers in reverse order.','A count followed by that many integers.','The reversed sequence separated by spaces.','1 ≤ n ≤ 1000','4\n3 7 2 9','9 2 7 3'),
  problem(103,'Balanced brackets','Medium','Stacks','Determine whether all parentheses in a string are correctly matched.','One string containing only ( and ).','Print YES if balanced, otherwise NO.','1 ≤ length ≤ 4096','(()())','YES'),
  problem(104,'Round-robin scheduler','Medium','Scheduling','Simulate a round-robin queue. All processes arrive at time zero.','Quantum, process count, then burst lengths in queue order.','Print process IDs in completion order, starting at 1.','1 ≤ quantum, n, burst ≤ 100','2 3\n5 1 3','2 3 1'),
  problem(105,'Count set bits','Easy','Bit operations','Count the ones in the binary representation of an unsigned integer.','One unsigned integer.','Print the number of set bits.','0 ≤ n ≤ 65535','13','3'),
  problem(106,'Merge intervals','Medium','Sorting','Combine overlapping closed intervals.','A count followed by pairs of interval endpoints.','Print merged intervals in ascending order, one per line.','1 ≤ n ≤ 1000','3\n1 4\n2 7\n9 10','1 7\n9 10'),
  problem(107,'Page replacement','Hard','Memory','Count page faults with a least-recently-used replacement policy.','Capacity and request count, then page IDs.','Print the total number of page faults.','1 ≤ capacity ≤ 32; 1 ≤ n ≤ 1000','2 5\n1 2 1 3 2','4'),
  problem(108,'First unique byte','Easy','Strings','Find the first byte that occurs exactly once in the supplied word.','One lowercase ASCII word.','Print the first unique letter, or NONE.','1 ≤ length ≤ 2048','terminal','t')
]
// Seeded rows predate local profile IDs and use the sample student's label.
export const submissionOwner = (s: Submission) => s.profileId ?? s.student
export const sampleStudent = 'Demo student'
export const initialSubmissions: Submission[] = [
  ['2038','JB-101',sampleStudent,'C','Accepted',2,768,'2026-12-07T09:12:00Z'],
  ['2037','JB-103',sampleStudent,'C++','Wrong answer',4,968,'2026-12-07T09:03:00Z'],
  ['2036','JB-102',sampleStudent,'C++','Accepted',3,920,'2026-12-06T10:30:00Z'],
  ['2035','JB-101',sampleStudent,'C','Compilation failed',null,null,'2026-12-06T09:15:00Z'],
  ['2034','JB-102','Student B','C','Accepted',3,780,'2026-12-06T08:10:00Z'],
  ['2033','JB-103','Student B','C++','Accepted',4,900,'2026-12-05T08:10:00Z'],
  ['2032','JB-101','Student C','C','Accepted',2,770,'2026-12-04T08:10:00Z'],
].map(([id,problem,student,language,verdict,runtime,memory,date])=>({id:String(id),problem:String(problem),student:String(student),language:language as Language,verdict:verdict as Verdict,runtime:runtime as number|null,memory:memory as number|null,date:String(date)}))
export const codeC = '#include <stdio.h>\n\nint main(void) {\n    int a, b;\n    scanf("%d %d", &a, &b);\n    printf("%d\\n", a + b);\n    return 0;\n}\n'
export const codeCpp = '#include <iostream>\n\nint main() {\n    int a, b;\n    std::cin >> a >> b;\n    std::cout << a + b << "\\n";\n    return 0;\n}\n'
export function starter(p: Problem, lang: Language) {
  if (p.id === 'JB-101') return lang === 'C' ? codeC : codeCpp
  return (lang === 'C' ? '#include <stdio.h>\n\nint main(void)' : '#include <iostream>\n\nint main()') + ' {\n    // '+p.title+'\n    return 0;\n}\n'
}
export const scenarios: Verdict[] = ['Accepted','Wrong answer','Compilation failed']
export async function simulate(p: Problem, input: string, scenario: Verdict) {
  await new Promise(resolve=>setTimeout(resolve,350))
  const example=p.cases.find(c=>c.input.trim() === input.trim())
  if (!example) throw new Error('No fixture matches this input. Use a sample test case or add one in Instructor.')
  return {verdict:scenario, runtime:scenario==='Compilation failed'?null:2, memory:scenario==='Compilation failed'?null:768,
    output:scenario==='Accepted'?example.output:scenario==='Wrong answer'?'[sample mismatch]':'',
    diagnostic:scenario==='Compilation failed'?'main: sample diagnostic: expected a semicolon before return':'', expected:example.output}
}
export function loadValue<T>(key: string, fallback: T): T {
  try { const raw=localStorage.getItem('judgebox.v1.'+key); return raw?JSON.parse(raw) as T:fallback } catch { return fallback }
}
export function saveValue(key: string, value: unknown) {
  try {localStorage.setItem('judgebox.v1.'+key,JSON.stringify(value))} catch { /* An unavailable store leaves the session in memory. */ }
}
export const workers = [
  {id:'worker-01',pid:4101,status:'Running',job:'S-2040',cpu:'18%',memory:'12 MiB',cleanup:'Waiting for child'},
  {id:'worker-02',pid:4102,status:'Idle',job:'—',cpu:'0%',memory:'4 MiB',cleanup:'Child reaped'},
  {id:'worker-03',pid:4103,status:'Idle',job:'—',cpu:'0%',memory:'4 MiB',cleanup:'Child reaped'}
]
