const el = id => document.getElementById(id);
let registering = false;
async function api(path, body) {
  const options = body === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  };
  const response = await fetch(path, { ...options, cache: "no-store" });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

async function refresh() {
  const { username } = await api("/auth/me");
  el("credentials").hidden = Boolean(username);
  el("privatePanel").hidden = !username;
  el("handle").textContent = username || "";
  el("saved").replaceChildren();
  if (!username) return;
  const scenarios = await api("/scenarios");
  for (const { id, scenario } of scenarios) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "/scenarios/" + encodeURIComponent(id);
    link.textContent = scenario.vans.length + " vans · " + scenario.chargers.length + " chargers · " + id.slice(0, 8);
    item.append(link);
    el("saved").append(item);
  }
  if (!scenarios.length) el("saved").textContent = "Your saved depots will appear here.";
}

function setMode(create) {
  registering = create;
  el("submit").textContent = create ? "Create account" : "Sign in";
  el("switch").textContent = create ? "Use an existing account" : "Create an account";
  el("hint").hidden = !create;
  el("credentials").elements.password.autocomplete = create ? "new-password" : "current-password";
  el("credentials").elements.password.minLength = create ? 15 : 1;
  el("status").textContent = "";
}

async function perform(button, action) {
  button.disabled = true;
  try {
    el("status").textContent = "";
    await action();
  } catch (error) {
    el("status").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

el("switch").onclick = () => setMode(!registering);
el("credentials").onsubmit = event => {
  event.preventDefault();
  return perform(el("submit"), async () => {
    await api(registering ? "/auth/register" : "/auth/login", Object.fromEntries(new FormData(event.target)));
    event.target.reset();
    setMode(false);
    await refresh();
  });
};
el("save").onclick = () => perform(el("save"), async () => {
  await api("/scenarios", depot.scenario);
  await refresh();
  el("status").textContent = "Scenario saved.";
});
el("logout").onclick = () => perform(el("logout"), async () => {
  await api("/auth/logout", {});
  await refresh();
});
refresh().catch(error => { el("status").textContent = error.message; });
