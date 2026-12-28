/* explore-log: the read path of a model in a tool calling log
 *
 *   qjsm explore-log.js LOG [--all]
 *
 *   LOG    Claude Code session (.jsonl), 'claude -p --output-format
 *          stream-json' output, or a phalanx session.json
 *   --all  go on after the first edit, where exploring usually ends
 *
 * One line per call: number, tool, result size, flags, target
 */
import { readFileSync } from 'fs';
import process from 'process';

const EDIT = /^(edit|write|write_file|edit_file|multiedit|notebookedit)$/i;
const SEARCH = /^(grep|glob|search|search_files|find_files|list_directory)$/i;
const SHELL_SEARCH = /(^|[;&|]\s*)(rtk )?(grep|rg|find|ls|tree)\b/;
const INDEX = /(INDEX|README)\.md/;
const MISS = /^\s*\(?(not found|error|no such|no matches|<tool_use_error>)|No such file or directory|File does not exist/i;

/* text of a tool result, whatever shape it has */
function textOf(content) {
  if(Array.isArray(content))
    return content.map(c => c.text ?? '').join('');

  return String(content ?? '');
}

/* the calls of a log in order, each with its result */
function calls(log) {
  const list = [], byId = new Map();

  const call = (id, name, args) => {
    const c = { name, args: args ?? {}, result: '', error: false };

    list.push(c);
    byId.set(id, c);
  };

  const result = (id, content, error) => {
    const c = byId.get(id);

    if(c) {
      c.result = textOf(content);
      c.error = !!error;
    }
  };

  /* phalanx: one object with messages */
  let session;

  try {
    session = JSON.parse(log);
  } catch(e) {}

  if(session?.messages) {
    for(const m of session.messages) {
      for(const t of m.toolCalls ?? [])
        call(t.id, t.name, t.args);

      if(m.role === 'tool')
        result(m.toolCallId, m.content);
    }

    return list;
  }

  /* Claude Code: one JSON object per line */
  for(const line of log.split('\n')) {
    if(!line.startsWith('{'))
      continue;

    const content = JSON.parse(line).message?.content;

    if(!Array.isArray(content))
      continue;

    for(const b of content) {
      if(b.type === 'tool_use')
        call(b.id, b.name, b.input);
      else if(b.type === 'tool_result')
        result(b.tool_use_id, b.content, b.is_error);
    }
  }

  return list;
}

/* what a call was aimed at, on one line */
function targetOf({ args }) {
  const main = args.file_path ?? args.path ?? args.command ?? args.pattern ?? args.dir;
  let text = main ?? JSON.stringify(args);

  if(args.pattern && main !== args.pattern)
    text = `${args.pattern} in ${main}`;

  const from = args.start ?? args.offset;

  if(from !== undefined)
    text += ` @${from}`;

  return String(text).replace(/\s+/g, ' ');
}

function main(argv) {
  const all = argv.includes('--all');
  const [file] = argv.filter(a => a !== '--all');

  if(!file) {
    console.error('usage: explore-log.js LOG [--all]');
    return 2;
  }

  const list = calls(readFileSync(file, 'utf8'));
  const seen = new Set();
  const sum = { calls: 0, chars: 0, search: 0, miss: 0, repeat: 0, index: 0 };

  for(const c of list) {
    if(!all && EDIT.test(c.name))
      break;

    const target = targetOf(c), key = `${c.name} ${target}`, flags = [];

    if(SEARCH.test(c.name) || (c.args.command && SHELL_SEARCH.test(c.args.command)))
      flags.push('search');

    if(c.error || MISS.test(c.result.slice(0, 300)))
      flags.push('miss');

    if(seen.has(key))
      flags.push('repeat');

    if(INDEX.test(target))
      flags.push('index');

    seen.add(key);
    sum.calls++;
    sum.chars += c.result.length;

    for(const f of flags)
      sum[f]++;

    console.log(`${sum.calls} ${c.name} ${c.result.length} [${flags.join(',')}] ${target.slice(0, 140)}`);
  }

  console.log(Object.entries(sum).map(([k, v]) => `${k}=${v}`).join(' '));
  return 0;
}

process.exit(main(process.argv.slice(2)));
