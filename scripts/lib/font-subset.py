"""Subset the Pretendard variable font for scripts/build-font.mjs (needs fontTools and brotli).

python3 font-subset.py <source.woff2> <chars.txt> <out.woff2> <family> <wght-min> <wght-max>

Keeps the characters in chars.txt (those the font has) and every OpenType feature (tabular figures, kerning),
drops hinting, limits the weight axis to the weights the CSS uses, and renames the family: Pretendard is
licensed under the SIL OFL 1.1 with the Reserved Font Name "Pretendard", so a modified version (a subset is
one) must not be called by that name. The copyright and licence entries of the name table are kept.
Prints the characters asked for that the source font does not have, one per line.
"""
import sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.varLib import instancer

src, chars_path, out, family, wmin, wmax = sys.argv[1:7]
text = open(chars_path, encoding='utf-8').read()
font = TTFont(src, recalcTimestamp=False)
have = font.getBestCmap()
missing = [c for c in text if ord(c) not in have]

opts = subset.Options()
opts.layout_features = ['*']
opts.hinting = False
opts.desubroutinize = True
opts.name_IDs = ['*']
opts.name_languages = ['*']
opts.notdef_outline = True
sub = subset.Subsetter(options=opts)
sub.populate(text=text)
sub.subset(font)

font = instancer.instantiateVariableFont(font, {'wght': (float(wmin), float(wmax))})

# the family's names: Pretendard (Variable) → <family>, in the names a font menu or CSS sees (the family, full,
# unique and PostScript names, the typographic family, the named instances); the copyright, trademark, credits
# and licence entries stay as they are
name = font['name']
ps = family.replace(' ', '')
ps_ids = {3, 6, 25} | {i.postscriptNameID for i in font['fvar'].instances if i.postscriptNameID != 0xFFFF}
keep_ids = {0, 7, 8, 9, 10, 11, 12, 13, 14}
for rec in name.names:
    if rec.nameID in keep_ids:
        continue
    s = rec.toUnicode()
    if 'Pretendard' not in s:
        continue
    if rec.nameID in ps_ids:
        s = s.replace('PretendardVariable', ps).replace('Pretendard', ps)
    else:
        s = s.replace('Pretendard Variable', family).replace('Pretendard', family)
    rec.string = s
name.setName(f'{family}: a subset of Pretendard (SIL OFL 1.1) for Scripture Atlas', 10, 3, 1, 0x409)
# the same input gives the same bytes: no build timestamp
font.recalcTimestamp = False
font.flavor = 'woff2'
font.save(out)
for c in missing:
    print(c)
