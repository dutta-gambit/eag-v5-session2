// Fake chrome adapter for the CLI runner.
// Implements the same ctx interface the extension's real adapter provides,
// so the same tools.js runs in both places and logs are reproducible.

export function makeFakeChrome(fixture) {
  // Deep copy so tools can mutate (close/group) without touching the fixture.
  let tabs = fixture.tabs.map((t) => ({ ...t }));
  const pageText = fixture.pageText || {};
  const groups = [];

  return {
    async queryTabs() {
      return tabs.map((t) => ({ ...t }));
    },

    async getTab(id) {
      return tabs.find((t) => t.id === id) || null;
    },

    async getPageText(id) {
      const tab = tabs.find((t) => t.id === id);
      if (!tab) throw new Error(`Tab ${id} not found.`);
      if (tab.url.startsWith("chrome://")) {
        throw new Error(`Cannot read chrome:// pages (tab ${id}).`);
      }
      return pageText[id] || `Content of ${tab.title || tab.url}`;
    },

    async removeTabs(ids) {
      const set = new Set(ids);
      tabs = tabs.filter((t) => !set.has(t.id));
    },

    async groupTabs(ids, name, color) {
      const groupId = groups.length + 1;
      groups.push({ groupId, name, color: color || "grey", tabIds: ids });
      return groupId;
    },

    // For the runner to report final state.
    _state() {
      return { tabs, groups };
    },
  };
}
