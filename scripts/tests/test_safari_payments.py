import importlib.util
import plistlib
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("guard", Path(__file__).resolve().parents[1] / "safari_payments.py")
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def listing():
    common = {"name": "Uzero", "subtitle": "Accounts in order", "description": "One purchase covers Mac, iPhone and iPad.",
              "promotionalText": "", "keywords": "accounts,safari", "whatsNew": "", "supportUrl": "https://uzero.app/support/",
              "marketingUrl": "https://uzero.app", "privacyPolicyUrl": "https://uzero.app/privacy/"}
    return {"version": "1.3.1", "localizations": {p: {"en-US": dict(common)} for p in ("ios", "macos")}}


class Payments(unittest.TestCase):
    def test_help_and_first_party_price_allowed(self):
        self.assertEqual(guard.listing(listing(), "1.3.1"), 2)

    def test_all_fields_and_locales(self):
        for platform in ("ios", "macos"):
            for field in ("description", "whatsNew", "promotionalText", "subtitle", "marketingUrl"):
                with self.subTest(platform=platform, field=field):
                    data = listing()
                    data["localizations"][platform]["fr-FR"] = dict(data["localizations"][platform]["en-US"])
                    data["localizations"][platform]["fr-FR"][field] = "https://anvilnine.gumroad.com/coffee"
                    with self.assertRaises(ValueError):
                        guard.listing(data, "1.3.1")

    def test_incomplete_metadata_fails(self):
        data = listing()
        del data["localizations"]["macos"]["en-US"]["description"]
        with self.assertRaises(ValueError):
            guard.listing(data, "1.3.1")
        with self.assertRaises(ValueError):
            guard.listing(listing(), "1.4.0")

    def test_support_url_is_for_help(self):
        for bad in ("https://uzero.app/support/#tip", "https://uzero.app/support/?goto=coffee", "https://elsewhere.test/support", "http://uzero.app/support"):
            data = listing()
            data["localizations"]["ios"]["en-US"]["supportUrl"] = bad
            with self.assertRaises(ValueError):
                guard.listing(data, "1.3.1")

    def test_compiled_text_and_tip_intent(self):
        for s in ("<a href='https://ko-fi.com/store'>link</a>", "https://polar.sh/a/checkout", "https://uzero.app/support/#tips",
                  "Buy me a coffee", "Support Uzero", "https://uzero.app/support/tip", "https://github.com/sponsors/anvilnine", "https://pay.paddle.io/123", "https://buy.stripe.com/test"):
            for encoding in ("utf-8", "utf-16le", "utf-16be"):
                with self.subTest(s=s, encoding=encoding), self.assertRaises(ValueError):
                    guard.scan_bytes(s.encode(encoding), "fixture")

    def test_archive_fails_if_platform_or_resources_missing(self):
        with tempfile.TemporaryDirectory() as td:
            app = Path(td) / "Uzero.app"
            app.mkdir()
            (app / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier":"app.uzero", "CFBundleSupportedPlatforms":["iPhoneOS"], "CFBundleShortVersionString":"1.3.1","CFBundleVersion":"2"}))
            for platform in ("macos", "ios"):
                with self.assertRaises(ValueError):
                    guard.bundle(app, platform)


if __name__ == "__main__":
    unittest.main()
