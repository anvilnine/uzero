#!/usr/bin/env python3
"""Check Uzero's packaged Apple apps and staged public listing without contacting Apple."""
import argparse
import html
import json
import plistlib
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

# Scan locations and invitations rather than bare words such as "tip" (e.g. tooltip).
RULES = {
    "external payment provider": r"\b(?:gumroad\.com|gum\.co|ko-fi\.com|ko-fi\.shop|kofi\.to|buymeacoffee\.com|bmc\.link|paypal\.me|paypal\.com|polar\.sh|buy\.stripe\.com|checkout\.stripe\.com|billing\.stripe\.com|patreon\.com|opencollective\.com|liberapay\.com|checkout\.paddle\.com|pay\.paddle\.io|lemonsqueezy\.com)\b",
    "sponsor/payment link": r"\b(?:uzero\.app|anvilnine\.com)(?:/sponsors?\b|/checkout\b|/coffee\b|/tips?\b|/donat(?:e|ion)\b|/support(?:/|/?[?#])[^\s\"'<>]{0,160}(?:tips?|coffee|checkout|donat\w*)\b)|\bgithub\.com/sponsors/",
    "tip invitation": r"\b(?:tip jar|buy (?:me|us) a coffee|(?:send|leave|give) (?:me |us )?a tip|(?:tip|support) (?:the|this) developer|(?:tip|support) (?:uzero|anvil nine|my work|our work)|make a donation|pay what you want)\b",
}
RULES = [(name, re.compile(regex, re.IGNORECASE)) for name, regex in RULES.items()]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def scan(text, where):
    normalized = unquote(html.unescape(text)).replace(r"\/", "/")
    for kind, pattern in RULES:
        if pattern.search(normalized):
            # Never print the URL, checkout parameters or the listing's contents.
            raise ValueError(f"{where}: {kind}")


def scan_bytes(raw, where):
    if raw.startswith(b"bplist00"):
        data = plistlib.loads(raw)
        def strings(obj):
            if isinstance(obj, str):
                yield obj
            elif isinstance(obj, (tuple, list)):
                for item in obj:
                    yield from strings(item)
            elif isinstance(obj, dict):
                for key, value in obj.items():
                    yield from strings(key)
                    yield from strings(value)
        for text in strings(data):
            scan(text, where)
    scan(raw.decode("utf-8", "ignore"), where)
    # Native binaries can embed either byte order at an unaligned offset.
    # Removing NUL padding preserves ASCII links in both encodings.
    if b"\x00" in raw:
        scan(raw.replace(b"\x00", b"").decode("utf-8", "ignore"), where)


def bundle(app, platform):
    native = app / "Contents" if platform == "macos" else app
    check(native.is_dir() and (native/"Info.plist").is_file(), f"{platform}: missing app")
    extensions = list((native / "PlugIns").glob("*.appex"))
    check(len(extensions) == 1, f"{platform}: expected one packaged extension")
    ext = extensions[0] / "Contents" if platform == "macos" else extensions[0]
    fields = []
    for root, identifier in [(native, "app.uzero"), (ext, "app.uzero.Extension")]:
        check((root/"Info.plist").is_file(), f"{platform}: missing package information")
        info = plistlib.loads((root/"Info.plist").read_bytes())
        check(info.get("CFBundleIdentifier") == identifier, f"{platform}: unexpected package")
        check(info.get("CFBundleSupportedPlatforms") == [{"ios":"iPhoneOS","macos":"MacOSX","simulator":"iPhoneSimulator"}[platform]], f"{platform}: wrong platform")
        version = tuple(info.get(key) for key in ("CFBundleShortVersionString","CFBundleVersion"))
        check(all(isinstance(s, str) and s.strip() for s in version), f"{platform}: missing version or build")
        fields.append(version)
        executable = info.get("CFBundleExecutable")
        check(executable and Path(executable).name == executable and
              ((root / "MacOS" if platform == "macos" else root)/executable).is_file(), f"{platform}: missing native executable")
    check(fields[0] == fields[1], f"{platform}: app and extension versions differ")
    web = ext / "Resources" if platform == "macos" else ext
    for item in ("manifest.json","background.js","popup.html","options.html"):
        check((web/item).is_file(), f"{platform}: missing packaged {item}")
    manifest = json.loads((web / "manifest.json").read_text())
    check(manifest.get("version") == fields[0][0], f"{platform}: web and native versions differ")
    files = 0
    for file in app.rglob("*"):
        check(not file.is_symlink(), f"{platform}: unexpected bundle symlink; inspect manually")
        if not file.is_file() or "_CodeSignature" in file.parts or file.suffix in {".mobileprovision",".provisionprofile",".png",".icns",".car"}:
            continue
        scan_bytes(file.read_bytes(), f"{platform}/{file.relative_to(app)}")
        files += 1
    return fields[0], files


def listing(data, expected_version):
    check(isinstance(data, dict) and data.get("version") == expected_version, "listing version does not match the archives")
    platforms = data.get("localizations")
    check(isinstance(platforms, dict) and set(platforms) == {"ios","macos"}, "both platform listings required")
    expected = {"name","subtitle","description","promotionalText","keywords","whatsNew","supportUrl","marketingUrl","privacyPolicyUrl"}
    paths = {"supportUrl":"/support", "marketingUrl":"", "privacyPolicyUrl":"/privacy"}
    n = 0
    for platform, locales in platforms.items():
        check(isinstance(locales, dict) and "en-US" in locales, f"{platform}: missing en-US listing")
        for locale, fields in locales.items():
            check(isinstance(fields, dict) and set(fields) == expected, f"{platform}: wrong public listing fields")
            for key, value in fields.items():
                where = f"{platform}/{locale}/{key}"
                check(isinstance(value, str), f"{where}: expected text")
                check(key not in {"name","description","keywords","supportUrl","privacyPolicyUrl"} or value.strip(), f"{where}: missing value")
                scan(value, where)
                if key in paths and value:
                    u = urlsplit(value)
                    check(u.scheme == "https" and u.netloc == "uzero.app" and u.path in {paths[key],paths[key]+"/"} and not u.query and not u.fragment, f"{where}: expected the first-party public URL")
            n += 1
    return n


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(required=True, dest="mode")
    p = sub.add_parser("bundle")
    p.add_argument("platform", choices=["macos","ios","simulator"])
    p.add_argument("app", type=Path)
    r = sub.add_parser("release")
    for arg in ("ios","macos","listing"):
        r.add_argument("--"+arg, required=True, type=Path)
    args = parser.parse_args()
    if args.mode == "bundle":
        version, count = bundle(args.app, args.platform)
        print(f"{args.platform}: {count} files passed ({version[0]} build {version[1]})")
    else:
        versions = []
        for platform in ("ios","macos"):
            archive = getattr(args,platform)
            check(archive.suffix == ".xcarchive", f"{platform}: expected an Xcode archive")
            version, count = bundle(archive / "Products/Applications/Uzero.app", platform)
            versions.append(version)
            print(f"{platform}: {count} files passed ({version[0]} build {version[1]})")
        check(versions[0] == versions[1], "iOS and macOS archives are not the same release")
        count = listing(json.loads(args.listing.read_text()), versions[0][0])
        print(f"{count} staged platform/localization entries passed")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, plistlib.InvalidFileException) as e:
        sys.exit(f"Apple payment-link check failed: {e}")
