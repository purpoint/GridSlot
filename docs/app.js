const $ = id => document.getElementById(id);
const policies = { arrival: "Arrival order", deadline: "Deadline aware" };
const medianMs = { arrival: "0.063", deadline: "0.084" }; // Recorded seed 42 run in HANDOFF.md.
let selectedBay = 0;
let guideStep = 0;
const pad = number => String(number).padStart(2, "0");

const bays = depot.scenario.chargers.map((charger, index) => {
  const button = document.createElement("button");
  button.innerHTML = "<b>" + pad(index + 1) + "</b><span></span>";
  $(index < 10 ? "north" : "south").append(button);
  button.onclick = () => {
    selectedBay = index;
    render();
  };
  return button;
});

function render() {
  const policy = $("policy").value;
  const phase = $("phase").value;
  const slot = Number($("slot").value);
  const plan = depot.plans[policy][phase];
  $("slot").max = plan.grid[0].length - 1;
  let powerWatts = 0;
  bays.forEach((button, index) => {
    const charger = depot.scenario.chargers[index];
    const van = plan.grid[index][slot];
    const offline = phase === "revised" && depot.outages[index].includes(slot);
    const state = offline ? "Outage" : van || "Idle";
    if (van) powerWatts += charger.powerWatts;
    button.className = "bay " + (offline ? "offline" : van ? "charging" : "idle");
    button.lastElementChild.textContent = state;
    const detail = "Bay " + pad(index + 1) + " · " + charger.powerWatts / 1000 + " kW charger · " + state;
    button.setAttribute("aria-label", detail);
    button.setAttribute("aria-pressed", index === selectedBay);
    if (index === selectedBay) $("bayDetail").textContent = detail;
  });
  $("power").textContent = powerWatts / 1000 + " / 150 kW drawn";
  $("slotLabel").textContent = "Slot " + slot + " · " + Math.floor(slot / 4) + "h " + pad(slot % 4 * 15) + "m elapsed";
  $("prevSlot").disabled = slot === 0;
  $("nextSlot").disabled = slot === Number($("slot").max);
  document.querySelector(".events").hidden = phase === "initial";
  document.querySelectorAll("[data-slot]").forEach(button => button.disabled = Number(button.dataset.slot) === slot);

  $("rows").innerHTML = Object.entries(policies).map(([key, name]) => {
    const m = depot.plans[key][phase].metrics;
    const time = phase === "revised" ? medianMs[key] + " ms" : "—";
    return '<tr class="' + (key === policy ? "active" : "") + '"><td>' + name + "</td><td>" +
      m.onTimeDepartures + "/80</td><td>" + (m.energyShortfallWattMinutes / 60000).toFixed(2) +
      " kWh</td><td>" + m.peakPowerWatts / 1000 + " kW</td><td>" + time + "</td></tr>";
  }).join("");
  const a = depot.plans.arrival[phase].metrics;
  const b = depot.plans.deadline[phase].metrics;
  $("takeaway").textContent = "Arrival order gets " + (a.onTimeDepartures - b.onTimeDepartures) +
    " more vans to target. Prioritizing deadlines cuts total shortfall by " +
    ((a.energyShortfallWattMinutes - b.energyShortfallWattMinutes) / 60000).toFixed(2) + " kWh.";
}

function setSlot(slot) {
  $("slot").value = slot;
  render();
}
$("prevSlot").onclick = () => setSlot(Number($("slot").value) - 1);
$("nextSlot").onclick = () => setSlot(Number($("slot").value) + 1);
document.querySelectorAll("[data-slot]").forEach(button => button.onclick = () => setSlot(Number(button.dataset.slot)));
$("slot").oninput = render;
$("policy").onchange = $("phase").onchange = render;

const steps = [
  [15, "arrival", "A shared power budget", "Eighty vans share these twenty bays. In each 15-minute slot the scheduler assigns chargers within the 150 kW depot limit."],
  [16, "arrival", "Half the yard goes offline", "The striped bays are unavailable for two hours. GridSlot credits all completed sessions and reschedules only the remaining energy."],
  [24, "deadline", "The chargers return", "All bays are available again. Compare the full-shift results below. Arrival order meets more targets on this run, while prioritizing deadlines leaves less energy undelivered."],
  [24, "deadline", "How the result is verified", "An independent validator checks power, bookings and availability. The simulator totals each van’s energy, and the Fastify API can save the plan and its completed history in PostgreSQL."]
];
function showStep() {
  const [slot, policy, title, copy] = steps[guideStep];
  $("guidePanel").hidden = false;
  $("guideTitle").textContent = (guideStep + 1) + " / 4 · " + title;
  $("guideCopy").textContent = copy;
  $("phase").value = "revised";
  $("policy").value = policy;
  $("next").textContent = guideStep === steps.length - 1 ? "Finish" : "Next";
  setSlot(slot);
}
$("guide").onclick = () => { guideStep = 0; showStep(); $("next").focus(); };
$("close").onclick = () => { $("guidePanel").hidden = true; $("guide").focus(); };
$("next").onclick = () => {
  if (++guideStep < steps.length) showStep();
  else $("close").click();
};
render();
