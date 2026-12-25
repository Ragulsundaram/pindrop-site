// Robust CSS selector + element-info extraction.
// Copied from the extension (src/selector.js). The only change: ROOT stands in for the page,
// so the demo shop reads as a whole document.
// Runs in the isolated content-script world and shares globals with overlay.js
// via the window.__agentAnnotator namespace.

(function () {
  const NS = (window.__agentAnnotator = window.__agentAnnotator || {});
  const ROOT = document.getElementById("demo-shop");

  // Attributes that make great, stable selectors for agents.
  const TEST_ATTRS = ["data-testid", "data-test", "data-test-id", "data-cy", "data-qa"];

  // Computed styles worth surfacing to the agent (curated, not the whole dump).
  const STYLE_KEYS = [
    "display", "position", "width", "height", "padding", "margin",
    "color", "background-color", "font-size", "font-weight", "font-family",
    "border", "border-radius", "box-shadow", "text-align", "opacity", "z-index",
    "line-height", "letter-spacing", "text-transform", "text-decoration",
    "flex-direction", "justify-content", "align-items", "gap",
    "grid-template-columns", "overflow", "cursor", "transition", "transform", "background-image"
  ];

  function cssEscape(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function isUnique(sel) {
    try {
      return ROOT.querySelectorAll(sel).length === 1;
    } catch (e) {
      return false;
    }
  }

  // Skip css-modules / styled-components style hashed classes (e.g. css-1a2b3c, sc-bdVaJa).
  function looksHashed(cls) {
    if (/\d{4,}/.test(cls)) return true;
    if (/^(css|sc|jss|makeStyles|emotion)-/i.test(cls)) return true;
    if (cls.length > 4 && /[a-z][A-Z0-9]{4,}/.test(cls) && !cls.includes("-")) return true;
    return false;
  }

  function stableClass(el) {
    const list = (el.className && typeof el.className === "string" ? el.className : "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    for (const c of list) {
      if (/^[a-zA-Z][\w-]*$/.test(c) && !looksHashed(c)) return cssEscape(c);
    }
    return null;
  }

  function nthOfType(el) {
    const tag = el.tagName;
    let i = 1;
    let sib = el;
    while ((sib = sib.previousElementSibling)) {
      if (sib.tagName === tag) i++;
    }
    // Only needed if there's more than one sibling of this tag.
    let after = el, count = i;
    while ((after = after.nextElementSibling)) {
      if (after.tagName === tag) count++;
    }
    return count > 1 ? i : 0;
  }

  // A single high-signal token for an element (id or test attribute), if globally unique.
  function uniqueToken(el) {
    if (el.id) {
      const sel = "#" + cssEscape(el.id);
      if (isUnique(sel)) return sel;
    }
    const tag = el.tagName.toLowerCase();
    for (const a of TEST_ATTRS) {
      const v = el.getAttribute(a);
      if (v) {
        const sel = `${tag}[${a}="${v.replace(/"/g, '\\"')}"]`;
        if (isUnique(sel)) return sel;
      }
    }
    return null;
  }

  function getSelector(el) {
    if (!(el instanceof Element)) return "";

    const quick = uniqueToken(el);
    if (quick) return quick;

    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && node !== ROOT && depth < 8) {
      const token = uniqueToken(node);
      if (token) {
        parts.unshift(token);
        break;
      }
      let part = node.tagName.toLowerCase();
      const cls = stableClass(node);
      if (cls) part += "." + cls;
      const n = nthOfType(node);
      if (n) part += `:nth-of-type(${n})`;
      parts.unshift(part);

      if (isUnique(parts.join(" > "))) break;
      node = node.parentElement;
      depth++;
    }
    return parts.join(" > ");
  }

  function pickStyles(el) {
    const cs = getComputedStyle(el);
    const out = {};
    for (const k of STYLE_KEYS) {
      const v = cs.getPropertyValue(k);
      if (v && v !== "none" && v !== "normal" && v !== "auto" && v !== "0px") out[k] = v.trim();
    }
    return out;
  }

  // A short, readable token for an element used in the ancestry path.
  function pathToken(el) {
    let t = el.tagName.toLowerCase();
    if (el.id) return t + "#" + el.id;
    const cls = stableClass(el) || (typeof el.className === "string" && el.className.trim()
      ? el.className.trim().split(/\s+/)[0]
      : null);
    return cls ? t + "." + cls : t;
  }

  // Top-down ancestry chain (like devtools breadcrumbs) to disambiguate repeated elements.
  function getDomPath(el, maxDepth = 8) {
    const chain = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== ROOT) {
      chain.unshift(pathToken(node));
      node = node.parentElement;
      if (chain.length >= maxDepth) {
        chain.unshift("…");
        break;
      }
    }
    return chain.join(" > ");
  }

  function siblingText(el) {
    if (!el) return null;
    const t = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!t) return null;
    return t.length > 50 ? t.slice(0, 47) + "…" : t;
  }

  // Surrounding context: text of the elements just before/after, plus how many
  // same-tag siblings share the parent (signals "this is one of N repeated items").
  function getContext(el) {
    const parent = el.parentElement;
    let siblingCount = 1;
    if (parent) {
      siblingCount = Array.prototype.filter.call(
        parent.children,
        (c) => c.tagName === el.tagName
      ).length;
    }
    return {
      before: siblingText(el.previousElementSibling),
      after: siblingText(el.nextElementSibling),
      siblingCount
    };
  }

  function getElementInfo(el) {
    const rect = el.getBoundingClientRect();
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    const interesting = {};
    for (const a of ["aria-label", "role", "name", "type", "placeholder", "alt", "title", "href", "src", "value"]) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v) interesting[a] = v.length > 120 ? v.slice(0, 117) + "…" : v;
    }
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      classes: (typeof el.className === "string" ? el.className : "").trim() || null,
      text: text ? (text.length > 140 ? text.slice(0, 137) + "…" : text) : null,
      domPath: getDomPath(el),
      context: getContext(el),
      attributes: interesting,
      styles: pickStyles(el),
      box: {
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        x: Math.round(rect.left),
        y: Math.round(rect.top)
      }
    };
  }

  NS.getSelector = getSelector;
  NS.getElementInfo = getElementInfo;
})();
