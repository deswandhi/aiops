/* Tando AIOps documentation — shared behaviour.
   Renders the top bar, the page table of contents, tabs, table filters,
   interactive diagrams (from window.DIAGRAMS) and persistent checklists. */
(function () {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var INTERNAL = /\/internal\//.test(location.pathname);
  var PAGES = INTERNAL ? [
    ["index.html", "Internal overview"],
    ["architecture.html", "Architecture"],
    ["topology.html", "Topology"],
    ["hld.html", "HLD"],
    ["lld.html", "LLD"],
    ["guidance.html", "Operations"],
    ["engineering.html", "Engineering notes"],
    ["../index.html", "← Public docs"]
  ] : [
    ["index.html", "Overview"],
    ["capabilities.html", "Capabilities"],
    ["user-guide.html", "User guide"],
    ["resources.html", "Resources"],
    ["internal/index.html", "Internal docs 🔒"]
  ];

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    } catch (e) { return null; }
  }
  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (html != null) n.innerHTML = html;
    return n;
  }
  function s(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ── theme ─────────────────────────────────────────── */
  var saved = store("aiops-docs-theme");
  if (saved) document.documentElement.setAttribute("data-theme", saved);
  function currentTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t) return t;
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  /* ── top bar ───────────────────────────────────────── */
  function topbar() {
    var here = location.pathname.split("/").pop() || "index.html";
    var links = PAGES.map(function (p) {
      return '<a href="' + p[0] + '"' + (p[0] === here ? ' class="active" aria-current="page"' : "") + ">" + p[1] + "</a>";
    }).join("");
    var bar = el("header", { class: "topbar" },
      '<div class="topbar-in"><a class="brand" href="index.html"><img src="/docs/assets/tando-logo.png" alt="" width="120" style="height:auto;background:white;border-radius:6px;padding:6px"><span>Tando<small>' + (INTERNAL ? "Internal documentation" : "Product documentation") + '</small></span></a>' +
      '<nav class="navlinks" aria-label="Documents">' + links + "</nav>" +
      '<button class="iconbtn" id="themeBtn" type="button" aria-label="Toggle colour theme"></button></div>');
    document.body.insertBefore(bar, document.body.firstChild);
    var btn = document.getElementById("themeBtn");
    function label() { btn.textContent = currentTheme() === "dark" ? "☀ Light" : "☾ Dark"; }
    label();
    btn.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      store("aiops-docs-theme", next);
      label();
    });
  }

  /* ── table of contents + scrollspy ─────────────────── */
  function toc() {
    var nav = document.querySelector(".toc");
    if (!nav) return;
    var heads = document.querySelectorAll("main section.doc > h2, main section.doc h3[id]");
    var html = '<div class="toc-title">On this page</div>';
    heads.forEach(function (h) {
      var sec = h.tagName === "H2" ? h.parentElement : h;
      if (!sec.id) return;
      html += '<a href="#' + sec.id + '"' + (h.tagName === "H3" ? ' class="sub"' : "") + ">" + esc(h.textContent) + "</a>";
    });
    nav.innerHTML = html;
    var links = Array.prototype.slice.call(nav.querySelectorAll("a"));
    if (!("IntersectionObserver" in window)) return;
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id); });
      });
    }, { rootMargin: "-80px 0px -70% 0px" });
    links.forEach(function (a) { var t = document.getElementById(a.getAttribute("href").slice(1)); if (t) obs.observe(t); });
  }

  /* ── tabs ──────────────────────────────────────────── */
  function tabs() {
    document.querySelectorAll(".tabs").forEach(function (box, bi) {
      var panels = box.querySelectorAll(":scope > .tabpanel");
      var list = el("div", { class: "tablist", role: "tablist" });
      var key = "aiops-tab-" + (box.id || location.pathname + bi);
      var start = Number(store(key)) || 0;
      if (start >= panels.length) start = 0;
      panels.forEach(function (p, i) {
        var b = el("button", { type: "button", role: "tab" }, esc(p.getAttribute("data-label")));
        b.addEventListener("click", function () { select(i); store(key, String(i)); });
        list.appendChild(b);
      });
      box.insertBefore(list, box.firstChild);
      function select(i) {
        panels.forEach(function (p, j) { p.hidden = i !== j; list.children[j].setAttribute("aria-selected", i === j); });
        panels[i].querySelectorAll("[data-diagram]").forEach(function (d) { if (d._fit) d._fit(); });
      }
      select(start);
    });
  }

  /* ── table filter ──────────────────────────────────── */
  function filters() {
    document.querySelectorAll("[data-filter-table]").forEach(function (bar) {
      var table = document.querySelector(bar.getAttribute("data-filter-table"));
      if (!table) return;
      var input = bar.querySelector("input");
      var chips = bar.querySelectorAll(".chip");
      var counter = bar.querySelector(".count");
      var col = Number(bar.getAttribute("data-chip-col") || 0);
      var active = "";
      function apply() {
        var q = (input ? input.value : "").trim().toLowerCase();
        var shown = 0, rows = table.tBodies[0].rows;
        for (var i = 0; i < rows.length; i++) {
          var r = rows[i];
          var okQ = !q || r.textContent.toLowerCase().indexOf(q) >= 0;
          var okC = !active || (r.getAttribute("data-group") || r.cells[col].textContent).toLowerCase().indexOf(active) >= 0;
          r.style.display = okQ && okC ? "" : "none";
          if (okQ && okC) shown++;
        }
        if (counter) counter.textContent = shown + " of " + rows.length;
      }
      if (input) input.addEventListener("input", apply);
      chips.forEach(function (c) {
        c.addEventListener("click", function () {
          var v = c.getAttribute("data-v") || "";
          active = active === v ? "" : v;
          chips.forEach(function (x) { x.classList.toggle("on", (x.getAttribute("data-v") || "") === active); });
          apply();
        });
      });
      apply();
    });
  }

  /* ── checklists (per viewer, browser storage) ──────── */
  function checklists() {
    document.querySelectorAll("[data-checklist]").forEach(function (box) {
      var key = "aiops-check-" + box.getAttribute("data-checklist");
      var state = {};
      try { state = JSON.parse(store(key) || "{}") || {}; } catch (e) { state = {}; }
      var items = box.querySelectorAll(".check");
      var bar = box.querySelector(".progress > i");
      var label = box.querySelector(".progress-label");
      function update() {
        var done = 0;
        items.forEach(function (it) { var c = it.querySelector("input"); it.classList.toggle("done", c.checked); if (c.checked) done++; });
        if (bar) bar.style.width = (items.length ? done / items.length * 100 : 0) + "%";
        if (label) label.textContent = done + " / " + items.length + " done";
      }
      items.forEach(function (it, i) {
        var c = it.querySelector("input");
        var id = it.getAttribute("data-id") || String(i);
        c.checked = !!state[id];
        c.addEventListener("change", function () { state[id] = c.checked; store(key, JSON.stringify(state)); update(); });
      });
      var reset = box.querySelector("[data-reset]");
      if (reset) reset.addEventListener("click", function () { state = {}; store(key, null); items.forEach(function (it) { it.querySelector("input").checked = false; }); update(); });
      update();
    });
  }

  /* ── diagrams ──────────────────────────────────────── */
  function border(n, tx, ty) {
    // point on the rectangle border of node n in the direction of (tx, ty)
    var cx = n.x + n.w / 2, cy = n.y + n.h / 2, dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return [cx, cy];
    var sx = dx ? (n.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (n.h / 2) / Math.abs(dy) : Infinity;
    var k = Math.min(sx, sy);
    return [cx + dx * k, cy + dy * k];
  }
  function center(n) { return [n.x + n.w / 2, n.y + n.h / 2]; }

  function renderDiagram(host) {
    var spec = (window.DIAGRAMS || {})[host.getAttribute("data-diagram")];
    if (!spec) { host.textContent = "Diagram not found."; return; }
    var comps = window.COMPONENTS || {};
    var inspect = spec.inspect !== false;
    host.classList.add("diagram");
    host.innerHTML =
      '<div class="diagram-head"><div><div class="title">' + esc(spec.title || "") + '</div><div class="hint">' +
      esc(spec.hint || (inspect ? "Hover to trace connections · click a box for details" : "")) + "</div></div>" +
      '<div class="legend">' + (spec.legend || []).map(function (l) {
        return '<span><i style="background:var(--k-' + l[0] + ');border-color:var(--k-' + l[0] + '-line)"></i>' + esc(l[1]) + "</span>";
      }).join("") + "</div></div>" +
      '<div class="diagram-body' + (inspect ? "" : " noinspect") + '"><div class="canvas"></div>' +
      (inspect ? '<aside class="inspector" aria-live="polite"><p class="empty">Select a component to see its role, technology, ports and configuration.</p></aside>' : "") + "</div>";
    var canvas = host.querySelector(".canvas");
    var inspector = host.querySelector(".inspector");
    var svg = s("svg", { viewBox: "0 0 " + spec.width + " " + spec.height, role: "img", "aria-label": spec.title || "diagram" });
    if (spec.minWidth) svg.style.minWidth = spec.minWidth + "px";
    var uid = "m" + Math.random().toString(36).slice(2, 8);
    var defs = s("defs");
    [["", ""], ["h", " hl-marker"]].forEach(function (m) {
      var mk = s("marker", { id: uid + m[0], viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse", class: m[1].trim() });
      mk.appendChild(s("path", { d: "M0,0 L10,5 L0,10 z" }));
      defs.appendChild(mk);
    });
    svg.appendChild(defs);

    (spec.groups || []).forEach(function (g) {
      var gg = s("g", { class: g.cls || "" });
      gg.appendChild(s("rect", { class: "g-box", x: g.x, y: g.y, width: g.w, height: g.h, rx: 12 }));
      gg.appendChild(s("text", { class: "g-label", x: g.x + 12, y: g.y + 18 }, g.label));
      if (g.note) gg.appendChild(s("text", { class: "g-label", x: g.x + g.w - 12, y: g.y + 18, "text-anchor": "end", style: "font-weight:500;text-transform:none;letter-spacing:0" }, g.note));
      svg.appendChild(gg);
    });

    var byId = {};
    (spec.nodes || []).forEach(function (n) { byId[n.id] = n; });
    var edgeEls = [], nodeEls = {};
    var edgeLayer = s("g"), nodeLayer = s("g");
    svg.appendChild(edgeLayer); svg.appendChild(nodeLayer);

    (spec.edges || []).forEach(function (e) {
      var a = byId[e.from], b = byId[e.to];
      if (!a || !b) return;
      var via = e.via || [];
      var first = via.length ? via[0] : center(b), last = via.length ? via[via.length - 1] : center(a);
      var p0 = e.fromPt || border(a, first[0], first[1]);
      var pn = e.toPt || border(b, last[0], last[1]);
      var pts = [p0].concat(via, [pn]);
      var d = "M" + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" L");
      var g = s("g", { class: "edge" + (e.dash ? " dash" : "") });
      var path = s("path", { d: d, "marker-end": "url(#" + uid + ")" });
      if (e.both) path.setAttribute("marker-start", "url(#" + uid + ")");
      g.appendChild(path);
      if (e.label) {
        var lp = e.labelAt;
        if (!lp) {
          var best = 0, bi = 0;
          for (var i = 0; i < pts.length - 1; i++) {
            var len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            if (len > best) { best = len; bi = i; }
          }
          lp = [(pts[bi][0] + pts[bi + 1][0]) / 2, (pts[bi][1] + pts[bi + 1][1]) / 2 - 4];
        }
        g.appendChild(s("text", { x: lp[0], y: lp[1], "text-anchor": "middle" }, e.label));
      }
      var title = s("title", {}, (a.label + " → " + b.label) + (e.label ? " (" + e.label + ")" : ""));
      g.appendChild(title);
      g._e = e; g._id = e.id || (e.from + ">" + e.to);
      g._path = path;
      edgeLayer.appendChild(g);
      edgeEls.push(g);
    });

    (spec.nodes || []).forEach(function (n) {
      var g = s("g", { class: "node k-" + (n.kind || "mod"), tabindex: "0", role: "button", "aria-label": n.label });
      g.appendChild(s("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: n.r != null ? n.r : 9 }));
      var lines = n.sub ? 2 : 1;
      var cy = n.y + n.h / 2 + (lines === 2 ? -3 : 4);
      g.appendChild(s("text", { x: n.x + n.w / 2, y: cy, "text-anchor": "middle" }, n.label));
      if (n.sub) g.appendChild(s("text", { class: "sub", x: n.x + n.w / 2, y: cy + 15, "text-anchor": "middle" }, n.sub));
      g._n = n;
      nodeLayer.appendChild(g);
      nodeEls[n.id] = g;
    });
    canvas.appendChild(svg);

    function clearHl() {
      svg.classList.remove("dim");
      svg.querySelectorAll(".hl").forEach(function (x) { x.classList.remove("hl"); });
      edgeEls.forEach(function (g) { g.classList.remove("flowing"); g._path.setAttribute("marker-end", "url(#" + uid + ")"); });
    }
    function hlEdge(g, flowing) {
      g.classList.add("hl");
      if (flowing) g.classList.add("flowing");
      g._path.setAttribute("marker-end", "url(#" + uid + "h)");
    }
    function hlNode(id) {
      clearHl(); svg.classList.add("dim");
      nodeEls[id].classList.add("hl");
      edgeEls.forEach(function (g) {
        if (g._e.from === id || g._e.to === id) {
          hlEdge(g);
          var other = g._e.from === id ? g._e.to : g._e.from;
          if (nodeEls[other]) nodeEls[other].classList.add("hl");
        }
      });
    }
    var selected = null, stepping = false;
    function show(n) {
      if (!inspector) return;
      var c = comps[n.c || n.id] || {};
      var rows = [["Technology", c.tech], ["Image", c.image && "<code>" + esc(c.image) + "</code>"], ["Ports", c.ports],
        ["Network", c.network], ["Data", c.data], ["Config", c.config], ["Source", c.source && "<code>" + esc(c.source) + "</code>"]];
      var talks = edgeEls.filter(function (g) { return g._e.from === n.id || g._e.to === n.id; }).map(function (g) {
        var out = g._e.from === n.id, other = byId[out ? g._e.to : g._e.from];
        return "<li>" + (out ? "→ " : "← ") + esc(other.label) + (g._e.label ? ' <span class="sm">(' + esc(g._e.label) + ")</span>" : "") + "</li>";
      }).join("");
      inspector.innerHTML = '<div class="ins-type">' + esc(c.type || n.kind || "component") + "</div><h4>" + esc(c.name || n.label) + "</h4>" +
        "<p>" + (c.role || esc(n.sub || "")) + "</p>" +
        "<dl>" + rows.filter(function (r) { return r[1]; }).map(function (r) { return "<dt>" + r[0] + "</dt><dd>" + r[1] + "</dd>"; }).join("") + "</dl>" +
        (talks ? '<h4 style="margin-top:12px;font-size:13px">Connections in this view</h4><ul style="margin:4px 0;padding-left:16px">' + talks + "</ul>" : "") +
        (c.notes ? '<div class="callout ' + (c.risk ? "risk" : "") + '" style="font-size:12.5px">' + c.notes + "</div>" : "");
    }
    Object.keys(nodeEls).forEach(function (id) {
      var g = nodeEls[id];
      g.addEventListener("mouseenter", function () { if (!stepping) hlNode(id); });
      g.addEventListener("mouseleave", function () { if (stepping) return; if (selected) hlNode(selected); else clearHl(); });
      function pick() {
        stepping = false;
        if (host._stopFlow) host._stopFlow();
        Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove("sel"); });
        selected = id; g.classList.add("sel"); hlNode(id); show(g._n);
      }
      g.addEventListener("click", function (ev) { ev.stopPropagation(); pick(); });
      g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
    });
    svg.addEventListener("click", function () {
      if (stepping) return;
      selected = null; clearHl();
      Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove("sel"); });
    });

    /* flows (step-through sequences over the same diagram) */
    if (spec.flows) {
      var names = Object.keys(spec.flows);
      var bar = el("div", { class: "stepper" });
      bar.innerHTML = '<div class="ctrl"><button class="btn" data-a="prev" type="button">◀ Prev</button><button class="btn primary" data-a="play" type="button">▶ Play</button><button class="btn" data-a="next" type="button">Next ▶</button><button class="btn" data-a="stop" type="button">Clear</button></div>' +
        '<div><div class="flowpick">' + names.map(function (k, i) { return '<button type="button" class="chip' + (i ? "" : " on") + '" data-f="' + k + '">' + esc(spec.flows[k].title) + "</button>"; }).join("") +
        '</div><div class="step-text" style="margin-top:8px"></div></div>';
      host.appendChild(bar);
      var flow = names[0], idx = -1, timer = null;
      var text = bar.querySelector(".step-text");
      function render() {
        var f = spec.flows[flow];
        if (idx < 0) { text.innerHTML = '<div class="d">' + esc(f.intro || "Press Play or Next to walk through this flow step by step.") + "</div>"; clearHl(); stepping = false; return; }
        stepping = true;
        var st = f.steps[idx];
        clearHl(); svg.classList.add("dim");
        (st.nodes || []).forEach(function (id) { if (nodeEls[id]) nodeEls[id].classList.add("hl"); });
        (st.edges || []).forEach(function (eid) {
          edgeEls.forEach(function (g) { if (g._id === eid) hlEdge(g, true); });
        });
        text.innerHTML = '<div class="n">Step ' + (idx + 1) + " of " + f.steps.length + '</div><div class="t">' + esc(st.t) + '</div><div class="d">' + st.d + "</div>";
        bar.querySelector('[data-a="prev"]').disabled = idx <= 0;
        bar.querySelector('[data-a="next"]').disabled = idx >= f.steps.length - 1;
      }
      function stop() { if (timer) clearInterval(timer); timer = null; bar.querySelector('[data-a="play"]').textContent = "▶ Play"; }
      host._stopFlow = function () { stop(); idx = -1; text.innerHTML = '<div class="d">' + esc(spec.flows[flow].intro || "Press Play or Next to walk through this flow step by step.") + "</div>"; };
      bar.addEventListener("click", function (ev) {
        var b = ev.target.closest("button"); if (!b) return;
        var f = spec.flows[flow];
        if (b.dataset.f) {
          flow = b.dataset.f; idx = -1; stop();
          bar.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("on", c === b); });
          render(); return;
        }
        var a = b.dataset.a;
        if (a === "next" && idx < f.steps.length - 1) { stop(); idx++; render(); }
        if (a === "prev" && idx > 0) { stop(); idx--; render(); }
        if (a === "stop") { stop(); idx = -1; render(); }
        if (a === "play") {
          if (timer) { stop(); return; }
          if (idx >= f.steps.length - 1) idx = -1;
          idx++; render();
          b.textContent = "❚❚ Pause";
          timer = setInterval(function () {
            if (idx >= spec.flows[flow].steps.length - 1) { stop(); return; }
            idx++; render();
          }, 3200);
        }
      });
      render();
    }
  }

  window.Docs = { esc: esc, store: store };
  document.addEventListener("DOMContentLoaded", function () {
    topbar();
    document.querySelectorAll("[data-diagram]").forEach(renderDiagram);
    tabs();
    toc();
    filters();
    checklists();
    if (window.pageInit) window.pageInit();
  });
})();
