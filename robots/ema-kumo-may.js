/* Chiến lược 01: mua theo xu hướng tại các đường EMA và mây Kumo.
   Muốn thử quy tắc khác thì tạo file mới trong thư mục robots, không sửa ở đây.
   Phiên có giá mở cửa đáng ngờ (s.bad, xem clean trong core.js) thì không mua. Chỉ xét điểm mua từ phiên thứ 201. */
(function(g){
const T2=20220829;
/* Cổ phiếu ngân hàng niêm yết trên HOSE (cập nhật 12/2026). Ngân hàng mới lên sàn thì thêm mã vào đây. */
const BANKS=new Set('ACB BID BVB CTG EIB HDB KLB LPB MBB MSB NAB OCB SHB SSB STB TCB TPB VAB VBB VCB VIB VPB'.split(' '));
function ema(a,n){const k=2/(n+1),o=new Array(a.length);o[0]=a[0];for(let i=1;i<a.length;i++)o[i]=o[i-1]+k*(a[i]-o[i-1]);return o}
function mid(H,L,n){return H.map((_,i)=>{if(i<n-1)return NaN;let h=-Infinity,l=Infinity;for(let j=i-n+1;j<=i;j++){if(H[j]>h)h=H[j];if(L[j]<l)l=L[j]}return(h+l)/2})}
function indicators(s){
  const C=s.c,O=s.o.map((v,i)=>v<=0?C[i]:v),H=s.h.map((v,i)=>Math.max(v,O[i],C[i])),L=s.l.map((v,i)=>Math.min(v<=0?C[i]:v,O[i],C[i]));
  const m9=mid(H,L,9),m26=mid(H,L,26),m52=mid(H,L,52),sh=(a,i)=>i>=26?a[i-26]:NaN;
  const sa=C.map((_,i)=>(sh(m9,i)+sh(m26,i))/2),sb=C.map((_,i)=>sh(m52,i));
  return{D:s.d,O,H,L,C,e34:ema(C,34),e89:ema(C,89),e200:ema(C,200),sa,sb,top:sa.map((v,i)=>Math.max(v,sb[i]))};
}
const PARAMS=[
  {key:'dist',label:'Giá cao nhất cách EMA 34 từ (%)',def:10,min:0,max:50},
  {key:'distBank',label:'Riêng ngân hàng HOSE: cách EMA 34 từ (%)',def:7,min:0,max:50},
  {key:'distEtf',label:'Riêng quỹ ETF: cách EMA 34 từ (%)',def:5,min:0,max:50},
  {key:'noise',label:'Lọc nhiễu: vượt EMA 200 hơn (%)',def:5,min:0,max:50},
  {key:'far',label:'Chờ EMA 89 khi EMA 34 cách xa hơn (%)',def:10,min:0,max:100},
  {key:'farBank',label:'Riêng ngân hàng HOSE: chờ EMA 89 khi EMA 34 cách xa hơn (%)',def:7,min:0,max:100},
  {key:'thin',label:'Chỉ mua khi mây dày hơn (%)',def:3,min:0,max:50},
  {key:'thick',label:'Mây dày hơn mức này thì mua ở đáy mây (%)',def:8,min:0,max:100},
  {key:'stopThin',label:'Mây mỏng: cắt lỗ khi giá dưới đáy mây (%)',def:4,min:0,max:50},
  {key:'stopWide',label:'Mây dày: cắt lỗ khi giá dưới đáy mây (%)',def:8,min:0,max:50}];
/* chạy từng phiên: yield một lệnh muốn mua rồi nhận lại true (mua được) hoặc false (hết tiền, bỏ); xong phiên thì yield trống.
   Lệnh bị bỏ: tín hiệu coi như đã qua, nhưng không tính là đang giữ. */
function* walk(name,s,startDate,params,opts){
  const stack=!!(opts&&opts.stack),max=stack?Infinity:1; /* stack (không lãi kép): nhồi không giới hạn số lệnh, còn tiền thì mua */
  const v=Object.fromEntries(PARAMS.map(q=>[q.key,params&&params[q.key]!=null?params[q.key]:q.def]));
  const etf=/^(E1|FUE)/.test(name); /* mã quỹ ETF trên HOSE: E1VFVN30, FUE... */
  const dist=1+(BANKS.has(name)?v.distBank:etf?v.distEtf:v.dist)/100,noise=1+v.noise/100,far=(BANKS.has(name)?v.farBank:v.far)/100;
  const N=s.d.length;
  const {D,O,H,L,C,e34,e89,e200,top,sa,sb}=indicators(s);
  let armed=false,a200=false,w89=false,peak=0,need=0,up=false,kPeak=0,kNeed=0; /* up: đã thỏa điều kiện xu hướng, dùng cho điểm mua tại mây */const lots=[];
  for(let i=0;i<N;i++){
    if(i<200){yield;continue} /* đủ 200 phiên thì EMA 200 mới có nghĩa */
    const live=D[i]>=startDate,low=C[i]<e89[i]*.96;
    const floor=H[i]===L[i]&&C[i]<C[i-1]*.94;
    for(const p of lots.slice()){
      const lowExit=low&&C[i]>p.e&&p.trail!==false;
      if(C[i]>e89[i])p.trail=true;
      const hit=L[i]<=p.stop; /* mọi lệnh: giá quét tới mức cắt lỗ là bán, không chờ đóng cửa */
      const close=(px,why)=>{p.sales.push({d:D[i],px,f:p.left,why});lots.splice(lots.indexOf(p),1)};
      const pm=D[i]>=T2&&i-p.i===2,X=pm?C[i]:O[i],top1=pm?C[i]:H[i]; /* pm: hàng về chiều T+2 nên hôm đó chỉ bán được ở giá đóng cửa */
      if(i-p.i>=(D[i]<T2?3:2)&&!floor){
        if(p.breach||pm&&hit)close(X,'Cắt lỗ (bán trễ do cổ phiếu chưa về)');
        else if(hit)close(Math.min(O[i],p.stop),'Cắt lỗ');
        else if(p.wait)close(X,'Thủng EMA89 (bán trễ do cổ phiếu chưa về)');
        else if(lowExit)close(C[i],'Đóng cửa thủng EMA89 quá 4%');
        else if(!p.k&&top1>=p.e+(p.e-p.stop)){p.k=1;p.left-=.1;p.sales.push({d:D[i],px:Math.max(X,p.e+(p.e-p.stop)),f:.1,why:'Đạt 1R: bán 10%'})}
        for(const[lv,key]of[[.3,'h30'],[.5,'h50']]){const tp=p.e*(1+lv);
          if(lots.includes(p)&&!p[key]&&p.left>1e-9&&top1>=tp){p[key]=true;const f=Math.min(.2,p.left);p.left-=f;p.sales.push({d:D[i],px:Math.max(X,tp),f,why:`Lãi ${lv*100}%: bán 20%`})}}
      }else{if(hit)p.breach=true;if(lowExit)p.wait=true}
    }
    const add=function*(kind,line,st,extra){if(s.bad&&s.bad.has(i))return false;const e=Math.min(O[i],line);if(!(e>st*1.005))return false;
      const p=Object.assign({t:name,i,buy:D[i],kind,e,stop:st,breach:L[i]<=st,wait:false,sales:[],k:0,left:1,mom:i>=127?C[i-1]/C[i-127]-1:NaN},extra);if(yield p)lots.push(p);return true};
    if(armed&&L[i]<=e34[i-1]&&e34[i-1]/e89[i-1]-1>far)w89=true;
    if(w89&&armed&&live&&lots.length<=max&&L[i]<=e89[i-1]){if(yield* add('EMA89',e89[i-1],e89[i-1]*.93)){armed=false;w89=false;need=peak}}
    if(armed&&!w89&&live&&lots.length<=max&&L[i]<=e34[i-1]&&e34[i-1]>e89[i-1]){if(yield* add('EMA34',e34[i-1],e89[i-1]*.96)){armed=false;need=peak}}
    if(live&&lots.length<=max&&(stack||!lots.some(q=>q.kind==='EMA200'))&&!lots.some(q=>q.i===i)&&a200&&C[i-1]>e200[i-1]&&L[i]<=e200[i-1]&&e34[i-1]>e200[i-1]&&e89[i-1]>e200[i-1])
      yield* add('EMA200',e200[i-1],e200[i-1]*.93,{trail:Math.min(O[i],e200[i-1])>e89[i-1]});
    /* mua tại mây: mây của phiên hôm nay (đã biết trước 26 phiên) nằm dưới cả ba đường EMA, giá đi từ trên xuống chạm mây, mã chưa có lệnh */
    {const hiC=top[i],loC=Math.min(sa[i],sb[i]);
      if(up&&live&&(stack||!lots.length)&&hiC/loC-1>v.thin/100+1e-9&&hiC<Math.min(e34[i-1],e89[i-1],e200[i-1])){
        const wide=hiC/loC-1>v.thick/100+1e-9,line=wide?loC:hiC,st=loC*(1-(wide?v.stopWide:v.stopThin)/100);
        if(C[i-1]>(wide?Math.min(sa[i-1],sb[i-1]):top[i-1])&&L[i]<=line){if(yield* add('KUMO',line,st,{trail:Math.min(O[i],line)>e89[i-1]})){up=false;kNeed=kPeak}}
      }}
    const above=e34[i]>e89[i]&&C[i]>e34[i]&&C[i]>e89[i]&&C[i]>e200[i]&&C[i]>top[i]&&H[i]>=e34[i]*dist
      &&(!(e200[i]>e34[i]&&e200[i]>e89[i])||H[i]>e200[i]*noise);
    if(L[i]<=e200[i-1]||e34[i]<=e200[i]||e89[i]<=e200[i])a200=false;else if(above)a200=true;
    const broken=e34[i]<=e89[i]||C[i]<e89[i];
    if(broken){armed=false;w89=false;need=0;peak=0}else if(above&&H[i]>need)armed=true;
    if(w89&&C[i]>e34[i]&&e34[i]/e89[i]-1<=far)w89=false;
    if(!broken)peak=Math.max(peak,H[i]);
    /* xu hướng cho điểm mua mây: giá được phép lùi dưới EMA 89, chỉ huỷ khi EMA 34 xuống dưới EMA 89; mua xong phải có đỉnh mới */
    if(e34[i]<=e89[i]){up=false;kNeed=0;kPeak=0}else{if(above&&H[i]>kNeed)up=true;kPeak=Math.max(kPeak,H[i])}
    yield;
  }
}
/* danh sách mọi lệnh khi không thiếu tiền */
function generate(...a){const out=[],g=walk(...a);for(let r=g.next();!r.done;r=g.next(true))if(r.value)out.push(r.value);return out}
(g.ROBOTS=g.ROBOTS||[]).push({id:'ema-kumo-may',code:'01',name:'Chiến lược 01',short:'Mua theo xu hướng khi giá lùi về đường EMA hoặc mây Kumo',min:201,walk,generate,indicators,params:PARAMS,
 rules:[
 ['Từ hay gặp',['EMA 34, 89, 200: giá trung bình khoảng 34, 89, 200 phiên gần nhất, phiên mới tính nặng hơn.','Mây Kumo: vùng giá tính từ mức cao nhất và thấp nhất của các phiên trước, dùng làm vùng chờ mua.','1R: số tiền dự tính mất nếu lệnh bị cắt lỗ. Lãi 3R là lãi gấp 3 lần số đó.','T+2: phiên thứ hai sau ngày mua, lúc cổ phiếu về tài khoản.','Robot: phần tính toán trên giá cũ, không đặt lệnh thật.']],
 ['Điều kiện chờ mua',['Đóng cửa trên EMA 34, EMA 89, EMA 200 và mây Kumo (9, 26, 52).','EMA 34 trên EMA 89; giá cao nhất cách EMA 34 ít nhất 10% (riêng cổ phiếu ngân hàng trên HOSE: ít nhất 7%; quỹ ETF: ít nhất 5%).','Lọc nhiễu: nếu EMA 200 nằm trên cả EMA 34 và EMA 89, giá cao nhất phải vượt EMA 200 hơn 5%.','Huỷ chờ khi đóng cửa dưới EMA 89 hoặc EMA 34 xuống dưới EMA 89.']],
 ['Điểm mua tại đường EMA',['EMA 34: giá lùi về chạm EMA 34. Cắt lỗ khi giá xuống dưới EMA 89 quá 4%.','EMA 89: dùng thay cho EMA 34 khi hai đường cách nhau hơn 10% (cổ phiếu ngân hàng trên HOSE: hơn 7%). Cắt lỗ khi giá xuống dưới EMA 89 quá 7%.','EMA 200: giá điều chỉnh sâu về EMA 200 khi đường này còn dưới EMA 34 và 89. Cắt lỗ khi giá xuống dưới EMA 200 quá 7%.','Mỗi nhịp điều chỉnh mua một lần tại EMA 34. Mỗi mã tối đa hai lệnh (khi không lãi kép thì không giới hạn).']],
 ['Điểm mua tại mây Kumo',['Trước đó giá đã thỏa điều kiện chờ mua ở trên, và từ đó EMA 34 chưa xuống dưới EMA 89. Giá được phép đóng cửa dưới EMA 89 khi lùi về mây.','Sau khi mua tại mây, phải có đỉnh mới và thỏa lại điều kiện thì mới mua mây lần nữa.','Mây tại phiên đang xét nằm dưới cả EMA 34, EMA 89 và EMA 200; mã chưa có lệnh nào đang giữ.','Mây hợp lệ phải dày hơn 3% (cạnh trên so với cạnh dưới); mây mỏng hơn thì không mua vì giá dễ xuyên qua.','Giá đi từ trên xuống chạm cạnh trên của mây thì mua. Cắt lỗ ngay khi giá xuống dưới đáy mây 4%.','Nếu mây dày hơn 8%: chờ mua ở đáy mây, cắt lỗ ngay khi giá xuống dưới đáy mây 8%.','Nếu mở cửa đã thấp hơn điểm chờ mua thì mua ở giá mở cửa. Mức cắt lỗ cố định theo mây của ngày mua; vừa cắt lỗ lệnh cũ vẫn được mua tại mây cùng ngày.','Đạt 1R bán 10%, sau đó chốt lời theo quy tắc chung. Quy tắc bán theo EMA 89 chỉ bắt đầu sau khi giá đã đóng cửa trên EMA 89.']],
 ['Chốt lời và cắt lỗ',['Cắt lỗ: giá chạm mức cắt lỗ là bán ngay, không chờ đóng cửa. Cổ phiếu chưa về hoặc giá nằm sàn thì chưa bán được, phải chờ phiên sau nên có thể lỗ hơn mức dự tính.','Trước 29/8/2022 bán được từ phiên thứ ba sau ngày mua. Từ ngày đó, cổ phiếu về chiều phiên thứ hai (T+2) nên bán trong phiên này tính ở giá đóng cửa, từ T+3 bán như bình thường.','Đạt 1R: bán 10%.','Giá tăng 30% từ giá mua: bán thêm 20%.','Giá tăng 50% từ giá mua: bán thêm 20%.','Các tỷ lệ tính trên số cổ phiếu mua ban đầu; 50% còn lại giữ theo quy tắc bên dưới.','Bán hết khi đóng cửa dưới EMA 89 quá 4% trong lúc đang lãi; đang lỗ thì chỉ bán ở giá cắt lỗ.']],
 ['Nhồi lệnh không giới hạn (một mã, hoặc không lãi kép)',['Không giới hạn số lệnh trên một mã, kể cả điểm mua tại mây khi đang giữ lệnh. Danh mục hết tiền thì bỏ tín hiệu, còn chạy một mã luôn coi như đủ tiền.','Vẫn phải có tín hiệu mua mới. Mỗi lệnh có mức cắt lỗ riêng, bán theo quy tắc chung.','Danh mục có lãi kép: giữ nguyên tối đa hai lệnh mỗi mã.']],
 ['Quản lý vốn',['Một mã: vốn không giới hạn, tín hiệu nào cũng mua. Lệnh đầu bằng đúng vốn nhập, lệnh nhồi bằng đúng lệnh đầu, lãi để riêng (không lãi kép); không áp mức rủi ro.','Danh mục: mỗi lệnh rủi ro một tỷ lệ cố định trên tổng tài sản (mặc định 1,5%).','Danh mục không vay ký quỹ. Thiếu tiền thì bỏ tín hiệu, tín hiệu đã bỏ không tính là lệnh đang giữ; cùng ngày ưu tiên mã tăng mạnh hơn.','Mỗi mã cần hơn 200 phiên dữ liệu; robot chỉ xét điểm mua từ phiên thứ 201.']]]});
})(typeof window!=='undefined'?window:globalThis);
