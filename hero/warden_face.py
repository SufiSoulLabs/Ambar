"""The Storm-Warden's bronze storm-mask (warden-face.webp) & progressive crack map (warden-break.webp).

Refined per Visual Critic Round 1 & lessons.md (*A handsome villain*):
  - `warden-face.webp` (1024x1024):
      Ornate hammered bronze storm-mask (#9A6C3C / #B8844A / #DCAF72) with oxidized
      verdigris-silver filigree (#529B8E / #8CE0D0) and dark eye apertures.
  - `warden-break.webp` (512x512, lossless WebP):
      * R: crisp fracture crack lines along shard boundaries (glow #F5BE4F gold as mask cracks)
      * G: progressive shard break thresholds covering 100% of the bronze mask INCLUDING outer
           bevel rim & shadow (0.00 = unmasked skin/eyes; 0.16..0.92 = Phases 1-3) so at
           uBreak=1.0 ZERO residual bronze mask rim remains on the cheeks!
      * B: single clean diagonal temple-to-cheek scar (present from Phase 0, remains as a
           subtle healed gold scar when unmasked).
  - Also exposes `human_face_svg()` for Phase-2/3 heavy-lidded handsome-villain visual verification:
      heavy dark-lined eyelids, strong angular brows, sculpted cheekbone shade planes, serene half-smile.
"""
from __future__ import annotations

import io
import sys
from pathlib import Path

W, H = 164.0, 180.0
E = -98.0
N = -69.5
M = -46.8

SKIN = "#a66c4c"
SKIN_SHADE = "#824d36"
SKIN_HOLLOW = "#683828"
SKIN_HIGH = "#c28660"
SKIN_TOP = "#d8a47c"
LID_DARK = "#2d1824"

BRONZE_BASE = "#9a6c3c"
BRONZE_DARK = "#593e24"
BRONZE_DEEP = "#2b1e16"
BRONZE_HI = "#b8844a"
BRONZE_RIM = "#dcaf72"
VERDIGRIS = "#529b8e"
VERDIGRIS_HI = "#8ce0d0"
INK = "#141824"

MASK_OUTLINE = (
    f"M0 {E - 50} "
    f"C26 {E - 48}, 49 {E - 32}, 52 {E - 6} "
    f"L49 {E + 22} L41 {M + 10} "
    f"Q26 {M + 34} 0 {M + 38} "
    f"Q-26 {M + 34} -41 {M + 10} "
    f"L-49 {E + 22} L-52 {E - 6} "
    f"C-49 {E - 32}, -26 {E - 48}, 0 {E - 50} Z"
)

# Slightly expanded clip covering outer bronze bevel + cast shadow 100% so ZERO rim lingers at uBreak=1.0!
MASK_FULL_CLIP = (
    f"M0 {E - 54} "
    f"C29 {E - 52}, 54 {E - 35}, 56 {E - 6} "
    f"L53 {E + 25} L45 {M + 13} "
    f"Q28 {M + 39} 0 {M + 43} "
    f"Q-28 {M + 39} -45 {M + 13} "
    f"L-53 {E + 25} L-56 {E - 6} "
    f"C-54 {E - 35}, -29 {E - 52}, 0 {E - 54} Z"
)

EYE_CUT = (
    f"M9.4 {E - 1.6}Q15.5 {E - 9.4} 24.5 {E - 8.6}"
    f"Q31.8 {E - 7.4} 35.6 {E - 2.0}Q31.5 {E + 4.4} 22.4 {E + 5.0}"
    f"Q13.6 {E + 4.6} 9.4 {E - 1.6}Z"
)


def human_face_svg() -> str:
    """The Storm-Warden's calm, dignified unmasked face (heavy dark-lined eyes, strong brows, serene half-smile)."""
    defs = f"""<defs>
      <linearGradient id="wSide" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="{SKIN_SHADE}" stop-opacity="0"/>
        <stop offset="50%" stop-color="{SKIN_SHADE}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="{SKIN_HOLLOW}" stop-opacity="0.65"/>
      </linearGradient>
      <radialGradient id="wCheek" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{SKIN_HOLLOW}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="{SKIN_HOLLOW}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="wHi" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="{SKIN_HIGH}" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="{SKIN_HIGH}" stop-opacity="0"/>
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
        o.append(f'<rect x="32" y="{E - 72}" width="56" height="176" fill="url(#wSide)"/>')
        o.append(f'<ellipse cx="42" cy="{E + 27}" rx="15" ry="9.0" fill="url(#wCheek)"/>')
        o.append(f'<ellipse cx="35" cy="{E + 11}" rx="12" ry="4.6" fill="url(#wHi)"/>')
        # Dark-lined heavy-lidded eyes (drawn cleanly to a tapered outer point — zero startled look!)
        path(
            f"M8.4 {E - 4.0}Q14.5 {E - 12.2} 25.0 {E - 11.4}Q34.0 {E - 10.0} 39.2 {E - 4.8}"
            f"Q35.2 {E + 3.2} 23.0 {E + 5.2}Q12.5 {E + 4.4} 8.4 {E - 4.0}Z",
            LID_DARK,
            'opacity=".82"',
        )
        path(f"M12.5 {E - 9.8}Q23.5 {E - 12.4} 35.0 {E - 8.2}Q24.0 {E - 9.6} 12.5 {E - 7.8}Z", SKIN_SHADE)
        # Strong, sharp, noble brows
        path(
            f"M8.0 {E - 15.6}L10.2 {E - 21.6}Q22.5 {E - 25.6} 34.0 {E - 26.8}"
            f"L42.5 {E - 21.4}Q35.5 {E - 22.0} 29.0 {E - 20.6}Q18.0 {E - 17.8} 8.0 {E - 15.6}Z",
            INK,
        )
        stroke(f"M8.4 {N + 5.4}Q6.6 {N + 7.4} 3.2 {N + 6.7}", INK, 1.2, 'opacity=".78"')
        o.append("</g>")

    path(f"M2.0 {E - 10}L6.8 {E - 10}Q4.2 {E + 6} 5.2 {N - 2}L8.8 {N + 5}Q5.5 {N + 8.5} 0 {N + 7.2}L2.6 {N + 1}Z", SKIN_HOLLOW, 'opacity=".62"')
    path(f"M-2.2 {E - 10}L1.9 {E - 10}L1.7 {N - 2}L2.6 {N + 2.8}Q0 {N + 5.8} -3.2 {N + 2.8}L-2.0 {N - 3}Z", SKIN_HIGH, 'opacity=".70"')
    o.append(f'<ellipse cx="0.0" cy="{N + 0.2}" rx="1.7" ry="1.2" fill="{SKIN_TOP}" opacity=".80"/>')

    path(
        f"M-15.2 {M + 0.4}Q-7.0 {M - 4.4} -2.4 {M - 5.0}Q0 {M - 3.4} 2.4 {M - 5.2}"
        f"Q8.0 {M - 4.8} 16.5 {M - 2.2}Q7.5 {M + 1.2} 0 {M + 1.0}Q-7.5 {M + 1.2} -15.2 {M + 0.4}Z",
        "#783c36",
    )
    path(
        f"M-13.5 {M + 0.8}Q-6.0 {M + 1.6} 0 {M + 1.2}Q7.0 {M + 1.2} 14.5 {M - 1.0}"
        f"Q8.0 {M + 6.8} 0 {M + 7.2}Q-8.0 {M + 7.0} -13.5 {M + 0.8}Z",
        "#945042",
    )
    path(f"M-5.0 {M + 3.6}Q0 {M + 2.6} 6.0 {M + 3.2}Q0.8 {M + 5.6} -5.0 {M + 3.6}Z", "#be8060", 'opacity=".75"')
    stroke(f"M-17.0 {M + 0.4}Q-8.0 {M + 1.4} 0 {M + 1.0}Q8.0 {M + 0.8} 16.6 {M - 2.2}Q18.4 {M - 3.4} 19.2 {M - 5.0}", INK, 1.35)
    path(f"M-7.5 {M + 10.5}Q0 {M + 13.0} 7.5 {M + 10.5}Q0 {M + 15.5} -7.5 {M + 10.5}Z", SKIN_HOLLOW, 'opacity=".50"')

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f"{defs}"
        f'<g>{"".join(o)}</g>'
        f'<path d="M{-W / 2:.1f} {-H:.1f}h8v8h-8Z" fill="{INK}"/>'
        f'<path d="M{-W / 2 + 8:.1f} {-H:.1f}h8v8h-8Z" fill="{BRONZE_DEEP}"/>'
        f"</svg>"
    )


def mask_svg() -> str:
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
        path(f"M86 {E - 72}L52 {E - 38}L48 {M + 34}L86 {M + 54}Z", SKIN_SHADE, 'opacity=".55"')
        o.append("</g>")

    path(MASK_OUTLINE, BRONZE_DEEP, 'transform="translate(0 1.6) scale(1.022 1.014)" opacity=".75"')
    path(MASK_OUTLINE, BRONZE_BASE)

    for s in (-1, 1):
        o.append(f'<g transform="scale({s} 1)">')
        path(
            f"M52 {E - 6}L49 {E + 22}L41 {M + 10}Q28 {M + 30} 12 {M + 35}"
            f"L28 {M + 10}L37 {E + 18}L40 {E - 8}L36 {E - 34}C46 {E - 28} 51 {E - 18} 52 {E - 6}Z",
            BRONZE_DARK,
            'opacity=".78"',
        )
        path(f"M10 {E + 13}L35 {E + 9}L42 {E + 20}L28 {M + 2}L11 {M - 4}Z", BRONZE_HI, 'opacity=".65"')
        path(f"M40 {E + 21}L28 {M + 4}L14 {M + 18}L30 {M + 26}L41 {M + 10}Z", BRONZE_DARK, 'opacity=".58"')
        path(
            f"M2 {E - 17}L12 {E - 24}L36 {E - 29}L47 {E - 19}"
            f"L43 {E - 14}L33 {E - 21}L11 {E - 16}L2 {E - 13}Z",
            BRONZE_RIM,
            'opacity=".88"',
        )
        stroke(f"M3 {E - 13}L12 {E - 16}L34 {E - 21}L45 {E - 14}", BRONZE_DEEP, 1.5)

        stroke(f"M6 {E - 33}Q22 {E - 39} 40 {E - 26}", VERDIGRIS_HI, 1.8, 'opacity=".92"')
        stroke(f"M12 {E - 28}Q26 {E - 33} 43 {E - 21}", VERDIGRIS, 1.2, 'opacity=".88"')
        stroke(f"M39 {E + 16}Q31 {E + 26} 18 {M + 12}L14 {M + 25}", VERDIGRIS_HI, 1.5, 'opacity=".88"')
        stroke(f"M44 {E + 2}L41 {E + 15}", VERDIGRIS, 1.2, 'opacity=".82"')

        path(EYE_CUT, BRONZE_DEEP, 'transform="translate(0 0.5) scale(1.04 1.08)" transform-origin="21 -98"')
        path(EYE_CUT, INK)
        stroke(EYE_CUT, BRONZE_RIM, 1.2, 'opacity=".90"')
        o.append("</g>")

    path(f"M0 {E - 46}L7.5 {E - 30}L0 {E - 16}L-7.5 {E - 30}Z", VERDIGRIS)
    path(f"M0 {E - 42}L4.2 {E - 30}L0 {E - 20}L-4.2 {E - 30}Z", VERDIGRIS_HI, 'opacity=".90"')
    stroke(f"M0 {E - 46}L7.5 {E - 30}L0 {E - 16}L-7.5 {E - 30}Z", BRONZE_DEEP, 1.1)

    path(f"M0 {E - 15}L5.5 {E - 12}L7.8 {N + 5}L0 {N + 8.5}Z", BRONZE_DARK)
    path(f"M0 {E - 15}L-5.5 {E - 12}L-7.8 {N + 5}L0 {N + 8.5}Z", BRONZE_HI)
    stroke(f"M0 {E - 15}L0 {N + 8}", BRONZE_RIM, 1.5, 'opacity=".92"')

    path(f"M-16 {M + 0.5}L0 {M - 1.8}L16 {M + 0.5}L12 {M + 5.2}L0 {M + 4.0}L-12 {M + 5.2}Z", BRONZE_DEEP)
    stroke(f"M-17 {M + 0.5}L0 {M - 1.8}L17 {M + 0.5}", BRONZE_RIM, 1.1, 'opacity=".80"')
    path(f"M-12 {M + 14}L0 {M + 10}L12 {M + 14}L0 {M + 35}Z", BRONZE_HI, 'opacity=".55"')
    stroke(f"M0 {M + 10}L0 {M + 35}", BRONZE_RIM, 1.2, 'opacity=".75"')
    stroke(MASK_OUTLINE, BRONZE_RIM, 1.6, 'opacity=".85"')

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f'<g>{"".join(o)}</g>'
        f'<path d="M{-W / 2:.1f} {-H:.1f}h8v8h-8Z" fill="{INK}"/>'
        f'<path d="M{-W / 2 + 8:.1f} {-H:.1f}h8v8h-8Z" fill="{BRONZE_DEEP}"/>'
        f"</svg>"
    )


SHARDS = [
    (0.16, f"M10 {E + 6}L60 {E + 4}L60 {E + 34}L44 {M + 26}L12 {M + 2}Z"),
    (0.28, f"M12 {M + 2}L44 {M + 26}L26 {M + 46}L0 {M + 48}L0 {M + 2}Z"),
    (0.42, f"M-10 {E + 6}L-60 {E + 4}L-60 {E + 34}L-44 {M + 26}L-12 {M + 2}Z"),
    (0.54, f"M-12 {M + 2}L-44 {M + 26}L-26 {M + 46}L0 {M + 48}L0 {M + 2}Z"),
    (0.64, f"M4 {E - 56}L60 {E - 44}L60 {E + 5}L10 {E + 6}L2 {E - 12}Z"),
    (0.78, f"M-4 {E - 56}L-60 {E - 44}L-60 {E + 5}L-10 {E + 6}L-2 {E - 12}Z"),
    (0.90, f"M-12 {E - 56}L12 {E - 56}L12 {M + 4}L-12 {M + 4}Z"),
]

CRACK_LINES = [
    f"M14 {E - 44}L18 {E - 24}L10 {E - 8}L12 {E + 12}L28 {M + 12}L39 {M + 18}",
    f"M12 {E + 12}L49 {E + 6}",
    f"M12 {M + 2}L0 {M + 2}L0 {M + 38}",
    f"M-14 {E - 42}L-17 {E - 22}L-10 {E - 6}L-12 {E + 12}L-28 {M + 12}L-39 {M + 18}",
    f"M-12 {E + 12}L-49 {E + 6}",
    f"M-12 {M + 2}L0 {M + 2}",
    f"M0 {E - 48}L3 {E - 24}L-2 {N + 2}L2 {M + 2}",
    f"M18 {E - 24}L42 {E - 18}",
    f"M-17 {E - 22}L-42 {E - 18}",
]

# One fine healed temple-to-cheek scar (B channel — subtle, dignified, never a messy net!)
HEALED_SCAR = [
    (f"M18 {E - 44}L22 {E - 28}L17 {E - 16}L23 {E - 8}", 1.5),
    (f"M25 {E + 4}L23 {E + 14}L30 {E + 26}L27 {M + 6}", 1.4),
]


def break_channel_svgs() -> tuple[str, str, str]:
    header = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-W / 2:.1f} {-H:.1f} {W:.1f} {H:.1f}" '
        f'preserveAspectRatio="none">'
        f'<defs>'
        f'<clipPath id="m"><path d="{MASK_OUTLINE}"/></clipPath>'
        f'<clipPath id="mfull"><path d="{MASK_FULL_CLIP}"/></clipPath>'
        f'</defs>'
        f'<rect x="-92" y="-190" width="184" height="200" fill="#000"/>'
    )
    r_svg = (
        header
        + '<g clip-path="url(#m)" fill="none" stroke="#fff" stroke-width="2.0" '
        + 'stroke-linejoin="round" stroke-linecap="round">'
        + "".join(f'<path d="{d}"/>' for d in CRACK_LINES)
        + "</g></svg>"
    )
    g_paths = []
    for thresh, d in reversed(SHARDS):
        val = max(1, min(255, round(thresh * 255)))
        col = f"#{val:02x}{val:02x}{val:02x}"
        g_paths.append(f'<path d="{d}" fill="{col}"/>')
    for s in (-1, 1):
        g_paths.append(f'<g transform="scale({s} 1)"><path d="{EYE_CUT}" fill="#000"/></g>')
    # Clip G to MASK_FULL_CLIP so outer bronze rim + shadow disappear 100% cleanly at uBreak=1.0!
    g_svg = header + '<g clip-path="url(#mfull)">' + "".join(g_paths) + "</g></svg>"

    b_svg = (
        header
        + '<g clip-path="url(#m)" fill="none" stroke="#fff" stroke-linejoin="round" stroke-linecap="round">'
        + "".join(f'<path d="{d}" stroke-width="{w}"/>' for d, w in HEALED_SCAR)
        + "</g></svg>"
    )
    return r_svg, g_svg, b_svg


def render(out_face_webp: Path, out_break_webp: Path, out_face_png: Path | None = None, out_human_png: Path | None = None) -> None:
    import cairosvg
    from PIL import Image

    def raster(src: str, size: int = 1024) -> Image.Image:
        data = cairosvg.svg2png(bytestring=src.encode(), output_width=size, output_height=size)
        return Image.open(io.BytesIO(data)).convert("RGB")

    out_face_webp.parent.mkdir(parents=True, exist_ok=True)
    out_break_webp.parent.mkdir(parents=True, exist_ok=True)

    face_img = raster(mask_svg(), 1024)
    face_img.save(out_face_webp, format="WEBP", quality=92)
    if out_face_png is not None:
        out_face_png.parent.mkdir(parents=True, exist_ok=True)
        face_img.save(out_face_png, format="PNG")
    if out_human_png is not None:
        out_human_png.parent.mkdir(parents=True, exist_ok=True)
        raster(human_face_svg(), 1024).save(out_human_png, format="PNG")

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
    human_copy = Path(sys.argv[4]) if len(sys.argv) > 4 else None
    render(face_out, break_out, png_copy, human_copy)
