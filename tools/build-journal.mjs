#!/usr/bin/env node
// The Standard Journal — builds /journal from the Markdown posts in journal/posts.
//
//   node tools/build-journal.mjs            build into this folder (runs in the Docker build)
//   node tools/build-journal.mjs --check    only check the posts, write nothing
//
// A post is one .md file: front matter between --- lines, then the article in Markdown.
// See journal/README.md for the fields. No packages needed.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const POSTS = join(ROOT, 'journal', 'posts');
const OUT = join(ROOT, 'journal');
const SITE = 'https://reformathletics.net';
const CHECK_ONLY = process.argv.includes('--check');
const CSS_V = '20261129j';

const CTAS = {
  consult: { h: 'Want a plan built around your actual week?', p: 'Book a free consultation. It is a real conversation about your goals, your schedule and your season of life, not a sales pitch.', btn: 'Book a Free Consult', href: 'https://book.reformathletics.net/priss/free-consultation' },
  roadmap: { h: 'Get your free 90-Day Roadmap.', p: 'Answer a few questions and get a personalized 90-day plan for your training, nutrition and schedule.', btn: 'Build My Roadmap', href: '/roadmap/' },
  reset: { h: 'Start the free 7-Day Standards Reset.', p: 'Seven days of small standards built for busy weeks, with a minimum version for your hardest days.', btn: 'Start the Reset', href: '/reset' },
};
const TYPES = {
  episode: { label: 'Episode', plural: 'Episodes', path: 'episodes' },
  'quick-note': { label: 'Quick Note', plural: 'Quick Notes', path: 'quick-notes' },
};

// ---------- small helpers ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const isoDuration = (s) => /^PT(\d+H)?(\d+M)?(\d+S)?$/.test(s);

// ---------- front matter ----------
function parsePost(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!m) throw new Error('missing front matter (--- at the top and after the fields)');
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const kv = /^([a-zA-Z_]+):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`can't read front matter line: ${line}`);
    meta[kv[1]] = kv[2].trim().replace(/^["'](.*)["']$/, '$1');
  }
  meta.slug = meta.slug || basename(file, '.md');
  meta.related = (meta.related || '').split(',').map((s) => s.trim()).filter(Boolean);
  meta.body = m[2].trim();
  return meta;
}

function validate(p) {
  const errs = [];
  for (const k of ['title', 'description', 'type', 'date']) if (!p[k]) errs.push(`${k} is required`);
  if (p.type && !TYPES[p.type]) errs.push(`type must be "episode" or "quick-note"`);
  if (p.date && !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) errs.push('date must look like 2026-11-29');
  if (p.updated && !/^\d{4}-\d{2}-\d{2}$/.test(p.updated)) errs.push('updated must look like 2026-11-29');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) errs.push('slug must be lowercase words joined by hyphens');
  if (p.description && p.description.length > 170) errs.push(`description is ${p.description.length} characters; keep it under 160`);
  if (p.title && p.title.length > 75) errs.push(`title is ${p.title.length} characters; keep it under 70 so Google shows all of it`);
  if (p.cta && !CTAS[p.cta]) errs.push('cta must be consult, roadmap or reset');
  if (p.type === 'episode') {
    if (!p.episode || !/^\d+$/.test(p.episode)) errs.push('episode posts need episode: <number>');
    if (!p.youtube || !/^[A-Za-z0-9_-]{11}$/.test(p.youtube)) errs.push('episode posts need youtube: <11-character video id>');
    if (p.duration && !isoDuration(p.duration)) errs.push('duration must look like PT36M43S');
  }
  return errs;
}

// ---------- Markdown (the subset posts use) ----------
function inline(s) {
  let t = esc(s);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, href) => {
    const ext = /^https?:\/\//.test(href) && !href.startsWith(SITE);
    return `<a href="${href}"${ext ? ' rel="noopener" target="_blank"' : ''}>${txt}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return t;
}

/** Returns { html, toc, faq, words }. "## Questions" (or "## FAQ") turns its ### headings into FAQ schema. */
function markdown(src) {
  const lines = src.split('\n');
  const out = []; const toc = []; const faq = [];
  let para = []; let list = null; let quote = [];
  let inFaq = false; let faqQ = null; let faqA = [];
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const closeFaq = () => { if (faqQ) faq.push({ q: faqQ, a: stripTags(faqA.join(' ')).trim() }); faqQ = null; faqA = []; };
  const flushPara = () => { if (para.length) { const h = inline(para.join(' ')); out.push(`<p>${h}</p>`); if (faqQ) faqA.push(h); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); if (faqQ) faqA.push(list.items.join('. ')); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`); quote = []; } };
  const flush = () => { flushPara(); flushList(); flushQuote(); };
  for (const line of lines) {
    let m;
    if (!line.trim()) { flush(); continue; }
    if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) {
      flush();
      const level = m[1].length; const text = m[2].trim(); const id = slugify(text);
      if (level === 2) { closeFaq(); inFaq = /^(questions|faq|frequently asked questions)\b/i.test(text); toc.push({ id, text }); }
      else if (inFaq) { closeFaq(); faqQ = text; }
      out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      continue;
    }
    if ((m = /^>\s?(.*)$/.exec(line))) { flushPara(); flushList(); quote.push(m[1]); continue; }
    if ((m = /^\s*[-*]\s+(.+)$/.exec(line))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = /^\s*\d+[.)]\s+(.+)$/.exec(line))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    if (/^<[a-z]/i.test(line.trim())) { flush(); out.push(line); continue; } // raw HTML line
    if (list) { list.items[list.items.length - 1] += ` ${line.trim()}`; continue; }
    para.push(line.trim());
  }
  flush(); closeFaq();
  const words = stripTags(out.join(' ')).split(/\s+/).filter(Boolean).length;
  return { html: out.join('\n'), toc, faq, words };
}

// ---------- shared page chrome ----------
const head = ({ title, description, canonical, image, type = 'website', ld = [], extra = '' }) => `<!DOCTYPE html>
<html lang="en" class="no-js">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${image}">
<meta property="og:url" content="${canonical}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Reform Athletics">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b0b0c">
<link rel="alternate" type="application/rss+xml" title="The Standard Journal" href="${SITE}/journal/feed.xml">
${extra}${ld.map((o) => `<script type="application/ld+json">${json(o)}</script>`).join('\n')}
<link rel="icon" type="image/png" href="/assets/favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/styles.css?v=${CSS_V}">
<script defer src="https://cloud.umami.is/script.js" data-website-id="6d8d4a5a-0c23-4961-a37e-c6823e80f648"></script>
</head>
<body>
<div class="banner">Now booking clients across Spring Hill &amp; Middle Tennessee. <a href="https://book.reformathletics.net/priss">Book a free consult</a></div>
<header class="site">
  <div class="nav">
    <a class="logo" href="/" aria-label="Reform Athletics home"><img src="/assets/ra-logo.png" alt="Reform Athletics"></a>
    <input type="checkbox" id="menu-check" aria-hidden="true">
    <label class="menu-toggle" for="menu-check" aria-label="Open menu">&#9776;</label>
    <nav class="nav-links" aria-label="Main">
      <a href="/">Home</a>
      <div class="dd">
        <a href="/training.html">Training</a>
        <div class="dd-menu">
          <a href="/concierge-training.html">Concierge (In-Home)</a>
          <a href="/private-training.html">Private (In-Gym)</a>
          <a href="/online-coaching.html">Online Coaching</a>
          <a href="/hybrid-coaching.html">Hybrid Coaching</a>
          <a href="/other-services.html">Other Services</a>
        </div>
      </div>
      <a href="/app.html">App</a>
      <a href="/journal/" class="active">Journal</a>
      <a href="/about.html">About</a>
      <a href="/contact.html">Contact</a>
      <a href="https://book.reformathletics.net/priss" class="btn-nav">Book Now</a>
    </nav>
  </div>
</header>
<main>
`;

const foot = `</main>
<section class="edit-band" id="the-edit" aria-label="Newsletter">
  <div class="wrap edit-inner">
    <div class="reveal">
      <div class="eyebrow">The Edit</div>
      <h2>Training insight, delivered with intention.</h2>
      <p>Coaching tips, nutrition guidance, and first access to new training openings — never in excess.</p>
    </div>
    <form class="edit-form reveal" method="post" action="https://n8n.crm.reformathletics.net/webhook/edit-signup">
      <input type="text" name="name" placeholder="First name" autocomplete="given-name" aria-label="First name">
      <input type="email" name="email" required placeholder="Email address" autocomplete="email" aria-label="Email address">
      <div style="position:absolute;left:-9999px" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <input type="hidden" name="t" class="form-ts" value="">
      <button type="submit">Join The Edit</button>
      <div class="fine-print">You'll confirm by email first. Unsubscribe anytime. <a href="/privacy.html">Privacy Policy</a></div>
    </form>
  </div>
</section>
<footer class="site">
  <div class="wrap">
    <div class="foot">
      <div>
        <img src="/assets/ra-logo.png" alt="Reform Athletics">
        <div>Priscilla Claude, CPT, CN</div>
        <div>Spring Hill &amp; Middle Tennessee</div>
      </div>
      <div>
        <h4>Explore</h4>
        <ul>
          <li><a href="/training.html">Training</a></li>
          <li><a href="/app.html">App</a></li>
          <li><a href="/journal/">The Standard Journal</a></li>
          <li><a href="/about.html">About</a></li>
          <li><a href="/contact.html">Contact</a></li>
          <li><a href="/other-services.html">Other services</a></li>
        </ul>
      </div>
      <div>
        <h4>Contact</h4>
        <ul>
          <li><a href="mailto:priscilla@reformathletics.net">priscilla@reformathletics.net</a></li>
          <li><a href="tel:+16159056358">615-905-6358</a></li>
        </ul>
      </div>
    </div>
    <div class="legal">
      <span>&copy; 2026 Reform Athletics. All rights reserved.</span>
      <span><a href="/privacy.html">Privacy Policy</a> &middot; <a href="/terms.html">Terms of Service</a></span>
    </div>
  </div>
</footer>
<script src="/assets/site.js?v=${CSS_V}" defer></script>
</body>
</html>
`;

const AUTHOR = {
  '@type': 'Person', '@id': `${SITE}/about.html#priscilla`, name: 'Priscilla Claude', url: `${SITE}/about.html`,
  jobTitle: 'Certified Personal Trainer and Certified Nutritionist', honorificSuffix: 'CPT, CN',
  description: 'Army officer, mom, certified personal trainer and nutritionist, founder of Reform Athletics and host of A Standard of Her Own.',
  worksFor: { '@id': `${SITE}/#business` },
  sameAs: ['https://www.instagram.com/just_authentically_p/', 'https://www.youtube.com/channel/UCLohTIJzDEsNUfYfn2q0A9w'],
};
const PUBLISHER = { '@type': 'Organization', '@id': `${SITE}/#business`, name: 'Reform Athletics', url: `${SITE}/`, logo: { '@type': 'ImageObject', url: `${SITE}/assets/ra-logo.png` } };

const postUrl = (p) => `${SITE}/journal/${p.slug}/`;
const postImage = (p) => p.image ? (p.image.startsWith('http') ? p.image : `${SITE}${p.image}`) : p.youtube ? `https://i.ytimg.com/vi/${p.youtube}/maxresdefault.jpg` : `${SITE}/assets/logo-tagline.png`;
const eyebrow = (p) => p.type === 'episode' ? `Episode ${p.episode} &middot; A Standard of Her Own` : 'Quick Note';

function card(p) {
  const img = p.youtube ? `<div class="j-thumb"><img src="https://i.ytimg.com/vi/${p.youtube}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360"><span class="j-play" aria-hidden="true"></span></div>` : '';
  return `<a class="j-card reveal${p.youtube ? '' : ' j-note'}" href="/journal/${p.slug}/">${img}<div class="j-card-body"><div class="j-kicker">${eyebrow(p)}</div><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><span class="j-meta">${fmtDate(p.date)} &middot; ${p.minutes} min read</span></div></a>`;
}

// ---------- pages ----------
function articlePage(p, all) {
  const url = postUrl(p);
  const cta = CTAS[p.cta || (p.type === 'episode' ? 'consult' : 'roadmap')];
  const related = p.related.map((s) => all.find((x) => x.slug === s)).filter(Boolean);
  for (const x of all) if (related.length < 3 && x !== p && !related.includes(x) && x.related.includes(p.slug)) related.push(x);
  for (const x of all) if (related.length < 3 && x !== p && !related.includes(x)) related.push(x);

  const ld = [];
  const article = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description,
    image: postImage(p), datePublished: p.date, dateModified: p.updated || p.date, author: AUTHOR, publisher: PUBLISHER,
    mainEntityOfPage: url, url, wordCount: p.words, isPartOf: { '@type': 'Blog', name: 'The Standard Journal', url: `${SITE}/journal/` },
    ...(p.keyword ? { keywords: p.keyword } : {}),
  };
  if (p.type === 'episode') {
    const video = {
      '@type': 'VideoObject', name: p.videoTitle || p.title, description: p.description,
      thumbnailUrl: `https://i.ytimg.com/vi/${p.youtube}/maxresdefault.jpg`, uploadDate: p.uploaded || p.date,
      embedUrl: `https://www.youtube-nocookie.com/embed/${p.youtube}`, contentUrl: `https://www.youtube.com/watch?v=${p.youtube}`,
      ...(p.duration ? { duration: p.duration } : {}),
    };
    article.video = video;
    article.about = { '@type': 'PodcastEpisode', name: p.videoTitle || p.title, episodeNumber: Number(p.episode), url: `https://www.youtube.com/watch?v=${p.youtube}`, partOfSeries: { '@type': 'PodcastSeries', name: 'A Standard of Her Own', url: 'https://www.youtube.com/channel/UCLohTIJzDEsNUfYfn2q0A9w' } };
  }
  ld.push(article);
  ld.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: 'The Standard Journal', item: `${SITE}/journal/` },
    { '@type': 'ListItem', position: 3, name: TYPES[p.type].plural, item: `${SITE}/journal/${TYPES[p.type].path}/` },
    { '@type': 'ListItem', position: 4, name: p.title, item: url },
  ] });
  if (p.faq.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });

  const video = p.type === 'episode' ? `<div class="j-video"><iframe src="https://www.youtube-nocookie.com/embed/${p.youtube}?rel=0" title="${esc(p.videoTitle || p.title)}" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
<p class="j-listen">Prefer to watch or listen? This article is based on <a href="https://www.youtube.com/watch?v=${p.youtube}" rel="noopener" target="_blank">Episode ${p.episode} of A Standard of Her Own</a>${p.duration ? ` (${p.duration.replace(/^PT/, '').replace(/H/, ' hr ').replace(/M.*$/, ' min')})` : ''}.</p>` : '';
  const toc = p.toc.length >= 4 ? `<nav class="j-toc" aria-label="In this article"><div class="j-kicker">In this article</div><ol>${p.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>` : '';
  const military = /\b(army|military|soldier|deployment)\b/i.test(p.body) ? ' Views on military life are my own personal experience and do not represent the U.S. Army or the Department of Defense.' : '';

  return head({ title: `${p.title} | The Standard Journal`, description: p.description, canonical: url, image: postImage(p), type: 'article', ld,
    extra: `<meta property="article:published_time" content="${p.date}">\n<meta property="article:author" content="${SITE}/about.html">\n` }) + `<article class="j-article">
  <header class="page-hero j-hero">
    <div class="wrap narrow">
      <nav class="j-crumbs" aria-label="Breadcrumb"><a href="/journal/">The Standard Journal</a> <span>/</span> <a href="/journal/${TYPES[p.type].path}/">${TYPES[p.type].plural}</a></nav>
      <div class="eyebrow">${eyebrow(p)}</div>
      <h1>${esc(p.title)}</h1>
      <p class="lead">${esc(p.description)}</p>
      <div class="j-byline"><img src="/assets/priscilla.webp" alt="" width="44" height="44"><div><a href="/about.html">Priscilla Claude, CPT, CN</a><span>${p.updated ? `Updated ${fmtDate(p.updated)}` : fmtDate(p.date)} &middot; ${p.minutes} min read</span></div></div>
    </div>
  </header>
  <div class="wrap narrow j-body">
    ${video}
    ${toc}
    <div class="j-prose">
${p.html}
    </div>
    <aside class="j-cta">
      <h2>${cta.h}</h2>
      <p>${cta.p}</p>
      <a class="btn btn-solid" href="${cta.href}">${cta.btn}</a>
    </aside>
    <aside class="j-author">
      <img src="/assets/priscilla.webp" alt="Priscilla Claude" width="96" height="96" loading="lazy">
      <div>
        <div class="j-kicker">Written by</div>
        <h2><a href="/about.html">Priscilla Claude, CPT, CN</a></h2>
        <p>Army officer, mom, certified personal trainer and certified nutritionist. Priscilla is the founder of Reform Athletics and host of <em>A Standard of Her Own</em>. She coaches women in Spring Hill, Franklin, Thompson's Station and Brentwood, TN, in person and in their homes, and coaches online anywhere.</p>
      </div>
    </aside>
    <p class="j-disclaimer">This article is general education, not medical advice. Check with your physician before starting a new exercise or nutrition program.${military}</p>
  </div>
</article>
${related.length ? `<section class="j-related"><div class="wrap"><div class="eyebrow">Keep reading</div><div class="j-grid">${related.map(card).join('')}</div></div></section>` : ''}
` + foot;
}

function listPage({ title, h1, lead, path, posts, active }) {
  const url = `${SITE}/journal/${path ? `${path}/` : ''}`;
  const tabs = [['', 'All'], ['episodes', 'Episodes'], ['quick-notes', 'Quick Notes']]
    .map(([p, l]) => `<a href="/journal/${p ? `${p}/` : ''}"${active === p ? ' class="on" aria-current="page"' : ''}>${l}</a>`).join('');
  const ld = [{ '@context': 'https://schema.org', '@type': path ? 'CollectionPage' : 'Blog', name: title, description: lead, url,
    publisher: PUBLISHER, author: AUTHOR,
    ...(path ? {} : { blogPost: posts.slice(0, 20).map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: postUrl(p), datePublished: p.date })) }) }];
  return head({ title, description: lead, canonical: url, image: `${SITE}/assets/logo-tagline.png`, ld }) + `<section class="page-hero center j-index-hero">
  <div class="wrap">
    <div class="eyebrow">Reform Athletics</div>
    <h1>${h1}</h1>
    <p class="lead">${lead}</p>
    <nav class="j-tabs" aria-label="Journal sections">${tabs}</nav>
  </div>
</section>
<section class="j-list">
  <div class="wrap">
    ${posts.length ? `<div class="j-grid">${posts.map(card).join('')}</div>` : '<p class="center lead" style="margin:0 auto">New posts are on the way.</p>'}
  </div>
</section>
` + foot;
}

function feed(posts) {
  const items = posts.slice(0, 30).map((p) => `<item><title>${esc(p.title)}</title><link>${postUrl(p)}</link><guid>${postUrl(p)}</guid><pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate><description>${esc(p.description)}</description><category>${TYPES[p.type].label}</category></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>The Standard Journal — Reform Athletics</title>
<link>${SITE}/journal/</link>
<atom:link href="${SITE}/journal/feed.xml" rel="self" type="application/rss+xml"/>
<description>Training, nutrition and discipline for busy women 30+, from Priscilla Claude, CPT, CN.</description>
<language>en-us</language>
${items}
</channel></rss>
`;
}

function sitemap(posts) {
  const file = join(ROOT, 'sitemap.xml');
  const base = readFileSync(file, 'utf8').replace(/\s*<url><loc>https:\/\/reformathletics\.net\/journal\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '');
  const today = posts.reduce((a, p) => ((p.updated || p.date) > a ? (p.updated || p.date) : a), '2026-11-29');
  const add = [
    `  <url><loc>${SITE}/journal/</loc><lastmod>${today}</lastmod><priority>0.8</priority></url>`,
    `  <url><loc>${SITE}/journal/episodes/</loc><lastmod>${today}</lastmod><priority>0.6</priority></url>`,
    `  <url><loc>${SITE}/journal/quick-notes/</loc><lastmod>${today}</lastmod><priority>0.6</priority></url>`,
    ...posts.map((p) => `  <url><loc>${postUrl(p)}</loc><lastmod>${p.updated || p.date}</lastmod><priority>0.7</priority></url>`),
  ].join('\n');
  return base.replace('</urlset>', `${add}\n</urlset>`);
}

// ---------- run ----------
const files = existsSync(POSTS) ? readdirSync(POSTS).filter((f) => f.endsWith('.md') && !f.startsWith('_')) : [];
const posts = []; let failed = false;
const today = new Date().toISOString().slice(0, 10);
for (const f of files) {
  try {
    const p = parsePost(join(POSTS, f));
    const errs = validate(p);
    if (errs.length) { failed = true; console.error(`✗ ${f}\n  - ${errs.join('\n  - ')}`); continue; }
    if (p.draft === 'true') { console.log(`· ${f} is a draft, skipped`); continue; }
    if (p.date > today && !CHECK_ONLY) { console.log(`· ${f} is scheduled for ${p.date}, skipped for now`); continue; }
    Object.assign(p, markdown(p.body));
    p.minutes = Math.max(1, Math.round(p.words / 230));
    posts.push(p);
  } catch (e) { failed = true; console.error(`✗ ${f}: ${e.message}`); }
}
const slugs = new Set();
for (const p of posts) { if (slugs.has(p.slug)) { failed = true; console.error(`✗ two posts use the slug "${p.slug}"`); } slugs.add(p.slug); }
for (const p of posts) for (const r of p.related) if (!slugs.has(r)) console.warn(`! ${p.slug}: related post "${r}" isn't published yet (skipped)`);
if (failed) { console.error('Journal not built: fix the posts above.'); process.exit(1); }
posts.sort((a, b) => (b.date.localeCompare(a.date)) || (Number(b.episode || 0) - Number(a.episode || 0)));
console.log(`✓ ${posts.length} post(s) OK`);
if (CHECK_ONLY) process.exit(0);

const write = (rel, body) => { const f = join(OUT, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body); };
// Clear old generated folders (everything in journal/ except posts and the README).
for (const d of readdirSync(OUT)) if (!['posts', 'README.md'].includes(d)) rmSync(join(OUT, d), { recursive: true, force: true });
for (const p of posts) write(`${p.slug}/index.html`, articlePage(p, posts));
write('index.html', listPage({ title: 'The Standard Journal | Fitness for Busy Women 30+ | Reform Athletics', h1: 'The Standard Journal', lead: 'Training, nutrition and discipline for the woman with a full calendar. Every episode of A Standard of Her Own, plus quick, practical answers to the questions I hear most.', path: '', posts, active: '' }));
write('episodes/index.html', listPage({ title: 'A Standard of Her Own Episodes | The Standard Journal', h1: 'Episodes', lead: 'Every episode of A Standard of Her Own, written up so you can read it, save it and come back to it.', path: 'episodes', posts: posts.filter((p) => p.type === 'episode'), active: 'episodes' }));
write('quick-notes/index.html', listPage({ title: 'Quick Notes: Fast Fitness Answers for Busy Women | The Standard Journal', h1: 'Quick Notes', lead: 'Short, practical answers to the questions busy women ask me most about training, food and time.', path: 'quick-notes', posts: posts.filter((p) => p.type === 'quick-note'), active: 'quick-notes' }));
write('feed.xml', feed(posts));
writeFileSync(join(ROOT, 'sitemap.xml'), sitemap(posts));
console.log(`✓ built /journal (${posts.length} posts) and updated sitemap.xml`);
