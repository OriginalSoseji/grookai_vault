"""Verify the existing synthetic identity-label fixtures after native-resolution PDF rendering.

Generate inputs with IDENTITY_LABEL_QA_DIR and test/identity_label_document_test.dart.
Requires installed Poppler, pypdf and OpenCV. Performs no printing or network access.
"""
import argparse
import datetime
import hashlib
import json
import pathlib
import subprocess

import cv2
import pypdf

DPI = 203
EXPECTED = [
    "https://grookaivault.com/q/GVVI-AC000001-000001",
    "https://grookaivault.com/q/GVVI-AC000001-000002",
]
FORMATS = {"p21": (40, 14), "munbyn": (102, 152)}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def qualify(qa_dir, output):
    output.mkdir(parents=True, exist_ok=False)
    result = {
        "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "version": "P21_PDF_NATIVE_RESOLUTION_QA_V1",
        "pass": False,
        "dpi": DPI,
        "synthetic_fixtures_only": True,
        "thresholding_or_resizing": False,
        "physical_printer_acceptance": False,
        "network_or_production_operations": 0,
        "tool_versions": {"opencv": cv2.__version__, "pypdf": pypdf.__version__},
        "inputs": [],
        "pages": [],
    }
    try:
        for name, dimensions in FORMATS.items():
            source = qa_dir / f"{name}-labels.pdf"
            if not source.is_file() or source.stat().st_size > 10 * 1024 * 1024:
                raise ValueError(f"Missing or oversized synthetic {name} PDF")
            result["inputs"].append({"path": str(source), "sha256": sha256(source)})
            reader = pypdf.PdfReader(source)
            if len(reader.pages) != len(EXPECTED):
                raise ValueError(f"Expected exactly two synthetic {name} pages")
            folder = output / name
            folder.mkdir()
            subprocess.run(
                ["pdftoppm", "-r", str(DPI), "-png", str(source), str(folder / "page")],
                capture_output=True,
                check=True,
                timeout=60,
            )
            for number, (page, expected) in enumerate(zip(reader.pages, EXPECTED), 1):
                size = (float(page.mediabox.width), float(page.mediabox.height))
                exact_size = all(
                    abs(actual - mm * 72 / 25.4) < 0.01
                    for actual, mm in zip(size, dimensions)
                )
                image_path = folder / f"page-{number}.png"
                image = cv2.imread(str(image_path))
                if image is None:
                    raise ValueError(f"Missing rendered {name} page {number}")
                decoded, _, _ = cv2.QRCodeDetector().detectAndDecode(image)
                result["pages"].append({
                    "format": name,
                    "page": number,
                    "paper_mm": dimensions,
                    "size_points": size,
                    "exact_size": exact_size,
                    "image": {"path": str(image_path), "sha256": sha256(image_path)},
                    "expected_test_payload": expected,
                    "decoded": decoded,
                    "pass": exact_size and decoded == expected,
                })
        result["pass"] = len(result["pages"]) == 4 and all(
            page["pass"] for page in result["pages"]
        )
    except Exception as error:
        result["error"] = f"{type(error).__name__}: {error}"
    (output / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--qa-dir", required=True, type=pathlib.Path)
    parser.add_argument("--output", required=True, type=pathlib.Path)
    args = parser.parse_args()
    result = qualify(args.qa_dir.resolve(), args.output.resolve())
    print(json.dumps({"pass": result["pass"], "pages": len(result["pages"])}))
    raise SystemExit(0 if result["pass"] else 1)
