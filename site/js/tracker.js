(function () {
  var severityRank = { Blocking: 0, Important: 1, Minor: 2 };

  document.querySelectorAll("[data-collection]").forEach(initCollection);

  function initCollection(root) {
    var configNode = root.querySelector(".collection-config");
    if (!configNode) return;
    var config;
    try {
      config = JSON.parse(configNode.textContent);
    } catch (error) {
      console.error(error);
      return;
    }

    var filters = root.querySelector("[data-filters]");
    if (filters) filters.hidden = false;

    var body = root.querySelector("[data-collection-body]");
    if (!body) return;
    var rows = Array.prototype.slice.call(body.querySelectorAll("tr[data-index]"));
    var empty = body.querySelector(".is-empty");
    var caption = root.querySelector("[data-caption]");
    var total = rows.length;
    var state = {};
    var query = "";
    var alternate = false;

    root.querySelectorAll("[data-segment-field]").forEach(function (button) {
      var field = button.getAttribute("data-segment-field");
      if (state[field] == null) state[field] = "All";
      button.addEventListener("click", function () {
        state[field] = button.getAttribute("data-segment-value");
        root.querySelectorAll('[data-segment-field="' + field + '"]').forEach(function (peer) {
          peer.setAttribute("aria-checked", peer === button ? "true" : "false");
        });
        apply();
      });
    });

    root.querySelectorAll("[data-select-field]").forEach(function (select) {
      state[select.getAttribute("data-select-field")] = select.value || "All";
      select.addEventListener("change", function () {
        state[select.getAttribute("data-select-field")] = select.value;
        apply();
      });
    });

    var search = root.querySelector("[data-search]");
    if (search) {
      search.addEventListener("input", function () {
        query = search.value || "";
        apply();
      });
    }

    var toggle = root.querySelector("[data-sort-toggle]");
    if (toggle) {
      toggle.addEventListener("change", function () {
        alternate = toggle.checked;
        apply();
      });
    }

    function fieldValue(row, field) {
      return row.getAttribute("data-" + field) || "";
    }

    function matches(row, field, value) {
      var raw = fieldValue(row, field);
      if (field === "tags") return raw.split("|").indexOf(value) !== -1;
      return raw === value;
    }

    function compare(a, b, keys) {
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var av = fieldValue(a, key.field);
        var bv = fieldValue(b, key.field);
        var diff = 0;
        if (key.kind === "severity") {
          diff = (severityRank[av] == null ? 9 : severityRank[av]) - (severityRank[bv] == null ? 9 : severityRank[bv]);
        } else if (key.kind === "number") {
          diff = (Number(av) || 0) - (Number(bv) || 0);
        } else {
          diff = av.localeCompare(bv, "en", { sensitivity: "base" });
        }
        if (diff) return diff;
      }
      return Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index"));
    }

    function apply() {
      var needle = query.trim().toLowerCase();
      var matched = rows.filter(function (row) {
        var fields = Object.keys(state);
        for (var i = 0; i < fields.length; i++) {
          if (state[fields[i]] !== "All" && !matches(row, fields[i], state[fields[i]])) return false;
        }
        if (needle && (row.getAttribute("data-search") || "").indexOf(needle) === -1) return false;
        return true;
      });
      var keys = alternate ? config.sort.alternate : config.sort.default;
      matched.sort(function (a, b) {
        return compare(a, b, keys);
      });
      rows.forEach(function (row) {
        row.hidden = true;
      });
      matched.forEach(function (row) {
        row.hidden = false;
        body.appendChild(row);
      });
      if (empty) {
        empty.hidden = matched.length !== 0;
        body.appendChild(empty);
      }
      if (caption) {
        caption.textContent = config.caption.split("{shown}").join(String(matched.length)).split("{total}").join(String(total));
      }
    }
  }
})();
