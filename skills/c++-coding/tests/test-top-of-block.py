#!/usr/bin/env python3
"""tests of scripts/top-of-block.py"""
import os, subprocess, sys, tempfile

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts', 'top-of-block.py')

# (function body, expected body)
CASES = [
    ('  check();\n  int n = count();', '  int n;\n\n  check();\n  n = count();'),
    ('  int a = 1;\n  check();\n  A* p = get(a);', '  int a = 1;\n  A* p;\n  check();\n  p = get(a);'),
    ('  int a; // first\n  check();\n  JSValue v = get();', '  int a; // first\n  JSValue v;\n  check();\n  v = get();'),
    ('  check();\n\n  double d;\n\n  f(&d);', '  double d;\n\n  check();\n\n  f(&d);'),
    ('  if(x) {\n    check();\n    size_t n = 0;\n  }', '  if(x) {\n    size_t n;\n\n    check();\n    n = 0;\n  }'),
    ('  check();\n  /* why */\n  const char* s = get();', '  const char* s;\n\n  check();\n  /* why */\n  s = get();'),
    ('  case_of(x);\n  {\n    int k = 1;\n  }', '  case_of(x);\n  {\n    int k = 1;\n  }'),
]

UNCHANGED = [
    '  check();\n  std::vector<int> v;',
    '  check();\n  std::shared_ptr<A> p = get();',
    '  check();\n  auto n = get();',
    '  check();\n  const int n = get();',
    '  check();\n  static int n = get();',
    '  check();\n  A& r = get();',
    '  check();\n  Value v(ctx, get());',
    '  f(n);\n  int n = get();',
    '  switch(x) {\n    case 1:\n      f();\n      int n = 1;\n      break;\n  }',
    '  check();\n#ifdef X\n  int n = 1;\n#endif',
    '  int a = 0;\n  int b = 0;\n  for(int i = 0; i < a; i++)\n    b += i;\n  return;',
    '  S s = {\n    1,\n    2,\n  };',
    '  /* check(); int n = 1; */\n  f("; int n = 1;");',
]


def run(body):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, 't.cpp')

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
