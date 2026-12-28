/* test-explore-log: run explore-log.js on both log formats
 *
 *   qjsm test-explore-log.js
 */
import { spawnSync } from 'child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import process from 'process';

const script = join(dirname(process.argv[1]), 'explore-log.js');
const tmp = join(process.env.TMPDIR || '/tmp', `test-explore-log-${process.pid}`);
const log = join(tmp, 'log'), out = join(tmp, 'out');
let failed = 0;

function run(text) {
  writeFileSync(log, text);
  spawnSync('sh', ['-c', '"$1" "$2" "$3" > "$4"', 'sh', process.argv[0], script, log, out]);
  return readFileSync(out, 'utf8');
}

function ok(cond, what) {
  if(cond)
    return;

  failed++;
  console.log(`FAIL: ${what}`);
}

const use = (id, name, input) => ({ message: { content: [{ type: 'tool_use', id, name, input }] } });
const res = (id, content) => ({ message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });

mkdirSync(tmp, { recursive: true });

let text = run(
  [
    use('1', 'Read', { file_path: 'README.md' }),
    res('1', 'hello'),
    use('2', 'Bash', { command: 'grep -rn x src' }),
    res('2', [{ type: 'text', text: 'src/a.c:1:x' }]),
    use('3', 'Read', { file_path: 'README.md' }),
    res('3', 'hello'),
    use('4', 'Edit', { file_path: 'src/a.c' }),
    use('5', 'Read', { file_path: 'late.c' }),
  ]
    .map(o => JSON.stringify(o))
    .join('\n'),
);

ok(text.includes('1 Read 5 [index] README.md'), 'claude: index read with size');
ok(text.includes('2 Bash 11 [search] grep -rn x src'), 'claude: shell search');
ok(text.includes('[repeat,index]'), 'claude: repeated call');
ok(text.includes('calls=3 chars=21 search=1 miss=0 repeat=1 index=2'), 'claude: stops at the first edit');

text = run(
  JSON.stringify({
    messages: [
      { role: 'assistant', toolCalls: [{ id: 'a', name: 'read_file', args: { path: 'no.c', start: 1 } }] },
      { role: 'tool', toolCallId: 'a', content: '(not found: no.c)' },
    ],
  }),
);

ok(text.includes('1 read_file 17 [miss] no.c @1'), 'phalanx: miss');

rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
