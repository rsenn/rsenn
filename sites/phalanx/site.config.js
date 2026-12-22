/**
 * Site definition for phalanx -> https://rsenn.github.io/phalanx/
 * See tools/site/README.md for every option.
 */
export default {
  repo: 'rsenn/phalanx',
  branch: 'main',
  name: 'phalanx',
  mark: '$_',
  tagline: 'Local AI coding harness: one tool loop, shared by human and model.',
  description: 'Phalanx runs AI coding agents locally against your repo: a shared tool surface, per-command approval gates, failover and a persistent session store.',
  license: 'MIT',
  search: false,               // true once there are more than ~15 doc pages

  // examples: {},             // generate examples.html from the checkout's examples/
  // pages: [{ out: 'play.html', body: 'play.html', title: 'Playground', cls: 'play' }],
  files: ['subagents', 'network', 'gateway', 'models'].map((n) => ({ site: `shots/${n}.png`, out: `assets/shots/${n}.png` })),
  // siteLinks: ['play.html'], // markdown links to these stay on the site

  // art: {
  //   logo: 'art/logo.svg',
  //   decor: 'art/decor.svg',
  //   wallpaper: { svg: 'art/wallpaper.svg', script: 'art/wallpaper.js', pages: 'all', opacity: 0.35 },
  //   font: { sheet: 'art/dotmatrix.svg', cols: 16, rows: 6, first: 32, upper: true },
  // },

  topnav: [
    ['Overview', 'overview.html'],
    ['Commands', 'docs/commands.html'],
    ['Blog', 'blog/agnes-redesign.html'],
  ],

  nav: [
    {
      group: 'Start here',
      pages: [
        ['index.md', 'overview.html', 'Overview'],
        ['architecture.md', 'architecture.html', 'Architecture'],
      ],
    },
    {
      group: 'Reference',
      pages: [
        ['docs/commands.md', 'docs/commands.html', 'Slash commands'],
      ],
    },
    {
      group: 'Blog',
      pages: [
        ['blog/agnes-redesign.md', 'blog/agnes-redesign.html', 'When the harness becomes the engineer'],
      ],
    },
  ],
};
