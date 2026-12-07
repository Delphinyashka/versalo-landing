"""Build the display font used by the landing page.

Takes Archivo (variable: wght 100-900, wdth 62-125, OFL-1.1) and produces a
small WOFF2: width pinned to SemiExpanded (112.5), weight kept variable but
limited to 600-800, Latin glyphs only, no hinting. ~90 KB -> ~20 KB.

Usage: python3 scripts/build-font.py <archivo-latin-wdth-normal.woff2> <out.woff2>
Requires: pip install fonttools brotli
"""
import sys

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, out = sys.argv[1], sys.argv[2]
font = TTFont(src)
font = instancer.instantiateVariableFont(font, {"wdth": 112.5, "wght": (600, 800)})

# Basic Latin, Latin-1, general punctuation (quotes, dashes, ellipsis), currency.
unicodes = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + list(range(0x2010, 0x2028))
    + [0x2030, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212]
)
opts = Options()
opts.flavor = "woff2"
opts.hinting = False
opts.layout_features = ["kern", "liga", "calt", "tnum", "lnum", "case"]
opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]  # keep copyright, names, version
opts.notdef_outline = True
subsetter = Subsetter(options=opts)
subsetter.populate(unicodes=unicodes)
subsetter.subset(font)

# OFL: a modified font may not use a Reserved Font Name; give it its own name.
family = "Versalo Display"
for rec in font["name"].names:
    if rec.nameID in (1, 16):
        rec.string = family
    elif rec.nameID in (4,):
        rec.string = f"{family} SemiExpanded"
    elif rec.nameID == 6:
        rec.string = "VersaloDisplay-SemiExpanded"
font.flavor = "woff2"
font.save(out)
axes = [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes] if "fvar" in font else []
print("axes:", axes)
