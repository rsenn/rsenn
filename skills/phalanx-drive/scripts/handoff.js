/* handoff.js: task entries of a TODO.md and the status file of a handoff
 *
 *   handoff.js entries TODO.md ID,ID...   the entries of those tasks, with the
 *                                         intro of their section (the rules)
 *   handoff.js list status.md             all tasks and their state
 *   handoff.js next status.md             first open task, exit 1 when none
 *   handoff.js mark status.md ID STATE [NOTE]
 *
 * a line of status.md:  - [ ] N2 task-N2.txt -- note
 * state:                open ' ', running '~', verified 'x', blocked '!'
 */
import { readFileSync, writeFileSync } from 'fs';
import process from 'process';

const STATES = { open: ' ', running: '~', done: 'x', blocked: '!' };
const LINE = /^- \[(.)\] (\S+) (\S+)(?: -- (.*))?$/;
const BULLET = /^(\s*)- (?:\[.\] )?\*\*([A-Z]\d+(?:\.\d+)*)\*\*/;
const HEADING = /^(#+) /;

/* lines from start up to the first one `ends` accepts, blank tail dropped */
const until = (lines, start, ends) => {
  let end = start + 1;

  while(end < lines.length && !ends(lines[end]))
    end++;

  return lines.slice(start, end).join('\n').trimEnd();
};

/* the block of one task: a '### ID.' section, else its bullets */
function entry(lines, id) {
  const head = lines.findIndex(l => HEADING.test(l) && l.replace(HEADING, '').startsWith(`${id}.`));

  if(head >= 0) {
    const level = lines[head].match(HEADING)[1].length;

    return { at: head, text: until(lines, head, l => (l.match(HEADING)?.[1].length ?? 9) <= level) };
  }

  const found = [];
  let at = -1;

  for(let i = 0; i < lines.length; i++) {
    const m = lines[i].match(BULLET);

    if(!m || (m[2] !== id && !m[2].startsWith(`${id}.`))) continue;

    const text = until(lines, i, l => HEADING.test(l) || (l.trim() !== '' && l.match(/^\s*/)[0].length <= m[1].length));

    if(at < 0) at = i;
    found.push(text);
    i += text.split('\n').length - 1;
  }

  return at < 0 ? null : { at, text: found.join('\n') };
}

/* text between the '## ' heading above a task and its first task */
function intro(lines, at) {
  let top = at;

  while(top >= 0 && !lines[top].startsWith('## '))
    top--;

  return top < 0 ? '' : until(lines, top, l => HEADING.test(l) || BULLET.test(l));
}

function entries(file, ids) {
  const lines = readFileSync(file, 'utf8').split('\n'),
    seen = new Set();
  let status = 0;

  for(const id of ids.split(',').filter(Boolean)) {
    const e = entry(lines, id);

    if(!e) {
      console.log(`!! ${id}: not in ${file}`);
      status = 1;
      continue;
    }

    const rules = intro(lines, e.at);

    if(rules && !seen.has(rules)) console.log(`${rules}\n`);
    seen.add(rules);
    if(e.text.includes('- [x]') && !e.text.includes('- [ ]')) console.log(`!! ${id}: already marked done`);
    console.log(`${e.text}\n`);
  }

  return status;
}

function status(cmd, file, id, state, note) {
  const lines = readFileSync(file, 'utf8').split('\n');

  if(cmd === 'list') {
    console.log(lines.filter(l => LINE.test(l)).join('\n'));
    return 0;
  }

  if(cmd === 'next') {
    const line = lines.find(l => l.match(LINE)?.[1] === ' ');

    if(line) console.log(line);
    return line ? 0 : 1;
  }

  const i = lines.findIndex(l => l.match(LINE)?.[2] === id);

  if(i < 0 || !(state in STATES)) {
    console.log(i < 0 ? `no task ${id} in ${file}` : `state: ${Object.keys(STATES).join(', ')}`);
    return 2;
  }

  const [, , , prompt, old] = lines[i].match(LINE),
    text = note ?? old;

  lines[i] = `- [${STATES[state]}] ${id} ${prompt}${text ? ` -- ${text}` : ''}`;
  writeFileSync(file, lines.join('\n'));
  console.log(lines[i]);
  return 0;
}

const [cmd, file, ...rest] = process.argv.slice(2);

if(cmd === 'entries' && rest[0]) process.exit(entries(file, rest.join(',')));
if(['list', 'next', 'mark'].includes(cmd) && file) process.exit(status(cmd, file, ...rest));

console.log('usage: handoff.js entries TODO.md IDS | list|next STATUS | mark STATUS ID STATE [NOTE]');
process.exit(2);
