# Uzero Privacy Policy

**Effective date:** 2026-11-28

> **Short version.** Uzero keeps your Google account list, settings, usage counts and private rating on your device. It never sees your passwords. If you sign up for new-tool emails, Anvil Nine receives the address and choices you submit.

This policy covers the Uzero browser extension ("Uzero") for Chrome, Edge, Firefox and Safari. "We" and "us" mean anvilnine, the developer of Uzero. "You" means the person who uses it.

## 1. The data Uzero uses

Uzero uses the data below to show and order your Google accounts and remember your choices.

| Data | Where it comes from | Why Uzero needs it |
|---|---|---|
| Email, name, profile photo link and sign-in position of each Google account that is signed in to your browser | Google, at `accounts.google.com` | To show your accounts and their order |
| Google tab addresses | Your browser | Switch a tab when you ask. In Safari, find a normal Google tab for account-list requests and the reorder guide. |
| Your order, labels, colors and settings | You | To remember your choices |
| Counts of what Uzero did for you: links Pin opened, tabs you switched, reorders you finished | Uzero, as you use it | To show you these numbers in Uzero's settings |
| Private rating and review prompt status | Your rating, if you give one, and whether the prompt was shown or dismissed | To remember your response on this device |

Uzero does **not** use or collect:
- passwords, 2-Step Verification codes, or any other sign-in secret;
- the content of your email, files, calendar or any other Google service;
- your browsing history;
- your location, contacts, or device identifiers.

Safari exposes tab addresses through its `tabs` permission. Uzero checks them to find eligible Google tabs and detect when a reorder tab navigates away. It does not persist non-Google addresses.

## 2. Where your data is kept

Your account information, usage counts, settings and private ratings stay **on your device**, in the browser’s extension storage.

- **Kept until you remove it:** your order, labels, colors, settings, the counts listed above, your private rating or review prompt status, and a copy of the account list. The Chrome, Edge and Firefox popup keeps one more copy of that list in its own page storage, so it opens fast. Safari does not use that popup cache.
- **Deleted when the browser closes:** the progress of a reorder, and short-term status.

Anvil Nine keeps the email address and consent choices you submit through the optional signup. The extension does not save the signup address.

## 3. What Uzero sends over the network

Uzero connects to Google for account features.

1. **Your account list.** Uzero asks `accounts.google.com` for the list of accounts that are signed in. Your browser adds your existing Google cookies to this request, the same as when Google's own account menu loads. Uzero does not read or store those cookies.
2. **Profile photos.** The popup shows each account's photo from Google's image servers. These requests send no referrer.
3. **Google pages you open.** When you switch accounts, use Pin mode or reorder, Uzero opens or changes Google pages in your browser. Google's own [Privacy Policy](https://policies.google.com/privacy) applies to those pages.

If you choose **Get new tools by email** and submit the form in Settings, Uzero sends the address you enter, your optional Anvil Nine newsletter choice and the extension signup source over HTTPS to `join.anvilnine.com`. Anvil Nine records the email and your consent choices. On Safari, or if inline signup is unavailable, you can use the [website signup](https://uzero.app/updates/). The form leaves your Google account information, usage counts and private rating on your device.

The extension has no analytics, ads, trackers, crash reports or remote code. The [website privacy policy](https://uzero.app/privacy/) covers the Uzero website.

## 4. Things that happen only when you click

- **Copy:** the Copy button puts an email address on your clipboard.
- **Export settings:** saves a file to a place you choose. The file holds your order, labels, colors and settings.
- **Import settings:** reads a file you choose, on your device.

## 5. Passwords and signing in

Uzero **never** types, fills, reads or stores passwords. You type every password on Google's own page. During a reorder, Uzero opens Google's own sign-out and sign-in pages and checks which accounts are signed in.

Chrome, Edge and Firefox do not add scripts to Google's sign-in pages. Safari uses a script in an existing normal Google tab to request the account list. When you choose the sign-in overlay in Safari settings and start a reorder, Uzero also injects a guide into that reorder's `accounts.google.com` tab. The guide uses an extension-origin iframe and does not read or fill Google's form fields. The content script receives only authorization to show the guide, never the account list. The overlay is removed when the reorder finishes, is cancelled or expires, or when the tab navigates away. The default Safari guide is a separate window.

## 6. Permissions, and why

| Permission | Why |
|---|---|
| Access to the Google sites listed in the appendix | Read your account list. Open Google links in the account you pick. Nothing else. |
| `declarativeNetRequestWithHostAccess` | Add the account number to Google links (Pin mode). This happens inside your browser. |
| `storage` | Save your order, labels and settings on this device. |
| `alarms` | Refresh the account list every 15 minutes while Pin mode is on. |
| `sidePanel` (Chrome) | Show the reorder steps next to Google's sign-in page. |
| `webRequest`, `webRequestBlocking` (Firefox only) | Let Uzero's own account-list request reach Google. |
| Optional access to `join.anvilnine.com` (Chrome, Edge and Firefox) | Submit your email and consent choices when you choose to sign up. |
| `tabs` (Safari only) | Find eligible normal Google tabs and verify that private tabs are excluded. |
| `scripting` (Safari only) | Request the account list through an existing normal Google tab. Show the optional reorder overlay on the current Google sign-in tab. |

Uzero does not ask for access to all websites, cookies, or downloads. Chrome, Edge and Firefox do not request the `tabs` permission. Safari does request it for the checks described above. Safari rejects private tabs and tabs whose privacy status it cannot verify for account discovery, messages, tab switching, page creation and the reorder guide. These checks remain in place even if you allow the extension in Private Browsing.

**Safari Private Browsing is unsupported.** Leave **Allow in Private Browsing** off in Safari settings > Extensions > Uzero. Pin and per-service Pin work in regular browsing only after Safari's `extension.isAllowedIncognitoAccess()` returns exactly `false`. If access is on, unknown, unavailable or fails to check, Uzero pauses Pin, tries to remove existing redirect and loop rules, and shows an instruction to turn private access off and reopen Uzero or refresh. Saved Pin preferences remain on your device. Rule-installation and removal errors are shown separately from account-list errors.

Safari's redirect rules cannot be limited to normal windows. Enabling private access can make Safari apply already-installed Pin redirects in private windows before Uzero detects the change and pauses Pin. Uzero rechecks on worker startup, rule updates, normal UI state/refresh/preference requests and supported permission/focus wakeups. These are permission snapshots, not an atomic guarantee against later changes. Uzero does not promise immediate detection or that private navigation is unaffected when private access is enabled.

The exact Google sites Uzero can access are listed in the appendix below.

## 7. How long data is kept, and how to delete it

Your local data stays until you delete it.
- **Remove one label or color:** change it in Uzero's settings.
- **Clear the counts:** press "Reset numbers" in Uzero's settings.
- **Delete local extension data:** uninstall Uzero. The browser deletes all of Uzero’s storage.

Uninstalling removes local data. To remove your email signup, contact us at the address below.

## 8. Your rights

Data protection laws (for example the GDPR in the EU and UK, the CCPA in California, and the Data Privacy Act in the Philippines) give you rights to access, correct, delete and move your data. You can manage local data directly in Uzero or remove it by uninstalling the extension. To access, correct or remove your email signup data, contact us at the address below. We do not sell or "share" personal information, as those words are used in the CCPA.

## 9. Children

Uzero is for people who are at least 13 and meet the minimum age in their country.

## 10. Security

Uzero asks for as few permissions as it can. It checks every internal message, loads no remote code, and keeps your data out of web pages. No software is fully secure. Keep your browser and operating system up to date.

## 11. Google API data and store policies

Uzero's use of information received from Google follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/), including the Limited Use requirements. On Firefox, Uzero declares no required data collection. It asks for optional permission to collect personally identifying information when you submit the signup form in Settings.

Uzero is an independent project. It is not made, endorsed or supported by Google. Google, Gmail and Google Drive are trademarks of Google LLC.

## 12. Tips and purchases

We aren't accepting tips for Uzero. The extension doesn't ask for billing details or send us a purchase history.

Uzero for Safari hasn't launched yet. When it does, Apple will handle App Store purchases. We won't receive your card details.

## 13. Changes to this policy

If this policy changes, we update the effective date above and publish the new text with the extension's source. If a change gives Uzero new access to your data, we will tell you in the extension's release notes before it takes effect.

## 14. Contact

Questions or requests: email [hello@anvilnine.com](mailto:hello@anvilnine.com).

## Appendix: Google sites Uzero can access

Uzero asks for access to these 45 Google sites over HTTPS. It uses them to read your account list (`accounts.google.com`) and to open Google links in the account you pick. `www.google.com` also supports account-list requests through an existing normal Safari tab and sign-out landing-page detection.

- `accounts.google.com`
- `admanager.google.com`
- `admin.google.com`
- `ads.google.com`
- `adsense.google.com`
- `aistudio.google.com`
- `analytics.google.com`
- `business.google.com`
- `calendar.google.com`
- `chat.google.com`
- `classroom.google.com`
- `colab.research.google.com`
- `console.cloud.google.com`
- `console.firebase.google.com`
- `contacts.google.com`
- `docs.google.com`
- `drive.google.com`
- `gemini.google.com`
- `groups.google.com`
- `issuetracker.google.com`
- `keep.google.com`
- `lookerstudio.google.com`
- `m.youtube.com`
- `mail.google.com`
- `meet.google.com`
- `merchants.google.com`
- `music.youtube.com`
- `myaccount.google.com`
- `news.google.com`
- `notebooklm.google.com`
- `one.google.com`
- `photos.google.com`
- `play.google.com`
- `script.google.com`
- `search.google.com`
- `shell.cloud.google.com`
- `sites.google.com`
- `studio.youtube.com`
- `tagmanager.google.com`
- `tasks.google.com`
- `translate.google.com`
- `voice.google.com`
- `workspace.google.com`
- `www.google.com`
- `www.youtube.com`
