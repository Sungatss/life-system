"""The single-page app fallback must never serve files outside the built frontend."""

import os
import tempfile
import unittest

from backend.app.main import resolve_frontend_file


class FrontendFileTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dist = os.path.join(self.tmp.name, "dist")
        os.makedirs(os.path.join(self.dist, "art"))
        for name in ("index.html", os.path.join("art", "logo.svg")):
            with open(os.path.join(self.dist, name), "w") as handle:
                handle.write("ok")
        with open(os.path.join(self.tmp.name, ".env"), "w") as handle:
            handle.write("LOCK_IN_SESSION_SECRET=private")

    def tearDown(self):
        self.tmp.cleanup()

    def test_serves_files_inside_dist(self):
        self.assertEqual(resolve_frontend_file(self.dist, "index.html"), os.path.realpath(os.path.join(self.dist, "index.html")))
        self.assertIsNotNone(resolve_frontend_file(self.dist, "art/logo.svg"))

    def test_rejects_paths_outside_dist(self):
        for requested in ("../.env", "art/../../.env", "/etc/hostname", os.path.join(self.tmp.name, ".env"), "", "art"):
            with self.subTest(requested=requested):
                self.assertIsNone(resolve_frontend_file(self.dist, requested))

    def test_rejects_symlink_leaving_dist(self):
        os.symlink(os.path.join(self.tmp.name, ".env"), os.path.join(self.dist, "leak.txt"))
        self.assertIsNone(resolve_frontend_file(self.dist, "leak.txt"))


if __name__ == "__main__":
    unittest.main()
