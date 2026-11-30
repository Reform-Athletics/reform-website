# The Standard Journal

The blog at reformathletics.net/journal. Every post is one Markdown file in `journal/posts/`. The Docker build runs `tools/build-journal.mjs`, which turns the posts into pages and adds them to the sitemap, the RSS feed (`/journal/feed.xml`) and the Journal home, Episodes and Quick Notes pages. **Adding one file and merging it publishes the post.**

## A post file

File name = the web address: `journal/posts/how-busy-women-make-time-to-work-out.md` → `/journal/how-busy-women-make-time-to-work-out/`.

```
---
title: How Busy Women Make Time to Work Out: Book Training First
description: One or two sentences for Google, under 160 characters.
type: episode                # or quick-note
date: 2026-11-30             # publish date; a future date waits until the next deploy after that day
keyword: how busy women make time to work out   # the search it targets (one per post, never reused)
cta: consult                 # consult | roadmap | reset (default: consult for episodes, roadmap for quick notes)
related: is-working-out-3-days-a-week-enough    # other post file names, comma separated
# episode posts only:
episode: 9
youtube: _5dP5HUrBSA         # the 11-character YouTube video id
duration: PT36M43S
uploaded: 2026-11-20         # YouTube upload date
videoTitle: The exact YouTube title
# optional: draft: true (skipped), updated: 2026-12-15, image: /assets/some.webp
---

Article in Markdown: ## and ### headings, paragraphs, - and 1. lists, **bold**, *italic*, [links](/journal/...), > pull quotes.
```

A `## Questions` section turns each `### question` under it into FAQ structured data for Google.

## House rules

- **Episodes:** 1,200–1,800 words built from the episode's teleprompter script, written as an article (not a transcript), in Priscilla's first-person voice. Keep "How I'd Coach Her", the rep for the week and the Q&A.
- **Quick Notes:** 450–800 words answering one search question. Answer it in the first two sentences, then go deeper. Link to the related episode.
- **Every post:** one target search phrase, the phrase in the title and first paragraph, at least one link to another Journal post, quiet-luxury tone, no hype, no prices, no exercises prescribed for medical conditions, one call to action. Some posts should target local searches (Spring Hill, Franklin, Thompson's Station, Brentwood, TN).
- Military references get the Army/DoD disclaimer automatically; every post gets the "not medical advice" line.

## Preview locally

`node tools/build-journal.mjs` builds into this folder (the output is git-ignored). `node tools/build-journal.mjs --check` only checks the posts. Don't commit the changed `sitemap.xml`; the build updates it on deploy.
