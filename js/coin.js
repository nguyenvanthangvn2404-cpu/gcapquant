/* Tab Coin: đọc giá trong data/coin/, chạy bộ quy tắc trong robots/coin-ema.js rồi vẽ kết quả. Không đụng tới phần cổ phiếu. */
window.COIN=(function(){
const $=id=>document.getElementById(id),C=window.Coin;
if(!$('v-coin')||!C)return{open(){}};
const DAY=86400,H=3600,DEF={ccap:'10000',cstart:'2016-01-01',crisk:'1.5',ccomp:'0',cfee:'0.05',cslip:'0.05'};
const cl='01'; /* trang chỉ dùng bộ EMA 34, 89, 200 */
const RK=k=>String(C.RUI_RO[k]); /* rủi ro mặc định khác nhau giữa hai khung */
let tf='1d',res=null,runNo=0,busy=false;
/* ---- chữ và số ---- */
const vn=(v,n=0,s)=>(Math.abs(v)*10**n<.5&&(v=0),s&&v>0?'+':'')+v.toLocaleString('vi-VN',{minimumFractionDigits:n,maximumFractionDigits:n});
const pc=(v,n=1,s)=>vn(v*100,n,s)+'%',cls=v=>v>=0?'up':'down';
const usd=(v,s)=>Math.abs(v)>=1e9?vn(v/1e9,2,s)+' tỷ USD':Math.abs(v)>=1e6?vn(v/1e6,2,s)+' triệu USD':vn(v,Math.abs(v)<100?2:0,s)+' USD';
const p2=x=>String(x).padStart(2,'0'),day=t=>{const d=new Date(t*1e3);return`${p2(d.getUTCDate())}/${p2(d.getUTCMonth()+1)}/${d.getUTCFullYear()}`};
const when=t=>day(t)+(res&&res.tf==='1h'?` ${p2(new Date(t*1e3).getUTCHours())}:00`:''),num=v=>String(v).replace('.',',');
const NAME=C.NAME,side=q=>q.d>0?'Long':'Short';

/* ---- giá ---- */
/* file ghi chênh lệch so với nến trước, tính bằng cent, để nhẹ; các nến nối nhau liên tục nên chỉ cần giờ của nến đầu */
function unpack(x){const n=x.c.length,s={t:new Array(n),o:new Array(n),h:new Array(n),l:new Array(n),c:new Array(n)};let p=0;
  if(![x.o,x.h,x.l].every(a=>a.length===n)||!(x.t0%x.step===0))throw new Error('File giá coin bị hỏng.');
  for(let i=0;i<n;i++){const o=p+x.o[i],c=o+x.c[i];s.t[i]=x.t0+i*x.step;s.o[i]=o/100;s.c[i]=c/100;s.h[i]=(Math.max(o,c)+x.h[i])/100;s.l[i]=(Math.min(o,c)-x.l[i])/100;p=c}return s}
const get=async(u,ms)=>{const a=window.AbortController?new AbortController():null,k=a&&ms?setTimeout(()=>a.abort(),ms):0;try{const r=await fetch(u,{cache:'no-cache',signal:a?a.signal:undefined});if(!r.ok)throw new Error();return unpack(await r.json())}finally{clearTimeout(k)}};
/* giá mới nằm trong kho GitHub, cập nhật mỗi ngày; bản đi kèm trang chỉ mới lại khi trang được đưa lên. Lấy bản nào có nhiều nến hơn */
const raw=(()=>{const m=location.hostname.match(/^([\w-]+)\.github\.io$/),k=location.pathname.split('/')[1];return m&&/^[\w.-]+$/.test(k||'')?`https://raw.githubusercontent.com/${m[1]}/${k}/main/data/coin/btc-moi.json`:''})();
const jobs={},once=(k,f)=>jobs[k]=jobs[k]||f().catch(e=>{delete jobs[k];throw e});
const newest=()=>once('moi',async()=>{const a=await Promise.all([get('data/coin/btc-moi.json').catch(()=>null),raw?get(raw,8000).catch(()=>null):null]),ok=a.filter(s=>s&&s.t[0]===MOI);return ok.length?ok.reduce((x,y)=>y.t.length>x.t.length?y:x):null});
const MOI=1798675200; /* giờ đầu của btc-moi.json: 31/12/2026 0:00 UTC, nối ngay sau hai file cũ */
const KEYS=['t','o','h','l','c'],join=(a,b)=>b&&b.t.length?Object.fromEntries(KEYS.map(k=>[k,a[k].concat(b[k])])):a;
/* gộp nến giờ thành nến ngày, chỉ lấy ngày đủ 24 giờ */
function days(s){const o={t:[],o:[],h:[],l:[],c:[]};if(s)for(let i=0;i+24<=s.t.length;i+=24){o.t.push(s.t[i]);o.o.push(s.o[i]);o.h.push(Math.max(...s.h.slice(i,i+24)));o.l.push(Math.min(...s.l.slice(i,i+24)));o.c.push(s.c[i+23])}return o}
const old=k=>once(k,async()=>{const s=await get(`data/coin/btc-${k}.json`);if(s.t[s.t.length-1]+(k==='1d'?DAY:H)!==MOI)throw new Error('File giá coin không khớp nhau.');return s});
const bars=k=>once('k'+k,async()=>{const[a,b]=await Promise.all([old(k),newest()]);if(!b)setTimeout(()=>{delete jobs['k1d'];delete jobs['k1h']},0);return join(a,k==='1d'?days(b):b)}); /* thiếu file mới thì lần chạy sau tải lại */

/* ---- tính ---- */
function stats(s,at,eq,cap){let pk=cap,dd=0;const under=eq.map(v=>{pk=Math.max(pk,v);const u=v/pk-1;dd=Math.min(dd,u);return u}),years=(s.t[at[at.length-1]]-s.t[at[0]])/DAY/365.25,end=eq[eq.length-1],yr=[];
  let base=cap;const Y=i=>new Date(s.t[at[i]]*1e3).getUTCFullYear();for(let i=0;i<eq.length;i++)if(i===eq.length-1||Y(i+1)!==Y(i)){yr.push({y:Y(i),r:eq[i]/base-1});base=eq[i]}
  const d=new Date(s.t[at[at.length-1]]*1e3);d.setUTCFullYear(d.getUTCFullYear()-3);const back=d/1e3;let k=-1;if(s.t[at[0]]<=back){let lo=0,hi=at.length-1;while(lo<hi){const m=(lo+hi+1)>>1;s.t[at[m]]<=back?lo=m:hi=m-1}k=lo}
  return{dd,under,years,end,total:end/cap-1,cagr:years>0?Math.pow(Math.max(0,end/cap),1/years)-1:0,yr,y3:k<0?null:{r:end/eq[k]-1,t:s.t[at[k]]}}}
async function calc(tf,cl,cfg){
  const[d,s]=tf==='1d'?[await bars('1d')]:await Promise.all([bars('1d'),bars('1h')]),b=s||d;
  const first=Math.max(b.t[C.WARM],d.t[C.WARM]+(s?DAY:0)),start=Math.max(cfg.start,first);
  if(start>b.t[b.t.length-1])throw new Error(`Giá mới có tới ${day(b.t[b.t.length-1])}. Chọn ngày bắt đầu sớm hơn.`);
  const r=C.walk(b,Object.assign({},cfg,{start})),base=b.c[r.at[0]]*(1+cfg.fee+cfg.slip),hold=r.at.map(i=>cfg.capital/base*b.c[i]);
  const w=r.trades.filter(t=>t.R>0),l=r.trades.filter(t=>!(t.R>0)),av=a=>a.reduce((x,t)=>x+t.R,0)/a.length;
  return Object.assign(r,{tf,cl,cfg,bars:b,clamp:cfg.start<first?first:0,hold,s:stats(b,r.at,r.eq,cfg.capital),sh:stats(b,r.at,hold,cfg.capital),win:r.trades.length?w.length/r.trades.length:NaN,rr:w.length&&l.length?av(w)/-av(l):NaN,wR:av(w),lR:av(l),avg:av(r.trades)})}

/* ---- ô nhập ---- */
const store={get(){try{return JSON.parse(localStorage.getItem('gqc3'))||{}}catch(e){return{}}},set(v){try{localStorage.setItem('gqc3',JSON.stringify(v))}catch(e){}}};
const OPT=['crisk','ccomp','cfee','cslip'];
function steps0(){$('csteps').innerHTML=C.STEPS[tf].map(([a,b])=>`<li><b>${a}</b><span>${b}</span></li>`).join('')}
function press(){DEF.crisk=RK(tf);steps0();for(const b of $('ctf').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.k===tf)}
function hint(){$('coptstate').textContent=OPT.every(k=>$(k).value!==''&&+$(k).value===+DEF[k])?'':'(đã sửa)'}
function read(){
  const cap=+$('ccap').value,risk=+$('crisk').value/100,fee=+$('cfee').value/100,slip=+$('cslip').value/100,start=Date.parse($('cstart').value+'T00:00:00Z')/1e3,more=t=>{$('copts').open=true;return t},blank=k=>$(k).value.trim()==='';
  const bad=!(cap>=1&&cap<=1e12)?'Số tiền phải từ 1 USD đến 1.000 tỷ USD.':!(start>0)?'Ngày bắt đầu chưa đúng.':!(risk>0&&risk<=.1)?more('Rủi ro mỗi lệnh phải lớn hơn 0 và tối đa 10%.'):blank('cfee')||!(fee>=0&&fee<=.05)?more('Phí phải từ 0 đến 5%.'):blank('cslip')||!(slip>=0&&slip<=.05)?more('Trượt giá phải từ 0 đến 5%.'):'';
  return{bad,cfg:{capital:cap,risk,fee,slip,start,compound:$('ccomp').value==='1'}}}
/* số nhập sai: giữ phần kết quả đang mở để người xem sửa tiếp trong mục Mức rủi ro và phí, nhưng làm mờ vì không còn khớp số vừa nhập */
function fail(t,retry){runNo++;busy=false;$('cmsg').textContent=t;$('crun').hidden=!retry;if(retry||!res){res=null;$('cout').hidden=true}else $('cout').classList.add('old')}
/* đổi ô nào cũng tự tính lại, không cần bấm nút */
function run(){
  const{bad,cfg}=read();hint();if(bad){fail(bad);if($('cout').contains(document.activeElement))$('cmsg').scrollIntoView({block:'center'});return}
  store.set(Object.assign({tf,dual},Object.fromEntries(Object.keys(DEF).map(k=>[k,$(k).value]))));
  const no=++runNo,k=tf;busy=true;$('crun').hidden=true;$('cmsg').textContent=k==='1h'&&!jobs.k1h?'Đang tải giá từng giờ từ năm 2015…':res?'':'Đang tính…';
  setTimeout(async()=>{try{
    const r=await calc(k,cl,cfg);if(no!==runNo)return;res=r;show();
    const m=[];if(r.clamp)m.push(`Giá có từ năm 2015 và cần ${C.WARM} ngày để tính đường trung bình, nên kết quả bắt đầu từ ${day(r.clamp)}.`);
    if(r.blown>=0)m.push(`Hết vốn vào ${day(r.bars.t[r.blown])}: lỗ vượt số tiền đang có nên mọi lệnh bị thanh lý. Giảm mức rủi ro mỗi lệnh rồi thử lại.`);
    if(r.small)m.push(`Bỏ ${vn(r.small)} lệnh vì tiền còn lại quá ít.`);
    $('cmsg').textContent=m.join('\n');
  }catch(e){if(no!==runNo)return;/^Giá mới/.test(e.message)?fail(e.message):fail(/^File giá/.test(e.message)?e.message:'Chưa tải được giá. Kiểm tra mạng rồi bấm Thử lại.',true)}finally{if(no===runNo)busy=false}},20)}

/* ---- kết quả ---- */
const cell=(a,h='td')=>a.map(v=>`<${h}>${v}</${h}>`).join(''),big=v=>{const m=usd(v).match(/^(\S+) (.*)$/);return`${m[1]}<small>${m[2]}</small>`},dm=t=>day(t).replace(/20(\d\d)$/,'$1'),hour=t=>res.tf==='1h'?` ${p2(new Date(t*1e3).getUTCHours())}:00`:'';
function show(){
  const r=res,{s,sh,trades,cfg}=r,t=r.bars.t,t0=t[r.at[0]],t1=t[r.at[r.at.length-1]],brief=s.years<1,n=trades.length,mean=f=>trades.reduce((x,q)=>x+f(q),0)/n;
  $('cout').hidden=false;$('cout').classList.remove('old');
  $('csrc').textContent=`Giá BTC/USD sàn Bitstamp, tới ${r.tf==='1d'?`hết ngày ${day(t1)}`:`nến ${when(t1)} UTC`}`+(Date.now()/1e3-t1>4*DAY?`, đã ${Math.floor((Date.now()/1e3-t1)/DAY)} ngày chưa có giá mới, đừng dựa vào đây để mua bán hôm nay`:'')+'.';
  /* mỗi con số chỉ hiện một lần, đặt cạnh số của người mua rồi giữ */
  $('clead').innerHTML=`Bỏ vào <b>${usd(cfg.capital)}</b> từ ${day(t0)}, tới ${day(t1)} thành:`;
  $('ccmp').innerHTML=`<thead><tr><th></th><th><i style="--c:#0f7a5c"></i>Theo quy tắc</th><th><i style="--c:#2f80c9"></i>Mua rồi giữ</th></tr></thead><tbody><tr class="big">${cell(['Số tiền',big(s.end),big(sh.end)])}</tr>`
    +[[brief?'Lãi, lỗ':'Lãi mỗi năm',pc(brief?s.total:s.cagr),pc(brief?sh.total:sh.cagr)],...(s.y3&&sh.y3?[['Tổng 3 năm qua',pc(s.y3.r),pc(sh.y3.r)]]:[]),['Giảm sâu nhất',pc(s.dd),pc(sh.dd)]].map(x=>`<tr>${cell(x)}</tr>`).join('')+'</tbody>';
  $('cwhy').innerHTML=(!n?['Chưa có lệnh nào trong thời gian này nên tiền vẫn nguyên. Thử chọn ngày bắt đầu sớm hơn.']
    :[`Mỗi lệnh dùng khoảng ${pc(mean(q=>q.part),0)} vốn. Tính cả lúc chờ, bình quân giá trị lệnh đang giữ bằng ${pc(r.expo,0)} vốn${r.expo<.5?', nên lãi hay lỗ đều nhỏ hơn mức lên xuống của BTC':''}.`,top2(),sides(),brief?'Chưa đủ một năm nên kết quả còn nhờ nhiều vào may rủi.':n<30?`Mới có ${n} lệnh, chưa đủ nhiều để tin chắc.`:'']).filter(Boolean).map(x=>`<p>${x}</p>`).join('');
  /* các phần gập */
  const f=x=>vn(x,2),open=trades.filter(x=>x.open).length,worst=x=>{const y=x.yr.reduce((m,y)=>y.r<m.r?y:m);return`${pc(y.r)} (${y.y})`};
  $('ckv').innerHTML=[['Số lệnh',vn(n)+(open?`, đang giữ ${open}`:'')],['Lệnh có lãi',n?pc(r.win):'–'],['Lệnh lãi so với lệnh lỗ',isNaN(r.rr)?'–':`gấp ${f(r.rr)} lần`],['Bình quân mỗi lệnh',n?vn(r.avg,2,1)+'R':'–'],['Giá cắt lỗ cách giá vào, bình quân',n?pc(mean(q=>Math.abs(1-q.sl/q.e))):'–'],['Giữ cùng lúc nhiều nhất',`${r.most} lệnh`],['Đòn bẩy cao nhất',`${f(r.lev)} lần tài sản`],['Thời gian có giữ lệnh',pc(r.busy,0)],['Năm giảm nhiều nhất',worst(s)]].map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('');
  const Y=x=>new Date(x*1e3).getUTCFullYear(),part=y=>(y===Y(t0)&&day(t0).slice(0,5)!=='01/01'?` <small>từ ${day(t0).slice(0,5)}</small>`:'')+(y===Y(t1)&&day(t1).slice(0,5)!=='31/12'?` <small>tới ${day(t1).slice(0,5)}</small>`:'');
  $('cyears').innerHTML=`<thead><tr>${cell(['Năm','Theo quy tắc','Mua rồi giữ'],'th')}</tr></thead><tbody>`+s.yr.map((y,i)=>`<tr><td>${y.y}${part(y.y)}</td><td class="${cls(y.r)}">${pc(y.r)}</td><td class="${cls(sh.yr[i].r)}">${pc(sh.yr[i].r)}</td></tr>`).reverse().join('')+'</tbody>';
  r.sorted=trades.slice().reverse();
  $('ctrades').innerHTML=n?`<thead><tr>${cell(['Vào lệnh','Giá vào','Thoát hết','Lãi, lỗ'],'th')}</tr></thead><tbody>`+r.sorted.map((x,i)=>{const z=x.sales[x.sales.length-1];return`<tr data-i="${i}"><td>${dm(t[x.i])}<small>${hour(t[x.i])} <b class="${x.d>0?'up':'down'}">${side(x)}</b>${r.tf==='1h'?'':' '+NAME[x.kind]}</small></td><td>${vn(x.e)}</td><td>${x.open?'đang giữ':dm(t[z.i])}<small>${x.open?'':`${hour(t[z.i])} ${C.why(r.tf,z.rule).replace('chạm ','')}`}</small></td><td class="${cls(x.pnl)}">${vn(x.pnl,cfg.capital<1000?2:0,1)}<small>${vn(x.R,2,1)}R</small></td></tr>`}).join('')+'</tbody>':'<tbody><tr><td>Chưa có lệnh nào.</td></tr></tbody>';
  /* đường vốn: nến 1 giờ có gần 100 nghìn nến nên chỉ vẽ nến cuối mỗi ngày */
  r.plot=[];for(let i=0;i<r.at.length;i++)if(r.tf==='1d'||i===r.at.length-1||t[r.at[i]]%DAY===DAY-H)r.plot.push(i);
  $('ceq').setAttribute('aria-label',`Biểu đồ số tiền từ ${day(t0)} đến ${day(t1)}: theo quy tắc còn ${usd(s.end)}, mua rồi giữ BTC còn ${usd(sh.end)}.`);
  hot=null;P={sel:trades[n-1]||null};span=150;start=r.bars.c.length;clamp();
  $('cpx').setAttribute('aria-label',`Biểu đồ giá BTC, ${n} lệnh, giá cuối ${vn(r.bars.c[r.bars.c.length-1])} USD.`);
  drawEq();drawPx()}
/* long và short, chiều nào làm ra tiền */
function sides(){const f=d=>res.trades.filter(t=>t.d===d),a=f(1),b=f(-1),m=q=>q.reduce((s,t)=>s+t.pnl,0),g=(k,q)=>`${k} ${vn(q.length)} lệnh, ${m(q)<0?'lỗ':'lãi'} ${usd(Math.abs(m(q)))}`;return a.length&&b.length?`${g('Long',a)}. ${g('Short',b)}.`:''}
/* kết quả có dựa vào vài lệnh không */
function top2(){const R=res.trades.map(t=>t.R).sort((a,b)=>b-a),sum=R.reduce((a,b)=>a+b,0);return R.length>4&&sum>0&&sum-R[0]-R[1]<0?`Toàn bộ phần lãi đến từ 2 lệnh tốt nhất trong ${R.length} lệnh.`:''}

/* ---- vẽ ---- */
const FONT=()=>getComputedStyle(document.body).fontFamily;
function canvas(el){const d=devicePixelRatio||1,W=el.clientWidth,H0=+el.dataset.h||(el.dataset.h=el.getAttribute('height'),+el.dataset.h),h=W<500?Math.round(H0*.8):H0;el.width=W*d;el.height=h*d;el.style.height=h+'px';const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);x.font='11px '+FONT();return[x,W,h]}
const short=v=>v>=1e9?num(+(v/1e9).toFixed(2))+' tỷ':v>=1e6?num(+(v/1e6).toFixed(2))+' triệu':v>=1e4?num(+(v/1e3).toFixed(1))+' nghìn':vn(v);
function steps(lo,hi,isLog){const a=[];if(isLog){for(const m of[[1],[1,3],[1,2,5]]){a.length=0;for(let e=Math.floor(Math.log10(lo));e<=Math.log10(hi)+1;e++)for(const k of m){const v=k*10**e;if(v>=lo&&v<=hi)a.push(v)}if(a.length>=4)return a}if(a.length>1)return a;a.length=0}
  const u=10**Math.floor(Math.log10((hi-lo)/5||1)),g=[1,2,5,10].map(m=>m*u).find(v=>(hi-lo)/v<=6)||u*10;for(let v=Math.ceil(lo/g)*g;v<=hi;v+=g)a.push(v);return a}
function axis(x,W,R,Y,list,f){x.strokeStyle='#e8ecee';x.fillStyle='#66736f';x.lineWidth=1;for(const v of list){x.beginPath();x.moveTo(0,Y(v));x.lineTo(W-R,Y(v));x.stroke();x.fillText(f(v),W-R+5,Math.max(Y(v)+4,9))}}
function line(x,n,X,f,c,w){x.strokeStyle=c;x.lineWidth=w;x.beginPath();let on=false;for(let i=0;i<n;i++){const v=f(i);if(v==null||Number.isNaN(v)){on=false;continue}on?x.lineTo(X(i),v):x.moveTo(X(i),v);on=true}x.stroke()}
let eqL=0,eqR=62,dual=false; /* lề hai bên vừa đủ cho nhãn dài nhất, không bị cắt chữ. dual: mỗi đường một thang, cột trái là quy tắc, cột phải là mua rồi giữ */
const GREEN='#0f7a5c',BLUE='#2f80c9',wide=(x,a)=>Math.ceil(Math.max(...a.map(v=>x.measureText(short(v)).width),24))+8;
function range(q,a){let lo=Infinity,hi=-Infinity;for(const s of a)for(const i of q){lo=Math.min(lo,s[i]);hi=Math.max(hi,s[i])}if(hi===lo){hi*=1.01;lo*=.99}return[lo,hi]}
function drawEq(at){
  if(!res||$('v-coin').hidden||!$('ceq').clientWidth)return;const r=res,q=r.plot,n=q.length,[x,W,h]=canvas($('ceq')),t=r.bars.t;let Yr,Yh;
  if(dual){ /* hai thang riêng, vạch cách đều về số tiền */
    const sc=s=>{const[l,u]=range(q,[s]),d=(u-l)*.05,lo=l-d,hi=u+d;return{m:steps(lo,hi,false),Y:v=>h-20-(v-lo)/(hi-lo)*(h-30)}},a=sc(r.eq),b=sc(r.hold);Yr=a.Y;Yh=b.Y;eqL=wide(x,a.m);eqR=wide(x,b.m);
    x.strokeStyle='#e8ecee';x.lineWidth=1;for(const v of a.m){x.beginPath();x.moveTo(eqL,Yr(v));x.lineTo(W-eqR,Yr(v));x.stroke()}
    x.fillStyle=GREEN;x.textAlign='right';for(const v of a.m)x.fillText(short(v),eqL-5,Math.max(Yr(v)+4,9));x.textAlign='left';x.fillStyle=BLUE;for(const v of b.m)x.fillText(short(v),W-eqR+5,Math.max(Yh(v)+4,9));
  }else{const[lo,hi]=range(q,[r.eq,r.hold]),a=Math.log(lo),b=Math.log(hi),marks=steps(lo,hi,true);eqL=0;eqR=wide(x,marks);Yr=Yh=v=>h-20-(Math.log(v)-a)/(b-a)*(h-30);axis(x,W,eqR,Yr,marks,short)}
  const X=i=>eqL+i/(n-1||1)*(W-eqL-eqR-6);x.fillStyle='#66736f';
  let last=-99;for(let i=1;i<n;i++){const y=new Date(t[r.at[q[i]]]*1e3).getUTCFullYear();if(y!==new Date(t[r.at[q[i-1]]]*1e3).getUTCFullYear()&&X(i)-last>44&&X(i)<W-eqR-14&&X(i)-12>=eqL){x.fillText(y,X(i)-12,h-4);last=X(i)}}
  line(x,n,X,i=>Yh(r.hold[q[i]]),BLUE,1.6);line(x,n,X,i=>Yr(r.eq[q[i]]),GREEN,2.4);
  const i=at??n-1;if(at!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(i),0);x.lineTo(X(i),h-16);x.stroke()}
  for(const[v,c,Y]of[[r.hold[q[i]],BLUE,Yh],[r.eq[q[i]],GREEN,Yr]]){x.fillStyle=c;x.beginPath();x.arc(X(i),Y(v),4,0,7);x.fill()}
  $('ceqv').textContent=at==null?dual?'Cột số bên trái (xanh lá) là theo quy tắc, bên phải (xanh dương) là mua rồi giữ. Hai thang khác nhau nên đừng so độ cao của hai đường.':'Chạm vào biểu đồ để xem từng ngày. Các vạch ngang không cách đều về số tiền.':`${day(t[r.at[q[i]]])}: theo quy tắc ${usd(r.eq[q[i]])}, mua rồi giữ ${usd(r.hold[q[i]])}`}
const eqAt=e=>{if(res)drawEq(Math.max(0,Math.min(res.plot.length-1,Math.round((e.offsetX-eqL)/($('ceq').clientWidth-eqL-eqR-6)*(res.plot.length-1)))))};
function setScale(v){dual=v;for(const b of $('cscale').querySelectorAll('button'))b.setAttribute('aria-pressed',(b.dataset.s==='2')===v)}
$('cscale').onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;setScale(b.dataset.s==='2');store.set(Object.assign(store.get(),{dual}));drawEq()};
$('ceq').onpointermove=$('ceq').onpointerdown=eqAt;$('ceq').onpointerleave=()=>drawEq();

/* biểu đồ giá. Thu nhỏ tới mức mỗi điểm ảnh chứa nhiều nến thì gộp chúng lại cho nhẹ */
let P=null,start=0,span=150,hover=null,hot=null,marks=[]; /* marks: vị trí các mũi tên đang vẽ; hot: mũi tên đang được chỉ vào */
const clamp=()=>{const N=res.bars.c.length;span=Math.max(30,Math.min(N,span));start=Math.max(0,Math.min(N-span+Math.max(10,span*.02),start))};
function drawPx(){
  if(!P||!res||$('v-coin').hidden||!$('cpx').clientWidth)return;const[x,W,h]=canvas($('cpx')),B=res.bars,I=res.x,N=B.c.length,R=60,s=(W-R)/span,X=i=>(i-start+.5)*s,a=Math.max(0,Math.floor(start)),b=Math.min(N,Math.ceil(start+span)),k=Math.max(1,Math.floor(1.5/s));
  let lo=Infinity,hi=-Infinity;for(let i=a;i<b;i++){lo=Math.min(lo,B.l[i]);hi=Math.max(hi,B.h[i])}
  const lg=hi/lo>4,pad=(hi-lo)*.09||1;if(lg){lo*=.85;hi*=1.2}else{lo-=pad;hi+=pad}const g=lg?Math.log:v=>v,ga=g(lo),gb=g(hi),Y=v=>(h-20)*(1-(g(Math.max(v,lo*.5))-ga)/(gb-ga));axis(x,W,R,Y,steps(lo,hi,lg),v=>vn(v,hi-lo<10?1:0));
  const hour=res.tf==='1h',key=i=>{const d=new Date(B.t[i]*1e3);return span*(hour?1/24:1)>1500?d.getUTCFullYear():hour&&span<800?Math.floor(B.t[i]/DAY):d.getUTCFullYear()*12+d.getUTCMonth()};
  let last=-99,prev=a?key(a):null;for(let i=a+1;i<b;i++){const m=key(i);if(m!==prev&&X(i)-last>60&&X(i)<W-R-10){const d=new Date(B.t[i]*1e3),z=span*(hour?1/24:1)>1500?String(m):hour&&span<800?`${d.getUTCDate()}/${d.getUTCMonth()+1}/${String(d.getUTCFullYear()).slice(2)}`:`${d.getUTCMonth()+1}/${d.getUTCFullYear()}`;x.fillStyle='#66736f';x.fillText(z,X(i)-18,h-5);last=X(i)}prev=m}
  x.save();x.beginPath();x.rect(0,0,W-R,h-20);x.clip();
  for(let i=Math.max(k,a);i<b;i+=k){const j=i-k;if(Number.isNaN(I.sa[j]+I.sb[j]))continue;x.fillStyle=I.sa[i]>=I.sb[i]?'rgba(15,122,92,.13)':'rgba(138,106,79,.15)';x.beginPath();x.moveTo(X(j),Y(I.sa[j]));x.lineTo(X(i),Y(I.sa[i]));x.lineTo(X(i),Y(I.sb[i]));x.lineTo(X(j),Y(I.sb[j]));x.fill()}
  for(let i=a;i<b;i+=k){let H_=B.h[i],L_=B.l[i];const e=Math.min(b,i+k)-1;for(let j=i+1;j<=e;j++){if(B.h[j]>H_)H_=B.h[j];if(B.l[j]<L_)L_=B.l[j]}const O=B.o[i],c=B.c[e],up=c>=O;x.strokeStyle=x.fillStyle=up?'#139a75':'#d0453a';x.lineWidth=1;x.beginPath();x.moveTo(X(i),Y(H_));x.lineTo(X(i),Y(L_));x.stroke();const w=Math.max(1,s*k*.7);x.fillRect(X(i)-w/2,Y(Math.max(O,c)),w,Math.max(1,Math.abs(Y(O)-Y(c))))}
  const m=Math.ceil((b-a)/k);for(const[q,c]of[['fast','#2f80c9'],['mid','#e07b00'],['slow','#7b4fa0']])line(x,m,j=>X(a+j*k),j=>Y(I[q][a+j*k]),c,1.3);
  /* mũi tên: vào lệnh và thoát lệnh. Chỉ vào mũi tên nào thì cả lệnh của nó sáng lên, các lệnh khác mờ đi */
  const tri=(m,z)=>{x.fillStyle=m.c;x.beginPath();x.moveTo(m.x,m.y);x.lineTo(m.x-z,m.y+m.dir*z*1.6);x.lineTo(m.x+z,m.y+m.dir*z*1.6);x.fill()},q=hot?hot.t:P.sel,many=s<2.5,font=x.font,placed=[];
  marks=[];const inside=i=>i>=a&&i<b;
  for(const t of res.trades){
    if(inside(t.i))marks.push(t.d>0?{t,x:X(t.i),y:Y(B.l[t.i])+4,dir:1,c:'#0f7a5c'}:{t,x:X(t.i),y:Y(B.h[t.i])-4,dir:-1,c:'#c2261a'});
    for(const z of t.sales){if(!inside(z.i))continue;const text=!many,tall=8+(text?13:2);let py=Y(B.h[z.i])-4;
      if(text)for(let k=0;k<placed.length;k++){const p=placed[k];if(Math.abs(p.x-X(z.i))<27&&py>p.y-p.h&&py-tall<p.y){py=p.y-p.h;k=-1}}
      py=Math.max(py,8+(text?12:2));if(text)placed.push({x:X(z.i),y:py,h:tall});marks.push({t,z,x:X(z.i),y:py,dir:-1,c:'#5f4735',text})}}
  const put=(m,on)=>{tri(m,on?8:5);if(m.z&&(m.text||on)){x.textAlign='center';x.font=(on?'600 ':'')+'10px '+FONT();x.fillStyle='#5f4735';x.fillText(Math.round(m.z.f*100)+'%',m.x,m.y-(on?12.8:8)-2)}};
  x.globalAlpha=hot?.22:1;for(const m of marks)if(m.t!==q)put(m,false);x.globalAlpha=1;
  if(q){ /* đường nối từ điểm vào tới từng điểm thoát, vòng sáng quanh các điểm của lệnh */
    const mine=marks.filter(m=>m.t===q),c=q.d>0?'#0f7a5c':'#c2261a';
    if(hot){x.strokeStyle=c;x.lineWidth=1.5;x.setLineDash([5,4]);for(const z of q.sales){x.beginPath();x.moveTo(X(q.i),Y(q.e));x.lineTo(X(z.i),Y(z.px));x.stroke()}x.setLineDash([]);
      for(const m of mine){x.fillStyle=m.z?'rgba(201,162,39,.30)':q.d>0?'rgba(15,122,92,.28)':'rgba(194,38,26,.25)';x.beginPath();x.arc(m.x,m.y+m.dir*6,m.z?13:17,0,7);x.fill()}}
    for(const m of mine)put(m,true)}
  x.textAlign='left';x.font=font;
  if(!hot&&hover!=null&&hover>=a&&hover<b){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(hover),0);x.lineTo(X(hover),h);x.stroke()}
  x.restore();const i=hover!=null&&hover>=a&&hover<b?hover:b-1;
  /* rê vào nến nào thì đọc nến đó, còn lại nói về lệnh đang chọn */
  const what=q&&hot&&hot.z?`${q.d>0?'Bán':'Mua lại'} ${Math.round(hot.z.f*100)}% ngày ${when(B.t[hot.z.i])} giá ${vn(hot.z.px)} (${C.why(res.tf,hot.z.rule)}), thuộc lệnh `:'Lệnh ';
  $('cohlc').textContent=!hot&&hover!=null&&i===hover?`${when(B.t[i])}: mở ${vn(B.o[i])}, cao ${vn(B.h[i])}, thấp ${vn(B.l[i])}, đóng ${vn(B.c[i])}`
    :q?`${what}${side(q).toLowerCase()} ${when(B.t[q.i])} ở ${NAME[q.kind]} giá ${vn(q.e)}, đặt cắt lỗ ${vn(q.sl)}, ${q.open?'đang giữ, tạm':`thoát hết ${when(B.t[q.sales[q.sales.length-1].i])},`} ${q.pnl<0?'lỗ':'lãi'} ${usd(Math.abs(q.pnl))}`:''}
/* mũi tên gần con trỏ nhất; ngón tay thì cho lệch nhiều hơn chuột */
function near(e){let g=null,d=e.pointerType==='touch'?24:13;for(const m of marks){const k=Math.hypot(m.x-e.offsetX,m.y+m.dir*4-e.offsetY);if(k<d){d=k;g=m}}return g}
function zoom(k,at){const i=start+at*span;span*=k;clamp();start=i-at*span;clamp();drawPx()}
$('czi').onclick=()=>P&&zoom(.6,.5);$('czo').onclick=()=>P&&zoom(1.7,.5);$('cza').onclick=()=>{if(!P)return;start=0;span=res.bars.c.length;drawPx()};
for(const b of $('cpxcard').querySelectorAll('[data-y]'))b.onclick=()=>{if(!P||!res)return;span=Math.round(b.dataset.y*365.25*(res.tf==='1h'?24:1));start=res.bars.c.length;clamp();drawPx()};
const el=$('cpx'),pts=new Map();let moved=0;
el.addEventListener('wheel',e=>{if(!P||!(e.ctrlKey||e.shiftKey))return;e.preventDefault();zoom((e.deltaY||e.deltaX)>0?1.15:.87,e.offsetX/(el.clientWidth-60))},{passive:false});
el.onpointerdown=e=>{try{el.setPointerCapture(e.pointerId)}catch(x){}pts.set(e.pointerId,e.offsetX);moved=0};
el.onpointermove=e=>{if(!P||!res)return;const s=(el.clientWidth-60)/span,o=pts.get(e.pointerId);hover=Math.floor(start+e.offsetX/s);
  if(o!=null){if(pts.size===2){const q=[...pts].find(v=>v[0]!==e.pointerId)[1],d0=Math.abs(o-q),d1=Math.abs(e.offsetX-q);pts.set(e.pointerId,e.offsetX);moved=9;if(d0>5&&d1>5){zoom(d0/d1,.5);return}}
    else{start-=(e.offsetX-o)/s;moved+=Math.abs(e.offsetX-o);pts.set(e.pointerId,e.offsetX);clamp();hover=Math.floor(start+e.offsetX/s)}}hot=o==null?near(e):null;el.style.cursor=hot?'pointer':'';drawPx()};
el.onpointerup=el.onpointercancel=e=>{pts.delete(e.pointerId);if(e.type==='pointerup'&&moved<5&&P&&res&&res.trades.length){const m=near(e),s=(el.clientWidth-60)/span,i=start+e.offsetX/s;
  if(m){P.sel=m.t;hot=m}else{hot=null;const q=res.trades.reduce((m,t)=>Math.abs(t.i-i)<Math.abs(m.i-i)?t:m);if(Math.abs(q.i-i)<=Math.max(2,8/s))P.sel=q}drawPx()}};
el.onpointerleave=e=>{hover=null;if(e.pointerType!=='touch')hot=null;drawPx()};

/* ---- bấm ---- */
$('ctf').onclick=e=>{const b=e.target.closest('[data-k]');if(!b||b.dataset.k===tf)return;tf=b.dataset.k;press();$('crisk').value=DEF.crisk;run()};
for(const k of Object.keys(DEF)){$(k).addEventListener('input',hint);$(k).addEventListener('change',run)}
$('crun').onclick=run;
$('cdef').onclick=()=>{for(const k of OPT)$(k).value=DEF[k];run()};
$('ctrades').onclick=e=>{const b=e.target.closest('tr[data-i]');if(!b)return;const t=res.sorted[+b.dataset.i];$('cpxcard').open=true;hot=null;P.sel=t;span=Math.max(150,Math.min(600,((t.sales.length?t.sales[t.sales.length-1].i:res.bars.c.length)-t.i)*1.5));start=t.i-span*.2;clamp();drawPx();$('cpx').scrollIntoView({block:'center'})};
/* bảng sao chép có đủ cột hơn bảng trên màn hình */
$('ccopy').onclick=()=>{if(!res)return;const t=res.bars.t,f=v=>vn(v,2),txt=[['Chiều','Nến vào (UTC)','Điểm vào','Giá vào','Cắt lỗ','Số BTC','Nến thoát cuối (UTC)','Lý do thoát cuối','Kết quả (R)','Lãi/lỗ (USD)'],...res.sorted.map(x=>{const z=x.sales[x.sales.length-1];return[side(x),when(t[x.i]),NAME[x.kind],f(x.e),f(x.sl),vn(x.q0,x.q0<100?5:2),x.open?'đang giữ':when(t[z.i]),x.open?'':C.why(res.tf,z.rule),f(x.R),f(x.pnl)]})].map(r=>r.join('\t')).join('\n'),say=t=>{$('ccopy').textContent=t;setTimeout(()=>$('ccopy').textContent='Sao chép đầy đủ',2500)};
  try{navigator.clipboard.writeText(txt).then(()=>say('Đã sao chép'),()=>say('Trình duyệt không cho sao chép'))}catch(e){say('Trình duyệt không cho sao chép')}};
$('cpxcard').addEventListener('toggle',()=>{if($('cpxcard').open)drawPx()});
addEventListener('resize',()=>{drawEq();drawPx()});
$('crules').innerHTML=C.RULES.map(([h,l])=>`<h3>${h}</h3><ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul>`).join('');

/* chỉ tải giá khi người xem mở tab này */
let opened=false;
function open(){if(!opened){opened=true;run()}else{drawEq();drawPx()}}
const v=store.get();if(v.tf==='1h')tf='1h';setScale(v.dual===true);$('crisk').value=RK(tf);for(const k of Object.keys(DEF))if(typeof v[k]==='string'&&v[k])$(k).value=v[k];press();hint();window.VDATE&&VDATE();
if(!$('v-coin').hidden)open();
return{open}
})();
