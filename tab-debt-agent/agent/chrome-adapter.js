// Real chrome adapter for the extension.
// Implements the same ctx interface as fake-chrome.js so tools.js is shared.

export function makeChromeAdapter() {
  return {
    async queryTabs() {
      return chrome.tabs.query({});
    },

    async getTab(id) {
      try {
        return await chrome.tabs.get(id);
      } catch {
        return null;
      }
    },

    async getPageText(id) {
      const tab = await chrome.tabs.get(id);
      if (!tab) throw new Error(`Tab ${id} not found.`);

      const url = tab.url || "";
      if (url.startsWith("chrome://") || url.startsWith("chrome-extension://")) {
        throw new Error(`Cannot read chrome:// pages (tab ${id}).`);
      }

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: id },
          func: () => document.body?.innerText || "",
        });
        return results?.[0]?.result || "";
      } catch (e) {
        throw new Error(
          `Could not read tab ${id} (${url}). The page may be restricted or not loaded. ${e.message}`
        );
      }
    },

    async removeTabs(ids) {
      await chrome.tabs.remove(ids);
    },

    async groupTabs(ids, name, color) {
      const groupId = await chrome.tabs.group({ tabIds: ids });
      await chrome.tabGroups.update(groupId, {
        title: name,
        color: color || "grey",
      });
      return groupId;
    },
  };
}
