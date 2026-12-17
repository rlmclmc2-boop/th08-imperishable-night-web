import json
import os
import shutil
import struct
import numpy as np
from PIL import Image

RAW_DIR = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\raw'
OUT_PUBLIC = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets'

# ---------------------------------------------------------
# 1. ANM Decoder (TH08 version 3)
# ---------------------------------------------------------
def decode_thtx_rgba(data: bytes, w: int, h: int, fmt: int) -> Image.Image:
    pixels = w * h
    if fmt == 1:  # FORMAT_BGRA8888
        arr = np.frombuffer(data[:pixels * 4], dtype=np.uint8).reshape((h, w, 4))
        rgba = arr[:, :, [2, 1, 0, 3]].copy()
        return Image.fromarray(rgba, 'RGBA')
    elif fmt == 3:  # FORMAT_RGB565
        u16 = np.frombuffer(data[:pixels * 2], dtype='<u2').reshape((h, w))
        r = ((u16 >> 11) & 0x1f).astype(np.uint16)
        g = ((u16 >> 5) & 0x3f).astype(np.uint16)
        b = (u16 & 0x1f).astype(np.uint16)
        r = ((r << 3) | (r >> 2)).astype(np.uint8)
        g = ((g << 2) | (g >> 4)).astype(np.uint8)
        b = ((b << 3) | (b >> 2)).astype(np.uint8)
        a = np.full((h, w), 255, dtype=np.uint8)
        rgba = np.stack([r, g, b, a], axis=-1)
        return Image.fromarray(rgba, 'RGBA')
    elif fmt == 5:  # FORMAT_ARGB4444 (byte0 = G<<4|B? wait image.c: out = ((b1&0xf0)<<24)... let's match image.c!)
        # From image.c lines 148-155 (little-endian uint32 RGBA in memory: byte0=R, byte1=G, byte2=B, byte3=A):
        # out[i] bits 0..7   (R) = (b1 & 0x0f) * 17
        # out[i] bits 8..15  (G) = ((b0 & 0xf0) >> 4) * 17
        # out[i] bits 16..23 (B) = (b0 & 0x0f) * 17
        # out[i] bits 24..31 (A) = ((b1 & 0xf0) >> 4) * 17
        raw = np.frombuffer(data[:pixels * 2], dtype=np.uint8).reshape((h, w, 2))
        b0 = raw[:, :, 0]
        b1 = raw[:, :, 1]
        r = ((b1 & 0x0f) * 17).astype(np.uint8)
        g = (((b0 & 0xf0) >> 4) * 17).astype(np.uint8)
        b = ((b0 & 0x0f) * 17).astype(np.uint8)
        a = (((b1 & 0xf0) >> 4) * 17).astype(np.uint8)
        rgba = np.stack([r, g, b, a], axis=-1)
        return Image.fromarray(rgba, 'RGBA')
    elif fmt == 7:  # FORMAT_GRAY8
        gray = np.frombuffer(data[:pixels], dtype=np.uint8).reshape((h, w))
        a = np.full((h, w), 255, dtype=np.uint8)
        rgba = np.stack([gray, gray, gray, a], axis=-1)
        return Image.fromarray(rgba, 'RGBA')
    else:
        raise ValueError(f'Unknown THTX format {fmt}')


def parse_anm_file(filepath: str, out_anm_dir: str):
    base = os.path.splitext(os.path.basename(filepath))[0]
    with open(filepath, 'rb') as f:
        buf = f.read()

    entries = []
    pos = 0
    entry_idx = 0
    while pos < len(buf):
        # anm_header06_t is 64 bytes (14 uint32 + 1 uint16 + 2 uint8 + 1 uint32 + 2 uint16 = 56+4+4+4? Let's verify!)
        # 12 * uint32 (sprites, scripts, rt_textureslot, w, h, format, colorkey, nameoffset, x, y, version, memorypriority) = 48
        # + uint32 thtxoffset = 52
        # + uint16 hasdata, uint8 lowresscale, uint8 jpeg_quality = 56
        # + uint32 nextoffset = 60
        # + uint16 w_max, uint16 h_max = 64
        (sprites_cnt, scripts_cnt, rt_slot, w, h, fmt, colorkey, nameoffset,
         ox, oy, version, memprio, thtxoffset, hasdata, lowres, jpgq, nextoffset, w_max, h_max) = struct.unpack_from(
            '<13IHBBIHH', buf, pos
        )

        # Read null-terminated name
        name_start = pos + nameoffset
        name_end = buf.index(0, name_start)
        tex_name = buf[name_start:name_end].decode('ascii', errors='replace')

        # Sprites
        sprites = []
        spr_off_pos = pos + 64
        for s in range(sprites_cnt):
            s_off = struct.unpack_from('<I', buf, spr_off_pos + s * 4)[0]
            sid, sx, sy, sw, sh = struct.unpack_from('<Iffff', buf, pos + s_off)
            sprites.append({'id': sid, 'x': sx, 'y': sy, 'w': sw, 'h': sh})

        # Scripts (parse basic sprite frame sequence for easy animation!)
        scripts = {}
        scr_off_pos = spr_off_pos + sprites_cnt * 4
        scr_offsets = []
        for s in range(scripts_cnt):
            sc_id, sc_off = struct.unpack_from('<iI', buf, scr_off_pos + s * 8)
            scr_offsets.append((sc_id, sc_off))

        for s_idx, (sc_id, sc_off) in enumerate(scr_offsets):
            if s_idx + 1 < scripts_cnt:
                limit = pos + scr_offsets[s_idx + 1][1]
            elif thtxoffset:
                limit = pos + thtxoffset
            elif nextoffset:
                limit = pos + nextoffset
            else:
                limit = len(buf)
            ip = pos + sc_off
            frames = []
            while ip + 8 <= limit:
                itype, ilen, itime, pmask = struct.unpack_from('<HHhH', buf, ip)
                if itype == 0xffff or ilen < 8 or ip + ilen > limit:
                    break
                if itype == 3 and ilen >= 12:  # sprite(n) in v3
                    sp_id = struct.unpack_from('<i', buf, ip + 8)[0]
                    frames.append([itime, sp_id])
                ip += ilen
            scripts[str(sc_id)] = frames

        # Image data
        img_obj = None
        thtx_w, thtx_h = w, h
        if hasdata and thtxoffset:
            tpos = pos + thtxoffset
            magic, tzero, tfmt, tw, th, tsize = struct.unpack_from('<4sHHHHI', buf, tpos)
            if magic == b'THTX':
                img_obj = decode_thtx_rgba(buf[tpos + 16:tpos + 16 + tsize], tw, th, tfmt)
                thtx_w, thtx_h = tw, th
                if colorkey and colorkey != 0:
                    # Apply colorkey (ARGB)
                    ck_r = (colorkey >> 16) & 0xff
                    ck_g = (colorkey >> 8) & 0xff
                    ck_b = colorkey & 0xff
                    arr = np.array(img_obj)
                    mask = (arr[:, :, 0] == ck_r) & (arr[:, :, 1] == ck_g) & (arr[:, :, 2] == ck_b)
                    arr[mask, 3] = 0
                    img_obj = Image.fromarray(arr, 'RGBA')

        entries.append({
            'idx': entry_idx,
            'tex_name': tex_name,
            'w': w, 'h': h, 'ox': ox, 'oy': oy,
            'thtx_w': thtx_w, 'thtx_h': thtx_h,
            'img_obj': img_obj,
            'sprites': sprites,
            'scripts': scripts,
        })
        entry_idx += 1
        if not nextoffset:
            break
        pos += nextoffset

    # Composite entries sharing the same tex_name (standard TH08 ANM behavior!)
    sheets_by_name = {}
    for e in entries:
        tn = e['tex_name']
        if tn not in sheets_by_name:
            sheets_by_name[tn] = {'w': 0, 'h': 0, 'parts': []}
        if e['img_obj'] is not None:
            sheets_by_name[tn]['w'] = max(sheets_by_name[tn]['w'], e['ox'] + e['thtx_w'], e['w'])
            sheets_by_name[tn]['h'] = max(sheets_by_name[tn]['h'], e['oy'] + e['thtx_h'], e['h'])
            sheets_by_name[tn]['parts'].append(e)

    saved_tex = {}
    for s_idx, (tn, info) in enumerate(sheets_by_name.items()):
        if not info['parts'] or info['w'] == 0 or info['h'] == 0:
            continue
        canvas = Image.new('RGBA', (info['w'], info['h']), (0, 0, 0, 0))
        for p in info['parts']:
            canvas.paste(p['img_obj'], (p['ox'], p['oy']))
        safe_tn = tn.replace('/', '_').replace('\\', '_').replace('@', '').replace('.png', '')
        out_name = f'{base}__{s_idx}_{safe_tn}.png'
        canvas.save(os.path.join(out_anm_dir, out_name), optimize=False)
        saved_tex[tn] = out_name

    # Build manifest entry
    all_sprites = {}
    all_scripts = {}
    script_counter = 0
    for e in entries:
        sheet_file = saved_tex.get(e['tex_name'])
        for sp in e['sprites']:
            all_sprites[str(sp['id'])] = {
                'img': sheet_file,
                'x': sp['x'], 'y': sp['y'], 'w': sp['w'], 'h': sp['h']
            }
        for sc_id, frames in e['scripts'].items():
            all_scripts[str(script_counter)] = {
                'id': int(sc_id),
                'frames': frames,
                'img': sheet_file,
            }
            script_counter += 1

    return {
        'sheets': list(saved_tex.values()),
        'sprites': all_sprites,
        'scripts': all_scripts,
    }


# ---------------------------------------------------------
# 2. MSG Decoder (TH08 msg*.dat, XOR 0x77, Shift-JIS)
# ---------------------------------------------------------
TH08_MSG_FMTS = {
    0: '', 1: 'ss', 2: 'ss', 3: 'ssm', 4: 'S', 5: 'ss',
    6: '', 7: 'S', 8: 'ssm', 9: 'S', 10: '', 11: '', 12: '',
    13: 'S', 14: '', 15: 'SSSSS', 16: 'm', 17: 'SS', 18: 'S',
    19: 'm', 20: 'm', 21: 'S', 22: ''
}

def parse_msg_file(filepath: str):
    with open(filepath, 'rb') as f:
        buf = f.read()
    if len(buf) < 4:
        return {}
    entry_count = struct.unpack_from('<I', buf, 0)[0]
    offsets = [struct.unpack_from('<I', buf, 4 + i * 4)[0] for i in range(entry_count)]
    result = {}
    for e_idx, start_off in enumerate(offsets):
        end_off = offsets[e_idx + 1] if e_idx + 1 < entry_count else len(buf)
        pos = start_off
        cmds = []
        while pos + 4 <= end_off:
            mtime, mtype, mlen = struct.unpack_from('<HBB', buf, pos)
            pos += 4
            payload = buf[pos:pos + mlen]
            pos += mlen
            if mtime == 0 and mtype == 0:
                break
            fmt = TH08_MSG_FMTS.get(mtype, '')
            args = []
            p = 0
            for ch in fmt:
                if ch == 's' and p + 2 <= len(payload):
                    args.append(struct.unpack_from('<h', payload, p)[0])
                    p += 2
                elif ch == 'S' and p + 4 <= len(payload):
                    args.append(struct.unpack_from('<i', payload, p)[0])
                    p += 4
                elif ch == 'm':
                    raw_s = bytes(b ^ 0x77 for b in payload[p:])
                    nul = raw_s.find(0)
                    if nul != -1:
                        raw_s = raw_s[:nul]
                    args.append(raw_s.decode('cp932', errors='replace'))
                    p = len(payload)
            cmds.append({'t': mtime, 'op': mtype, 'args': args})
        result[str(e_idx)] = cmds
    return result


# ---------------------------------------------------------
# 3. STD Decoder (TH08 stage*.std)
# ---------------------------------------------------------
def parse_std_file(filepath: str):
    with open(filepath, 'rb') as f:
        buf = f.read()
    nb_objects, nb_faces, faces_offset, script_offset, unk = struct.unpack_from('<HHIII', buf, 0)
    def read_sjis(off):
        chunk = buf[off:off + 128]
        nul = chunk.find(0)
        if nul != -1:
            chunk = chunk[:nul]
        return chunk.decode('cp932', errors='replace')

    stage_name = read_sjis(16)
    songs = [read_sjis(16 + 128 * (i + 1)) for i in range(4)]
    song_paths = [read_sjis(16 + 128 * (i + 5)) for i in range(4)]

    # Object offsets start at 16 + 128*9 = 1168
    obj_offsets = [struct.unpack_from('<I', buf, 1168 + i * 4)[0] for i in range(nb_objects)]
    objects = []
    for off in obj_offsets:
        oid, ounk, ox, oy, oz, ow, oh, od = struct.unpack_from('<HHffffff', buf, off)
        quads = []
        qpos = off + 28
        while qpos + 4 <= len(buf):
            qunk, qsize = struct.unpack_from('<HH', buf, qpos)
            if qunk == 0xffff or qsize < 28:
                break
            qscript, qpad, qx, qy, qz, qw, qh = struct.unpack_from('<HHfffff', buf, qpos + 4)
            quads.append({'script': qscript, 'x': qx, 'y': qy, 'z': qz, 'w': qw, 'h': qh})
            qpos += qsize
        objects.append({'id': oid, 'x': ox, 'y': oy, 'z': oz, 'w': ow, 'h': oh, 'd': od, 'quads': quads})

    # Instances at faces_offset
    instances = []
    ipos = faces_offset
    while ipos + 16 <= script_offset:
        oid, iunk, ix, iy, iz = struct.unpack_from('<HHfff', buf, ipos)
        if oid == 0xffff:
            break
        instances.append({'id': oid, 'x': ix, 'y': iy, 'z': iz})
        ipos += 16

    # Script instructions at script_offset
    script = []
    spos = script_offset
    while spos + 8 <= len(buf):
        stime, stype, ssize = struct.unpack_from('<IHH', buf, spos)
        if stime == 0xffffffff:
            break
        pdata = buf[spos + 8:spos + 8 + ssize]
        vals = []
        if stype in (0, 1, 2):  # pos / fog / dir (fff)
            if len(pdata) >= 12:
                vals = list(struct.unpack_from('<fff', pdata, 0))
        elif stype == 3:  # fog color (BBBB + ff) or (Iff)
            if len(pdata) >= 12:
                col, n, far = struct.unpack_from('<Iff', pdata, 0)
                vals = [col, n, far]
        elif stype in (4, 5):
            if len(pdata) >= 4:
                vals = [struct.unpack_from('<I', pdata, 0)[0]]
        script.append({'t': stime, 'op': stype, 'v': vals})
        spos += 8 + ssize

    return {
        'stageName': stage_name,
        'songs': songs,
        'songPaths': song_paths,
        'objects': objects,
        'instances': instances,
        'script': script,
    }


# ---------------------------------------------------------
# 4. ECL Decoder (TH08 ecldata*.ecl)
# ---------------------------------------------------------
TH08_TL_FMTS = {
    0: 'NffSSS', 1: 'NffSSS', 2: 'NfffSSS', 3: 'NfSSS',
    4: 'NfffSSS', 5: 'NfSSS', 6: 'S', 7: '', 8: 'Sss',
    9: 'S', 10: 'S', 11: 'NffSSSS', 12: 'NffSSSS',
    13: 'T', 14: 'T', 15: 'NffSSS', 16: '',
}

TH08_ECL_FMTS = {
    0: '', 1: '', 2: 'S', 3: 'S', 4: 'to', 5: 'toS', 6: 'SS', 7: 'ff',
    8: 'SS', 9: 'ff', 10: 'SS', 11: 'SS', 12: 'SS', 13: 'SS', 14: 'SS',
    15: 'ff', 16: 'ff', 17: 'ff', 18: 'ff', 19: 'ff',
    20: 'SSS', 21: 'SSS', 22: 'SSS', 23: 'SSS', 24: 'SSS',
    25: 'fff', 26: 'fff', 27: 'fff', 28: 'fff', 29: 'fff',
    30: 'S', 31: 'S', 32: 'ff', 33: 'ff', 34: 'fffff', 35: 'ffff',
    36: 'fSSSffff', 37: 'f', 38: 'ffff', 39: 'fffff',
    40: 'SSto', 41: 'ffto', 42: 'SSto', 43: 'ffto', 44: 'SSto', 45: 'ffto',
    46: 'SSto', 47: 'ffto', 48: 'SSto', 49: 'ffto', 50: 'SSto', 51: 'ffto',
    52: 'N', 53: '', 54: 'S', 55: 'S', 56: 'SSSSSS', 57: 'SS',
    58: 'S', 59: 'S', 60: 'SSSSSS', 61: 'SS', 62: '',
    63: 'ff', 64: 'SSff', 65: 'ff', 66: 'SSff', 67: 'SSf', 68: 'ff', 69: 'SSff',
    70: 'f', 71: 'f', 72: 'Sffffff', 73: 'Sfff', 74: 'Sff', 75: 'ffff', 76: '',
    77: 'ff', 78: 'ff', 79: 'S', 80: 'S', 81: 'S', 82: 'f', 83: 'S', 84: '', 85: '',
    86: 'SSS', 87: 'ffS', 88: 'SN', 89: 'SS',
    90: 'NffSSS', 91: 'NffSSS', 92: 'NffSSS', 93: 'NfffSSS', 94: 'NfffSSS', 95: '',
    96: 'ssSSffffS', 97: 'ssSSffffS', 98: 'ssSSffffS', 99: 'ssSSffffS',
    100: 'ssSSffffS', 101: 'ssSSffffS', 102: 'ssSSffffS', 103: 'ssSSffffS', 104: 'ssSSffffS',
    105: 'S', 106: 'S', 107: '', 108: '', 109: '', 110: 'ff', 111: 'SSSSSff', 112: '', 113: 'SS',
    114: 'ssffffffSSSSSS', 115: 'ssffffffSSSSSS',
    116: 'S', 117: 'Sf', 118: 'Sf', 119: 'Sfff', 120: 'S', 121: 'S',
    122: 'suSmmmm', 123: '', 124: 'S', 125: 'S', 126: 'NS', 127: 'S', 128: 'Sffff',
    129: 'S', 130: 'N', 131: 'S', 132: 'S', 133: 'SSN', 134: 'SN', 135: 'SN',
    136: 'SS', 137: 'SS', 138: 'S', 139: 'SUC', 140: 'SUCfff',
    141: 'S', 142: 'S', 143: 'S', 144: 'SS', 145: 'S', 146: 'S', 147: 'S', 148: 'S', 149: 'S',
    150: 'SS', 151: 'S', 152: 'ffSSSS', 153: '', 154: '', 155: 'S', 156: 'S',
    157: 'SSSS', 158: 'SSSC', 159: 'S', 160: 'S', 161: 'f', 162: '',
    163: 'S', 164: 'Sfff', 165: 'f', 166: 'ffff', 167: 'Sf', 168: 'S', 169: 'f',
    170: 'SS', 171: 'Sf', 172: 'Sff', 173: 'S', 174: 'S', 175: 'S', 176: 'S',
    177: 'S', 178: 'SSf', 179: '', 180: '', 181: '', 182: 'S', 183: 'S', 184: 'S',
}

def unpack_ecl_params(data: bytes, fmt: str):
    args = []
    p = 0
    rem = len(data)
    for ch in fmt:
        if ch in ('S', 'o', 't', 'N', 'T'):
            args.append(struct.unpack_from('<i', data, p)[0])
            p += 4
        elif ch in ('U', 'C'):
            args.append(struct.unpack_from('<I', data, p)[0])
            p += 4
        elif ch in ('s', 'n'):
            args.append(struct.unpack_from('<h', data, p)[0])
            p += 2
        elif ch == 'u':
            args.append(struct.unpack_from('<H', data, p)[0])
            p += 2
        elif ch == 'f':
            val = struct.unpack_from('<f', data, p)[0]
            args.append(round(val, 5) if (val == val and abs(val) < 1e20) else 0.0)
            p += 4
        elif ch == 'm':
            left = rem - p
            if left == 224:
                ln, xk = 48, 0xaa
            elif left == 176:
                ln, xk = 48, 0xbb
            elif left == 128:
                ln, xk = 64, 0xdd
            elif left == 64:
                ln, xk = 64, 0xee
            else:
                ln, xk = left, 0
            chunk = bytes((b ^ xk) for b in data[p:p + ln]) if xk else data[p:p + ln]
            nul = chunk.find(0)
            if nul != -1:
                chunk = chunk[:nul]
            args.append(chunk.decode('cp932', errors='replace'))
            p += ln
    return args


def parse_ecl_file(filepath: str):
    with open(filepath, 'rb') as f:
        buf = f.read()
    # TH08 ECL has 4-byte magic/version header before th06_header_t!
    sub_count, tl_count = struct.unpack_from('<HH', buf, 4)
    tl_max = 16
    offsets = [struct.unpack_from('<I', buf, 8 + i * 4)[0] for i in range(tl_max + sub_count)]

    timelines = []
    for e in range(tl_count):
        off = offsets[e]
        ins_list = []
        pos = off
        while pos + 8 <= len(buf):
            t, iid, isize, rank = struct.unpack_from('<iHBB', buf, pos)
            if t == -1 and isize == 0:
                break
            fmt = TH08_TL_FMTS.get(iid)
            args = unpack_ecl_params(buf[pos + 8:pos + isize], fmt) if fmt is not None else []
            ins_list.append({'t': t, 'op': iid, 'rank': rank, 'a': args})
            pos += isize
        timelines.append(ins_list)

    subs = []
    for s in range(sub_count):
        base_off = offsets[tl_max + s]
        ins_list = []
        off_to_idx = {}
        pos = base_off
        while pos + 12 <= len(buf):
            t, iid, isize, rmask, pmask = struct.unpack_from('<IHHHH', buf, pos)
            if t == 0xffffffff or isize == 0:
                break
            rel_off = pos - base_off
            off_to_idx[rel_off] = len(ins_list)
            fmt = TH08_ECL_FMTS.get(iid)
            args = unpack_ecl_params(buf[pos + 12:pos + isize], fmt) if fmt is not None else []
            ins_list.append({
                'off': rel_off,
                't': t,
                'op': iid,
                'rm': rmask >> 8,
                'pm': pmask,
                'a': args,
            })
            pos += isize

        # Resolve relative byte jump offsets ('o') directly into instruction indices!
        for idx, ins in enumerate(ins_list):
            fmt = TH08_ECL_FMTS.get(ins['op'], '')
            for p_i, ch in enumerate(fmt):
                if ch == 'o' and p_i < len(ins['a']):
                    target_off = ins['off'] + ins['a'][p_i]
                    ins['a'][p_i] = off_to_idx.get(target_off, len(ins_list))
            del ins['off']
        subs.append(ins_list)

    return {'timelines': timelines, 'subs': subs}


# ---------------------------------------------------------
# 5. SHT Decoder (TH08 ply*.sht)
# ---------------------------------------------------------
def parse_sht_file(filepath: str):
    with open(filepath, 'rb') as f:
        buf = f.read()
    # TH08 SHT header:
    # 0x00: unk(u16), unk2(u16)
    # 0x04: hitbox(f32), grazebox?(f32), itembox?(f32), speed(f32), focused_speed(f32), diag_speed(f32), diag_focused(f32)
    # Wait: let's inspect exact floats & raw shot tables!
    floats = struct.unpack_from('<10f', buf, 4)
    return {
        'size': len(buf),
        'headerFloats': [round(x, 4) if (x == x and abs(x) < 1e6) else 0 for x in floats],
    }


def main():
    anm_dir = os.path.join(OUT_PUBLIC, 'anm')
    sfx_dir = os.path.join(OUT_PUBLIC, 'sfx')
    img_dir = os.path.join(OUT_PUBLIC, 'img')
    data_dir = os.path.join(OUT_PUBLIC, 'data')
    std_dir = os.path.join(data_dir, 'std')
    ecl_dir = os.path.join(data_dir, 'ecl')
    for d in [anm_dir, sfx_dir, img_dir, data_dir, std_dir, ecl_dir]:
        os.makedirs(d, exist_ok=True)

    files = sorted(os.listdir(RAW_DIR))

    # 1. ANM
    anm_index = {}
    anm_count = 0
    for f in files:
        if f.lower().endswith('.anm'):
            key = os.path.splitext(f)[0]
            anm_index[key] = parse_anm_file(os.path.join(RAW_DIR, f), anm_dir)
            anm_count += 1
    with open(os.path.join(data_dir, 'anm_index.json'), 'w', encoding='utf-8') as fp:
        json.dump(anm_index, fp, separators=(',', ':'))
    print(f'Extracted {anm_count} ANM archives -> {len(os.listdir(anm_dir))} PNG sheets')

    # 2. WAV & JPG/PNG
    sfx_cnt = img_cnt = 0
    for f in files:
        ext = os.path.splitext(f)[1].lower()
        src = os.path.join(RAW_DIR, f)
        if ext == '.wav':
            shutil.copy2(src, os.path.join(sfx_dir, f))
            sfx_cnt += 1
        elif ext in ('.jpg', '.png'):
            shutil.copy2(src, os.path.join(img_dir, f))
            img_cnt += 1
    print(f'Copied {sfx_cnt} WAV SFX and {img_cnt} static images')

    # 3. MSG
    msg_all = {}
    for f in files:
        if f.lower().startswith('msg') and f.lower().endswith('.dat'):
            key = os.path.splitext(f)[0]
            msg_all[key] = parse_msg_file(os.path.join(RAW_DIR, f))
    with open(os.path.join(data_dir, 'msg_data.json'), 'w', encoding='utf-8') as fp:
        json.dump(msg_all, fp, ensure_ascii=False, separators=(',', ':'))
    print(f'Parsed {len(msg_all)} MSG dialogue files')

    # 4. STD
    std_cnt = 0
    for f in files:
        if f.lower().endswith('.std'):
            key = os.path.splitext(f)[0]
            data = parse_std_file(os.path.join(RAW_DIR, f))
            with open(os.path.join(std_dir, f'{key}.json'), 'w', encoding='utf-8') as fp:
                json.dump(data, fp, ensure_ascii=False, separators=(',', ':'))
            std_cnt += 1
    print(f'Parsed {std_cnt} STD 3D stage files')

    # 5. ECL + collect Spell Card list
    ecl_cnt = 0
    spell_cards = []
    for f in files:
        if f.lower().endswith('.ecl'):
            key = os.path.splitext(f)[0]
            data = parse_ecl_file(os.path.join(RAW_DIR, f))
            with open(os.path.join(ecl_dir, f'{key}.json'), 'w', encoding='utf-8') as fp:
                json.dump(data, fp, ensure_ascii=False, separators=(',', ':'))
            for s_idx, sub in enumerate(data['subs']):
                for ins in sub:
                    if ins['op'] == 122 and len(ins['a']) >= 4:
                        spell_cards.append({
                            'ecl': key, 'sub': s_idx,
                            'id': ins['a'][0], 'type': ins['a'][1], 'face': ins['a'][2],
                            'name': ins['a'][3],
                        })
            ecl_cnt += 1
    with open(os.path.join(data_dir, 'spell_cards.json'), 'w', encoding='utf-8') as fp:
        json.dump(spell_cards, fp, ensure_ascii=False, indent=2)
    print(f'Parsed {ecl_cnt} ECL scripts, discovered {len(spell_cards)} spell card declarations')

    # 6. SHT
    sht_all = {}
    for f in files:
        if f.lower().endswith('.sht'):
            sht_all[os.path.splitext(f)[0]] = parse_sht_file(os.path.join(RAW_DIR, f))
    with open(os.path.join(data_dir, 'sht_data.json'), 'w', encoding='utf-8') as fp:
        json.dump(sht_all, fp, indent=2)
    print(f'Parsed {len(sht_all)} SHT player files')


if __name__ == '__main__':
    main()
