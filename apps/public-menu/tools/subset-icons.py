"""Rebuild public/fonts/material-symbols-outlined.woff2 with only the icons we use.

The full font is 1.1 MB, which a guest on mobile data had to download before any
icon appeared. After adding an icon to a template, add its name to ICONS and run:

    pip install fonttools brotli
    python apps/public-menu/tools/subset-icons.py path/to/full-font.woff2

Get the full font from https://github.com/google/material-design-icons
(variablefont/MaterialSymbolsOutlined[...].woff2).
"""

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ICONS = """
arrow_back call check check_circle close content_copy cooking delivery_dining
error_outline location_on package_2 person receipt_long restaurant
restaurant_menu route schedule search sell shopping_bag star takeout_dining
thumb_up timer verified
""".split()

OUT = Path(__file__).parent.parent / "public/fonts/material-symbols-outlined.woff2"

font = TTFont(sys.argv[1])
cmap = font.getBestCmap()

ligatures = {}
for lookup in font["GSUB"].table.LookupList.Lookup:
    for table in lookup.SubTable:
        table = getattr(table, "ExtSubTable", table)
        if table.LookupType != 4:
            continue
        for first, entries in table.ligatures.items():
            for entry in entries:
                ligatures[(first, *entry.Component)] = entry.LigGlyph

glyphs = [ligatures[tuple(cmap[ord(c)] for c in name)] for name in ICONS]

# FILL stays adjustable: filled stars and ticks use it. Every other axis is fixed.
defaults = {a.axisTag: a.defaultValue for a in font["fvar"].axes if a.axisTag != "FILL"}
font = instantiateVariableFont(font, defaults)
# Letters have no FILL variation, but the subsetter expects an entry per glyph.
variations = font["gvar"].variations
font["gvar"].variations = {
    name: variations[name] if name in variations else []
    for name in font.getGlyphOrder()
}

options = subset.Options(layout_closure=False, layout_features=["*"], flavor="woff2")
subsetter = subset.Subsetter(options)
subsetter.populate(glyphs=glyphs, unicodes={ord(c) for name in ICONS for c in name})
subsetter.subset(font)
font.flavor = "woff2"
font.save(OUT)
print(f"{len(ICONS)} icons, {OUT.stat().st_size} bytes")
