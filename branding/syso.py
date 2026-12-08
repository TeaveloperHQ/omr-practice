"""app.ico → ../rsrc_windows_amd64.syso — python syso.py
exe 아이콘 리소스. go build 가 이 파일을 자동으로 링크한다(rsrc 도구 없이 같은 것을 만든다).

COFF 오브젝트 하나에 .rsrc 섹션 하나만 둔다(코드 없음 — teaveloper 검토의 '리소스 전용 .syso' 조건).
  리소스: RT_ICON(3) 크기별 그림 1..n · RT_GROUP_ICON(14) 1번 = 그 묶음(exe 아이콘)
  데이터 항목의 주소(RVA)는 링커가 채우도록 IMAGE_REL_AMD64_ADDR32NB 재배치를 단다."""
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
LANG = 0x0409
RT_ICON, RT_GROUP_ICON = 3, 14


def read_ico(path):
    b = open(path, "rb").read()
    _, kind, count = struct.unpack_from("<HHH", b, 0)
    assert kind == 1, "ico 가 아닙니다"
    frames = []
    for i in range(count):
        w, h, colors, _, planes, bits, size, offset = struct.unpack_from("<BBBBHHII", b, 6 + 16 * i)
        frames.append(((w, h, colors, planes, bits), b[offset:offset + size]))
    return frames


def align(n, a=8):
    return (n + a - 1) // a * a


def build(frames):
    # 리소스 목록: (type, id, data)
    group = struct.pack("<HHH", 0, 1, len(frames))
    for i, ((w, h, colors, planes, bits), data) in enumerate(frames, 1):
        group += struct.pack("<BBBBHHIH", w, h, colors, 0, planes, bits, len(data), i)
    leaves = [(RT_ICON, i, data) for i, (_, data) in enumerate(frames, 1)] + [(RT_GROUP_ICON, 1, group)]
    types = sorted({t for t, _, _ in leaves})

    # 자리 계산: 루트 디렉터리 → 형식별 디렉터리 → id 별 언어 디렉터리 → 데이터 항목 → 데이터
    def dir_size(n):
        return 16 + 8 * n

    pos = dir_size(len(types))
    type_dir = {}
    for t in types:
        type_dir[t] = pos
        pos += dir_size(sum(1 for x in leaves if x[0] == t))
    lang_dir = {}
    for t, i, _ in leaves:
        lang_dir[(t, i)] = pos
        pos += dir_size(1)
    entry = {}
    for t, i, _ in leaves:
        entry[(t, i)] = pos
        pos += 16
    data_at = {}
    for t, i, data in leaves:
        pos = align(pos)
        data_at[(t, i)] = pos
        pos += len(data)
    size = align(pos)

    sec = bytearray(size)

    def put_dir(at, children):  # children: [(id, offset, is_dir)]
        struct.pack_into("<IIHHHH", sec, at, 0, 0, 0, 0, 0, len(children))
        for k, (cid, off, is_dir) in enumerate(children):
            struct.pack_into("<II", sec, at + 16 + 8 * k, cid, off | (0x80000000 if is_dir else 0))

    put_dir(0, [(t, type_dir[t], True) for t in types])
    for t in types:
        put_dir(type_dir[t], [(i, lang_dir[(t, i)], True) for tt, i, _ in leaves if tt == t])
    relocs = []
    for t, i, data in leaves:
        put_dir(lang_dir[(t, i)], [(LANG, entry[(t, i)], False)])
        struct.pack_into("<IIII", sec, entry[(t, i)], data_at[(t, i)], len(data), 0, 0)
        relocs.append(entry[(t, i)])  # OffsetToData 에 섹션 RVA 를 더하게
        sec[data_at[(t, i)]:data_at[(t, i)] + len(data)] = data

    # COFF: 파일 머리(20) + 섹션 머리(40) + 섹션 데이터 + 재배치(10×n) + 기호 표(18×2) + 문자열 표(4)
    raw_at = 20 + 40
    reloc_at = raw_at + len(sec)
    sym_at = reloc_at + 10 * len(relocs)
    out = bytearray()
    out += struct.pack("<HHIIIHH", 0x8664, 1, 0, sym_at, 2, 0, 0)
    out += struct.pack("<8sIIIIIIHHI", b".rsrc", 0, 0, len(sec), raw_at, reloc_at, 0, len(relocs), 0, 0x40000040)
    out += sec
    for off in relocs:
        out += struct.pack("<IIH", off, 0, 3)  # 기호 0(.rsrc) 기준 IMAGE_REL_AMD64_ADDR32NB
    # 기호 0: 섹션 기호 .rsrc (보조 기호 1개 — 섹션 정의)
    out += struct.pack("<8sIhHBB", b".rsrc", 0, 1, 0, 3, 1)
    out += struct.pack("<IHHIhB3s", len(sec), len(relocs), 0, 0, 0, 0, b"\0\0\0")
    out += struct.pack("<I", 4)
    return bytes(out)


frames = read_ico(os.path.join(HERE, "app.ico"))
target = os.path.join(HERE, "..", "rsrc_windows_amd64.syso")
open(target, "wb").write(build(frames))
print(f"ok: rsrc_windows_amd64.syso ({len(frames)} 크기: {', '.join(str(f[0][0] or 256) for f in frames)})")
