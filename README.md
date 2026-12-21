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
3. Keep the opened Instagram tab available while your Followers and Following lists load. The live progress card shows collected and expected accounts, elapsed time and a cancel button. The tab closes on completion or cancellation; on an error it stays open for inspection. If a purple Followback prompt appears, click the requested Followers or Following control in Instagram. The dashboard saves a snapshot only when both list totals match their expected counts.
4. Open **Not following back** to see people you follow who do not follow you. **Lost follow-backs** shows people who were mutual in a previous snapshot, have since stopped following you, and are still followed by you.
5. Scan again later to detect changes. **History** records detected additions/removals, when we observed them, and verified individual unfollows.
6. Click **Unfollow** next to an account in either main category. The extension opens your own Following list, locates the exact username and clicks its Following control. When Instagram presents an unambiguous confirmation containing that username, it clicks Unfollow. If Instagram's confirmation cannot be safely identified, review and finish in the opened Instagram tab, then scan again. It only removes the account from the local list if a visible Follow/Follow Back button verifies the change. No bulk unfollows, scheduled mutations or retries.

## Updating to version 1.0.4

If updating an already installed copy, overwrite the files in the same unpacked extension folder and click **Reload** on its card at `chrome://extensions/`. Reopen the dashboard; its local history remains intact. Version 1.0.4 highlights and refuses contradictory Follow, Follow Back and Requested rows in the Following list, while correctly permitting those labels in the Followers list. It also checks an explicitly different signed-in account in the visible navigation. It includes broader relationship-row detection, smaller overlapping scroll steps, live DOM mutation capture, and a reverse/forward verification pass if the list reaches its visible bottom before the expected count. It also removes the four-minute total scan timeout and the short no-progress cutoff. A live card on the Instagram tab and another progress panel on the dashboard show current counts, stage and elapsed time. If Instagram stops loading more accounts, the scan waits and shows a warning; use the Cancel scan button if necessary. A scan still stops for restrictions, navigation errors or inconsistent totals, and no partial result is saved.

## If scanning fails

Instagram changes its website layout, may show rounded counts, and may limit activity. The scanner uses the visible English-language web interface only; it will stop instead of bypassing restrictions or guessing incomplete results. If a count is rounded, you may enter the exact current number under **Import exported data or use exact counts**. Never guess a rounded value.

If the progress panel reports fewer accounts than the profile total even after the verification pass, this is not a complete snapshot. The visible Instagram list and the displayed profile count may not agree, or a layout may still hide entries from the scanner. Do not use incomplete lists to infer unfollowers; import a complete all-time export instead. In your own Following popup, a blue Follow button is contradictory to the expected following state. The extension excludes such rows instead of padding its results. They may appear because of a source inconsistency or because the active account differs from the viewed profile. The action label in the Followers list is not a test of the incoming relationship.

A supported fallback works without Instagram page access:

1. In Instagram's Accounts Center, open **Your information and permissions → Export your information** (wording may vary).
2. Request a full **all-time** JSON export of followers and following for your own Instagram account.
3. Extract the export, locate the followers_and_following folder, select every `followers_*.json` (or `followers.json`) and `following.json` from the same export. You don't need to upload the rest of your account information.
4. Enter your real export snapshot date/time, then click **Import snapshot**.
5. Later imports must be from newer exports. Include every numbered file; missing trailing files cannot be detected from the filenames alone, so make sure you select all files before importing.

## Privacy and limitations

- Your first complete snapshot is a baseline. The extension cannot discover who unfollowed you before that baseline or the exact moment a change occurred between scans. Deleted or renamed accounts can look like removals, and a follower lost and regained between checks may not be detected.
- Data is stored in `chrome.storage.local`, not synced to GitHub or another cloud service. Deleting the extension or resetting local data may remove all history. The local JSON backup contains private data; keep it secure. Profile image URLs, when available, point to Meta's own image CDN and may expire; refreshing them can make a request to that CDN.
- The extension is intended for your own account only. It verifies the Edit profile control before any live scan/action and locks saved data to one username. It never reads your password or cookies.
- The extension uses optional access only to `https://www.instagram.com/*`. No broad browser history or other-site access. Export import works without that access.
- Instagram's terms and restrictions apply, and web-interface automation can trigger account limits. Don't use this extension to make frequent requests or automate batches. Stop if Instagram shows a restriction. No claim of approval from Instagram or guaranteed compatibility.
- Live Instagram account integration needs testing on your own account; the included tests use fabricated relationship data and local fixture pages. No real Instagram account or relationships were modified during development.

## Development

`npm test` runs the pure snapshot/export logic tests using Node.js 20 or later. `npm run check` checks module syntax. An optional browser smoke test is provided: run `npm install --no-save playwright`, `npx playwright install chromium`, and `node tests/browser-smoke.cjs`. The 24 data and simulated DOM tests plus syntax checks passed in the development workspace; its Chromium binary was missing so the browser smoke test could not run there.

- `manifest.json` — Chrome extension configuration
- `background.js` — opens the dashboard
- `dashboard.html/css/js` — local dashboard and Chrome APIs
- `core.js` — normalization, comparisons, history and JSON import
- `instagram.js` — visible Instagram UI scanner and individual action adapter
