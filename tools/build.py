#!/usr/bin/env python3
"""src/ の部品をつないで index.html を作る（1ファイルで動くアプリ）。
使い方:  python3 tools/build.py
src/ を直したらこれを実行し、できた index.html を公開する。"""
import os, glob, hashlib, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = lambda p: open(os.path.join(ROOT, p), encoding='utf-8', newline='').read()

def main():
    t = R('src/index.template.html')
    files = sorted(glob.glob(os.path.join(ROOT, 'src', 'app', '*.js')))
    app = '\n'.join(open(f, encoding='utf-8', newline='').read() for f in files)  # 部品は「行の区切り」で切ってあるので改行でつなぐ
    for tag, body in [('style', '<style>' + R('src/style.css') + '</style>'), ('vendor', '<script>' + R('vendor/jszip.min.js') + '</script>'),
                      ('engine', '<script>' + R('src/engine.js') + '</script>'), ('app', '<script>' + app + '</script>')]:
        assert t.count(f'<!--#{tag}-->') == 1, tag; t = t.replace(f'<!--#{tag}-->', body)
    open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8', newline='').write(t)
    # sw.js のキャッシュ名を中身に合わせて更新（使う人の端末で新しい版に切り替わるように）
    v = hashlib.sha1(t.encode()).hexdigest()[:8]; sw = R('sw.js')
    sw = re.sub(r'版 [0-9a-f]{8}', '版 ' + v, sw); sw = re.sub(r'checksheet-[0-9a-f]{8}', 'checksheet-' + v, sw)
    open(os.path.join(ROOT, 'sw.js'), 'w', encoding='utf-8', newline='').write(sw)
    print('index.html を作りました（' + f'{len(t):,}' + ' 文字）')

if __name__ == '__main__': main()
