import base64
import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

PATCH_KEY_PATH = Path(__file__).resolve().parent.parent / "scripts" / "patch-key.py"
SPEC = importlib.util.spec_from_file_location("patch_key", PATCH_KEY_PATH)
assert SPEC is not None and SPEC.loader is not None
patch_key = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(patch_key)

VALID_KEY = base64.b64encode(b"chromeos-emacs-keys-test-der-public-key").decode("ascii")


class PatchKeyTest(unittest.TestCase):
    def _write_manifest_dir(self, path: Path) -> None:
        path.mkdir(parents=True, exist_ok=True)
        (path / "manifest.json").write_text(
            json.dumps({"manifest_version": 3, "name": "Test", "version": "0.1.0"}),
            encoding="utf-8",
        )
        (path / "background.js").write_text("console.log('ok');\n", encoding="utf-8")

    def test_patch_from_dir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "dist"
            out = root / "out"
            key_file = root / "key.txt"
            self._write_manifest_dir(src)
            key_file.write_text(f"  {VALID_KEY}\n", encoding="utf-8")

            rc = patch_key.main(["--dir", str(src), "--key-file", str(key_file), "--out", str(out)])
            self.assertEqual(rc, 0)
            patched = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(patched["key"], VALID_KEY)
            self.assertTrue((out / "background.js").is_file())

    def test_patch_from_zip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = root / "ext.zip"
            out = root / "out"
            key_file = root / "key.txt"
            key_file.write_text(VALID_KEY, encoding="utf-8")

            with zipfile.ZipFile(zip_path, "w") as zf:
                zf.writestr("manifest.json", json.dumps({"manifest_version": 3, "version": "0.1.0"}))
                zf.writestr("icons/icon-16.png", b"png")

            rc = patch_key.main(["--zip", str(zip_path), "--key-file", str(key_file), "--out", str(out)])
            self.assertEqual(rc, 0)
            patched = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(patched["key"], VALID_KEY)
            self.assertTrue((out / "icons" / "icon-16.png").is_file())

    def test_rejects_invalid_base64_and_pem(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "dist"
            self._write_manifest_dir(src)

            for bad_content in [
                "",
                "   \n",
                f"-----BEGIN PUBLIC KEY-----\n{VALID_KEY}\n-----END PUBLIC KEY-----\n",
                "not!valid!base64===",
            ]:
                key_file = root / "bad.key"
                key_file.write_text(bad_content, encoding="utf-8")
                out = root / "out"
                rc = patch_key.main(["--dir", str(src), "--key-file", str(key_file), "--out", str(out)])
                self.assertNotEqual(rc, 0)

    def test_rejects_zip_slip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = root / "evil.zip"
            out = root / "out"
            key_file = root / "key.txt"
            key_file.write_text(VALID_KEY, encoding="utf-8")

            with zipfile.ZipFile(zip_path, "w") as zf:
                zf.writestr("../escape.txt", "pwned")
                zf.writestr("manifest.json", "{}")

            rc = patch_key.main(["--zip", str(zip_path), "--key-file", str(key_file), "--out", str(out)])
            self.assertNotEqual(rc, 0)
            self.assertFalse((root / "escape.txt").exists())

    def test_force_overwrite_guard(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "dist"
            out = root / "out"
            key_file = root / "key.txt"
            self._write_manifest_dir(src)
            key_file.write_text(VALID_KEY, encoding="utf-8")

            out.mkdir()
            (out / "existing.txt").write_text("keep", encoding="utf-8")

            rc_no_force = patch_key.main(
                ["--dir", str(src), "--key-file", str(key_file), "--out", str(out)]
            )
            self.assertNotEqual(rc_no_force, 0)
            self.assertTrue((out / "existing.txt").exists())

            rc_force = patch_key.main(
                ["--dir", str(src), "--key-file", str(key_file), "--out", str(out), "--force"]
            )
            self.assertEqual(rc_force, 0)
            self.assertFalse((out / "existing.txt").exists())
            self.assertTrue((out / "manifest.json").is_file())

    def test_failed_validation_preserves_out_even_with_force(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = root / "bad.zip"
            out = root / "out"
            key_file = root / "key.txt"
            key_file.write_text(VALID_KEY, encoding="utf-8")

            out.mkdir()
            (out / "keep.txt").write_text("precious", encoding="utf-8")

            # Zip missing manifest.json
            with zipfile.ZipFile(zip_path, "w") as zf:
                zf.writestr("background.js", "console.log(1);")

            rc = patch_key.main(
                ["--zip", str(zip_path), "--key-file", str(key_file), "--out", str(out), "--force"]
            )
            self.assertNotEqual(rc, 0)
            self.assertTrue((out / "keep.txt").exists())

    def test_rejects_symlink_out_and_overlapping_dirs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "dist"
            self._write_manifest_dir(src)
            key_file = root / "key.txt"
            key_file.write_text(VALID_KEY, encoding="utf-8")

            symlink_out = root / "link_out"
            symlink_out.symlink_to(root / "nonexistent_target")
            rc_sym = patch_key.main(
                ["--dir", str(src), "--key-file", str(key_file), "--out", str(symlink_out), "--force"]
            )
            self.assertNotEqual(rc_sym, 0)

            nested_out = src / "sub"
            rc_overlap = patch_key.main(
                ["--dir", str(src), "--key-file", str(key_file), "--out", str(nested_out)]
            )
            self.assertNotEqual(rc_overlap, 0)

    def test_rejects_backslash_zip_slip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = root / "backslash.zip"
            out = root / "out"
            key_file = root / "key.txt"
            key_file.write_text(VALID_KEY, encoding="utf-8")

            with zipfile.ZipFile(zip_path, "w") as zf:
                zf.writestr("..\\escape.txt", "pwned")
                zf.writestr("manifest.json", "{}")

            rc = patch_key.main(
                ["--zip", str(zip_path), "--key-file", str(key_file), "--out", str(out)]
            )
            self.assertNotEqual(rc, 0)


if __name__ == "__main__":
    unittest.main()
