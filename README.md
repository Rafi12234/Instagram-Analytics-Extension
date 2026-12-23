# Followback — Private Instagram Analytics

A Chrome Manifest V3 extension for your own Instagram account. It compares complete relationship snapshots locally to identify accounts that don't follow you back and lost mutual followers. No backend, API keys, passwords, login-cookie access, analytics SDKs or third-party server.

## Install in Chrome (Windows, macOS or Linux)

1. Download this repository using **Code → Download ZIP** and extract the ZIP to a permanent folder. Alternatively, run `git clone https://github.com/Rafi12234/Instagram-Analytics-Extension.git`.
2. Open `chrome://extensions/` in Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Pin **Followback** from the Extensions menu and click its icon to open the dashboard. No npm install or build is required.

## Use it

1. Log in to your own account on [instagram.com](https://www.instagram.com/). Set Instagram's display language to English for the live scan.
2. Enter your exact Instagram username in Followback, then click **Scan Instagram**. Approve the optional Instagram-only site access prompt.
3. Keep the opened Instagram tab available while your Followers and Following lists load. The live progress card shows collected and expected accounts, elapsed time and a cancel button. The tab closes on completion or cancellation; on an error it stays open for inspection. If a purple Followback prompt appears, click the requested Followers or Following control in Instagram. The scanner traverses the whole visible list even when the header count is reached early. It checks for additional rows and verifies mismatches with an extra pass. Both collected lists are saved automatically even if counts differ, clearly marked as partial.
4. Open **Not following back** to see people you follow who do not follow you. **Lost follow-backs** shows people who were mutual in a previous snapshot, have since stopped following you, and are still followed by you.
5. Scan again later to detect changes. **History** records detected additions/removals, when we observed them, and verified individual unfollows.
6. On **Not following back**, click **Unfollow all (N)** at the top of the dashboard. There are no individual unfollow buttons. The confirmation covers the entire collected non-followback list, regardless of search or page. Review it carefully: incomplete follower scans or changes since the last scan can produce false positives. The extension processes one account at a time using the actual profile, skips a profile that explicitly displays Follows you (the absence of that label is not proof), and reconciles accounts already not followed. Each Instagram-confirmed unfollow is saved immediately. Use **Stop after current** to cancel safely. Any restriction, account mismatch, or ambiguous action stops the queue without retries; the remaining accounts stay in the list. Keep the dashboard open until it finishes. No scheduled or concurrent mutations, no rate-limit bypass. Instagram may restrict this activity.

## Updating to version 1.0.8

If updating an already installed copy, overwrite the files in the same unpacked extension folder and click **Reload** on its card at `chrome://extensions/`. Reopen the dashboard; its local history remains intact. Version 1.0.8 replaces individual buttons with a confirmed, sequential bulk unfollow action and a stop/progress panel. Version 1.0.7 automatically uses the collected accounts when the visible list has been traversed and verified but the count still differs. A partial scan never replaces the complete historical baseline; uncertain non-followbacks and possible lost follow-backs are labeled, and uncertain unfollows require confirmation. Version 1.0.6 adds a local diagnostic for count mismatches. Version 1.0.5 addresses an observed Instagram UI glitch: a real account in the Following popup may show a blue **Follow** button while its actual profile shows **Following**. Scanning now uses membership in the verified list, not the unreliable popup action label. It excludes explicitly labeled suggested-account sections, captures linkless rows when avatar usernames and visible labels agree, and reports inconsistent button labels without throwing away actual list members. Individual unfollows verify the actual target profile instead of clicking stale popup buttons. The extension still has no fixed total scanning timeout, uses overlapping scrolling and a verification pass, and preserves complete history separately from collected scans. If the website doesn't expose enough accounts, import the official ZIP directly on-device instead.

## Diagnose a scan that stops short

If the progress popup is waiting with a count mismatch, let the reverse/forward verification pass finish. The collected scan is saved automatically and the diagnostic is available on the dashboard. You can also click **Save diagnostic** to stop early for diagnosis only. The dashboard saves the collected usernames, expected total and unverified candidate links locally, separately from your snapshots. No false unfollow events are created.

Obtain a complete, all-time official Instagram JSON export of Followers and following for the same account, as close to the scan time as possible. Select its ZIP or the relationship JSON files under Import, then click **Compare scan with export** in the diagnostic card (not Import snapshot). The report shows exact usernames absent from the scan, usernames only in the scan, and missing usernames whose links were seen but not verified. If the scan and export contain identical usernames despite the displayed count difference, this suggests a count mismatch. Otherwise differences can arise from scan extraction, Instagram's list rendering or changes between capture times; a comparison cannot prove the cause for every account. The report does not update your snapshots. Reset local data removes the saved diagnostic as well.

## If scanning fails

Instagram changes its website layout, may show rounded counts, and may limit activity. The scanner uses the visible English-language web interface only; it will stop instead of bypassing restrictions or guessing incomplete results. If a count is rounded, you may enter the exact current number under **Import exported data or use exact counts**. Never guess a rounded value.

If the progress panel reports fewer accounts than the profile total even after the verification pass, this is not a complete snapshot. The visible Instagram list and the displayed profile count may not agree, or a layout may still hide entries from the scanner. Incomplete results are useful for comparisons of collected members only; apparent non-followbacks and lost follow-backs are uncertain when the relevant list differs from its expected count. Import a complete all-time export for a verified baseline. A blue Follow button in the Following popup is known to be unreliable: the actual profile may still show Following. The scanner retains such verified list members and reports the discrepancy rather than using the button as a membership test.

A supported fallback works without Instagram page access:

1. In Instagram's Accounts Center, open **Your information and permissions → Export your information** (wording may vary).
2. Request a full **all-time** JSON export of followers and following for your own Instagram account.
3. Select the single official ZIP directly in Followback, or extract it and select every `followers_*.json` (or `followers.json`) and `following.json` from the same export. ZIP parsing happens locally and reads only relationship JSON entries. No other archive content or server upload is needed.
4. Enter your real export snapshot date/time, then click **Import snapshot**.
5. Later imports must be from newer exports. Include every numbered file; missing trailing files cannot be detected from the filenames alone, so make sure you select all files before importing.

## Privacy and limitations

- Your first complete snapshot is a baseline. The extension cannot discover who unfollowed you before that baseline or the exact moment a change occurred between scans. Deleted or renamed accounts can look like removals, and a follower lost and regained between checks may not be detected.
- Data is stored in `chrome.storage.local`, not synced to GitHub or another cloud service. Deleting the extension or resetting local data may remove all history. The local JSON backup contains private data; keep it secure. Profile image URLs, when available, point to Meta's own image CDN and may expire; refreshing them can make a request to that CDN.
- The extension is intended for your own account only. It verifies the Edit profile control before any live scan/action and locks saved data to one username. It never reads your password or cookies.
- The extension uses optional access only to `https://www.instagram.com/*`. No broad browser history or other-site access. Export import works without that access.
- Instagram's terms and restrictions apply, and web-interface automation can trigger account limits. Bulk operations may trigger account restrictions; review the target list and stop if Instagram displays a restriction. Followback stops automatically on a detected restriction, does not retry blocked actions and does not bypass platform controls. No claim of approval from Instagram or guaranteed compatibility.
- Live Instagram account integration needs testing on your own account; the included tests use fabricated relationship data and local fixture pages. No real Instagram account or relationships were modified during development.

## Development

`npm test` runs the pure snapshot/export logic tests using Node.js 20 or later. `npm run check` checks module syntax. An optional browser smoke test is provided: run `npm install --no-save playwright`, `npx playwright install chromium`, and `node tests/browser-smoke.cjs`. The test suite covers data, simulated DOM, count diagnostics and local ZIP reading. The browser smoke test uses fabricated pages, never a live Instagram account.

- `manifest.json` — Chrome extension configuration
- `background.js` — opens the dashboard
- `dashboard.html/css/js` — local dashboard and Chrome APIs
- `core.js` — normalization, comparisons, history and JSON import
- `instagram.js` — visible Instagram UI scanner and individual action adapter
- `zip.js` — browser-local selective Instagram export ZIP reader
