/* test-handoff.js: run handoff.js on a small TODO.md and status file, with the
 * interpreter that runs this test */
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
import process from 'process';

const dir = import.meta.url.replace(/^file:\/\//, '').replace(/[^/]*$/, ''),
  tmp = `${process.env.TMPDIR ?? '/tmp'}/handoff-test-${Date.now()}`,
  todo = `${tmp}.todo.md`,
  st = `${tmp}.status.md`,
  out = `${tmp}.out`;
let failed = 0;

/* output and exit status of one handoff.js call */
const run = args => {
  execSync(`${process.argv[0]} ${dir}handoff.js ${args} > ${out}; echo "status=$?" >> ${out}`);
  return readFileSync(out, 'utf8');
};
const check = (name, ok) => {
  if(ok) return;
  console.log(`FAIL ${name}`);
  failed++;
};

writeFileSync(todo, `## Batch

One commit per bug.

### N2. two-names (S)

- [ ] **N2.1** first step
  more of it

### N3. other (S)

- [ ] **N3.1** other step

## Rest

- [x] **H13** the selector
  continued
- [ ] **H14** not asked for
`);
writeFileSync(st, '# run\n\n- [ ] N2 task-N2.txt\n- [ ] H13 task-H13.txt\n');

let r = run(`entries ${todo} N2,H13`);
check('section entry', r.includes('One commit per bug.') && r.includes('more of it') && !r.includes('N3.1'));
check('bullet entry', r.includes('continued') && !r.includes('H14') && r.includes('H13: already marked done'));
check('unknown id', run(`entries ${todo} N9`).includes('status=1'));
check('mark', run(`mark ${st} N2 done 'make test ok'`).includes('- [x] N2 task-N2.txt -- make test ok'));
check('next', run(`next ${st}`).startsWith('- [ ] H13'));
run(`mark ${st} H13 blocked`);
check('none left', run(`next ${st}`) === 'status=1\n');
check('bad state', run(`mark ${st} H13 finished`).includes('status=2'));

for(const f of [todo, st, out])
  unlinkSync(f);

console.log(failed ? `${failed} failed` : 'ok');
process.exit(failed ? 1 : 0);
