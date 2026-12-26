"""Kavi's drawn face texture (1024x1024 WebP) in exact millimeter UV coordinates.

Polish Wave 2 (#47):
  - Feathered SVG gradients for cheekbone contour & jaw shade (ZERO sharp rectangular cheek-strap
    stripes under Three.js stepped gouache lighting in the 55mm Fifth Bell close-up!).
  - Clean subtle adult jaw warmth, fuller focused level brows, warm confident eyes, composed mouth.
"""
from __future__ import annotations

import io
import sys
from pathlib import Path

W, H = 164.0, 180.0
E = -98.0
N = -69.5
M = -46.8

SKIN = "#b3724a"
SHADE = "#985a3a"
WARM_SHADE = "#8c4f33"
DEEP = "#613222"
HIGH = "#cb8e63"
GLOW = "#e1b488"
BROW = "#18131a"
INK = "#110e16"
LIP_TOP = "#804434"
LIP_LOW = "#995743"
LIP_HI = "#bc7a62"


def svg() -> str:
    defs = f"""<defs>
      <linearGradient id="sideL" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="{SHADE}" stop-opacity="0"/>
        <stop offset="55%" stop-color="{SHADE}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="{WARM_SHADE}" stop-opacity="0.52"/>
      </linearGradient>
      <radialGradient id="cheekHi" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{HIGH}" stop-opacity="0.40"/>
        <stop offset="100%" stop-color="{HIGH}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="cheekShade" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{WARM_SHADE}" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="{WARM_SHADE}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="jawTone" cx="50%" cy="60%" r="55%">
        <stop offset="0%" stop-color="{WARM_SHADE}" stop-opacity="0.18"/>
        <stop offset="70%" stop-color="{WARM_SHADE}" stop-opacity="0.10"/>
        <stop offset="100%" stop-color="{WARM_SHADE}" stop-opacity="0"/>
      </radialGradient>
    </defs>"""

    o: list[str] = [f'<rect x="-92" y="-190" width="184" height="200" fill="{SKIN}"/>']

    def path(d: str, fill: str, extra: str = "") -> None:
        o.append(f'<path d="{d}" fill="{fill}" {extra}/>')

    def stroke(d: str, color: str, width: float, extra: str = "") -> None:
        o.append(
            f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" '
            f'stroke-linejoin="round" stroke-linecap="round" {extra}/>'
        )

    for s in (-1, 1):
        o.append(f'<g transform="scale({s} 1)">')
        # Soft feathered temple-to-jaw side plane (zero hard polygonal edges!)
        o.append(f'<rect x="34" y="{E - 72}" width="54" height="176" fill="url(#sideL)"/>')
        # Gentle feathered under-cheek contour & cheekbone highlight
        o.append(f'<ellipse cx="42" cy="{E + 29}" rx="15" ry="9.5" fill="url(#cheekShade)"/>')
        o.append(f'<ellipse cx="34" cy="{E + 13}" rx="13" ry="5.5" fill="url(#cheekHi)"/>')

        # Clean upper eyelid crease + gentle lower-lid contour
        path(
            f"M10.2 {E - 9.4}Q21.2 {E - 15.2} 34.8 {E - 8.0}L33.8 {E - 6.8}Q21.2 {E - 13.2} 11.0 {E - 8.2}Z",
            DEEP,
            'opacity=".84"',
        )
        stroke(f"M13.8 {E + 6.4}Q22.0 {E + 7.9} 31.6 {E + 5.6}", SHADE, 1.0, 'opacity=".42"')

        # Fuller, naturally tapered focused level brows (strong character, never flat rectangles)
        path(
            f"M7.8 {E - 15.2}L9.0 {E - 21.8}Q21.0 {E - 24.4} 32.5 {E - 22.0}"
            f"L40.5 {E - 16.4}Q32.2 {E - 18.0} 21.8 {E - 17.6}Q13.2 {E - 17.0} 7.8 {E - 15.2}Z",
            BROW,
        )
        # Clean nostril wing contour
        stroke(f"M8.4 {N + 5.6}Q6.5 {N + 7.5} 3.1 {N + 6.8}", DEEP, 1.15, 'opacity=".84"')
        o.append("</g>")

    # Straight adult nose bridge light plane & gentle underside shadow
    path(
        f"M-2.1 {E - 7}L2.1 {E - 7}L1.7 {N - 5}L3.3 {N + 1.4}Q0 {N + 4.6} -3.3 {N + 1.4}L-1.7 {N - 5}Z",
        HIGH,
        'opacity=".52"',
    )
    o.append(f'<ellipse cx="0.6" cy="{N + 0.3}" rx="2.0" ry="1.3" fill="{GLOW}" opacity=".70"/>')
    path(
        f"M-6.0 {N + 5.5}Q0 {N + 8.6} 6.0 {N + 5.5}Q0 {N + 7.1} -6.0 {N + 5.5}Z",
        SHADE,
        'opacity=".48"',
    )

    # Soft feathered adult chin/jaw tone (completely smooth — zero strap lines!)
    o.append(f'<ellipse cx="0" cy="{M + 17}" rx="28" ry="14" fill="url(#jawTone)"/>')
    path(f"M-7.0 {M + 10.2}Q0 {M + 12.6} 7.0 {M + 10.2}Q0 {M + 14.5} -7.0 {M + 10.2}Z", SHADE, 'opacity=".36"')

    # Calm, composed adult mouth
    path(
        f"M-14.2 {M - 0.2}Q-6.4 {M - 4.0} -2.0 {M - 3.2}Q0 {M - 2.6} 2.0 {M - 3.2}"
        f"Q6.4 {M - 4.0} 14.2 {M - 0.2}Q0 {M + 1.8} -14.2 {M - 0.2}Z",
        LIP_TOP,
    )
    path(
        f"M-12.8 {M + 0.4}Q0 {M + 2.1} 12.8 {M + 0.4}Q7.2 {M + 6.6} 0 {M + 7.0}"
        f"Q-7.2 {M + 6.6} -12.8 {M + 0.4}Z",
        LIP_LOW,
    )
    path(
        f"M-4.8 {M + 3.4}Q0 {M + 4.4} 4.8 {M + 3.4}Q0 {M + 5.5} -4.8 {M + 3.4}Z",
        LIP_HI,
        'opacity=".74"',
    )
    stroke(
        f"M-16.2 {M - 1.1}Q-11.8 {M + 0.2} -6.0 {M + 0.7}Q0 {M + 1.1} 6.0 {M + 0.7}"
        f"Q11.8 {M + 0.2} 16.2 {M - 1.1}",
        "#321816",
        1.3,
    )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f"{defs}"
        f'<g>{"".join(o)}</g>'
        f'<path d="M{-W / 2:.1f} {-H:.1f}h8v8h-8Z" fill="{INK}"/>'
        f'<path d="M{-W / 2 + 8:.1f} {-H:.1f}h8v8h-8Z" fill="{BROW}"/>'
        f"</svg>"
    )


def render(out_webp: Path, out_png: Path | None = None) -> None:
    import cairosvg
    from PIL import Image

    png_bytes = cairosvg.svg2png(bytestring=svg().encode(), output_width=1024, output_height=1024)
    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    out_webp.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_webp, format="WEBP", quality=92)
    if out_png is not None:
        out_png.parent.mkdir(parents=True, exist_ok=True)
        img.save(out_png, format="PNG")
    print(f"Saved {out_webp} ({out_webp.stat().st_size:,} bytes)")


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/SufiSoulLabs/ambar/actors/hero-face.webp")
    png_copy = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    render(target, png_copy)
