# GD Explorer — three curated collections

An independent fan project for exploring curated collections of Grateful Dead and related music.

## Fan Favorites — Most Popular Performances

587 selected Grateful Dead performances ranked by fan votes from
[HeadyVersion](https://headyversion.com/). Playback powered by
[Relisten](https://relisten.net/).

The initial collection contains a sample of performances, not a definitive ranking
of the band's songs or complete performance history. Rankings use captured fan vote
totals for individual performances across the sample; version rank is the original
ranking within each song. Chart counts reflect the selected performances, not the
total number of times a song was played or a venue visited.

## Grateful Dead Hour — 2007–2026

A chronological collection of 6,840 music selections from 1,043 broadcasts of
David Gans’s Grateful Dead Hour, January 1, 2007 through December 21, 2026.
Source: [published program logs](https://gdhour-app.azurewebsites.net/).
Repeated selections are retained so the collection reflects broadcast order,
not popularity or concert chronology.

- Desktop timeline: move through broadcasts, replay the visual reveal, or select
  an episode. Charts can show all revealed selections, the current broadcast year
  to date, or the entire current episode.
- Explorer: browse episodes, songs and artists; filter by broadcast year,
  performance year, venue or concert. Play matched recordings in episode or
  filtered-result order, with optional autoplay in the Explorer.
- 5,041 of 6,840 selections (73.7%) have matched Relisten recording metadata;
  1,648 have no match and 151 are classified as non-concert recordings. Unmatched
  selections remain visible. Performance dates can differ from broadcast dates.
  When a performance date is unknown, the original program-log release or other
  recording credit is displayed instead of empty concert fields. This preserves
  studio, commercial live release and unreleased source information without
  inferring a concert date or claiming an unavailable stream.

The audio represents matched live performances, not the exact radio broadcasts
or necessarily the same recording, mix or edit used on air. Commercial-release
selections may be linked to their underlying concert performances. Matches are
metadata-based and have not all been individually verified by listening.

This independent experiment is not affiliated with the Grateful Dead Hour,
David Gans, HeadyVersion or Relisten.

## Explore and listen

- `/` — choose Countdown or Explorer (no automatic device redirects).
- `/countdown/` — interactive countdown from #587 to #1, or choose the chronological Grateful Dead Hour timeline.
- `/explore/` — mobile-friendly search, filtering, sorting and recording selection.

561 Fan Favorites entries have matched recording metadata from the Relisten v4 catalog. Choose
from available recording sources, including soundboards, audience recordings and
matrices where available. Playback depends on the underlying stream's availability.
The remaining performances are browsable without a playback button.

No affiliation with HeadyVersion, Relisten or the Grateful Dead is implied.
No audio files are hosted by this project.

## Run locally

From the directory containing this README:

    python3 -m http.server 8000

Open http://localhost:8000/.

## GitHub Pages

Publish the static files from the main branch root. No custom workflow or build
step is necessary. In the repository, choose Settings → Pages → Deploy from a
branch → main → / (root).

The release archive excludes the raw API cache, acquisition scripts, historical
ZIPs and the Cornell experiment. The shared collection model supports both ranked and chronological collections.


## John Mayer Listening Party

29 reconstructed original episodes, 330 candidate selections, 288 matched
recordings (87.3%). Based on supplied episode lists and community playlist metadata, not official
broadcast logs. Reruns excluded; host and guest-host credits are provisional,
not an assertion of who curated each selection. Concert recordings are not the
original radio broadcast audio. Five conflicting dates are withheld from
playback and performance-year charts; all 330 selections remain visible.
Unassigned Spotify evidence is not promoted to the collection.

Open the current local app from the relisten project root:
```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory gdexplorer
```

- http://localhost:8000/
- http://localhost:8000/countdown/?collection=mayer-2026
- http://localhost:8000/explore/?collection=mayer-2026

The dashboard uses chronological chart scopes, episode navigation, and episode
autoplay when the Episode scope is selected (the Listening Party default).
Episode scope expands the playlist across both middle-column panels, hides the
redundant song-frequency chart, and shows only recording exceptions. In the
Listening Party, the remaining charts count selections cumulatively through the
current position; selecting a chart opens the cumulative matching view. Explorer has the usual Songs and
Artists views, and the Episodes view has a Host picker (counts are episodes).
The additional Host filter in Songs and Artists counts selections. Credits are
visible in episode cards and details. The Fan Favorites and GD Hour collections
remain available in the collection selector.

To regenerate **preview data** after changes to the reconciled candidate:
```sh
python3 tools/mayer/reconcile.py
python3 scripts/build_mayer_preview.py
```

Local UI regression tests (macOS JavaScriptCore; mock DOM/audio, no network):
```sh
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc
"$JSC" tests/mayer-preview.test.js
"$JSC" tests/mayer-explore.test.js
```

The earlier preview directories are historical snapshots; the current site is
the gdexplorer checkout. Do not deploy automatically.

### Episode navigation in Explorer

Inside an episode, use **Prev** and **Next** to move through original episodes in
chronological order. **All episodes** returns to the episode list, restoring its
previous filters. Moving between episodes does not start or interrupt playback;
use **Play tracks** to listen to the selected episode.

### Selection numbering

Explorer song and artist results and the player use episode.selection or
broadcast.selection labels (e.g. `7.8` and `1633.1`). Within an episode, the
track number alone is shown. Internal IDs and sequence values are unchanged.
Fan Favorites retains its popularity ranks.

Weekly GD Hour builds preserve the other published collections and their playback data.

## Shared song identities and concert artwork

A shared song catalog groups reviewed title spellings, abbreviations and guest
annotations across collections for search, charts and discovery. Original
broadcast titles, individual performances and recording identities are
retained. GD Hour now has 377 playable song choices and 5,041 matched selections.

Explorer's song and artist pickers list playable choices; unmatched historical
selections remain browsable. The player supports Float/Dock, drag, resize and
optional autoplay. Expanded selection details show the broadcast and Explore
actions alongside a concert poster when available, with small attribution
and a source link below the image. Guest credit is visible in the collapsed card.

Concert artwork is optional: 184 approved concert references are available
across the three collections, linked to DeadLists. Countdown avoids image
requests for intermediate rapid slider positions and keeps the poster slot
fixed. Explorer loads artwork only when expanded and uses full-width details
when no usable poster exists.
