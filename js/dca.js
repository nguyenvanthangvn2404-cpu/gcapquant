/* Tab Mua gom định kỳ */
window.DCA=(function(){
const $=id=>document.getElementById(id),C=window.Core;
let res=null,codes=['FPT'],starts={},amts={},ends={},refused=''; /* refused: báo mã vừa bị từ chối */
const fd=d=>String(d).replace(/(\d{4})(\d\d)(\d\d)/,'$3/$2/$1');
const vn=(v,n)=>(Math.abs(v)*10**n<.5?0:v).toLocaleString('vi-VN',{minimumFractionDigits:n,maximumFractionDigits:n});
const money=(v,s)=>(s&&v>0?'+':'')+(Math.abs(v)>=1e9?vn(v/1e9,2)+' tỷ':Math.abs(v)>=1e6||!v?vn(v/1e6,v?1:0)+' triệu':vn(Math.round(v/1e3)*1e3,0)+' đồng');
const pc=(v,s)=>(s&&v>=.0005?'+':'')+vn(v*100,1)+'%';
const cls=v=>v>=0?'up':'down';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
try{const v=JSON.parse(localStorage.getItem('gqd'))||{};for(const k of['damt','dfreq','dstart','dfee','dend'])if(v[k])$(k).value=v[k];$('dhold').checked=!!v.hold;$('dopts').open=!!(v.dfee&&v.dfee!=='0.15');if(v.ends)ends=v.ends;
  const c=v.codes||(v.dtk&&v.dtk.toUpperCase().split(/[\s,;]+/).filter(Boolean));if(Array.isArray(c)&&c.length)codes=c.map(String);if(v.starts)starts=v.starts;if(v.amts)amts=v.amts}catch(e){}
const day=s=>+String(s).replace(/-/g,'');
function chips(){$('dlist').innerHTML=codes.map(t=>`<div class="drow"><b>${esc(t)}</b><details${starts[t]||ends[t]||amts[t]?' open':''}><summary>Ngày và số tiền riêng</summary><div><label>Mua từ ngày <input type="date" data-s="${esc(t)}" value="${esc(starts[t]||$('dstart').value)}"></label><label>đến <input type="date" data-e="${esc(t)}" value="${esc(ends[t]??$('dend').value)}"></label><label>Số tiền mỗi kỳ <input type="number" min="0.1" step="0.5" data-a="${esc(t)}" value="${esc(amts[t]||$('damt').value)}"> triệu</label></div></details><button type="button" data-t="${esc(t)}" aria-label="Bỏ mã ${esc(t)}">Bỏ</button></div>`).join('');window.VDATE&&VDATE()}
function add(){const no=[];for(const t of $('dtk').value.toUpperCase().split(/[\s,;]+/)){if(!t)continue;if(t==='VNINDEX'||window.GQ&&GQ.known(t)===false)no.push(t.slice(0,12));else if(!codes.includes(t))codes.push(t)}
  refused=no.length?`Không tìm thấy mã ${no.slice(0,8).join(', ')}${no.length>8?` và ${no.length-8} mã khác`:''}. Kiểm tra lại mã đã gõ.`:'';$('dtk').value='';chips()}
let pmode='value';
const HUES=['#1f6e57','#e07b00','#2f80c9','#c43d6b','#7b4fa0','#c9a227','#17a2a2','#8a6a4f','#7a9a01','#31449b','#e58fb0','#4d6470','#5d3a1a','#9aa0a3'];
function pie(){
  $('dpie').hidden=!res||res.names.length<2;if($('dpie').hidden)return; /* một mã thì không có gì để chia */
  const a=res.names.map(t=>{const p=res.pos[t];return[t,pmode==='paid'?p.paid:p.cash+(p.q?p.q*p.last*1000:0)]}).filter(x=>x[1]>0).sort((x,y)=>y[1]-x[1]),sum=a.reduce((x,y)=>x+y[1],0);
  let at=0;$('ddonut').style.background=sum?`conic-gradient(${a.map(([,v],i)=>{const f=at;at+=v/sum*100;return`${HUES[i%HUES.length]} ${f}% ${at}%`}).join(',')})`:'#e8ecee';
  $('dshare').innerHTML=a.map(([t,v],i)=>`<li><i style="background:${HUES[i%HUES.length]}"></i><b>${esc(t)}</b><span>${pc(v/sum)}</span><small>${money(v)}</small></li>`).join('');
}
$('dpmode').onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;pmode=b.dataset.m;for(const k of $('dpmode').querySelectorAll('button'))k.setAttribute('aria-pressed',k===b);pie()};
/* ô giữ tiếp chỉ có nghĩa khi có ngày kết thúc */
function save(){$('dholdf').hidden=!($('dend').value||Object.values(ends).some(Boolean));try{localStorage.setItem('gqd',JSON.stringify(Object.assign({codes,starts,amts,ends,hold:$('dhold').checked},Object.fromEntries(['damt','dfreq','dstart','dfee','dend'].map(k=>[k,$(k).value])))))}catch(e){}}
function run(){
  if($('v-mua-gom').hidden)return;
  if($('dtk').value)add();save();
  /* mã không có trong dữ liệu (biết sau khi tải xong danh sách) thì bỏ ra và báo */
  const gone=codes.filter(t=>window.GQ&&GQ.known(t)===false);if(gone.length){codes=codes.filter(t=>!gone.includes(t));refused=`Không tìm thấy mã ${gone.join(', ')}. Kiểm tra lại mã đã gõ.`;chips();save()}
  const tk=codes,note=refused;refused='';
  const amount=+$('damt').value*1e6,start=+$('dstart').value.replace(/-/g,''),fee=+$('dfee').value/100,freq=$('dfreq').value;
  const stop=m=>{res=null;$('dout').hidden=$('dpie').hidden=true;$('dmsg').textContent=m};
  if(!tk.length)return stop(note||'Chưa chọn mã nào.');
  if(!(amount>0))return stop('Số tiền mỗi kỳ phải lớn hơn 0.');
  if(!(start>=19900101))return stop('Ngày bắt đầu chưa đúng.');
  if(!(fee>=0&&fee<.05)){$('dopts').open=true;return stop('Phí mua phải từ 0 đến dưới 5%.')}
  const wrongFix=window.GQ&&GQ.badFix();if(wrongFix)return stop(`Dòng sửa giá ở mục Dữ liệu chưa đúng: ${wrongFix.slice(0,60)}.`);
  if(!window.GQ)return stop('Đang tải dữ liệu…');if(!GQ.need(tk,stop)){refused=note;return}const data=GQ.data();if(!data||!Object.keys(data).length)return stop('Đang tải dữ liệu…');
  const bad=tk.filter(t=>amts[t]!=null&&!(+amts[t]>0));if(bad.length)return stop('Số tiền mỗi kỳ phải lớn hơn 0: '+bad.join(', ')+'.');
  const endOf=t=>day((ends[t]??$('dend').value)||0),wrong=tk.filter(t=>endOf(t)&&endOf(t)<day(starts[t]||$('dstart').value));if(wrong.length)return stop('Ngày kết thúc trước ngày bắt đầu: '+wrong.join(', ')+'.');
  try{res=C.dca(data,tk,{ends:Object.fromEntries(tk.map(t=>[t,endOf(t)||99999999])),hold:$('dhold').checked,amounts:Object.fromEntries(Object.entries(amts).map(([t,v])=>[t,+v*1e6])),amount,start,fee,freq,fix:GQ.fix(),starts:Object.fromEntries(Object.entries(starts).filter(([,v])=>v).map(([t,v])=>[t,day(v)]))})}catch(e){return stop(e.message)}
  show(note);
}
function show(note){
  const r=res,profit=r.final-r.paid,word=$('dfreq').value==='month'?'tháng':'tuần';$('dout').hidden=false;
  const late=r.names.filter(t=>r.pos[t].first&&C.days(day(starts[t]||$('dstart').value),r.pos[t].first)>31);
  const none=r.names.filter(t=>!r.pos[t].times),small=r.names.filter(t=>r.pos[t].times&&!r.pos[t].q);
  /* mã đã lâu không có giá: giá trị đang tính theo giá cũ */
  const ms=d=>Date.UTC(d/10000|0,(d/100|0)%100-1,d%100),endDay=r.dates[r.dates.length-1],old=t=>r.pos[t].lastDay&&ms(endDay)-ms(r.pos[t].lastDay)>30*864e5,stale=r.names.filter(old);
  /* chưa đủ một năm thì không quy ra lãi mỗi năm */
  const brief=ms(endDay)-ms(r.dates[0])<365*864e5;
  $('dmsg').textContent=[note,stale.length?stale.map(t=>`${t} chỉ có giá tới ${fd(r.pos[t].lastDay)}`).join(', ')+'. Có thể đã ngừng giao dịch hoặc đổi mã, nên giá trị dưới đây không phải giá hiện tại.':'',small.length?'Chưa đủ tiền mua 1 cổ phiếu: '+small.map(t=>`${t} (giá ${vn(r.pos[t].last*1000,0)} đồng, mới góp được ${vn(r.pos[t].paid,0)} đồng)`).join(', ')+'. Tăng số tiền mỗi kỳ để mua được.':'',none.length?'Chưa mua được lần nào: '+none.join(', ')+' (không có giá trong thời gian đã chọn).':'',r.missing.length?'Chưa có giá: '+r.missing.join(', ')+'.':'',late.length?'Mua được muộn hơn ngày bạn chọn: '+late.map(t=>`${t} từ ${fd(r.pos[t].first)}`).join(', ')+'.':''].filter(Boolean).join('\n');
  const peak=r.final/r.value.reduce((a,b)=>Math.max(a,b),0)-1;
  $('dkpi').innerHTML=[['Tổng vốn đã góp',money(r.paid)],['Giá trị ngày '+fd(r.dates[r.dates.length-1]),money(r.final)],['Lãi/lỗ',`<span class="${cls(profit)}">${money(profit,1)} (${pc(r.paid?profit/r.paid:0,1)})</span>`],brief?['Lãi bình quân mỗi năm','–<em>Chưa đủ một năm</em>']:['Lãi bình quân mỗi năm',isNaN(r.rate)?'–':`<span class="${cls(r.rate)}">${pc(r.rate,1)}</span>`],['Số lần góp',`${vn(r.times,0)}<em>Mỗi ${word} một lần</em>`],['Tỷ lệ lỗ cao nhất',r.worst.r<0?`${pc(r.worst.r)}`:'chưa từng lỗ'],['So với lúc cao nhất',peak<-.0005?pc(peak):'đang ở mức cao nhất']].map(([a,b])=>`<div class="kpi"><small>${a}</small><strong>${b}</strong></div>`).join('');
  let pk=0;r.value.forEach((v,i)=>{if(v>r.value[pk])pk=i});const off=r.final/r.value[pk]-1;
  $('dsum').innerHTML=(off<-.01?`Cao nhất từng đạt ${money(r.value[pk])} ngày ${fd(r.dates[pk])}, cuối kỳ còn ${money(r.final)}, <b>giảm ${pc(-off)} từ đỉnh</b>. `:'')+(r.worst.r<0?`Tỷ lệ lỗ cao nhất là ${pc(-r.worst.r)}, ngày ${fd(r.worst.d)}, lúc đó lỗ ${money(-r.worst.money)}.${r.worst.mostD!==r.worst.d?` Lỗ nhiều tiền nhất là ${money(-r.worst.most)}, ngày ${fd(r.worst.mostD)}.`:''} `:'')+(r.bench?`Cùng số tiền, cùng ngày mà mua theo VNINDEX thì có ${money(r.benchFinal)}${brief?'':`, bình quân ${pc(r.benchRate,1)} mỗi năm`}, chưa tính phí. Giá cổ phiếu đã gồm cổ tức còn VNINDEX thì chưa, nên thực tế ${r.final>r.benchFinal?'phần hơn VNINDEX nhỏ hơn':'còn thua VNINDEX nhiều hơn'}.`:'');
  $('dc').setAttribute('aria-label',`Biểu đồ mua gom ${r.names.join(', ')} từ ${fd(r.dates[0])} đến ${fd(endDay)}: góp ${money(r.paid)}, giá trị ${money(r.final)}`+(r.bench?`, nếu mua theo VNINDEX ${money(r.benchFinal)}`:'')+'.');
  $('dleg').hidden=!r.bench;
  const yrs=[];r.dates.forEach((d,i)=>{const y=d/10000|0;if(i===r.dates.length-1||(r.dates[i+1]/10000|0)!==y)yrs.push({y,i})});
  $('dyears').innerHTML='<thead><tr><th>Năm</th><th>Góp trong năm</th><th>Vốn góp cộng dồn</th><th>Giá trị cuối năm</th><th>Lãi/lỗ cộng dồn</th></tr></thead><tbody>'+yrs.map((y,k)=>{const p=r.invested[y.i],v=r.value[y.i],prev=k?r.invested[yrs[k-1].i]:0;return`<tr><td>${y.y}</td><td>${money(p-prev)}</td><td>${money(p)}</td><td>${money(v)}</td><td class="${cls(v-p)}">${p?pc(v/p-1,1):'–'}</td></tr>`}).join('')+'</tbody>';
  $('dcodes').innerHTML='<thead><tr><th>Mã</th><th>Mua từ</th><th>Mua đến</th><th>Số cổ phiếu</th><th>Giá vốn bình quân</th><th>Giá cuối kỳ</th><th>Vốn đã góp</th><th>Giá trị</th><th>Lãi/lỗ</th></tr></thead><tbody>'+r.names.map(t=>{const p=r.pos[t],v=p.cash+(p.q?p.q*p.last*1000:0);return`<tr><td>${esc(t)}</td><td>${p.first?fd(p.first):'–'}</td><td>${p.buyEnd?fd(p.buyEnd):'–'}</td><td>${vn(p.q,0)}</td><td>${p.q?vn((p.paid-p.cash)/p.q/1000,2):'–'}</td><td>${isNaN(p.last)?'–':vn(p.last,2)+(old(t)?`<br><small class="down">giá cũ, ngày ${fd(p.lastDay)}</small>`:'')}</td><td>${money(p.paid)}</td><td>${money(v)}</td><td class="${cls(v-p.paid)}">${p.paid?pc(v/p.paid-1,1):'–'}</td></tr>`}).join('')+'</tbody>';
  draw();pie();window.WIDE&&WIDE();
}
function draw(hi_){
  if(!res||$('v-mua-gom').hidden)return;const el=$('dc'),r=res,n=r.dates.length,d=devicePixelRatio||1,W=el.clientWidth,H=300,R=78;
  el.width=W*d;el.height=H*d;el.style.height=H+'px';const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);x.font='11px '+getComputedStyle(document.body).fontFamily;
  let hi=0;for(const a of[r.value,r.invested,r.bench])if(a)for(const v of a)if(v>hi)hi=v;hi*=1.04;
  const X=i=>i/(n-1||1)*(W-R),Y=v=>H-18-v/(hi||1)*(H-28);
  const u=Math.pow(10,Math.floor(Math.log10(hi/5||1))),g=[1,2,5,10].map(m=>m*u).find(v=>hi/v<=6)||u*10;x.fillStyle='#66736f';x.strokeStyle='#e8ecee';
  for(let v=0;v<=hi;v+=g){x.beginPath();x.moveTo(0,Y(v));x.lineTo(W-R,Y(v));x.stroke();x.fillText(money(v),W-R+5,Y(v)+4)}
  let last=-99;for(let i=1;i<n;i++){const y=r.dates[i]/10000|0;if(y!==(r.dates[i-1]/10000|0)&&X(i)-last>38){x.fillText(y,X(i)-12,H-4);last=X(i)}}
  const line=(a,c,w)=>{x.strokeStyle=c;x.lineWidth=w;x.beginPath();let on=false;a.forEach((v,i)=>{if(isNaN(v)){on=false;return}on?x.lineTo(X(i),Y(v)):x.moveTo(X(i),Y(v));on=true})
    x.stroke()};
  if(r.bench)line(r.bench,'#b08a35',1.3);line(r.invested,'#8a6a4f',1.5);line(r.value,'#0f7a5c',2);
  const i=hi_??n-1;if(hi_!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(i),0);x.lineTo(X(i),H);x.stroke()}
  $('dv').textContent=`${fd(r.dates[i])} · Vốn đã góp ${money(r.invested[i])} · Giá trị ${money(r.value[i])}`+(r.bench&&!isNaN(r.bench[i])?` · Theo VNINDEX ${money(r.bench[i])}`:'');
}
$('dc').onpointermove=e=>{if(res)draw(Math.max(0,Math.min(res.dates.length-1,Math.round(e.offsetX/($('dc').clientWidth-78)*(res.dates.length-1)))))};
$('drun').onclick=()=>{window.GQ&&GQ.retry();run()};
for(const k of['dfreq','dfee','dhold'])$(k).onchange=run;
$('dend').onchange=()=>{ends={};chips();run()};
$('damt').onchange=()=>{amts={};chips();run()};
$('dstart').onchange=()=>{starts={};chips();run()};
$('dlist').onchange=e=>{const{s,a,e:u}=e.target.dataset;if(u)ends[u]=e.target.value;else if(s)starts[s]=e.target.value;else if(a)amts[a]=e.target.value;else return;run()};
$('dtk').onkeydown=e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();add();run()}};
$('dtk').onchange=()=>{add();run()};
$('dlist').onclick=e=>{const t=e.target.dataset.t;if(!t)return;codes=codes.filter(x=>x!==t);delete starts[t];delete amts[t];delete ends[t];chips();run()};
chips();
addEventListener('resize',()=>draw());
return{refresh:run};
})();
