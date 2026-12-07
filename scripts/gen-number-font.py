"""Build IRANSansNum: the digits of IRANSansWeb, with vertical metrics centred on them.

IRANSansWeb's line box is taller below the baseline than above it (hhea
2400/-1400 on a 2300 em), so its digits sit above the middle of any box they
are centred in: 1-3px in a count pill, varying with size and screen. The
transform nudges tried before (0.1em, 0.11em) never matched all of them.

This copy holds only digits and the few marks that go with them, and sets
every metric table (hhea, OS/2 typo, OS/2 win) to the same ascent and descent,
placed so the middle of the line box is the middle of the digits. Any count
pill that uses it (`.num-center` and the pill classes in app/globals.css) then
has its number in the middle, with no nudge.

Run: python3 scripts/gen-number-font.py   (needs fontTools + brotli)
"""

from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

WEIGHTS = {
    '': 'IRANSansNum.woff2',
    '_Medium': 'IRANSansNum_Medium.woff2',
    '_Bold': 'IRANSansNum_Bold.woff2',
}

# Digits (Persian, Arabic-Indic, Latin) and what sits beside them in a count.
CHARS = ' 0123456789۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩+-−%٪٫٬,.×!/:'
PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'


def build(src: str, out: str) -> None:
    font = TTFont(src)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(text=CHARS)
    sub.subset(font)

    upm = font['head'].unitsPerEm
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    tops, bottoms = [], []
    # ۰ is a small mark at mid height by design; the other nine set the band.
    for ch in PERSIAN_DIGITS[1:]:
        pen = BoundsPen(glyphs)
        glyphs[cmap[ord(ch)]].draw(pen)
        _, y_min, _, y_max = pen.bounds
        bottoms.append(y_min)
        tops.append(y_max)
    centre = (sum(tops) / len(tops) + sum(bottoms) / len(bottoms)) / 2

    hhea, os2 = font['hhea'], font['OS/2']
    total = hhea.ascent - hhea.descent  # keep the line box as tall as before
    ascent = round(centre + total / 2)
    descent = total - ascent

    hhea.ascent, hhea.descent, hhea.lineGap = ascent, -descent, 0
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = ascent, -descent, 0
    os2.usWinAscent, os2.usWinDescent = ascent, descent
    if os2.version < 4:
        os2.version = 4  # bit 7 below is defined from version 4; the fields are the same
    os2.fsSelection |= 1 << 7  # USE_TYPO_METRICS: the same numbers everywhere

    font.save(out)
    print(f'{out}: digit centre {centre:.0f}/{upm}, ascent {ascent}, descent {descent}')


if __name__ == '__main__':
    for suffix, name in WEIGHTS.items():
        build(f'public/fonts/IRANSansWeb{suffix}.woff2', f'public/fonts/{name}')
