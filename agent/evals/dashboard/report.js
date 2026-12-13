"use strict";

const report = JSON.parse(document.getElementById("report-data").textContent);
const byId = (id) => document.getElementById(id);
const runPicker = byId("run");
const baseline = report.runs[0];
const baselineCases = new Map(baseline.cases.map((item) => [item.id, item]));
const highlightMetrics = ["pass", "latency_p95", "tool_failures", "cache"];
const outcomeNames = new Map([
  ["correct", "Correct"], ["clarify", "Clarification"], ["wrong", "Wrong"],
  ["failed", "Failed, unclassified"], ["unknown", "Unscored"],
]);
const formats = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const collator = new Intl.Collator("en", { numeric: true });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function valueText(value, unit, signed = false) {
  if (value == null) return "—";
  const sign = signed && value > 0 ? "+" : "";
  if (unit === "ms" && Math.abs(value) >= 1000) return `${sign}${formats.format(value / 1000)} s`;
  if (unit === "%") return `${sign}${formats.format(value)}${signed ? " pp" : "%"}`;
  return `${sign}${formats.format(value)} ${unit}`;
}

function evidence(metric) {
  return metric.numerator === undefined ? undefined : `${integer.format(metric.numerator)} / ${integer.format(metric.denominator)}`;
}

function pairCount(metric) {
  return `${integer.format(metric.observed)} / ${integer.format(metric.total)}`;
}

function metricValue(record, unit) {
  const cell = element("td", valueText(record.value, unit), "numeric");
  if (record.numerator !== undefined) cell.append(element("small", evidence(record)));
  return cell;
}

function metricName(definition) {
  const cell = element("th", definition.label);
  cell.scope = "row";
  cell.append(element("small", definition.description));
  return cell;
}

function barRow(label, width, amount, tone) {
  const row = element("div", undefined, "bar-row");
  const bar = element("progress", undefined, tone);
  bar.max = 100;
  bar.value = width;
  bar.setAttribute("aria-hidden", "true");
  row.append(element("span", label), bar, element("span", amount));
  return row;
}

function renderGroups(run) {
  const breakdown = Object.entries(run[byId("group-view").value]);
  if (!breakdown.length) {
    byId("groups").replaceChildren(element("p", "No cases recorded.", "empty"));
    return;
  }
  const rows = breakdown
    .sort((a, b) => b[1].total - a[1].total || collator.compare(a[0], b[0]))
    .map(([name, group]) => {
      const pass = group.metrics.pass;
      return barRow(name, pass.value ?? 0, pass.value == null ? "—" : `${valueText(pass.value, "%")} · ${evidence(pass)}`);
    });
  byId("groups").replaceChildren(...rows);
}

function standardText(row) {
  if (row.value == null) return "—";
  if (row.unit === "USD") return "$" + row.value.toFixed(4);
  if (row.unit === "%") return formats.format(row.value) + "%";
  return row.unit === "ms" || row.unit === "tokens" ? integer.format(row.value) : formats.format(row.value);
}

function renderStandard(run, comparison) {
  const standard = run.standard;
  const columns = [["Overall", standard.overall, standard.scored.overall],
    ...Object.entries(standard.splits).map(([name, rows]) => [name, rows, standard.scored[name]])];
  const head = [element("th", "Metric"), ...columns.map(([name, , scored]) => element("th", `${name} (${integer.format(scored)} scored)`))];
  if (comparison) head.push(element("th", `Delta vs ${baseline.label} (${integer.format(comparison.standard.common_cases)} common cases)`));
  byId("standard-head").replaceChildren(...head);
  byId("standard-metrics").replaceChildren(...standard.overall.map((row, index) => {
    const tr = element("tr");
    const name = element("th", row.name);
    name.scope = "row";
    tr.append(name);
    for (const [, rows] of columns) {
      const cell = element("td", standardText(rows[index]), "numeric");
      if (rows[index].count != null && rows[index].total) cell.append(element("small", `${integer.format(rows[index].count)} / ${integer.format(rows[index].total)}`));
      tr.append(cell);
    }
    if (comparison) {
      const change = comparison.standard.delta[row.name].delta;
      tr.append(element("td", change == null ? "—" : `${change > 0 ? "+" : ""}${formats.format(change)}`, "numeric"));
    }
    return tr;
  }));
  const e2eNote = standard.e2e_method ? ` End-to-end execution correctness is an ${standard.e2e_method}.` : "";
  byId("standard-note").textContent = `Proposal revalidation rate is a ${standard.execution_method}.${e2eNote} Infra errors are excluded from every rate.`;
}

function renderOverview(run) {
  const metadata = [run.source, run.model, run.prompt && `Prompt ${run.prompt}`, run.variant && `Variant ${run.variant}`].filter(Boolean);
  metadata.push(`${integer.format(run.total)} cases`);
  byId("run-meta").textContent = metadata.join(" · ");
  byId("run-meta").title = run.sha256 ? `Recorded SHA-256 ${run.sha256}` : "";
  byId("headline-metrics").replaceChildren(...highlightMetrics.map((key) => {
    const definition = report.metrics.find((metric) => metric.key === key);
    const item = run.metrics[key];
    const card = element("article", undefined, "metric");
    card.append(element("span", definition.label), element("strong", valueText(item.value, definition.unit)),
      element("small", item.value == null ? "Unavailable" : `${pairCount(item)} cases measured`));
    return card;
  }));

  const distribution = [...outcomeNames].filter(([key]) => run.outcomes[key]).map(([key, label]) => {
    const count = run.outcomes[key];
    const percentage = 100 * count / run.total;
    return barRow(label, percentage, `${valueText(percentage, "%")} · ${integer.format(count)}`, key);
  });
  byId("distribution").replaceChildren(...(distribution.length ? distribution : [element("p", "No outcomes recorded.", "empty")]));
  renderGroups(run);

  byId("all-metrics").replaceChildren(...report.metrics.map((definition) => {
    const item = run.metrics[definition.key];
    const row = element("tr");
    row.append(metricName(definition), metricValue(item, definition.unit), element("td", pairCount(item), "numeric"));
    return row;
  }));
}

function renderComparison(run, comparison) {
  byId("comparison").hidden = !comparison;
  byId("compare-link").hidden = !comparison;
  if (!comparison) return;

  byId("compare-meta").textContent = `${baseline.label} → ${run.label}`;
  const summary = [
    `${comparison.matched.length} matched`, `${comparison.baseline_only.length} baseline only`,
    `${comparison.variant_only.length} selected run only`, `${comparison.outcome_changes.length} outcome changes`,
  ];
  if (comparison.group_changes.length) summary.push(`${comparison.group_changes.length} group changes`);
  if (comparison.split_changes.length) summary.push(`${comparison.split_changes.length} split changes`);
  byId("compare-summary").replaceChildren(...summary.map((label) => element("span", label)));
  byId("compare-metrics").replaceChildren(...report.metrics.map((definition) => {
    const item = comparison.metrics[definition.key];
    const row = element("tr");
    row.append(metricName(definition), metricValue(item.baseline, definition.unit), metricValue(item.variant, definition.unit),
      element("td", valueText(item.delta, definition.unit, true), "numeric"), element("td", pairCount(item.baseline), "numeric"));
    return row;
  }));
}

function options(control, values, placeholder) {
  const previous = control.value;
  control.replaceChildren(new Option(placeholder, ""), ...values.map(([key, label]) => new Option(label, key)));
  if (values.some(([key]) => key === previous)) control.value = previous;
}

function distinct(items, key) {
  const values = new Set(items.map(({ subject }) => subject[key]));
  return [...values].sort(collator.compare).map((value) => [value, value]);
}

function outcomeBadge(key) {
  return key ? element("span", outcomeNames.get(key), `outcome ${key}`) : element("span", "—");
}

function traceColumn(label, item) {
  const column = element("div");
  column.append(element("h3", label), element("pre", JSON.stringify(item.details, null, 2)));
  return column;
}

function caseRow(item, comparing) {
  const { selected, previous, subject } = item;
  const row = element("tr");
  const id = element("th", subject.id, "case-id");
  id.scope = "row";
  const status = element("td");
  status.append(outcomeBadge(selected?.outcome));
  row.append(id, element("td", subject.group), status);
  if (comparing) {
    const baselineStatus = element("td");
    baselineStatus.append(outcomeBadge(previous?.outcome));
    row.append(baselineStatus);
  }
  const action = element("td");
  const button = element("button", "Inspect");
  button.type = "button";
  button.setAttribute("aria-label", `Inspect ${subject.id}`);
  button.setAttribute("aria-expanded", "false");
  action.append(button);
  row.append(element("td", valueText(selected?.ms, "ms"), "numeric"), action);
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-expanded") === "true") {
      row.nextElementSibling.remove();
      button.setAttribute("aria-expanded", "false");
      button.textContent = "Inspect";
      return;
    }
    const trace = element("tr", undefined, "trace");
    const cell = element("td");
    cell.colSpan = comparing ? 6 : 5;
    const columns = element("div", undefined, "trace-columns");
    if (selected) columns.append(traceColumn("Selected case", selected));
    if (previous) columns.append(traceColumn("Baseline case", previous));
    cell.append(columns);
    trace.append(cell);
    row.after(trace);
    button.setAttribute("aria-expanded", "true");
    button.textContent = "Close";
  });
  return row;
}

function allCases(run, comparison) {
  const items = run.cases.map((selected) => ({ selected, subject: selected, previous: comparison && baselineCases.get(selected.id) }));
  if (comparison) {
    for (const id of comparison.baseline_only) {
      const previous = baselineCases.get(id);
      items.push({ previous, subject: previous });
    }
  }
  return items;
}

function matchingChange(mode, item) {
  switch (mode) {
    case "matched": return item.selected && item.previous;
    case "changed": return item.selected && item.previous && item.selected.outcome !== item.previous.outcome;
    case "baseline-only": return !item.selected;
    case "selected-only": return !item.previous;
    default: return true;
  }
}

function renderCases() {
  const comparison = report.comparisons[runPicker.value];
  const items = allCases(report.runs[runPicker.value], comparison);
  const search = byId("search").value.trim().toLocaleLowerCase();
  const group = byId("group-filter").value;
  const split = byId("split-filter").value;
  const outcome = byId("outcome-filter").value;
  const change = comparison ? byId("change-filter").value : "all";
  const filtered = items.filter((item) => {
    const { subject } = item;
    return (!group || subject.group === group) && (!split || subject.split === split) &&
      (!outcome || subject.outcome === outcome) && matchingChange(change, item) &&
      `${subject.id} ${subject.group}`.toLocaleLowerCase().includes(search);
  });
  const sortLatency = byId("sort-filter").value === "latency";
  filtered.sort((a, b) => {
    const latencyOrder = sortLatency ? (b.selected?.ms ?? -1) - (a.selected?.ms ?? -1) : 0;
    return latencyOrder || collator.compare(a.subject.id, b.subject.id);
  });
  byId("case-count").textContent = `${filtered.length} of ${items.length} cases`;
  const rows = filtered.map((item) => caseRow(item, Boolean(comparison)));
  if (!rows.length) {
    const row = element("tr");
    const empty = element("td", "No cases match these filters.", "empty");
    empty.colSpan = comparison ? 6 : 5;
    row.append(empty);
    rows.push(row);
  }
  byId("case-list").replaceChildren(...rows);
}

function renderRun() {
  const run = report.runs[runPicker.value];
  const comparison = report.comparisons[runPicker.value];
  const items = allCases(run, comparison);
  renderOverview(run);
  renderComparison(run, comparison);
  renderStandard(run, comparison);
  options(byId("group-filter"), distinct(items, "group"), "All groups");
  options(byId("split-filter"), distinct(items, "split"), "All splits");
  const outcomes = new Set(items.map(({ subject }) => subject.outcome));
  options(byId("outcome-filter"), [...outcomeNames].filter(([key]) => outcomes.has(key)), "All outcomes");
  byId("split-label").hidden = items.every(({ subject }) => subject.split === "Unrecorded");
  if (byId("split-label").hidden) byId("split-filter").value = "";
  byId("baseline-column").hidden = !comparison;
  byId("change-label").hidden = !comparison;
  if (!comparison) byId("change-filter").value = "all";
  renderCases();
}

runPicker.replaceChildren(...report.runs.map((run, index) => new Option(`${run.label} · ${run.source}`, index)));
runPicker.value = report.runs.length > 1 ? "1" : "0";
runPicker.addEventListener("change", renderRun);
byId("group-view").addEventListener("change", () => renderGroups(report.runs[runPicker.value]));
byId("search").addEventListener("input", renderCases);
for (const id of ["group-filter", "outcome-filter", "split-filter", "change-filter", "sort-filter"]) {
  byId(id).addEventListener("change", renderCases);
}
renderRun();
