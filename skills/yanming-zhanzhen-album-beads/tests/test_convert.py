import csv
import importlib.util
import json
import sys
import unittest
from argparse import Namespace
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image


SKILL_ROOT = Path(__file__).resolve().parents[1]
SCRIPT = SKILL_ROOT / "scripts" / "convert.py"
SPEC = importlib.util.spec_from_file_location("album_beads_convert", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class PaletteTests(unittest.TestCase):
    def test_palette_counts_and_integrity(self):
        full = MODULE.load_palette(SKILL_ROOT / "scripts" / "mard.csv", "full291")
        classic = MODULE.load_palette(SKILL_ROOT / "scripts" / "mard.csv", "classic221")
        self.assertEqual(len(full), 291)
        self.assertEqual(len(classic), 221)
        self.assertEqual(len({color.code for color in full}), 291)
        self.assertTrue(all(color.hex.startswith("#") and len(color.hex) == 7 for color in full))
        self.assertTrue(all(color.finish == "classic" for color in classic))

    def test_ciede2000_sharma_reference_pair(self):
        first = (50.0, 2.6772, -79.7751)
        second = (50.0, 0.0, -82.7485)
        self.assertAlmostEqual(MODULE.delta_e_2000(first, second), 2.0425, places=4)

    def test_grid_preserves_aspect_when_one_dimension_is_given(self):
        self.assertEqual(MODULE.grid_size(200, 100, 48, None), (48, 24))
        self.assertEqual(MODULE.grid_size(200, 100, None, 24), (48, 24))
        self.assertEqual(MODULE.grid_size(200, 100, None, None), (48, 24))


class ConversionTests(unittest.TestCase):
    def test_end_to_end_outputs_and_usage(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "source.png"
            output = root / "result"
            image = Image.new("RGBA", (4, 2))
            image.putdata(
                [
                    (216, 1, 39, 255),
                    (0, 189, 53, 255),
                    (1, 172, 235, 255),
                    (0, 0, 0, 255),
                    (216, 1, 39, 255),
                    (0, 189, 53, 255),
                    (1, 172, 235, 255),
                    (255, 255, 255, 0),
                ]
            )
            image.save(source)
            args = Namespace(
                image=str(source),
                output=str(output),
                width=4,
                height=2,
                max_colors=0,
                palette="classic221",
                background="#FFFFFF",
                bead_mm=5.0,
                board_width=29,
                board_height=29,
                pack_size=1000,
                spare_percent=10.0,
                overwrite=False,
            )
            usage = MODULE.convert(args)
            local = usage["local_usage"]
            self.assertEqual(local["grid_cells"], 8)
            self.assertEqual(local["placed_beads"], 7)
            self.assertEqual(local["blank_cells"], 1)
            self.assertEqual(local["used_mard_colors"], 4)
            self.assertEqual(local["conversion_count"], 1)
            self.assertFalse(usage["machine_pay"]["billable"])
            self.assertEqual(usage["machine_pay"]["status"], "not_connected")
            self.assertEqual(sum(row["bead_count"] for row in usage["materials"]), 7)
            self.assertEqual(next(row for row in usage["materials"] if row["mard_code"] == "F5")["spare_beads"], 1)

            with (output / "coordinates.csv").open("r", encoding="utf-8-sig", newline="") as handle:
                coordinates = list(csv.DictReader(handle))
            self.assertEqual(len(coordinates), 8)
            self.assertEqual(coordinates[0]["source_hex"], "#D80127")
            self.assertEqual(coordinates[0]["mard_code"], "F5")
            self.assertEqual(float(coordinates[0]["delta_e00"]), 0.0)
            self.assertEqual(coordinates[-1]["mard_code"], "")

            with (output / "materials.csv").open("r", encoding="utf-8-sig", newline="") as handle:
                materials = list(csv.DictReader(handle))
            self.assertEqual(len(materials), 4)
            self.assertEqual(sum(int(row["bead_count"]) for row in materials), 7)

            for name in MODULE.OUTPUT_FILES:
                self.assertTrue((output / name).is_file(), name)
            with Image.open(output / "preview.png") as preview:
                self.assertGreaterEqual(preview.width, 4)
            with Image.open(output / "pattern.png") as pattern:
                self.assertGreater(pattern.width, 4)
            persisted = json.loads((output / "usage.json").read_text(encoding="utf-8"))
            self.assertEqual(persisted["local_usage"]["placed_beads"], 7)

    def test_existing_output_requires_overwrite(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "source.png"
            Image.new("RGB", (1, 1), "#000000").save(source)
            output = root / "occupied"
            output.mkdir()
            (output / "keep.txt").write_text("keep", encoding="utf-8")
            args = Namespace(
                image=str(source), output=str(output), width=1, height=1,
                max_colors=1, palette="classic221", background="#FFFFFF",
                bead_mm=5.0, board_width=29, board_height=29,
                pack_size=1000, spare_percent=10.0, overwrite=False,
            )
            with self.assertRaisesRegex(ValueError, "已有內容"):
                MODULE.convert(args)
            self.assertEqual((output / "keep.txt").read_text(encoding="utf-8"), "keep")


if __name__ == "__main__":
    unittest.main()
