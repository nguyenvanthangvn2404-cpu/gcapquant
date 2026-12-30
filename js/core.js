/* Đọc dữ liệu, làm sạch, mô phỏng danh mục. Dùng chung cho mọi robot. */
(function(g){
const DEFAULT_FIX='BSR, 2025-01-17, 0.61115, lọc râu';
const GAP=90; /* thiếu dữ liệu quá số ngày này thì chỉ dùng đoạn sau chỗ thiếu (mã cũ trùng tên, hoặc chuyển sàn) */
const num0=v=>typeof v==='number'?v:parseFloat(String(v).replace(/,/g,''));
function toDate(v){
  if(v instanceof Date)return v.getFullYear()*10000+(v.getMonth()+1)*100+v.getDate();
  const s=String(v).trim();let m;
  if(/^\d{8}$/.test(s))return +s;
  if(m=s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))return m[1]*10000+m[2]*100+ +m[3];
  if(m=s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/))return m[3]*10000+m[2]*100+ +m[1];
  const n=+s;if(n>20000&&n<80000){const d=new Date(Date.UTC(1899,11,30)+n*864e5);return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate()}
  return NaN;
}
const KEYS={t:['ticker','ma','mã','symbol','mack','mã ck'],d:['dtyyyymmdd','date','ngay','ngày','time'],o:['open','mocua','mở cửa','giá mở cửa'],h:['high','cao','cao nhất','giá cao nhất'],l:['low','thap','thấp','thấp nhất','giá thấp nhất'],c:['close','dong','đóng cửa','giá đóng cửa'],v:['volume','kl','khối lượng']};
function headerMap(row){const n=row.map(x=>String(x??'').replace(/[<>\uFEFF"]/g,'').trim().toLowerCase()),m={};for(const k in KEYS)m[k]=n.findIndex(x=>KEYS[k].includes(x));
  const miss=['d','o','h','l','c'].filter(k=>m[k]<0);if(miss.length)throw new Error('Không thấy đủ cột Ngày, Mở cửa, Cao, Thấp, Đóng cửa ở dòng đầu tiên.');return m}
function addRows(rows,fallback,into,comma){
  let m=null;const num=comma?v=>parseFloat(String(v).replace(/[".]/g,'').replace(',','.')):num0;
  for(const r of rows){
    if(!r||!r.length)continue;if(!m){m=headerMap(r);continue}
    const t=String(m.t>=0?r[m.t]:fallback).replace(/"/g,'').trim().toUpperCase(),d=toDate(r[m.d]),c=num(r[m.c]);
    if(!t||!d||!(c>0))continue;
    (into[t]||(into[t]=new Map())).set(d,[num(r[m.o])||0,num(r[m.h])||c,num(r[m.l])||0,c,m.v>=0?num(r[m.v])||0:0]);
  }
}
/* cột ngăn bằng ; hoặc dấu phẩy, xét ở dòng đầu. File ngăn bằng ; mà có số kiểu 27,45 thì hiểu dấu phẩy là thập phân, dấu chấm là hàng nghìn */
const parseCSV=(text,fallback,into)=>{let p=0;const n=text.length,sep=text.slice(0,(text+'\n').indexOf('\n')).includes(';')?';':',',comma=sep===';'&&/;\s*"?\d+(\.\d{3})*,(\d{1,2}|\d{4,})"?\s*(;|\r?\n|$)/.test(text);
  addRows((function*(){while(p<n){let q=text.indexOf('\n',p);if(q<0)q=n;const line=text.slice(p,q).replace(/\r$/,'');p=q+1;if(line)yield line.split(sep)}})(),fallback,into,comma)};
function pack(maps){const out={};for(const t in maps){const keys=[...maps[t].keys()].sort((a,b)=>a-b),s={d:keys,o:[],h:[],l:[],c:[],v:[]};for(const k of keys){const r=maps[t].get(k);s.o.push(r[0]);s.h.push(r[1]);s.l.push(r[2]);s.c.push(r[3]);s.v.push(r[4])}out[t]=s}return out}
function parseFix(text){return text.split('\n').map(x=>x.split(',').map(y=>y.trim())).filter(x=>x.length>=3).map(x=>({t:x[0].toUpperCase(),d:toDate(x[1]),drop:x[2].toLowerCase()==='bỏ',f:parseFloat(x[2])||1,wick:/râu/i.test(x[3]||'')}))}
function applyFix(t,s,rules){
  let g=0;for(let i=1;i<s.d.length;i++)if(toTime(s.d[i])-toTime(s.d[i-1])>GAP*864e5)g=i;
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
  return s;
}
function jumps(t,s,start){const out=[];for(let i=1;i<s.d.length;i++)if(s.d[i]>=start&&Math.abs(s.c[i]/s.c[i-1]-1)>.16)out.push({t,d:s.d[i],x:s.c[i]/s.c[i-1]-1});return out}
/* robot chỉ có generate (trả sẵn danh sách lệnh): đưa lệnh ra đúng ngày */
const fromList=robot=>function*(t,s,...a){const by={};for(const p of robot.generate(t,s,...a))(by[p.buy]||(by[p.buy]=[])).push(p);for(const d of s.d){for(const p of by[d]||[])yield p;yield}};
/* bots: mỗi mã một robot chạy từng phiên. Mỗi lần next() robot trả về một lệnh muốn mua (mô phỏng đáp lại true nếu mua được, false nếu phải bỏ), hoặc undefined khi xong phiên */
function simulate(series,bots,cfg){
  const set=new Set();for(const t in series)for(const d of series[t].d)if(d>=cfg.start)set.add(d);
  const end=Math.max(...set);for(const d of cfg.calendar||[])if(d>=cfg.start&&d<=end)set.add(d);
  const dates=[...set].sort((a,b)=>a-b),at={};
  for(const t in series){const s=series[t],px=new Array(dates.length);let j=0,last=NaN;dates.forEach((d,i)=>{while(j<s.d.length&&s.d[j]<=d){if(s.d[j]>=cfg.start)last=s.c[j];j++}px[i]=last});at[t]=px}
  const names=Object.keys(series),ptr={};for(const t of names)ptr[t]=0;
  let cash=cfg.capital,prev=cash,held=[],skip=0,expo=0,low=cash,most=0;const done=[],eq=[],out=[];
  const pyr=!!cfg.pyramid; /* mục Một mã: vốn không giới hạn, mọi lệnh bằng đúng vốn nhập (lệnh đầu), không lãi kép */
  const solo=cfg.solo??Object.keys(series).length===1; /* 1 mã: dồn toàn bộ tiền đang có; từ 2 mã: chia theo rủi ro */
  const {fee,tax,risk}=cfg,mv=x=>Number.isNaN(x)?-9:x;
  dates.forEach((day,n)=>{
    /* robot xử lý phần bán của hôm nay rồi dừng ở lệnh mua đầu tiên (nếu có) */
    const want=[];for(const t of names){const D=series[t].d;let r;while(ptr[t]<D.length&&D[ptr[t]]<=day){r=bots[t].next().value;ptr[t]++}if(r)want.push(r)}
    for(const h of held.slice()){
      for(let s;(s=h.r.sales[h.si])&&s.d<=day;h.si++){
        const q=Math.min(h.q,s.f>=h.left-1e-9?h.q:Math.max(100,Math.floor(h.q0*s.f/100)*100));
        const got=q*s.px*1000*(1-fee-tax);cash+=got;h.q-=q;h.left-=s.f;h.got+=got;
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
      if(pyr){const n1=Math.floor(cfg.capital/(r.e*1000*(1+fee))/100)*100;return n1>0&&buy(r,n1)}
      const room=!flatMode?cash:Math.min(cash,solo?cfg.capital:cfg.capital-held.reduce((a,h)=>a+h.cost*h.q/h.q0,0));
      const rk=risk*(r.riskMul||1),lot=r.e*1000*(1+fee),need=Math.min(base*rk/((r.e-r.stop)*1000),base/lot); /* số cần mua: theo rủi ro, nhưng không quá toàn bộ tài sản */
      const all=Math.max(0,room)/lot,want=solo?0:Math.floor(need/100)*100,q=Math.floor((solo?all:Math.min(need,all))/100)*100;
      return q>0&&q>=want&&buy(r,q);
    }
    const hv=held.reduce((a,h)=>a+h.q*at[h.r.t][n]*1000,0);prev=cash+hv;eq.push(prev);out.push(hv);expo+=hv/prev;
  });
  for(const h of done){const last=at[h.r.t][dates.length-1];h.open=h.q>0;h.pnl=h.got+h.q*last*1000*(1-fee-tax)-h.cost;h.R=h.pnl/(h.q0*(h.r.e-h.r.stop)*1000)}
  /* vốn cần chuẩn bị = vốn lệnh đầu + phần phải bù thêm lúc thiếu nhiều nhất; đường vốn và tỷ lệ lãi tính trên số này */
  if(pyr){const need=cfg.capital-Math.min(0,low);return{dates,eq:eq.map(v=>v+need-cfg.capital),trades:done,skip,need,most,expo:out.reduce((a,v,i)=>a+v/(eq[i]+need-cfg.capital),0)/dates.length}}
  return{dates,eq,trades:done,skip,expo:expo/dates.length};
  function buy(r,q){const cost=q*r.e*1000*(1+fee);cash-=cost;low=Math.min(low,cash);
    const h={r,q,q0:q,left:1,si:0,cost,got:0};held.push(h);done.push(h);most=Math.max(most,held.length);return true}
}
const toTime=d=>Date.UTC(d/10000|0,(d/100|0)%100-1,d%100);
/* vốn cố định: đầu mỗi năm đưa về đúng vốn ban đầu, lãi lỗ cộng dồn (dùng cho VNINDEX và mua-giữ khi chọn không lãi kép) */
function flat(dates,v,cap){let done=0,base=v[0],prev=v[0];return v.map((x,i)=>{if(i&&(dates[i]/10000|0)!==(dates[i-1]/10000|0)){done+=cap*(prev/base-1);base=prev}prev=x;return cap+done+cap*(x/base-1)})}
/* có fixed: lãi từng năm tính trên vốn cố định này, "cagr" là lãi bình quân đơn mỗi năm; mức sụt luôn tính trên tổng tài sản lúc cao nhất */
function stats(dates,v,fixed){let pk=v[0],dd=0;const under=v.map(x=>{pk=Math.max(pk,x);const u=x/pk-1;dd=Math.min(dd,u);return u});
  const years=(toTime(dates[dates.length-1])-toTime(dates[0]))/864e5/365.25,yr=[];let base=v[0];
  dates.forEach((d,i)=>{const y=d/10000|0;if(i===dates.length-1||(dates[i+1]/10000|0)!==y){yr.push({y,r:fixed?(v[i]-base)/fixed:v[i]/base-1});base=v[i]}});
  const total=fixed?(v[v.length-1]-v[0])/fixed:v[v.length-1]/v[0]-1;
  return{cagr:years>0?(fixed?total/years:Math.pow(v[v.length-1]/v[0],1/years)-1):0,total,dd,under,yr}}
function run(data,tickers,robot,cfg){
  const rules=parseFix(cfg.fix||''),series={},missing=[],warn=[],short=[],min=robot.min||150;
  for(const t of[...tickers].sort()){if(!data[t]){missing.push(t);continue}const s=applyFix(t,data[t],rules);if(s.d.length<min)short.push(t);else{series[t]=s;warn.push(...jumps(t,s,cfg.start))}}
  if(!Object.keys(series).length)throw new Error(`Không có mã nào đủ dữ liệu (cần ít nhất ${min} phiên).`);
  const bots={};for(const t in series)bots[t]=(robot.walk||fromList(robot))(t,series[t],cfg.start,cfg.params,{stack:cfg.compound===false||!!cfg.pyramid});
  const res=simulate(series,bots,Object.assign({calendar:data.VNINDEX&&data.VNINDEX.d},cfg));if(!res.dates.length)throw new Error('Không có phiên giao dịch nào sau ngày bắt đầu.');
  let bench=null;const ix=data.VNINDEX;
  if(ix){let j=0,last=NaN;const b=res.dates.map(d=>{while(j<ix.d.length&&ix.d[j]<=d)last=ix.c[j++];return last});const f=b.find(x=>!Number.isNaN(x));if(f)bench=b.map(x=>(Number.isNaN(x)?f:x)/f*(res.need||cfg.capital))}
  const late=Object.keys(series).filter(t=>series[t].d[0]>cfg.start+100).map(t=>({t,d:series[t].d[0]}));
  const fixed=cfg.compound===false?res.need||cfg.capital:0;if(fixed&&bench)bench=flat(res.dates,bench,fixed);
  return Object.assign(res,{series,late,missing,short,min,warn,bench,s:stats(res.dates,res.eq,fixed),sb:bench&&stats(res.dates,bench,fixed)});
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
  let paid=0,times=0,done=null,units=0,ixLast=NaN;const flows=[],value=[],invested=[],bench=[];
  for(const d of dates){
    const open=names.filter(t=>idx[t].has(d));
    if(ix&&ixi.has(d))ixLast=ix.c[ixi.get(d)];
    {
      for(const t of open){const amt=(cfg.amounts&&cfg.amounts[t])||cfg.amount;if(d<from(t)||d>until(t)||pos[t].done===key(d))continue;pos[t].done=key(d);pos[t].times++;if(done!==key(d)){done=key(d);times++}
        paid+=amt;flows.push({d,a:amt});const p=pos[t],s=series[t],i=idx[t].get(d),px=(s.o[i]>0?s.o[i]:s.c[i])*1000*(1+cfg.fee),share=amt;
        p.cash+=share;p.paid+=share;if(ix&&ixi.has(d)){const j=ixi.get(d);units+=share/(ix.o[j]>0?ix.o[j]:ix.c[j])}const q=Math.floor(p.cash/px);if(q>0){p.q+=q;p.cash-=q*px;p.n++;p.buyEnd=d;if(!p.first)p.first=d}}
    }
    let v=0;for(const t of names){const p=pos[t];if(idx[t].has(d))p.last=series[t].c[idx[t].get(d)];v+=p.cash+(p.q?p.q*p.last*1000:0)}
    value.push(v);invested.push(paid);bench.push(ix?units*ixLast:NaN);
  }
  const T=toTime(dates[dates.length-1]),xirr=fin=>{if(!(fin>0))return NaN;let lo=-.99,hi=3;for(let k=0;k<100;k++){const r=(lo+hi)/2,f=flows.reduce((x,c)=>x+c.a*Math.pow(1+r,(T-toTime(c.d))/31557600000),0);f>fin?hi=r:lo=r}return(lo+hi)/2};
  let worst={r:0,money:0,d:dates[0]};value.forEach((v,i)=>{if(!invested[i])return;const r=v/invested[i]-1;if(r<worst.r)worst={r,money:v-invested[i],d:dates[i]}});
  const fin=value[value.length-1],finB=bench[bench.length-1],hasB=ix&&units>0;
  return{dates,value,invested,bench:hasB?bench:null,paid,times,final:fin,rate:xirr(fin),benchFinal:hasB?finB:null,benchRate:hasB?xirr(finB):null,worst,missing,pos,names}
}
g.Core={flat,stats,DEFAULT_FIX,parseCSV,addRows,pack,merge,run,dca};
})(typeof window!=='undefined'?window:globalThis);
