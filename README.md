# Theory Gap Trackers

Static pages for three analyses by Gregory Norris, neurologist and author of *Hypotheses Non Fingo* and *Fields of Reality*:

- [Field Framework: Logic Chain, Strengths & Gaps](site/data/field-framework.json)
- [Double-Slit Program: Logic Chain, Strengths & Gaps](site/data/double-slit.json)
- [Mass Gap: Logic Chain, Strengths & Gaps](site/data/mass-gap.json)

Each program is one JSON file. Inside it, every category is its own list: `links`, `strengths`, `gaps`, `claims`, `steps`, and `quotes`. `node scripts/build.mjs` turns those files into `dist/`, including the home page, the shared navigation, a combined [quotes](site/data/site.json) page, and Open Graph tags. GitHub Actions publishes `dist/` to GitHub Pages.

Published URL, once Pages is serving from Actions: <https://gregnorris1974.github.io/theory-gap-trackers/>

## Preview locally

```bash
node scripts/build.mjs
python3 -m http.server -d dist 8080
```

Open <http://127.0.0.1:8080/>.

## What every item has

Every item, in every list, has:

| Field | Meaning |
| --- | --- |
| `id` | Stable id, unique within that file. Examples: `L3`, `S2`, `G1`, `C4`, `O2`, `Q5`. |
| `program` | The program name on that file (`Field framework`, `Double slit`, or `Mass gap`). It must match the file's top-level `program`. |
| `order` | Number used for the default sort. |
| `crossLinks` | Ids of other items in the **same file**. A gap lists the logic links it breaks. A strength or quote lists the link (or other item) it supports. The site renders these as links to `#that-id`. Use `[]` when there is nothing to point at. |

The build rejects a `crossLinks` id that is not in the same file, a duplicate id, or a `program` that does not match the file.

A `judgment` list names fields that were assigned on this page rather than taken from the source. The mass-gap ratings, severities, and categories are marked that way. The rendered cell shows a Judgment marker. Do not put a field in `judgment` when the source already used that label.

`provenance` is the attribution line: who the idea came from (Greg, DeepSeek, ChatGPT, the review, a paper). Keep the source's wording. Omit the field when the page has no separate attribution.

## Add or edit an item

Edit the program's JSON file, then rebuild. The home page, nav, and quotes page pick up quotes and trackers from the data. You do not add a new HTML file for another item.

Ids are stable. When you add an item, give it the next unused id in that category. Do not renumber existing ids; pages and cross-links point at them.

### Logic links (`links`)

One step of the chain.

Field framework uses `premise`, `step`, `conclusion`, `rating`, `why`, and `gaps` (the original gap ids, also stored in `crossLinks`).

Double slit and mass gap use `claim` or `type` plus `detail`, `rating`, `why`, and `provenance` (the double-slit origin line).

`rating` is `Solid`, `Plausible`, `Weak`, or `Missing`. On the mass-gap page those four words are not in the source review, so each link has `"judgment": ["rating"]` and `why` quotes the review's own limit (steps 6 and 7 are valid conditional results and do not derive Ω or A and B; the missing derivation is gap G2, not a chain step).

To add a link, append an object to `links`, set `order` to one more than the last, and add its id to any gap that the new step leaves open.

### Strengths (`strengths`)

What already holds, and where it stops.

- Field framework: `title`, `detail`, `where`.
- Double slit: `title`, `reaches`, `stops`.
- Mass gap: `title`, `detail`, `reaches`, `provenance`. Optional `points` is a list of `{ "term", "text" }` for a small definition table inside the detail.

`crossLinks` points at the link the strength supports when the source says so. Leave it empty rather than inventing a connection.

### Gaps (`gaps`)

The open problems.

Common fields: `name`, `missing`, `severity` (`Blocking`, `Important`, `Minor`), `category` (`Math`, `Physical consistency`, `Empirical`, `Conceptual/wording`), `next`.

Field framework also has `where`, `source` (`Transcript`, `Both`, `My judgment`), and `links` (the original "breaks link" text). `crossLinks` is that same list as ids.

Double slit also has `rank`, `decisive`, and `links`.

Mass gap also has `rank` (the review's dependence order) and `provenance`. Severity and category there are this page's labels, so `"judgment": ["severity", "category"]`.

The gap table filters by whatever `collections.gaps.filters` lists. Severity, category, and source are included only when that program's gaps have the field.

### Claimed-resolved checks (`claims`)

Only the field framework has this list. Each item is `claim`, `where`, `verdict`, and `tone` (`success`, `warning`, or `danger`, the colors already used for those verdicts).

To add a check, append to `claims` with the next `C` id. The section is the `claims` collection block. A program with `"claims": []` and no claims section simply has none.

### Closing-order steps (`steps`)

The suggested order for closing the gaps. `title` and `detail` are the step. `crossLinks` lists the gap ids that step is about (ranges such as `M1–M6` in the title are stored as each id).

The "Starting question" timeline on the double-slit page is narrative, not this list. It stays in that section's `blocks`.

### Quotes (`quotes`)

`text` is the quotation. `speaker` is the source and must be `Greg`, `chatbot`, or `review`. `location` is where it sits (a preface, a line number, a heading in the review). `tags` is a list of short labels for the filter. `note` is the review's gloss, when there is one. `crossLinks` points at the link or gap the quote supports.

The mass-gap quotes are Greg's words. Provenance says whether the review took them from this conversation or from the earlier attached transcript, including the transcript filename.

Every program's quotes section is filterable. The site also builds `quotes.html` from all three lists, with filters for program, source, and tag. Adding a quote to a program file is enough; the combined page updates on the next build.

### Sections and filters

`sections` is the page order. A block `{ "type": "collection", "name": "gaps" }` drops in that list, using `collections.gaps` for the caption, search box, filters, sort, and columns. Other block types are `callout`, `bullets`, `text`, `equation` (`label` and KaTeX `tex`), `steps` (a short narrative list, not the closing-order data), and `quoteRef` (`id` of a quote, so the same record can also appear in the narrative).

`toc` must list the same section ids in the same order.

`collections.<name>`:

- `caption` must contain `{shown}` and `{total}`. It updates as the filters change.
- `searchFields` is the list of item fields the search box scans.
- `filters` entries are `segmented` or `select`, with `field`, `label`, and `options`. One option is `"All"`. An option may be `{ "value", "label" }`. Every value that actually appears on an item must be listed. For `tags`, list each tag.
- `sort.default` and `sort.alternate` are ordered keys: `{ "field": "severity", "kind": "severity" }`, `"alpha"`, or `"number"`.
- `columns` chooses the table. `"toneMap": "severity"` or `"rating"` colors Blocking / Important and Solid / Weak / Missing. `"badge": true` draws a short label as a pill. `"toneFrom": "tone"` colors a long verdict.

A cross-links column is omitted when every item's `crossLinks` is empty. The field is still there to edit. Ids mentioned in the prose (`L8`, `G2`, `B4`) are linked automatically when they match an item in the same file.

## Add a tracker

1. Copy `site/data/field-framework.json` to `site/data/<id>.json`. `<id>` is lowercase words separated by hyphens, and it must match `"id"`.
2. Set `program`, `title`, `summary`, and `navLabel`. Replace the six lists, `sections`, `toc`, and `collections`.
3. Add `"<id>"` to `trackers` in `site/data/site.json`, in the order the nav and the home page should use.
4. Run `node scripts/build.mjs`.

Keep the wording of the analysis you are recording. The JSON is the page.

## Math

Inline math in any string can be written `$...$`. A display equation is an `equation` block with KaTeX in `tex`.

The field-framework and double-slit pages keep the unicode notation of the original notes. `scripts/math-patterns.json` maps those exact snippets to KaTeX, longest match first. Add a `{ "source", "tex" }` pair when a new unicode formula should be typeset. The build rejects a formula KaTeX cannot parse, and it rejects a mathematical character that no pattern covers.

KaTeX 0.16.22 is vendored under `site/vendor/katex/` (MIT).
