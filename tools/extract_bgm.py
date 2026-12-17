import concurrent.futures
import json
import os
import struct
import subprocess

RAW_DIR = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\raw'
BGM_DAT = r'D:\fold\[th08] 东方永夜抄 (日文版)\thbgm.dat'
OUT_BGM = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets\bgm'
OUT_MANIFEST = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets\data\bgm_manifest.json'


def parse_musiccmt():
    path = os.path.join(RAW_DIR, 'musiccmt.txt')
    with open(path, 'rb') as f:
        text = f.read().decode('cp932', errors='replace')
    tracks = {}
    cur_key = None
    cur_lines = []
    for raw_line in text.splitlines():
        line = raw_line.rstrip('\r\n')
        if line.startswith('@bgm/'):
            if cur_key:
                tracks[cur_key] = cur_lines
            cur_key = os.path.splitext(os.path.basename(line[1:]))[0]
            cur_lines = []
        elif cur_key is not None:
            cur_lines.append(line)
    if cur_key:
        tracks[cur_key] = cur_lines

    result = {}
    for k, lines in tracks.items():
        title = lines[0].strip() if len(lines) > 0 else k
        subtitle = lines[1].strip() if len(lines) > 1 else ''
        comment = '\n'.join(l for l in lines[2:] if l.strip())
        result[k] = {'title': title, 'subtitle': subtitle, 'comment': comment}
    return result


def encode_track(track):
    key = track['key']
    out_ogg = os.path.join(OUT_BGM, f'{key}.ogg')
    if os.path.exists(out_ogg) and os.path.getsize(out_ogg) > 10000:
        return f'{key} (cached)'
    with open(BGM_DAT, 'rb') as f:
        f.seek(track['offset'])
        pcm = f.read(track['totalBytes'])
    cmd = [
        'ffmpeg', '-y', '-loglevel', 'error',
        '-f', 's16le', '-ar', str(track['sampleRate']), '-ac', str(track['channels']),
        '-i', 'pipe:0',
        '-c:a', 'libvorbis', '-q:a', '4',
        out_ogg
    ]
    proc = subprocess.run(cmd, input=pcm, check=True)
    return f'{key}.ogg ({os.path.getsize(out_ogg) // 1024}KB)'


def main():
    os.makedirs(OUT_BGM, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_MANIFEST), exist_ok=True)
    cmt = parse_musiccmt()

    with open(os.path.join(RAW_DIR, 'thbgm.fmt'), 'rb') as f:
        data = f.read()

    tracks = []
    for i in range(0, len(data), 52):
        chunk = data[i:i + 52]
        if len(chunk) < 52 or chunk[0] == 0:
            break
        name = chunk[:16].split(b'\x00')[0].decode('ascii', errors='replace')
        key = os.path.splitext(name)[0]
        off, unk, intro_bytes, total_bytes = struct.unpack_from('<IIII', chunk, 16)
        fmt_tag, ch, sr, br, ba, bps = struct.unpack_from('<HHIIHH', chunk, 32)
        bytes_per_sec = sr * ch * (bps // 8)
        meta = cmt.get(key, {'title': key, 'subtitle': '', 'comment': ''})
        tracks.append({
            'id': len(tracks),
            'key': key,
            'file': f'assets/bgm/{key}.ogg',
            'offset': off,
            'introBytes': intro_bytes,
            'totalBytes': total_bytes,
            'sampleRate': sr,
            'channels': ch,
            'introSec': round(intro_bytes / bytes_per_sec, 6),
            'totalSec': round(total_bytes / bytes_per_sec, 6),
            'title': meta['title'],
            'subtitle': meta['subtitle'],
            'comment': meta['comment'],
        })

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(encode_track, tracks))
    print('Encoded BGM:', ', '.join(results))

    manifest = [{k: v for k, v in t.items() if k not in ('offset', 'introBytes', 'totalBytes')} for t in tracks]
    with open(OUT_MANIFEST, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f'Wrote {len(manifest)} BGM tracks to {OUT_MANIFEST}')


if __name__ == '__main__':
    main()
