// Side-by-side table of one release per family. Data and helpers come from releases.js.
const table = $("compare");
const chosen = {}; // family -> model id picked in the dropdown

function draw() {
  const columns = Object.keys(FAMILIES).map(family => {
    const all = familyModels(family);
    return { family, all, model: all.find(m => m.id === chosen[family]) || mainModel(family) };
  }).filter(c => c.model);

  if (!columns.length) {
    table.innerHTML = '<tbody><tr><td>Releases are not available yet. Check your internet connection, then press Refresh.</td></tr></tbody>';
    return;
  }

  const head = columns.map(({ family, all, model }) => `<th scope="col">
    <span class="maker">${esc(family)} · ${esc(FAMILIES[family].maker)}</span>
    <select data-family="${esc(family)}" aria-label="${esc(family)} release">
      ${all.map(m => `<option value="${esc(m.id)}"${m.id === model.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}
    </select>
    ${model.manual ? '<span class="badge old">Added by hand</span>' : ""}
    ${model.deprecated ? '<span class="badge old">Deprecated</span>' : ""}
  </th>`).join("");

  table.innerHTML = `<thead><tr><td></td>${head}</tr></thead><tbody>${specRows(columns.map(c => c.model))}</tbody>`;
}

table.addEventListener("change", e => {
  const family = e.target.dataset.family;
  chosen[family] = e.target.value;
  draw();
  table.querySelector(`select[data-family="${family}"]`).focus();
});

window.onReleases = draw;
draw();
