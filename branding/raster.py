"""icon.svg / icon-small.svg → PNG · ico — python raster.py
SVG 는 Edge(또는 Chrome) 헤드리스로 그리고, 크기 줄이기와 ico 묶기는 Pillow 로 한다(ImageMagick 불필요).
큰 크기(256·128·64)는 icon.svg, 작은 크기(48·32·16)는 icon-small.svg 에서 만든다."""
import os
import subprocess
import sys
import tempfile

from PIL import Image

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
]
HERE = os.path.dirname(os.path.abspath(__file__))


def render(svg, size=1024):
    """SVG 를 투명 배경 size×size 로 그려 Pillow 이미지로 돌려준다.
    Edge 판에 따라 --screenshot 이 파일을 안 남길 때가 있어, 그림이 안 나오면 다음 브라우저로 넘어간다."""
    browsers = [b for b in BROWSERS if os.path.exists(b)]
    if not browsers:
        sys.exit("Edge/Chrome 을 찾지 못했습니다.")
    for browser in browsers:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            out = os.path.join(tmp, "out.png")
            page = os.path.join(tmp, "page.html")
            with open(page, "w", encoding="utf-8") as f:
                f.write(f'<body style="margin:0;background:transparent"><img src="file:///{svg.replace(os.sep, "/")}" '
                        f'width="{size}" height="{size}" style="display:block"></body>')
            subprocess.run([browser, "--headless", "--disable-gpu", "--hide-scrollbars",
                            "--default-background-color=00000000", f"--window-size={size},{size}",
                            f"--user-data-dir={os.path.join(tmp, 'profile')}",
                            f"--screenshot={out}", "file:///" + page.replace(os.sep, "/")],
                           capture_output=True, timeout=120)
            if os.path.exists(out):
                return Image.open(out).convert("RGBA").copy()
    sys.exit("브라우저가 그림을 남기지 않았습니다.")


big = render(os.path.join(HERE, "icon.svg"))
small = render(os.path.join(HERE, "icon-small.svg"))
shrink = lambda im, n: im.resize((n, n), Image.LANCZOS)

big.save(os.path.join(HERE, "app-icon-1024.png"))
shrink(big, 512).save(os.path.join(HERE, "icon-512.png"))
shrink(big, 256).save(os.path.join(HERE, "icon-256.png"))

frames = [shrink(big, 256), shrink(big, 128), shrink(big, 64), shrink(small, 48), shrink(small, 32), shrink(small, 16)]
frames[0].save(os.path.join(HERE, "app.ico"), format="ICO", append_images=frames[1:],
               sizes=[(f.width, f.height) for f in frames])
print("ok:", ", ".join(f"{f.width}px" for f in frames))
