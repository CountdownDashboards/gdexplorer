# GD Explorer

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

## Grateful Dead Hour — 2020–2026

A chronological collection of 2,403 music selections from 364 broadcasts of
David Gans’s Grateful Dead Hour, January 6, 2020 through December 21, 2026.
Source: [published program logs](https://gdhour-app.azurewebsites.net/).
Repeated selections are retained so the collection reflects broadcast order,
not popularity or concert chronology.

- Desktop timeline: move through broadcasts, replay the visual reveal, or select
  an episode. Charts can show all revealed selections, the current broadcast year
  to date, or the entire current episode.
- Explorer: browse episodes, songs and artists; filter by broadcast year,
  performance year, venue or concert. Play matched recordings in episode or
  filtered-result order, with optional autoplay in the Explorer.
- 1,881 of 2,403 selections (78.3%) have matched Relisten recording metadata;
  466 have no match and 56 are classified as non-concert recordings. Unmatched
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

561 entries have matched recording metadata from the Relisten v4 catalog. Choose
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
