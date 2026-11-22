#!/usr/bin/env python3
"""晏銘湛箴_畫冊_拼豆：本地圖片轉 MARD 拼豆圖紙與材料用量。"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from html import escape
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError as exc:
    raise SystemExit(
        "缺少 Pillow。請先執行：python -m pip install -r scripts/requirements.txt"
    ) from exc


CLASSIC_SERIES = {"A", "B", "C", "D", "E", "F", "G", "H", "M"}
SERIES_NAMES = {
    "A": "黃橙",
    "B": "綠",
    "C": "藍青",
    "D": "紫",
    "E": "粉",
    "F": "紅",
    "G": "棕膚",
    "H": "黑白灰",
    "M": "大地",
    "P": "珠光",
    "Q": "溫變",
    "R": "特殊透明",
    "T": "透白",
    "Y": "夜光",
    "ZG": "光變",
}
OUTPUT_FILES = {
    "pattern.png",
    "pattern.svg",
    "preview.png",
    "materials.csv",
    "coordinates.csv",
    "usage.json",
    "report.md",
}


@dataclass(frozen=True)
class BeadColor:
    code: str
    rgb: tuple[int, int, int]
    lab: tuple[float, float, float]
    series: str
    series_name: str
    finish: str

    @property
    def hex(self) -> str:
        return rgb_to_hex(self.rgb)


def rgb_to_hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(*rgb)


def parse_hex(value: str) -> tuple[int, int, int]:
    text = value.strip().lstrip("#")
    if len(text) == 3:
        text = "".join(char * 2 for char in text)
    if len(text) != 6:
        raise ValueError(f"無效 HEX 色值：{value}")
    try:
        return tuple(int(text[i : i + 2], 16) for i in (0, 2, 4))
    except ValueError as exc:
        raise ValueError(f"無效 HEX 色值：{value}") from exc


def srgb_to_lab(rgb: tuple[int, int, int]) -> tuple[float, float, float]:
    linear = []
    for channel in rgb:
        value = channel / 255.0
        linear.append(value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4)
    red, green, blue = linear
    x = (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047
    y = red * 0.2126729 + green * 0.7151522 + blue * 0.0721750
    z = (red * 0.0193339 + green * 0.1191920 + blue * 0.9503041) / 1.08883

    def pivot(value: float) -> float:
        return value ** (1 / 3) if value > 216 / 24389 else (24389 / 27 * value + 16) / 116

    fx, fy, fz = pivot(x), pivot(y), pivot(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def delta_e_2000(
    lab1: tuple[float, float, float], lab2: tuple[float, float, float]
) -> float:
    l1, a1, b1 = lab1
    l2, a2, b2 = lab2
    avg_l = (l1 + l2) / 2
    c1 = math.hypot(a1, b1)
    c2 = math.hypot(a2, b2)
    avg_c = (c1 + c2) / 2
    c7 = avg_c**7
    g = 0.5 * (1 - math.sqrt(c7 / (c7 + 25**7))) if c7 else 0.5
    ap1 = (1 + g) * a1
    ap2 = (1 + g) * a2
    cp1 = math.hypot(ap1, b1)
    cp2 = math.hypot(ap2, b2)
    avg_cp = (cp1 + cp2) / 2

    hp1 = math.degrees(math.atan2(b1, ap1)) % 360 if cp1 else 0.0
    hp2 = math.degrees(math.atan2(b2, ap2)) % 360 if cp2 else 0.0
    delta_lp = l2 - l1
    delta_cp = cp2 - cp1
    if cp1 * cp2 == 0:
        delta_hp = 0.0
    else:
        delta_hp = hp2 - hp1
        if delta_hp > 180:
            delta_hp -= 360
        elif delta_hp < -180:
            delta_hp += 360
    delta_hp_prime = 2 * math.sqrt(cp1 * cp2) * math.sin(math.radians(delta_hp / 2))

    if cp1 * cp2 == 0:
        avg_hp = hp1 + hp2
    elif abs(hp1 - hp2) <= 180:
        avg_hp = (hp1 + hp2) / 2
    elif hp1 + hp2 < 360:
        avg_hp = (hp1 + hp2 + 360) / 2
    else:
        avg_hp = (hp1 + hp2 - 360) / 2

    t = (
        1
        - 0.17 * math.cos(math.radians(avg_hp - 30))
        + 0.24 * math.cos(math.radians(2 * avg_hp))
        + 0.32 * math.cos(math.radians(3 * avg_hp + 6))
        - 0.20 * math.cos(math.radians(4 * avg_hp - 63))
    )
    delta_theta = 30 * math.exp(-(((avg_hp - 275) / 25) ** 2))
    avg_cp7 = avg_cp**7
    rc = 2 * math.sqrt(avg_cp7 / (avg_cp7 + 25**7)) if avg_cp7 else 0.0
    sl = 1 + 0.015 * (avg_l - 50) ** 2 / math.sqrt(20 + (avg_l - 50) ** 2)
    sc = 1 + 0.045 * avg_cp
    sh = 1 + 0.015 * avg_cp * t
    rt = -math.sin(math.radians(2 * delta_theta)) * rc
    return math.sqrt(
        (delta_lp / sl) ** 2
        + (delta_cp / sc) ** 2
        + (delta_hp_prime / sh) ** 2
        + rt * (delta_cp / sc) * (delta_hp_prime / sh)
    )


def load_palette(csv_path: Path, mode: str) -> list[BeadColor]:
    colors = []
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        for row in csv.reader(handle):
            if not row or row[0].startswith("#"):
                continue
            if len(row) < 5:
                raise ValueError("MARD 色卡資料列不完整")
            code = row[0].strip().upper()
            series = "ZG" if code.startswith("ZG") else code[0]
            if mode == "classic221" and series not in CLASSIC_SERIES:
                continue
            rgb = tuple(int(row[index]) for index in (2, 3, 4))
            if any(channel < 0 or channel > 255 for channel in rgb):
                raise ValueError(f"{code} 的 RGB 超出範圍")
            colors.append(
                BeadColor(
                    code=code,
                    rgb=rgb,
                    lab=srgb_to_lab(rgb),
                    series=series,
                    series_name=SERIES_NAMES[series],
                    finish="classic" if series in CLASSIC_SERIES else "effect",
                )
            )
    if not colors:
        raise ValueError("MARD 色盤為空")
    if len({color.code for color in colors}) != len(colors):
        raise ValueError("MARD 色盤含重複色號")
    return colors


def nearest_color(rgb: tuple[int, int, int], palette: list[BeadColor]) -> tuple[BeadColor, float]:
    source_lab = srgb_to_lab(rgb)
    best = min(palette, key=lambda color: delta_e_2000(source_lab, color.lab))
    return best, delta_e_2000(source_lab, best.lab)


def grid_size(source_width: int, source_height: int, width: int | None, height: int | None) -> tuple[int, int]:
    if width is None and height is None:
        width = 48
    if width is None:
        width = max(1, round(source_width * height / source_height))
    if height is None:
        height = max(1, round(source_height * width / source_width))
    if not (1 <= width <= 300 and 1 <= height <= 300):
        raise ValueError("網格寬高必須各為 1–300 格")
    return width, height


def select_palette(
    pixels: list[tuple[int, int, int] | None], palette: list[BeadColor], max_colors: int
) -> list[BeadColor]:
    if max_colors == 0 or max_colors >= len(palette):
        return palette
    counts = Counter()
    for rgb in pixels:
        if rgb is not None:
            color, _ = nearest_color(rgb, palette)
            counts[color.code] += 1
    by_code = {color.code: color for color in palette}
    selected_codes = sorted(counts, key=lambda code: (-counts[code], code))[:max_colors]
    if not selected_codes:
        raise ValueError("圖片沒有可轉換的非透明像素")
    return [by_code[code] for code in selected_codes]


def write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def contrasting_text(rgb: tuple[int, int, int]) -> str:
    red, green, blue = rgb
    return "#111111" if red * 0.299 + green * 0.587 + blue * 0.114 > 150 else "#FFFFFF"


def save_preview(path: Path, width: int, height: int, cells: list[dict]) -> None:
    image = Image.new("RGB", (width, height), "#FFFFFF")
    flat = []
    for cell in cells:
        flat.append(cell["color"].rgb if cell["color"] else (255, 255, 255))
    image.putdata(flat)
    scale = max(1, min(32, 2048 // max(width, height)))
    image.resize((width * scale, height * scale), Image.Resampling.NEAREST).save(path)


def save_pattern_png(path: Path, width: int, height: int, cells: list[dict]) -> None:
    cell_size = max(16, min(42, 4096 // max(width, height)))
    margin, header = 56, 76
    canvas_width = margin * 2 + width * cell_size
    canvas_height = header + margin + height * cell_size
    image = Image.new("RGB", (canvas_width, canvas_height), "#F7F7F5")
    draw = ImageDraw.Draw(image)
    title_font = ImageFont.load_default(size=20)
    label_font = ImageFont.load_default(size=11)
    code_font = ImageFont.load_default(size=max(9, round(cell_size * 0.23)))
    draw.text((margin, 18), f"YMZZ ALBUM BEADS | {width} x {height} | MARD", fill="#202020", font=title_font)
    draw.text((margin, 46), "1 CELL = 1 BEAD | CODE = MARD REFERENCE", fill="#666666", font=label_font)

    for index, cell in enumerate(cells):
        row, column = divmod(index, width)
        x0 = margin + column * cell_size
        y0 = header + row * cell_size
        x1, y1 = x0 + cell_size, y0 + cell_size
        color = cell["color"]
        fill = color.hex if color else "#FAFAFA"
        draw.rectangle((x0, y0, x1, y1), fill=fill, outline="#B9B9B4", width=1)
        if color:
            draw.text(
                ((x0 + x1) / 2, (y0 + y1) / 2),
                color.code,
                fill=contrasting_text(color.rgb),
                font=code_font,
                anchor="mm",
            )
        else:
            draw.line((x0 + 4, y0 + 4, x1 - 4, y1 - 4), fill="#CCCCCC", width=1)
            draw.line((x1 - 4, y0 + 4, x0 + 4, y1 - 4), fill="#CCCCCC", width=1)
        if row == 0:
            draw.text((x0 + cell_size / 2, header - 12), str(column + 1), fill="#666666", font=label_font, anchor="mm")
        if column == 0:
            draw.text((margin - 20, y0 + cell_size / 2), str(row + 1), fill="#666666", font=label_font, anchor="mm")
    image.save(path)


def save_pattern_svg(path: Path, width: int, height: int, cells: list[dict]) -> None:
    cell_size, margin, header = 32, 56, 76
    canvas_width = margin * 2 + width * cell_size
    canvas_height = header + margin + height * cell_size
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{canvas_width}" height="{canvas_height}" viewBox="0 0 {canvas_width} {canvas_height}">',
        '<rect width="100%" height="100%" fill="#F7F7F5"/>',
        f'<text x="{margin}" y="30" font-family="Arial,sans-serif" font-size="20" fill="#202020">YMZZ ALBUM BEADS | {width} x {height} | MARD</text>',
        f'<text x="{margin}" y="53" font-family="Arial,sans-serif" font-size="11" fill="#666666">1 CELL = 1 BEAD | CODE = MARD REFERENCE</text>',
        '<g shape-rendering="crispEdges">',
    ]
    for index, cell in enumerate(cells):
        row, column = divmod(index, width)
        x = margin + column * cell_size
        y = header + row * cell_size
        color = cell["color"]
        fill = color.hex if color else "#FAFAFA"
        lines.append(f'<rect x="{x}" y="{y}" width="{cell_size}" height="{cell_size}" fill="{fill}" stroke="#B9B9B4"/>')
        lines.append('</g><g font-family="Arial,sans-serif" text-anchor="middle" dominant-baseline="middle">')
        if color:
            lines.append(
                f'<text x="{x + cell_size / 2}" y="{y + cell_size / 2}" font-size="9" fill="{contrasting_text(color.rgb)}">{escape(color.code)}</text>'
            )
        else:
            lines.append(f'<path d="M{x + 5},{y + 5} L{x + 27},{y + 27} M{x + 27},{y + 5} L{x + 5},{y + 27}" stroke="#CCCCCC"/>')
        if row == 0:
            lines.append(f'<text x="{x + cell_size / 2}" y="{header - 12}" font-size="10" fill="#666666">{column + 1}</text>')
        if column == 0:
            lines.append(f'<text x="{margin - 20}" y="{y + cell_size / 2}" font-size="10" fill="#666666">{row + 1}</text>')
    lines.extend(["</g>", "</svg>"])
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def convert(args: argparse.Namespace) -> dict:
    source = Path(args.image).expanduser().resolve()
    if not source.is_file():
        raise ValueError(f"找不到圖片：{source}")
    output = Path(args.output).expanduser().resolve()
    if output.exists() and not output.is_dir():
        raise ValueError(f"輸出路徑不是資料夾：{output}")
    if output.exists() and any(output.iterdir()) and not args.overwrite:
        raise ValueError("輸出資料夾已有內容；請換新資料夾或明確使用 --overwrite")
    output.mkdir(parents=True, exist_ok=True)
    if args.max_colors < 0:
        raise ValueError("max-colors 不可小於 0；0 代表不額外限色")
    if not (0.1 <= args.bead_mm <= 20):
        raise ValueError("bead-mm 必須在 0.1–20 之間")
    if min(args.board_width, args.board_height, args.pack_size) < 1:
        raise ValueError("底板寬高與 pack-size 必須為正整數")
    if not (0 <= args.spare_percent <= 100):
        raise ValueError("spare-percent 必須在 0–100 之間")
    background = parse_hex(args.background)

    with Image.open(source) as opened:
        source_format = opened.format or "UNKNOWN"
        image = ImageOps.exif_transpose(opened).convert("RGBA")
    original_width, original_height = image.size
    width, height = grid_size(original_width, original_height, args.width, args.height)
    resized = image.resize((width, height), Image.Resampling.LANCZOS)

    pixels: list[tuple[int, int, int] | None] = []
    for red, green, blue, alpha in resized.get_flattened_data():
        if alpha < 128:
            pixels.append(None)
            continue
        if alpha < 255:
            red = round((red * alpha + background[0] * (255 - alpha)) / 255)
            green = round((green * alpha + background[1] * (255 - alpha)) / 255)
            blue = round((blue * alpha + background[2] * (255 - alpha)) / 255)
        pixels.append((red, green, blue))
    if all(rgb is None for rgb in pixels):
        raise ValueError("圖片所有網格皆為透明，無法生成拼豆圖紙")

    palette_path = Path(__file__).with_name("mard.csv")
    full_palette = load_palette(palette_path, args.palette)
    palette = select_palette(pixels, full_palette, args.max_colors)
    cache: dict[tuple[int, int, int], tuple[BeadColor, float]] = {}
    cells = []
    for index, rgb in enumerate(pixels):
        row, column = divmod(index, width)
        if rgb is None:
            cells.append({"row": row + 1, "column": column + 1, "rgb": None, "color": None, "delta": None})
            continue
        if rgb not in cache:
            cache[rgb] = nearest_color(rgb, palette)
        color, delta = cache[rgb]
        cells.append({"row": row + 1, "column": column + 1, "rgb": rgb, "color": color, "delta": delta})

    used_counts = Counter(cell["color"].code for cell in cells if cell["color"])
    by_code = {color.code: color for color in palette}
    materials = []
    for code, count in sorted(used_counts.items(), key=lambda item: (-item[1], item[0])):
        color = by_code[code]
        spare = math.ceil(count * args.spare_percent / 100)
        purchase = count + spare
        materials.append(
            {
                "mard_code": code,
                "series": color.series_name,
                "finish": color.finish,
                "mard_reference_hex": color.hex,
                "bead_count": count,
                "percent": round(count * 100 / sum(used_counts.values()), 4),
                "spare_beads": spare,
                "purchase_beads": purchase,
                "pack_size": args.pack_size,
                "packs_to_buy": math.ceil(purchase / args.pack_size),
            }
        )

    coordinate_rows = []
    for cell in cells:
        rgb, color = cell["rgb"], cell["color"]
        coordinate_rows.append(
            {
                "row": cell["row"],
                "column": cell["column"],
                "source_hex": rgb_to_hex(rgb) if rgb else "",
                "source_rgb": ",".join(map(str, rgb)) if rgb else "",
                "mard_code": color.code if color else "",
                "mard_reference_hex": color.hex if color else "",
                "delta_e00": round(cell["delta"], 4) if color else "",
            }
        )

    placed = sum(used_counts.values())
    blank = width * height - placed
    deltas = [cell["delta"] for cell in cells if cell["delta"] is not None]
    board_columns = math.ceil(width / args.board_width)
    board_rows = math.ceil(height / args.board_height)
    usage = {
        "schema_version": "1.0",
        "product": "晏銘湛箴_畫冊_拼豆",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source": {
            "file_name": source.name,
            "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "format": source_format,
            "width_px": original_width,
            "height_px": original_height,
            "source_pixels": original_width * original_height,
        },
        "settings": {
            "palette": args.palette,
            "palette_candidates": len(full_palette),
            "max_colors": args.max_colors,
            "bead_mm": args.bead_mm,
            "background": rgb_to_hex(background),
            "alpha_threshold": 128,
            "pack_size_per_color": args.pack_size,
            "spare_percent": args.spare_percent,
        },
        "local_usage": {
            "conversion_count": 1,
            "grid_width": width,
            "grid_height": height,
            "grid_cells": width * height,
            "placed_beads": placed,
            "blank_cells": blank,
            "used_mard_colors": len(used_counts),
            "estimated_width_cm": round(width * args.bead_mm / 10, 3),
            "estimated_height_cm": round(height * args.bead_mm / 10, 3),
            "board_width": args.board_width,
            "board_height": args.board_height,
            "board_columns": board_columns,
            "board_rows": board_rows,
            "estimated_boards": board_columns * board_rows,
            "purchase_beads_including_spare": sum(row["purchase_beads"] for row in materials),
            "estimated_packs": sum(row["packs_to_buy"] for row in materials),
        },
        "match_quality": {
            "metric": "CIEDE2000",
            "mean_delta_e00": round(sum(deltas) / len(deltas), 4),
            "max_delta_e00": round(max(deltas), 4),
            "cells_delta_e00_over_10": sum(delta > 10 for delta in deltas),
        },
        "machine_pay": {
            "status": "not_connected",
            "billable": False,
            "note": "本地用量僅供材料與產品統計；未接商家服務端，不代表 SkillPay 或 Machine Pay 已扣費。",
        },
        "materials": materials,
    }

    write_csv(
        output / "materials.csv",
        ["mard_code", "series", "finish", "mard_reference_hex", "bead_count", "percent", "spare_beads", "purchase_beads", "pack_size", "packs_to_buy"],
        materials,
    )
    write_csv(
        output / "coordinates.csv",
        ["row", "column", "source_hex", "source_rgb", "mard_code", "mard_reference_hex", "delta_e00"],
        coordinate_rows,
    )
    (output / "usage.json").write_text(json.dumps(usage, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    save_preview(output / "preview.png", width, height, cells)
    save_pattern_png(output / "pattern.png", width, height, cells)
    save_pattern_svg(output / "pattern.svg", width, height, cells)

    report_lines = [
        "# 晏銘湛箴_畫冊_拼豆｜製作報告",
        "",
        "## 1. 轉換摘要",
        "",
        f"1. 來源圖片：`{source.name}`（{original_width} × {original_height} px）。",
        f"2. 拼豆網格：{width} × {height} 格，一格一顆。",
        f"3. 實際用豆：{placed} 顆；透明留空：{blank} 格；使用 MARD 色號：{len(used_counts)} 色。",
        f"4. 預估成品：{width * args.bead_mm / 10:.2f} × {height * args.bead_mm / 10:.2f} cm（按豆徑 {args.bead_mm} mm）。",
        f"5. 底板估算：{board_columns} 欄 × {board_rows} 列，共 {board_columns * board_rows} 塊 {args.board_width} × {args.board_height} 格底板。",
        f"6. 含 {args.spare_percent}% 備損的採購估算：{sum(row['purchase_beads'] for row in materials)} 顆、{sum(row['packs_to_buy'] for row in materials)} 包（每色獨立按 {args.pack_size} 顆/包計）。",
        "",
        "## 2. MARD 材料清單",
        "",
        "| MARD 色號 | 參考 HEX | 色系 | 實際顆數 | 備損 | 採購顆數 | 估算包數 |",
        "|---|---|---|---:|---:|---:|---:|",
    ]
    for row in materials:
        report_lines.append(
            f"| {row['mard_code']} | {row['mard_reference_hex']} | {row['series']} | {row['bead_count']} | {row['spare_beads']} | {row['purchase_beads']} | {row['packs_to_buy']} |"
        )
    report_lines.extend(
        [
            "",
            "## 3. 使用方法與核色",
            "",
            "1. 打開 `pattern.png` 或 `pattern.svg`，由左上角第 1 列、第 1 格開始，按格中的 MARD 色號放豆。",
            "2. 空格與叉號代表不放豆；`coordinates.csv` 可追溯每格的來源 HEX、匹配色號及 ΔE00。",
            "3. HEX 是螢幕參考值，不是實物零色差保證。批量購買前請用實體 MARD 色卡或手邊實豆核色。",
            "4. 包數只是按統一包裝規格估算，不代表商家庫存、售價或實際販售組合。",
            "5. `usage.json` 的 Machine Pay 狀態為 `not_connected`，本次沒有發生支付或扣費。",
            "",
        ]
    )
    (output / "report.md").write_text("\n".join(report_lines), encoding="utf-8")
    missing = [name for name in OUTPUT_FILES if not (output / name).is_file()]
    if missing:
        raise RuntimeError(f"輸出檢查失敗：{', '.join(missing)}")
    return usage


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="圖片一鍵轉 MARD 拼豆圖紙、逐色用量與採購清單")
    parser.add_argument("image", help="本機圖片路徑")
    parser.add_argument("--output", required=True, help="輸出資料夾")
    parser.add_argument("--width", type=int, help="網格寬度；只給寬或高時保持原圖比例")
    parser.add_argument("--height", type=int, help="網格高度")
    parser.add_argument("--max-colors", type=int, default=32, help="最多使用色數；0 為不額外限色，預設 32")
    parser.add_argument("--palette", choices=("classic221", "full291"), default="classic221")
    parser.add_argument("--background", default="#FFFFFF", help="半透明像素合成背景 HEX，預設 #FFFFFF")
    parser.add_argument("--bead-mm", type=float, default=5.0, help="豆徑毫米，預設 5")
    parser.add_argument("--board-width", type=int, default=29, help="底板寬格數，預設 29")
    parser.add_argument("--board-height", type=int, default=29, help="底板高格數，預設 29")
    parser.add_argument("--pack-size", type=int, default=1000, help="每色每包顆數，預設 1000")
    parser.add_argument("--spare-percent", type=float, default=10.0, help="備損百分比，預設 10")
    parser.add_argument("--overwrite", action="store_true", help="明確允許覆蓋本工具同名輸出檔")
    return parser


def main() -> int:
    args = build_parser().parse_args()
    try:
        usage = convert(args)
    except (ValueError, OSError, Image.UnidentifiedImageError, Image.DecompressionBombError) as exc:
        print(f"錯誤：{exc}", file=sys.stderr)
        return 2
    local = usage["local_usage"]
    print(
        json.dumps(
            {
                "status": "ok",
                "output": str(Path(args.output).expanduser().resolve()),
                "grid": f"{local['grid_width']}x{local['grid_height']}",
                "placed_beads": local["placed_beads"],
                "blank_cells": local["blank_cells"],
                "used_mard_colors": local["used_mard_colors"],
                "machine_pay": "not_connected",
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
