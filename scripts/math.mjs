import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const katex = require(path.join(root, "site/vendor/katex/katex.min.js"));

const rawPatterns = JSON.parse(
  fs.readFileSync(path.join(root, "scripts/math-patterns.json"), "utf8"),
);

const patterns = [...rawPatterns].sort((a, b) => b.source.length - a.source.length || 0);

const MATHY = new Set(
  [
    ..."αβγδεζηθικλμνξπρστυφχψωΩ",
    "ħ",
    "∂",
    "∇",
    "∫",
    "√",
    "∝",
    "≈",
    "×",
    "□",
    "⟨",
    "⟩",
    "†",
    "½",
    "¼",
    "−",
    "·",
    "⁰",
    "¹",
    "²",
    "³",
    "⁴",
    "⁻",
    "⁺",
    "₀",
    "₁",
    "₂",
    "₃",
    "₄",
    "₅",
    "₊",
    "₋",
    "ₙ",
    "ₜ",
    "̄",
  ].map((ch) => ch.codePointAt(0)),
);

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function renderTex(tex, display, fallback) {
  try {
    return katex.renderToString(tex, {
      throwOnError: true,
      displayMode: display,
      strict: "ignore",
      output: "htmlAndMathml",
    });
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    const shown = fallback == null ? tex : fallback;
    return `<span class="math-fallback" title="${escapeHtml(detail)}">${escapeHtml(shown)}</span>`;
  }
}

function applyPatterns(text) {
  let html = "";
  let i = 0;
  while (i < text.length) {
    let match = null;
    for (const pattern of patterns) {
      if (text.startsWith(pattern.source, i)) {
        match = pattern;
        break;
      }
    }
    if (match) {
      html += renderTex(match.tex, false, match.source);
      i += match.source.length;
    } else {
      html += escapeHtml(text[i]);
      i += 1;
    }
  }
  return html;
}

/**
 * Render prose. `$...$` is inline KaTeX and `$$...$$` is display KaTeX.
 * Text outside dollars is scanned for the unicode formulas in math-patterns.json.
 */
export function renderRich(text) {
  const source = String(text);
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let html = "";
  let last = 0;
  for (const match of source.matchAll(re)) {
    if (match.index > last) html += applyPatterns(source.slice(last, match.index));
    if (match[1] != null) html += renderTex(match[1], true, match[1]);
    else html += renderTex(match[2], false, match[2]);
    last = match.index + match[0].length;
  }
  html += applyPatterns(source.slice(last));
  return html;
}

export function renderDisplay(tex) {
  return renderTex(tex, true, tex);
}

function walkStrings(value, out, texOut) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => walkStrings(item, out, texOut));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "tex" && typeof item === "string") texOut.push(item);
      else walkStrings(item, out, texOut);
    }
  }
}

export function assertMathCoverage(documents) {
  const strings = [];
  const texBlocks = [];
  documents.forEach((doc) => walkStrings(doc, strings, texBlocks));
  const blob = strings.join("\n");
  const missing = patterns.filter((pattern) => !blob.includes(pattern.source));
  if (missing.length) {
    throw new Error(
      `Math patterns are not in the page text:\n${missing.map((p) => p.source).join("\n")}`,
    );
  }

  const failures = [];
  for (const pattern of patterns) {
    try {
      katex.renderToString(pattern.tex, { throwOnError: true, strict: "error" });
    } catch (error) {
      failures.push(`${pattern.source} -> ${pattern.tex} (${error.message})`);
    }
  }
  for (const tex of texBlocks) {
    try {
      katex.renderToString(tex, { throwOnError: true, displayMode: true, strict: "error" });
    } catch (error) {
      failures.push(`equation ${tex} (${error.message})`);
    }
  }
  if (failures.length) {
    throw new Error(`KaTeX rejected a pattern:\n${failures.join("\n")}`);
  }

  const uncovered = [];
  for (const text of strings) {
    let i = 0;
    while (i < text.length) {
      let match = null;
      for (const pattern of patterns) {
        if (text.startsWith(pattern.source, i)) {
          match = pattern;
          break;
        }
      }
      if (match) {
        i += match.source.length;
        continue;
      }
      const code = text.codePointAt(i);
      if (MATHY.has(code)) {
        const from = Math.max(0, i - 24);
        const to = Math.min(text.length, i + 24);
        uncovered.push(JSON.stringify(text.slice(from, to)));
      }
      i += code > 0xffff ? 2 : 1;
    }
  }
  if (uncovered.length) {
    throw new Error(`Math characters left as plain text:\n${[...new Set(uncovered)].join("\n")}`);
  }
}
