import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { assertMathCoverage, escapeHtml, renderDisplay, renderRich } from "./math.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "site/data");
const dist = path.join(root, "dist");

const TONE_MAPS = {
  severity: { Blocking: "danger", Important: "warning" },
  rating: { Solid: "success", Weak: "warning", Missing: "danger" },
};
const TONES = new Set(["success", "warning", "danger"]);
const SPEAKERS = new Set(["Greg", "chatbot", "review"]);
const SORT_KINDS = new Set(["severity", "alpha", "number"]);
const LISTS = ["links", "strengths", "gaps", "claims", "steps", "quotes"];

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Could not read ${path.relative(root, file)}: ${error.message}`);
  }
}

function requireString(obj, key, where) {
  if (typeof obj[key] !== "string" || !obj[key].trim()) fail(`${where} is missing a ${key}`);
  return obj[key];
}

function optValue(option) {
  return typeof option === "string" ? option : option.value;
}

function optLabel(option) {
  return typeof option === "string" ? option : option.label || option.value;
}

function columnClass(label) {
  if (["", "Link", "Gaps", "Rank", "ID", "Cross-links", "Breaks link"].includes(label)) return "col-id";
  if (["Rating", "Severity", "Type", "Category", "Source", "Tone"].includes(label)) return "col-badge";
  if (label === "Where" || label === "Tags") return "col-where";
  return "col-wide";
}

function itemIds(tracker) {
  const ids = new Set();
  for (const key of LISTS) {
    for (const item of tracker[key] || []) ids.add(item.id);
  }
  return ids;
}

function narrativeQuoteIds(tracker) {
  const ids = new Set();
  for (const section of tracker.sections) {
    for (const block of section.blocks || []) {
      if (block.type === "quoteRef") ids.add(block.id);
    }
  }
  return ids;
}

function renderMultiline(text) {
  return String(text ?? "")
    .split("\n")
    .map((line) => renderRich(line))
    .join("<br>");
}

function renderLinked(text, hrefFor) {
  const src = String(text ?? "");
  const re = /\b([A-Z]{1,3}\d+)\b/g;
  let html = "";
  let last = 0;
  for (const match of src.matchAll(re)) {
    const href = hrefFor(match[1]);
    if (!href) continue;
    html += renderMultiline(src.slice(last, match.index));
    html += `<a class="item-link" href="${escapeHtml(href)}">${escapeHtml(match[1])}</a>`;
    last = match.index + match[0].length;
  }
  html += renderMultiline(src.slice(last));
  return html;
}

function judgmentMark(item, field) {
  if (!Array.isArray(item.judgment) || !item.judgment.includes(field)) return "";
  return ` <span class="judgment" title="Assigned on this page to match the source wording. Not a label in the source.">Judgment</span>`;
}

function renderPoints(points) {
  if (!Array.isArray(points) || !points.length) return "";
  const rows = points
    .map(
      (point) =>
        `<div><dt>${escapeHtml(point.term || "")}</dt><dd>${renderRich(point.text || "")}</dd></div>`,
    )
    .join("");
  return `<dl class="points">${rows}</dl>`;
}

function renderCrossLinks(ids, hrefFor) {
  if (!Array.isArray(ids) || !ids.length) return "—";
  return ids
    .map((id) => {
      const href = hrefFor(id);
      return href
        ? `<a class="item-link" href="${escapeHtml(href)}">${escapeHtml(id)}</a>`
        : escapeHtml(id);
    })
    .join(", ");
}

function renderColumn(item, column, hrefFor) {
  const field = column.field;
  if (field === "crossLinks") return renderCrossLinks(item.crossLinks, hrefFor);
  if (field === "id") {
    const href = hrefFor(item.id);
    const label = escapeHtml(item.id);
    return href ? `<a class="item-link" href="${escapeHtml(href)}">${label}</a>` : label;
  }
  if (field === "tags") return escapeHtml((item.tags || []).join(", "));
  let raw = item[field];
  if (Array.isArray(raw)) raw = raw.join(", ");
  let html = renderLinked(raw ?? "", hrefFor);
  if (field === "text" && item.note) html += `<p class="meta">${renderLinked(item.note, hrefFor)}</p>`;
  if (field === "detail") html += renderPoints(item.points);
  const tone = column.toneMap ? (TONE_MAPS[column.toneMap] || {})[String(raw ?? "")] || "" : item[column.toneFrom] || "";
  if (tone && !TONES.has(tone)) fail(`Unknown tone "${tone}" on ${item.id}`);
  if (column.badge) {
    html = `<span class="badge${tone ? ` badge-${tone}` : ""}">${html}</span>`;
  } else if (tone) {
    html = `<span class="tone tone-${tone}">${html}</span>`;
  }
  html += judgmentMark(item, field);
  return html;
}

function countWhere(items, field, value) {
  if (value === "All") return items.length;
  return items.filter((item) => {
    const raw = item[field];
    if (Array.isArray(raw)) return raw.includes(value);
    return String(raw ?? "") === value;
  }).length;
}

function fillCaption(template, shown, total) {
  return template.split("{shown}").join(String(shown)).split("{total}").join(String(total));
}

function searchBlob(item, fields) {
  return fields
    .map((field) => {
      const value = item[field];
      if (Array.isArray(value)) return value.join(" ");
      return value == null ? "" : String(value);
    })
    .join(" ")
    .toLowerCase();
}

function renderCollection(tracker, name, hrefFor, options = {}) {
  const spec = tracker.collections[name];
  const items = tracker[name];
  const where = `${tracker.id} ${name}`;
  if (!spec) fail(`${where} has no collection settings`);
  if (!Array.isArray(items) || !items.length) fail(`${where} has no items`);
  const narrativeIds = options.narrativeIds || new Set();
  const filters = (spec.filters || [])
    .map((filter) => {
      if (filter.type === "segmented") {
        const buttons = filter.options
          .map((option) => {
            const value = optValue(option);
            const checked = value === "All" ? "true" : "false";
            const count = filter.counts ? ` <span class="count">${countWhere(items, filter.field, value)}</span>` : "";
            return `<button type="button" role="radio" aria-checked="${checked}" data-segment-field="${escapeHtml(filter.field)}" data-segment-value="${escapeHtml(value)}">${escapeHtml(optLabel(option))}${count}</button>`;
          })
          .join("");
        return `<div class="segmented" role="radiogroup" aria-label="${escapeHtml(filter.label)}">${buttons}</div>`;
      }
      const choices = filter.options
        .map((option) => `<option value="${escapeHtml(optValue(option))}">${escapeHtml(optLabel(option))}</option>`)
        .join("");
      return `<label class="field"><span>${escapeHtml(filter.label)}</span><select data-select-field="${escapeHtml(filter.field)}">${choices}</select></label>`;
    })
    .join("");

  const head = spec.columns
    .map((column) => {
      const cls = column.class || columnClass(column.label);
      return `<th scope="col" class="${cls}">${escapeHtml(column.label)}</th>`;
    })
    .join("");

  const sortFields = [...(spec.sort.default || []), ...(spec.sort.alternate || [])].map((key) => key.field);
  const filterFields = (spec.filters || []).map((filter) => filter.field);
  const rows = items
    .map((item, index) => {
      const attrs = [
        `data-index="${index}"`,
        `data-search="${escapeHtml(searchBlob(item, spec.searchFields))}"`,
      ];
      if (!narrativeIds.has(item.id) && !options.idPrefix) attrs.push(`id="${escapeHtml(item.id)}"`);
      else if (options.idPrefix) attrs.push(`id="${escapeHtml(options.idPrefix + item.id)}"`);
      const dataFields = new Set([...sortFields, ...filterFields, "order", "name", "title", "text", "severity", "rank"]);
      for (const field of dataFields) {
        let value = item[field];
        if (Array.isArray(value)) value = value.join("|");
        if (value == null) value = "";
        attrs.push(`data-${field}="${escapeHtml(String(value))}"`);
      }
      const cells = spec.columns
        .map((column) => {
          const cls = column.class || columnClass(column.label);
          return `<td data-label="${escapeHtml(column.label)}" class="${cls}">${renderColumn(item, column, hrefFor)}</td>`;
        })
        .join("");
      return `<tr ${attrs.join(" ")}>${cells}</tr>`;
    })
    .join("");

  const config = JSON.stringify({ caption: spec.caption, sort: spec.sort }).replace(/</g, "\\u003c");
  return `<div class="collection" data-collection>
<p class="caption" data-caption role="status" aria-live="polite">${escapeHtml(fillCaption(spec.caption, items.length, items.length))}</p>
<noscript><p class="noscript">Filtering, search, and sorting need JavaScript. Every item is listed below in the default order.</p></noscript>
<div class="filters" data-filters hidden>
${filters}
<label class="field field-search"><span class="visually-hidden">Search</span><input type="search" data-search placeholder="${escapeHtml(spec.searchPlaceholder)}" autocomplete="off"></label>
<label class="toggle"><input type="checkbox" data-sort-toggle> <span>${escapeHtml(spec.sort.toggleLabel)}</span></label>
</div>
<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody data-collection-body>
${rows}
<tr class="is-empty" hidden><td colspan="${spec.columns.length}">No items match these filters.</td></tr>
</tbody></table></div>
<script type="application/json" class="collection-config">${config}</script>
</div>`;
}

function renderBlock(block, tracker, hrefFor, where) {
  switch (block.type) {
    case "callout": {
      if (block.tone && !TONES.has(block.tone)) fail(`${where} callout has unknown tone`);
      const tone = block.tone ? ` callout-${block.tone}` : "";
      return `<aside class="callout${tone}"><p class="callout-lead">${renderLinked(block.lead || "", hrefFor)}</p><p>${renderLinked(block.body || "", hrefFor)}</p></aside>`;
    }
    case "bullets":
      return `<ul class="bullets">${(block.items || []).map((item) => `<li>${renderLinked(item, hrefFor)}</li>`).join("")}</ul>`;
    case "text":
      return `<p>${renderLinked(block.text || "", hrefFor)}</p>`;
    case "equation":
      return `<figure class="equation"><div class="equation-body">${renderDisplay(block.tex || "")}</div><figcaption>${escapeHtml(block.label || "")}</figcaption></figure>`;
    case "steps":
      return `<ol class="steps">${(block.items || [])
        .map(
          (item) =>
            `<li><h3>${renderLinked(item.title || "", hrefFor)}</h3><p>${renderLinked(item.detail || "", hrefFor)}</p></li>`,
        )
        .join("")}</ol>`;
    case "quoteRef": {
      const quote = (tracker.quotes || []).find((item) => item.id === block.id);
      if (!quote) fail(`${where} quoteRef ${block.id} was not found`);
      const cite = quote.location ? `<footer><cite>${escapeHtml(quote.location)}</cite></footer>` : "";
      return `<blockquote id="${escapeHtml(quote.id)}"><p>${renderLinked(quote.text, hrefFor)}</p>${cite}</blockquote>`;
    }
    case "collection":
      return renderCollection(tracker, block.name, hrefFor, { narrativeIds: narrativeQuoteIds(tracker) });
    default:
      fail(`${where} has unknown block type "${block.type}"`);
  }
}

function validateList(tracker, key) {
  const items = tracker[key];
  if (!Array.isArray(items)) fail(`${tracker.id} is missing the ${key} list`);
  const ids = itemIds(tracker);
  for (const item of items) {
    const where = `${tracker.id} ${key} ${item && item.id}`;
    requireString(item, "id", where);
    if (item.program !== tracker.program) fail(`${where} program must be "${tracker.program}"`);
    if (typeof item.order !== "number") fail(`${where} needs a numeric order`);
    if (!Array.isArray(item.crossLinks)) fail(`${where} needs a crossLinks array`);
    for (const link of item.crossLinks) {
      if (!ids.has(link)) fail(`${where} cross-link "${link}" is not an item in this tracker`);
    }
    if (item.speaker && !SPEAKERS.has(item.speaker)) fail(`${where} speaker must be Greg, chatbot, or review`);
    if (item.judgment && !Array.isArray(item.judgment)) fail(`${where} judgment must be a list of field names`);
  }
}

function validateCollection(tracker, name) {
  const spec = tracker.collections[name];
  const items = tracker[name];
  const where = `${tracker.id} ${name}`;
  requireString(spec, "caption", where);
  if (!spec.caption.includes("{shown}") || !spec.caption.includes("{total}")) {
    fail(`${where} caption must include {shown} and {total}`);
  }
  requireString(spec, "searchPlaceholder", where);
  requireString(spec.sort || {}, "toggleLabel", where);
  for (const mode of ["default", "alternate"]) {
    const keys = spec.sort[mode];
    if (!Array.isArray(keys) || !keys.length) fail(`${where} ${mode} sort is missing`);
    for (const key of keys) {
      if (!SORT_KINDS.has(key.kind)) fail(`${where} has unknown sort kind "${key.kind}"`);
      if (!items.every((item) => item[key.field] != null && item[key.field] !== "")) {
        fail(`${where} sorts on "${key.field}", which is missing from an item`);
      }
    }
  }
  if (!Array.isArray(spec.columns) || !spec.columns.length) fail(`${where} needs columns`);
  for (const column of spec.columns) {
    requireString(column, "field", where);
    requireString(column, "label", where);
  }
  for (const filter of spec.filters || []) {
    if (filter.type !== "segmented" && filter.type !== "select") fail(`${where} filter type must be segmented or select`);
    requireString(filter, "field", where);
    requireString(filter, "label", where);
    const values = filter.options.map(optValue);
    if (!values.includes("All")) fail(`${where} filter "${filter.field}" must include All`);
    for (const item of items) {
      const raw = item[filter.field];
      const present = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
      for (const value of present) {
        if (!values.includes(value)) fail(`${where} filter "${filter.field}" is missing option "${value}"`);
      }
    }
  }
}

function validateTracker(tracker) {
  requireString(tracker, "id", tracker.id || "tracker");
  requireString(tracker, "program", tracker.id);
  requireString(tracker, "title", tracker.id);
  requireString(tracker, "summary", tracker.id);
  requireString(tracker, "navLabel", tracker.id);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tracker.id)) fail(`${tracker.id} id must be lowercase words separated by hyphens`);
  for (const key of LISTS) validateList(tracker, key);
  const ids = [...itemIds(tracker)];
  if (new Set(ids).size !== ids.length) fail(`${tracker.id} has duplicate item ids`);
  if (!tracker.collections) fail(`${tracker.id} is missing collections`);
  const sectionIds = tracker.sections.map((section) => section.id);
  if (sectionIds.join("|") !== tracker.toc.map((item) => item.id).join("|")) {
    fail(`${tracker.id} toc must match sections in order`);
  }
  const hrefFor = (id) => (itemIds(tracker).has(id) ? `#${id}` : null);
  for (const section of tracker.sections) {
    requireString(section, "heading", `${tracker.id} section`);
    if (!Array.isArray(section.blocks) || !section.blocks.length) fail(`${tracker.id}#${section.id} needs blocks`);
    section.blocks.forEach((block, index) => {
      if (block.type === "collection") validateCollection(tracker, block.name);
      renderBlock(block, tracker, hrefFor, `${tracker.id}#${section.id} block ${index + 1}`);
    });
  }
}

function emphasizeBooks(text, books) {
  let html = escapeHtml(text);
  for (const book of books) html = html.split(escapeHtml(book)).join(`<cite>${escapeHtml(book)}</cite>`);
  return html;
}

function pageUrl(site, href) {
  const base = site.baseUrl.replace(/\/$/, "");
  if (!href || href === "index.html") return `${base}/`;
  return `${base}/${href}`;
}

function shell(site, trackers, page) {
  const links = [
    { href: "index.html", id: "home", label: "Home" },
    ...trackers.map((tracker) => ({ href: `${tracker.id}.html`, id: tracker.id, label: tracker.navLabel })),
  ];
  if (site.quotes) links.push({ href: "quotes.html", id: "quotes", label: site.quotes.navLabel || "Quotes" });
  const nav = links
    .map((link) => {
      const current = link.id === page.active ? ` aria-current="page"` : "";
      return `<a href="${link.href}"${current}>${escapeHtml(link.label)}</a>`;
    })
    .join("");
  const image = `${site.baseUrl.replace(/\/$/, "")}/og.png`;
  const canonical = pageUrl(site, page.href);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)}</title>
  <meta name="description" content="${escapeHtml(page.description)}">
  <meta name="author" content="${escapeHtml(site.author)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:site_name" content="${escapeHtml(site.name)}">
  <meta property="og:title" content="${escapeHtml(page.title)}">
  <meta property="og:description" content="${escapeHtml(page.description)}">
  <meta property="og:type" content="${page.ogType}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:locale" content="en_US">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(page.title)}">
  <meta name="twitter:description" content="${escapeHtml(page.description)}">
  <meta name="twitter:image" content="${escapeHtml(image)}">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="vendor/katex/katex.min.css">
  <link rel="stylesheet" href="css/site.css">
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="index.html">${escapeHtml(site.name)}</a>
      <nav class="site-nav" aria-label="Primary">${nav}</nav>
    </div>
  </header>
  <main id="content">
${page.main}
  </main>
  <footer class="site-footer">
    <div class="site-footer-inner">
      <p>${escapeHtml(site.author)} · ${site.books.map((book) => `<cite>${escapeHtml(book)}</cite>`).join(" · ")}</p>
      <p><a href="${escapeHtml(site.repository)}">Source on GitHub</a></p>
    </div>
  </footer>
  <script src="js/tracker.js"></script>
</body>
</html>
`;
}

function renderTrackerPage(tracker) {
  const ids = itemIds(tracker);
  const hrefFor = (id) => (ids.has(id) ? `#${id}` : null);
  const toc = `<nav class="toc" aria-label="On this page"><ol>${tracker.toc
    .map((item) => `<li><a href="#${escapeHtml(item.id)}">${escapeHtml(item.label)}</a></li>`)
    .join("")}</ol></nav>`;
  const sections = tracker.sections
    .map((section) => {
      const caption = section.caption ? `<p class="caption">${renderLinked(section.caption, hrefFor)}</p>` : "";
      const blocks = section.blocks.map((block, index) => renderBlock(block, tracker, hrefFor, `${tracker.id}#${section.id} block ${index + 1}`)).join("\n");
      return `<section id="${escapeHtml(section.id)}"><h2>${escapeHtml(section.heading)}</h2>${caption}${blocks}</section>`;
    })
    .join("\n");
  return `<header class="page-head"><h1>${escapeHtml(tracker.title)}</h1><p class="summary">${renderLinked(tracker.summary, hrefFor)}</p></header>
${toc}
${sections}`;
}

function renderHome(site, trackers) {
  const cards = trackers
    .map((tracker) => {
      const blocking = (tracker.gaps || []).filter((gap) => gap.severity === "Blocking").length;
      const kicker = `${tracker.gaps.length} gaps · ${blocking} blocking`;
      return `<a class="card" href="${tracker.id}.html"><p class="kicker">${escapeHtml(kicker)}</p><h2>${escapeHtml(tracker.title)}</h2><p>${renderRich(tracker.summary)}</p><p class="card-more">Open tracker</p></a>`;
    })
    .join("");
  return `<header class="page-head"><h1>${escapeHtml(site.name)}</h1><p class="lede">${emphasizeBooks(site.homeLede, site.books)}</p></header>
<div class="cards">${cards}</div>
<p class="lede"><a href="quotes.html">Quotes from all three programs</a>, filterable by program, source, and tag.</p>`;
}

function renderQuotesPageProper(trackers) {
  const quotes = [];
  trackers.forEach((tracker) => {
    tracker.quotes.forEach((quote) => {
      quotes.push({
        ...quote,
        program: tracker.navLabel,
        trackerId: tracker.id,
        sourceProgram: quote.program,
      });
    });
  });
  quotes.forEach((quote, index) => {
    quote.order = index + 1;
  });
  const tags = [];
  quotes.forEach((quote) => (quote.tags || []).forEach((tag) => {
    if (!tags.includes(tag)) tags.push(tag);
  }));
  tags.sort();
  const tracker = {
    id: "quotes",
    program: "Quotes",
    quotes,
    collections: {
      quotes: {
        caption: "{shown} of {total} quotes shown.",
        searchPlaceholder: "Search quotes",
        searchFields: ["id", "text", "speaker", "location", "tags", "note", "provenance", "program", "sourceProgram"],
        filters: [
          {
            type: "segmented",
            field: "program",
            label: "Program",
            counts: true,
            options: ["All", ...trackers.map((item) => item.navLabel)],
          },
          {
            type: "segmented",
            field: "speaker",
            label: "Source",
            counts: true,
            options: ["All", "Greg", "chatbot", "review"],
          },
          { type: "select", field: "tags", label: "Tag", options: ["All", ...tags] },
        ],
        sort: {
          toggleLabel: "Sort A–Z by quote (default: program order)",
          default: [{ field: "order", kind: "number" }],
          alternate: [{ field: "text", kind: "alpha" }],
        },
        columns: [
          { field: "program", label: "Program", class: "col-badge" },
          { field: "id", label: "ID", class: "col-id" },
          { field: "text", label: "Quote", class: "col-wide" },
          { field: "speaker", label: "Source", class: "col-badge" },
          { field: "location", label: "Location", class: "col-wide" },
          { field: "tags", label: "Tags", class: "col-where" },
          { field: "crossLinks", label: "Cross-links", class: "col-id" },
          { field: "provenance", label: "Provenance", class: "col-wide" },
        ],
      },
    },
  };
  const hrefFor = (id) => null;
  // Cross-links and ids must point at the quote's own program page, so render that here
  // by temporarily wrapping hrefFor through the row. renderCollection calls hrefFor(id) only.
  // Stash the current item's tracker on a map from id+program. Because ids repeat, pass a
  // custom renderer by setting a lookup the closure reads from the item being rendered.
  const pageOf = Object.fromEntries(trackers.map((item) => [item.navLabel, `${item.id}.html`]));
  let current = null;
  const original = renderColumn;
  // Use a local copy of the table instead of the shared renderer so repeated ids stay on the right page.
  const spec = tracker.collections.quotes;
  const items = quotes;
  const head = spec.columns
    .map((column) => `<th scope="col" class="${column.class}">${escapeHtml(column.label)}</th>`)
    .join("");
  const rows = items
    .map((item, index) => {
      const hrefForItem = (id) => `${pageOf[item.program]}#${id}`;
      const attrs = [
        `data-index="${index}"`,
        `data-search="${escapeHtml(searchBlob(item, spec.searchFields))}"`,
        `data-order="${item.order}"`,
        `data-program="${escapeHtml(item.program)}"`,
        `data-speaker="${escapeHtml(item.speaker || "")}"`,
        `data-tags="${escapeHtml((item.tags || []).join("|"))}"`,
        `data-text="${escapeHtml(item.text || "")}"`,
      ];
      const cells = spec.columns
        .map((column) => `<td data-label="${escapeHtml(column.label)}" class="${column.class}">${renderColumn(item, column, hrefForItem)}</td>`)
        .join("");
      return `<tr ${attrs.join(" ")}>${cells}</tr>`;
    })
    .join("");
  const config = JSON.stringify({ caption: spec.caption, sort: spec.sort }).replace(/</g, "\\u003c");
  const filters = spec.filters
    .map((filter) => {
      if (filter.type === "segmented") {
        const buttons = filter.options
          .map((option) => {
            const value = optValue(option);
            const checked = value === "All" ? "true" : "false";
            const count = ` <span class="count">${countWhere(items, filter.field, value)}</span>`;
            return `<button type="button" role="radio" aria-checked="${checked}" data-segment-field="${escapeHtml(filter.field)}" data-segment-value="${escapeHtml(value)}">${escapeHtml(optLabel(option))}${count}</button>`;
          })
          .join("");
        return `<div class="segmented" role="radiogroup" aria-label="${escapeHtml(filter.label)}">${buttons}</div>`;
      }
      const choices = filter.options
        .map((option) => `<option value="${escapeHtml(optValue(option))}">${escapeHtml(optLabel(option))}</option>`)
        .join("");
      return `<label class="field"><span>${escapeHtml(filter.label)}</span><select data-select-field="${escapeHtml(filter.field)}">${choices}</select></label>`;
    })
    .join("");
  return `<header class="page-head"><h1>Quotes</h1><p class="summary">Every quote recorded on the three trackers. Filter by program, by source (Greg, chatbot, or review), or by tag. A cross-link opens the logic link, strength, or gap it points at.</p></header>
<section id="all-quotes"><h2>All quotes</h2>
<div class="collection" data-collection>
<p class="caption" data-caption role="status" aria-live="polite">${escapeHtml(fillCaption(spec.caption, items.length, items.length))}</p>
<noscript><p class="noscript">Filtering, search, and sorting need JavaScript. Every quote is listed below.</p></noscript>
<div class="filters" data-filters hidden>
${filters}
<label class="field field-search"><span class="visually-hidden">Search quotes</span><input type="search" data-search placeholder="Search quotes" autocomplete="off"></label>
<label class="toggle"><input type="checkbox" data-sort-toggle> <span>${escapeHtml(spec.sort.toggleLabel)}</span></label>
</div>
<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody data-collection-body>
${rows}
<tr class="is-empty" hidden><td colspan="${spec.columns.length}">No quotes match these filters.</td></tr>
</tbody></table></div>
<script type="application/json" class="collection-config">${config}</script>
</div>
</section>`;
}

function renderHomeCards(site, trackers) {
  return renderHome(site, trackers);
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function assertBuilt(html, phrases, file) {
  for (const phrase of phrases) {
    if (!html.includes(phrase)) fail(`${file} is missing "${phrase}"`);
  }
}

function main() {
  const site = readJson(path.join(dataDir, "site.json"));
  for (const key of ["name", "baseUrl", "repository", "author", "description", "homeLede"]) requireString(site, key, "site.json");
  if (!Array.isArray(site.trackers) || !site.trackers.length) fail("site.json needs trackers");
  const trackers = site.trackers.map((id) => {
    const file = path.join(dataDir, `${id}.json`);
    if (!fs.existsSync(file)) fail(`site.json lists "${id}" but ${id}.json is missing`);
    const tracker = readJson(file);
    if (tracker.id !== id) fail(`${id}.json id does not match its filename`);
    return tracker;
  });
  assertMathCoverage(trackers);
  for (const tracker of trackers) validateTracker(tracker);

  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  const home = shell(site, trackers, {
    title: site.name,
    description: site.description,
    href: "index.html",
    active: "home",
    ogType: "website",
    main: renderHomeCards(site, trackers),
  });
  fs.writeFileSync(path.join(dist, "index.html"), home);
  for (const tracker of trackers) {
    const html = shell(site, trackers, {
      title: tracker.title,
      description: tracker.summary,
      href: `${tracker.id}.html`,
      active: tracker.id,
      ogType: "article",
      main: renderTrackerPage(tracker),
    });
    fs.writeFileSync(path.join(dist, `${tracker.id}.html`), html);
    if (html.includes("math-fallback")) fail(`${tracker.id}.html contains math that KaTeX could not render`);
  }
  const quotesHtml = shell(site, trackers, {
    title: site.quotes.title,
    description: site.quotes.summary,
    href: "quotes.html",
    active: "quotes",
    ogType: "website",
    main: renderQuotesPageProper(trackers),
  });
  fs.writeFileSync(path.join(dist, "quotes.html"), quotesHtml);
  if (quotesHtml.includes("math-fallback")) fail("quotes.html contains math that KaTeX could not render");

  copyFile(path.join(root, "site/css/site.css"), path.join(dist, "css/site.css"));
  copyFile(path.join(root, "site/js/tracker.js"), path.join(dist, "js/tracker.js"));
  copyFile(path.join(root, "site/favicon.svg"), path.join(dist, "favicon.svg"));
  copyFile(path.join(root, "site/vendor/katex/katex.min.css"), path.join(dist, "vendor/katex/katex.min.css"));
  for (const font of fs.readdirSync(path.join(root, "site/vendor/katex/fonts"))) {
    if (font.endsWith(".woff2")) copyFile(path.join(root, "site/vendor/katex/fonts", font), path.join(dist, "vendor/katex/fonts", font));
  }
  const og = path.join(root, "site/og.png");
  if (!fs.existsSync(og)) fail("site/og.png is missing");
  copyFile(og, path.join(dist, "og.png"));

  const field = fs.readFileSync(path.join(dist, "field-framework.html"), "utf8");
  const slit = fs.readFileSync(path.join(dist, "double-slit.html"), "utf8");
  const mass = fs.readFileSync(path.join(dist, "mass-gap.html"), "utf8");
  assertBuilt(field, ["Most blocking gaps", "6 blocking, 9 important, 6 minor", "fails against the wall", "href=\"#L8\"", "katex"], "field-framework.html");
  assertBuilt(slit, ["Starting question and turning point", "2 blocking, 3 important, 3 minor", "dependence rank", "href=\"#L6\"", "katex"], "double-slit.html");
  assertBuilt(mass, ["positive threshold", "Judgment", "ChatGPT", "DeepSeek", "valid conditional", "katex", "href=\"#L6\""], "mass-gap.html");
  assertBuilt(quotesHtml, ["data-segment-field=\"program\"", "data-segment-field=\"speaker\"", "data-select-field=\"tags\"", "mass-gap.html#Q5"], "quotes.html");
  assertBuilt(home, ["mass-gap.html", "quotes.html", "Hypotheses Non Fingo"], "index.html");
  // Field page ratings are from the source, so they must not be stamped Judgment.
  if (field.includes(">Judgment<")) fail("field-framework.html marks a source rating as Judgment");
  console.log(`Built ${trackers.length} trackers and the quotes page in ${path.relative(root, dist)}/`);
}

main();
