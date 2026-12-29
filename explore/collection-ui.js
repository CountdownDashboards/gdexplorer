'use strict';

// Explorer-only collection presentation preferences. Keep this file separate
// from the generated collection catalog so rebuilding data cannot reset them.
// An omitted setting inherits the default for that collection kind.
const GDExplorerUI = Object.freeze({
  'mayer-2026': {
    cardPivots: ['song', 'date', 'year', 'venue', 'artist']
  },
  'morning-crew': {
    chartsByScope: { day: false }
  }
});
