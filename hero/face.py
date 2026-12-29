"""Kavi Option C (Monsoon Ascetic) face texture (1024x1024 WebP) in millimeter UV coordinates.

Calibrated to exact 3D landmarks of kavi_body.npz:
  - viewBox = "-82 -180 164 180"
  - Eye center E = -98.1 mm (x = +/- 18.9 mm)
  - Nose tip   N = -72.4 mm (nostril base -66.5 mm)
  - Mouth slit M = -52.0 mm (chin bottom ~ -20 mm)
Weathered ~26-year-old Rajasthani fighter: intense calm dark eyes, strong rugged brows,
defined nose shadow, resolute mouth, subtle feathered light jaw/chin stubble.
"""
from __future__ import annotations

import io
import math
import sys
from pathlib import Path

W, H = 164.0, 180.0
E = -98.1
N = -72.4
M = -52.0

SKIN = "#b16f48"
SHADE = "#935435"
WARM_SHADE = "#82462b"
DEEP = "#592d1e"
HIGH = "#ca8c61"
GLOW = "#e0b388"
BROW = "#171218"
INK = "#110d14"
LIP_TOP = "#7a3f30"
LIP_LOW = "#93523e"
LIP_HI = "#b5745b"
STUBBLE = "#4b2b1f"


def _stubble_dots() -> str:
    """Subtle fine deterministic trimmed stubble stipple across jaw/chin/upper-lip (natural up close!)."""
    dots: list[str] = []
    # Deterministic golden-ratio scatter inside jaw/chin horseshoe + moustache band
    n = 420
    phi = 0.61803398875
    for i in range(n):
        u = ((i + 0.5) / n)
        v = (i * phi) % 1.0
        # Jaw/chin region: x in [-40, 40], y in [M-8, M+33]
        x = (u * 2.0 - 1.0) * 41.0
        y = (M - 8.5) + v * 41.5
        # Keep inside natural trimmed beard/stubble zone (exclude cheeks & inner lips)
        jaw_dist = ((x / 38.0) ** 2) + (((y - (M + 10.0)) / 24.0) ** 2)
        in_mouth = (abs(x) < 16.5) and (M - 4.2 < y < M + 6.8)
        above_jaw = y < M - 1.5 and abs(x) < 28.0
        in_stache = (abs(x) < 15.5) and (M - 8.2 < y < M - 3.6)
        if in_mouth:
            continue
        if (jaw_dist <= 1.0 and not above_jaw) or in_stache:
            # Fade gently near upper edge
            edge_fade = max(0.15, min(0.50, (1.0 - jaw_dist) * 0.75)) if not in_stache else 0.32
            r = 0.45 + 0.35 * ((i * 17) % 10) / 10.0
            dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.2f}" fill="{STUBBLE}" opacity="{edge_fade:.2f}"/>')
    return "".join(dots)


def svg() -> str:
    defs = f"""<defs>
      <linearGradient id="sideL" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="{SHADE}" stop-opacity="0"/>
        <stop offset="52%" stop-color="{SHADE}" stop-opacity="0.38"/>
        <stop offset="100%" stop-color="{WARM_SHADE}" stop-opacity="0.58"/>
      </linearGradient>
      <radialGradient id="cheekHi" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{HIGH}" stop-opacity="0.44"/>
        <stop offset="100%" stop-color="{HIGH}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="cheekShade" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{WARM_SHADE}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="{WARM_SHADE}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="jawStubble" cx="50%" cy="58%" r="54%">
        <stop offset="0%" stop-color="{STUBBLE}" stop-opacity="0.24"/>
        <stop offset="68%" stop-color="{STUBBLE}" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="{STUBBLE}" stop-opacity="0"/>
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
        o.append(f'<rect x="32" y="{E - 72}" width="56" height="176" fill="url(#sideL)"/>')
        o.append(f'<ellipse cx="38" cy="{E + 27}" rx="14" ry="8.5" fill="url(#cheekShade)"/>')
        o.append(f'<ellipse cx="31" cy="{E + 13}" rx="12" ry="4.8" fill="url(#cheekHi)"/>')

        # Intense, calm dark eyes: crisp upper lid crease + defined lower-eye contour
        path(
            f"M8.4 {E - 8.6}Q19.0 {E - 14.2} 31.8 {E - 7.4}L30.8 {E - 6.2}Q19.0 {E - 12.2} 9.2 {E - 7.4}Z",
            DEEP,
            'opacity=".88"',
        )
        stroke(f"M11.0 {E + 6.0}Q19.2 {E + 7.6} 28.6 {E + 5.2}", DEEP, 1.05, 'opacity=".46"')

        # Strong rugged adult Rajasthani brows (focused, confident, thick medial head)
        path(
            f"M5.8 {E - 14.2}L7.0 {E - 21.6}Q19.0 {E - 23.8} 30.8 {E - 21.8}"
            f"L38.6 {E - 16.0}Q30.2 {E - 17.4} 19.6 {E - 16.8}Q11.2 {E - 16.2} 5.8 {E - 14.2}Z",
            BROW,
        )
        # Nostril wing shadow
        stroke(f"M8.2 {N + 5.8}Q6.2 {N + 7.6} 3.0 {N + 6.9}", DEEP, 1.2, 'opacity=".88"')
        o.append("</g>")

    # Subtle focused glabella vertical crease between strong brows
    stroke(f"M-2.2 {E - 16.8}L-1.8 {E - 12.5}", WARM_SHADE, 1.0, 'opacity=".45"')
    stroke(f"M2.2 {E - 16.8}L1.8 {E - 12.5}", WARM_SHADE, 1.0, 'opacity=".45"')

    # Defined straight nose bridge + subtle directional shadow plane + warm tip highlight
    path(
        f"M2.0 {E - 8}L6.0 {E - 8}Q3.8 {E + 8} 4.6 {N - 2}L7.8 {N + 5.2}Q4.4 {N + 8.2} 0 {N + 7.0}L2.2 {N + 1}Z",
        WARM_SHADE,
        'opacity=".46"',
    )
    path(
        f"M-2.2 {E - 8}L1.8 {E - 8}L1.6 {N - 4}L2.8 {N + 1.5}Q0 {N + 4.8} -3.2 {N + 1.5}L-1.8 {N - 4}Z",
        HIGH,
        'opacity=".56"',
    )
    o.append(f'<ellipse cx="0.2" cy="{N + 0.3}" rx="2.0" ry="1.3" fill="{GLOW}" opacity=".72"/>')
    path(f"M-6.2 {N + 5.6}Q0 {N + 8.8} 6.2 {N + 5.6}Q0 {N + 7.2} -6.2 {N + 5.6}Z", DEEP, 'opacity=".52"')

    # Light weathered jaw/chin stubble (feathered gradient + crisp fine stipple — Option C!)
    o.append(f'<ellipse cx="0" cy="{M + 14}" rx="36" ry="18" fill="url(#jawStubble)"/>')
    o.append(_stubble_dots())
    path(f"M-7.2 {M + 9.4}Q0 {M + 11.8} 7.2 {M + 9.4}Q0 {M + 13.8} -7.2 {M + 9.4}Z", WARM_SHADE, 'opacity=".45"')

    # Resolute, calm closed adult mouth (zero smirk, masculine firm lip line)
    path(
        f"M-14.0 {M - 0.1}Q-6.2 {M - 3.8} -2.0 {M - 3.0}Q0 {M - 2.4} 2.0 {M - 3.0}"
        f"Q6.2 {M - 3.8} 14.0 {M - 0.1}Q0 {M + 1.6} -14.0 {M - 0.1}Z",
        LIP_TOP,
    )
    path(
        f"M-12.4 {M + 0.5}Q0 {M + 1.9} 12.4 {M + 0.5}Q6.8 {M + 6.2} 0 {M + 6.5}"
        f"Q-6.8 {M + 6.2} -12.4 {M + 0.5}Z",
        LIP_LOW,
    )
    path(f"M-4.6 {M + 3.2}Q0 {M + 4.1} 4.6 {M + 3.2}Q0 {M + 5.2} -4.6 {M + 3.2}Z", LIP_HI, 'opacity=".70"')
    stroke(
        f"M-15.6 {M + 0.3}Q-10.5 {M + 0.2} -5.5 {M + 0.5}Q0 {M + 0.8} 5.5 {M + 0.5}"
        f"Q10.5 {M + 0.2} 15.6 {M + 0.3}",
        "#2e1513",
        1.35,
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
