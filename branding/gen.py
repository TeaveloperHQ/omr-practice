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

INK = "#312e81"     # 칠한 칸 · 손글씨 (브랜드 남색의 짙은 쪽)
RING = "#6366f1"    # 빈 칸 테두리


def bubbles(x, y, w, h, rows, cols, filled, bw, bh, stroke):
    """마킹 칸. filled[r] = 그 줄에서 칠한 칸 번호(없으면 None)."""
    out = []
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
    return out


def essay(x, y, w, h, stroke, lines, line_w):
    """서술형 답란: 테두리 칸 + 손글씨 줄(길이가 다른 굵은 줄). lines = 줄마다 칸 너비에 대한 길이 비율."""
    out = [f'  <rect x="{x+stroke/2:.0f}" y="{y+stroke/2:.0f}" width="{w-stroke:.0f}" height="{h-stroke:.0f}" '
           f'rx="{stroke*1.5:.0f}" fill="none" stroke="{RING}" stroke-width="{stroke}"/>']
    pad = stroke + line_w * 0.9
    gap = (h - 2 * stroke) / (len(lines) + 1)
    for i, frac in enumerate(lines):
        ly = y + stroke + gap * (i + 1)
        x2 = x + pad + (w - 2 * pad) * frac
        out.append(f'  <line x1="{x+pad:.0f}" y1="{ly:.0f}" x2="{x2:.0f}" y2="{ly:.0f}" stroke="{INK}" stroke-width="{line_w}" stroke-linecap="round"/>')
    return out


def card(x, y, w, h, split, rows, cols, filled, bw, bh, stroke, lines, line_w):
    """흰 답안지: 위 split 높이는 선택형 마킹 칸, 아래는 서술형 답란."""
    m = w * 0.09
    out = [f'  <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{w*0.1:.0f}" fill="#ffffff"/>']
    out += bubbles(x, y, w, split, rows, cols, filled, bw, bh, stroke)
    out += essay(x + m, y + split, w - 2 * m, h - split - m, stroke, lines, line_w)
    return "\n".join(out) + "\n"


def big():
    ex, ey, er = 296, 300, 72  # 죽방 머리
    svg = f'''<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <!--
    OMR 답안지 쓰기 연습(omr-practice) 아이콘 — 큰 크기용(256px 이상). gen.py 로 생성.

    teaveloper 공용 규격: 800x800 라운드 사각형(rx 184) · 공식 그라데이션 · 흰색 죽방
    (원보다 밑변이 넓고 높이 ≈ 원 지름 — 좁고 길면 열쇠구멍으로 보인다).

    이 앱만의 것: 죽방 옆 OMR 답안지 — 위는 선택형 마킹 칸, 아래는 서술형 답란.
    작은 크기(16·32·48px)는 icon-small.svg (답안지만).
  -->
{GRAD}
  <!-- 죽방 — 원 r{er} · 밑변 172 · 높이 156 -->
  <g fill="#ffffff">
    <circle cx="{ex}" cy="{ey}" r="{er}"/>
    <path d="M{ex} {ey+48} L{ex-86} {ey+204} L{ex+86} {ey+204} Z"/>
  </g>

  <!-- OMR 답안지 -->
{card(452, 250, 380, 560, 300, 3, 4, [1, 3, 0], 54, 76, 12, [0.92, 0.7, 0.45], 22)}</svg>
'''
    return svg


def small():
    svg = f'''<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <!--
    OMR 답안지 쓰기 연습 아이콘 — 작은 크기용(16·32·48px). gen.py 로 생성.
    16px 에 죽방까지 넣으면 뭉개진다. 답안지(칸 2×2 + 서술형 두 줄, 굵게)만 남겼다.
  -->
{GRAD}
  <!-- OMR 답안지 -->
{card(252, 182, 520, 660, 330, 2, 2, [0, 1], 130, 120, 40, [0.85, 0.5], 56)}</svg>
'''
    return svg


open("icon.svg", "w", encoding="utf-8").write(big())
open("icon-small.svg", "w", encoding="utf-8").write(small())
print("ok: icon.svg, icon-small.svg")
