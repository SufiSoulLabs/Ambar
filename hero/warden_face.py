"""The Storm-Warden / Iron-Ringer Option A (Bell-Foundry Marshal) textures:
  1. `warden-face.webp` (1024x1024):
       Weathered 48-year-old Rajasthani veteran face directly on the `face` mesh!
       Features deep horizontal forehead & glabella furrows, thick dark salt-and-pepper brows,
       heavy weathered eyes, crisp healed diagonal nose-bridge scar, and full sculpted/painted
       salt-and-pepper beard & moustache (aligned to warden_body.npz: E=-98.1, N=-64.8, M=-44.6).
       In Phase 1 & 2, this face sits behind the real 3D `warden-mask` bronze mesh (eyes peering
       through the bronze eye cutouts!). In Phase 3 (`uBreak >= 0.90`), `warden-mask` shatters away,
       revealing this veteran face 100% natively in Three.js!
  2. `warden-break.webp` (512x512, lossless RGB):
       Drives golden molten fracture veins on the 3D `warden-mask` mesh during Phase 2 (`uBreak=0.5`):
       * R: crisp branching fracture veins across the bronze mask
       * G: progressive shard break thresholds (0.18..0.88)
       * B: initial Phase-1 hairline foundry crack on the upper right temple of the bronze mask.
"""
from __future__ import annotations

import io
import sys
from pathlib import Path

W, H = 164.0, 180.0
E = -98.1
N = -64.8
M = -44.6

SKIN = "#9e6545"
SHADE = "#7c4931"
DEEP = "#522a1d"
HIGH = "#bc825c"
GLOW = "#d29e76"
BROW_DARK = "#1d1e24"
BROW_SILVER = "#9ea4ad"
BEARD_DARK = "#2d3038"
BEARD_MID = "#6b707a"
BEARD_SILVER = "#cfd4dc"
SCAR_LIGHT = "#c79172"
SCAR_DARK = "#623525"
INK = "#14161e"
LIP_TOP = "#6e392d"
LIP_LOW = "#84483a"


def _beard_strands() -> str:
    """Soft layered organic painterly salt-and-pepper beard & moustache strokes matching Option A (zero barcode lines!)."""
    out: list[str] = []
    # Main beard base fill wrapping jaw, lower cheeks, chin & sideburns
    beard_d = (
        f"M-48 {E + 6}L-43 {E + 24}Q-36 {M - 8} -24 {M - 5}Q-16 {M - 10} 0 {M - 10}"
        f"Q16 {M - 10} 24 {M - 5}Q36 {M - 8} 43 {E + 24}L48 {E + 6}"
        f"L52 {M + 4}Q42 {M + 34} 0 {M + 42}Q-42 {M + 34} -52 {M + 4}Z"
    )
    out.append(f'<path d="{beard_d}" fill="{BEARD_DARK}" opacity=".94"/>')

    # Soft feathered tonal wash across lower cheeks & chin (organic salt-and-pepper transition)
    out.append(f'<ellipse cx="0" cy="{M + 19}" rx="28" ry="18" fill="url(#vBeardSilver)"/>')
    for s in (-1, 1):
        out.append(
            f'<g transform="scale({s} 1)">'
            f'<path d="M46 {E + 10}Q36 {M - 4} 22 {M - 2}L26 {M + 12}Q39 {M + 10} 48 {M + 12}Z" '
            f'fill="{BEARD_MID}" opacity=".42"/>'
            f"</g>"
        )

    # Layered organic curving salt-and-pepper beard brush strokes following natural jawline flow
    # (staggered lengths, soft opacities, tapered inward toward the chin — ZERO rigid vertical barcode lines!)
    brush_layers = [
        # (x0, y0, cx, cy, x1, y1, color, width, opacity)
        (4.0, M + 7.5, 3.2, M + 18.0, 1.5, M + 28.0, BEARD_SILVER, 2.2, 0.34),
        (10.5, M + 5.0, 8.8, M + 18.5, 5.2, M + 31.5, BEARD_MID, 2.4, 0.42),
        (16.0, M + 2.5, 13.5, M + 16.5, 9.0, M + 29.5, BEARD_SILVER, 2.0, 0.30),
        (22.5, M - 1.5, 19.0, M + 12.5, 13.5, M + 25.5, BEARD_MID, 2.3, 0.38),
        (29.0, M - 3.0, 24.5, M + 9.5, 18.5, M + 22.0, BEARD_SILVER, 1.8, 0.26),
        (35.5, M - 4.0, 30.8, M + 7.0, 24.0, M + 18.0, BEARD_MID, 2.1, 0.34),
        (41.0, M - 7.5, 37.0, M + 3.5, 31.0, M + 13.5, BEARD_MID, 1.9, 0.28),
        # Second staggered lower-chin soft silver-grey brush pass
        (2.0, M + 14.0, 1.2, M + 24.5, 0.4, M + 35.0, BEARD_SILVER, 2.5, 0.32),
        (7.5, M + 12.5, 6.0, M + 23.5, 3.4, M + 34.5, BEARD_SILVER, 2.1, 0.28),
        (13.5, M + 10.5, 11.2, M + 21.5, 7.6, M + 32.0, BEARD_DARK, 1.8, 0.36),
        (19.5, M + 7.5, 16.5, M + 18.0, 12.0, M + 28.0, BEARD_SILVER, 1.9, 0.24),
        (26.0, M + 4.0, 22.5, M + 14.0, 17.0, M + 23.5, BEARD_DARK, 1.7, 0.34),
    ]
    for s in (-1, 1):
        out.append(f'<g transform="scale({s} 1)">')
        for x0, y0, cx, cy, x1, y1, col, w, op in brush_layers:
            out.append(
                f'<path d="M{x0:.1f} {y0:.1f}Q{cx:.1f} {cy:.1f} {x1:.1f} {y1:.1f}" '
                f'fill="none" stroke="{col}" stroke-width="{w:.2f}" stroke-linecap="round" opacity="{op:.2f}"/>'
            )
        out.append("</g>")

    # Full weathered salt-and-pepper moustache framing the resolute mouth
    out.append(
        f'<path d="M-21 {M + 2.0}Q-14 {M - 9.5} 0 {M - 9.2}Q14 {M - 9.5} 21 {M + 2.0}'
        f'Q14 {M + 3.2} 9 {M - 1.5}Q0 {M - 2.6} -9 {M - 1.5}Q-14 {M + 3.2} -21 {M + 2.0}Z" fill="{BEARD_DARK}"/>'
    )
    for s in (-1, 1):
        out.append(f'<g transform="scale({s} 1)">')
        for x0, y0, x1, y1, col, op in (
            (1.8, M - 7.6, 12.5, M - 3.6, BEARD_SILVER, 0.45),
            (3.2, M - 5.4, 16.5, M - 0.6, BEARD_MID, 0.52),
            (6.2, M - 7.0, 19.0, M + 1.4, BEARD_SILVER, 0.40),
            (2.0, M - 3.8, 9.8, M - 2.2, BEARD_MID, 0.46),
        ):
            out.append(
                f'<path d="M{x0:.1f} {y0:.1f}Q{(x0 + x1) * 0.5:.1f} {y0 - 0.8:.1f} {x1:.1f} {y1:.1f}" '
                f'fill="none" stroke="{col}" stroke-width="1.55" stroke-linecap="round" opacity="{op:.2f}"/>'
            )
        out.append("</g>")

    # Clean soul-patch & mouth cutout so lips remain visible inside the full veteran beard
    out.append(
        f'<path d="M-13.5 {M - 1.6}Q0 {M - 3.4} 13.5 {M - 1.6}Q10.5 {M + 5.6} 0 {M + 6.0}'
        f'Q-10.5 {M + 5.6} -13.5 {M - 1.6}Z" fill="{SKIN}"/>'
    )
    out.append(
        f'<path d="M-5.0 {M + 5.8}Q0 {M + 7.2} 5.0 {M + 5.8}L3.5 {M + 13.5}Q0 {M + 15.0} -3.5 {M + 13.5}Z" '
        f'fill="{BEARD_DARK}" opacity=".88"/>'
    )
    return "".join(out)


def veteran_face_svg() -> str:
    """Weathered 48-year-old Rajasthani Bell-Foundry Marshal face (Option A Unmasked)."""
    defs = f"""<defs>
      <linearGradient id="vSide" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="{SHADE}" stop-opacity="0"/>
        <stop offset="48%" stop-color="{SHADE}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="{DEEP}" stop-opacity="0.65"/>
      </linearGradient>
      <radialGradient id="vCheekHi" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{HIGH}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="{HIGH}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="vEyeHollow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{DEEP}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="{DEEP}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="vBeardSilver" cx="50%" cy="52%" r="52%">
        <stop offset="0%" stop-color="{BEARD_SILVER}" stop-opacity="0.42"/>
        <stop offset="55%" stop-color="{BEARD_MID}" stop-opacity="0.30"/>
        <stop offset="100%" stop-color="{BEARD_DARK}" stop-opacity="0"/>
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
        o.append(f'<rect x="34" y="{E - 72}" width="54" height="176" fill="url(#vSide)"/>')
        o.append(f'<ellipse cx="36" cy="{E + 14}" rx="12" ry="5.5" fill="url(#vCheekHi)"/>')
        # Deep-set weathered veteran eye socket shadow & defined open lower lid contour
        o.append(f'<ellipse cx="22.5" cy="{E + 1.5}" rx="15" ry="9.5" fill="url(#vEyeHollow)"/>')
        # Clean arched upper eyelid crease (open, calm, determined veteran eyes — zero squint!)
        path(
            f"M9.8 {E - 9.2}Q22.5 {E - 15.2} 36.2 {E - 8.2}L35.2 {E - 7.0}Q22.5 {E - 13.4} 10.6 {E - 8.0}Z",
            DEEP,
            'opacity=".84"',
        )
        stroke(f"M12.6 {E + 7.2}Q23.0 {E + 9.4} 34.2 {E + 6.2}", DEEP, 1.15, 'opacity=".58"')
        stroke(f"M35.5 {E - 1.0}L42.5 {E - 3.4}", DEEP, 1.00, 'opacity=".52"')
        stroke(f"M35.5 {E + 2.4}L42.8 {E + 3.4}", DEEP, 0.95, 'opacity=".48"')
        # Nasolabial weathered cheek fold descending toward beard
        stroke(f"M11.5 {N + 5.0}Q20.5 {N + 13.0} 24.5 {M - 3.0}", DEEP, 1.30, 'opacity=".52"')

        # Thick dark salt-and-pepper veteran brows (stern, authoritative, clear of open eyes!)
        path(
            f"M6.5 {E - 14.0}L8.4 {E - 21.8}Q22.0 {E - 24.8} 35.5 {E - 23.0}"
            f"L43.5 {E - 16.8}Q34.5 {E - 18.6} 22.8 {E - 17.8}Q12.8 {E - 16.8} 6.5 {E - 14.0}Z",
            BROW_DARK,
        )
        stroke(f"M11.0 {E - 18.4}Q22.5 {E - 21.2} 34.0 {E - 20.0}", BROW_SILVER, 1.25, 'opacity=".56"')
        stroke(f"M15.0 {E - 16.2}Q24.5 {E - 18.0} 31.0 {E - 17.4}", BROW_SILVER, 1.00, 'opacity=".45"')
        stroke(f"M9.4 {N + 5.8}Q7.2 {N + 7.8} 3.4 {N + 7.0}", DEEP, 1.35, 'opacity=".88"')
        o.append("</g>")

    # Deep horizontal forehead furrows + stern glabella frown lines (48-year-old Bell-Foundry Marshal!)
    stroke(f"M-26 {E - 31}Q0 {E - 28.8} 26 {E - 31}", DEEP, 1.25, 'opacity=".56"')
    stroke(f"M-22 {E - 25.5}Q0 {E - 23.4} 22 {E - 25.5}", DEEP, 1.15, 'opacity=".52"')
    stroke(f"M-3.4 {E - 19.8}L-2.6 {E - 12.2}", DEEP, 1.45, 'opacity=".72"')
    stroke(f"M3.4 {E - 19.8}L2.6 {E - 12.2}", DEEP, 1.45, 'opacity=".72"')

    # Broad veteran nose bridge + bold cast shadow + warm highlight
    path(
        f"M2.2 {E - 8}L7.4 {E - 8}Q5.0 {E + 10} 6.0 {N - 2}L9.6 {N + 5.5}Q5.4 {N + 8.8} 0 {N + 7.6}L2.8 {N + 1}Z",
        DEEP,
        'opacity=".52"',
    )
    path(
        f"M-2.6 {E - 8}L2.0 {E - 8}L1.8 {N - 4}L3.2 {N + 1.8}Q0 {N + 5.4} -3.6 {N + 1.8}L-2.2 {N - 4}Z",
        HIGH,
        'opacity=".58"',
    )
    o.append(f'<ellipse cx="0.0" cy="{N + 0.5}" rx="2.3" ry="1.5" fill="{GLOW}" opacity=".70"/>')

    # Crisp healed diagonal nose-bridge & right-brow foundry scar (Option A Unmasked signature detail!)
    stroke(f"M-7.2 {E - 13.0}L-1.0 {E - 4.0}L6.8 {E + 6.5}L10.5 {E + 14.0}", SCAR_DARK, 2.2, 'opacity=".78"')
    stroke(f"M-6.4 {E - 12.6}L-0.4 {E - 3.6}L7.4 {E + 6.9}L11.0 {E + 14.3}", SCAR_LIGHT, 1.25, 'opacity=".88"')

    # Full salt-and-pepper veteran beard & moustache
    o.append(_beard_strands())

    # Stern, resolute veteran mouth framed cleanly inside moustache & beard
    path(
        f"M-12.6 {M - 0.2}Q-5.4 {M - 3.2} 0 {M - 2.4}Q5.4 {M - 3.2} 12.6 {M - 0.2}"
        f"Q0 {M + 1.4} -12.6 {M - 0.2}Z",
        LIP_TOP,
    )
    path(
        f"M-11.2 {M + 0.4}Q0 {M + 1.8} 11.2 {M + 0.4}Q5.8 {M + 5.2} 0 {M + 5.5}Q-5.8 {M + 5.2} -11.2 {M + 0.4}Z",
        LIP_LOW,
    )
    stroke(f"M-13.8 {M + 0.4}Q0 {M + 0.9} 13.8 {M + 0.4}", "#241110", 1.45)

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f"{defs}"
        f'<g>{"".join(o)}</g>'
        f'<path d="M{-W / 2:.1f} {-H:.1f}h8v8h-8Z" fill="{INK}"/>'
        f'<path d="M{-W / 2 + 8:.1f} {-H:.1f}h8v8h-8Z" fill="{BROW_DARK}"/>'
        f"</svg>"
    )


MASK_CLIP = (
    f"M0 {E - 44} C28 {E - 42}, 52 {E - 24}, 54 {E - 2} "
    f"L50 {E + 28} L42 {M + 18} Q26 {M + 40} 0 {M + 44} "
    f"Q-26 {M + 40} -42 {M + 18} L-50 {E + 28} L-54 {E - 2} "
    f"C-52 {E - 24}, -28 {E - 42}, 0 {E - 44} Z"
)

CRACK_LINES = [
    f"M16 {E - 36}L20 {E - 18}L12 {E - 4}L14 {E + 18}L30 {M + 12}L40 {M + 20}",
    f"M14 {E + 18}L48 {E + 10}",
    f"M14 {M + 2}L0 {M + 2}L0 {M + 40}",
    f"M-16 {E - 34}L-18 {E - 16}L-12 {E - 2}L-14 {E + 18}L-30 {M + 12}L-40 {M + 20}",
    f"M-14 {E + 18}L-48 {E + 10}",
    f"M-14 {M + 2}L0 {M + 2}",
    f"M0 {E - 40}L3 {E - 18}L-2 {N + 4}L2 {M + 4}",
    f"M20 {E - 18}L44 {E - 12}",
    f"M-18 {E - 16}L-44 {E - 12}",
]

SHARDS = [
    (0.18, f"M10 {E + 8}L56 {E + 6}L56 {E + 36}L42 {M + 26}L12 {M + 4}Z"),
    (0.32, f"M12 {M + 4}L42 {M + 26}L24 {M + 46}L0 {M + 48}L0 {M + 4}Z"),
    (0.45, f"M-10 {E + 8}L-56 {E + 6}L-56 {E + 36}L-42 {M + 26}L-12 {M + 4}Z"),
    (0.56, f"M-12 {M + 4}L-42 {M + 26}L-24 {M + 46}L0 {M + 48}L0 {M + 4}Z"),
    (0.68, f"M4 {E - 46}L56 {E - 36}L56 {E + 8}L10 {E + 8}L2 {E - 10}Z"),
    (0.80, f"M-4 {E - 46}L-56 {E - 36}L-56 {E + 8}L-10 {E + 8}L-2 {E - 10}Z"),
    (0.88, f"M-12 {E - 46}L12 {E - 46}L12 {M + 6}L-12 {M + 6}Z"),
]

# Phase-1/2 subtle hairline crack on upper right temple of the 3D mask (B channel — clean, zero face clutter!)
HAIRLINE_CRACK = [
    (f"M18 {E - 36}L23 {E - 22}L18 {E - 10}", 1.6),
]


def break_channel_svgs() -> tuple[str, str, str]:
    header = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f'<defs><clipPath id="m"><path d="{MASK_CLIP}"/></clipPath></defs>'
        f'<rect x="-92" y="-190" width="184" height="200" fill="#000"/>'
    )
    r_svg = (
        header
        + '<g clip-path="url(#m)" fill="none" stroke="#fff" stroke-width="2.4" '
        + 'stroke-linejoin="round" stroke-linecap="round">'
        + "".join(f'<path d="{d}"/>' for d in CRACK_LINES)
        + "</g></svg>"
    )
    g_paths = []
    for thresh, d in reversed(SHARDS):
        val = max(1, min(255, round(thresh * 255)))
        g_paths.append(f'<path d="{d}" fill="#{val:02x}{val:02x}{val:02x}"/>')
    g_svg = header + '<g clip-path="url(#m)">' + "".join(g_paths) + "</g></svg>"
    b_svg = (
        header
        + '<g clip-path="url(#m)" fill="none" stroke="#fff" stroke-linejoin="round" stroke-linecap="round">'
        + "".join(f'<path d="{d}" stroke-width="{w}"/>' for d, w in HAIRLINE_CRACK)
        + "</g></svg>"
    )
    return r_svg, g_svg, b_svg


def render(out_face_webp: Path, out_break_webp: Path, out_face_png: Path | None = None) -> None:
    import cairosvg
    from PIL import Image

    def raster(src: str, size: int = 1024) -> Image.Image:
        data = cairosvg.svg2png(bytestring=src.encode(), output_width=size, output_height=size)
        return Image.open(io.BytesIO(data)).convert("RGB")

    out_face_webp.parent.mkdir(parents=True, exist_ok=True)
    out_break_webp.parent.mkdir(parents=True, exist_ok=True)

    face_img = raster(veteran_face_svg(), 1024)
    face_img.save(out_face_webp, format="WEBP", quality=92)
    if out_face_png is not None:
        out_face_png.parent.mkdir(parents=True, exist_ok=True)
        face_img.save(out_face_png, format="PNG")

    r_svg, g_svg, b_svg = break_channel_svgs()
    r_ch = raster(r_svg, 1024).getchannel(0)
    g_ch = raster(g_svg, 1024).getchannel(0)
    b_ch = raster(b_svg, 1024).getchannel(0)
    brk = Image.merge(
        "RGB",
        (
            r_ch.resize((512, 512), Image.LANCZOS),
            g_ch.resize((512, 512), Image.NEAREST),
            b_ch.resize((512, 512), Image.LANCZOS),
        ),
    )
    brk.save(out_break_webp, format="WEBP", lossless=True)
    print(f"Saved {out_face_webp} ({out_face_webp.stat().st_size:,} bytes)")
    print(f"Saved {out_break_webp} ({out_break_webp.stat().st_size:,} bytes)")


if __name__ == "__main__":
    face_out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/SufiSoulLabs/ambar/actors/warden-face.webp")
    break_out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("/home/antigravity/SufiSoulLabs/ambar/actors/warden-break.webp")
    png_copy = Path(sys.argv[3]) if len(sys.argv) > 3 else None
    render(face_out, break_out, png_copy)
