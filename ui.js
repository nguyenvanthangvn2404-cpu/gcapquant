(function(){
const $=id=>document.getElementById(id),C=window.Core;
let data={},isSample=true,runNo=0,busy=false,tickers=['HAH','HPG','MBB','TCB','NLG'],res=null,robot=ROBOTS[0];
const store={get(){try{return JSON.parse(localStorage.getItem('gq'))||{}}catch(e){return{}}},set(v){try{localStorage.setItem('gq',JSON.stringify(v))}catch(e){}}};
/* có file riêng đã lưu thì chờ đọc lâu hơn, vì file cả thị trường khá nặng */
const owned=v=>{try{return v===undefined?localStorage.getItem('gqf')==='1':v?localStorage.setItem('gqf','1'):localStorage.removeItem('gqf')}catch(e){return false}};
function idb(mode,fn){return new Promise((ok,no)=>{setTimeout(()=>no(new Error('lâu')),mode==='readonly'&&!owned()?4000:60000); /* có trình duyệt chặn kho lưu mà không báo lỗi */
  const o=indexedDB.open('gcapquant',1);o.onupgradeneeded=()=>o.result.createObjectStore('k');o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('k',mode),r=fn(t.objectStore('k'));t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error)}})}
const fd=d=>String(d).replace(/(\d{4})(\d\d)(\d\d)/,'$3/$2/$1');
/* mọi con số hiện ra đều theo kiểu Việt Nam: 52.500 và 25,84. s: thêm dấu cộng cho số dương */
const vn=(v,n=0,s)=>(Math.abs(v)*10**n<.5&&(v=0),s&&v>0?'+':'')+v.toLocaleString('vi-VN',{minimumFractionDigits:n,maximumFractionDigits:n}),pc=(v,s)=>vn(v*100,1,s)+'%';
const money=(v,s)=>v&&Math.abs(v)<1e8?vn(v/1e6,1,s)+' triệu':vn(v/1e9,2,s)+' tỷ',cls=v=>v>=0?'up':'down';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* chuyển trang */
function route(){const v=['backtest','coin','du-lieu','mua-gom'].includes(location.hash.slice(1))?location.hash.slice(1):'robot';
  for(const s of['backtest','robot','coin','du-lieu','mua-gom'])$('v-'+s).hidden=s!==v;
  document.querySelectorAll('nav a').forEach(a=>a.dataset.v===v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  document.title={backtest:'Chạy thử chiến lược',coin:'Chạy thử giao dịch coin','mua-gom':'Mua gom tích sản','du-lieu':'Dữ liệu',robot:'Chiến lược'}[v]+' · GCAPQuant';
  if(v==='mua-gom')window.DCA&&DCA.refresh();
  if(v==='coin')window.COIN&&COIN.open();
  if(v==='backtest'&&res){drawEq();drawHold();drawPerf();drawPx()}}
ROBOTS.forEach(r=>$('robot').add(new Option(r.name,r.id)));$('robot').closest('label').hidden=ROBOTS.length<2; /* chỉ có một chiến lược thì không cần ô chọn */

/* ô ngày hiện theo ngôn ngữ của trình duyệt, nên ghi lại ngày kiểu Việt Nam ngay bên cạnh */
const viet=/^vi/i.test(navigator.language); /* trình duyệt tiếng Việt thì ô ngày đã đúng kiểu */
const showDate=i=>{if(viet)return;let e=i.nextElementSibling;if(!e||e.className!=='vd'){e=document.createElement('em');e.className='vd';i.after(e)}e.textContent=i.value?i.value.split('-').reverse().join('/'):''};
const vdate=window.VDATE=()=>document.querySelectorAll('input[type=date]').forEach(showDate);
document.addEventListener('input',e=>{if(e.target.type==='date')showDate(e.target)});
/* bảng rộng hơn màn hình thì hiện chữ nhắc kéo ngang */
const wide=window.WIDE=()=>document.querySelectorAll('.scroll').forEach(b=>b.classList.toggle('wide',b.scrollWidth>b.clientWidth+2));

/* chọn kiểu backtest và mã */
let mode='many',one='HPG';
const picked=()=>mode==='one'?(one?[one]:[]):tickers;
/* đổi mã khi đang xem kết quả: nhắc bấm chạy lại */
const changed=()=>{if(res||busy)$('msg').textContent='Mã đã đổi. Bấm Chạy thử để tính lại.'};
function chips(){$('chips').innerHTML=picked().map(t=>`<button class="chip" data-t="${esc(t)}" aria-label="Bỏ mã ${esc(t)}">${esc(t)} ×</button>`).join('');hint()}
function hint(){
  const slip=+$('slip').value||0,num=v=>String(v).replace('.',',');
  $('optstate').textContent='('+(mode==='one'?'':`rủi ro ${num($('risk').value)}% mỗi lệnh, ${$('compound').value==='1'?'có':'không'} lãi kép, `)+`trượt giá ${num(slip)}%)`;
  $('cost').textContent=slip>0?`Đã tính phí 0,15% mỗi lần mua, bán, thuế 0,1% khi bán và trượt giá ${num(slip)}% mỗi lần.`:'Đã tính phí 0,15% mỗi lần mua, bán và thuế 0,1% khi bán. Chưa tính trượt giá: ngoài đời thường mua cao hơn, bán thấp hơn một chút. Muốn sát hơn, đặt trượt giá 0,5% trong Tuỳ chọn thêm.';
  const cap=+$('capital').value,r=+$('risk').value,n=tickers.length,solo=mode==='one';
  $('modehint').innerHTML=solo?'Gặp tín hiệu nào cũng mua, mỗi lệnh đúng số tiền ở trên, lãi để riêng. Lúc giữ nhiều lệnh cùng lúc, tổng tiền cần có thể <b>gấp nhiều lần</b> số đã nhập và rủi ro cũng tăng theo.'+(cap>0?` Đang đặt <b>${money(cap*1e9)}</b> mỗi lệnh.`:'')
    :(n<1?'Chưa chọn mã nào. ':`Đang chọn <b>${n} mã</b>${n>1?', dùng chung một số vốn':''}. `)+(cap>0&&r>0?`Mỗi lệnh dự tính lỗ khoảng ${num(r)}% tài sản nếu bán được đúng giá cắt lỗ, lúc đầu là <b>${vn(cap*r*10,cap*r<1?1:0)} triệu đồng</b>. Có lúc lỗ nhiều hơn.`:'')+(C.MA_MAX<1?` Mỗi mã chiếm tối đa ${C.MA_MAX*100}% tài sản${n&&n*C.MA_MAX<1?`, nên với ${n} mã luôn còn khoảng ${Math.round((1-n*C.MA_MAX)*100)}% tiền mặt`:''}.`:'');
}
function setMode(m){
  mode=m;const solo=m==='one';
  $('compound').closest('label').hidden=solo; /* một mã: vốn không giới hạn, không có lãi kép */
  $('caplab').textContent=solo?'Tiền mỗi lệnh (tỷ đồng)':'Vốn (tỷ đồng)';
  document.querySelectorAll('.modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
  $('riskf').hidden=$('pre-many').hidden=solo;$('pre-one').hidden=!solo;
  $('tklab').textContent=solo?'Mã cổ phiếu (gõ mã rồi nhấn Enter)':'Các mã trong danh mục (gõ từng mã rồi nhấn Enter)';
  $('tk').placeholder=solo?'VD: HPG':'Thêm mã…';$('tk').value='';chips();
}
/* mã có trong danh sách không: true, false, hoặc undefined khi chưa biết (chưa tải được danh sách, hay đang dùng file riêng) */
const known=t=>data[t]?true:isSample&&all?Object.hasOwn(all.ma,t):undefined;
let refused=''; /* mã vừa bị từ chối, báo một lần cùng kết quả */
function addTk(v){let list=v.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const no=list.filter(t=>known(t)===false||t==='VNINDEX');if(no.length){list=list.filter(t=>!no.includes(t));$('msg').textContent=refused=`Không tìm thấy mã ${some(no,t=>t.slice(0,12),8)}. Kiểm tra lại mã đã gõ.${mode==='one'&&one&&!list.length?` Vẫn đang chọn mã ${one}.`:''}`}
  if(list.length){if(!no.length)changed();if(mode==='one')one=list[list.length-1];else list.forEach(t=>{if(!tickers.includes(t))tickers.push(t)})}
  $('tk').value='';chips()}
$('tk').onkeydown=e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();addTk(e.target.value)}};
$('tk').onchange=e=>addTk(e.target.value);
$('chips').onclick=e=>{const t=e.target.dataset.t;if(!t)return;if(mode==='one')one='';else tickers=tickers.filter(x=>x!==t);changed();chips()};
$('capital').oninput=$('risk').oninput=hint;
/* đổi vốn, ngày, rủi ro, trượt giá hay thanh khoản thì tính lại ngay, giống khi đổi Cách tính lãi */
for(const k of['capital','risk','start','slip','vol'])$(k).onchange=()=>{hint();if(res||busy)run()};
document.querySelector('.modes').onclick=e=>{const b=e.target.closest('[data-m]');if(!b||b.dataset.m===mode)return;runNo++;busy=false;setMode(b.dataset.m);$('out').hidden=true;res=null;$('msg').textContent='Bấm Chạy thử để xem kết quả.'};
for(const box of document.querySelectorAll('.presets'))box.onclick=e=>{if(e.target.id==='rnd5')return random5();const p=e.target.dataset.p;if(p===undefined)return;if(mode==='one')one=p;else tickers=p?p.split(' '):[];chips();if(p)run(true);else fail('Chưa chọn mã nào.')};
/* 5 mã ngẫu nhiên từ mọi mã sàn HOSE đủ 201 phiên giá, kể cả mã đã ngừng giao dịch */
async function random5(){
  const no=++runNo;$('msg').textContent='Đang chọn 5 mã ngẫu nhiên…';await allCodes();if(no!==runNo)return;
  const pool=Object.keys(isSample&&all?all.ma:data).filter(t=>t!=='VNINDEX'&&(!(isSample&&all)||all.ma[t]==='HOSE')),got=[],min=curRobot().min||150;
  for(let k=0;k<8&&got.length<5&&pool.length;k++){const some=[];while(some.length<6&&pool.length)some.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);await more(some);for(const t of some)if(got.length<5&&data[t]&&recentRun(t).n>=min)got.push(t)}
  if(no!==runNo)return;
  if(!got.length)return fail('Chưa lấy được giá. Kiểm tra mạng rồi bấm lại.');
  tickers=got;chips();run(true)}

/* điều kiện vào lệnh */
const curRobot=()=>ROBOTS.find(r=>r.id===$('robot').value)||ROBOTS[0];
function buildParams(saved){$('params').innerHTML=(curRobot().params||[]).map(q=>`<label class="f">${q.label}<input type="number" step="0.5" min="${q.min}" max="${q.max}" data-k="${q.key}" value="${esc(saved&&saved[q.key]!=null?saved[q.key]:q.def)}"></label>`).join('');advState()}
function readParams(){const p={};for(const q of curRobot().params||[]){const t=$('params').querySelector(`[data-k="${q.key}"]`).value,n=+t;if(t===''||!(n>=q.min&&n<=q.max))return null;p[q.key]=n}return p}
const isDef=p=>(curRobot().params||[]).every(q=>p&&p[q.key]===q.def);
function advState(){const d=isDef(readParams());$('advstate').textContent=d?'(mặc định)':'(đã sửa)';$('advstate').className=d?'':'changed'}
$('params').oninput=advState;
$('pdef').onclick=()=>{buildParams();run()};
$('robot').onchange=()=>buildParams();

/* báo lỗi và cất kết quả cũ, để không nhầm kết quả cũ với lần chạy này */
function fail(t){runNo++;busy=false;$('out').hidden=true;res=null;$('msg').textContent=t}
/* chạy. go: người xem vừa bấm nút, chạy xong thì cuộn tới kết quả */
function run(go){
  if(!ready){$('msg').textContent='Đang tải giá…';return} /* tải xong trang tự chạy */
  if($('tk').value)addTk($('tk').value);
  const capital=+$('capital').value*1e9,risk=+$('risk').value/100,start=+$('start').value.replace(/-/g,''),slip=+$('slip').value/100,volMax=+$('vol').value/100;
  const list=picked().slice(),solo=mode==='one';
  if(!list.length){const t=refused;refused='';return fail(t||'Chưa chọn mã nào.')}
  if(!(capital>0))return fail(`${solo?'Tiền mỗi lệnh':'Vốn'} phải lớn hơn 0.`);
  if(!(start>=19900101))return fail('Ngày bắt đầu chưa đúng.');
  if(!solo&&!(risk>0)){$('opts').open=true;return fail('Rủi ro mỗi lệnh phải lớn hơn 0.')}
  if(!solo&&risk>.1){$('opts').open=true;return fail('Rủi ro mỗi lệnh tối đa 10%.')}
  if(!(slip>=0&&slip<=.05&&volMax>=0&&volMax<=1)){$('opts').open=true;return fail(slip>=0&&slip<=.05?'Giới hạn khối lượng phải từ 0 đến 100%.':'Trượt giá phải từ 0 đến 5%.')}
  const params=readParams();
  if(!params){$('opts').open=$('adv').open=true;return fail('Có ô điều kiện vào lệnh để trống hoặc nằm ngoài khoảng cho phép.')}
  const bad=C.badFix($('fix').value);if(bad.length)return fail(`Dòng sửa giá ở mục Dữ liệu chưa đúng: ${bad[0].slice(0,60)}. Mỗi dòng cần mã, ngày và hệ số (dùng dấu chấm thập phân), cách nhau bằng dấu phẩy.`);
  store.set({robot:$('robot').value,params,mode,one,tickers,capital:$('capital').value,risk:$('risk').value,compound:$('compound').value,start:$('start').value,slip:$('slip').value,vol:$('vol').value,fix:$('fix').value===C.DEFAULT_FIX?undefined:$('fix').value}); /* chỉ lưu khi người dùng tự sửa, để bản mặc định mới luôn được áp dụng */
  const no=++runNo,note=refused;refused='';busy=true;
  $('msg').textContent='Đang chạy…';
  setTimeout(async()=>{try{
    if(isSample&&!data.VNINDEX){try{await sample();dstat()}catch(e){throw new Error('Chưa tải được giá. Kiểm tra mạng rồi bấm Chạy thử lại.')}}
    await more(list);if(no===runNo){const gone=list.filter(t=>known(t)===false);if(gone.length){tickers=tickers.filter(t=>!gone.includes(t));if(gone.includes(one)&&solo)one='';chips()}} /* mã không có thì bỏ khỏi danh sách */
    if(no!==runNo)return;
    robot=ROBOTS.find(r=>r.id===$('robot').value);
    if(list.every(t=>!data[t]||recentRun(t).n<(robot.min||150)))throw new Error(lack(list,robot.min||150));
    const cfg={capital,risk,fee:.0015,tax:.001,start,fix:$('fix').value,solo,params,compound:!solo&&$('compound').value==='1',pyramid:solo,slip,volMax,san:sanOf(list)};
    res=C.run(data,list,robot,cfg);res.capital=res.need||capital;res.unit=capital;res.cfg=cfg;res.label=solo?list[0]:'Danh mục';show();
    const m=note?[note]:[],q=[];if(res.missing.length||res.short.length)m.push(lack([...res.missing,...res.short],res.min)+' Kết quả dưới đây không có các mã này.');
    const lastDay=isSample&&all?all.ngay:res.dates[res.dates.length-1],dead=Object.keys(res.series).filter(t=>toMs(lastDay)-toMs(res.series[t].d.at(-1))>30*864e5);
    const small=res.tiny&&res.trades.length?`${vn(res.tiny)} lệnh bị bỏ vì số tiền dành cho mỗi lệnh không đủ mua 100 cổ phiếu.`:'';if(small)q.push(small);
    if(dead.length)m.push(some(dead,t=>`${t} chỉ có giá tới ${fd(res.series[t].d.at(-1))}`)+'. Có thể đã ngừng giao dịch hoặc đổi mã.');
    /* q: lưu ý về dữ liệu, để trong phần gập dưới kết luận */
    const old=l=>{const c=isSample&&all&&all.cu&&all.cu[l.t];return c&&c[1]<=l.d?c[0]:''};
    const lateText=some(res.late,l=>`${l.t} từ ${fd(l.d)}${l.cut?' (trước đó có đoạn trống giá hơn 90 ngày)':old(l)?` (trước ở sàn ${old(l)})`:''}`,8);
    if(res.late.length)solo?m.push(`${lateText.replace(' từ ',' có giá từ ')} nên mọi con số, kể cả VNINDEX, đều tính từ ngày đó.`)
      :q.push(`Có giá muộn hơn ngày bắt đầu: ${lateText}. Trước đó phần vốn của các mã này nằm ở tiền mặt. Mã chuyển sàn không ghép giá ở sàn cũ, vì hai sàn có thể điều chỉnh giá khác nhau.`);
    if(!res.bench)m.push(res.ixShort?`VNINDEX trong file chỉ có giá từ ${fd(res.ixShort[0])} đến ${fd(res.ixShort[1])}, không đủ thời gian đang chạy nên chưa so được với thị trường.`:'File của bạn chưa có VNINDEX nên chưa so được với thị trường.');
    if(res.warn.length)q.push('Giá nhảy quá biên độ sàn, thường do nguồn chưa trừ đúng cổ tức: '+some(res.warn,w=>`${w.t} ${fd(w.d)} (${pc(w.x,1)})`,8)+'.');
    if(res.lack.length)q.push('Có phiên không có giá (không ai mua bán, hoặc nguồn thiếu), trang giữ giá phiên trước: '+some(res.lack.slice().sort((a,b)=>b.n-a.n),l=>`${l.t} ${l.n} phiên (gần nhất ${fd(l.d)})`,5)+'.');
    if(res.fake.length)q.push('Giá mở cửa bằng đúng giá sàn, nghi nguồn ghi sai nên robot không mua: '+some(res.fake,l=>`${l.t} ${l.n} phiên`,8)+'.');
    if(res.heavy)q.push(`${res.heavy} trong ${res.trades.length} lệnh mua hơn nửa khối lượng bình quân một phiên, ngoài đời khó mua đủ ở giá này. Có thể đặt giới hạn khối lượng trong Tuỳ chọn thêm. Khối lượng các năm cũ chưa điều chỉnh theo cổ tức nên chỉ gần đúng.`);
    if(res.thin)q.push(`${res.thin} lệnh bị giảm số cổ phiếu theo giới hạn khối lượng bạn đặt.`);if(res.dry)q.push(`${res.dry} lệnh bị bỏ vì giới hạn khối lượng bạn đặt không đủ mua 100 cổ phiếu.`);
    $('notes').hidden=!q.length;$('noten').textContent=`(${q.length})`;$('notel').innerHTML=q.map(x=>`<li>${esc(x)}</li>`).join('');
    if(!isDef(params))m.unshift('Điều kiện vào lệnh đã sửa: '+robot.params.filter(q=>params[q.key]!==q.def).map(q=>`${q.label.replace(' (%)','')} ${String(params[q.key]).replace('.',',')}% (mặc định ${q.def}%)`).join('; ')+'.');
    $('msg').textContent=m.join('\n');
    if(go===true)$(m.length?'msg':'out').scrollIntoView({behavior:'smooth',block:'start'}); /* có lời nhắc thì dừng ở lời nhắc */
  }catch(e){if(no!==runNo)return;$('out').hidden=true;res=null;$('msg').textContent=e.message;if(go===true)$('msg').scrollIntoView({block:'center'})}finally{if(no===runNo)busy=false}},20);
}
$('run').onclick=()=>run(true);
/* sàn của từng mã, để biết biên độ. Chưa có danh sách thì các mã có sẵn đều ở HOSE */
const sanOf=list=>Object.fromEntries(list.map(t=>[t,all?all.ma[t]:'HOSE']));
/* số phiên giá liền mạch gần nhất (thiếu quá 90 ngày thì robot chỉ dùng đoạn sau, giống GAP trong core.js) */
function recentRun(t){const d=data[t].d;let g=0;for(let i=1;i<d.length;i++)if(toMs(d[i])-toMs(d[i-1])>90*864e5)g=i;return{n:d.length-g,from:d[g]}}
/* liệt kê tối đa n mục, còn lại chỉ ghi số lượng */
const some=(a,f,n=12)=>a.slice(0,n).map(f).join(', ')+(a.length>n?` và ${a.length-n} mã khác`:'');
/* nói rõ vì sao mã chưa chạy được: không có mã, chưa tải được, hay chưa đủ phiên */
function lack(list,min){const no=list.filter(t=>!data[t]),few=list.filter(t=>data[t]&&recentRun(t).n<min),m=[],there=t=>isSample&&all&&Object.hasOwn(all.ma,t),lost=no.filter(there),none=no.filter(t=>!there(t));
  if(none.length)m.push(isSample&&all?`Không tìm thấy mã ${none.join(', ')}. Kiểm tra lại mã đã gõ.`:isSample?`Chưa tải được giá của ${none.join(', ')}. Kiểm tra mạng rồi thử lại sau ít phút.`:`File của bạn không có mã ${none.join(', ')}. Chọn mã có trong file, hoặc thêm file ở mục Dữ liệu.`);
  if(lost.length)m.push(`Chưa tải được giá của ${lost.join(', ')}. Kiểm tra mạng rồi bấm Chạy thử lại.`);
  if(few.length)m.push(few.map(t=>{const r=recentRun(t);return`${t} mới có ${r.n} phiên giá từ ${fd(r.from)}`}).join(', ')+`, cần ít nhất ${min} phiên.`);
  return m.join('\n')}
$('compound').onchange=()=>{hint();if(res||busy)run()};
/* lãi bình quân mỗi năm (tính theo lãi kép) là số chính. Chưa đủ một năm (brief) thì chỉ ghi lãi/lỗ của cả kỳ, không quy ra năm */
const rate=()=>res.brief?'Lãi/lỗ cả kỳ':'Lãi bình quân mỗi năm',rateOf=s=>res.brief?s.total:s.cagr;

/* kết luận: ba phép so đặt ngang nhau; chưa đủ căn cứ thì không nói hơn thua */
function verdict(){
  const{s,sb,trades,dates}=res,name=res.cfg.solo?'Robot mua bán '+esc(res.label):esc(res.label),end=res.eq[res.eq.length-1],keep=res.hold[res.hold.length-1],codes=Object.keys(res.series),span=`Từ ${fd(dates[0])} đến ${fd(dates[dates.length-1])}`;
  const doubt=[...new Set(res.doubt.map(w=>w.t))],big=trades.length&&res.heavy/trades.length>.5;
  const stop=!trades.length&&res.tiny?['Vốn chưa đủ để mua',`Có ${vn(res.tiny)} tín hiệu mua nhưng số tiền dành cho mỗi lệnh không đủ 100 cổ phiếu. Tăng ${res.cfg.solo?'tiền mỗi lệnh':'vốn'} rồi chạy lại.`]
    :!trades.length&&res.dry?['Giới hạn khối lượng quá thấp',`Có ${vn(res.dry)} tín hiệu mua nhưng giới hạn khối lượng không cho mua đủ 100 cổ phiếu. Nới giới hạn trong Tuỳ chọn thêm.`]
    :!trades.length?['Chưa có lệnh mua nào','Robot giữ tiền mặt suốt thời gian này nên chưa so được. Thử chọn ngày bắt đầu sớm hơn hoặc mã khác.']
    :doubt.length?[`Chưa kết luận được: giá ${esc(doubt.slice(0,5).join(', '))}${doubt.length>5?'…':''} nhảy bất thường`,`Các số dưới đây chưa đáng tin. Giá vượt biên độ sàn: ${res.doubt.slice(0,4).map(w=>`${esc(w.t)} ${fd(w.d)} ${pc(w.x,1)}`).join('; ')}. Thường do nguồn chưa trừ đúng cổ tức.`]
    :big?['Chưa kết luận được: vốn quá lớn so với thanh khoản',`${res.heavy} trong ${trades.length} lệnh mua hơn nửa khối lượng bình quân một phiên, ngoài đời khó mua đủ ở giá này. Thử giảm vốn hoặc đặt giới hạn khối lượng trong Tuỳ chọn thêm.`]
    :res.brief?['Chưa đủ một năm nên chưa kết luận','Thời gian ngắn thì kết quả phụ thuộc nhiều vào may rủi. Các số dưới đây là lãi lỗ cả kỳ, không quy ra năm.']:null;
  const per=res.brief?'':' mỗi năm',y=sb&&s.y3&&sb.y3,same=(a,b,f)=>f(a)===f(b)?0:a>b?1:-1,p1=v=>pc(v,1),all=sb&&same(rateOf(s),rateOf(sb),p1),near=y&&same(s.y3.r,sb.y3.r,p1),safe=same(end,keep,money),cmp=[]; /* so trên số đang hiện: 1 hơn, -1 thua, 0 ngang */
  if(sb)cmp.push(['So với VNINDEX, cả thời gian',pc(rateOf(s),1)+per,`VNINDEX ${pc(rateOf(sb),1)+per}`,all]);
  if(y)cmp.push([`So với VNINDEX, 3 năm gần nhất (từ ${fd(s.y3.from)})`,pc(s.y3.r,1)+' cả 3 năm',`VNINDEX ${pc(sb.y3.r,1)} cả 3 năm`,near]);
  cmp.push([`So với mua và giữ ${codes.length>1?'chính các mã này':esc(codes[0])}`,money(end),`Mua và giữ ${money(keep)}`,safe]);
  const w=x=>x>0?'hơn':x<0?'thua':'ngang',mixed=y&&near!==all,won=cmp.reduce((a,c)=>a+(c[3]+1)/2,0);
  const title=!sb?`${name} ${w(safe)} mua và giữ`:mixed?`${name} ${w(all)} VNINDEX tính cả thời gian, nhưng 3 năm gần nhất ${w(near)}`:all===safe?`${name} ${w(all)} cả VNINDEX lẫn mua và giữ`:`${name} ${w(all)} VNINDEX, ${w(safe)} mua và giữ`;
  res.stop=!!stop;const preset=!res.cfg.solo&&[...document.querySelectorAll('#pre-many [data-p]')].some(b=>b.dataset.p&&b.dataset.p.split(' ').sort().join()===[...tickers].sort().join());
  $('verdict').className='card'+(stop?' wait':won*2<cmp.length?' lose':'');
  $('verdict').innerHTML=`<b>${stop?stop[0]:title}</b>${stop?`<p>${stop[1]}</p>`:''}`
    +`<div class="cmp">${cmp.map(([t,x,z,k])=>`<div><small>${t}</small><strong>${x}</strong><span>${z}</span>${stop?'':`<i class="${k>0?'win':k<0?'loss':''}">${k>0?'Hơn':k<0?'Thua':'Ngang'}</i>`}</div>`).join('')}</div>`
    +`<p>${span}. Sụt giảm lớn nhất ${pc(s.dd)}${sb?`, VNINDEX ${pc(sb.dd)}`:''}.${sb?` Giá cổ phiếu đã gồm cổ tức còn VNINDEX thì chưa, nên thực tế ${stop||!all?`VNINDEX ${rateOf(sb)<0?'lỗ ít':'lãi cao'} hơn số ở trên`:all>0?'phần hơn VNINDEX nhỏ hơn số ở trên':'còn thua VNINDEX nhiều hơn số ở trên'}.`:''}</p>`+(preset?'<p>Danh mục mẫu lập khi đã biết mã nào tăng tốt hoặc dễ mua bán, ngày đó chưa ai biết. Làm thật thì nhiều khả năng lãi ít hơn.</p>':'');
}
/* máy tính lãi kép */
function calc(){
  const A=+$('ciA').value,r=+$('ciR').value/100,n=Math.floor(+$('ciN').value),M=+$('ciM').value/1000;
  if(!(A>=0&&M>=0&&r>-1&&r<=2&&n>=1&&n<=50)){$('cisum').textContent='Số năm từ 1 đến 50, vốn và tiền góp không được âm.';$('cit').innerHTML='';return}
  const m=Math.pow(1+r,1/12)-1,rows=[];let v=A,put=A;
  for(let y=1;y<=n;y++){for(let k=0;k<12;k++){v=v*(1+m)+M;put+=M}rows.push({y,put,v})}
  const t=x=>x.toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})+' tỷ';
  $('cisum').innerHTML=`Sau <b>${n} năm</b> có <b>${t(v)}</b>, trong đó tiền bỏ vào ${t(put)}, ${v>=put?'lãi':'lỗ'} <b>${t(Math.abs(v-put))}</b>.`;
  $('cit').innerHTML='<thead><tr><th>Sau năm</th><th>Tiền đã bỏ vào</th><th>Giá trị</th><th>Lãi/lỗ</th></tr></thead><tbody>'+rows.map(x=>`<tr><td>${x.y}</td><td>${t(x.put)}</td><td>${t(x.v)}</td><td class="${cls(x.v-x.put)}">${t(x.v-x.put)}</td></tr>`).join('')+'</tbody>';
}
for(const id of['ciA','ciR','ciN','ciM'])$(id).oninput=calc;

/* R = lãi/lỗ sau phí chia mức rủi ro ban đầu; so R bình quân của lệnh lãi với lệnh lỗ */
function rrText(t){const f=x=>vn(x,2),avg=a=>a.reduce((s,x)=>s+x.R,0)/a.length,w=t.filter(x=>x.R>0),l=t.filter(x=>x.R<=0);
  if(!w.length||!l.length||!(avg(l)<0))return'Chưa có';
  return`${f(avg(w)/-avg(l))} lần<em>Lệnh lãi được +${f(avg(w))}R, lệnh lỗ mất ${f(-avg(l))}R, bình quân mỗi lệnh ${avg(t)>=0?'+':''}${f(avg(t))}R</em>`}
function show(){
  $('out').hidden=false;const{s,sb,eq,trades}=res,end=eq[eq.length-1],win=trades.filter(t=>t.R>0).length;
  res.brief=s.years<1;verdict();
  const cells=[['Vốn cuối kỳ',money(end)],[rate(),`<span class="${cls(rateOf(s))}">${pc(rateOf(s),1)}</span>`],['Sụt giảm lớn nhất',pc(s.dd)],['Tỷ lệ lệnh lãi',trades.length?pc(win/trades.length):'–'],['Lệnh lãi so với lệnh lỗ (RR)',rrText(trades)],...(res.cfg.pyramid?[['Số lệnh',vn(trades.length)+(res.skip?`<em>Bỏ ${[[res.tiny,'vì không đủ tiền mua 100 cổ phiếu'],[res.dry,'vì giới hạn khối lượng']].filter(x=>x[0]).map(x=>vn(x[0])+' lệnh '+x[1]).join(', ')}</em>`:'')],['Giữ cùng lúc nhiều nhất',res.most+' lệnh'],['Tiền cần nhiều nhất',money(res.need)],['Lúc giảm nhiều nhất so với đỉnh',money(-s.drop)],['Lãi/lỗ cả kỳ',money(end-res.need,1)]]:[['Số lệnh',vn(trades.length)+(res.skip?`<em>Bỏ ${[[res.skip-res.full-res.dry-res.tiny,'vì hết tiền'],[res.tiny,'vì không đủ tiền mua 100 cổ phiếu'],[res.full,`vì mã đã đủ ${C.MA_MAX*100}% tài sản`],[res.dry,'vì giới hạn khối lượng']].filter(x=>x[0]).map(x=>vn(x[0])+' lệnh '+x[1]).join(', ')}</em>`:'')]]),['Tỷ lệ cầm cổ phiếu bình quân',pc(res.expo)]].map(([a,b])=>`<div class="kpi"><small>${a}</small><strong>${b}</strong></div>`);
  $('kpi').innerHTML=cells.slice(0,4).join('');$('kpi2').innerHTML=cells.slice(4).join('');
  /* cách tính riêng của từng kiểu, ghi ngay dưới kết luận */
  const how=!trades.length?'':res.cfg.pyramid?`Mỗi lệnh ${money(res.unit)}, lãi để riêng. Lúc giữ nhiều lệnh nhất cần ${money(res.need)}, và mọi tỷ lệ ở đây đều tính trên số tiền này, kể cả VNINDEX và mua và giữ.${res.need>res.unit*1.01?` Chỉ có đúng ${money(res.unit)} thì không làm theo được kết quả này.`:''} Chưa tính lãi vay nếu có vay thêm.`
    :res.cfg.compound?'':'Không lãi kép: rủi ro mỗi lệnh luôn tính trên vốn gốc, tổng tiền đang mua không vượt vốn gốc, lãi để riêng. Tỷ lệ lãi và mức sụt giảm tính trên tổng tài sản, gồm cả phần lãi để riêng.';
  if(how)$('verdict').insertAdjacentHTML('beforeend',`<p><small>${how}</small></p>`);
  $('ci').hidden=!res.cfg.compound||res.brief||res.stop;$('rndcard').hidden=res.cfg.solo;$('rndout').textContent='';
  $('ciA').value=res.capital/1e9;$('ciR').value=(s.cagr*100).toFixed(1);calc();
  /* năm đầu và năm cuối thường không trọn */
  const d0=res.dates[0],d1=res.dates.at(-1),partOf=y=>(y===(d0/10000|0)&&d0%10000>115?` <small>từ ${fd(d0).slice(0,5)}</small>`:'')+(y===(d1/10000|0)&&d1%10000<1220?` <small>đến ${fd(d1).slice(0,5)}</small>`:'');
  $('years').innerHTML='<thead><tr><th>Năm</th><th>'+esc(res.label)+'</th><th>VNINDEX</th><th>Hơn/thua</th></tr></thead><tbody>'+s.yr.map((y,i)=>{const b=sb&&sb.yr[i].r;return`<tr><td>${y.y}${partOf(y.y)}</td><td class="${cls(y.r)}">${pc(y.r,1)}</td><td>${sb?pc(b,1):'–'}</td><td class="${sb?cls(y.r-b):''}">${sb?vn((Math.round(y.r*1e3)-Math.round(b*1e3))/10,1,1)+' điểm %':'–'}</td></tr>`}).join('')+'</tbody>';
  const names=Object.keys(res.series);
  $('bytk').innerHTML='<thead><tr><th>Mã</th><th>Số lệnh</th><th>Lệnh lãi</th><th>Tổng R</th><th>Lãi/lỗ (tỷ)</th></tr></thead><tbody>'+names.map(n=>{const a=trades.filter(t=>t.r.t===n),p=a.reduce((x,t)=>x+t.pnl,0),R=a.reduce((x,t)=>x+t.R,0);return{n,p,h:`<tr data-i="${esc(n)}"><td>${esc(n)}</td><td>${a.length}</td><td>${a.filter(t=>t.R>0).length}</td><td class="${cls(R)}">${vn(R,1,1)}</td><td class="${cls(p)}">${vn(p/1e9,2,1)}</td></tr>`}}).sort((a,b)=>b.p-a.p).map(x=>x.h).join('')+'</tbody>';
  const sorted=trades.slice().sort((a,b)=>b.r.buy-a.r.buy);res.sorted=sorted;
  $('trades').innerHTML='<thead><tr><th>Ngày mua</th><th class="l">Mã</th><th class="l">Điểm mua</th><th>Giá mua</th><th>Cắt lỗ</th><th>Số CP</th><th>Ngày bán cuối</th><th>Kết quả (R)</th><th>Lãi/lỗ (triệu)</th></tr></thead><tbody>'+sorted.map((t,i)=>`<tr data-i="${i}"><td>${fd(t.r.buy)}</td><td class="l">${esc(t.r.t)}</td><td class="l">${esc(t.r.kind)}</td><td>${vn(t.r.e,2)}</td><td>${vn(t.r.stop,2)}</td><td>${vn(t.q0)}</td><td>${t.open?'đang giữ':fd(t.r.sales[t.r.sales.length-1].d)}</td><td class="${cls(t.R)}">${vn(t.R,2,1)}</td><td class="${cls(t.pnl)}">${vn(t.pnl/1e6,1,1)}</td></tr>`).join('')+'</tbody>';
  $('ctk').innerHTML='';names.forEach(n=>$('ctk').add(new Option(n,n)));
  const solo=res.cfg.solo;$('solocard').hidden=$('bycard').hidden=solo;$('eqname').textContent=solo?'Robot giao dịch '+res.label:'Danh mục';
  $('holdcard').hidden=!solo||!trades.length;$('eqtitle').textContent=res.bench?'Đường vốn so với VNINDEX':'Đường vốn';$('eqix').hidden=!res.bench;if(solo)buildHold();else buildPerf();drawEq();drawHold();drawPerf();setTicker(names[0]);wide();
  /* câu tóm tắt cho người dùng trình đọc màn hình */
  $('eq').setAttribute('aria-label',`Biểu đồ đường vốn từ ${fd(res.dates[0])} đến ${fd(res.dates.at(-1))}: ${res.label} còn ${money(end)}, sụt giảm lớn nhất ${pc(s.dd)}`+(res.bench?`; VNINDEX còn ${money(res.bench.at(-1))}, sụt giảm lớn nhất ${pc(sb.dd)}`:'')+'.');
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
  const i=hi_??n-1;$('eqv').textContent=`${fd(dates[i])} · ${res.label} ${money(eq[i])} (${pc(s.under[i])} so với đỉnh)`+(bench?` · VNINDEX ${money(bench[i])} (${pc(sb.under[i])} so với đỉnh)`:'');
}
const atX=(el,e)=>Math.max(0,Math.min(res.dates.length-1,Math.round(e.offsetX/(el.clientWidth-52)*(res.dates.length-1))));
$('eq').onpointermove=e=>{if(res)drawEq(atX($('eq'),e))};
function years(x,dates,X,H){let last=-99;for(let i=1;i<dates.length;i++){const y=dates[i]/10000|0;if(y!==(dates[i-1]/10000|0)&&X(i)-last>38){x.fillText(y,X(i)-12,H-4);last=X(i)}}}

/* robot so với mua và giữ (chế độ một mã) */
let H_=null;
function buildHold(){ /* mua và giữ: đã tính sẵn trong core.js, có phí mua */
  const t=res.label,cap=res.capital,d=res.dates;H_={hold:res.hold};
  const fx=v=>{const q=C.stats(d,v);return{end:v[v.length-1],rate:rateOf(q),dd:q.dd,worst:q.yr.reduce((m,y)=>y.r<m.r?y:m)}},a=fx(res.eq),b=fx(res.hold);
  $('holdtitle').textContent=`Robot so với mua và giữ ${t}`;$('hn1').textContent='Robot giao dịch '+t;$('hn2').textContent='Mua và giữ '+t;
  const safer=a.dd>b.dd,richer=a.end>b.end,p=v=>pc(Math.abs(v));
  $('hsum').innerHTML=`${safer?'Robot sụt giảm ít hơn':'Robot sụt giảm nhiều hơn'}: ${p(a.dd)} so với ${p(b.dd)} nếu mua và giữ. ${money(a.end)===money(b.end)?`Vốn cuối kỳ ngang nhau: ${money(a.end)}`:richer?`Vốn cuối kỳ ${safer?'cũng':'thì'} cao hơn: ${money(a.end)} so với ${money(b.end)}`:`Vốn cuối kỳ ${safer?'thì':'cũng'} thấp hơn: ${money(a.end)} so với ${money(b.end)}`}${a.end<cap?', và robot vẫn làm mất vốn':''}.`;
  const row=(n,x,y)=>`<tr><td>${n}</td><td>${x}</td><td>${y}</td></tr>`;
  $('hc').setAttribute('aria-label',`Biểu đồ robot giao dịch ${t} so với mua và giữ: robot còn ${money(a.end)}, mua và giữ còn ${money(b.end)}.`);
  $('ht').innerHTML=`<tr><th>Chỉ tiêu</th><th>Robot</th><th>Mua và giữ</th></tr>`+row('Vốn cuối kỳ',money(a.end),money(b.end))+row(rate(),pc(a.rate,1),pc(b.rate,1))+row('Sụt giảm lớn nhất',pc(a.dd),pc(b.dd))+row('Năm tệ nhất',`${pc(a.worst.r,1)} (${a.worst.y})`,`${pc(b.worst.r,1)} (${b.worst.y})`);
}
const toMs=x=>Date.UTC(x/10000|0,(x/100|0)%100-1,x%100);
let dual=false;
function drawHold(hi_){
  if(!res||!res.cfg.solo||!H_||$('v-backtest').hidden)return;const[x,W,H]=canvas($('hc')),n=res.dates.length,R=dual?108:56,a=res.eq.map(v=>v/1e9),b=H_.hold.map(v=>v/1e9);
  const range=arr=>{let lo=Infinity,hi=-Infinity;for(const v of arr){lo=Math.min(lo,v);hi=Math.max(hi,v)}const p=(hi-lo)*.04||.05;return[lo-p,hi+p]};
  const rb=range(dual?b:a.concat(b)),ra=dual?range(a):rb,X=i=>i/(n-1||1)*(W-R),Yof=([lo,hi])=>v=>H-18-(v-lo)/(hi-lo)*(H-30),Ya=Yof(ra),Yb=Yof(rb);
  const axis=([lo,hi],Y,off,color,title,lines)=>{const u=Math.pow(10,Math.floor(Math.log10((hi-lo)/5))),g=[1,2,2.5,5,10].map(m=>m*u).find(v=>(hi-lo)/v<=7)||u*10,dp=Math.abs(g-Math.round(g))<1e-9?0:Math.abs(g*10-Math.round(g*10))<1e-9?1:2;
    x.fillStyle=color;x.fillText(title,W-R+off,10);
    for(let v=Math.ceil(lo/g)*g;v<=hi;v+=g){if(Y(v)<18)continue;if(lines){x.strokeStyle='#e8ecee';x.lineWidth=1;x.beginPath();x.moveTo(0,Y(v));x.lineTo(W-R,Y(v));x.stroke()}x.fillText(vn(v,dp)+' tỷ',W-R+off,Y(v)+4)}};
  if(dual){axis(rb,Yb,6,'#2f80c9','Mua giữ',true);axis(ra,Ya,58,'#0f7a5c','Robot',false)}else axis(rb,Yb,6,'#66736f','Vốn',true);
  x.fillStyle='#66736f';years(x,res.dates,X,H);
  line(x,n,X,i=>Yb(b[i]),dual?'rgba(47,128,201,.6)':'#2f80c9',1.3);line(x,n,X,i=>Ya(a[i]),'#0f7a5c',2);
  const i=hi_??n-1;if(hi_!=null){x.strokeStyle='#9aa5a1';x.lineWidth=1;x.beginPath();x.moveTo(X(i),0);x.lineTo(X(i),H);x.stroke()}
  $('hv').textContent=`${fd(res.dates[i])} · Robot ${money(res.eq[i])} · Mua và giữ ${money(H_.hold[i])}`;
}
const hcMove=e=>{if(res)drawHold(Math.max(0,Math.min(res.dates.length-1,Math.round(e.offsetX/($('hc').clientWidth-(dual?108:56))*(res.dates.length-1)))))};
$('hc').onpointermove=hcMove;
$('hscale').onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;dual=b.dataset.s==='2';
  for(const k of $('hscale').querySelectorAll('button'))k.setAttribute('aria-pressed',k===b);
  $('hnote').textContent=dual?'Mỗi đường một thang số: chỉ để xem nhịp lên xuống, không so được cao thấp.':'';drawHold()};

/* hiệu suất từng cổ phiếu */
const COLORS=['#0f7a5c','#2f80c9','#e07b00','#7b4fa0','#c43d6b','#17a2a2','#8a6a4f','#31449b','#7a9a01','#4d6470','#b0568f','#5d3a1a'];
let lines=[],hidden=new Set();
function buildPerf(){
  const cap=res.capital;$('solonote').textContent=res.cfg.compound?'có tín hiệu thì mua hết tiền đang có':'mỗi lệnh mua tối đa bằng số vốn ban đầu, lãi để riêng';
  const align=(dates,eq)=>{let j=0,last=cap;return res.dates.map(d=>{while(j<dates.length&&dates[j]<=d)last=eq[j++];return last/cap-1})};
  const solo=Object.keys(res.series).map((t,i)=>{const r=C.run(data,[t],robot,Object.assign({},res.cfg,{solo:true}));return{name:t,r,v:align(r.dates,r.eq),color:COLORS[i%COLORS.length],first:r.series[t].d.find(d=>d>=res.cfg.start)}});
  lines=solo.slice();
  lines.push({name:'Cả danh mục',v:align(res.dates,res.eq),color:'#0b2b22',wide:true});
  if(res.bench)lines.push({name:'VNINDEX',v:res.bench.map(x=>x/cap-1),color:'#b08a35',dash:true});
  $('pft').innerHTML='<tr><th>Mã</th><th>Vốn cuối kỳ</th><th>Lãi/lỗ</th><th>'+rate()+'</th><th>Sụt giảm lớn nhất</th><th>Số lệnh</th><th>Tỷ lệ lệnh lãi</th></tr>'+solo.map(l=>{const t=l.r.trades,win=t.filter(x=>x.pnl>0).length;return`<tr><td>${esc(l.name)}</td><td>${money(l.r.eq[l.r.eq.length-1])}</td><td class="${cls(l.v[l.v.length-1])}">${pc(l.v[l.v.length-1],1)}</td><td class="${cls(l.r.s.total)}">${pc(rateOf(l.r.s),1)}</td><td>${pc(l.r.s.dd)}</td><td>${t.length}</td><td>${t.length?pc(win/t.length):'–'}</td></tr>`}).join('');
  /* danh mục lớn: chỉ hiện đường cả danh mục và VNINDEX, bấm tên mã để hiện thêm */
  hidden=new Set(solo.length>12?solo.map(l=>l.name):[]);legend();
  $('pf').setAttribute('aria-label','Biểu đồ lãi lỗ từng mã: '+lines.slice(0,12).map(l=>`${l.name} ${pc(l.v[l.v.length-1],1)}`).join(', ')+(lines.length>12?'…':'')+'.');
}
function legend(){$('pflg').innerHTML=lines.map(l=>{const e=l.v[l.v.length-1];return`<button class="chip key${hidden.has(l.name)?' off':''}" data-n="${esc(l.name)}" aria-pressed="${!hidden.has(l.name)}"><i style="--c:${l.color}"></i>${esc(l.name)} ${pc(e,1)}${C.days(res.cfg.start,l.first)>31?` <small>dữ liệu từ ${fd(l.first)}</small>`:''}</button>`}).join('')}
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
  try{const pool=[...new Set([...document.querySelectorAll('#pre-many [data-p]')].flatMap(b=>b.dataset.p.split(' ')).concat(Object.keys(data)))].filter(t=>t&&t!=='VNINDEX'),D=data;
    await more(pool);const ok=pool.filter(t=>D[t]&&D[t].d.length>=(robot.min||150));
    if(ok.length<k*2)throw new Error('Chưa đủ mã để thử. Kiểm tra mạng rồi bấm lại.');
    const rows=[];for(let n=0;n<N&&live();n++){const p=ok.slice(),pick=[];for(let i=0;i<k;i++)pick.push(p.splice(Math.floor(Math.random()*p.length),1)[0]);
      try{const r=C.run(D,pick,robot,Object.assign({},me.cfg,{san:sanOf(pick)}));rows.push([rateOf(r.s),r.sb?rateOf(r.sb):NaN])}catch(e){}
      if(n%4===3){out.textContent=`Đang thử ${n+1}/${N} danh mục…`;await new Promise(r=>setTimeout(r,0))}}
    if(live()){const a=rows.map(r=>r[0]).sort((x,y)=>x-y),mine=rateOf(me.s),win=rows.filter(r=>r[0]>r[1]).length,ll=v=>`${v<0?'lỗ':'lãi'} <b>${pc(Math.abs(v))}</b>`;
      out.innerHTML=`Trong ${rows.length} danh mục ${k} mã chọn bừa, <b>${win} danh mục</b> hơn VNINDEX. Danh mục đứng giữa ${ll(a[a.length>>1])}${res.brief?' cả kỳ':' mỗi năm'}. Danh mục của bạn ${ll(mine)}, ${(h=>h===a.length?'cao hơn tất cả':h?`cao hơn ${h} danh mục`:'thấp hơn tất cả')(a.filter(x=>x<mine).length)}.`}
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
  const pad=(hi-lo)*.09||1;lo-=pad;hi+=pad;const Y=v=>(H-20)*(1-(v-lo)/(hi-lo));grid(x,W,lo,hi,Y,R,v=>vn(v,hi<10?2:1));
  let last=-99;for(let i=Math.max(1,a);i<b;i++){const m=I.D[i]/100|0;if(m!==(I.D[i-1]/100|0)&&X(i)-last>60){x.fillText((m%100)+'/'+(m/100|0),X(i)-18,H-5);last=X(i)}}
  x.save();x.beginPath();x.rect(0,0,W-R,H-20);x.clip();
  for(let i=Math.max(1,a);i<b;i++){if(Number.isNaN(I.sa[i-1]+I.sb[i-1]))continue;x.fillStyle=I.sa[i]>=I.sb[i]?'rgba(15,122,92,.13)':'rgba(138,106,79,.15)';x.beginPath();x.moveTo(X(i-1),Y(I.sa[i-1]));x.lineTo(X(i),Y(I.sa[i]));x.lineTo(X(i),Y(I.sb[i]));x.lineTo(X(i-1),Y(I.sb[i-1]));x.fill()}
  for(let i=a;i<b;i++){const up=I.C[i]>=I.O[i];x.strokeStyle=x.fillStyle=up?'#139a75':'#d0453a';x.lineWidth=1;x.beginPath();x.moveTo(X(i),Y(I.H[i]));x.lineTo(X(i),Y(I.L[i]));x.stroke();const w=Math.max(1,s*.7);x.fillRect(X(i)-w/2,Y(Math.max(I.O[i],I.C[i])),w,Math.max(1,Math.abs(Y(I.O[i])-Y(I.C[i]))))}
  for(const[k,c]of[['e34','#2f80c9'],['e89','#e07b00'],['e200','#7b4fa0']])line(x,b-a,j=>X(a+j),j=>Y(I[k][a+j]),c,1.3);
  const tri=(px,py,dir,c,z)=>{x.fillStyle=c;x.beginPath();x.moveTo(px,py);x.lineTo(px-z,py+dir*z*1.6);x.lineTo(px+z,py+dir*z*1.6);x.fill()};
  for(const q of P.lots){const i=P.idx.get(q.r.buy),c={EMA34:'#0f7a5c',EMA89:'#b36200',EMA200:'#7b4fa0',KUMO:'#d1589a','Hỗ trợ':'#17a2a2'}[q.r.kind];if(i>=a&&i<b)tri(X(i),Y(I.L[i])+4,1,c,q===P.sel?8:5)}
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
    else{start-=(e.offsetX-o)/s;moved+=Math.abs(e.offsetX-o);pts.set(e.pointerId,e.offsetX);clamp();hover=Math.floor(start+e.offsetX/s)}}drawPx()};
el.onpointerup=el.onpointercancel=e=>{pts.delete(e.pointerId);if(e.type==='pointerup'&&moved<5&&P&&P.lots.length){const s=(el.clientWidth-50)/span,i=start+e.offsetX/s;const q=P.lots.reduce((m,t)=>Math.abs(P.idx.get(t.r.buy)-i)<Math.abs(P.idx.get(m.r.buy)-i)?t:m);if(Math.abs(P.idx.get(q.r.buy)-i)<=Math.max(2,8/s)){P.sel=q;drawPx()}}};
addEventListener('resize',()=>{wide();drawEq();drawHold();drawPerf();drawPx()});addEventListener('hashchange',()=>{route();scrollTo(0,0)});

/* dữ liệu */
const tried=new Set(); /* tried: các mã tab Mua gom đã thử tải */
window.GQ={data:()=>data,known:t=>known(t),fix:()=>$('fix').value,
  /* tab Mua gom: trả true nếu đã đủ giá, nếu chưa thì tự lấy thêm từ data/ma/ rồi tính lại */
  need(codes,say){
    if(!ready){say('Đang tải giá…');return false}
    if(isSample&&!data.VNINDEX){say('Đang tải giá…');sample().then(dstat,()=>say('Chưa tải được giá. Kiểm tra mạng rồi bấm Tính kết quả lại.'));return false}
    if(!isSample||codes.every(t=>data[t]||tried.has(t)))return true;
    say('Đang tải giá…');more(codes).then(()=>{codes.forEach(t=>tried.add(t));DCA.refresh()});return false},
  retry(){tried.clear()},badFix:()=>C.badFix($('fix').value)[0]};
/* giá cũ quá 5 ngày thì nhắc. Nghỉ lễ dài cũng rơi vào đây nên không khẳng định là lỗi */
const lag=d=>isSample&&d&&Date.now()-toMs(d)>5.5*864e5;
function dstat(){window.DCA&&setTimeout(DCA.refresh,0);const n=Object.keys(data).filter(t=>t!=='VNINDEX'),now=Object.values(data),last=Math.max(...now.map(s=>s.d[s.d.length-1]));
  $('srcstat').textContent=isSample?stuck+'Đang dùng giá cuối ngày từ CafeF, tự cập nhật sau mỗi phiên.':'Đang dùng file giá của bạn. Giá trong file không tự cập nhật.';
  const end=now.length?(data.VNINDEX||now.reduce((a,b)=>b.d[b.d.length-1]>a.d[a.d.length-1]?b:a)).d.at(-1):0;
  $('srcname').textContent=$('dsrcname').textContent=isSample?'CafeF':'file của bạn';
  $('srcdate').textContent=$('dsrcdate').textContent=end?`, đến hết phiên ${fd(end)}${lag(end)?`, đã ${Math.floor((Date.now()-toMs(end))/864e5)} ngày. Đừng dựa vào đây để mua bán hôm nay`:''}`:'';
  $('auto').hidden=$('dauto').hidden=$('reset').hidden=isSample;
  if(!n.length)return;
  const list=isSample&&all?Object.keys(all.ma):n;
  $('dstat').textContent=(lag(end)?`Giá mới nhất đã ${Math.floor((Date.now()-toMs(end))/864e5)} ngày, do nghỉ lễ hoặc nguồn chậm. `:'')+(isSample&&all?`Có giá của ${vn(list.length)} mã trên ${['HOSE','HNX','UPCOM'].filter(s=>Object.values(all.ma).includes(s)).join(', ')} và VNINDEX, đến hết phiên ${fd(all.ngay)}.`:`${isSample?'Có giá của':'File của bạn có'} ${vn(n.length)} mã${data.VNINDEX?' và VNINDEX':', chưa có VNINDEX'}, đến ${fd(last)}.`);
  $('tklist').innerHTML=list.length<3000?list.sort().map(t=>`<option value="${esc(t)}">`).join(''):''}
let extra,all=null,allJob=null; /* all: danh sách mọi mã có giá (HOSE, HNX, UPCOM), mỗi mã một file trong data/ma/ */
const allCodes=()=>allJob=allJob||fetch('data/ma/danh-sach.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error();return r.json()}).then(x=>{delete x.ma.VNXALL;all=x;if(isSample)dstat()}).catch(()=>{allJob=null});
/* chỉ tải mã nào người xem gõ, để trang mở nhanh; chưa có data/ma/ thì dùng top50.json như trước */
async function more(list){if(!isSample||!list.some(t=>!data[t]))return;
  await allCodes();
  if(all){const to=data;await Promise.all(list.filter(t=>!to[t]&&Object.hasOwn(all.ma,t)).map(async t=>{try{const r=await fetch(`data/ma/${t}.json`,{cache:'no-cache'});if(!r.ok)throw new Error();const s=await r.json();if(!to[t])to[t]=s}catch(e){}}));return}
  try{extra=extra||fetch('data/top50.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error();return r.json()});const x=await extra;for(const t in x)if(!data[t])data[t]=x[t]}catch(e){extra=null}}
let job=null,ready=false; /* ready: đã biết dùng giá của trang hay file riêng */
let stuck='',gen=0; /* stuck: vì sao không dùng được file đã lưu; gen tăng mỗi khi mở file riêng, để giá tải về sau không đè lên file đó */
const sample=()=>job=job||(async()=>{const g=gen,r=await fetch('data/sample.json',{cache:'no-cache'});if(!r.ok)throw new Error();const x=await r.json();if(g!==gen)return;data=x;isSample=true;tried.clear()})().finally(()=>job=null);
/* bộ đọc Excel nặng gần 900 KB, chỉ tải khi có người mở file Excel */
const excel=()=>window.XLSX?null:new Promise(ok=>{const s=document.createElement('script');s.src='js/xlsx.full.min.js';s.onload=s.onerror=ok;document.head.append(s)});
async function load(files){
  if(!files.length)return;const packs=[];let vnd=false;
  try{if(files.some(f=>/\.xlsx?$/i.test(f.name)))await excel();
    for(const f of files){$('dstat').textContent='Đang đọc '+f.name+'…';await new Promise(r=>setTimeout(r,30));const maps={},name=f.name.replace(/\.\w+$/,'');
      try{if(/\.xlsx?$/i.test(f.name)){if(!window.XLSX)throw new Error('Chưa mở được bộ đọc Excel. Kiểm tra mạng, hoặc lưu file thành CSV rồi thử lại.');
          const wb=XLSX.read(await f.arrayBuffer(),{type:'array'}),old=wb.Workbook&&wb.Workbook.WBProps&&wb.Workbook.WBProps.date1904; /* không dùng cellDates: ngày sẽ bị lùi 1 hôm ở múi giờ Việt Nam; toDate tự đổi số ngày của Excel */
          let bad;for(const n of wb.SheetNames){const rows=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1});if(old)for(const r of rows)for(const k in r)if(typeof r[k]==='number'&&Number.isInteger(r[k])&&r[k]>18000&&r[k]<80000)r[k]+=1462; /* Excel cũ trên Mac đếm ngày từ 1904 */
            try{C.addRows(rows,wb.SheetNames.length>1?n:name,maps)}catch(e){bad=bad||e}} /* trang tính ghi chú thì bỏ qua */
          if(bad&&!Object.keys(maps).length)throw bad}
        else C.parseCSV(await f.text(),name,maps);
        const one=C.pack(maps);if(!Object.keys(one).length)throw new Error('Không đọc được dòng giá nào. Kiểm tra cột ngày (ngày/tháng/năm đủ 4 số) và cột giá đóng cửa.');
        if(C.toThousand(one))vnd=true;packs.push(one)}catch(e){throw new Error(`${f.name}: ${e.message}`)}}
    gen++;runNo++;busy=false;data=packs.reduce((a,b)=>C.merge(a,b),isSample?{}:data);isSample=false;ready=true;
    res=null;P=null;$('out').hidden=true;$('msg').textContent='Đã đọc xong file của bạn. Bấm Chạy thử.';dstat();if(vnd)$('dstat').textContent+=' Giá trong file tính bằng đồng nên trang đã đổi sang nghìn đồng.';allCodes();
    try{owned(1);await idb('readwrite',o=>o.put(data,'data'))}catch(e){owned(0);$('dstat').textContent+=' Trình duyệt không lưu được file, lần sau phải chọn lại.'}
  }catch(e){$('dstat').textContent=e.message}
}
$('files').onchange=e=>{const a=[...e.target.files];e.target.value='';load(a)};
const dz=$('drop');dz.ondragover=e=>{e.preventDefault();dz.classList.add('over')};dz.ondragleave=()=>dz.classList.remove('over');dz.ondrop=e=>{e.preventDefault();dz.classList.remove('over');load([...e.dataTransfer.files])};
$('auto').onclick=$('dauto').onclick=$('reset').onclick=async()=>{const own=data;try{await sample()}catch(e){data=own;$('dstat').textContent=$('msg').textContent='Chưa tải được giá tự động nên vẫn dùng file của bạn. Kiểm tra mạng rồi bấm lại.';return}
  owned(0);try{await idb('readwrite',o=>o.delete('data'))}catch(e){}res=null;P=null;$('out').hidden=true;dstat();run()};

const OLD_FIX='BSR, 2025-01-17, 0.61115, lọc râu\nVND, 2021-09-06, bỏ'; /* bản mặc định cũ còn lưu ở máy người xem */
(async function init(){
  if(!$('caplab'))return; /* index.html cũ còn nằm trong bộ nhớ đệm, core.js đã báo */
  const v=store.get();if(Array.isArray(v.tickers)&&v.tickers.length)tickers=v.tickers.map(String);for(const k of['capital','risk','start','slip','vol'])if(v[k])$(k).value=v[k];$('fix').value=v.fix==null||v.fix===OLD_FIX?C.DEFAULT_FIX:v.fix;if(v.compound)$('compound').value=v.compound;if(ROBOTS.some(r=>r.id===v.robot))$('robot').value=v.robot;buildParams(v.params);$('adv').open=!isDef(readParams());$('opts').open=$('adv').open||+$('slip').value>0||+$('vol').value>0;
  if(v.one)one=String(v.one);setMode(v.mode==='one'||v.mode==='many'?v.mode:tickers.length===1?'one':'many');if(mode==='one'&&!v.one)one=tickers[0];chips();vdate();route();
  try{const saved=await idb('readonly',o=>o.get('data'));if(saved&&gen===0){data=saved;isSample=false}}catch(e){if(owned())stuck='Chưa mở được file giá bạn đã lưu nên đang dùng giá CafeF. '}
  try{if(isSample)await sample()}catch(e){ready=true;$('msg').textContent='Chưa tải được giá. Kiểm tra mạng rồi bấm Chạy thử lại.';DCA.refresh();return}
  ready=true;dstat();run();allCodes()
})();
})();
