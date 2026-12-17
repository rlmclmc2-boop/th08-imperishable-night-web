import os
import struct
import sys

TH08_CRYPT_PARAMS = {
    ord('M'): (0x1b, 0x37, 0x40, 0x2000),
    ord('T'): (0x51, 0xe9, 0x40, 0x3000),
    ord('A'): (0xc1, 0x51, 0x1400, 0x2000),
    ord('J'): (0x03, 0x19, 0x1400, 0x7800),
    ord('E'): (0xab, 0xcd, 0x200, 0x1000),
    ord('W'): (0x12, 0x34, 0x400, 0x2800),
    ord('-'): (0x35, 0x97, 0x80, 0x2800),
    ord('*'): (0x99, 0x37, 0x400, 0x1000),
}


def th_decrypt(data: bytearray, key: int, step: int, block: int, limit: int) -> None:
    size = len(data)
    increment = (block >> 1) + (block & 1)
    if size < (block >> 2):
        size = 0
    else:
        rem = size % block
        size -= (rem if rem < (block >> 2) else 0) + (size % 2)

    if limit % block != 0:
        limit = limit + (block - (limit % block))

    end = min(size, limit)
    pos = 0
    temp = bytearray(block)
    cur_block = block

    while pos < end:
        if end - pos < cur_block:
            cur_block = end - pos
            increment = (cur_block >> 1) + (cur_block & 1)

        in_idx = pos
        out_idx = cur_block - 1
        while out_idx > 0:
            temp[out_idx] = data[in_idx] ^ (key & 0xff)
            out_idx -= 1
            temp[out_idx] = data[in_idx + increment] ^ ((key + step * increment) & 0xff)
            out_idx -= 1
            in_idx += 1
            key = (key + step) & 0xff

        if cur_block & 1:
            temp[0] = data[in_idx] ^ (key & 0xff)
            key = (key + step) & 0xff

        key = (key + step * increment) & 0xff
        data[pos:pos + cur_block] = temp[:cur_block]
        pos += cur_block


def th_unlzss(src: bytes, output_size: int) -> bytes:
    dict_buf = bytearray(0x2000)
    dict_head = 1
    out = bytearray()
    out_append = out.append

    src_len = len(src)
    src_pos = 0
    bit_buf = 0
    bit_cnt = 0

    def read_bits(n: int) -> int:
        nonlocal src_pos, bit_buf, bit_cnt
        while bit_cnt < n:
            b = src[src_pos] if src_pos < src_len else 0
            src_pos += 1
            bit_buf = (bit_buf << 8) | b
            bit_cnt += 8
        bit_cnt -= n
        return (bit_buf >> bit_cnt) & ((1 << n) - 1)

    while len(out) < output_size:
        if read_bits(1):
            c = read_bits(8)
            out_append(c)
            dict_buf[dict_head] = c
            dict_head = (dict_head + 1) & 0x1fff
        else:
            match_offset = read_bits(13)
            if match_offset == 0:
                break
            match_len = read_bits(4) + 3
            for i in range(match_len):
                c = dict_buf[(match_offset + i) & 0x1fff]
                out_append(c)
                dict_buf[dict_head] = c
                dict_head = (dict_head + 1) & 0x1fff

    return bytes(out)


def unpack_th08(dat_path: str, out_dir: str) -> None:
    os.makedirs(out_dir, exist_ok=True)
    with open(dat_path, 'rb') as f:
        f.seek(0, os.SEEK_END)
        filesize = f.tell()
        f.seek(0)
        header = bytearray(f.read(16))

        if header[:4] != b'PBGZ':
            raise ValueError(f'Invalid magic: {header[:4]}')

        enc_hdr = bytearray(header[4:])
        th_decrypt(enc_hdr, 0x1b, 0x37, 12, 0x400)
        count, offset, list_size = struct.unpack('<III', enc_hdr)
        count -= 123456
        offset -= 345678
        list_size -= 567891
        print(f'Archive entries: {count}, table offset: {offset}, table size: {list_size}')

        f.seek(offset)
        zsize = filesize - offset
        zdata = bytearray(f.read(zsize))
        th_decrypt(zdata, 0x3e, 0x9b, 0x80, 0x400)
        table = th_unlzss(bytes(zdata), list_size)

        entries = []
        pos = 0
        for _ in range(count):
            nul = table.index(0, pos)
            name = table[pos:nul].decode('ascii', errors='replace')
            pos = nul + 1
            e_off, e_size, e_extra = struct.unpack_from('<III', table, pos)
            pos += 12
            entries.append([name, e_off, e_size, 0])

        for i in range(len(entries)):
            if i + 1 < len(entries):
                entries[i][3] = entries[i + 1][1] - entries[i][1]
            else:
                entries[i][3] = offset - entries[i][1]

        for idx, (name, e_off, e_size, e_zsize) in enumerate(entries):
            f.seek(e_off)
            raw_z = f.read(e_zsize)
            raw = th_unlzss(raw_z, e_size)
            if raw[:3] != b'edz':
                print(f'  [WARN] {name}: unexpected magic {raw[:4]}')
                dec = raw
            else:
                etype = raw[3]
                if etype not in TH08_CRYPT_PARAMS:
                    raise ValueError(f'Unknown entry type {chr(etype)} for {name}')
                key, step, block, limit = TH08_CRYPT_PARAMS[etype]
                dec = bytearray(raw[4:])
                th_decrypt(dec, key, step, block, limit)

            dst = os.path.join(out_dir, name)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, 'wb') as out_f:
                out_f.write(dec)

        print(f'Successfully extracted {len(entries)} files to {out_dir}')


if __name__ == '__main__':
    dat = sys.argv[1] if len(sys.argv) > 1 else r'D:\fold\[th08] 东方永夜抄 (日文版)\th08.dat'
    out = sys.argv[2] if len(sys.argv) > 2 else r'C:\Users\Administrator\.gemini\antigravity\scratch\th08-web\raw'
    unpack_th08(dat, out)
