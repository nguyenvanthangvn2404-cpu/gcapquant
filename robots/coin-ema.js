/* QUY TẮC GIAO DỊCH COIN 0.2: long (mua lên) và short (bán khống), khung ngày và khung 1 giờ dùng hai bộ quy tắc riêng.
   Không dùng chung gì với phần cổ phiếu.

   MUỐN ĐỔI QUY TẮC: chỉ sửa các CON SỐ trong hai bảng NGAY và GIO ngay bên dưới.
   - Số lẻ viết dấu chấm: 2.5 chứ không phải 2,5.
   - Giữ nguyên tên bên trái dấu hai chấm và dấu phẩy ở cuối mỗi dòng.
   - Bật hoặc tắt một chiều: true là bật, false là tắt.
   - Rủi ro mỗi lệnh, phí và trượt giá sửa ngay trên trang, mục "Mức rủi ro và phí". */
(function(g){

/* ======================= KHUNG NGÀY (đơn vị: %) ======================= */
const NGAY={
  long: true,            // cho phép mua lên
  short: true,           // cho phép bán khống
  nhip_manh: 10,         // giá phải đi cách EMA 34 ít nhất bấy nhiêu % mới chờ lệnh
  loc_nhieu: 5,          // phải vượt EMA 200 hơn bấy nhiêu % khi EMA 200 còn chắn phía trước
  xa_thi_cho_ema89: 10,  // EMA 34 cách EMA 89 quá mức này thì chờ vào ở EMA 89
  cat_lo_ema34: 4,       // vào ở EMA 34: cắt lỗ cách EMA 89 bấy nhiêu %
  cat_lo_ema89: 7,       // vào ở EMA 89: cắt lỗ cách EMA 89 bấy nhiêu %
  cat_lo_ema200: 7,      // vào ở EMA 200: cắt lỗ cách EMA 200 bấy nhiêu %
  may_toi_thieu: 3,      // mây Kumo phải dày hơn mức này mới vào lệnh ở mây
  may_day: 8,            // mây dày hơn mức này thì vào ở cạnh xa
  cat_lo_may_mong: 4,    // mây vừa: cắt lỗ cách cạnh xa của mây bấy nhiêu %
  cat_lo_may_day: 8,     // mây dày: cắt lỗ cách cạnh xa của mây bấy nhiêu %
  chot1_R: 1,      chot1_ban: 10,   // lãi 1R thì thoát 10% khối lượng ban đầu
  chot2_gia: 30,   chot2_ban: 20,   // giá đi đúng hướng 30% thì thoát thêm 20%
  chot3_gia: 50,   chot3_ban: 20,   // giá đi đúng hướng 50% thì thoát thêm 20%
  thoat_het: 4,          // đang lãi mà đóng cửa vượt ngược EMA 89 quá mức này thì thoát hết
  toi_da_lenh: 2,        // số lệnh giữ cùng lúc, luôn cùng chiều
};

/* ======================= KHUNG 1 GIỜ (đơn vị: ATR) =======================
   ATR là biên độ dao động thường ngày của một nến 1 giờ. */
const GIO={
  long: true,            // cho phép mua lên
  short: true,           // cho phép bán khống
  nhip_manh: 3,          // giá phải đi cách EMA 34 ít nhất bấy nhiêu ATR mới chờ lệnh
  vung_vao: 1,           // vào lệnh khi giá quay lại cách EMA 89 bấy nhiêu ATR
  cat_lo: 2.5,           // cắt lỗ nằm bên kia EMA 89 bấy nhiêu ATR
  huy_cho: 1,            // đóng cửa vượt ngược EMA 89 quá mức này thì huỷ chờ
  chot1_R: 1,      chot1_ban: 10,   // lãi 1R thì thoát 10% khối lượng ban đầu
  chot2_R: 3,      chot2_ban: 20,   // lãi 3R thì thoát thêm 20%
  chot3_R: 5,      chot3_ban: 20,   // lãi 5R thì thoát thêm 20%
  thoat_het: 2,          // đang lãi mà đóng cửa vượt ngược EMA 200 quá mức này thì thoát hết
  toi_da_lenh: 2,        // số lệnh giữ cùng lúc, luôn cùng chiều
};

const EMA={nhanh:34, giua:89, cham:200};        // ba đường trung bình, dùng cho cả hai khung
const RUI_RO={'1d':1.5,'1h':0.5};               // rủi ro mặc định mỗi lệnh, % vốn
const PHI_DUY_TRI=0.03;                         // phí giữ lệnh long mỗi ngày, %. Lệnh short không được cộng

/* ============ TỪ ĐÂY TRỞ XUỐNG LÀ PHẦN MÁY TÍNH, KHÔNG CẦN SỬA ============ */
const DAY=86400,MIN=.01,FEE=.0005,SLIP=.0005,WARM=210,WARM_H=300,CL={'01':{fast:EMA.nhanh,mid:EMA.giua,slow:EMA.cham}};
function ema(a,n){const k=2/(n+1),o=new Float64Array(a.length);o[0]=a[0];for(let i=1;i<a.length;i++)o[i]=o[i-1]+k*(a[i]-o[i-1]);return o}
function mid(H,L,n){const o=new Float64Array(H.length).fill(NaN);for(let i=n-1;i<H.length;i++){let h=-Infinity,l=Infinity;for(let j=i-n+1;j<=i;j++){if(H[j]>h)h=H[j];if(L[j]<l)l=L[j]}o[i]=(h+l)/2}return o}
/* s: {t: giờ mở nến UTC (giây), o, h, l, c} */
function indicators(s){
  const N=s.c.length,m9=mid(s.h,s.l,9),m26=mid(s.h,s.l,26),m52=mid(s.h,s.l,52),sa=new Float64Array(N).fill(NaN),sb=new Float64Array(N).fill(NaN);
  for(let i=26;i<N;i++){sa[i]=(m9[i-26]+m26[i-26])/2;sb[i]=m52[i-26]}
  const tr=s.c.map((_,i)=>i?Math.max(s.h[i],s.c[i-1])-Math.min(s.l[i],s.c[i-1]):s.h[0]-s.l[0]);
  return{fast:ema(s.c,EMA.nhanh),mid:ema(s.c,EMA.giua),slow:ema(s.c,EMA.cham),atr:ema(tr,100),sa,sb}}
/* Bản 0.2 không còn lọc khung 1 giờ theo nến ngày; giữ hàm này để trang cũ vẫn gọi được */
function dayFilter(s){return s.t.map(()=>true)}
const kOf=()=>1;
/* Short được tính bằng cách lật dấu giá, nên một đoạn mã dùng được cho cả hai chiều */
const lui=(x,p)=>x-Math.abs(x)*p/100,cach=(a,b)=>(a-b)/Math.abs(b)*100;
/* cfg: start (giây), capital, compound, risk, fee, slip */
function walk(s,cfg){
  const x=indicators(s),T=s.t,N=T.length,step=T[1]-T[0],gio=step<DAY,P=gio?GIO:NGAY,neg=a=>Float64Array.from(a,v=>-v);
  const hi=new Float64Array(N),lo=new Float64Array(N);for(let i=0;i<N;i++){hi[i]=Math.max(x.sa[i],x.sb[i]);lo[i]=Math.min(x.sa[i],x.sb[i])}
  const V={1:{O:s.o,H:s.h,L:s.l,C:s.c,F:x.fast,M:x.mid,S:x.slow,A:hi,B:lo},[-1]:{O:neg(s.o),H:neg(s.l),L:neg(s.h),C:neg(s.c),F:neg(x.fast),M:neg(x.mid),S:neg(x.slow),A:neg(lo),B:neg(hi)}};
  const risk=cfg.risk??RUI_RO[gio?'1h':'1d']/100,cost=(cfg.fee??FEE)+(cfg.slip??SLIP),fund=PHI_DUY_TRI/100*step/DAY,X=-Infinity,dirs=[1,-1].filter(d=>d>0?P.long:P.short);
  const Q={};for(const d of[1,-1])Q[d]={wait:false,waitMid:false,wait200:false,waitCloud:false,peak:X,need:X,peakC:X,needC:X};
  let bal=cfg.capital,total=bal,held=[],small=0,hold=0,busy=0,n0=-1;const trades=[],eq=[],at=[];
  const sell=(p,i,part,px,rule)=>{part=Math.min(part,p.left);const v=p.q0*part,n=v*(px-p.E)-v*Math.abs(px)*cost;bal+=n;p.pnl+=n;p.left-=part;if(p.left<1e-9)p.left=0;p.sales.push({i,px:Math.abs(px),f:part,rule})};
  for(let i=gio?WARM_H:WARM;i<N;i++){
    const live=T[i]>=cfg.start,j=i-1;
    /* Bước 1. Thoát lệnh */
    for(const p of held){const v=V[p.d],a=Math.abs(p.E),r=p.E-p.Z;
      if(p.d>0){const f=p.q0*p.left*s.c[i]*fund;bal-=f;p.pnl-=f}
      if(v.L[i]<=p.Z){sell(p,i,p.left,Math.min(v.O[i],p.Z),'SELL-1');continue}
      const tp=gio?[[P.chot1_R*r,P.chot1_ban],[P.chot2_R*r,P.chot2_ban],[P.chot3_R*r,P.chot3_ban]]:[[P.chot1_R*r,P.chot1_ban],[a*P.chot2_gia/100,P.chot2_ban],[a*P.chot3_gia/100,P.chot3_ban]];
      tp.forEach(([m,f],k)=>{if(!p.k[k]&&f>0&&p.left&&v.H[i]>=p.E+m){p.k[k]=true;sell(p,i,f/100,Math.max(v.O[i],p.E+m),'SELL-'+(k+2))}});
      if(!p.left)continue;
      const line=gio?v.S[i]-P.thoat_het*x.atr[i]:lui(v.M[i],P.thoat_het);
      if(p.trail&&v.C[i]<line&&v.C[i]>p.E){sell(p,i,p.left,v.C[i],'SELL-5');continue}
      if(v.C[i]>v.M[i])p.trail=true}
    held=held.filter(p=>p.left);
    /* Bước 2. Vào lệnh, rồi bước 3. cập nhật trạng thái chờ. Làm lần lượt từng chiều */
    for(const d of dirs){const v=V[d],q=Q[d],{O,H,L,C,F,M,S}=v;let bought=false;
      /* trả về false khi chưa mở được lệnh; lệnh quá nhỏ thì bỏ nhưng tín hiệu vẫn coi là đã dùng */
      const open=(kind,line,sl,trail,min)=>{const e=Math.min(O[i],line);if(!(e-sl>min))return false;
        const base=cfg.compound===false?Math.min(cfg.capital,total):total,ae=Math.abs(e),room=gio?total:total-held.reduce((n,p)=>n+p.q0*p.left*Math.abs(p.E),0),z=Math.min(base*risk/(e-sl),Math.max(0,room)/(ae*(gio?1:1+cost)));
        if(!(z*ae>0)||!gio&&z*ae<base*MIN){small++;return true}
        bal-=z*ae*cost;const p={i,kind,d,E:e,Z:sl,e:ae,sl:Math.abs(sl),q0:z,part:z*ae/total,left:1,trail,k:[],pnl:-z*ae*cost,sales:[]};trades.push(p);bought=true;
        if(L[i]<=sl)sell(p,i,1,sl,'SELL-1');else held.push(p);return true};
      const free=()=>held.length<P.toi_da_lenh&&!bought&&!held.some(p=>p.d!==d||p.i===i);
      if(gio){
        const A=x.atr[j],ln=M[j]+P.vung_vao*A;
        if(live&&q.wait&&free()&&L[i]<=ln){q.wait=false;q.need=q.peak;open('BUY-GIUA',ln,M[j]-P.cat_lo*A,true,.3*A)}
        const a=x.atr[i];
        if(!(F[i]>M[i]&&C[i]>M[i]-P.huy_cho*a)){q.wait=false;q.peak=q.need=X}
        else{if(H[i]>=F[i]+P.nhip_manh*a&&C[i]>F[i]&&C[i]>S[i]&&H[i]>q.need)q.wait=true;q.peak=Math.max(q.peak,H[i])}
        continue}
      if(!held.some(p=>p.d!==d)){const few=()=>held.length<P.toi_da_lenh,gap=sl=>Math.abs(sl)*.005;
        const buy=(k,ln,sl,tr)=>open(k,ln,sl,tr,gap(sl));
        if(q.wait&&L[i]<=F[j]&&cach(F[j],M[j])>P.xa_thi_cho_ema89)q.waitMid=true;
        if(live){
          if(q.wait&&q.waitMid&&few()&&L[i]<=M[j]&&buy('BUY-GIUA',M[j],lui(M[j],P.cat_lo_ema89),true)){q.wait=q.waitMid=false;q.need=q.peak}
          if(q.wait&&!q.waitMid&&few()&&L[i]<=F[j]&&F[j]>M[j]&&buy('BUY-NHANH',F[j],lui(M[j],P.cat_lo_ema34),true)){q.wait=false;q.need=q.peak}
          if(q.wait200&&few()&&!bought&&!held.some(p=>p.kind==='BUY-CHAM')&&C[j]>S[j]&&L[i]<=S[j]&&F[j]>S[j]&&M[j]>S[j])buy('BUY-CHAM',S[j],lui(S[j],P.cat_lo_ema200),false);
          const thick=(hi[i]/lo[i]-1)*100,deep=thick>P.may_day,K=deep?v.B:v.A;
          if(q.waitCloud&&!held.length&&thick>P.may_toi_thieu&&v.A[i]<Math.min(F[j],M[j],S[j])&&C[j]>K[j]&&L[i]<=K[i]&&buy(deep?'BUY-MAY-2':'BUY-MAY-1',K[i],lui(v.B[i],deep?P.cat_lo_may_day:P.cat_lo_may_mong),false)){q.waitCloud=false;q.needC=q.peakC}}}
      const up=F[i]>M[i]&&C[i]>F[i]&&C[i]>S[i]&&C[i]>v.A[i]&&cach(H[i],F[i])>=P.nhip_manh&&(!(S[i]>F[i])||cach(H[i],S[i])>P.loc_nhieu);
      if(L[i]<=S[j]||F[i]<=S[i]||M[i]<=S[i])q.wait200=false;else if(up)q.wait200=true;
      const broken=F[i]<=M[i]||C[i]<M[i];
      if(broken){q.wait=q.waitMid=false;q.need=q.peak=X}else if(up&&H[i]>q.need)q.wait=true;
      if(q.waitMid&&C[i]>F[i]&&cach(F[i],M[i])<=P.xa_thi_cho_ema89)q.waitMid=false;
      if(!broken)q.peak=Math.max(q.peak,H[i]);
      if(F[i]<=M[i]){q.waitCloud=false;q.needC=q.peakC=X}else{if(up&&H[i]>q.needC)q.waitCloud=true;q.peakC=Math.max(q.peakC,H[i])}}
    let size=0;total=bal;for(const p of held){const z=p.q0*p.left;total+=z*(V[p.d].C[i]-p.E);size+=z*s.c[i]}
    total=Math.max(total,cfg.capital*1e-6);
    if(live){if(n0<0)n0=i;at.push(i);eq.push(total);hold+=size/total;if(size)busy++}
  }
  for(const p of trades){p.open=p.left>0;if(p.open){const c=V[p.d].C[N-1],z=p.q0*p.left;p.pnl+=z*(c-p.E)-z*Math.abs(c)*cost}p.R=p.pnl/(p.q0*(p.E-p.Z))}
  return{x,trades,eq,at,small,expo:eq.length?hold/eq.length:0,busy:eq.length?busy/eq.length:0,cash:bal,first:n0}}

/* ---- Phần chữ hiện trên trang, tự đổi theo các con số ở trên ---- */
const n=v=>String(v).replace('.',','),E1='EMA '+EMA.nhanh,E2='EMA '+EMA.giua,E3='EMA '+EMA.cham,bat=P=>P.long&&P.short?'Có cả long và short.':P.long?'Chỉ long, đang tắt short.':P.short?'Chỉ short, đang tắt long.':'Đang tắt cả hai chiều.';
const NAME={'BUY-NHANH':E1,'BUY-GIUA':E2,'BUY-CHAM':E3,'BUY-MAY-1':'mây Kumo','BUY-MAY-2':'cạnh xa mây Kumo'};
const why=(tf,rule)=>({'SELL-1':'chạm cắt lỗ','SELL-2':`lãi ${n(tf==='1h'?GIO.chot1_R:NGAY.chot1_R)}R`,'SELL-3':tf==='1h'?`lãi ${n(GIO.chot2_R)}R`:`giá đi ${n(NGAY.chot2_gia)}%`,'SELL-4':tf==='1h'?`lãi ${n(GIO.chot3_R)}R`:`giá đi ${n(NGAY.chot3_gia)}%`,'SELL-5':`qua ${tf==='1h'?E3:E2}`})[rule];
const STEPS={
 '1d':[['Chờ giá đi một nhịp rõ',`Long: giá tăng lên cách ${E1} từ ${n(NGAY.nhip_manh)}%, nằm trên ba đường EMA và mây Kumo. Short: ngược lại.`],['Vào khi giá quay lại',`Đợi giá về chạm một đường EMA hoặc mây Kumo rồi vào theo hướng của nhịp đó.`],['Đặt sẵn giá cắt lỗ',`Khối lượng tính sao cho bị cắt lỗ thì mất khoảng ${n(RUI_RO['1d'])}% vốn.`],['Có lãi thì thoát dần',`Lãi ${n(NGAY.chot1_R)}R thoát ${n(NGAY.chot1_ban)}%, giá đi ${n(NGAY.chot2_gia)}% thoát ${n(NGAY.chot2_ban)}%, đi ${n(NGAY.chot3_gia)}% thoát ${n(NGAY.chot3_ban)}%.`],['Giữ phần còn lại',`Đang lãi mà giá đóng cửa vượt ngược ${E2} quá ${n(NGAY.thoat_het)}% thì thoát hết.`]],
 '1h':[['Chờ giá đi một nhịp rõ',`Long: giá bật lên cách ${E1} từ ${n(GIO.nhip_manh)} ATR, đóng cửa trên ${E1} và ${E3}. Short: ngược lại.`],['Vào khi giá quay lại',`Đợi giá về gần ${E2}, còn cách ${n(GIO.vung_vao)} ATR thì vào theo hướng của nhịp đó.`],['Đặt sẵn giá cắt lỗ',`Bên kia ${E2} ${n(GIO.cat_lo)} ATR. Bị cắt lỗ thì mất khoảng ${n(RUI_RO['1h'])}% vốn.`],['Có lãi thì thoát dần',`Lãi ${n(GIO.chot1_R)}R thoát ${n(GIO.chot1_ban)}%, ${n(GIO.chot2_R)}R thoát ${n(GIO.chot2_ban)}%, ${n(GIO.chot3_R)}R thoát ${n(GIO.chot3_ban)}%.`],['Giữ phần còn lại',`Đang lãi mà giá đóng cửa vượt ngược ${E3} quá ${n(GIO.thoat_het)} ATR thì thoát hết.`]]};
const RULES=[
 ['Phạm vi',['Long là mua lên, short là bán khống. Short cần hợp đồng tương lai, nên có thêm phí giữ lệnh và rủi ro bị sàn thanh lý.','Khung ngày và khung 1 giờ chạy độc lập, mỗi khung một tài khoản và một bộ quy tắc riêng. Nến ngày đóng lúc 7:00 sáng giờ Việt Nam.','Không giữ long và short cùng lúc trong một khung.','Tính trên giá giao ngay BTC/USD sàn Bitstamp. Chưa thử trên giá hợp đồng tương lai và coin khác.']],
 ['Khung ngày: chờ lệnh',[bat(NGAY),`Long: ${E1} trên ${E2}; giá đóng cửa trên ${E1}, ${E3} và mây; giá cao nhất cách ${E1} ít nhất ${n(NGAY.nhip_manh)}%. Nếu ${E3} nằm trên ${E1} thì phải vượt ${E3} hơn ${n(NGAY.loc_nhieu)}%.`,'Short: lật ngược tất cả điều kiện trên.',`Vào lệnh ở ${E1} hoặc ${E2} xong thì phải có đỉnh mới (short là đáy mới) mới chờ tiếp. Huỷ chờ khi đóng cửa vượt ngược ${E2}.`]],
 ['Khung ngày: điểm vào và cắt lỗ',[`${E1}: cắt lỗ cách ${E2} ${n(NGAY.cat_lo_ema34)}%.`,`${E2}: dùng thay ${E1} khi hai đường cách nhau hơn ${n(NGAY.xa_thi_cho_ema89)}%. Cắt lỗ cách ${E2} ${n(NGAY.cat_lo_ema89)}%.`,`${E3}: cắt lỗ cách ${E3} ${n(NGAY.cat_lo_ema200)}%.`,`Mây Kumo dày hơn ${n(NGAY.may_toi_thieu)}%: vào ở cạnh gần, cắt lỗ cách cạnh xa ${n(NGAY.cat_lo_may_mong)}%. Dày hơn ${n(NGAY.may_day)}%: vào ở cạnh xa, cắt lỗ cách đó ${n(NGAY.cat_lo_may_day)}%.`]],
 ['Khung ngày: thoát lệnh',STEPS['1d'].slice(3).map(a=>a[1])],
 ['Khung 1 giờ: chờ lệnh',[bat(GIO),'ATR là biên độ dao động thường ngày của một nến 1 giờ, tính bình quân 100 nến.',`Long: ${E1} trên ${E2}; giá cao nhất cách ${E1} ít nhất ${n(GIO.nhip_manh)} ATR; đóng cửa trên ${E1} và ${E3}. Short: lật ngược.`,`Huỷ chờ khi ${E1} không còn đúng phía so với ${E2}, hoặc đóng cửa vượt ngược ${E2} quá ${n(GIO.huy_cho)} ATR.`,'Không dùng mây Kumo. Mây trên biểu đồ 1 giờ chỉ để xem.']],
 ['Khung 1 giờ: vào và thoát lệnh',STEPS['1h'].slice(1).map(a=>a[1])],
 ['Chung cho hai khung',['Chạm giá cắt lỗ thì thoát hết. Một nến vừa chạm cắt lỗ vừa chạm chốt lời thì tính là cắt lỗ.',`Giữ cùng lúc tối đa ${NGAY.toi_da_lenh} lệnh ở khung ngày và ${GIO.toi_da_lenh} lệnh ở khung 1 giờ.`,`Phí giữ lệnh long giả định ${n(PHI_DUY_TRI)}% mỗi ngày. Chưa tính thuế và rủi ro bị thanh lý.`]],
 ['Giới hạn cần biết',['Kết quả hai năm 2025 và 2026 là lỗ ở cả hai khung. Chiều short không có lãi tính trên cả kỳ từ 2016.','Khung 1 giờ được chọn sau khi so nhiều phương án trên cùng dữ liệu nên có thể đẹp hơn thực tế.','Kết quả quá khứ không bảo đảm cho tương lai.']]];
g.Coin={RULES,STEPS,NAME,why,RUI_RO,CL,FEE,SLIP,WARM,NGAY,GIO,indicators,kOf,dayFilter,walk};
})(typeof window!=='undefined'?window:globalThis);
