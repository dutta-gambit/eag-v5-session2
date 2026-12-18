const fields = {
  openrouterKey: document.getElementById("openrouterKey"),
  geminiKey: document.getElementById("geminiKey"),
  anthropicKey: document.getElementById("anthropicKey"),
};
const saveBtn = document.getElementById("saveBtn");
const savedMsg = document.getElementById("savedMsg");

async function load() {
  const data = await chrome.storage.local.get(Object.keys(fields));
  for (const [key, el] of Object.entries(fields)) {
    el.value = data[key] || "";
  }
}

saveBtn.addEventListener("click", async () => {
  const payload = {};
  for (const [key, el] of Object.entries(fields)) {
    payload[key] = el.value.trim();
  }
  await chrome.storage.local.set(payload);
  savedMsg.classList.add("show");
  setTimeout(() => savedMsg.classList.remove("show"), 1600);
});

load();
