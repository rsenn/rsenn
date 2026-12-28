#!/usr/bin/env python3
"""apply the c++-coding rule decl.top-of-block to C++ files

usage: top-of-block.py [-w] [-q] [-p TYPE]... FILE...

  -w, --write    rewrite the files (default: only report)
  -q, --quiet    only the summary line
  -p, --pod T    also treat T as a plain type that may move

a declaration after the first statement of a block moves to the top of the
block, `T x = e;` leaves `x = e;` behind.  only pointers, numbers and known
plain types move, anything else could be constructed or destroyed at another
time and is reported as skipped.
it matches text, not a parse tree: compile and test afterwards.
"""
import argparse, importlib.util, os, re

_spec = importlib.util.spec_from_file_location('aic', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assign-in-condition.py'))
aic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aic)

PLAIN = {'int', 'char', 'float', 'double', 'bool', 'wchar_t', 'size_t', 'ssize_t', 'ptrdiff_t', 'intptr_t', 'uintptr_t', 'BOOL',
         'JSValue', 'JSValueConst', 'JSAtom', 'JSClassID'} | {'%sint%d_t' % (u, n) for u in ('', 'u') for n in (8, 16, 32, 64)}
MODIFIERS = {'unsigned', 'signed', 'long', 'short', 'volatile', 'const', 'std'}

# a declaration without initializer, `T x;` `T *a, *b;` `T x[8];`
BARE = re.compile(r'^((?:(?:static|thread_local|const|volatile|unsigned|signed|long|short|struct|enum)\s+)*[A-Za-z_][\w:]*(?:\s*<[^;=(){}]*>)?(?:::\w+)*(?:\s+(?:long|int|char|const)\b)*)(\s*[*&]+\s*|\s+)([A-Za-z_]\w*)((?:\s*\[[^\]]*\])*)(\s*,\s*[*&]*\s*\w+(?:\s*\[[^\]]*\])*)*$')
LABEL = re.compile(r'^(?:(?:case\b[^:]*(?:::[^:]*)*|default)\s*:(?!:)\s*)+')


def blocks(t):
    """(open, close) of every brace pair"""
    stack = []

    for i, c in enumerate(t):
        if c == '{':
            stack.append(i)
        elif c == '}' and stack:
            yield stack.pop(), i


def is_compound(t, o):
    before = t[:o].rstrip()
    return before[-1:] in (')', ';', '{', '}', ']', ':') or bool(re.search(r'\b(else|do|try|const|noexcept|override|mutable)$', before))


def statements(t, o, c):
    """(start, end) of the statements of a block, end is past ; or }"""
    d, braces, start = 0, [], o + 1

    for i in range(o + 1, c):
        ch = t[i]

        if ch in '([':
            d += 1
        elif ch in ')]':
            d -= 1
        elif ch == '{':
            braces.append((d == 0 and is_compound(t, i)))
            d += 1
        elif ch == '}':
            d -= 1

            if braces.pop() and d == 0 and t[i + 1:c].lstrip()[:1] not in list(');,.?:]+-*/='):
                yield start, i + 1
                start = i + 1
        elif ch == ';' and d == 0:
            yield start, i + 1
            start = i + 1


def declaration(stmt):
    """(match, has_initializer) or None"""
    if re.match(r'(using|typedef)\b', stmt):
        return stmt, False

    for regex, init in ((aic.DECL, True), (BARE, False)):
        m = regex.match(stmt)

        if m and m[1].split()[0] not in aic.NOT_TYPE:
            return m, init

    return None


def movable(m, init, stmt, plain):
    """None if the declaration may move, else why not"""
    type_, ptr = m[1], m[2].strip()
    words = type_.split()

    if init:
        reason = aic.classify(type_, ptr, m[4], stmt[m.start(4) + 1:].strip())

        if reason:
            return reason
        if len(aic.split_top(stmt)) > 1:
            return 'several declarators'
    else:
        if {'static', 'thread_local'} & set(words):
            return 'static'
        if '&' in ptr or (words[0] == 'const' and not ptr):
            return 'const/ref'

    if ptr.startswith('*'):
        return None

    base = [w.removeprefix('std::') for w in words if w.removeprefix('std::') not in MODIFIERS]

    if any(w not in plain for w in base):
        return 'not a plain type'

    return None


def process(src, plain):
    """(edits, moved, skipped), the latter as (line, name, reason)"""
    t = aic.mask(src)
    code = re.sub(r'^[ \t]*#.*$', lambda m: ' ' * len(m[0]), src, flags=re.M)
    edits, moved, skipped = [], [], []

    for o, c in sorted(blocks(t)):
        if not is_compound(t, o):
            continue

        head = t[max(t.rfind(x, 0, o) for x in ';{}') + 1:o]
        switch = re.search(r'\bswitch\s*\(', head)
        leading, top, decls = True, o + 1, []

        for a, e in statements(t, o, c):
            text = t[a:e].strip()
            text = text[:-1].rstrip() if text.endswith(';') else text
            stmt = LABEL.sub('', text)

            if not stmt:
                continue

            found = declaration(stmt)

            if found and leading and not switch:
                top = e
                continue

            leading = False

            if not found or isinstance(found[0], str):
                continue

            m, init = found
            s0 = a + len(t[a:e].rstrip()[:-1].rstrip()) - len(stmt)
            name = m[3]
            line = src.count('\n', 0, s0) + 1

            if switch:
                reason = 'in a switch body'
            elif re.search(r'^[ \t]*#', src[o:s0], re.M):
                reason = 'preprocessor line above'
            elif re.search(aic.use_re(name), t[o + 1:s0]):
                reason = 'name used earlier in the block'
            else:
                reason = movable(m, init, stmt, plain)

            if reason:
                skipped.append((line, name, reason))
                continue

            moved.append((line, name))

            if init:
                decls.append(src[s0:s0 + m.start(3)].rstrip() + ' ' + name + ';')
                edits.append((s0, s0 + m.start(3), ''))
            else:
                decls.append(src[s0:e].rstrip())
                b = src.rfind('\n', 0, s0) + 1
                f = src.find('\n', e)

                # drop the whole line when it holds nothing else
                if not src[b:s0].strip() and not src[e:f].strip():
                    # and one of the blank lines around it
                    if src[:b].endswith('\n\n') and src[f + 1:f + 2] == '\n':
                        f += 1
                    edits.append((b, f + 1, ''))
                else:
                    edits.append((s0, e, ''))

        if not decls:
            continue

        first = re.compile(r'\S').search(code, o + 1)
        indent = src[src.rfind('\n', 0, first.start()) + 1:first.start()]
        indent = indent if not indent.strip() else '  '
        text = ''.join('\n' + indent + d for d in decls)

        if top == o + 1:
            text += '\n' if src[o + 1:o + 3] != '\n\n' else ''
        else:
            # behind a trailing comment of the last declaration
            eol = src.find('\n', top)

            if re.fullmatch(r'[ \t]*(//.*|/\*.*?\*/[ \t]*)?', src[top:eol]):
                top = eol

        edits.append((top, top, text))

    return edits, moved, skipped


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('-w', '--write', action='store_true')
    ap.add_argument('-q', '--quiet', action='store_true')
    ap.add_argument('-p', '--pod', action='append', default=[])
    ap.add_argument('files', nargs='+')
    args = ap.parse_args()
    total = skip = 0

    for f in args.files:
        with open(f, newline='') as fp:
            src = fp.read()

        edits, moved, skipped = process(src, PLAIN | set(args.pod))
        total += len(moved)
        skip += len(skipped)

        if not args.quiet:
            for line, name in moved:
                print('%s:%d: %s %s' % (f, line, 'moved' if args.write else 'would move', name))
            for line, name, reason in skipped:
                print('%s:%d: skipped %s (%s)' % (f, line, name, reason))

        if args.write and edits:
            with open(f, 'w', newline='') as fp:
                fp.write(aic.apply(src, edits)[0])

    print('%s %d, skipped %d, files %d' % ('moved' if args.write else 'would move', total, skip, len(args.files)))


if __name__ == '__main__':
    main()
