#!/usr/bin/env python3
"""tests of scripts/assign-in-condition.py"""
import os, subprocess, sys, tempfile

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts', 'assign-in-condition.py')

# (input, expected output), equal means it must stay as it is
CASES = [
    ('A* w = self(c);\nif(!w)\n  return 1;', 'A* w;\nif(!(w = self(c)))\n  return 1;'),
    ('int r = f();\nif(r < 0)\n  return r;', 'int r;\nif((r = f()) < 0)\n  return r;'),
    ('A* w = g(c);\nif(!w || !w->n)\n  return 1;', 'A* w;\nif(!(w = g(c)) || !w->n)\n  return 1;'),
    ('V o = w(c);\nif(IsException(o))\n  return o;', 'V o;\nif(IsException(o = w(c)))\n  return o;'),
    ('int r = f();\n\n/* why */\nif(r)\n  return r;', 'int r;\n\n/* why */\nif((r = f()))\n  return r;'),
    ('case 1: {\n  int n = f();\n  if(n)\n    g();\n}', 'case 1: {\n  int n;\n  if((n = f()))\n    g();\n}'),
    ('const char* s = f();\nif(!s)\n  return 1;', 'const char* s;\nif(!(s = f()))\n  return 1;'),
    ('r = f();\nif(r < 0)\n  return r;', 'if((r = f()) < 0)\n  return r;'),
    ('a();\n\nr = f(x, y);\nif(r)\n  g();', 'a();\n\nif((r = f(x, y)))\n  g();'),
    ('r = f(); // why\nif(r)\n  g();', '// why\nif((r = f()))\n  g();'),
    ('int r = f();\nif(r)\n  g();\nr = h();\nif(r)\n  g();', 'int r;\nif((r = f()))\n  g();\nif((r = h()))\n  g();'),
]

UNCHANGED = [
    'r += f();\nif(r)\n  g();',
    'p->r = f();\nif(p->r)\n  g();',
    'r = f();\nif(a && r)\n  g();',
    'r = f();\nh();\nif(r)\n  g();',
    'r = f(), s = 1;\nif(r)\n  g();',
    'if(c)\n  r = f();\nif(r)\n  g();',
    'r = f();\n#ifdef X\nif(r)\n  g();\n#endif',
    'static int n = f();\nif(n)\n  g();',
    'auto p = f();\nif(!p)\n  g();',
    'const int n = f();\nif(n)\n  g();',
    'T& r = f();\nif(r.x)\n  g();',
    'Value v(ctx, f());\nif(v.bad())\n  g();',
    'int n = f();\nif(a && !n)\n  g();',
    'int n = f();\nif(h() && n)\n  g();',
    'int n = f();\nif(cmp(n, n + 1))\n  g();',
    'int n = f();\nfree(x);\nif(n)\n  g();',
    'int a = f(), b = 2;\nif(a)\n  g();',
    'double v = 0;\nif(args(ctx, v))\n  g();',
    'double v = 0;\nif(ToFloat64(ctx, &v, x))\n  g();',
    'int n = f();\nif(obj.n || p->n)\n  g();',
    '/* int n = f(); if(!n) */\nchar const* s = "int n = f(); if(!n)";',
]

REFS = 'int args(JSContext* ctx, double&... out);\n'


def run(body):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, 't.cpp')

        with open(os.path.join(d, 't.hpp'), 'w') as f:
            f.write(REFS)
        with open(path, 'w') as f:
            f.write('void\nt() {\n' + body + '\n}\n')

        subprocess.run([SCRIPT, '-w', '-q', path], check=True, stdout=subprocess.DEVNULL)

        with open(path) as f:
            return f.read()[len('void\nt() {\n'):-len('\n}\n')]


failed = 0

for src, want in CASES + [(s, s) for s in UNCHANGED]:
    got = run(src)

    # a second run must change nothing
    if got != want or run(got) != got:
        failed += 1
        print('FAIL\n%s\n-- got\n%s\n' % (src, got))

print('%d of %d failed' % (failed, len(CASES) + len(UNCHANGED)))
sys.exit(1 if failed else 0)
