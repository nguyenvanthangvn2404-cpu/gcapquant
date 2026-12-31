#!/usr/bin/env python3
"""Tự lấy giá cuối ngày từ trang tải dữ liệu của CafeF: làm mới data/sample.json, data/top50.json và tạo data/ma/ (mỗi mã một file).

Chạy tay:  python cong-cu/cap_nhat_gia.py      (cần Python 3.9 trở lên, không phải cài thêm gì)
Chạy tự động: xem .github/workflows/cap-nhat-gia.yml

Mỗi lần có phiên mới, CafeF đăng một file gồm TOÀN BỘ lịch sử đã điều chỉnh cổ tức. Script thay cả lịch sử chứ không nối thêm
từng ngày, nên giá mới và giá cũ luôn cùng một cách điều chỉnh. Có gì không ổn thì dừng, không ghi gì, dữ liệu cũ giữ nguyên.
Không phải khai báo mã: data/ma/ có mọi mã trên HOSE, HNX và UPCOM mà file của CafeF có, trang chỉ tải mã nào người xem gõ.
data/ma/ nặng nên chỉ đưa lên trang, không lưu vào kho GitHub; mỗi lần đưa trang lên thì tạo lại.
"""
import csv, datetime, io, json, math, os, re, shutil, sys, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile

TRANG = 'https://cafef.vn/du-lieu/du-lieu-download.chn'
MIEN = ('.cafef.vn', '.mediacdn.vn')  # chỉ tải file từ các tên miền này
DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')
KHO = os.path.dirname(DATA)
MA = os.path.join(DATA, 'ma')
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


def la_ma(t):
    """Mã cổ phiếu hoặc quỹ ETF; bỏ chứng quyền (dạng CVNM2501) vì chỉ sống vài tháng, và bỏ các chỉ số như VNXALL."""
    return re.fullmatch(r'[A-Z0-9]{3,8}', t) and not re.fullmatch(r'C[A-Z0-9]{3}\d{4}|VNX?ALL.*|VN(INDEX|30|70|100|MID|SML).*|(HNX|HASTC|UPCOM).+', t)


# File của CafeF ghi phiên thứ Sáu 25/08/2023 của các mã sàn HNX thêm một lần nữa vào thứ Bảy 26/08, bằng giá chưa điều chỉnh.
# Đã so 47 mã có cả hai dòng: khối lượng trùng nhau hết. Mã nào thiếu dòng thứ Sáu thì lấy từ dòng thứ Bảy.
THU_SAU, THU_BAY = 20230825, 20230826


def bu_thu_sau(m, r):
    """Đổi dòng thứ Bảy sang giá điều chỉnh. Hệ số tìm bằng cách thử: giá gốc sàn HNX là bội số của 100 đồng, hệ số đúng thì
    mọi giá của 12 phiên trước đó chia ra đều tròn 100 đồng. Không chắc thì trả None, thà thiếu một phiên còn hơn ghi sai."""
    gan = sorted(d for d in m if d < THU_SAU)[-12:]
    if len(gan) < 12:
        return None
    dong, thu = m[gan[-1]][3], []
    for goc in range(max(1, int(r[3] * 9)), int(r[3] * 11.2) + 2):
        k = dong / goc * 10
        x = [v / k * 10 for d in gan for v in m[d][:4]]
        thu.append((sum(abs(v - round(v)) for v in x) / len(x), k))
    thu.sort()
    (sai, k), (sai2, k2) = thu[0], (thu + [(1, 0)])[1]
    if sai >= .05 or sai2 < 1.5 * sai + .005 and abs(k2 / k - 1) >= .004:
        return None
    return [so(round(v * k, 4)) for v in r[:4]] + [r[4]]


def doc(nd, ten, can_lay, ngay):
    """Đọc file CSV có tên chứa `ten` trong zip, chỉ giữ các mã mà hàm can_lay đồng ý."""
    try:
        z = zipfile.ZipFile(io.BytesIO(nd))
    except zipfile.BadZipFile:
        raise Loi('File tải về không phải zip.')
    f = [n for n in z.namelist() if ten in n.upper() and n.lower().endswith('.csv')]
    if len(f) != 1:
        raise Loi(f'Trong zip không có đúng một file {ten}: {z.namelist()}')
    ma, bay = {}, {}
    with z.open(f[0]) as h:  # đọc hết file nên zip hỏng sẽ báo lỗi CRC
        dong = csv.reader(io.TextIOWrapper(h, encoding='utf-8-sig', newline=''))
        dau = [x.strip().lower() for x in next(dong, [])]
        if dau[:7] != COT:
            raise Loi(f'Cột của file {ten} đã đổi: {dau}')
        for r in dong:
            if len(r) < 7 or not can_lay(r[0]):
                continue
            try:
                d = int(r[1])
                o, hi, lo, c, v = (float(x or 0) for x in r[2:7])
            except ValueError:  # dòng hỏng của một mã thì bỏ dòng đó
                continue
            if c > 0 and 19900101 <= d <= ngay:
                if d not in cuoi_tuan:
                    cuoi_tuan[d] = la_cuoi_tuan(d)
                if not cuoi_tuan[d]:
                    ma.setdefault(r[0], {})[d] = [so(o), so(hi), so(lo), so(c), so(v)]
                elif d == THU_BAY:
                    bay[r[0]] = [o, hi, lo, c, so(v)]
    for t, r in bay.items():
        if t in ma and THU_SAU not in ma[t] and (moi := bu_thu_sau(ma[t], r)):
            ma[t][THU_SAU] = moi
    return {t: dict(zip('dohlcv', [sorted(m), *map(list, zip(*(m[d] for d in sorted(m))))])) for t, m in ma.items()}


cuoi_tuan = {}  # nhớ lại từng ngày cho nhanh


def la_cuoi_tuan(d):
    """Thứ Bảy, Chủ nhật và ngày không có thật: sàn không giao dịch nên dòng đó là ghi nhầm."""
    try:
        return datetime.date(d // 10000, d // 100 % 100, d % 100).weekday() > 4
    except ValueError:
        return True


def so(x):
    return int(x) if x == int(x) else x


# Các lần chia cổ phiếu mà file CafeF chưa trừ vào giá trước đó, theo thông báo của công ty và VSDC: ngày giao dịch không hưởng quyền,
# số cổ phiếu mới trên một cổ phiếu cũ. CafeF sửa rồi thì bảng này tự không còn tác dụng. Muốn thêm: ghi thêm một dòng.
CHIA = {
    ('GMD', 20261007): .5,   # cổ phiếu thưởng 2:1
    ('KDH', 20261007): .1,   # cổ tức cổ phiếu 100:10
    ('MSB', 20250908): .2,   # cổ tức cổ phiếu 100:20
    ('MWG', 20210830): .5,   # cổ tức cổ phiếu 2:1
}
# giảm thật, không phải lỗi: ngày đầu ở HOSE giá tham chiếu là bình quân 30 phiên trước đó ở UPCOM
GIAM_THAT = {('GEE', 20240815)}


def va_chia(t, cu, moi):
    """Chỉnh giá trước ngày chia theo bảng CHIA; chỗ khác mà file mới nhảy quá biên độ HOSE trong khi dữ liệu cũ không nhảy thì theo dữ liệu cũ."""
    vt, c = {d: i for i, d in enumerate(cu['d'])}, moi['c']
    for i in range(len(c) - 1, 0, -1):
        a, b = vt.get(moi['d'][i - 1]), vt.get(moi['d'][i])
        nhay, chia = c[i] / c[i - 1], CHIA.get((t, moi['d'][i]))
        k = 0
        if chia:  # còn nhảy gần đúng bằng phần chia thì mới chỉnh, để không trừ hai lần
            k = 1 / (1 + chia) if abs(math.log(nhay * (1 + chia))) < abs(math.log(nhay)) else 0
        elif a is not None and b is not None and abs(nhay - 1) > .105 and (t, moi['d'][i]) not in GIAM_THAT:
            buoc = cu['c'][b] / cu['c'][a]
            k = nhay / buoc if abs(buoc - 1) < .08 else 0
        if k:
            for x in 'ohlc':
                moi[x][:i] = [so(round(v * k, 4)) for v in moi[x][:i]]
            print(f"{t}: giá trước {moi['d'][i]} nhân {k:.4f} vì file mới chưa trừ phần chia cổ tức")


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


def dang_tren_trang():
    """Trang đang chạy có giá tới ngày nào: 0 nếu trang chưa có data/ma/, None nếu không xem được."""
    kho = os.environ.get('GITHUB_REPOSITORY', '').split('/')
    if len(kho) != 2:
        return None
    try:
        with urllib.request.urlopen(f'https://{kho[0]}.github.io/{kho[1]}/data/ma/danh-sach.json', timeout=60) as r:
            return json.load(r)['ngay']
    except urllib.error.HTTPError as e:
        return 0 if e.code == 404 else None
    except (OSError, ValueError, KeyError):
        return None


def tao_ma(zip_gia, gia_hose, moi, ngay):
    """Tạo data/ma/: mỗi mã một file và danh-sach.json. Làm trong thư mục tạm, xong hết mới thay."""
    tam = MA + '.tam'
    if os.path.isdir(os.path.join(KHO, '.git')):  # để git bỏ qua thư mục này, không lưu vào kho
        os.makedirs(os.path.join(KHO, '.git', 'info'), exist_ok=True)
        with open(os.path.join(KHO, '.git', 'info', 'exclude'), 'a') as f:
            f.write('\ndata/ma/\ndata/ma.tam/\n')
    shutil.rmtree(tam, ignore_errors=True)
    os.makedirs(tam)
    ds, dem, san_cu = {}, {}, {}
    for san, ten in (('UPCOM', '.UPCOM.'), ('HNX', '.HNX.'), ('HOSE', '.HSX.')):
        try:
            gia = gia_hose if san == 'HOSE' else doc(zip_gia, ten, la_ma, ngay)
        except Loi as e:
            print(f'Bỏ qua sàn {san}: {e}')
            continue
        for t, s in gia.items():
            # mã từng chuyển sàn nằm ở hai file: lấy file của sàn đang giao dịch, không nối, vì hai file có thể điều chỉnh giá khác nhau
            if t in ds and ds[t][1] > s['d'][-1]:
                san_cu[t] = [san, s['d'][-1]]
                continue
            if t in ds:
                san_cu[t] = ds[t]
            s = moi.get(t, s)  # các mã có sẵn trên trang: dùng đúng dữ liệu đã kiểm
            with open(os.path.join(tam, t + '.json'), 'w', encoding='utf-8') as f:
                json.dump(s, f, separators=(',', ':'))
            ds[t] = [san, s['d'][-1]]
    for san, _ in ds.values():
        dem[san] = dem.get(san, 0) + 1
    with open(os.path.join(tam, 'danh-sach.json'), 'w', encoding='utf-8') as f:
        # cu: mã từng ở sàn khác, sàn nào và tới ngày nào, để trang nói rõ vì sao giá bắt đầu muộn
        json.dump({'ngay': ngay, 'ma': {t: ds[t][0] for t in sorted(ds)}, 'cu': san_cu}, f, separators=(',', ':'))
    shutil.rmtree(MA, ignore_errors=True)
    os.rename(tam, MA)
    print(f'Đã tạo giá riêng cho {len(ds)} mã: ' + ', '.join(f'{k} {v}' for k, v in sorted(dem.items())))


def chay():
    cu = {}
    for ten in ('sample.json', 'top50.json'):
        with open(os.path.join(DATA, ten), encoding='utf-8') as f:
            cu[ten] = json.load(f)
    dang_co = cu['sample.json']['VNINDEX']['d'][-1]
    ngay, link_gia, link_cs = tim_file(tai(TRANG).decode('utf-8', 'replace'))
    # Chạy theo lịch: có phiên mới, hoặc trang đang chạy còn thiếu giá (lần đưa lên trước bị lỗi) thì mới làm.
    # Chạy khi sửa trang hoặc bấm tay: luôn tạo lại data/ma/ vì kho không lưu thư mục này.
    theo_lich = os.environ.get('GITHUB_EVENT_NAME') == 'schedule'
    trang = dang_tren_trang() if theo_lich else None
    thieu = trang is not None and trang < dang_co
    if ngay <= dang_co and theo_lich and not thieu:
        print(f'Chưa có phiên mới (đang có tới {dang_co}).')
        return
    can = {t for f in cu.values() for t in f}
    print(f'Đang lấy phiên {ngay}…')
    zip_gia = tai(link_gia)
    hose = doc(zip_gia, '.HSX.', la_ma, ngay)
    gia = {t: s for t, s in hose.items() if t in can}
    gia.update(doc(tai(link_cs), '.INDEX.', lambda t: t == 'VNINDEX', ngay))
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
            if t != 'VNINDEX' and t in gia:
                va_chia(t, s, gia[t])
            ly_do = kiem(s, gia.get(t))
            if ly_do:
                if t == 'VNINDEX':
                    raise Loi('VNINDEX: ' + ly_do)
                giu_cu.append(f'{t} ({ly_do})')
            moi[ten][t] = s if ly_do else gia[t]
            tong += 1
            du_ngay += moi[ten][t]['d'][-1] == ngay
    if giu_cu:
        print('Giữ dữ liệu cũ của: ' + '; '.join(giu_cu))
    if du_ngay < .9 * tong:
        raise Loi(f'Chỉ {du_ngay}/{tong} mã có giá phiên {ngay}, file của CafeF có thể chưa đủ.')
    co_san = {t: s for dl in moi.values() for t, s in dl.items() if t != 'VNINDEX'}
    tao_ma(zip_gia, hose, co_san, ngay)
    anh = os.path.join(KHO, 'chia-se.png')  # ảnh hiện khi chia sẻ link: để trong data/ thì mới được đưa lên trang
    if os.path.exists(anh):
        shutil.copyfile(anh, os.path.join(DATA, 'chia-se.png'))
    for tam, that in [ghi(ten, dl) for ten, dl in moi.items()]:
        os.replace(tam, that)
    if ngay <= dang_co and thieu:
        # không có phiên mới nên data không đổi; ghi file này để quy trình biết phải đưa trang lên lại
        with open(os.path.join(DATA, 'dua-lai.txt'), 'w', encoding='utf-8') as f:
            f.write(f'Đưa trang lên lại lúc {datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M} UTC\n')
    print(f'Xong: {du_ngay}/{tong} mã đã có giá tới phiên {ngay}.')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        chay()
    except Exception as e:  # lỗi gì cũng dừng trước khi ghi file
        sys.exit(f'KHÔNG CẬP NHẬT, dữ liệu cũ giữ nguyên. Lý do: {e}')
