#!/usr/bin/env python3
"""index.html を読みやすい部品（src/）に切り分ける。
使い方:  python3 tools/split.py
index.html を直接直したあとに実行すると、src/ が最新になる。"""
import re, os, sys, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = ['00_core', '01_dialog', '02_file', '03_ops', '04_screens', '05_check', '06_preview', '07_library',
         '08_move', '09_tidy', '10_diff', '11_fig', '12_export', '13_save', '13a_tools', '14_boot']
MARK = '/* ---------- '

def main():
    s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    m = re.search(r'<style>([\s\S]*?)</style>', s)
    css = m.group(1); s = s[:m.start()] + '<!--#style-->' + s[m.end():]
    blocks = list(re.finditer(r'<script>([\s\S]*?)</script>', s))
    if len(blocks) < 3: sys.exit('script が足りません')
    vendor, engine, app = (b.group(1) for b in blocks[:3])
    for b, tag in reversed(list(zip(blocks[:3], ['vendor', 'engine', 'app']))):
        s = s[:b.start()] + f'<!--#{tag}-->' + s[b.end():]
    lines = app.split('\n'); cut = [0] + [i for i, l in enumerate(lines) if l.startswith(MARK)]
    if len(cut) != len(NAMES): sys.exit(f'区切りの数が合いません（{len(cut)}個）。NAMES を直してください')
    out = os.path.join(ROOT, 'src'); shutil.rmtree(out, ignore_errors=True); os.makedirs(os.path.join(out, 'app'))
    for k, a in enumerate(cut):
        z = cut[k + 1] if k + 1 < len(cut) else len(lines)
        open(os.path.join(out, 'app', NAMES[k] + '.js'), 'w', encoding='utf-8', newline='').write('\n'.join(lines[a:z]))
    open(os.path.join(out, 'style.css'), 'w', encoding='utf-8', newline='').write(css)
    open(os.path.join(out, 'engine.js'), 'w', encoding='utf-8', newline='').write(engine)
    os.makedirs(os.path.join(ROOT, 'vendor'), exist_ok=True)
    open(os.path.join(ROOT, 'vendor', 'jszip.min.js'), 'w', encoding='utf-8', newline='').write(vendor)
    open(os.path.join(out, 'index.template.html'), 'w', encoding='utf-8', newline='').write(s)
    print('src/ に切り分けました')

if __name__ == '__main__': main()
