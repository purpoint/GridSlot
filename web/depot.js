const el = id => document.getElementById(id);
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const kw = watts => number.format(watts / 1000);
const kwh = wattMinutes => number.format(wattMinutes / 60000);

function renderDepot({ id, scenario }) {
  const { vans, chargers, depotPowerLimitWatts } = scenario;
  el("reference").textContent = "Scenario / " + id.slice(0, 8);
  el("fleet").textContent = number.format(vans.length);
  el("count").textContent = number.format(chargers.length);
  el("limit").textContent = kw(depotPowerLimitWatts);
  el("energy").textContent = kwh(vans.reduce((sum, van) => sum + van.requiredEnergyWattMinutes, 0));

  const outages = chargers.map(charger => new Set(charger.unavailableSlots));
  let finalSlot = 0;
  for (const slots of outages) {
    for (const slot of slots) finalSlot = Math.max(finalSlot, slot);
  }
  for (const van of vans) finalSlot = Math.max(finalSlot, van.arrivalSlot, van.departureSlot);
  // Open on the first slot of peak yard occupancy so the initial view shows the fleet.
  const change = new Int32Array(finalSlot + 1);
  for (const van of vans) {
    if (van.departureSlot <= van.arrivalSlot) continue;
    change[van.arrivalSlot]++;
    change[van.departureSlot]--;
  }
  const timeline = el("slot");
  timeline.max = finalSlot;
  let peak = 0, occupancy = 0, peakSlot = 0;
  for (let slot = 0; slot <= finalSlot; slot++) {
    occupancy += change[slot];
    if (occupancy > peak) { peak = occupancy; peakSlot = slot; }
  }
  timeline.value = peakSlot;
  let selected = 0;
  const buttons = chargers.map((charger, index) => {
    const button = document.createElement("button");
    button.className = "bay";
    const label = document.createElement("b");
    label.textContent = String(index + 1).padStart(2, "0");
    const rating = document.createElement("span");
    rating.textContent = kw(charger.powerWatts) + " kW";
    button.append(label, rating);
    button.onclick = () => { selected = index; drawBays(); };
    el(index < Math.ceil(chargers.length / 2) ? "north" : "south").append(button);
    return button;
  });

  function drawBays() {
    const slot = Number(timeline.value);
    let available = 0;
    for (const [index, button] of buttons.entries()) {
      const charger = chargers[index];
      const offline = outages[index].has(slot);
      const description = charger.id + " · " + kw(charger.powerWatts) + " kW · " + (offline ? "Outage" : "Available");
      button.setAttribute("aria-label", description);
      button.setAttribute("aria-pressed", String(index === selected));
      button.classList.toggle("offline", offline);
      if (index === selected) el("detail").textContent = description;
      if (!offline) available++;
    }
    if (!buttons.length) el("detail").textContent = "No chargers in this depot.";
    el("available").textContent = available + " of " + chargers.length + " available";
  }

  function drawManifest() {
    const slot = Number(timeline.value);
    const rows = document.createDocumentFragment();
    let present = 0;
    for (const van of vans) {
      const here = van.arrivalSlot <= slot && slot < van.departureSlot;
      if (here) present++;
      if (!here && el("inYard").checked) continue;
      const row = document.createElement("tr");
      const status = here ? "In yard" : slot >= van.departureSlot ? "Departed" : "Expected";
      for (const value of [van.id, van.arrivalSlot, van.departureSlot, kwh(van.requiredEnergyWattMinutes) + " kWh", status]) {
        const cell = row.insertCell();
        cell.textContent = value;
      }
      row.lastElementChild.classList.toggle("here", here);
      rows.append(row);
    }
    el("empty").hidden = rows.childElementCount > 0;
    el("vans").replaceChildren(rows);
    el("present").textContent = present + " of " + vans.length + " vans in yard";
  }

  function drawSlot() {
    const slot = Number(timeline.value);
    const minutes = slot * 15;
    el("slotLabel").textContent = "Slot " + slot + " · " + Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2, "0") + "m elapsed";
    el("prev").disabled = slot === 0;
    el("next").disabled = slot === finalSlot;
    drawBays();
    drawManifest();
  }
  timeline.oninput = drawSlot;
  el("prev").onclick = () => { timeline.stepDown(); drawSlot(); };
  el("next").onclick = () => { timeline.stepUp(); drawSlot(); };
  el("inYard").onchange = drawManifest;
  drawSlot();
  el("sheet").hidden = false;
}

async function loadDepot() {
  const id = location.pathname.split("/").pop();
  const response = await fetch("/scenarios/" + encodeURIComponent(id), {
    headers: { Accept: "application/json" }, cache: "no-store"
  });
  if (response.status === 401) throw new Error("Sign in through My workspace to open this depot.");
  if (response.status === 404 || response.status === 400) throw new Error("This depot is unavailable in your workspace.");
  if (!response.ok) throw new Error("The depot could not be loaded. Reload to try again.");
  renderDepot(await response.json());
}

loadDepot().catch(error => { el("reference").textContent = error.message; });
