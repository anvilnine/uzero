# Releasing Uzero

A `vX.Y.Z` tag on `main` builds the zips, publishes a GitHub release and submits the new version to three stores. This page covers the store keys and how to resend a submission. The release steps are in the README under "Versions and releases".

## What runs

1. `release.yml` runs CI, checks the tag against `package.json`, zips Chrome, Edge and Firefox (plus the Firefox sources zip) and publishes the GitHub release.
2. `submit.yml` downloads those zips, checks them against `SHA256SUMS.txt` and runs `wxt submit` once per store.

Each store runs as its own job, so one failure does not stop the others. A store with no keys is skipped with a warning.

Safari ships through Xcode and App Store Connect. Before archiving, set the same build number on the iOS and macOS app and extension targets. Use a number higher than the last macOS upload, even for a new marketing version. The Safari build script syncs the marketing version from package.json and keeps the build number from Xcode.

## Store keys

Put every value in the `stores` environment (Settings > Environments > stores). Values marked "variable" are not secret and go under Variables. The rest go under Secrets. To approve each submission by hand, add yourself as a required reviewer on that environment.

### Chrome Web Store (API v2)

| Name | Kind | Value |
|---|---|---|
| `CHROME_EXTENSION_ID` | variable | `fcgcjgjmhpccbklbpgjnainbkebfleac` |
| `CHROME_PUBLISHER_ID` | variable | Publisher ID from the developer dashboard account page |
| `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | secret | Service account email |
| `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` | secret | Service account private key (the PEM text from the JSON key file) |

Create a service account in a Google Cloud project, turn on the Chrome Web Store API, then add the service account email to the publisher in the Chrome Web Store developer dashboard.

The workflow sets `CHROME_CANCEL_PENDING`, so a new tag replaces a version that is still in review.

### Firefox Add-ons

| Name | Kind | Value |
|---|---|---|
| `FIREFOX_JWT_ISSUER` | secret | JWT issuer from addons.mozilla.org/developers/addon/api/key |
| `FIREFOX_JWT_SECRET` | secret | JWT secret from the same page |

The add-on ID (`uzero@anvilnine`) is in the workflow. Release notes come from the CHANGELOG section for the version. Reviewer notes carry the build steps.

### Edge Add-ons

| Name | Kind | Value |
|---|---|---|
| `EDGE_PRODUCT_ID` | variable | `459083e0-1a52-4379-82f6-6dc0a8b9e3a8` |
| `EDGE_CLIENT_ID` | secret | Client ID from Partner Center > Edge > Publish API |
| `EDGE_API_KEY` | secret | API key from the same page |

Edge rejects an upload while an earlier version is still in review. Cancel that submission in Partner Center first, then rerun the Edge job.

## Resend or dry-run

Actions > Submit to stores > Run workflow. Pick the tag, one store or all, and tick "Check the keys only" to test the keys without uploading.

## Check a sources zip

AMO reviewers rebuild the Firefox zip from the sources zip. To check it yourself:

```
unzip uzero-X.Y.Z-sources.zip -d /tmp/uzero-src && cd /tmp/uzero-src
pnpm install --frozen-lockfile && pnpm zip:firefox
```

The new `.output/uzero-X.Y.Z-firefox.zip` should hold the same files as the release zip.

## Safari: check the archives and store listing

Running `scripts/safari-build.sh` checks the resulting app for known payment links and tip invitations. When archiving in Xcode, run this separate read-only check **before uploading or submitting**. Point it at the two archives you intend to ship and a fresh local copy of the public App Store Connect fields:

```sh
python3 scripts/safari_payments.py release --ios /path/to/Uzero-iOS.xcarchive \
  --macos /path/to/Uzero-macOS.xcarchive --listing /path/to/listing.json
```

Use this JSON shape. Include **every** staged localization on both platforms, with the exact field values. Use an empty string for an empty optional field. Do not include reviewer accounts, contact details or credentials.

```json
{
  "version": "<marketing version>",
  "localizations": {
    "ios":   { "en-US": { "name": "…", "subtitle": "…", "description": "…", "promotionalText": "", "keywords": "…", "whatsNew": "", "supportUrl": "https://uzero.app/support/", "marketingUrl": "https://uzero.app/", "privacyPolicyUrl": "https://uzero.app/privacy/" } },
    "macos": { "en-US": { "name": "…", "subtitle": "…", "description": "…", "promotionalText": "", "keywords": "…", "whatsNew": "", "supportUrl": "https://uzero.app/support/", "marketingUrl": "https://uzero.app/", "privacyPolicyUrl": "https://uzero.app/privacy/" } }
  }
}
```

The support URL is for **customer help**, not tips. A one-time App Store purchase is fine; a link or invitation to pay elsewhere is not. Open the public URLs yourself and review screenshots: this check doesn't follow redirects, read images or recognize every payment provider. If the website adds tips to the support page, give Apple a help-only page and update the URL check before release. The check does not fetch or change App Store Connect data.
