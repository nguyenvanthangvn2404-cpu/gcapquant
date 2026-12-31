/* Đọc dữ liệu, làm sạch, mô phỏng danh mục. Dùng chung cho mọi robot. */
(function(g){
/* vừa đưa bản mới lên mà trình duyệt còn giữ index.html cũ thì tải lại một lần */
if(typeof document!=='undefined'&&!document.getElementById('caplab')){try{if(!sessionStorage.gqr){sessionStorage.gqr=1;location.reload()}}catch(e){}
  const m=document.getElementById('msg');if(m)m.textContent='Trang đang được cập nhật. Chờ vài phút rồi tải lại trang.'}
/* iPhone cũ chưa có hai hàm này */
if(!Object.hasOwn)Object.hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
if(!Array.prototype.at)Object.defineProperty(Array.prototype,'at',{value(i){return this[i<0?this.length+i:i]},configurable:true,writable:true});
/* Hai công tắc làm đổi kết quả */
const TIEN_VE=2; /* tiền bán về sau 2 phiên mới mua tiếp được. 0: dùng ngay trong phiên bán */
const GIOI_HAN=true; /* true: tính số cổ phiếu với khoảng cách cắt lỗ ít nhất 3%, mỗi mã tối đa 30% tài sản. false: không giới hạn */
const CACH_MIN=.03,MA_MAX=.3;
const DEFAULT_FIX='BSR, 2025-01-17, 0.61115, lọc râu';
const GAP=90; /* thiếu dữ liệu quá số ngày này thì chỉ dùng đoạn sau chỗ thiếu (mã cũ trùng tên, hoặc chuyển sàn) */
const num0=v=>typeof v==='number'?v:parseFloat(String(v).replace(/,/g,''));
/* mdy: file ghi tháng trước ngày sau. Ngày không có thật thì trả NaN, dòng đó bị bỏ */
function toDate(v,mdy){const n=readDate(v,mdy),t=new Date(toTime(n));return n>=19000101&&t.getUTCMonth()+1===((n/100|0)%100)&&t.getUTCDate()===n%100?n:NaN}
function readDate(v,mdy){
  if(v instanceof Date)return v.getFullYear()*10000+(v.getMonth()+1)*100+v.getDate();
  const s=String(v).trim();let m;
  if(/^\d{8}$/.test(s))return +s;
  if(m=s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))return m[1]*10000+m[2]*100+ +m[3];
  if(m=s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/))return mdy?m[3]*10000+m[1]*100+ +m[2]:m[3]*10000+m[2]*100+ +m[1];
  const n=+s;if(n>20000&&n<80000){const d=new Date(Date.UTC(1899,11,30)+n*864e5);return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate()}
  return NaN;
}
const KEYS={t:['ticker','ma','mã','symbol','mack','mã ck','mã cp','mã chứng khoán','mã cổ phiếu','code'],d:['dtyyyymmdd','date','ngay','ngày','time'],o:['open','mocua','mở cửa','giá mở cửa'],h:['high','cao','cao nhất','giá cao nhất'],l:['low','thap','thấp','thấp nhất','giá thấp nhất'],c:['close','dong','đóng cửa','giá đóng cửa'],v:['volume','kl','khối lượng']};
function headerMap(row){const n=row.map(x=>String(x??'').replace(/[<>\uFEFF"]/g,'').trim().toLowerCase()),m={};for(const k in KEYS)m[k]=n.findIndex(x=>KEYS[k].includes(x));
  const miss=['d','o','h','l','c'].filter(k=>m[k]<0);if(miss.length)throw new Error('Không thấy đủ cột Ngày, Mở cửa, Cao, Thấp, Đóng cửa ở dòng đầu tiên.');return m}
const MDY=/^\s*"?\d{1,2}[-\/](1[3-9]|2\d|3[01])[-\/]\d{4}/;
const PHAY=/^\s*"?-?\d+(\.\d{3})*,(\d{1,2}|\d{4,})"?\s*$/; /* 27,45 kiểu Việt Nam */
function addRows(rows,fallback,into,comma,mdy){
  let m=null,tries=0,err;const seen=new Map();
  if(Array.isArray(rows)){const any=f=>rows.some(r=>r&&r.some&&r.some(x=>typeof x==='string'&&f.test(x)));if(mdy===undefined)mdy=any(MDY);if(comma===undefined)comma=any(PHAY)}
  const num=v=>typeof v==='number'?v:comma?parseFloat(String(v).replace(/[".]/g,'').replace(',','.')):num0(v);
  for(const r of rows){
    if(!r||!r.length)continue;if(!m){try{m=headerMap(r)}catch(e){err=err||e;if(++tries>9)throw err}continue} /* trên dòng tên cột có thể có vài dòng tiêu đề */
    const t=String(m.t>=0?r[m.t]:fallback).replace(/"/g,'').trim().toUpperCase(),d=toDate(r[m.d],mdy),c=num(r[m.c]);
    if(!t||/[<>&"'`]/.test(t)||!d||!(c>0))continue; /* tên mã có ký tự lạ thì bỏ dòng đó */
    const k=t+d;if(seen.has(k)&&Math.abs(seen.get(k)/c-1)>.001)throw new Error(`File có hai giá khác nhau của ${t} ngày ${String(d).replace(/(\d{4})(\d\d)(\d\d)/,'$3/$2/$1')}. Kiểm tra cột mã, và mỗi phiên chỉ để một dòng.`);seen.set(k,c);
    (into[t]||(into[t]=new Map())).set(d,[num(r[m.o])||0,num(r[m.h])||c,num(r[m.l])||0,c,m.v>=0?num(r[m.v])||0:0]);
  }
  if(!m&&err)throw err;
}
/* cột ngăn bằng ; tab hoặc dấu phẩy, xét ở dòng đầu. File ngăn bằng ; hay tab mà có số kiểu 27,45 thì hiểu dấu phẩy là thập phân, dấu chấm là hàng nghìn */
const parseCSV=(text,fallback,into)=>{let p=0;const n=text.length,top=text.slice(0,(text+'\n').indexOf('\n')),sep=top.includes(';')?';':top.includes('\t')?'\t':',',comma=sep===','?/,\s*"\d+(\.\d{3})*,(\d{1,2}|\d{4,})"/.test(text):/[;\t]\s*"?\d+(\.\d{3})*,(\d{1,2}|\d{4,})"?\s*(;|\t|\r?\n|$)/.test(text),
  mdy=/(^|[,;\t\n])\s*"?\d{1,2}[-\/](1[3-9]|2\d|3[01])[-\/]\d{4}/.test(text),
  cut=line=>{if(!line.includes('"'))return line.split(sep);const a=[];let s='',q=false;for(const ch of line){if(ch==='"')q=!q;else if(ch===sep&&!q){a.push(s);s=''}else s+=ch}a.push(s);return a}; /* dấu ngăn nằm trong ngoặc kép không phải chỗ ngăn cột */
  addRows((function*(){while(p<n){let q=text.indexOf('\n',p);if(q<0)q=n;const line=text.slice(p,q).replace(/\r$/,'');p=q+1;if(line.trim())yield cut(line)}})(),fallback,into,comma,mdy)};
/* giá ghi bằng đồng (27450) thì đổi về nghìn đồng như file CafeF (27,45). Trả về true nếu đã đổi */
function toThousand(data){const a=Object.keys(data).filter(t=>t!=='VNINDEX').map(t=>data[t].c[data[t].c.length>>1]).sort((x,y)=>x-y);if(!(a[a.length>>1]>2000))return false;
  for(const t in data)if(t!=='VNINDEX')for(const k of['o','h','l','c'])data[t][k]=data[t][k].map(v=>v/1000);return true}
function pack(maps){const out={};for(const t in maps){const keys=[...maps[t].keys()].sort((a,b)=>a-b),s={d:keys,o:[],h:[],l:[],c:[],v:[]};for(const k of keys){const r=maps[t].get(k);s.o.push(r[0]);s.h.push(r[1]);s.l.push(r[2]);s.c.push(r[3]);s.v.push(r[4])}out[t]=s}return out}
function parseFix(text){return text.split('\n').map(x=>x.split(',').map(y=>y.trim())).filter(x=>x.length>=3).map(x=>({t:x[0].toUpperCase(),d:toDate(x[1]),drop:x[2].toLowerCase()==='bỏ',f:parseFloat(x[2]),wick:/râu/i.test(x[3]||'')})).filter(x=>x.d&&(x.drop||x.f>0))}
/* dòng sửa giá viết sai, để báo thay vì lặng lẽ bỏ qua */
const badFix=text=>text.split('\n').filter(x=>x.trim()&&!parseFix(x).length)
function applyFix(t,s,rules){
  let g=0;for(let i=1;i<s.d.length;i++)if(toTime(s.d[i])-toTime(s.d[i-1])>GAP*864e5)g=i;const cut=g>0; /* cut: có đoạn trống giá, chỉ dùng phần sau */
  if(g)s=Object.fromEntries(Object.entries(s).map(([a,v])=>[a,v.slice(g)]));
  for(const r of rules.filter(r=>r.t===t&&r.d)){
    if(r.drop){const k=s.d.findIndex(d=>d>=r.d),from=k<0?s.d.length:k;s=Object.fromEntries(Object.entries(s).map(([a,v])=>[a,v.slice(from)]));continue}
    /* hệ số lớn hơn biên độ một phiên: chỉ nhân khi giá còn nhảy ở ngày đó, để file đã chỉnh sẵn không bị chỉnh hai lần */
    const k=s.d.findIndex(d=>d>=r.d),m=k>0?Math.log(s.c[k]/s.c[k-1]):NaN,lf=Math.log(r.f);
    if(Math.abs(lf)>.15&&Math.abs(m-lf)>Math.abs(m))continue;
    s=Object.fromEntries(Object.entries(s).map(([a,v])=>[a,v.slice()]));
    for(let i=0;i<s.d.length&&s.d[i]<r.d;i++){
      for(const k of['o','h','l','c'])s[k][i]*=r.f;
      if(r.wick){const lo=Math.min(s.o[i],s.c[i]),hi=Math.max(s.o[i],s.c[i]);if(s.l[i]<lo*.95)s.l[i]=lo;if(s.h[i]>hi*1.05)s.h[i]=hi}
    }
  }
  return Object.assign(clean(s),{cut});
}
/* dọn giá mở cửa: nằm ngoài khoảng thấp nhất, cao nhất của phiên thì kéo về trong khoảng.
   Mở cửa bằng giá thấp nhất và thấp hơn hôm trước 8,5% đến 10,6%, tức đúng giá sàn HNX (hay gặp ở các mã sàn HNX cũ, nghi nguồn ghi sai) thì thay bằng giá đóng cửa và robot không mua ở phiên đó (bad) */
function clean(s){
  const o=s.o.slice(),bad=new Set();
  for(let i=0;i<o.length;i++){if(!(o[i]>0))continue;const lo=Math.min(s.l[i]>0?s.l[i]:s.c[i],s.c[i]),hi=Math.max(s.h[i],s.c[i]);o[i]=Math.min(hi,Math.max(lo,o[i]));
    if(i&&o[i]<=lo&&o[i]<s.c[i-1]*.915&&o[i]>s.c[i-1]*.894){o[i]=s.c[i];bad.add(i)}}
  return Object.assign({},s,{o,bad});
}
/* phiên tăng giảm vượt biên độ sàn (HOSE 7%, HNX 10%, UPCOM 15% tính trên giá bình quân hôm trước nên so với giá đóng cửa có thể tới khoảng 20%).
   Mã từng chuyển sàn: biến động lớn mà quanh đó 18 tháng có từ 3 lần cùng cỡ trở lên thì coi là đúng biên độ sàn cũ.
   Mã thiếu phiên so với lịch VNINDEX (cal) thì biên độ được cộng dồn theo số phiên thiếu. big: vượt biên độ quá 5 điểm phần trăm, đủ làm kết quả sai */
function jumps(t,s,start,san,cal){
  const lim0={HOSE:.07,HNX:.1,UPCOM:.2}[san]||.07,m=[],out=[];
  for(let i=1;i<s.d.length;i++){const x=s.c[i]/s.c[i-1]-1;if(Math.abs(x)>.076)m.push({i,x,a:Math.abs(x),t:toTime(s.d[i])})}
  const near=(p,lo,hi)=>m.filter(q=>q!==p&&q.a>lo&&q.a<=hi&&Math.abs(q.t-p.t)<550*864e5).length>=3;
  for(const p of m){if(s.d[p.i]<start)continue;
    let lim=lim0;if(lim<.1&&near(p,.076,.106))lim=.1;if(lim<.2&&near(p,.106,.2))lim=.2;
    if(p.t-toTime(s.d[p.i-1])>30*864e5)lim=Math.max(lim,.2); /* nghỉ giao dịch lâu, ngày trở lại biên độ 20% */
    else lim=Math.pow(1+lim,1+(cal||[]).filter(d=>d>s.d[p.i-1]&&d<s.d[p.i]).length)-1;
    if(p.a>lim+.006)out.push({t,d:s.d[p.i],x:p.x,big:p.a>lim+.05})}
  return out}
/* robot chỉ có generate (trả sẵn danh sách lệnh): đưa lệnh ra đúng ngày */
const fromList=robot=>function*(t,s,...a){const by={};for(const p of robot.generate(t,s,...a))(by[p.buy]||(by[p.buy]=[])).push(p);for(const d of s.d){for(const p of by[d]||[])yield p;yield}};
/* bots: mỗi mã một robot chạy từng phiên. Mỗi lần next() robot trả về một lệnh muốn mua (mô phỏng đáp lại true nếu mua được, false nếu phải bỏ), hoặc undefined khi xong phiên */
function simulate(series,bots,cfg){
  const set=new Set();for(const t in series)for(const d of series[t].d)if(d>=cfg.start)set.add(d);
  const end=Math.max(...set);for(const d of cfg.calendar||[])if(d>=cfg.start&&d<=end)set.add(d);
  const dates=[...set].sort((a,b)=>a-b),at={};
  for(const t in series){const s=series[t],px=new Array(dates.length);let j=0,last=NaN;dates.forEach((d,i)=>{while(j<s.d.length&&s.d[j]<=d){if(s.d[j]>=cfg.start)last=s.c[j];j++}px[i]=last});at[t]=px}
  const names=Object.keys(series),ptr={},hasVol={};for(const t of names)ptr[t]=0;
  let cash=cfg.capital,prev=cash,held=[],skip=0,full=0,tiny=0,thin=0,dry=0,heavy=0,expo=0,low=cash,most=0,wait=[]; /* wait: tiền bán chưa về; full: lệnh bỏ vì mã đã chạm trần; tiny: lệnh bỏ vì số tiền dành cho lệnh không đủ mua 100 cổ phiếu; thin: lệnh bị giảm vì giới hạn khối lượng, dry: lệnh bỏ vì giới hạn đó không đủ 100 cổ phiếu; heavy: lệnh lớn hơn nửa khối lượng bình quân 20 phiên */
  const delay=cfg.cashDelay??TIEN_VE,cap=cfg.limit??GIOI_HAN,slip=cfg.slip||0,volMax=cfg.volMax||Infinity,sum=(a,k)=>a.reduce((x,w)=>x+w[k],0);const done=[],eq=[],out=[];
  const pyr=!!cfg.pyramid; /* mục Một mã: vốn không giới hạn, mọi lệnh bằng đúng vốn nhập (lệnh đầu), không lãi kép */
  const solo=cfg.solo??Object.keys(series).length===1; /* 1 mã: dồn toàn bộ tiền đang có; từ 2 mã: chia theo rủi ro */
  const {fee,tax,risk}=cfg,mv=x=>Number.isNaN(x)?-9:x;
  dates.forEach((day,n)=>{
    wait=wait.filter(w=>w.n>n);
    /* robot xử lý phần bán của hôm nay rồi dừng ở lệnh mua đầu tiên (nếu có) */
    const want=[];for(const t of names){const D=series[t].d;let r;while(ptr[t]<D.length&&D[ptr[t]]<=day){r=bots[t].next().value;ptr[t]++}if(r)want.push(r)}
    for(const h of held.slice()){
      for(let s;(s=h.r.sales[h.si])&&s.d<=day;h.si++){
        const q=Math.min(h.q,s.f>=h.left-1e-9?h.q:Math.max(100,Math.floor(h.q0*s.f/100)*100));
        const got=q*s.px*(1-slip)*1000*(1-fee-tax);cash+=got;if(delay)wait.push({n:n+delay,got,cost:h.cost*q/h.q0});h.q-=q;h.left-=s.f;h.got+=got;
      }
      if(h.q<=0)held.splice(held.indexOf(h),1);
    }
    /* mua: mã tăng mạnh hơn trước; đáp lại robot rồi hỏi tiếp lệnh kế trong cùng phiên */
    while(want.length){
      let j=0;for(let i=1;i<want.length;i++)if(mv(want[i].mom)>mv(want[j].mom))j=i;
      const r=want[j],ok=take(r),more=bots[r.t].next(ok).value;if(!ok)skip++;more?want[j]=more:want.splice(j,1);
    }
    function take(r){
      /* không lãi kép, danh mục: 1R luôn bằng tỷ lệ rủi ro × vốn gốc kể cả khi đang lỗ; tổng tiền đang mua không vượt vốn gốc (lãi để riêng) và không vượt số tiền còn lại.
         Chạy 1 mã: mua tối đa bằng vốn gốc hoặc số tiền còn lại */
      const flatMode=cfg.compound===false,base=flatMode?cfg.capital:prev;
      const lot=r.e*(1+slip)*1000*(1+fee),most20=liquid(r),limit=q=>{if(volMax===Infinity||q<=most20*volMax)return q;const x=Math.floor(most20*volMax/100)*100;x>0?thin++:dry++;return x};
      if(pyr){const n0=Math.floor(cfg.capital/lot/100)*100;if(!n0){tiny++;return false}const n1=limit(n0);return n1>0&&buy(r,n1)}
      const free=cash-sum(wait,'got'),room=!flatMode?free:Math.min(free,solo?cfg.capital:cfg.capital-held.reduce((a,h)=>a+h.cost*h.q/h.q0,0)-sum(wait,'cost'));
      const rk=risk*(r.riskMul||1);let need=Math.min(base*rk/(gap(r)*1000),base/lot); /* số cần mua: theo rủi ro, nhưng không quá toàn bộ tài sản */
      if(!solo&&need<100){tiny++;return false}
      if(cap&&!solo){need=Math.min(need,(MA_MAX*base-held.reduce((a,h)=>h.r.t===r.t?a+h.q*r.e*1000:a,0))/lot);if(need<100){full++;return false}}
      const all=Math.max(0,room)/lot,want=solo?0:Math.floor(need/100)*100,q=Math.floor((solo?all:Math.min(need,all))/100)*100;
      if(solo&&q<=0&&base/lot<100)tiny++;
      return q>0&&q>=want&&(x=>x>0&&buy(r,x))(limit(q));
    }
    const hv=held.reduce((a,h)=>a+h.q*at[h.r.t][n]*1000,0);prev=cash+hv;eq.push(prev);out.push(hv);expo+=hv/prev;
  });
  for(const h of done){const last=at[h.r.t][dates.length-1];h.open=h.q>0;h.pnl=h.got+h.q*last*1000-h.cost;h.R=h.pnl/(h.q0*gap(h.r)*1000)}
  /* vốn cần chuẩn bị = vốn lệnh đầu + phần phải bù thêm lúc thiếu nhiều nhất; đường vốn và tỷ lệ lãi tính trên số này */
  if(pyr){const need=cfg.capital-Math.min(0,low);return{dates,eq:eq.map(v=>v+need-cfg.capital),trades:done,skip,full,tiny,thin,dry,heavy,need,most,expo:out.reduce((a,v,i)=>a+v/(eq[i]+need-cfg.capital),0)/dates.length}}
  return{dates,eq,trades:done,skip,full,tiny,thin,dry,heavy,expo:expo/dates.length};
  /* mức rủi ro trên một cổ phiếu; mức tối thiểu chỉ dùng khi chia vốn theo rủi ro */
  function gap(r){const g=r.e-r.stop;return cap&&!pyr&&!solo?Math.max(g,r.e*CACH_MIN):g}
  /* khối lượng bình quân 20 phiên trước ngày mua; file không có khối lượng thì coi như không giới hạn */
  function liquid(r){const v=series[r.t].v,i=r.i;if(!(i>0)||!v||!(hasVol[r.t]??(hasVol[r.t]=v.some(x=>x>0))))return Infinity;let a=0,k=0;for(let j=Math.max(0,i-20);j<i;j++){a+=v[j];k++}return a/k}
  function buy(r,q){const cost=q*r.e*(1+slip)*1000*(1+fee);cash-=cost;low=Math.min(low,cash-sum(wait,'got'));if(q>liquid(r)/2)heavy++;
    const h={r,q,q0:q,left:1,si:0,cost,got:0};held.push(h);done.push(h);most=Math.max(most,held.length);return true}
}
const toTime=d=>Date.UTC(d/10000|0,(d/100|0)%100-1,d%100),days=(a,b)=>(toTime(b)-toTime(a))/864e5;
/* cagr: lãi kép mỗi năm; avg: tổng lãi chia đều cho số năm; dd: mức sụt so với đỉnh; yr: lãi từng năm, tính trên tổng tài sản đầu năm đó. Robot, VNINDEX và mua giữ đều dùng chung cách này */
function stats(dates,v){let pk=v[0],dd=0,drop=0;const under=v.map(x=>{pk=Math.max(pk,x);const u=x/pk-1;dd=Math.min(dd,u);drop=Math.max(drop,pk-x);return u});
  const years=(toTime(dates[dates.length-1])-toTime(dates[0]))/864e5/365.25,yr=[];let base=v[0];
  dates.forEach((d,i)=>{const y=d/10000|0;if(i===dates.length-1||(dates[i+1]/10000|0)!==y){yr.push({y,r:v[i]/base-1});base=v[i]}});
  const end=v[v.length-1],total=end/v[0]-1;
  /* ba năm gần nhất: tính lùi đúng ba năm từ phiên cuối */
  const back=dates[dates.length-1]-30000,k=dates[0]<=back?dates.reduce((a,d,i)=>d<=back?i:a,0):-1;
  return{y3:k<0?null:{r:end/v[k]-1,from:dates[k]},cagr:years>0?Math.pow(Math.max(0,end/v[0]),1/years)-1:0,avg:years>0?total/years:0,years,total,dd,drop,under,yr}}
/* mua và giữ: chia đều vốn cho các mã, mỗi mã mua ở phiên đầu tiên có giá rồi giữ đến cuối, có tính phí mua */
function hold(series,dates,cap,start,fee){
  const names=Object.keys(series),part=cap/names.length,v=dates.map(()=>0);
  for(const t of names){const s=series[t];let j=0,last=0,base=0;dates.forEach((d,i)=>{while(j<s.d.length&&s.d[j]<=d){if(s.d[j]>=start){last=s.c[j];base=base||last}j++}v[i]+=base?part*last/base/(1+fee):part})}
  return v}
function run(data,tickers,robot,cfg){
  const rules=parseFix(cfg.fix||''),series={},missing=[],warn=[],short=[],min=robot.min||150,ix=data.VNINDEX;
  for(const t of[...tickers].sort()){if(!data[t]){missing.push(t);continue}const s=applyFix(t,data[t],rules);if(s.d.length<min)short.push(t);else{series[t]=s;warn.push(...jumps(t,s,cfg.start,cfg.san&&cfg.san[t],ix&&ix.d))}}
  /* chạy một mã: mã lên sàn sau ngày bắt đầu thì robot, VNINDEX và mua giữ đều tính từ phiên đầu tiên của mã */
  const begin=cfg.start;if(cfg.pyramid||cfg.solo)cfg=Object.assign({},cfg,{start:Math.max(begin,...Object.values(series).map(s=>s.d.find(d=>d>=begin)||begin))});
  if(!Object.keys(series).length)throw new Error(`Không có mã nào đủ dữ liệu (cần ít nhất ${min} phiên).`);
  const bots={};for(const t in series)bots[t]=(robot.walk||fromList(robot))(t,series[t],cfg.start,cfg.params,{stack:cfg.compound===false||!!cfg.pyramid});
  const res=simulate(series,bots,Object.assign({calendar:data.VNINDEX&&data.VNINDEX.d},cfg));if(!res.dates.length)throw new Error('Không có phiên giao dịch nào sau ngày bắt đầu.');
  /* VNINDEX chỉ phủ một phần thời gian (file riêng thiếu) thì không so, vì lãi mỗi năm sẽ sai */
  let bench=null;const ixShort=ix&&(days(res.dates[0],ix.d[0])>10||days(ix.d[ix.d.length-1],res.dates[res.dates.length-1])>10)?[ix.d[0],ix.d[ix.d.length-1]]:null;
  if(ix&&!ixShort){let j=0,last=NaN;const b=res.dates.map(d=>{while(j<ix.d.length&&ix.d[j]<=d)last=ix.c[j++];return last});const f=b.find(x=>!Number.isNaN(x));if(f)bench=b.map(x=>(Number.isNaN(x)?f:x)/f*(res.need||cfg.capital))}
  const late=Object.keys(series).filter(t=>days(begin,series[t].d[0])>31).map(t=>({t,d:series[t].d[0],cut:series[t].cut}));
  /* phiên thiếu so với lịch VNINDEX (lúc mã đang có giá), phiên có giá mở cửa đáng ngờ, và mã có giá nhảy bất thường đúng lúc đang giữ */
  const lack=[],fake=[],solo=cfg.solo??Object.keys(series).length===1;
  for(const t in series){const s=series[t],has=new Set(s.d),z=ix?ix.d.filter(d=>d>=cfg.start&&d>s.d[0]&&d<s.d[s.d.length-1]&&!has.has(d)):[];if(z.length)lack.push({t,n:z.length,d:z[z.length-1]});
    const f=[...s.bad].filter(i=>s.d[i]>=cfg.start).length;if(f)fake.push({t,n:f})}
  const doubt=warn.filter(w=>w.big&&(solo||res.trades.some(h=>h.r.t===w.t&&h.r.buy<w.d&&(h.open||h.r.sales[h.r.sales.length-1].d>=w.d))));
  return Object.assign(res,{series,late,ixShort,missing,short,min,warn,lack,fake,doubt,bench,hold:hold(series,res.dates,res.need||cfg.capital,cfg.start,cfg.fee),s:stats(res.dates,res.eq),sb:bench&&stats(res.dates,bench)});
}
function merge(a,b){const out=Object.assign({},a);for(const t in b){if(!out[t]){out[t]=b[t];continue}const m={[t]:new Map()};for(const s of[out[t],b[t]])s.d.forEach((d,i)=>m[t].set(d,[s.o[i],s.h[i],s.l[i],s.c[i],s.v[i]]));out[t]=pack(m)[t]}return out}
/* Mua gom định kỳ: phiên đầu mỗi tuần/tháng góp một số tiền cố định, mua lô lẻ ở giá mở cửa, vốn không giới hạn */
function dca(data,tickers,cfg){
  const rules=parseFix(cfg.fix||''),series={},missing=[];
  for(const t of tickers){if(data[t])series[t]=applyFix(t,data[t],rules);else missing.push(t)}
  const names=Object.keys(series);if(!names.length)throw new Error('Không có dữ liệu cho mã bạn chọn.');
  const idx={};let end=0;const set=new Set();const from=t=>(cfg.starts&&cfg.starts[t])||cfg.start,first0=Math.min(...names.map(from));
  const until=t=>(cfg.ends&&cfg.ends[t])||cfg.end||Infinity,cut=cfg.hold?Infinity:Math.max(...names.map(until));
  for(const t of names){const s=series[t];idx[t]=new Map(s.d.map((d,i)=>[d,i]));for(const d of s.d)if(d>=from(t)&&d<=cut){set.add(d);end=Math.max(end,d)}}
  const ix=data.VNINDEX,ixi=ix&&new Map(ix.d.map((d,i)=>[d,i]));if(ix)for(const d of ix.d)if(d>=first0&&d<=end)set.add(d);
  const dates=[...set].sort((a,b)=>a-b);if(!dates.length)throw new Error('Không có phiên giao dịch nào sau ngày bắt đầu.');
  const key=d=>cfg.freq==='month'?Math.floor(d/100):Math.floor((toTime(d)/864e5+3)/7);
  const pos=Object.fromEntries(names.map(t=>[t,{q:0,cash:0,paid:0,n:0,last:NaN,first:0,done:null,times:0,buyEnd:0}]));
  let paid=0,times=0,done=null,units=0,ixLast=NaN,lost=false; /* lost: có lần góp trước khi VNINDEX có giá, khi đó không so được */const flows=[],value=[],invested=[],bench=[];
  for(const d of dates){
    const open=names.filter(t=>idx[t].has(d));
    if(ix&&ixi.has(d))ixLast=ix.c[ixi.get(d)];
    {
      for(const t of open){const amt=(cfg.amounts&&cfg.amounts[t])||cfg.amount;if(d<from(t)||d>until(t)||pos[t].done===key(d))continue;pos[t].done=key(d);pos[t].times++;if(done!==key(d)){done=key(d);times++}
        paid+=amt;flows.push({d,a:amt});const p=pos[t],s=series[t],i=idx[t].get(d),px=(s.o[i]>0?s.o[i]:s.c[i])*1000*(1+cfg.fee),share=amt;
        p.cash+=share;p.paid+=share;if(ix&&ixi.has(d)){const j=ixi.get(d);units+=share/(ix.o[j]>0?ix.o[j]:ix.c[j])}else if(ixLast>0)units+=share/ixLast;else lost=true;const q=Math.floor(p.cash/px);if(q>0){p.q+=q;p.cash-=q*px;p.n++;p.buyEnd=d;if(!p.first)p.first=d}}
    }
    let v=0;for(const t of names){const p=pos[t];if(idx[t].has(d)){p.last=series[t].c[idx[t].get(d)];p.lastDay=d}v+=p.cash+(p.q?p.q*p.last*1000:0)}
    value.push(v);invested.push(paid);bench.push(ix?units*ixLast:NaN);
  }
  const T=toTime(dates[dates.length-1]),xirr=fin=>{if(!(fin>0))return NaN;let lo=-.99,hi=100;for(let k=0;k<100;k++){const r=(lo+hi)/2,f=flows.reduce((x,c)=>x+c.a*Math.pow(1+r,(T-toTime(c.d))/31557600000),0);f>fin?hi=r:lo=r}return(lo+hi)/2};
  let worst={r:0,money:0,d:dates[0],most:0,mostD:dates[0]};value.forEach((v,i)=>{if(!invested[i])return;const r=v/invested[i]-1;if(v-invested[i]<worst.most){worst.most=v-invested[i];worst.mostD=dates[i]}if(r<worst.r)Object.assign(worst,{r,money:v-invested[i],d:dates[i]})});
  const fin=value[value.length-1],finB=bench[bench.length-1],hasB=ix&&units>0&&!lost&&days(ix.d[ix.d.length-1],dates[dates.length-1])<=10;
  return{dates,value,invested,bench:hasB?bench:null,paid,times,final:fin,rate:xirr(fin),benchFinal:hasB?finB:null,benchRate:hasB?xirr(finB):null,worst,missing,pos,names}
}
/* mô tả hai công tắc ở đầu file */
const NOTES=[TIEN_VE?`Tiền bán về sau ${TIEN_VE} phiên mới được dùng để mua lệnh khác.`:'Tiền bán được dùng để mua lệnh khác ngay trong phiên.',
  ...(GIOI_HAN?[`Danh mục: số cổ phiếu tính theo khoảng cách từ giá mua tới giá cắt lỗ, tối thiểu ${CACH_MIN*100}%. Giá cắt lỗ không đổi. Mỗi mã chiếm tối đa ${MA_MAX*100}% tài sản.`]:[]),'Tiền chưa mua cổ phiếu tính là không có lãi.','Không mua ở phiên có giá mở cửa nghi ghi sai. Giá đã chỉnh theo cổ tức.'];
g.Core={V:'3112d',days,badFix,toThousand,NOTES,MA_MAX:GIOI_HAN?MA_MAX:1,stats,DEFAULT_FIX,parseCSV,addRows,pack,merge,run,dca};
})(typeof window!=='undefined'?window:globalThis);
