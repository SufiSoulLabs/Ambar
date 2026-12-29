"""Portable image contact-sheet, value-comparison, and frame-stats utility for AMBAR tests.

Usage:
  python3 _sheets.py sheet OUT.png COLS IN1.png IN2.png ...
  python3 _sheets.py value OUT.png IN1.png IN2.png ...
  python3 _sheets.py stats IN.png
"""
import sys
from PIL import Image, ImageStat


def cmd_sheet(args):
    out, cols_str, *files = args
    cols = max(1, int(cols_str))
    pics = [Image.open(f).convert("RGB") for f in files]
    w, h = pics[0].size
    cell_w = w * 2 // max(2, cols)
    cell_h = h * 2 // max(2, cols)
    rows = (len(pics) + cols - 1) // cols
    sheet = Image.new("RGB", (cell_w * cols, cell_h * rows))
    for i, pic in enumerate(pics):
        pic.thumbnail((cell_w, cell_h))
        sheet.paste(pic, ((i % cols) * cell_w, (i // cols) * cell_h))
    sheet.save(out)


def cmd_value(args):
    out, *files = args
    rows = []
    for f in files:
        im = Image.open(f).convert("RGB")
        resize_w = lambda w: im.resize((w, max(1, round(im.height * w / im.width))))
        big = resize_w(640)
        grey = big.convert("L").convert("RGB")
        tiny = resize_w(160).convert("L").convert("RGB")
        row = Image.new("RGB", (1460, big.height + 6))
        row.paste(big, (0, 0))
        row.paste(grey, (646, 0))
        row.paste(tiny, (1294, 0))
        rows.append(row)
    sheet = Image.new("RGB", (1460, sum(r.height for r in rows)))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y))
        y += r.height
    sheet.save(out)


def cmd_stats(args):
    im = Image.open(args[0]).convert("RGB")
    st = ImageStat.Stat(im)
    mean = sum(st.mean) / 3.0
    std = sum(st.stddev) / 3.0
    print(f"{mean:.2f} {std:.2f} {im.width} {im.height}")


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "sheet":
        cmd_sheet(sys.argv[2:])
    elif mode == "value":
        cmd_value(sys.argv[2:])
    elif mode == "stats":
        cmd_stats(sys.argv[2:])
    else:
        raise SystemExit(f"Unknown mode: {mode}")
