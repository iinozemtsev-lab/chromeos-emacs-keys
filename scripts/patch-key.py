#!/usr/bin/env python3
"""Inject a Chrome extension base64 public key into an unpacked dir or release zip."""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import shutil
import sys
import zipfile
from pathlib import Path


def validate_key(raw: str) -> str:
    key = "".join(raw.split())
    if not key:
        raise ValueError("Key file is empty")
    if "-----BEGIN" in raw or "-----END" in raw:
        raise ValueError("PEM headers/footers are not allowed; provide raw base64 DER key")
    try:
        decoded = base64.b64decode(key, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError(f"Invalid base64 key: {exc}") from exc
    if not decoded:
        raise ValueError("Decoded key is empty")
    return key


def safe_extract_zip(zip_path: Path, out_dir: Path) -> None:
    out_resolved = out_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            member = info.filename
            # Reject symlinks stored in zip attributes.
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError(f"Refusing symlink in zip archive: {member}")
            if member.startswith(("/", "\\")) or os.path.isabs(member):
                raise ValueError(f"Refusing absolute path in zip archive: {member}")
            parts = Path(member).parts
            if ".." in parts:
                raise ValueError(f"Refusing path traversal in zip archive: {member}")
            target = (out_resolved / member).resolve()
            if target != out_resolved and not target.is_relative_to(out_resolved):
                raise ValueError(f"Refusing zip-slip path: {member}")

        out_dir.mkdir(parents=True, exist_ok=True)
        for info in zf.infolist():
            target = (out_resolved / info.filename).resolve()
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)


def prepare_output_dir(out_dir: Path, force: bool) -> None:
    if out_dir.exists():
        if not out_dir.is_dir():
            raise ValueError(f"Output path exists and is not a directory: {out_dir}")
        if any(out_dir.iterdir()):
            if not force:
                raise ValueError(
                    f"Output directory '{out_dir}' is not empty; pass --force to overwrite"
                )
            shutil.rmtree(out_dir)


def patch_manifest(out_dir: Path, key: str) -> None:
    manifest_path = out_dir / "manifest.json"
    if not manifest_path.is_file():
        raise ValueError(f"manifest.json not found in output directory: {out_dir}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("manifest.json must contain a JSON object")
    data["key"] = key
    manifest_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Patch ChromeOS Emacs Keys extension with an out-of-band manifest key."
    )
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--zip", type=Path, help="Path to release zip archive")
    source.add_argument("--dir", type=Path, help="Path to unpacked extension directory")
    parser.add_argument("--key-file", type=Path, required=True, help="Path to base64 key file")
    parser.add_argument("--out", type=Path, required=True, help="Output directory")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Overwrite non-empty output directory",
    )

    args = parser.parse_args(argv)

    try:
        if not args.key_file.is_file():
            raise ValueError(f"Key file not found: {args.key_file}")
        key = validate_key(args.key_file.read_text(encoding="utf-8"))

        if args.dir is not None:
            if not args.dir.is_dir():
                raise ValueError(f"Source directory not found: {args.dir}")
            if args.dir.resolve() == args.out.resolve():
                raise ValueError("Source --dir and --out must be different directories")
            prepare_output_dir(args.out, args.force)
            shutil.copytree(args.dir, args.out, dirs_exist_ok=True)
        else:
            if not args.zip.is_file():
                raise ValueError(f"Zip archive not found: {args.zip}")
            prepare_output_dir(args.out, args.force)
            safe_extract_zip(args.zip, args.out)

        patch_manifest(args.out, key)
    except (ValueError, OSError, zipfile.BadZipFile, json.JSONDecodeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
