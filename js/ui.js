(function(){
const $=id=>document.getElementById(id),C=window.Core;
let data={},isSample=true,src='cafef',runNo=0,tickers=['HAH','HPG','MBB','TCB','NLG'],res=null,robot=ROBOTS[0];
const store={get(){try{return JSON.parse(localStorage.getItem('gq'))||{}}catch(e){return{}}},set(v){try{localStorage.setItem('gq',JSON.stringify(v))}catch(e){}}};
function idb(mode,fn){return new Promise((ok,no)=>{const o=indexedDB.open('gcapquant',1);o.onupgradeneeded=()=>o.result.createObjectStore('k');o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('k',mode),r=fn(t.objectStore('k'));t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error)}})}
const fd=d=>String(d).replace(/(\d{4})(\d\d)(\d\d)/,'$3/$2/$1');
/* mọi con số hiện ra đều theo kiểu Việt Nam: 52.500 và 25,84. s: thêm dấu cộng cho số dương */
const vn=(v,n=0,s)=>(Math.abs(v)*10**n<.5&&(v=0),s&&v>0?'+':'')+v.toLocaleString('vi-VN',{minimumFractionDigits:n,maximumFractionDigits:n}),pc=(v,s)=>vn(v*100,1,s)+'%';
const money=(v,s)=>vn(v/1e9,2,s)+' tỷ',cls=v=>v>=0?'up':'down';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* điều hướng */
function route(){const v=['backtest','du-lieu','mua-gom'].includes(location.hash.slice(1))?location.hash.slice(1):'robot';
  for(const s of['backtest','robot','du-lieu','mua-gom'])$('v-'+s).hidden=s!==v;
  document.querySelectorAll('nav a').forEach(a=>a.dataset.v===v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  document.title={backtest:'Chạy thử chiến lược','mua-gom':'Mua gom tích sản','du-lieu':'Dữ liệu',robot:'Chiến lược'}[v]+' · GCAPQuant';
  if(v==='mua-gom')window.DCA&&DCA.refresh();
  if(v==='backtest'&&res){drawEq();drawHold();drawPerf();drawPx()}}
ROBOTS.forEach(r=>$('robot').add(new Option(r.name,r.id)));

/* ô ngày hiện theo ngôn ngữ của trình duyệt, nên ghi lại ngày kiểu Việt Nam ngay bên cạnh */
const viet=/^vi/i.test(navigator.language); /* trình duyệt tiếng Việt thì ô ngày đã đúng kiểu */
const showDate=i=>{if(viet)return;let e=i.nextElementSibling;if(!e||e.className!=='vd'){e=document.createElement('em');e.className='vd';i.after(e)}e.textContent=i.value?i.value.split('-').reverse().join('/'):''};
const vdate=window.VDATE=()=>document.querySelectorAll('input[type=date]').forEach(showDate);
document.addEventListener('input',e=>{if(e.target.type==='date')showDate(e.target)});
/* bảng rộng hơn màn hình thì hiện chữ nhắc kéo ngang */
const wide=window.WIDE=()=>document.querySelectorAll('.scroll').forEach(b=>b.classList.toggle('wide',b.scrollWidth>b.clientWidth+2));

/* chọn kiểu backtest và mã */
let mode='many',one='HPG';
const active=()=>src==='fiin'?FIIN.data():data,srcName=()=>src==='fiin'?'Fiin':'CafeF';
const picked=()=>mode==='one'?(one?[one]:[]):tickers;
function chips(){$('chips').innerHTML=picked().map(t=>`<button class="chip" data-t="${esc(t)}" aria-label="Bỏ mã ${esc(t)}">${esc(t)} ×</button>`).join('');hint()}
function hint(){
  $('optstate').textContent=mode==='one'?'(chiến lược, điều kiện vào lệnh)':`(đang để: rủi ro ${$('risk').value.replace('.',',')}% mỗi lệnh, ${$('compound').value==='1'?'có':'không'} lãi kép)`;
  const cap=+$('capital').value,r=+$('risk').value,n=tickers.length,solo=mode==='one';
  $('modehint').innerHTML=solo?'<b>Vốn không giới hạn</b>: tín hiệu nào cũng mua. Lệnh đầu dùng đúng số vốn nhập ở trên, mỗi lệnh nhồi thêm cũng bằng đúng số đó (lãi để riêng, không lãi kép), nên tổng tiền cần bỏ ra có thể gấp nhiều lần vốn lệnh đầu và rủi ro tăng tương ứng.'
    :(n<1?'Hãy chọn <b>ít nhất 1 mã</b>. ':n<2?'Đang chọn <b>1 mã</b>, mua theo mức rủi ro mỗi lệnh. ':`Đang chọn <b>${n} mã</b>, dùng chung một số vốn. `)+(cap>0&&r>0?`Mỗi lệnh chấp nhận lỗ ${String(r).replace('.',',')}% tài sản, lúc đầu là khoảng <b>${Math.round(cap*r*10).toLocaleString('vi-VN')} triệu đồng</b>.`:'')+(C.MA_MAX<1?` Mỗi mã chiếm tối đa ${C.MA_MAX*100}% tài sản${n&&n*C.MA_MAX<1?`, nên với ${n} mã sẽ luôn còn ít nhất ${Math.round((1-n*C.MA_MAX)*100)}% là tiền mặt`:''}.`:'');
}
function setMode(m){
  mode=m;const solo=m==='one';
  $('compound').closest('label').hidden=solo; /* một mã: vốn không giới hạn, không có lãi kép */
  document.querySelectorAll('.modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
  $('riskf').hidden=$('pre-many').hidden=solo;$('pre-one').hidden=!solo;
  $('tklab').textContent=solo?'Mã cổ phiếu (gõ mã rồi nhấn Enter)':'Các mã trong danh mục (gõ từng mã rồi nhấn Enter)';
  $('tk').placeholder=solo?'VD: HPG':'Thêm mã…';$('tk').value='';chips();
}
/* mã có trong danh sách không: true, false, hoặc undefined khi chưa biết (chưa tải được danh sách, hay đang dùng nguồn khác) */
const known=t=>data[t]&&src!=='fiin'?true:isSample&&all&&src!=='fiin'?Object.hasOwn(all.ma,t):undefined;
let refused=''; /* mã vừa bị từ chối, báo một lần cùng kết quả */
function addTk(v){let list=v.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const no=list.filter(t=>known(t)===false||t==='VNINDEX');if(no.length){list=list.filter(t=>!no.includes(t));$('msg').textContent=refused=`Không thêm ${no.map(t=>t.slice(0,12)).join(', ')}: không có mã cổ phiếu này trong dữ liệu CafeF. Hãy kiểm tra lại mã đã gõ.`}
  if(list.length){if(mode==='one')one=list[list.length-1];else list.forEach(t=>{if(!tickers.includes(t))tickers.push(t)})}
  $('tk').value='';chips()}
$('tk').onkeydown=e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();addTk(e.target.value)}};
$('tk').onchange=e=>addTk(e.target.value);
$('chips').onclick=e=>{const t=e.target.dataset.t;if(!t)return;if(mode==='one')one='';else tickers=tickers.filter(x=>x!==t);chips()};
$('capital').oninput=$('risk').oninput=hint;
/* đổi vốn, ngày, rủi ro, trượt giá hay thanh khoản thì tính lại ngay, giống khi đổi Cách tính lãi */
for(const k of['capital','risk','start','slip','vol'])$(k).onchange=()=>{hint();if(res)run()};
document.querySelector('.modes').onclick=e=>{const b=e.target.closest('[data-m]');if(!b||b.dataset.m===mode)return;setMode(b.dataset.m);$('out').hidden=true;res=null;$('msg').textContent='Bấm “Chạy thử” để xem kết quả.'};
for(const box of document.querySelectorAll('.presets'))box.onclick=e=>{if(e.target.id==='rnd5')return random5();const p=e.target.dataset.p;if(p===undefined)return;if(mode==='one')one=p;else tickers=p?p.split(' '):[];chips();if(p)run(true);else fail('Hãy nhập ít nhất một mã.')};
/* 5 mã ngẫu nhiên từ mọi mã sàn HOSE đủ 201 phiên giá, kể cả mã đã ngừng giao dịch */
async function random5(){
  $('msg').textContent='Đang chọn 5 mã ngẫu nhiên…';if(src!=='fiin')await allCodes();
  const pool=Object.keys(isSample&&all?all.ma:data).filter(t=>t!=='VNINDEX'&&(!(isSample&&all)||all.ma[t]==='HOSE')),got=[],min=curRobot().min||150;
  for(let k=0;k<8&&got.length<5&&pool.length;k++){const some=[];while(some.length<6&&pool.length)some.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);await more(some);for(const t of some)if(got.length<5&&data[t]&&recentRun(t).n>=min)got.push(t)}
  if(!got.length)return fail('Chưa lấy được mã nào. Hãy kiểm tra mạng rồi bấm lại.');
  tickers=got;chips();run(true)}

/* điều kiện vào lệnh */
const curRobot=()=>ROBOTS.find(r=>r.id===$('robot').value)||ROBOTS[0];
function buildParams(saved){$('params').innerHTML=(curRobot().params||[]).map(q=>`<label class="f">${q.label}<input type="number" step="0.5" min="${q.min}" max="${q.max}" data-k="${q.key}" value="${esc(saved&&saved[q.key]!=null?saved[q.key]:q.def)}"></label>`).join('');advState()}
function readParams(){const p={};for(const q of curRobot().params||[]){const t=$('params').querySelector(`[data-k="${q.key}"]`).value,n=+t;if(t===''||!(n>=q.min&&n<=q.max))return null;p[q.key]=n}return p}
const isDef=p=>(curRobot().params||[]).every(q=>p&&p[q.key]===q.def);
function advState(){const d=isDef(readParams());$('advstate').textContent=d?'(mặc định)':'(đang thử nghiệm, khác mặc định)';$('advstate').className=d?'':'changed'}
$('params').oninput=advState;
$('pdef').onclick=()=>{buildParams();run()};
$('robot').onchange=()=>buildParams();

/* báo lỗi và cất kết quả cũ, để không nhầm kết quả cũ với lần chạy này */
function fail(t){runNo++;$('out').hidden=true;res=null;$('msg').textContent=t}
/* chạy. go: người xem vừa bấm nút, chạy xong thì cuộn tới kết quả */
function run(go){
  if($('tk').value)addTk($('tk').value);
  const capital=+$('capital').value*1e9,risk=+$('risk').value/100,start=+$('start').value.replace(/-/g,''),slip=+$('slip').value/100,volMax=+$('vol').value/100;
  const list=picked(),solo=mode==='one';
  if(!list.length)return fail(refused?refused:solo?'Hãy nhập một mã.':'Hãy nhập ít nhất một mã.');
  if(!(capital>0&&(solo||risk>0)&&start>=19900101))return fail('Vốn và rủi ro cần lớn hơn 0, ngày bắt đầu cần là ngày hợp lệ.');
  if(!solo&&risk>.1){$('opts').open=true;return fail('Rủi ro mỗi lệnh tối đa là 10%.')}
  if(!(slip>=0&&slip<=.05&&volMax>=0&&volMax<=1)){$('opts').open=true;return fail('Trượt giá cần từ 0 đến 5%, giới hạn theo khối lượng cần từ 0 đến 100%.')}
  const params=readParams();
  if(!params){$('opts').open=$('adv').open=true;return fail('Điều kiện vào lệnh cần là số trong khoảng cho phép.')}
  store.set({robot:$('robot').value,params,mode,one,tickers,capital:$('capital').value,risk:$('risk').value,compound:$('compound').value,start:$('start').value,slip:$('slip').value,vol:$('vol').value,fix:$('fix').value===C.DEFAULT_FIX?undefined:$('fix').value}); /* chỉ lưu khi người dùng tự sửa, để bản mặc định mới luôn được áp dụng */
  const no=++runNo,from=src,note=refused;refused='';
  $('msg').textContent='Đang chạy…';
  setTimeout(async()=>{try{
    if(from==='fiin')await FIIN.ensure([...list,'VNINDEX'],t=>{if(no===runNo)$('msg').textContent=t});
    else{await more(list);if(no===runNo){const gone=list.filter(t=>known(t)===false);if(gone.length){tickers=tickers.filter(t=>!gone.includes(t));if(gone.includes(one)&&solo)one='';chips()}}} /* mã không có thì bỏ khỏi danh sách */
    if(no!==runNo||from!==src)return;
    robot=ROBOTS.find(r=>r.id===$('robot').value);
    if(from!=='fiin'&&list.every(t=>!data[t]||recentRun(t).n<(robot.min||150)))throw new Error(lack(list,robot.min||150));
    const cfg={capital,risk,fee:.0015,tax:.001,start,fix:src==='fiin'?'':$('fix').value,solo,params,compound:!solo&&$('compound').value==='1',pyramid:solo,slip,volMax,san:sanOf(list)};
    res=C.run(active(),list,robot,cfg);res.capital=res.need||capital;res.unit=capital;res.cfg=cfg;res.label=solo?list[0]:'Danh mục';show();
    const m=note?[note]:[],q=[];if(from==='fiin'){if(res.missing.length)m.push('Không có dữ liệu: '+res.missing.join(', ')+'. Fiin không trả về giá của mã này.');
      if(res.short.length)m.push(`Chưa đủ ${res.min} phiên nên bỏ qua: `+res.short.join(', ')+'.')}
    else if(res.missing.length||res.short.length)m.push(lack([...res.missing,...res.short],res.min)+' Kết quả dưới đây không tính các mã này.');
    const lastDay=isSample&&all?all.ngay:res.dates[res.dates.length-1],dead=Object.keys(res.series).filter(t=>toMs(lastDay)-toMs(res.series[t].d.at(-1))>30*864e5);
    if(dead.length)m.push('Giá chỉ có tới: '+dead.map(t=>`${t} ${fd(res.series[t].d.at(-1))}`).join(', ')+' (có thể đã ngừng giao dịch hoặc đổi mã).');
    /* q: lưu ý về dữ liệu, để trong phần gập dưới kết luận */
    const old=l=>{const c=from!=='fiin'&&isSample&&all&&all.cu&&all.cu[l.t];return c&&c[1]<=l.d?c[0]:''};
    if(res.late.length)q.push('Dữ liệu bắt đầu muộn hơn ngày bạn chọn, trước đó phần vốn này giữ tiền mặt: '+res.late.map(l=>`${l.t} từ ${fd(l.d)}${old(l)?` (trước đó ở sàn ${old(l)}, giá sàn cũ không ghép vào vì cách điều chỉnh có thể khác)`:''}`).join(', ')+'. Mã có thể mới lên sàn, hoặc chuyển sàn mà nguồn không giữ giá ở sàn cũ.');
    if(!res.bench)m.push('Chưa có VNINDEX nên chưa so được với thị trường.');
    if(res.warn.length)q.push('Giá tăng giảm quá biên độ của sàn, thường do nguồn chưa điều chỉnh đúng cổ tức: '+res.warn.map(w=>`${w.t} ${fd(w.d)} (${pc(w.x,1)})`).join('; ')+'.');
    if(res.lack.length)q.push('Thiếu phiên so với lịch VNINDEX, những phiên này giữ giá của phiên trước: '+res.lack.map(l=>`${l.t} ${l.n} phiên (gần nhất ${fd(l.d)})`).join(', ')+'.');
    if(res.fake.length)q.push('Giá mở cửa đúng bằng giá sàn, nghi nguồn ghi sai, nên robot không mua ở những phiên này: '+res.fake.map(l=>`${l.t} ${l.n} phiên`).join(', ')+'.');
    if(res.heavy)q.push(`${res.heavy} trong ${res.trades.length} lệnh mua nhiều hơn nửa khối lượng bình quân một phiên của mã, ngoài đời khó mua đủ ở giá này. Có thể đặt giới hạn trong Tuỳ chọn thêm. Khối lượng những năm cũ chưa điều chỉnh theo cổ tức nên chỉ so được gần đúng.`);
    if(res.thin)q.push(`${res.thin} lệnh đã bị giảm số cổ phiếu theo giới hạn khối lượng bạn đặt.`);
    $('notes').hidden=!q.length;$('noten').textContent=`(${q.length})`;$('notel').innerHTML=q.map(x=>`<li>${esc(x)}</li>`).join('');
    if(!isDef(params))m.unshift('Đang thử điều kiện vào lệnh khác mặc định: '+robot.params.map(q=>`${q.label.replace(' (%)','')} ${String(params[q.key]).replace('.',',')}%`).join('; ')+'.');
    $('msg').textContent=m.join('\n');
    if(go===true)$('out').scrollIntoView({behavior:'smooth',block:'start'});
    if(from==='fiin')dstat();
  }catch(e){if(no!==runNo)return;$('out').hidden=true;res=null;$('msg').textContent=e.message;if(go===true)$('msg').scrollIntoView({block:'center'});
    if(from==='fiin'){const b=document.createElement('button');b.type='button';b.textContent='Chuyển sang CafeF';b.onclick=()=>setSrc('cafef');$('msg').append(document.createElement('br'),b)}}},20);
}
$('run').onclick=()=>run(true);
/* sàn của từng mã, để biết biên độ. Chưa có danh sách thì các mã có sẵn đều ở HOSE */
const sanOf=list=>Object.fromEntries(list.map(t=>[t,all?all.ma[t]:'HOSE']));
/* số phiên giá liền mạch gần nhất (thiếu quá 90 ngày thì robot chỉ dùng đoạn sau, giống GAP trong core.js) */
function recentRun(t){const d=data[t].d;let g=0;for(let i=1;i<d.length;i++)if(toMs(d[i])-toMs(d[i-1])>90*864e5)g=i;return{n:d.length-g,from:d[g]}}
/* nói rõ vì sao mã chưa chạy được: không có mã, chưa tải được, hay chưa đủ phiên */
function lack(list,min){const no=list.filter(t=>!data[t]),few=list.filter(t=>data[t]&&recentRun(t).n<min),m=[],there=t=>all&&Object.hasOwn(all.ma,t),lost=no.filter(there),none=no.filter(t=>!there(t));
  if(none.length)m.push(isSample&&all?`Không có mã ${none.join(', ')} trong dữ liệu CafeF. Hãy kiểm tra lại mã đã gõ.`:`Không có dữ liệu: ${none.join(', ')}. Hãy tải thêm file ở mục Dữ liệu.`);
  if(lost.length)m.push(`Chưa tải được giá của ${lost.join(', ')}. Hãy kiểm tra mạng rồi bấm “Chạy thử” lại.`);
  if(few.length)m.push(few.map(t=>{const r=recentRun(t);return`${t} mới có ${r.n} phiên giá (từ ${fd(r.from)})`}).join(', ')+`, cần ít nhất ${min} phiên mới chạy được.`);
  return m.join('\n')}
$('compound').onchange=()=>{hint();if(res)run()};
/* luôn dùng lãi kép mỗi năm làm số chính. Chưa đủ một năm (brief) thì chỉ ghi lãi/lỗ của cả kỳ, không quy ra năm */
const rate=()=>res.brief?'Lãi/lỗ cả kỳ':'Lãi kép mỗi năm',rateOf=s=>res.brief?s.total:s.cagr;

/* ba năm gần nhất */
function recent(s,sb){if(s.yr.length<4)return null;const f=a=>res.cfg.compound?a.slice(-3).reduce((x,y)=>x*(1+y.r),1)-1:a.slice(-3).reduce((x,y)=>x+y.r,0);
  return{r:f(s.yr),i:f(sb.yr),from:s.yr[s.yr.length-3].y,to:s.yr[s.yr.length-1].y}}
/* kết luận: ba phép so đặt ngang nhau; chưa đủ căn cứ thì không nói hơn thua */
function verdict(){
  const{s,sb,trades,dates}=res,name=esc(res.label),end=res.eq[res.eq.length-1],keep=res.hold[res.hold.length-1],codes=Object.keys(res.series),span=`${fd(dates[0])} đến ${fd(dates[dates.length-1])}`;
  const doubt=[...new Set(res.doubt.map(w=>w.t))],big=trades.length&&res.heavy/trades.length>.5;
  const stop=!trades.length?['Chưa có lệnh mua nào nên chưa so được','Robot giữ tiền mặt suốt thời gian này. Hãy chọn ngày bắt đầu sớm hơn hoặc mã khác.']
    :doubt.length?[`Chưa kết luận được: giá ${esc(doubt.slice(0,5).join(', '))}${doubt.length>5?'…':''} có chỗ nhảy bất thường`,`Các con số dưới đây chưa đáng tin: ${res.doubt.slice(0,4).map(w=>`${esc(w.t)} ${fd(w.d)} ${pc(w.x,1)}`).join('; ')}, quá biên độ của sàn. Thường do nguồn chưa điều chỉnh đúng cổ tức.`]
    :big?['Chưa kết luận được: số vốn quá lớn so với thanh khoản',`${res.heavy} trong ${trades.length} lệnh mua nhiều hơn nửa khối lượng bình quân một phiên, ngoài đời khó mua đủ ở giá này. Hãy giảm vốn hoặc đặt giới hạn khối lượng trong Tuỳ chọn thêm.`]
    :res.brief?['Chưa đủ một năm nên chưa kết luận','Khoảng thời gian quá ngắn, kết quả phụ thuộc nhiều vào may rủi. Các số dưới đây là lãi/lỗ của cả kỳ, không quy ra mỗi năm.']:null;
  const near=sb&&recent(s,sb),per=res.brief?'':' mỗi năm',cmp=[];
  if(sb)cmp.push(['Cả thời gian, so với VNINDEX',pc(rateOf(s),1)+per,pc(rateOf(sb),1)+per,rateOf(s)>rateOf(sb)]);
  if(near)cmp.push([`Ba năm gần nhất (${near.from}–${near.to}), so với VNINDEX`,pc(near.r,1)+' sau 3 năm',pc(near.i,1)+' sau 3 năm',near.r>near.i]);
  cmp.push([`So với mua và giữ ${codes.length>1?'chính các mã này':esc(codes[0])}`,money(end),money(keep),end>keep]);
  const won=cmp.filter(c=>c[3]).length;
  $('verdict').className='card'+(stop?' wait':won*2<cmp.length?' lose':'');
  $('verdict').innerHTML=`<b>${stop?stop[0]:won===cmp.length?`${name} tốt hơn ở cả ${won} phép so`:won?`${name} tốt hơn ở ${won} trong ${cmp.length} phép so`:`${name} kém hơn ở cả ${cmp.length} phép so`}</b>${stop?`<p>${stop[1]}</p>`:''}`
    +`<div class="cmp">${cmp.map(([t,x,y,w])=>`<div><small>${t}</small><strong>${x}</strong><span>so với ${y}</span>${stop?'':`<i class="${w?'win':'loss'}">${w?'Hơn':'Kém'}</i>`}</div>`).join('')}</div>`
    +`<p>${span}. Mức sụt lớn nhất ${pc(s.dd)}${sb?` so với ${pc(sb.dd)} của VNINDEX`:''}.${sb?' <strong>Lưu ý:</strong> giá cổ phiếu đã gồm cổ tức còn VNINDEX thì chưa, nên phần hơn VNINDEX thực tế nhỏ hơn số ở trên, chênh ít thì coi như ngang nhau.':''}</p>`;
}
/* máy tính lãi kép */
function calc(){
  const A=+$('ciA').value,r=+$('ciR').value/100,n=Math.floor(+$('ciN').value),M=+$('ciM').value/1000;
  if(!(A>=0&&M>=0&&r>-1&&r<=2&&n>=1&&n<=50)){$('cisum').textContent='Hãy nhập số hợp lệ: số năm từ 1 đến 50, vốn và tiền góp không âm.';$('cit').innerHTML='';return}
  const m=Math.pow(1+r,1/12)-1,rows=[];let v=A,put=A;
  for(let y=1;y<=n;y++){for(let k=0;k<12;k++){v=v*(1+m)+M;put+=M}rows.push({y,put,v})}
  const t=x=>x.toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+' tỷ';
  $('cisum').innerHTML=`Sau <b>${n} năm</b>, vốn thành <b>${t(v)}</b>: bạn bỏ vào ${t(put)}, phần ${v>=put?'lãi':'lỗ'} là <b>${t(Math.abs(v-put))}</b>.`;
  $('cit').innerHTML='<thead><tr><th>Sau năm</th><th>Tiền đã bỏ vào</th><th>Giá trị</th><th>Lãi/lỗ cộng dồn</th></tr></thead><tbody>'+rows.map(x=>`<tr><td>${x.y}</td><td>${t(x.put)}</td><td>${t(x.v)}</td><td class="${cls(x.v-x.put)}">${t(x.v-x.put)}</td></tr>`).join('')+'</tbody>';
}
for(const id of['ciA','ciR','ciN','ciM'])$(id).oninput=calc;

/* RR trung bình = R bình quân của lệnh thắng so với lệnh thua; R = lãi/lỗ sau phí chia mức rủi ro ban đầu */
function rrText(t){const f=x=>vn(x,2),avg=a=>a.reduce((s,x)=>s+x.R,0)/a.length,w=t.filter(x=>x.R>0),l=t.filter(x=>x.R<=0);
  if(!w.length||!l.length||!(avg(l)<0))return'–';
  return`1 : ${f(avg(w)/-avg(l))}<em>Lãi TB +${f(avg(w))}R · lỗ TB ${f(avg(l))}R · mỗi lệnh ${avg(t)>=0?'+':''}${f(avg(t))}R</em>`}
function show(){
  $('out').hidden=false;const{s,sb,eq,trades}=res,end=eq[eq.length-1],win=trades.filter(t=>t.R>0).length;
  res.brief=s.years<1;verdict();
  const cells=[['Vốn cuối kỳ',money(end)],[rate(),`<span class="${cls(rateOf(s))}">${pc(rateOf(s),1)}</span>`],['Sụt giảm lớn nhất',pc(s.dd)],['Tỷ lệ lệnh thắng',trades.length?pc(win/trades.length):'–'],['Tỷ lệ RR trung bình',rrText(trades)],...(res.cfg.pyramid?[['Số lệnh',trades.length],['Giữ cùng lúc nhiều nhất',res.most+' lệnh'],['Vốn cần chuẩn bị nhiều nhất',money(res.need)],['Lãi/lỗ cả kỳ (số tiền)',money(end-res.need,1)]]:[['Số lệnh / bỏ vì hết tiền',vn(trades.length)+' / '+vn(res.skip-res.full)+(res.full?`<em>và ${vn(res.full)} lệnh bỏ vì mã đã chạm trần ${C.MA_MAX*100}% tài sản</em>`:'')]]),...(res.cfg.compound||res.brief?[]:[['Tổng lãi chia đều cho số năm',pc(s.avg,1)+'<em>Không so được với lãi suất ngân hàng hay lãi kép</em>']]),['Tỷ lệ giải ngân bình quân',pc(res.expo)]].map(([a,b])=>`<div class="kpi"><small>${a}</small><strong>${b}</strong></div>`);
  $('kpi').innerHTML=cells.slice(0,4).join('');$('kpi2').innerHTML=cells.slice(4).join('');
  if(res.cfg.pyramid)$('verdict').insertAdjacentHTML('beforeend',`<p><small>Vốn không giới hạn: mỗi lệnh ${money(res.unit)}, lệnh nhồi bằng đúng lệnh đầu, lãi để riêng. Lúc cần nhiều tiền nhất là ${money(res.need)}; đường vốn, tỷ lệ lãi, VNINDEX và mua-giữ đều tính trên số vốn này. Chưa tính lãi vay nếu phần thêm là tiền đi vay.</small></p>`);
  if(!res.cfg.compound&&!res.cfg.pyramid)$('verdict').insertAdjacentHTML('beforeend','<p><small>Không lãi kép: '+(res.cfg.solo?'mỗi lệnh mua tối đa bằng vốn ban đầu, lãi để riêng.':'1R luôn tính trên vốn gốc, kể cả khi đang lỗ; nhồi lệnh không giới hạn, hết tiền thì bỏ; tổng tiền đang mua không vượt vốn gốc, lãi để riêng.')+' Lãi từng năm tính trên vốn ban đầu, mức sụt tính trên tổng tài sản gồm cả lãi đã để riêng; VNINDEX cũng được đưa về đúng vốn ban đầu vào đầu mỗi năm để so cùng cách.</small></p>');
  $('ci').hidden=!res.cfg.compound||res.brief;$('rndcard').hidden=res.cfg.solo;$('rndout').textContent='';
  $('ciA').value=res.capital/1e9;$('ciR').value=(s.cagr*100).toFixed(1);calc();
  $('years').innerHTML='<thead><tr><th>Năm</th><th>'+esc(res.label)+'</th><th>VNINDEX</th><th>Chênh lệch</th></tr></thead><tbody>'+s.yr.map((y,i)=>{const b=sb&&sb.yr[i].r;return`<tr><td>${y.y}</td><td class="${cls(y.r)}">${pc(y.r,1)}</td><td>${sb?pc(b,1):'–'}</td><td class="${cls(y.r-b)}">${sb?pc(y.r-b,1):'–'}</td></tr>`}).join('')+'</tbody>';
  const names=Object.keys(res.series);
  $('bytk').innerHTML='<thead><tr><th>Mã</th><th>Số lệnh</th><th>Thắng</th><th>Tổng R</th><th>Lãi/lỗ (tỷ)</th></tr></thead><tbody>'+names.map(n=>{const a=trades.filter(t=>t.r.t===n),p=a.reduce((x,t)=>x+t.pnl,0),R=a.reduce((x,t)=>x+t.R,0);return{n,p,h:`<tr data-i="${esc(n)}"><td>${esc(n)}</td><td>${a.length}</td><td>${a.filter(t=>t.R>0).length}</td><td class="${cls(R)}">${vn(R,1,1)}</td><td class="${cls(p)}">${vn(p/1e9,2,1)}</td></tr>`}}).sort((a,b)=>b.p-a.p).map(x=>x.h).join('')+'</tbody>';
  const sorted=trades.slice().sort((a,b)=>b.r.buy-a.r.buy);res.sorted=sorted;
  $('trades').innerHTML='<thead><tr><th>Ngày mua</th><th class="l">Mã</th><th class="l">Điểm mua</th><th>Giá mua</th><th>Dừng lỗ</th><th>Số CP</th><th>Ngày bán cuối</th><th>Kết quả (R)</th><th>Lãi/lỗ (triệu)</th></tr></thead><tbody>'+sorted.map((t,i)=>`<tr data-i="${i}"><td>${fd(t.r.buy)}</td><td class="l">${esc(t.r.t)}</td><td class="l">${esc(t.r.kind)}</td><td>${vn(t.r.e,2)}</td><td>${vn(t.r.stop,2)}</td><td>${vn(t.q0)}</td><td>${t.open?'đang giữ':fd(t.r.sales[t.r.sales.length-1].d)}</td><td class="${cls(t.R)}">${vn(t.R,2,1)}</td><td class="${cls(t.pnl)}">${vn(t.pnl/1e6,1,1)}</td></tr>`).join('')+'</tbody>';
  $('ctk').innerHTML='';names.forEach(n=>$('ctk').add(new Option(n,n)));
  const solo=res.cfg.solo;$('solocard').hidden=$('bycard').hidden=solo;$('eqname').textContent=solo?'Robot giao dịch '+res.label:'Danh mục robot';
  $('holdcard').hidden=!solo;if(solo)buildHold();else buildPerf();drawEq();drawHold();drawPerf();setTicker(names[0]);wide();
  /* câu tóm tắt cho người dùng trình đọc màn hình */
  $('eq').setAttribute('aria-label',`Biểu đồ đường vốn từ ${fd(res.dates[0])} đến ${fd(res.dates.at(-1))}: ${res.label} còn ${money(end)}, sụt nhiều nhất ${pc(s.dd)}`+(res.bench?`; VNINDEX còn ${money(res.bench.at(-1))}, sụt nhiều nhất ${pc(sb.dd)}`:'')+'.');
}
$('copy').onclick=()=>{const txt=[...$('trades').rows].map(r=>[...r.cells].map(c=>c.textContent).join('\t')).join('\n');
  const say=t=>{$('copy').textContent=t;setTimeout(()=>$('copy').textContent='Sao chép bảng',2500)};
  try{navigator.clipboard.writeText(txt).then(()=>say('Đã sao chép'),()=>say('Trình duyệt không cho sao chép'))}catch(e){say('Trình duyệt không cho sao chép')}};
$('bytk').onclick=e=>{const r=e.target.closest('tr[data-i]');if(r){$('px').closest('details').open=true;setTicker(r.dataset.i);$('px').scrollIntoView({block:'center'})}};
$('trades').onclick=e=>{const r=e.target.closest('tr[data-i]');if(!r)return;const t=res.sorted[+r.dataset.i];$('px').closest('details').open=true;setTicker(t.r.t,t);$('px').scrollIntoView({block:'center'})};

/* mở phần gập thì vẽ lại, vì lúc gập biểu đồ không có bề rộng */
for(const d of document.querySelectorAll('#out details'))d.addEventListener('toggle',()=>{if(d.open){drawPerf();drawPx();wide()}});

/* vẽ; chữ trong biểu đồ dùng cùng phông với trang */
const FONT=()=>getComputedStyle(document.body).fontFamily;
function canvas(el){const d=devicePixelRatio||1,W=el.clientWidth,H=+el.dataset.h||(el.dataset.h=el.getAttribute('height'),+el.dataset.h);el.width=W*d;el.height=H*d;el.style.height=H+'px';const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);x.font='11px '+FONT();return[x,W,H]}
function grid(x,W,lo,hi,Y,R,fmt){const u=Math.pow(10,Math.floor(Math.log10((hi-lo)/5||1))),g=[1,2,5,10].map(m=>m*u).find(v=>(hi-lo)/v<=6)||u*10;x.strokeStyle='#e8ecee';x.fillStyle='#66736f';x.lineWidth=1;
  for(let v=Math.ceil(lo/g)*g;v<=hi;v+=g){x.beginPath();x.moveTo(0,Y(v));x.lineTo(W-R,Y(v));x.stroke();x.fillText(fmt(v,g),W-R+5,Math.max(Y(v)+4,9))}}
const dp=g=>g<.095?2:g<1?1:0; /* số chữ số lẻ trên trục theo khoảng cách hai vạch */
function line(x,n,X,f,c,w){x.strokeStyle=c;x.lineWidth=w||1.6;x.beginPath();let on=false;for(let i=0;i<n;i++){const v=f(i);if(v==null||Number.isNaN(v)){on=false;continue}on?x.lineTo(X(i),v):x.moveTo(X(i),v);on=true}x.stroke()}
function drawEq(hi_){
  if(!res||$('v-backtest').hidden)return;const{dates,eq,bench,s,sb}=res,n=dates.length,R=52;
  {const a=eq.map(v=>v/1e9),b=bench&&bench.map(v=>v/1e9);const[x,W,H]=canvas($('eq'));let lo=Infinity,hi=-Infinity;for(const arr of[a,b])if(arr)for(const v of arr){lo=Math.min(lo,v);hi=Math.max(hi,v)}
    const X=i=>i/(n-1||1)*(W-R),Y=v=>H-18-(v-lo)/(hi-lo||1)*(H-26);grid(x,W,lo,hi,Y,R,(v,g)=>vn(v,dp(g))+' tỷ');years(x,dates,X,H);
    if(b)line(x,n,X,i=>Y(b[i]),'#b08a35');line(x,n,X,i=>Y(a[i]),'#0f7a5c',1.8);
    if(hi_!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(hi_),0);x.lineTo(X(hi_),H);x.stroke()}
  }
  const i=hi_??n-1;$('eqv').textContent=`${fd(dates[i])} · ${res.label} ${money(eq[i])} (sụt ${pc(s.under[i])})`+(bench?` · VNINDEX ${money(bench[i])} (sụt ${pc(sb.under[i])})`:'');
}
const atX=(el,e)=>Math.max(0,Math.min(res.dates.length-1,Math.round(e.offsetX/(el.clientWidth-52)*(res.dates.length-1))));
$('eq').onpointermove=e=>{if(res)drawEq(atX($('eq'),e))};
function years(x,dates,X,H){let last=-99;for(let i=1;i<dates.length;i++){const y=dates[i]/10000|0;if(y!==(dates[i-1]/10000|0)&&X(i)-last>38){x.fillText(y,X(i)-12,H-4);last=X(i)}}}

/* robot so với nắm giữ cổ phiếu (chế độ một mã) */
let H_=null;
function buildHold(){ /* mua và giữ: đã tính sẵn trong core.js, có phí mua */
  const t=res.label,cap=res.capital,d=res.dates;H_={hold:res.hold};
  const fx=v=>{const q=C.stats(d,v,res.cfg.compound?0:cap);return{end:v[v.length-1],rate:rateOf(q),dd:q.dd,worst:q.yr.reduce((m,y)=>y.r<m.r?y:m)}},a=fx(res.eq),b=fx(res.hold);
  $('holdtitle').textContent=`Giao dịch bằng robot so với mua và giữ ${t}`;$('hn1').textContent='Robot giao dịch '+t;$('hn2').textContent='Mua và giữ '+t;
  const safer=a.dd>b.dd,richer=a.end>b.end,p=v=>pc(Math.abs(v));
  $('hsum').innerHTML=`<b>${!safer?'Robot không an toàn hơn':a.end<cap?'Robot sụt ít hơn nhưng vẫn làm mất vốn':'Robot an toàn hơn'}</b>: lúc tệ nhất, robot mất ${p(a.dd)} so với đỉnh, còn nắm giữ ${esc(t)} mất ${p(b.dd)}. <b>${richer?'Robot cũng lãi nhiều hơn':'Nắm giữ lãi nhiều hơn'}</b>: vốn cuối kỳ ${money(a.end)} (robot) so với ${money(b.end)} (nắm giữ).`;
  const row=(n,x,y)=>`<tr><td>${n}</td><td>${x}</td><td>${y}</td></tr>`;
  $('hc').setAttribute('aria-label',`Biểu đồ robot giao dịch ${t} so với mua và giữ: robot còn ${money(a.end)}, mua và giữ còn ${money(b.end)}.`);
  $('ht').innerHTML=`<tr><th>Chỉ tiêu</th><th>Robot</th><th>Mua và giữ</th></tr>`+row('Vốn cuối kỳ',money(a.end),money(b.end))+row(rate(),pc(a.rate,1),pc(b.rate,1))+row('Sụt giảm lớn nhất từ đỉnh',pc(a.dd),pc(b.dd))+row('Năm tệ nhất',`${pc(a.worst.r,1)} (${a.worst.y})`,`${pc(b.worst.r,1)} (${b.worst.y})`);
}
const toMs=x=>Date.UTC(x/10000|0,(x/100|0)%100-1,x%100);
let dual=true;
function drawHold(hi_){
  if(!res||!res.cfg.solo||!H_||$('v-backtest').hidden)return;const[x,W,H]=canvas($('hc')),n=res.dates.length,R=dual?108:56,a=res.eq.map(v=>v/1e9),b=H_.hold.map(v=>v/1e9);
  const range=arr=>{let lo=Infinity,hi=-Infinity;for(const v of arr){lo=Math.min(lo,v);hi=Math.max(hi,v)}const p=(hi-lo)*.04||.05;return[lo-p,hi+p]};
  const rb=range(dual?b:a.concat(b)),ra=dual?range(a):rb,X=i=>i/(n-1||1)*(W-R),Yof=([lo,hi])=>v=>H-18-(v-lo)/(hi-lo)*(H-30),Ya=Yof(ra),Yb=Yof(rb);
  const axis=([lo,hi],Y,off,color,title,lines)=>{const u=Math.pow(10,Math.floor(Math.log10((hi-lo)/5))),g=[1,2,2.5,5,10].map(m=>m*u).find(v=>(hi-lo)/v<=7)||u*10,dp=g<.095?2:g<1?(Math.abs(g*10-Math.round(g*10))>1e-9?2:1):0;
    x.fillStyle=color;x.fillText(title,W-R+off,10);
    for(let v=Math.ceil(lo/g)*g;v<=hi;v+=g){if(Y(v)<18)continue;if(lines){x.strokeStyle='#e8ecee';x.lineWidth=1;x.beginPath();x.moveTo(0,Y(v));x.lineTo(W-R,Y(v));x.stroke()}x.fillText(vn(v,dp)+' tỷ',W-R+off,Y(v)+4)}};
  if(dual){axis(rb,Yb,6,'#2f80c9','Nắm giữ',true);axis(ra,Ya,58,'#0f7a5c','Robot',false)}else axis(rb,Yb,6,'#66736f','Vốn',true);
  x.fillStyle='#66736f';years(x,res.dates,X,H);
  line(x,n,X,i=>Yb(b[i]),dual?'rgba(47,128,201,.6)':'#2f80c9',1.3);line(x,n,X,i=>Ya(a[i]),'#0f7a5c',2);
  const i=hi_??n-1;if(hi_!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(i),0);x.lineTo(X(i),H);x.stroke()}
  $('hv').textContent=`${fd(res.dates[i])} · Robot ${money(res.eq[i])} · Nắm giữ ${money(H_.hold[i])}`;
}
const hcMove=e=>{if(res)drawHold(Math.max(0,Math.min(res.dates.length-1,Math.round(e.offsetX/($('hc').clientWidth-(dual?108:56))*(res.dates.length-1)))))};
$('hc').onpointermove=hcMove;
$('hscale').onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;dual=b.dataset.s==='2';
  for(const k of $('hscale').querySelectorAll('button'))k.setAttribute('aria-pressed',k===b);
  $('hnote').textContent=dual?'Hai đường đang dùng hai thang số khác nhau: dễ xem nhịp lên xuống, nhưng không so được độ cao thấp hay mức biến động mạnh yếu. Muốn so đúng tỷ lệ, hãy chọn “Cùng một thang”.':'Hai đường dùng chung một thang số, nên độ cao thấp và biên độ so được trực tiếp.';drawHold()};

/* hiệu suất từng cổ phiếu */
const COLORS=['#0f7a5c','#2f80c9','#e07b00','#7b4fa0','#c43d6b','#17a2a2','#8a6a4f','#31449b','#7a9a01','#4d6470','#b0568f','#5d3a1a'];
let lines=[],hidden=new Set();
function buildPerf(){
  const cap=res.capital;
  const align=(dates,eq)=>{let j=0,last=cap;return res.dates.map(d=>{while(j<dates.length&&dates[j]<=d)last=eq[j++];return last/cap-1})};
  const solo=Object.keys(res.series).map((t,i)=>{const r=C.run(active(),[t],robot,Object.assign({},res.cfg,{solo:true}));return{name:t,r,v:align(r.dates,r.eq),color:COLORS[i%COLORS.length],first:r.series[t].d.find(d=>d>=res.cfg.start)}});
  lines=solo.slice();
  lines.push({name:'Cả danh mục',v:align(res.dates,res.eq),color:'#0b2b22',wide:true});
  if(res.bench)lines.push({name:'VNINDEX',v:res.bench.map(x=>x/cap-1),color:'#b08a35',dash:true});
  $('pft').innerHTML='<tr><th>Mã</th><th>Vốn cuối kỳ</th><th>Lãi/lỗ</th><th>'+rate()+'</th><th>Sụt lớn nhất</th><th>Số lệnh</th><th>Lệnh thắng</th></tr>'+solo.map(l=>{const t=l.r.trades,win=t.filter(x=>x.pnl>0).length;return`<tr><td>${esc(l.name)}</td><td>${money(l.r.eq[l.r.eq.length-1])}</td><td class="${cls(l.v[l.v.length-1])}">${pc(l.v[l.v.length-1],1)}</td><td class="${cls(l.r.s.total)}">${pc(rateOf(l.r.s),1)}</td><td>${pc(l.r.s.dd)}</td><td>${t.length}</td><td>${t.length?pc(win/t.length):'–'}</td></tr>`}).join('');
  /* danh mục lớn: chỉ hiện đường cả danh mục và VNINDEX, bấm tên mã để hiện thêm */
  hidden=new Set(solo.length>12?solo.map(l=>l.name):[]);legend();
  $('pf').setAttribute('aria-label','Biểu đồ lãi lỗ từng mã: '+lines.slice(0,12).map(l=>`${l.name} ${pc(l.v[l.v.length-1],1)}`).join(', ')+(lines.length>12?'…':'')+'.');
}
function legend(){$('pflg').innerHTML=lines.map(l=>{const e=l.v[l.v.length-1];return`<button class="chip key${hidden.has(l.name)?' off':''}" data-n="${esc(l.name)}" aria-pressed="${!hidden.has(l.name)}"><i style="--c:${l.color}"></i>${esc(l.name)} ${pc(e,1)}${l.first>res.cfg.start+100?` <small>dữ liệu từ ${fd(l.first)}</small>`:''}</button>`}).join('')}
$('pflg').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const n=b.dataset.n;hidden.has(n)?hidden.delete(n):hidden.add(n);legend();drawPerf()};
function drawPerf(hi_){
  if(!res||res.cfg.solo||$('v-backtest').hidden||!$('pf').clientWidth)return;const[x,W,H]=canvas($('pf')),n=res.dates.length,R=52,show=lines.filter(l=>!hidden.has(l.name));
  let lo=0,hi=.1;for(const l of show)for(const v of l.v){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  const X=i=>i/(n-1||1)*(W-R),Y=v=>H-18-(v-lo)/(hi-lo)*(H-26);
  grid(x,W,lo,hi,Y,R,v=>vn(v*100)+'%');years(x,res.dates,X,H);
  x.lineWidth=1;x.strokeStyle='#9aa5a1';x.beginPath();x.moveTo(0,Y(0));x.lineTo(W-R,Y(0));x.stroke();
  for(const l of show){x.setLineDash(l.dash?[5,3]:[]);line(x,n,X,i=>Y(l.v[i]),l.color,l.wide?2.4:1.5)}x.setLineDash([]);
  const i=hi_??n-1;if(hi_!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(i),0);x.lineTo(X(i),H);x.stroke()}
  $('pfv').textContent=fd(res.dates[i])+' · '+show.map(l=>`${l.name} ${pc(l.v[i],1)}`).join(' · ');
}
$('pf').onpointermove=e=>{if(res)drawPerf(atX($('pf'),e))};

/* so với danh mục ngẫu nhiên: cùng số mã, cùng cài đặt, chọn bừa trong các mã có sẵn của trang */
$('rnd').onclick=async()=>{
  if(!res||res.cfg.solo)return;const me=res,k=Math.min(10,Math.max(1,Object.keys(res.series).length)),N=100,out=$('rndout'),live=()=>res===me;
  $('rnd').disabled=true;out.textContent='Đang lấy giá…';
  try{const pool=[...new Set([...document.querySelectorAll('#pre-many [data-p]')].flatMap(b=>b.dataset.p.split(' ')).concat(Object.keys(data)))].filter(t=>t&&t!=='VNINDEX'),D=active();
    if(src!=='fiin')await more(pool);const ok=pool.filter(t=>D[t]&&D[t].d.length>=(robot.min||150));
    if(ok.length<k*2)throw new Error('Chưa đủ mã để thử. Hãy kiểm tra mạng rồi bấm lại.');
    const rows=[];for(let n=0;n<N&&live();n++){const p=ok.slice(),pick=[];for(let i=0;i<k;i++)pick.push(p.splice(Math.floor(Math.random()*p.length),1)[0]);
      try{const r=C.run(D,pick,robot,Object.assign({},me.cfg,{san:sanOf(pick)}));rows.push([rateOf(r.s),r.sb?rateOf(r.sb):NaN])}catch(e){}
      if(n%4===3){out.textContent=`Đang thử ${n+1}/${N} danh mục…`;await new Promise(r=>setTimeout(r,0))}}
    if(live()){const a=rows.map(r=>r[0]).sort((x,y)=>x-y),mine=rateOf(me.s),win=rows.filter(r=>r[0]>r[1]).length;
      out.innerHTML=`<b>${vn(win/rows.length*100)}%</b> trong ${rows.length} danh mục ${k} mã ngẫu nhiên hơn VNINDEX. Mức giữa là <b>${pc(a[a.length>>1],1)}</b>${res.brief?' cả kỳ':' mỗi năm'}, danh mục của bạn là <b>${pc(mine,1)}</b>, cao hơn ${vn(a.filter(x=>x<mine).length/a.length*100)}% số danh mục ngẫu nhiên.`}
  }catch(e){if(live())out.textContent=e.message}
  $('rnd').disabled=false};

/* biểu đồ giá */
let P=null,start=0,span=160,hover=null;
function setTicker(t,trade){
  if(!res.series[t])return;$('ctk').value=t;
  const I=robot.indicators(res.series[t]),idx=new Map(I.D.map((d,i)=>[d,i])),lots=res.trades.filter(q=>q.r.t===t);
  P={I,idx,lots,sel:trade||lots[lots.length-1]};span=150;start=trade?idx.get(trade.r.buy)-90:I.D.length; /* bấm một lệnh thì mở ở lệnh đó, còn lại mở ở ngày mới nhất */
  $('px').setAttribute('aria-label',`Biểu đồ giá ${t}, ${lots.length} lệnh mua, phiên cuối ${fd(I.D.at(-1))} đóng cửa ${vn(I.C.at(-1),2)}.`);clamp();drawPx();
}
$('ctk').onchange=e=>setTicker(e.target.value);
const clamp=()=>{const N=P.I.D.length;span=Math.max(30,Math.min(N,span));start=Math.max(0,Math.min(N-span+10,start))};
function drawPx(){
  if(!P||$('v-backtest').hidden||!$('px').clientWidth)return;const[x,W,H]=canvas($('px')),I=P.I,N=I.D.length,R=50,s=(W-R)/span,X=i=>(i-start+.5)*s;
  const a=Math.max(0,Math.floor(start)),b=Math.min(N,Math.ceil(start+span));let lo=Infinity,hi=-Infinity;for(let i=a;i<b;i++){lo=Math.min(lo,I.L[i]);hi=Math.max(hi,I.H[i])}
  const pad=(hi-lo)*.09||1;lo-=pad;hi+=pad;const Y=v=>(H-20)*(1-(v-lo)/(hi-lo));grid(x,W,lo,hi,Y,R,v=>vn(v,v<10?2:1));
  let last=-99;for(let i=Math.max(1,a);i<b;i++){const m=I.D[i]/100|0;if(m!==(I.D[i-1]/100|0)&&X(i)-last>60){x.fillText((m%100)+'/'+(m/100|0),X(i)-18,H-5);last=X(i)}}
  x.save();x.beginPath();x.rect(0,0,W-R,H-20);x.clip();
  for(let i=Math.max(1,a);i<b;i++){if(Number.isNaN(I.sa[i-1]+I.sb[i-1]))continue;x.fillStyle=I.sa[i]>=I.sb[i]?'rgba(15,122,92,.13)':'rgba(138,106,79,.15)';x.beginPath();x.moveTo(X(i-1),Y(I.sa[i-1]));x.lineTo(X(i),Y(I.sa[i]));x.lineTo(X(i),Y(I.sb[i]));x.lineTo(X(i-1),Y(I.sb[i-1]));x.fill()}
  for(let i=a;i<b;i++){const up=I.C[i]>=I.O[i];x.strokeStyle=x.fillStyle=up?'#139a75':'#d0453a';x.lineWidth=1;x.beginPath();x.moveTo(X(i),Y(I.H[i]));x.lineTo(X(i),Y(I.L[i]));x.stroke();const w=Math.max(1,s*.7);x.fillRect(X(i)-w/2,Y(Math.max(I.O[i],I.C[i])),w,Math.max(1,Math.abs(Y(I.O[i])-Y(I.C[i]))))}
  for(const[k,c]of[['e34','#2f80c9'],['e89','#e07b00'],['e200','#7b4fa0']])line(x,b-a,j=>X(a+j),j=>Y(I[k][a+j]),c,1.3);
  const tri=(px,py,dir,c,z)=>{x.fillStyle=c;x.beginPath();x.moveTo(px,py);x.lineTo(px-z,py+dir*z*1.6);x.lineTo(px+z,py+dir*z*1.6);x.fill()};
  for(const q of P.lots){const i=P.idx.get(q.r.buy),c={EMA34:'#0f7a5c',EMA89:'#b08a35',EMA200:'#7b4fa0',KUMO:'#d1589a','Hỗ trợ':'#17a2a2'}[q.r.kind];if(i>=a&&i<b)tri(X(i),Y(I.L[i])+4,1,c,q===P.sel?8:5)}
  /* mũi tên bán của mọi lệnh, kèm phần trăm (tính trên số cổ phiếu của lệnh đó); lệnh đang chọn được vẽ to hơn */
  const q=P.sel,placed=[],font=x.font;x.textAlign='center'; /* placed: chỗ đã có mũi tên và nhãn, để nhãn sau không đè lên */
  for(const t of P.lots)for(const z of t.r.sales){const j=P.idx.get(z.d);if(j<a||j>=b)continue;const on=t===q,z0=on?7:5,tall=z0*1.6+13;let py=Y(I.H[j])-4;
    for(let k=0;k<placed.length;k++){const p=placed[k];if(Math.abs(p.x-X(j))<27&&py>p.y-p.h&&py-tall<p.y){py=p.y-p.h;k=-1}}py=Math.max(py,z0*1.6+12);placed.push({x:X(j),y:py,h:tall});
    tri(X(j),py,-1,'#5f4735',z0);x.font=(on?'600 ':'')+'10px '+FONT();x.fillStyle='#5f4735';x.fillText(Math.round(z.f*100)+'%',X(j),py-z0*1.6-2)}
  x.textAlign='left';x.font=font;
  if(hover!=null&&hover>=a&&hover<b){x.strokeStyle='#9aa5a1';x.beginPath();x.moveTo(X(hover),0);x.lineTo(X(hover),H);x.stroke()}
  x.restore();const i=hover!=null&&hover>=a&&hover<b?hover:b-1,f=v=>vn(v,2);
  let t=`${fd(I.D[i])} · Mở ${f(I.O[i])} · Cao ${f(I.H[i])} · Thấp ${f(I.L[i])} · Đóng ${f(I.C[i])} · EMA34 ${f(I.e34[i])} · EMA89 ${f(I.e89[i])} · EMA200 ${f(I.e200[i])}`+(I.rsi&&!isNaN(I.rsi[i])?` · RSI ${vn(I.rsi[i])}`:'');
  if(q)t+=` | Lệnh ${fd(q.r.buy)}: `+(q.r.sales.map(z=>`${fd(z.d)} ${z.why} tại ${f(z.px)}`).join('; ')||'đang giữ');
  $('ohlc').textContent=t;
}
function zoom(k,at){const i=start+at*span;span*=k;clamp();start=i-at*span;clamp();drawPx()}
$('zi').onclick=()=>P&&zoom(.7,.5);$('zo').onclick=()=>P&&zoom(1.4,.5);$('za').onclick=()=>{if(!P)return;start=0;span=P.I.D.length;drawPx()};
const el=$('px'),pts=new Map();let moved=0;
el.addEventListener('wheel',e=>{if(!P||!(e.ctrlKey||e.shiftKey))return;e.preventDefault();zoom((e.deltaY||e.deltaX)>0?1.15:.87,e.offsetX/(el.clientWidth-50))},{passive:false});
el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);pts.set(e.pointerId,e.offsetX);moved=0};
el.onpointermove=e=>{if(!P)return;const s=(el.clientWidth-50)/span,o=pts.get(e.pointerId);hover=Math.floor(start+e.offsetX/s);
  if(o!=null){if(pts.size===2){const q=[...pts].find(v=>v[0]!==e.pointerId)[1],d0=Math.abs(o-q),d1=Math.abs(e.offsetX-q);pts.set(e.pointerId,e.offsetX);moved=9;if(d0>5&&d1>5){zoom(d0/d1,.5);return}}
    else{start-=(e.offsetX-o)/s;moved+=Math.abs(e.offsetX-o);pts.set(e.pointerId,e.offsetX);clamp()}}drawPx()};
el.onpointerup=el.onpointercancel=e=>{pts.delete(e.pointerId);if(e.type==='pointerup'&&moved<5&&P&&P.lots.length){const s=(el.clientWidth-50)/span,i=start+e.offsetX/s;const q=P.lots.reduce((m,t)=>Math.abs(P.idx.get(t.r.buy)-i)<Math.abs(P.idx.get(m.r.buy)-i)?t:m);if(Math.abs(P.idx.get(q.r.buy)-i)<=Math.max(2,8/s)){P.sel=q;drawPx()}}};
addEventListener('resize',()=>{wide();drawEq();drawHold();drawPerf();drawPx()});addEventListener('hashchange',route);

/* dữ liệu */
let dcaFail='';const tried=new Set(); /* tried: các mã tab Mua gom đã thử tải */
window.GQ={data:active,known:t=>known(t),last:()=>{const x=active().VNINDEX;return x?x.d[x.d.length-1]:0},fix:()=>src==='fiin'?'':$('fix').value,
  /* tab Mua gom: trả true nếu đã đủ giá, nếu chưa thì tự lấy thêm (data/ma/ hoặc Fiin) rồi tính lại */
  need(codes,say){const list=[...codes,'VNINDEX'];
    if(src!=='fiin'){
      if(!isSample||!Object.keys(data).length||codes.every(t=>data[t]||tried.has(t)))return true;
      say('Đang tải thêm dữ liệu…');more(codes).then(()=>{codes.forEach(t=>tried.add(t));DCA.refresh()});return false}
    if(FIIN.has(list))return true;
    if(dcaFail===list.join()){return false}
    say('Đang lấy dữ liệu từ Fiin…');FIIN.ensure(list,say).then(()=>{dcaFail='';dstat()},e=>{dcaFail=list.join();say(e.message+' Bạn có thể đổi sang nguồn CafeF ở mục Dữ liệu.')});return false},
  retry(){dcaFail='';tried.clear()}};
/* Fiin chỉ gọi được khi trang mở trên claude.ai */
const canFiin=()=>!!(window.claude&&window.claude.use);
function setSrc(v){
  src=v;dcaFail='';try{localStorage.setItem('gqsrc',v)}catch(e){}
  res=null;P=null;$('out').hidden=true;dstat();run();
}
function dstat(){window.DCA&&setTimeout(DCA.refresh,0);const n=Object.keys(data).filter(t=>t!=='VNINDEX'),last=Math.max(...Object.values(data).map(s=>s.d[s.d.length-1]));
  $('srcname').textContent=$('dsrcname').textContent=srcName();
  for(const b of $('src').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.src===src);
  $('refiin').hidden=src!=='fiin';
  const f=FIIN.data(),fn=Object.keys(f);
  $('srcstat').textContent=src!=='fiin'?isSample?'Đang chạy bằng giá tự động từ CafeF.':'Đang chạy bằng file giá bạn đã tải lên. Giá này không tự cập nhật.':'Đang chạy bằng Fiin. '+(fn.length?`Đã lấy ${fn.length} mã, đến ${fd(Math.max(...fn.map(t=>f[t].d[f[t].d.length-1])))}. Nến hôm nay chỉ được tính sau 15:00.`:'Giá sẽ được lấy khi bạn chạy backtest.');
  const now=Object.values(active()),end=now.length?(active().VNINDEX||now.reduce((a,b)=>b.d[b.d.length-1]>a.d[a.d.length-1]?b:a)).d.at(-1):0;
  $('srcdate').textContent=$('dsrcdate').textContent=end?` · giá đến hết phiên ${fd(end)}${src!=='fiin'&&!isSample?' (file bạn đã tải lên, không tự cập nhật)':''}`:'';
  $('auto').hidden=$('dauto').hidden=$('reset').hidden=isSample;$('src').hidden=!canFiin();
  if(!n.length)return;
  const list=isSample&&all?Object.keys(all.ma):n;
  $('dstat').textContent=isSample&&all?`Có sẵn giá của ${vn(list.length)} mã trên ${['HOSE','HNX','UPCOM'].filter(s=>Object.values(all.ma).includes(s)).join(', ')} và VNINDEX, đến ${fd(all.ngay)}. Giá tự cập nhật sau mỗi phiên.`:`${isSample?'Có sẵn giá của':'File của bạn có'} ${vn(n.length)} mã${data.VNINDEX?' và VNINDEX':', chưa có VNINDEX'}, đến ${fd(last)}.`;
  $('tklist').innerHTML=list.length<3000?list.sort().map(t=>`<option value="${esc(t)}">`).join(''):''}
let extra,all=null,allJob=null; /* all: danh sách mọi mã có giá (HOSE, HNX, UPCOM), mỗi mã một file trong data/ma/ */
const allCodes=()=>allJob=allJob||fetch('data/ma/danh-sach.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error();return r.json()}).then(x=>{delete x.ma.VNXALL;all=x;dstat()}).catch(()=>{allJob=null});
/* chỉ tải mã nào người xem gõ, để trang mở nhanh; chưa có data/ma/ thì dùng top50.json như trước */
async function more(list){if(!isSample||!list.some(t=>!data[t]))return;
  await allCodes();
  if(all){const to=data;await Promise.all(list.filter(t=>!to[t]&&Object.hasOwn(all.ma,t)).map(async t=>{try{const r=await fetch(`data/ma/${t}.json`,{cache:'no-cache'});if(!r.ok)throw new Error();const s=await r.json();if(!to[t])to[t]=s}catch(e){}}));return}
  try{extra=extra||fetch('data/top50.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error();return r.json()});const x=await extra;for(const t in x)if(!data[t])data[t]=x[t]}catch(e){extra=null}}
async function sample(){const r=await fetch('data/sample.json',{cache:'no-cache'});if(!r.ok)throw new Error();data=await r.json();isSample=true;tried.clear()}
/* bộ đọc Excel nặng gần 900 KB, chỉ tải khi có người mở file Excel */
const excel=()=>window.XLSX?null:new Promise(ok=>{const s=document.createElement('script');s.src='js/xlsx.full.min.js';s.onload=s.onerror=ok;document.head.append(s)});
async function load(files){
  if(!files.length)return;const maps={};
  try{if(files.some(f=>/\.xlsx?$/i.test(f.name)))await excel();
    for(const f of files){$('dstat').textContent='Đang đọc '+f.name+'…';await new Promise(r=>setTimeout(r,30));
      if(/\.xlsx?$/i.test(f.name)){if(!window.XLSX)throw new Error('Chưa tải được bộ đọc Excel. Hãy kiểm tra mạng hoặc lưu file thành CSV.');
        const wb=XLSX.read(await f.arrayBuffer(),{type:'array'}); /* không dùng cellDates: ngày sẽ bị lùi 1 hôm ở múi giờ Việt Nam; toDate tự đổi số ngày của Excel */
        for(const n of wb.SheetNames)C.addRows(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1}),wb.SheetNames.length>1?n:f.name.replace(/\.\w+$/,''),maps)}
      else C.parseCSV(await f.text(),f.name.replace(/\.\w+$/,''),maps)}
    const packed=C.pack(maps);if(!Object.keys(packed).length)throw new Error('File không có dòng giá nào đọc được.');
    data=C.merge(isSample?{}:data,packed);isSample=false;src='cafef';try{localStorage.setItem('gqsrc',src)}catch(e){}
    res=null;P=null;$('out').hidden=true;$('msg').textContent='Đã có dữ liệu mới từ file của bạn. Bấm “Chạy thử”.';dstat();
    try{await idb('readwrite',o=>o.put(data,'data'))}catch(e){$('dstat').textContent+=' Trình duyệt không lưu được, lần sau bạn cần tải lại.'}
  }catch(e){$('dstat').textContent=e.message}
}
$('files').onchange=e=>load([...e.target.files]);
const dz=$('drop');dz.ondragover=e=>{e.preventDefault();dz.classList.add('over')};dz.ondragleave=()=>dz.classList.remove('over');dz.ondrop=e=>{e.preventDefault();dz.classList.remove('over');load([...e.dataTransfer.files])};
$('auto').onclick=$('dauto').onclick=$('reset').onclick=async()=>{try{await idb('readwrite',o=>o.delete('data'))}catch(e){}await sample();setSrc('cafef')};
$('src').onclick=e=>{const b=e.target.closest('[data-src]');if(b&&b.dataset.src!==src)setSrc(b.dataset.src)};
$('refiin').onclick=async()=>{await FIIN.clear();setSrc('fiin')};

const OLD_FIX='BSR, 2025-01-17, 0.61115, lọc râu\nVND, 2021-09-06, bỏ'; /* bản mặc định cũ còn lưu ở máy người xem */
(async function init(){
  const v=store.get();if(v.tickers&&v.tickers.length)tickers=v.tickers;for(const k of['capital','risk','start','slip','vol'])if(v[k])$(k).value=v[k];$('fix').value=v.fix==null||v.fix===OLD_FIX?C.DEFAULT_FIX:v.fix;if(v.compound)$('compound').value=v.compound;if(ROBOTS.some(r=>r.id===v.robot))$('robot').value=v.robot;buildParams(v.params);$('adv').open=!isDef(readParams());$('opts').open=$('adv').open||+$('slip').value>0||+$('vol').value>0;
  if(v.one)one=v.one;setMode(v.mode||(tickers.length===1?'one':'many'));if(mode==='one'&&!v.one)one=tickers[0];chips();
  chips();vdate();route();
  try{const saved=await idb('readonly',o=>o.get('data'));if(saved){data=saved;isSample=false}}catch(e){}
  try{src=localStorage.getItem('gqsrc')==='fiin'&&canFiin()?'fiin':'cafef'}catch(e){}
  try{if(isSample)await sample()}catch(e){if(src!=='fiin'){$('msg').textContent='Chưa tải được giá. Hãy kiểm tra mạng rồi mở lại trang, hoặc dùng file giá riêng ở mục Dữ liệu.';return}}
  await FIIN.ready;dstat();run();if(isSample)allCodes()
})();
})();
