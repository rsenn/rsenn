/**
 * Site definition for qjs-sound -> https://rsenn.github.io/qjs-sound/
 * See tools/site/README.md for every option.
 */
export default {
  repo: 'rsenn/qjs-sound',
  branch: 'main',
  name: 'qjs-sound',
  family: 'qjs',            // sites with the same family get a switcher menu in the header
  mark: '🎘',
  tagline: 'Web Audio and audio libraries for QuickJS',
  description: 'LabSound as a Web Audio compatible AudioContext and OfflineAudioContext, plus STK, SndObj, PortAudio, PortMidi, libsndfile, libsamplerate, SoundTouch, Rubber Band and aubio as loadable QuickJS modules.',
  license: 'MIT',
  search: true,                // member-table rows and headings of the API docs

  // examples/ holds hand-run scripts that need a sound card or MIDI device
  examples: {},
  // pages: [{ out: 'play.html', body: 'play.html', title: 'Playground', cls: 'play' }],
  // files: [{ src: 'build/wasm/app.wasm', out: 'assets/app.wasm', optional: true }],
  // siteLinks: ['play.html'], // markdown links to these stay on the site

  art: { logo: 'art/logo.svg' },
  // art: {
  //   logo: 'art/logo.svg',
  //   decor: 'art/decor.svg',
  //   wallpaper: { svg: 'art/wallpaper.svg', script: 'art/wallpaper.js', pages: 'all', opacity: 0.35 },
  //   font: { sheet: 'art/dotmatrix.svg', cols: 16, rows: 6, first: 32, upper: true },
  // },

  topnav: [
    ['Get started', 'getting-started.html'],
    ['Reference', 'docs/stk.html'],
    ['Examples', 'examples.html'],
  ],

  // CLAUDE.md, TODO.md and the js-utils-helpers-* notes are working documents, not docs.
  // LabSound has no page of its own yet: it follows the Web Audio API.
  nav: [
    {
      group: 'Start here',
      pages: [
        ['README.md', 'getting-started.html', 'Getting started'],
        ['doc/api-interoperability.md', 'docs/interoperability.html', 'Other bindings compared'],
      ],
    },
    {
      group: 'Synthesis and analysis',
      pages: [
        ['doc/native/stk-io.md', 'docs/stk.html', 'STK'],
        ['doc/native/sndobj.md', 'docs/sndobj.html', 'SndObj'],
        ['doc/native/aubio.md', 'docs/aubio.html', 'aubio'],
      ],
    },
    {
      group: 'Files and devices',
      pages: [
        ['doc/native/sndfile.md', 'docs/sndfile.html', 'libsndfile'],
        ['doc/native/portaudio.md', 'docs/portaudio.html', 'PortAudio'],
        ['doc/native/portmidi.md', 'docs/portmidi.html', 'PortMidi'],
      ],
    },
    {
      group: 'Time and pitch',
      pages: [
        ['doc/native/samplerate.md', 'docs/samplerate.html', 'libsamplerate'],
        ['doc/native/soundtouch.md', 'docs/soundtouch.html', 'SoundTouch'],
        ['doc/native/rubberband.md', 'docs/rubberband.html', 'Rubber Band'],
      ],
    },
  ],
};
