/**
 * Site definition for js-engines -> https://rsenn.github.io/js-engines/
 * See tools/site/README.md for every option.
 */
export default {
  repo: 'rsenn/js-engines',
  branch: 'main',
  name: 'js-engines',
  mark: '⛭',
  tagline: 'Run unmodified QuickJS native modules on SpiderMonkey, V8, JavaScriptCore, Bun, Node and Deno.',
  description: 'A wrapper layer that implements the QuickJS C API on top of other JavaScript engines, so one native module binary loads on SpiderMonkey, V8 and JavaScriptCore, on Bun/Node/Deno through N-API, and in the browser through Emscripten.',
  license: 'MIT',
  family: 'qjs',            // sites with the same family get a switcher menu in the header
  familyRank: 1,            // bottom entry of that menu
  search: true,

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
    ['How it works', 'how/overview.html'],
    ['Runtimes', 'runtimes/index.html'],
  ],

  nav: [
    {
      group: 'Start here',
      pages: [
        ['docs/getting-started.md', 'getting-started.html', 'Getting started'],
      ],
    },
    {
      group: 'How it works',
      pages: [
        ['docs/how/overview.md', 'how/overview.html', 'Why the C API'],
        ['docs/how/values.md', 'how/values.html', 'Values and lifetimes'],
        ['docs/how/modules.md', 'how/modules.html', 'Classes, modules, jobs'],
        ['docs/how/gaps.md', 'how/gaps.html', 'Known gaps'],
      ],
    },
    {
      group: 'Runtimes',
      pages: [
        ['docs/runtimes/README.md', 'runtimes/index.html', 'Overview'],
        {
          sub: 'QuickJS',
          pages: [
            ['docs/runtimes/quickjs-build.md', 'runtimes/quickjs-build.html', 'Build and deploy'],
            ['docs/runtimes/quickjs-wrapper.md', 'runtimes/quickjs-wrapper.html', 'Reference ABI'],
          ],
        },
        {
          sub: 'quickjs-ng',
          pages: [
            ['docs/runtimes/quickjs-ng-build.md', 'runtimes/quickjs-ng-build.html', 'Build and deploy'],
            ['docs/runtimes/quickjs-ng-wrapper.md', 'runtimes/quickjs-ng-wrapper.html', 'Compat header'],
          ],
        },
        {
          sub: 'Bun · Node · Deno',
          pages: [
            ['docs/runtimes/bun-node-deno-build.md', 'runtimes/bun-node-deno-build.html', 'Build and deploy'],
            ['docs/runtimes/bun-node-deno-wrapper.md', 'runtimes/bun-node-deno-wrapper.html', 'Adapter'],
          ],
        },
        {
          sub: 'SpiderMonkey',
          pages: [
            ['docs/runtimes/spidermonkey-build.md', 'runtimes/spidermonkey-build.html', 'Build and deploy'],
            ['docs/runtimes/spidermonkey-wrapper.md', 'runtimes/spidermonkey-wrapper.html', 'Wrapper'],
          ],
        },
        {
          sub: 'V8',
          pages: [
            ['docs/runtimes/v8-build.md', 'runtimes/v8-build.html', 'Build and deploy'],
            ['docs/runtimes/v8-wrapper.md', 'runtimes/v8-wrapper.html', 'Wrapper'],
          ],
        },
        {
          sub: 'JavaScriptCore',
          pages: [
            ['docs/runtimes/jsc-build.md', 'runtimes/jsc-build.html', 'Build and deploy'],
            ['docs/runtimes/jsc-wrapper.md', 'runtimes/jsc-wrapper.html', 'Wrapper'],
          ],
        },
      ],
    },
    {
      group: 'Platforms',
      pages: [
        ['docs/linux-stack.md', 'linux-stack.html', 'Linux stack'],
        ['docs/script-runners.md', 'script-runners.html', 'Script runners'],
        ['docs/pi-stack.md', 'pi-stack.html', 'Raspberry Pi stack'],
        ['docs/termux-stack.md', 'termux-stack.html', 'Termux stack'],
        ['docs/emscripten.md', 'emscripten.html', 'Emscripten'],
      ],
    },
    {
      group: 'Project',
      pages: [
        ['docs/landscape.md', 'landscape.html', 'Landscape'],
      ],
    },
  ],
};
