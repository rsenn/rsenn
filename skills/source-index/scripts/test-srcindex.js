/* test-srcindex: run srcindex.js on a small generated repository
 *
 *   qjsm test-srcindex.js
 */
import { spawnSync } from 'child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import process from 'process';

const script = join(dirname(process.argv[1]), 'srcindex.js');
const tmp = join(process.env.TMPDIR || '/tmp', `test-srcindex-${process.pid}`);
const repo = join(tmp, 'repo'), out = join(tmp, 'out');
let failed = 0;

function put(name, text) {
  mkdirSync(dirname(join(repo, name)), { recursive: true });
  writeFileSync(join(repo, name), text);
}

/* run one mode, return exit status and output */
function run(mode) {
  const cmd = '"$1" "$2" "$3" "$4" > "$5"';
  const { status } = spawnSync('sh', ['-c', cmd, 'sh', process.argv[0], script, mode, repo, out]);

  return [status, readFileSync(out, 'utf8')];
}

function ok(cond, what) {
  if(cond)
    return;

  failed++;
  console.log(`FAIL: ${what}`);
}

put('README.md', '# x\n\n[index](INDEX.md)\n');
put('INDEX.md', 'Sub-indexes: lib/INDEX.md\nlib/a.c 9 - a\nlib/gone.c\n[x](doc/no.md)\n');
put('lib/INDEX.md', '| a.c | 7 | a |\nsee a.c, b.c\n');
put('lib/a.c', '/* a: first */\nint a;\n');
put('lib/b.c', 'int b;\n');
put('extra/c.sh', '#!/bin/sh\n# c: helper\n');
spawnSync('git', ['init', '-q', repo]);

let [status, text] = run('scan');

ok(status === 0 && text.includes('lib/a.c 2 a: first'), 'scan lists count and header');
ok(text.includes('extra/c.sh 2 c: helper'), 'scan skips the shebang');

[status, text] = run('check');
ok(status === 1, 'check fails on a stale index');
ok(text.includes('INDEX.md:2: lib/a.c has 2 lines, not 9'), 'count drift');
ok(text.includes('lib/INDEX.md:1: a.c has 2 lines, not 7'), 'count drift in a table');
ok(text.includes('no such file lib/gone.c'), 'dead path');
ok(text.includes('broken link doc/no.md'), 'broken link');
ok(text.includes('extra/: not mentioned'), 'unmentioned directory');
ok(!text.includes('no such file b.c'), 'bare name in the same directory');

[status, text] = run('fix');
ok(!text.includes('lines, not'), 'fix clears count drift');
ok(readFileSync(join(repo, 'lib/INDEX.md'), 'utf8').startsWith('| a.c | 2 | a |'), 'fix keeps the table');
ok(readFileSync(join(repo, 'INDEX.md'), 'utf8').includes('lib/a.c 2 - a'), 'fix keeps the text');

rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
