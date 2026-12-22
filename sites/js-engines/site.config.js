/**
 * Site definition for js-engines -> https://rsenn.github.io/js-engines/
 * See tools/site/README.md for every option.
 */
export default {
  repo: 'rsenn/js-engines',
  branch: 'main',
  name: 'js-engines',
  mark: '{ }',
  tagline: 'Run unmodified QuickJS native modules on SpiderMonkey, V8, JavaScriptCore, Bun, Node and Deno.',
  description: 'A wrapper layer that implements the QuickJS C API on top of other JavaScript engines, so one native module binary loads on SpiderMonkey, V8 and JavaScriptCore, on Bun/Node/Deno through N-API, and in the browser through Emscripten.',
  license: 'MIT',
  family: 'qjs',            // sites with the same family get a switcher menu in the header
  familyRank: 1,            // bottom entry of that menu
  search: false,               // true once there are more than ~15 doc pages

  // examples: {},             // generate examples.html from the checkout's examples/
  // pages: [{ out: 'play.html', body: 'play.html', title: 'Playground', cls: 'play' }],
  // files: [{ src: 'build/wasm/app.wasm', out: 'assets/app.wasm', optional: true }],
  // siteLinks: ['play.html'], // markdown links to these stay on the site

  // art: {
  //   logo: 'art/logo.svg',
  //   decor: 'art/decor.svg',
  //   wallpaper: { svg: 'art/wallpaper.svg', script: 'art/wallpaper.js', pages: 'all', opacity: 0.35 },
  //   font: { sheet: 'art/dotmatrix.svg', cols: 16, rows: 6, first: 32, upper: true },
  // },

  topnav: [
    ['Get started', 'getting-started.html'],
    ['Runners', 'script-runners.html'],
    ['Landscape', 'landscape.html'],
  ],

  nav: [
    {
      group: 'Start here',
      pages: [
        ['README.md', 'getting-started.html', 'Getting started'],
      ],
    },
    {
      group: 'Documentation',
      pages: [
        ['docs/linux-stack.md', 'linux-stack.html', 'Linux stack'],
        ['docs/script-runners.md', 'script-runners.html', 'Script runners'],
        ['docs/emscripten.md', 'emscripten.html', 'Emscripten'],
        ['docs/pi-stack.md', 'pi-stack.html', 'Raspberry Pi stack'],
        ['docs/termux-stack.md', 'termux-stack.html', 'Termux stack'],
        ['docs/landscape.md', 'landscape.html', 'Landscape'],
      ],
    },
  ],
};
