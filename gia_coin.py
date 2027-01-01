#!/usr/bin/env python3
"""Lấy thêm nến 1 giờ BTC/USD của sàn Bitstamp vào data/coin/btc-moi.json. Mỗi ngày chạy hai lần, cả cuối tuần.

Chạy tay:  python cong-cu/gia_coin.py      (cần Python 3.9 trở lên, không phải cài thêm gì)
Chạy tự động: phần gia-coin trong .github/workflows/cap-nhat-gia.yml

Nguồn chính là API công khai của Bitstamp. Không được thì dùng kho github.com/ff137/bitstamp-btcusd-minute-data (nến 1 phút, cũng của Bitstamp).
Chỉ ghi nến đã đóng. Có gì không ổn thì dừng, không ghi gì, giá cũ giữ nguyên. Không liên quan gì tới giá cổ phiếu.
Nến ngày không lưu riêng: trang tự gộp từ nến giờ khi ngày đó đủ 24 giờ.
"""
import datetime, json, os, sys, tempfile, time, urllib.error, urllib.request

GIO = 3600
THU = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'coin')
MOI = os.path.join(THU, 'btc-moi.json')
API = 'https://www.bitstamp.net/api/v2/ohlc/btcusd/'
KHO = 'https://raw.githubusercontent.com/ff137/bitstamp-btcusd-minute-data/main/data/updates/btcusd_bitstamp_1min_latest.csv'
CHO = 120      # nến đóng được 2 phút mới lấy
GOI = 24       # lấy lại 24 nến cuối đang có để so với nguồn
LECH = .01     # nguồn lệch giá đang có quá mức này thì dừng
NHAY = .4      # giá đổi quá mức này trong một giờ thì dừng, để người xem lại


class Loi(Exception):
    pass


def tai(url, dau=None):
    for lan in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'GCAPQuant-gia-coin/1.0', **(dau or {})})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500:  # bị từ chối thì thôi, không gọi dồn
                raise Loi(f'nguồn trả lỗi {e.code}')
            loi = e
        except OSError as e:
            loi = e
        time.sleep(10 * (lan + 1))
    raise Loi(f'không tải được ({loi})')


def mo(x):
    """File ghi chênh lệch so với nến trước, tính bằng cent. Trả về {giờ mở nến: [mở, cao, thấp, đóng]}."""
    kq, p = {}, 0
    for i, (o, c, h, l) in enumerate(zip(x['o'], x['c'], x['h'], x['l'])):
        o += p
        c += o
        kq[x['t0'] + i * GIO] = [o, max(o, c) + h, min(o, c) - l, c]
        p = c
    return kq


def goi(nen, nguon):
    o, h, l, c, p, gio = [], [], [], [], 0, sorted(nen)
    for t in gio:
        O, H, L, C = nen[t]
        o.append(O - p); c.append(C - O); h.append(H - max(O, C)); l.append(min(O, C) - L)
        p = C
    return {'nguon': nguon, 't0': gio[0], 'step': GIO, 'o': o, 'c': c, 'h': h, 'l': l}


def cent(*a):
    return [round(float(v) * 100) for v in a]


def tu_api(tu, den):
    """Nến mở từ giờ `tu` tới trước giờ `den`."""
    kq = {}
    while tu < den:
        x = json.loads(tai(f'{API}?step={GIO}&limit=1000&start={tu}&exclude_current_candle=true'))
        ds = [r for r in x['data']['ohlc'] if tu <= int(r['timestamp']) < den and int(r['timestamp']) % GIO == 0]
        for r in ds:
            kq[int(r['timestamp'])] = cent(r['open'], r['high'], r['low'], r['close'])
        tu = max(int(r['timestamp']) for r in ds) + GIO if ds else tu + 1000 * GIO
        time.sleep(1)
    return kq


def tu_kho(tu, den):
    """Gộp nến 1 phút, chỉ nhận giờ có đủ 60 phút. File rất dài nên chỉ tải phần cuối."""
    can = (int(time.time()) - tu) // 60 * 90 + 20000
    phut = {}
    for d in tai(KHO, {'Range': f'bytes=-{can}'}).decode('ascii', 'replace').split('\n')[1:]:
        r = d.split(',')
        if len(r) == 6 and r[0].isdigit() and tu <= int(r[0]) < den:
            phut[int(r[0])] = cent(*r[1:5])
    kq = {}
    for t in range(tu, den, GIO):
        p = [phut.get(t + i * 60) for i in range(60)]
        if all(p):
            kq[t] = [p[0][0], max(x[1] for x in p), min(x[2] for x in p), p[-1][3]]
    return kq


def ghep(cu, lay, den):
    """Ghép nến mới vào nến cũ sau khi đã soát. Trả về số nến thêm."""
    cuoi = max(cu)
    chung = [t for t in lay if t in cu]
    if not chung:
        raise Loi('nguồn không có nến nào trùng với giá đang có')
    for t in chung:
        if abs(lay[t][3] / cu[t][3] - 1) > LECH:
            raise Loi(f'giá lúc {gio(t)} của nguồn lệch với giá đang có')
    moi = {t: v for t, v in lay.items() if cuoi < t < den}
    truoc = cu[cuoi][3]
    for t in range(cuoi + GIO, max(moi, default=cuoi) + 1, GIO):
        # giờ không ai mua bán thì nguồn bỏ trống: giữ giá trước, chỉ khi đã có nến sau đó
        O, H, L, C = moi.setdefault(t, [truoc] * 4)
        if not (0 < L <= min(O, C) and H >= max(O, C)):
            raise Loi(f'nến {gio(t)} có giá vô lý')
        if max(H / truoc, truoc / L) > 1 + NHAY:
            raise Loi(f'giá đổi quá {NHAY:.0%} trong giờ {gio(t)}, cần người xem lại')
        truoc = C
    cu.update(moi)
    return len(moi)


def gio(t):
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime('%d/%m/%Y %H:%M UTC')


def chay():
    with open(MOI, encoding='utf-8') as f:
        x = json.load(f)
    cu = mo(x)
    den = (int(time.time()) - CHO) // GIO * GIO  # giờ này chưa đóng, chỉ lấy các nến mở trước nó
    cuoi = max(cu)
    if cuoi + GIO >= den:
        print(f'Đã có giá tới nến {gio(cuoi)}, chưa có nến mới.')
        return
    tu, loi = max(min(cu), cuoi - (GOI - 1) * GIO), []
    for ten, lay in (('Bitstamp', tu_api), ('kho ff137', tu_kho)):
        try:
            them = ghep(cu, lay(tu, den), den)
        except (Loi, ValueError, KeyError, TypeError) as e:
            loi.append(f'{ten}: {e}')
            print(f'Không dùng được {ten}: {e}')
            continue
        if them:
            break
        loi.append(f'{ten}: chưa có nến mới')
    else:
        raise Loi('; '.join(loi))
    fd, tam = tempfile.mkstemp(dir=THU, suffix='.tmp')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(goi(cu, x['nguon']), f, separators=(',', ':'), ensure_ascii=False)
    os.chmod(tam, 0o644)
    os.replace(tam, MOI)
    print(f'Xong: thêm {them} nến từ {ten}, có giá tới nến {gio(max(cu))}.')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        chay()
    except Exception as e:
        sys.exit(f'KHÔNG CẬP NHẬT GIÁ COIN, giá cũ giữ nguyên. Lý do: {e}')
