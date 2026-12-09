/**
 * Site definition for shish -> https://rsenn.github.io/shish/
 *
 *   node tools/site/build.js shish --src <checkout of rsenn/shish> [--out DIR]
 *
 * Everything project-specific lives here and next to this file:
 * landing.html, favicon.svg, theme.css. The engine, markdown renderer,
 * highlighter and base stylesheet are shared (tools/site/).
 */
export default {
  repo: 'rsenn/shish',
  branch: 'main',
  name: 'shish',
  mark: '$_',
  tagline: 'a small POSIX-ish shell in C',
  description: '197 KB stripped, 184 KB of WebAssembly, with cat/rm/mkdir built in: a shell for containers, agent sandboxes and the browser.',
  license: 'GPL v2',
  search: false,

  // Title/footer separator: this site does not use the em dash.
  sep: ' | ',

  // No artwork block: the look is type. Title font VT323 (SIL OFL) ships from fonts/ (see files below).
  // Retired mascot artwork and the dot-matrix experiment live in _mascots/ and art/, not built.

  // Header links; hrefs are site-relative (the engine prefixes the root).
  topnav: [
    ['Get started', 'getting-started.html'],
    ['Containers', 'docs/containers.html'],
    ['WASM', 'docs/wasm.html'],
    ['Playground', 'play.html'],
    ['Live shell', 'live.html'],
  ],

  // Site map: [markdown source in the project checkout, output path, sidebar label].
  // A doc/**.md file that is not listed here is not built, and links to it
  // fall back to a github.com blob URL.
  nav: [
    {
      group: 'Start here',
      pages: [
        ['README.md', 'getting-started.html', 'Getting started'],
        ['doc/building.md', 'docs/building.html', 'Building'],
        ['doc/builtins.md', 'docs/builtins.html', 'Builtins'],
      ],
    },
    {
      group: 'Where it runs',
      pages: [
        ['doc/containers.md', 'docs/containers.html', 'Containers'],
        ['doc/agents.md', 'docs/agents.html', 'Agent sandboxes'],
        ['doc/wasm.md', 'docs/wasm.html', 'WebAssembly'],
      ],
    },
    {
      group: 'Reference',
      pages: [
        ['doc/conformance.md', 'docs/conformance.html', 'Conformance'],
        ['doc/debug-output.md', 'docs/debug-output.html', 'Debug output'],
      ],
    },
  ],

  // Hand-written pages, not generated from markdown.
  pages: [
    { out: 'play.html', body: 'play.html', title: 'Playground', cls: 'play' },
    { out: 'live.html', body: 'live.html', title: 'Live shell', cls: 'play' },
  ],

  // Copied byte-for-byte out of the project checkout / this site dir.
  // `optional` skips a missing file (the wasm build is not always present).
  files: [
    { src: 'build/emscripten-all/shish.js', out: 'assets/shish.js', optional: true },
    { src: 'build/emscripten-all/shish.wasm', out: 'assets/shish.wasm', optional: true },
    { src: 'build/emscripten-all/shutil.js', out: 'assets/shutil.js', optional: true },
    { src: 'build/emscripten-all/shutil.wasm', out: 'assets/shutil.wasm', optional: true },
    { site: 'shutil-client.js', out: 'assets/shutil-client.js' },

    // Live shell (live.html): wasi-sdk build + host from the checkout, then vendored
    // third-party files (MIT; licences next to them). Pinned: @xterm/xterm 6.0.0,
    // @xterm/addon-fit 0.11.0, coi-serviceworker 0.1.7 (must sit at the site root
    // so its scope covers the pages; it adds COOP/COEP that GitHub Pages cannot send).
    { src: 'build/wasi-tty/shish-web.wasm', out: 'assets/shish-web.wasm', optional: true },
    { src: 'web/wasi-host.js', out: 'assets/wasi-host.js', optional: true },
    { src: 'web/wasi-host-idb.js', out: 'assets/wasi-host-idb.js', optional: true },
    { site: 'shell-worker.js', out: 'assets/shell-worker.js' },
    { site: 'vendor/xterm.js', out: 'assets/xterm.js' },
    { site: 'vendor/xterm.css', out: 'assets/xterm.css' },
    { site: 'vendor/addon-fit.js', out: 'assets/addon-fit.js' },
    { site: 'vendor/LICENSE-xterm.txt', out: 'assets/LICENSE-xterm.txt' },
    { site: 'vendor/LICENSE-addon-fit.txt', out: 'assets/LICENSE-addon-fit.txt' },
    { site: 'vendor/coi-serviceworker.js', out: 'coi-serviceworker.js' },
    { site: 'vendor/LICENSE-coi-serviceworker.txt', out: 'assets/LICENSE-coi-serviceworker.txt' },
    { site: 'fonts/vt323.woff2', out: 'assets/vt323.woff2' },
    { site: 'fonts/OFL.txt', out: 'assets/OFL-VT323.txt' },
  ],

  // Markdown links to these paths stay site-local instead of going to github.com.
  siteLinks: ['play.html', 'live.html'],
};
