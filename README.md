# GD Explorer: four curated collections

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

A chronological collection of 6,847 music selections from 1,044 broadcasts of
David Gans’s Grateful Dead Hour, January 1, 2007 through December 28, 2026.
Source: [published program logs](https://gdhour-app.azurewebsites.net/).
Repeated selections are retained so the collection reflects broadcast order,
not popularity or concert chronology.

- Desktop timeline: move through broadcasts, replay the visual reveal, or select
  an episode. Charts can show all revealed selections, the current broadcast year
  to date, or the entire current episode.
- Explorer: opens on an episode playlist with linked Broadcast year and
  Episode pickers. Explore collection opens search, filters and charts;
  playlists and filtered results support playback of matched recordings.
- 5,194 of 6,847 selections (75.9%) have matched Relisten recording metadata;
  1,501 have no match and 152 are classified as non-concert recordings. Unmatched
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

## Morning Crew

An observed collection of Grateful Dead recommendations shared by selected
public Bluesky accounts. Morning Crew is the project's informal description,
not an official group or an endorsement by participants.

- Explorer opens on the Daily Playlist, ordered by recommendation time in
  Eastern Time. Choose another day, play matched tracks, or Explore collection
  to search the full collection by song, performance year, concert, venue,
  artist or recommendation day.
- The dashboard slider navigates recommendation days; charts drill into
  matching recommendations. Whole-concert recommendations have a separate view.
- One vote per distinct account identity per performance/sequence or concert.
  Repeated shares retain provenance without inflating votes. Unmatched
  recommendations remain browsable without claiming playable recordings.

The 2026 observation window is closed through December 31 in Eastern Time.
The collection reflects the observed subset of the selected public feeds;
closed-window traversal does not guarantee that every post was discoverable.

## Explore and listen

- `/` — choose Countdown or Explorer (no automatic device redirects).
- `/countdown/` — interactive countdowns, chronological broadcast timelines and Morning Crew recommendation days.
- `/explore/` — mobile-friendly playlists, search, filters, charts and recording selection.

### Shared responsive UI (December 31, 2026)

Fan Favorites opens on ranked search results with Filters and Charts closed.
GD Hour and John Mayer Listening Party open on episode playlists; Morning Crew
opens on its Daily Playlist. Use Explore collection from a playlist for
collection-wide search; return to the playlist without having to search for
the episode or day again.

- In collection exploration, Search remains visible beneath the Filters and
  Charts controls. Filter and chart panels are independent; closing a panel
  does not clear active filters. Filter chips and Clear remain available.
- At viewport widths of 55rem (normally 880 CSS pixels) or more, the header
  and results share a compact 48rem width when both tools are closed. Opening
  either expands the workspace into two columns: tools on the left, results
  on the right. If both are open, Filters are above Charts on the left.
  The collection picker aligns to the right edge of the active workspace.
- On narrower screens, filters, charts and results stack vertically using
  touch-friendly controls. The two-column breakpoint is unchanged.
- Dashboard Replay and replay speed are hidden on widths up to 899px and
  short touch viewports (up to 639px high). Desktop replay remains available.
  Selecting a bar in any dashboard chart, including the year chart, focuses
  the refreshed results and scrolls them into view when necessary.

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

The GitHub Actions Pages workflow assembles both committed branches on a push
to either one: [production (main)](https://countdowndashboards.github.io/gdexplorer/)
and [staging](https://countdowndashboards.github.io/gdexplorer/staging/).
Staging is for integration and acceptance; merge into main only after approval.
The staging deployment inserts a STAGING banner and noindex/nofollow metadata
into the generated pages. Staging remains publicly accessible.

Only static runtime files are published. Raw API caches, acquisition scripts,
review inputs and historical snapshots remain local. The user handles commits,
pushes, merges and deployments.


## John Mayer Listening Party

29 reconstructed original episodes, 331 selections, 294 matched
recordings (88.8% as of December 31, 2026). Based on supplied episode lists and community playlist metadata, not official
broadcast logs. Replay airings in navigation do not duplicate the original episode selections;
host and guest-host credits are provisional,
not an assertion of who curated each selection. Concert recordings are not the
original radio broadcast audio. Conflicting or unknown performance dates are withheld from
playback or performance-year charts where appropriate; all selections remain visible.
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
current position; selecting a chart opens the cumulative matching view.
Explorer starts with the episode playlist and an Episode picker, including
replay airings where documented. Explore collection provides search, an Episode
filter, Host and Artist filters, performance-year, song, venue and concert
filters. Credits and optional commentary appear with the relevant playlist
or expanded selection.

The earlier preview directories and reconciliation outputs are historical
evidence, not the current site. Local data preparation, targeted UI regression
tests and acceptance procedures are documented in the relisten workspace's
`tools/docs/operations.md`. The current UI is always the `gdexplorer/` checkout.
Do not deploy automatically.

### Episode navigation in Explorer

Inside an episode, use **Prev**, **Next** or the Episode picker to navigate.
GD Hour also provides a linked broadcast-year picker; the Listening Party
uses the episode picker without a separate broadcast-year picker. Use
**Explore collection** to search across episodes, then **‹ Playlist** to return
to the selected episode. Use **Play tracks** to play matched selections in
playlist order.

### Selection numbering

GD Hour and Listening Party Explorer results and the player use compact
episode/track labels such as `E1633·T1` and `E7·T8`. Hovering over a result
label shows the full description (for example, Episode 1633, Track 1).
Within an episode playlist, only the track number is shown. Internal IDs
and sequence values are unchanged. Fan Favorites retains popularity ranks;
Morning Crew uses recommendation times and curator votes where appropriate.

Weekly GD Hour builds preserve the other published collections and their playback data.

## Shared song identities and concert artwork

A shared song catalog groups reviewed title spellings, abbreviations and guest
annotations across collections for search, charts and discovery. Original
broadcast titles, individual performances and recording identities are
retained. GD Hour now has 5,194 matched selections.

Explorer's song and artist pickers list playable choices; unmatched historical
selections remain browsable. The player supports Float/Dock, drag, resize and
optional autoplay. Expanded selection details show the broadcast and Explore
actions alongside a concert poster when available, with small attribution
and a source link below the image. Guest credit is visible in the collapsed card.

Concert artwork is optional and shared across all four collections, linked to DeadLists. Countdown avoids image
requests for intermediate rapid slider positions and keeps the poster slot
fixed. Explorer loads artwork only when expanded and uses full-width details
when no usable poster exists.
