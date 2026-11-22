#!/usr/bin/env python3
"""Validate and package only the additive album-beads Skill for SkillPay upload."""

import argparse
import csv
import hashlib
import json
import re
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "skills" / "yanming-zhanzhen-album-beads"
EXPECTED_PALETTE_SHA256 = "108a0118bc209e4a74fbfc2433c20a3b8ac6e8b91be0bbd412a1636ee05fb12b"
INCLUDED = [
    "SKILL.md",
    "LICENSE",
    "scripts/convert.py",
    "scripts/mard.csv",
    "scripts/MARD-LICENSE.txt",
    "scripts/requirements.txt",
    "references/color-guide.md",
    "references/skillpay.md",
    "tools/album-beads.html",
]


def validate() -> None:
    skill = (SOURCE / "SKILL.md").read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n", skill, re.DOTALL)
    if not match:
        raise ValueError("SKILL.md 缺少有效 YAML front matter")
    frontmatter = match.group(1)
    name = re.search(r"^name:\s*([a-z0-9-]+)\s*$", frontmatter, re.MULTILINE)
    description = re.search(r'^description:\s*"(.*)"\s*$', frontmatter, re.MULTILINE)
    if not name or name.group(1) != "yanming-zhanzhen-album-beads":
        raise ValueError("Skill name 缺失或不符合小寫連字號格式")
    if not description or not (1 <= len(description.group(1)) <= 1024):
        raise ValueError("Skill description 缺失或超過 1024 字元")
    if "<" in description.group(1) or ">" in description.group(1):
        raise ValueError("Skill description 不可含角括號")

    palette_path = SOURCE / "scripts" / "mard.csv"
    if hashlib.sha256(palette_path.read_bytes()).hexdigest() != EXPECTED_PALETTE_SHA256:
        raise ValueError("MARD 色卡 SHA-256 與固定上游版本不符")
    with palette_path.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.reader(handle))
    if len(rows) != 291 or len({row[0] for row in rows}) != 291:
        raise ValueError("MARD 色卡必須包含 291 個不重複色號")

    for relative in INCLUDED:
        path = SOURCE / relative
        if not path.is_file() or path.stat().st_size == 0:
            raise ValueError(f"缺少商品包文件：{relative}")
        data = path.read_bytes()
        for marker in (b"BEGIN PRIVATE KEY", b"BEGIN RSA PRIVATE KEY", b"appPrivateKey"):
            if marker in data:
                raise ValueError(f"商品包疑似含密鑰：{relative}")


def content_sha256() -> str:
    """Deterministic digest over packaged files, independent of zip timestamps."""
    digest = hashlib.sha256()
    for relative in sorted(INCLUDED):
        digest.update(relative.encode("utf-8"))
        digest.update(hashlib.sha256((SOURCE / relative).read_bytes()).digest())
    return digest.hexdigest()


def package(output: Path) -> dict:
    validate()
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for relative in INCLUDED:
            archive.write(SOURCE / relative, arcname=relative)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP CRC 完整性檢查失敗")
        names = archive.namelist()
        if names != INCLUDED or "SKILL.md" not in names:
            raise ValueError("ZIP 根目錄或文件清單不正確")
    return {
        "zip": str(output),
        "sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
        "content_sha256": content_sha256(),
        "bytes": output.stat().st_size,
        "files": len(INCLUDED),
        "palette_colors": 291,
        "status": "ready_for_developer_upload_not_platform_approved",
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "dist" / "skillpay" / "yanming-zhanzhen-album-beads.zip")
    args = parser.parse_args()
    print(json.dumps(package(args.output.resolve()), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
