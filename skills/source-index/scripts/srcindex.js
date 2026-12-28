/* srcindex: the mechanical part of the source-index skill
 *
 *   qjsm srcindex.js scan  [DIR]   tracked files with line counts and headers
 *   qjsm srcindex.js check [DIR]   what in README.md and the INDEX.md files is stale
 *   qjsm srcindex.js fix   [DIR]   rewrite recorded line counts, then check
 *
 * Exit status of check and fix: 0 clean, 1 findings, 2 usage
 */
import { spawnSync } from 'child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import process from 'process';

/* directories never indexed */
const SKIP = /(^|\/)(third_party|vendor|node_modules|build|scratchpad|autom4te\.cache)\//;

/* files a reader would want to find */
const SOURCE = /\.(c|h|cc|cpp|hpp|js|mjs|ts|py|sh|cmake|go|rs|asm)$/;

/* a file name followed by its recorded line count */
const COUNT = /([\w.\/-]+\.\w+)( +\|? *)(\d+)(?=\s*([-—,|]|$))/g;

/* README.md longer than this is condensed when the index is created */
const README_MAX = 120;

/* tracked and new files of 'root', relative to it */
function listFiles(root) {
  const tmp = join(process.env.TMPDIR || '/tmp', `srcindex-${process.pid}`);
  const cmd = 'git -C "$1" ls-files -co --exclude-standard > "$2"';
  const { status } = spawnSync('sh', ['-c', cmd, 'sh', root, tmp]);

  if(status !== 0)
    throw new Error(`${root}: not a git working tree`);

  const list = readFileSync(tmp, 'utf8');

  unlinkSync(tmp);
  return list.split('\n').filter(f => f && !SKIP.test(f) && existsSync(join(root, f)));
}

/* number of lines of 'file', as wc -l counts them */
function countLines(file) {
  return readFileSync(file, 'utf8').split('\n').length - 1;
}

/* first line of the header comment or heading of 'file', '' if none */
function headline(file) {
  for(const line of readFileSync(file, 'utf8').split('\n', 12)) {
    if(/^(#!|\s*#\s*(include|define|ifn?def|pragma)\b)/.test(line))
      continue;

    const m = line.match(/^\s*(?:\/\*+|\/\/|#+|\*|;+|"""|--)\s*(.*?)\s*(\*\/)?$/);

    if(m && /\w/.test(m[1]))
      return m[1].slice(0, 90);
  }

  return '';
}

/* print one line per source or markdown file */
function scan(root) {
  for(const f of listFiles(root)) {
    if(!SOURCE.test(f) && !f.endsWith('.md'))
      continue;

    const path = join(root, f);

    console.log(`${f} ${countLines(path)} ${headline(path)}`.trimEnd());
  }
}

/* check all indexes of 'root', rewriting line counts if 'fix' is set */
function check(root, fix) {
  const files = listFiles(root), findings = [];
  const indexes = files.filter(f => /(^|\/)INDEX\.md$/.test(f));
  const names = new Set(files.map(f => f.split('/').pop()));
  let mentioned = '';

  for(const index of [...indexes, 'README.md'].filter(f => files.includes(f))) {
    const path = join(root, index), dir = dirname(path);
    const find = p => [join(dir, p), join(root, p)].find(q => existsSync(q));
    const report = (n, text) => findings.push(`${index}:${n}: ${text}`);
    let changed = false;

    const lines = readFileSync(path, 'utf8')
      .split('\n')
      .map((line, i) => {
        for(const [, target] of line.matchAll(/\]\(([^)#\s]+)[^)]*\)/g))
          if(!/^\w+:/.test(target) && !find(target))
            report(i + 1, `broken link ${target}`);

        /* paths in prose: skip links, globs and placeholders */
        if(index !== 'README.md')
          for(const word of line.replace(/\]\([^)]*\)/g, ']').split(/[\s,;:()`|\[\]]+/)) {
            const p = word.replace(/\.$/, '');

            if(!SOURCE.test(p) && !p.endsWith('.md'))
              continue;

            /* also bare extensions and hidden files */
            if(/[*<>$~{}]|^\/|(^|\/)\.\w/.test(p))
              continue;

            /* "tree/a.c, b.c" names a file without its directory */
            if(!find(p) && (p.includes('/') || !names.has(p)))
              report(i + 1, `no such file ${p}`);
          }

        return line.replace(COUNT, (all, name, sep, count) => {
          const file = find(name);

          if(!file)
            return all;

          const real = countLines(file);

          if(real === +count)
            return all;

          if(!fix) {
            report(i + 1, `${name} has ${real} lines, not ${count}`);
            return all;
          }

          changed = true;
          return name + sep + real;
        });
      });

    if(changed)
      writeFileSync(path, lines.join('\n'));

    mentioned += lines.join('\n') + '\n';

    if(index === 'README.md') {
      if(indexes.length && !lines.some(l => l.includes('INDEX.md')))
        findings.push('README.md: does not link any INDEX.md');

      if(lines.length > README_MAX)
        findings.push(`README.md: ${lines.length} lines, over ${README_MAX}`);
    }
  }

  if(!indexes.includes('INDEX.md'))
    findings.push('INDEX.md: missing in the root');

  /* a sub-index is reachable only if some index or README.md names it */
  for(const index of indexes)
    if(index !== 'INDEX.md' && !mentioned.includes(index))
      findings.push(`${index}: not linked from any index`);

  /* source directories no index says anything about */
  const dirs = new Set(files.filter(f => SOURCE.test(f) && f.includes('/')).map(f => f.split('/')[0]));

  for(const d of dirs)
    if(!mentioned.includes(`${d}/`))
      findings.push(`${d}/: not mentioned in any index`);

  for(const f of findings)
    console.log(f);

  return findings.length ? 1 : 0;
}

function main(args) {
  const [mode, dir = '.'] = args;
  const root = resolve(dir);

  if(mode === 'scan')
    return (scan(root), 0);

  if(mode === 'check' || mode === 'fix')
    return check(root, mode === 'fix');

  console.error('usage: srcindex.js scan|check|fix [DIR]');
  return 2;
}

process.exit(main(process.argv.slice(2)));
