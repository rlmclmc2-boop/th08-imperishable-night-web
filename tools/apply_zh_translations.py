import json
import os

SCRATCH = r'C:\Users\Administrator\.gemini\antigravity\brain\f93ad232-d2c8-4faa-a210-6a48f483e261\scratch\i18n'
DATA_DIR = r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\public\assets\data'

BOSS_NAME_ZH = {
    'リグル・ナイトバグ': '莉格露·奈特巴格',
    'ミスティア・ローレライ': '米斯蒂娅·萝蕾拉',
    '上白沢 慧音': '上白泽 慧音',
    '上白沢慧音': '上白泽 慧音',
    '博麗 霊夢': '博丽 灵梦',
    '霧雨 魔理沙': '雾雨 魔理沙',
    '鈴仙・優曇華院・イナバ': '铃仙·优昙华院·因幡',
    '因幡 てゐ': '因幡 帝',
    '八意 永琳': '八意 永琳',
    '蓬莱山 輝夜': '蓬莱山 辉夜',
    '藤原 妹紅': '藤原 妹红',
    '八雲 紫': '八云 紫',
    'アリス・マーガトロイド': '爱丽丝·玛格特罗依德',
    '十六夜 咲夜': '十六夜 咲夜',
    'レミリア・スカーレット': '蕾米莉亚·斯卡蕾特',
    '魂魄 妖夢': '魂魄 妖梦',
    '西行寺 幽々子': '西行寺 幽幽子',
}


def main():
    # 1. BGM manifest
    bgm_zh = {t['key']: t for t in json.load(open(os.path.join(SCRATCH, 'bgm_zh.json'), encoding='utf-8'))}
    bgm_path = os.path.join(DATA_DIR, 'bgm_manifest.json')
    bgm_manifest = json.load(open(bgm_path, encoding='utf-8'))
    for t in bgm_manifest:
        if t['key'] in bgm_zh:
            z = bgm_zh[t['key']]
            t['title'] = z['title']
            t['subtitle'] = z['subtitle']
            t['comment'] = z['comment']
    json.dump(bgm_manifest, open(bgm_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'Updated bgm_manifest.json ({len(bgm_manifest)} tracks)')

    # 2. Spell Cards & ECL files
    spells_zh = json.load(open(os.path.join(SCRATCH, 'spells_zh.json'), encoding='utf-8'))
    sc_path = os.path.join(DATA_DIR, 'spell_cards.json')
    sc_list = json.load(open(sc_path, encoding='utf-8'))
    sc_hit = 0
    for sc in sc_list:
        if sc['name'] in spells_zh and spells_zh[sc['name']]:
            sc['name'] = spells_zh[sc['name']]
            sc_hit += 1
    json.dump(sc_list, open(sc_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'Updated spell_cards.json ({sc_hit}/{len(sc_list)} entries)')

    ecl_dir = os.path.join(DATA_DIR, 'ecl')
    ecl_spells_updated = 0
    for fn in sorted(os.listdir(ecl_dir)):
        if not fn.endswith('.json'):
            continue
        p = os.path.join(ecl_dir, fn)
        data = json.load(open(p, encoding='utf-8'))
        changed = False
        for sub in data.get('subs', []):
            for ins in sub:
                if ins.get('op') == 122 and len(ins.get('a', [])) >= 4:
                    nm = ins['a'][3]
                    if isinstance(nm, str) and nm in spells_zh and spells_zh[nm]:
                        ins['a'][3] = spells_zh[nm]
                        ecl_spells_updated += 1
                        changed = True
                    if len(ins['a']) >= 5 and isinstance(ins['a'][4], str):
                        bn = ins['a'][4].strip()
                        if bn in BOSS_NAME_ZH:
                            ins['a'][4] = BOSS_NAME_ZH[bn]
                            changed = True
        if changed:
            json.dump(data, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'Updated ECL op-122 spell declarations ({ecl_spells_updated} updated)')

    # 3. MSG dialogues (merge msg_zh_0..3.json)
    msg_map = {}
    for i in range(4):
        p = os.path.join(SCRATCH, f'msg_zh_{i}.json')
        if os.path.exists(p):
            part = json.load(open(p, encoding='utf-8'))
            msg_map.update(part)

    msg_path = os.path.join(DATA_DIR, 'msg_data.json')
    msg_data = json.load(open(msg_path, encoding='utf-8'))
    total_str = 0
    hit_str = 0
    missing = []
    for fname, entries in msg_data.items():
        for eid, cmds in entries.items():
            for c in cmds:
                for idx, a in enumerate(c['args']):
                    if isinstance(a, str) and a.strip():
                        total_str += 1
                        zh = msg_map.get(a) or msg_map.get(a.strip())
                        if zh and isinstance(zh, str) and zh.strip():
                            c['args'][idx] = zh
                            hit_str += 1
                        else:
                            missing.append(a)
    json.dump(msg_data, open(msg_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'Updated msg_data.json ({hit_str}/{total_str} strings translated, {len(missing)} remaining)')
    if missing:
        print('Sample missing:', missing[:10])


if __name__ == '__main__':
    main()
