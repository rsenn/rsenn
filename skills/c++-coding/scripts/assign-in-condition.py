#!/usr/bin/env python3
"""apply the c++-coding rule decl.assign-in-condition to C++ files

usage: assign-in-condition.py [-w] [-f] [-q] [-r FILE]... FILE...

  -w, --write    rewrite the files (default: only report)
  -f, --format   run clang-format on the changed lines, needs -w
  -q, --quiet    only the summary line
  -r, --refs F   also read signatures from F (headers that declare
                 functions with reference out parameters)

`T x = e; if(!x)` becomes `T x; if(!(x = e))`, and an assignment `x = e; if(!x)`
becomes `if(!(x = e))`.  cases that would change
behaviour or need a type written out are reported as skipped, and
`apart` ones have other statements between declaration and if.
it matches text, not a parse tree: compile and test afterwards.
"""
import argparse, glob, os, re, subprocess, sys

MASK = re.compile(r'//[^\n]*|/\*.*?\*/|R"(\w*)\(.*?\)\1"|"(?:\\.|[^"\\\n])*"|(?<![\w])\'(?:\\.|[^\'\\\n])+\'|^[ \t]*#(?:[^\n]*\\\n)*[^\n]*', re.S | re.M)
DECL = re.compile(r'^((?:(?:static|thread_local|const|constexpr|volatile|unsigned|signed|long|short|struct|enum)\s+)*[A-Za-z_][\w:]*(?:\s*<[^;=(){}]*>)?(?:::\w+)*(?:\s+(?:long|int|char|const)\b)*)(\s*[*&]+\s*(?:const\s+)?|\s+)([A-Za-z_]\w*)\s*(=(?!=)|\{|\()')
NOT_TYPE = {'return', 'delete', 'throw', 'else', 'case', 'goto', 'new', 'co_return'}


def mask(src):
    """blank comments, literals and preprocessor lines, offsets stay"""
    return MASK.sub(lambda m: re.sub(r'[^\n]', ' ', m[0]), src)


def split_top(s):
    d, last, parts = 0, 0, []

    for i, c in enumerate(s):
        if c in '([{<':
            d += 1
        elif c in ')]}>' and not (c == '>' and s[i - 1] == '-'):
            d -= 1
        elif c == ',' and d <= 0:
            parts.append(s[last:i])
            last = i + 1

    return parts + [s[last:]]


def stmt_start(t, semi):
    d, i = 0, semi - 1

    while i >= 0:
        c = t[i]

        # a } that ends a block, not a lambda or an initializer
        if c == '}' and d == 0 and t[i + 1:semi + 1].lstrip()[:1] not in list(');,.?:]+-*/'):
            break

        if c in ')]}':
            d += 1
        elif c in '([{':
            if d == 0:
                break
            d -= 1
        elif c == ';' and d == 0:
            break

        i -= 1

    return i + 1


def out_params(paths):
    """function name -> {(argument index, variadic)} of non-const T&"""
    res = {}

    for path in paths:
        t = mask(open(path, errors='replace').read())

        for m in re.finditer(r'\b([A-Za-z_]\w*)\s*\(([^;{}()]*)\)\s*(?:const\s*)?[{;]', t):
            for i, a in enumerate(split_top(m[2])):
                if re.search(r'[\w>]\s*&(?!&)\s*(\.\.\.)?\s*\w', a) and not a.strip().startswith('const '):
                    res.setdefault(m[1], set()).add((i, '...' in a))

    return res


def blank_out_args(cond, outp):
    """an argument a call only fills is not a test of the variable"""
    for m in list(re.finditer(r'\b([A-Za-z_]\w*)(?:<[^<>()]*>)?\s*\(', cond)):
        if m[1] not in outp:
            continue

        d, i, args, last = 1, m.end(), [], m.end()

        while d and i < len(cond):
            c = cond[i]

            if c in '([{':
                d += 1
            elif c in ')]}':
                d -= 1

            if (c == ',' and d == 1) or d == 0:
                args.append((last, i))
                last = i + 1

            i += 1

        for idx, variadic in outp[m[1]]:
            for n, (a, b) in enumerate(args):
                if (n == idx or variadic and n > idx) and re.fullmatch(r'\s*\w+\s*', cond[a:b]):
                    cond = cond[:a] + ' ' * (b - a) + cond[b:]

    return cond


def use_re(name):
    return r'(?:(?<![.\w>&:])|(?<=&&))%s\b' % name


def classify(type_, ptr, opener, expr):
    words = type_.split()

    if {'static', 'thread_local'} & set(words):
        return 'static'
    if 'auto' in words:
        return 'auto'
    if '&' in ptr or 'const' in ptr or 'constexpr' in words or (words[0] == 'const' and not ptr):
        return 'const/ref'
    if opener != '=':
        return 'ctor-init'
    if expr.startswith('{'):
        return 'brace-init'

    return None


def rewrite_condition(cond, name, expr):
    """(start, end, text) of the assignment in cond, or a skip reason"""
    hit = re.search(use_re(name), cond)

    if not hit:
        return 'no plain use in condition'

    pre, post = cond[:hit.start()], cond[hit.end():]

    if re.search(r'&&|\|\||\?|\+\+|--|\)|;|(?<![=!<>+\-*/%&|^])=(?!=)', pre):
        return 'not evaluated first'
    if re.search(use_re(name), re.split(r'&&|\|\||\?', post)[0]):
        return 'used twice in one operand'

    # the only argument of a call needs no extra parentheses
    if re.search(r'[\w>]\($', pre) and post.startswith(')'):
        return hit.start(), hit.end(), '%s = %s' % (name, expr)

    return hit.start(), hit.end(), '(%s = %s)' % (name, expr)


def assignment(stmt):
    """match of a lone `name = expr`, else None"""
    m = re.match(r'([A-Za-z_]\w*)\s*=(?!=)\s*', stmt)

    if m:
        d = 0

        for c in stmt[m.end():]:
            d += (c in '([{') - (c in ')]}')

            if c == ',' and d == 0:
                return None

    return m


def statement_removal(src, s, e):
    """edit that drops src[s:e], with its line when nothing else is on it"""
    b = src.rfind('\n', 0, s) + 1
    f = src.find('\n', e)

    if src[b:s].strip() or src[e:f].strip():
        return s, e + (src[e:e + 1] == ' '), ''

    # and one of two blank lines that would meet
    if src[:b].endswith('\n\n') and src[f + 1:f + 2] == '\n':
        f += 1

    return b, f + 1, ''


def process(src, outp):
    """(edits, converted, skipped), the latter as (line, name, reason)"""
    t = mask(src)
    edits, converted, skipped = [], [], []

    for m in re.finditer(r'\bif\s*\(', t):
        j, d = m.end(), 1

        while d and j < len(t):
            d += {'(': 1, ')': -1}.get(t[j], 0)
            j += 1

        cs, ce = m.end(), j - 1
        cond = blank_out_args(t[cs:ce], outp)
        semi = len(t[:m.start()].rstrip()) - 1

        if semi < 0 or t[semi] != ';':
            continue

        for back in range(3):
            a = stmt_start(t, semi)
            stmt = re.sub(r'^(?:(?:case\b[^:]*(?:::[^:]*)*|default|public|private)\s*:(?!:)\s*)+', '', t[a:semi].strip())
            dm = DECL.match(stmt)

            if dm and dm[1].split()[0] not in NOT_TYPE:
                more = [x for p in split_top(stmt)[1:] for x in re.findall(r'^\s*[*&]*\s*(\w+)\s*[={]', p)]
                used = [n for n in [dm[3]] + more if re.search(use_re(n), cond)]

                if used:
                    s0 = a + len(t[a:semi].rstrip()) - len(stmt)
                    line = src.count('\n', 0, s0) + 1
                    real = src[s0:semi]
                    expr = real[dm.start(4) + 1:].strip()
                    reason = 'apart' if back else 'several declarators' if more else classify(dm[1], dm[2].strip(), dm[4], expr)

                    if not reason:
                        r = rewrite_condition(t[cs:ce], dm[3], expr)

                        if isinstance(r, str):
                            reason = r

                    if reason:
                        skipped.append((line, used[0], reason))
                    else:
                        edits.append((s0, semi, real[:dm.start(4)].rstrip()))
                        edits.append((cs + r[0], cs + r[1], r[2]))
                        converted.append((line, dm[3]))

                    break

            am = assignment(stmt)

            if am and re.search(use_re(am[1]), cond):
                s0 = a + len(t[a:semi].rstrip()) - len(stmt)
                line = src.count('\n', 0, s0) + 1
                expr = src[s0 + am.end():semi].strip()
                r = rewrite_condition(t[cs:ce], am[1], expr)

                if back:
                    reason = 'apart'
                elif re.search(r'^[ \t]*#', src[s0:cs], re.M):
                    reason = 'preprocessor line between'
                elif expr.startswith('{'):
                    reason = 'brace-init'
                else:
                    reason = r if isinstance(r, str) else None

                if reason:
                    skipped.append((line, am[1], reason))
                else:
                    edits.append(statement_removal(src, s0, semi + 1))
                    edits.append((cs + r[0], cs + r[1], r[2]))
                    converted.append((line, am[1]))

                break

            if a == 0 or t[a - 1] != ';':
                break

            semi = a - 1

    return edits, converted, skipped


def apply(src, edits):
    """new text and the numbers of the changed lines in it"""
    out, pos, changed, line = [], 0, set(), 1

    for s, e, new in sorted(edits):
        out.append(src[pos:s])
        line += out[-1].count('\n')
        out.append(new)
        changed.update(range(line, line + new.count('\n') + 1))
        line += new.count('\n')
        pos = e

    out.append(src[pos:])
    return ''.join(out), sorted(changed)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('-w', '--write', action='store_true')
    ap.add_argument('-f', '--format', action='store_true')
    ap.add_argument('-q', '--quiet', action='store_true')
    ap.add_argument('-r', '--refs', action='append', default=[])
    ap.add_argument('files', nargs='+')
    args = ap.parse_args()

    if args.format and not args.write:
        ap.error('--format needs --write')

    refs = set(args.files + args.refs)

    for f in args.files:
        for ext in ('h', 'hpp', 'hh'):
            refs.update(glob.glob(os.path.join(glob.escape(os.path.dirname(f) or '.'), '*.' + ext)))

    outp = out_params(refs)
    total = skip = 0

    for f in args.files:
        with open(f, newline='') as fp:
            src = fp.read()

        edits, converted, skipped = process(src, outp)
        total += len(converted)
        skip += len(skipped)

        if not args.quiet:
            for line, name in converted:
                print('%s:%d: %s %s' % (f, line, 'converted' if args.write else 'would convert', name))
            for line, name, reason in skipped:
                print('%s:%d: skipped %s (%s)' % (f, line, name, reason))

        if args.write and edits:
            new, lines = apply(src, edits)

            with open(f, 'w', newline='') as fp:
                fp.write(new)

            if args.format:
                subprocess.run(['clang-format', '-i'] + ['--lines=%d:%d' % (n, n) for n in lines] + [f], check=True)

    print('%s %d, skipped %d, files %d' % ('converted' if args.write else 'would convert', total, skip, len(args.files)))


if __name__ == '__main__':
    main()
