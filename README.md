# GD Explorer

An independent fan project for exploring curated collections of Grateful Dead live performances.

## Fan Favorites — Most Popular Performances

587 selected Grateful Dead performances ranked by fan votes from
[HeadyVersion](https://headyversion.com/). Playback powered by
[Relisten](https://relisten.net/).

The initial collection contains a sample of performances, not a definitive ranking
of the band's songs or complete performance history. Rankings use captured fan vote
totals for individual performances across the sample; version rank is the original
ranking within each song. Chart counts reflect the selected performances, not the
total number of times a song was played or a venue visited.

## Explore and listen

- `/` — choose Countdown or Explorer (no automatic device redirects).
- `/countdown/` — interactive countdown from #587 to #1, replay the reveal, and explore charts by song, year, concert and venue.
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
ZIPs and the Cornell experiment. The shared collection model allows new curated
collections with different ordering methods to be added later.
