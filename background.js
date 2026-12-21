chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('dashboard.html');
  // Never focus an unrelated tab if Chrome omits URL fields due to permissions.
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find(tab => tab.url === url || tab.pendingUrl === url);
  if (existing) {
    await chrome.windows.update(existing.windowId, {focused: true});
    await chrome.tabs.update(existing.id, {active: true});
  } else {
    await chrome.tabs.create({url});
  }
});
