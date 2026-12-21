// Tab Debt Agent — service worker.
// Keeps the toolbar badge showing the raw tab count.

async function updateBadge() {
  const tabs = await chrome.tabs.query({});
  const count = tabs.length;

  let color = "#22c55e";
  if (count > 25) color = "#ef4444";
  else if (count > 10) color = "#f59e0b";

  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text: String(count) });
}

chrome.tabs.onCreated.addListener(updateBadge);
chrome.tabs.onRemoved.addListener(updateBadge);
chrome.tabs.onUpdated.addListener(updateBadge);
chrome.tabs.onReplaced.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);

updateBadge();
