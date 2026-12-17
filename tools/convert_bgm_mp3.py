import concurrent.futures
import json
import os
import subprocess

BGM_DIR = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets\bgm'
MANIFEST_PATH = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets\data\bgm_manifest.json'

with open(MANIFEST_PATH, encoding='utf-8') as f:
    manifest = json.load(f)

def conv(t):
    key = t['key']
    src = os.path.join(BGM_DIR, f'{key}.ogg')
    dst = os.path.join(BGM_DIR, f'{key}.mp3')
    if os.path.exists(src):
        subprocess.run([
            'ffmpeg', '-y', '-loglevel', 'error',
            '-i', src,
            '-c:a', 'libmp3lame', '-b:a', '128k',
            dst
        ], check=True)
        os.remove(src)
    t['file'] = f'assets/bgm/{key}.mp3'
    return f'{key}.mp3 ({os.path.getsize(dst) // 1024}KB)'

with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    res = list(ex.map(conv, manifest))

with open(MANIFEST_PATH, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

print('Converted to MP3:', ', '.join(res))
