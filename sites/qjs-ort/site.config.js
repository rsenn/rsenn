/**
 * Site definition for qjs-ort -> https://rsenn.github.io/qjs-ort/
 * See tools/site/README.md for every option.
 */
export default {
  repo: 'rsenn/qjs-ort',
  branch: 'main',
  name: 'qjs-ort',
  family: 'qjs',            // sites with the same family get a switcher menu in the header
  mark: '∿',
  tagline: 'ONNX Runtime for QuickJS',
  description: 'Run ONNX neural network models from QuickJS scripts: Tensor and Session on the ONNX Runtime C API, plus a lab to find, download, run and trace models and to manage your own.',
  license: 'MIT',
  search: false,               // 6 doc pages

  // examples/: the GRU loop (with its 5 KB model) and the u2netp cut-out
  examples: {},
  // the playground page is the project's own file; it talks to a server over a WebSocket
  files: [{ src: 'lab/playground/play.html', out: 'play.html', optional: true }],
  siteLinks: ['play.html'],

  // art: {
  //   logo: 'art/logo.svg',
  //   decor: 'art/decor.svg',
  //   wallpaper: { svg: 'art/wallpaper.svg', script: 'art/wallpaper.js', pages: 'all', opacity: 0.35 },
  //   font: { sheet: 'art/dotmatrix.svg', cols: 16, rows: 6, first: 32, upper: true },
  // },

  topnav: [
    ['Guide', 'guide.html'],
    ['Lab', 'docs/lab.html'],
    ['API', 'docs/ort.html'],
    ['Playground', 'play.html'],
    ['Examples', 'examples.html'],
  ],

  // CLAUDE.md, TODO.md and BUGS are working documents, not docs.
  nav: [
    {
      group: 'Start here',
      pages: [
        ['README.md', 'getting-started.html', 'Getting started'],
        ['doc/GUIDE.md', 'guide.html', 'Guide for newcomers'],
      ],
    },
    {
      group: 'Tools',
      pages: [
        ['doc/lab.md', 'docs/lab.html', 'Lab and ort-shell'],
        ['doc/playground.md', 'docs/playground.html', 'The playground'],
      ],
    },
    {
      group: 'Reference',
      pages: [['doc/native/ort.md', 'docs/ort.html', 'Tensor and Session API']],
    },
    {
      group: 'Your own models',
      pages: [
        ['doc/nn.md', 'docs/nn.html', 'Train in PyTorch, run in JS'],
        ['doc/AM-DNN-CASES.md', 'docs/cases.html', 'Music and audio use cases'],
      ],
    },
  ],
};
