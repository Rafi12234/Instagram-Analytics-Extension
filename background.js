chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('dashboard.html');
  // The extension's own tabs are visible without the broad tabs permission.
  const [existing] = await chrome.tabs.query({url});
  if (existing) {
    await chrome.windows.update(existing.windowId, {focused: true});
    await chrome.tabs.update(existing.id, {active: true});
  } else {
    await chrome.tabs.create({url});
  }
});
