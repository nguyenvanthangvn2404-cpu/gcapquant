#!/usr/bin/env python3
"""Tự lấy giá cuối ngày từ trang tải dữ liệu của CafeF và làm mới data/sample.json, data/top50.json.

Chạy tay:  python cong-cu/cap_nhat_gia.py      (cần Python 3.9 trở lên, không phải cài thêm gì)
Chạy tự động: xem .github/workflows/cap-nhat-gia.yml

Mỗi lần có phiên mới, CafeF đăng một file gồm TOÀN BỘ lịch sử đã điều chỉnh cổ tức. Script thay cả lịch sử chứ không nối thêm
từng ngày, nên giá mới và giá cũ luôn cùng một cách điều chỉnh. Có gì không ổn thì dừng, không ghi gì, dữ liệu cũ giữ nguyên.
Muốn thêm mã: thêm mã vào MA_THEM bên dưới, giá của mã đó có từ lần cập nhật phiên kế tiếp.
"""
import csv, datetime, io, json, os, re, sys, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile

MA_THEM = []  # ví dụ: ['REE', 'BVH'] (chỉ mã trên sàn HOSE)

TRANG = 'https://cafef.vn/du-lieu/du-lieu-download.chn'
MIEN = ('.cafef.vn', '.mediacdn.vn')  # chỉ tải file từ các tên miền này
DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')
COT = ['<ticker>', '<dtyyyymmdd>', '<open>', '<high>', '<low>', '<close>', '<volume>']


class Loi(Exception):
    pass


def tai(url):
    host = urllib.parse.urlsplit(url)
    if host.scheme != 'https' or not ('.' + (host.hostname or '')).endswith(MIEN):
        raise Loi('Địa chỉ lạ, không tải: ' + url)
    for lan in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'GCAPQuant-cap-nhat-gia/1.0'})
            with urllib.request.urlopen(req, timeout=180) as r:
                nd, can = r.read(), r.headers.get('Content-Length')
            if can and len(nd) != int(can):
                raise OSError('tải thiếu')
            return nd
        except urllib.error.HTTPError as e:
            if e.code < 500:  # bị từ chối thì thôi, không gọi dồn
                raise Loi(f'CafeF trả lỗi {e.code}: {url}')
            loi = e
        except OSError as e:
            loi = e
        time.sleep(30 * (lan + 1))
    raise Loi(f'Không tải được {url}: {loi}')


def tim_file(html):
    """Ngày mới nhất có đủ hai file: giá đã điều chỉnh và chỉ số."""
    def tim(ten):
        return {m[1][4:] + m[1][2:4] + m[1][:2]: m[0] for m in re.finditer(r'https://[^\s"\'<>]+/CafeF\.' + ten + r'\.Upto(\d{8})\.zip', html)}
    gia, chi_so = tim('SolieuGD'), tim('Index')
    ngay = sorted(set(gia) & set(chi_so))
    if not ngay:
        raise Loi('Không thấy link dữ liệu trên trang CafeF (có thể trang đã đổi giao diện).')
    return int(ngay[-1]), gia[ngay[-1]], chi_so[ngay[-1]]


def doc(nd, ten, can_lay, ngay):
    """Đọc file CSV có tên chứa `ten` trong zip, chỉ giữ các mã cần lấy."""
    try:
        z = zipfile.ZipFile(io.BytesIO(nd))
    except zipfile.BadZipFile:
        raise Loi('File tải về không phải zip.')
    f = [n for n in z.namelist() if ten in n.upper() and n.lower().endswith('.csv')]
    if len(f) != 1:
        raise Loi(f'Trong zip không có đúng một file {ten}: {z.namelist()}')
    ma = {}
    with z.open(f[0]) as h:  # đọc hết file nên zip hỏng sẽ báo lỗi CRC
        dong = csv.reader(io.TextIOWrapper(h, encoding='utf-8-sig', newline=''))
        dau = [x.strip().lower() for x in next(dong, [])]
        if dau[:7] != COT:
            raise Loi(f'Cột của file {ten} đã đổi: {dau}')
        for r in dong:
            if len(r) < 7 or r[0] not in can_lay:
                continue
            d = int(r[1])
            o, hi, lo, c, v = (float(x or 0) for x in r[2:7])
            if c > 0 and d <= ngay:
                ma.setdefault(r[0], {})[d] = [so(o), so(hi), so(lo), so(c), so(v)]
    return {t: dict(zip('dohlcv', [sorted(m), *map(list, zip(*(m[d] for d in sorted(m))))])) for t, m in ma.items()}


def so(x):
    return int(x) if x == int(x) else x


def kiem(cu, moi):
    """Trả về lý do không dùng được dữ liệu mới của một mã, hoặc '' nếu ổn."""
    if not moi:
        return 'không có trong file mới'
    if moi['d'][-1] < cu['d'][-1]:
        return 'file mới cũ hơn dữ liệu đang có'
    # so mức tăng giảm từng phiên với dữ liệu cũ: đổi hệ số điều chỉnh thì mức này không đổi (trừ vài ngày chia cổ tức)
    vt = {d: i for i, d in enumerate(moi['d'])}
    chung = [(i, vt[d]) for i, d in enumerate(cu['d']) if d in vt]
    if len(chung) < .98 * len(cu['d']):
        return f"thiếu {len(cu['d']) - len(chung)} phiên so với dữ liệu cũ"
    lech = sum(abs(cu['c'][b] / cu['c'][a] - moi['c'][q] / moi['c'][p]) > .015 for (a, p), (b, q) in zip(chung, chung[1:]))
    if lech > max(5, .01 * len(chung)):
        return f'lệch với dữ liệu cũ ở {lech} phiên'
    return ''


def ghi(ten, dl):
    """Ghi ra file tạm rồi mới thay file thật, nên không bao giờ có file ghi dở."""
    fd, tam = tempfile.mkstemp(dir=DATA, suffix='.tmp')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(dl, f, separators=(',', ':'))
    os.chmod(tam, 0o644)
    return tam, os.path.join(DATA, ten)


def chay():
    cu = {}
    for ten in ('sample.json', 'top50.json'):
        with open(os.path.join(DATA, ten), encoding='utf-8') as f:
            cu[ten] = json.load(f)
    dang_co = cu['sample.json']['VNINDEX']['d'][-1]
    ngay, link_gia, link_cs = tim_file(tai(TRANG).decode('utf-8', 'replace'))
    if ngay <= dang_co:
        print(f'Chưa có phiên mới (đang có tới {dang_co}).')
        return
    can = {t for f in cu.values() for t in f} | set(MA_THEM)
    print(f'Đang lấy phiên {ngay}…')
    gia = doc(tai(link_gia), '.HSX.', can, ngay)
    gia.update(doc(tai(link_cs), '.INDEX.', {'VNINDEX'}, ngay))
    # phòng dòng chỉ số ghi nhầm ngày (đảo ngày và tháng): bỏ ngày cũ mà trước giờ không có, và ngày rơi vào cuối tuần
    vn, cu_vn = gia.get('VNINDEX'), set(cu['sample.json']['VNINDEX']['d'])
    if vn:
        giu = [i for i, d in enumerate(vn['d']) if d in cu_vn or d > dang_co and datetime.date(d // 10000, d // 100 % 100, d % 100).weekday() < 5]
        vn = gia['VNINDEX'] = {k: [v[i] for i in giu] for k, v in vn.items()}
        if not giu or vn['d'][-1] != ngay:
            raise Loi(f'VNINDEX trong file mới chưa có phiên {ngay}.')
        if abs(vn['c'][-1] / vn['c'][-2] - 1) > .08:
            raise Loi(f"VNINDEX phiên {ngay} nhảy từ {vn['c'][-2]} sang {vn['c'][-1]}, vượt biên độ sàn.")
    moi, giu_cu, du_ngay, tong = {}, [], 0, 0
    for ten, dl in cu.items():
        moi[ten] = {}
        for t, s in dl.items():
            ly_do = kiem(s, gia.get(t))
            if ly_do:
                if t == 'VNINDEX':
                    raise Loi('VNINDEX: ' + ly_do)
                giu_cu.append(f'{t} ({ly_do})')
            moi[ten][t] = s if ly_do else gia[t]
            tong += 1
            du_ngay += moi[ten][t]['d'][-1] == ngay
    for t in MA_THEM:
        if t in gia and t not in moi['sample.json']:
            moi['top50.json'][t] = gia[t]
    if giu_cu:
        print('Giữ dữ liệu cũ của: ' + '; '.join(giu_cu))
    if du_ngay < .9 * tong:
        raise Loi(f'Chỉ {du_ngay}/{tong} mã có giá phiên {ngay}, file của CafeF có thể chưa đủ.')
    for tam, that in [ghi(ten, dl) for ten, dl in moi.items()]:
        os.replace(tam, that)
    print(f'Xong: {du_ngay}/{tong} mã đã có giá tới phiên {ngay}.')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        chay()
    except Exception as e:  # lỗi gì cũng dừng trước khi ghi file
        sys.exit(f'KHÔNG CẬP NHẬT, dữ liệu cũ giữ nguyên. Lý do: {e}')
