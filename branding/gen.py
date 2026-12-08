"""OMR 답안지 쓰기 연습 아이콘 생성기 — python gen.py 로 icon.svg / icon-small.svg 를 다시 만든다.
래스터·ico 는 python raster.py (Edge/Chrome 헤드리스 + Pillow)."""

GRAD = '''  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="#6366f1"/>
      <stop offset="50%"  stop-color="#8b5cf6"/>
      <stop offset="100%" stop-color="#06b6d4"/>
    </linearGradient>
  </defs>

  <rect x="112" y="112" width="800" height="800" rx="184" fill="url(#g)"/>
'''

INK = "#312e81"     # 칠한 칸 · 펜 (브랜드 남색의 짙은 쪽)
RING = "#6366f1"    # 빈 칸 테두리


def card(x, y, w, h, rows, cols, filled, bw, bh, stroke):
    """흰 답안지 + 마킹 칸. filled[r] = 그 줄에서 칠한 칸 번호(없으면 None)."""
    out = [f'  <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{w*0.1:.0f}" fill="#ffffff"/>']
    gx = (w - cols * bw) / (cols + 1)
    gy = (h - rows * bh) / (rows + 1)
    for r in range(rows):
        for c in range(cols):
            cx = x + gx + c * (bw + gx)
            cy = y + gy + r * (bh + gy)
            if filled[r] == c:
                out.append(f'  <rect x="{cx:.0f}" y="{cy:.0f}" width="{bw}" height="{bh}" rx="{bw/2:.0f}" fill="{INK}"/>')
            else:
                out.append(f'  <rect x="{cx+stroke/2:.0f}" y="{cy+stroke/2:.0f}" width="{bw-stroke:.0f}" height="{bh-stroke:.0f}" '
                           f'rx="{(bw-stroke)/2:.0f}" fill="none" stroke="{RING}" stroke-width="{stroke}"/>')
    return "\n".join(out) + "\n"


def pen(x0, y0, x1, y1, w):
    """싸인펜: 흰 테두리를 두른 짙은 몸통 + 뾰족한 촉 (x1,y1 이 촉 끝)."""
    import math
    a = math.atan2(y1 - y0, x1 - x0)
    ux, uy = math.cos(a), math.sin(a)
    nx, ny = -uy, ux
    tip = w * 1.6
    bx, by = x1 - ux * tip, y1 - uy * tip
    body = f'''  <line x1="{x0:.0f}" y1="{y0:.0f}" x2="{bx:.0f}" y2="{by:.0f}" stroke="#ffffff" stroke-width="{w + 24}" stroke-linecap="round"/>
  <line x1="{x0:.0f}" y1="{y0:.0f}" x2="{bx:.0f}" y2="{by:.0f}" stroke="{INK}" stroke-width="{w}" stroke-linecap="round"/>
  <path d="M{bx + nx*w/2:.0f} {by + ny*w/2:.0f} L{x1:.0f} {y1:.0f} L{bx - nx*w/2:.0f} {by - ny*w/2:.0f} Z" fill="{INK}" stroke="#ffffff" stroke-width="10" stroke-linejoin="round"/>
'''
    return body


def big():
    ex, ey, er = 296, 300, 72  # 죽방 머리
    svg = f'''<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <!--
    OMR 답안지 쓰기 연습(omr-practice) 아이콘 — 큰 크기용(256px 이상). gen.py 로 생성.

    teaveloper 공용 규격: 800x800 라운드 사각형(rx 184) · 공식 그라데이션 · 흰색 죽방
    (원보다 밑변이 넓고 높이 ≈ 원 지름 — 좁고 길면 열쇠구멍으로 보인다).

    이 앱만의 것: 죽방이 싸인펜으로 OMR 답안지 칸을 꽉 채워 칠한다.
    작은 크기(16·32·48px)는 icon-small.svg (답안지만).
  -->
{GRAD}
  <!-- 죽방 — 원 r{er} · 밑변 172 · 높이 156 -->
  <g fill="#ffffff">
    <circle cx="{ex}" cy="{ey}" r="{er}"/>
    <path d="M{ex} {ey+48} L{ex-86} {ey+204} L{ex+86} {ey+204} Z"/>
  </g>

  <!-- OMR 답안지 -->
{card(452, 330, 380, 470, 4, 4, [1, 3, 0, 2], 54, 86, 12)}
  <!-- 싸인펜 (촉이 칠하는 칸에) -->
{pen(330, 640, 540, 690, 40)}</svg>
'''
    return svg


def small():
    svg = f'''<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <!--
    OMR 답안지 쓰기 연습 아이콘 — 작은 크기용(16·32·48px). gen.py 로 생성.
    16px 에 죽방·펜·칸 16개를 다 넣으면 뭉개진다. 답안지와 칸 3×3 만 남겼다.
  -->
{GRAD}
  <!-- OMR 답안지 -->
{card(252, 222, 520, 580, 3, 3, [0, 2, 1], 96, 128, 26)}</svg>
'''
    return svg


open("icon.svg", "w", encoding="utf-8").write(big())
open("icon-small.svg", "w", encoding="utf-8").write(small())
print("ok: icon.svg, icon-small.svg")
