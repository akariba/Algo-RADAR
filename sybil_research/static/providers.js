const el = (s) => document.getElementById(s),
  cards = [...document.querySelectorAll("article")],
  picks = [...document.querySelectorAll(".pick")];
let comparing = false;
function refresh() {
  let query = el("q").value.trim().toLowerCase(),
    group = el("group").value,
    count = 0,
    chosen = picks.filter((i) => i.checked).length;
  if (!chosen) comparing = false;
  cards.forEach((c, i) => {
    const eligible =
      group === "All sources" ||
      group === c.dataset.group ||
      (group === "First review" && c.dataset.core === "1");
    c.hidden = comparing
      ? !picks[i].checked
      : !(
          eligible &&
          query
            .split(/\s+/)
            .every((word) => c.textContent.toLowerCase().includes(word))
        );
    picks[i].disabled = chosen >= 3 && !picks[i].checked;
    if (!c.hidden) count++;
  });
  el("compare").disabled = !chosen;
  el("compare").textContent = comparing
    ? "Show directory"
    : "Compare (" + chosen + ")";
  el("info").textContent = count
    ? count +
      " of " +
      cards.length +
      " sources  /  select up to three to compare"
    : "No sources match. Clear a filter or try a different term.";
}
el("compare").onclick = () => {
  comparing = !comparing;
  refresh();
};
el("reset").onclick = () => {
  el("q").value = "";
  el("group").selectedIndex = 0;
  picks.forEach((i) => (i.checked = false));
  refresh();
};
el("q").oninput = el("group").onchange = () => {
  comparing = false;
  refresh();
};
picks.forEach((i) => (i.onchange = refresh));
refresh();
