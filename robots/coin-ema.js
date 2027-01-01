/* Bộ quy tắc giao dịch coin 0.1: tính chỉ báo, mua bán, vốn. Tính bằng USD, mua lẻ được, bán ngay được; không dùng chung gì với phần cổ phiếu. */
(function(g){
const CL={'01':{fast:34,mid:89,slow:200},'02':{fast:20,mid:50,slow:200}};
/* mục 5, bảng thứ nhất: mọi ngưỡng này nhân với K */
const PCT={dist:10,noise:5,far:10,slFast:4,slMid:7,slSlow:7,cloudMin:3,cloudThick:8,slThin:4,slThick:8,tp2:30,tp3:50,trail:4,gap:.5};
const RISK=.015,MAX=2,MIN=.01,FEE=.001,SLIP=.0005,WARM=210,DAY=86400;
function ema(a,n){const k=2/(n+1),o=new Float64Array(a.length);o[0]=a[0];for(let i=1;i<a.length;i++)o[i]=o[i-1]+k*(a[i]-o[i-1]);return o}
function mid(H,L,n){const o=new Float64Array(H.length).fill(NaN);for(let i=n-1;i<H.length;i++){let h=-Infinity,l=Infinity;for(let j=i-n+1;j<=i;j++){if(H[j]>h)h=H[j];if(L[j]<l)l=L[j]}o[i]=(h+l)/2}return o}
/* s: {t: giờ mở nến UTC (giây), o, h, l, c} */
function indicators(s,cl){
  const p=CL[cl],N=s.c.length,m9=mid(s.h,s.l,9),m26=mid(s.h,s.l,26),m52=mid(s.h,s.l,52),sa=new Float64Array(N).fill(NaN),sb=new Float64Array(N).fill(NaN);
  for(let i=26;i<N;i++){sa[i]=(m9[i-26]+m26[i-26])/2;sb[i]=m52[i-26]}
  return{fast:ema(s.c,p.fast),mid:ema(s.c,p.mid),slow:ema(s.c,p.slow),sa,sb}}
/* K = trung bình biên độ 100 nến ngày gần nhất / 3.4. BTC dùng cố định 1 */
function kOf(d){const n=d.c.length;let a=0,k=0;for(let i=Math.max(1,n-100);i<n;i++){a+=(Math.max(d.h[i],d.c[i-1])-Math.min(d.l[i],d.c[i-1]))/d.c[i-1]*100;k++}return k?a/k/3.4:NaN}
/* LOC-1, LOC-2: mỗi nến 1 giờ tra nến ngày gần nhất ĐÃ đóng */
function dayFilter(s,d,cl){const x=indicators(d,cl),ok=new Map(d.t.map((t,i)=>[t,d.c[i]>x.mid[i]&&d.c[i]>x.slow[i]&&x.fast[i]>x.mid[i]]));
  return s.t.map(t=>ok.get(Math.floor(t/DAY)*DAY-DAY)===true)}
/* cfg: cl '01'|'02', K, start (giây), capital, compound, risk, fee, slip, allow (mảng lọc cho khung 1 giờ) */
function walk(s,cfg){
  const x=indicators(s,cfg.cl),K=cfg.K||1,q={};for(const k in PCT)q[k]=PCT[k]*K/100;
  const{o:O,h:H,l:L,c:C,t:T}=s,F=x.fast,M=x.mid,S=x.slow,risk=cfg.risk??RISK,cost=(cfg.fee??FEE)+(cfg.slip??SLIP),N=C.length;
  let cash=cfg.capital,total=cash,wait=false,waitMid=false,wait200=false,waitCloud=false,peak=0,need=0,peakC=0,needC=0,held=[],small=0,hold=0,busy=0,n0=-1;
  const trades=[],eq=[],at=[];
  const sell=(p,i,part,px,rule)=>{const v=p.q0*part;cash+=v*px*(1-cost);p.left-=part;p.got+=v*px*(1-cost);p.sales.push({i,px,f:part,rule});if(p.left<1e-9)p.left=0};
  for(let i=WARM;i<N;i++){
    const live=T[i]>=cfg.start;
    /* Bước 1. Bán */
    for(const p of held){
      if(L[i]<=p.sl){sell(p,i,p.left,Math.min(O[i],p.sl),'SELL-1');continue}
      for(const[k,lv,f,r]of[['k1',p.e+(p.e-p.sl),.1,'SELL-2'],['k2',p.e*(1+q.tp2),.2,'SELL-3'],['k3',p.e*(1+q.tp3),.2,'SELL-4']])
        if(!p[k]&&H[i]>=lv){p[k]=true;sell(p,i,f,Math.max(O[i],lv),r)}
      if(p.trail&&C[i]<M[i]*(1-q.trail)&&C[i]>p.e){sell(p,i,p.left,C[i],'SELL-5');continue}
      if(C[i]>M[i])p.trail=true}
    held=held.filter(p=>p.left);
    /* Bước 2. Mua. Trả về false khi chưa mở được lệnh (BUY-A); lệnh dưới MIN_LENH thì bỏ nhưng tín hiệu vẫn coi là đã dùng */
    const open=live&&(!cfg.allow||cfg.allow[i]);let bought=false;
    const buy=(kind,line,sl,trail)=>{const e=Math.min(O[i],line);if(!(e>sl*(1+q.gap)))return false;
      const base=cfg.compound===false?cfg.capital:total,v=Math.min(base*risk/(e-sl),Math.max(0,cash)/(e*(1+cost)));
      if(v*e<base*MIN){small++;return true}
      cash-=v*e*(1+cost);const p={i,kind,e,sl,q0:v,part:v*e/total,left:1,trail,paid:v*e*(1+cost),got:0,sales:[]};trades.push(p);bought=true;
      if(L[i]<=sl)sell(p,i,1,sl,'SELL-1');else held.push(p); /* BUY-E */
      return true};
    if(wait&&L[i]<=F[i-1]&&F[i-1]/M[i-1]-1>q.far)waitMid=true;
    if(open){
      if(wait&&waitMid&&held.length<MAX&&L[i]<=M[i-1]&&buy('BUY-GIUA',M[i-1],M[i-1]*(1-q.slMid),true)){wait=waitMid=false;need=peak}
      if(wait&&!waitMid&&held.length<MAX&&L[i]<=F[i-1]&&F[i-1]>M[i-1]&&buy('BUY-NHANH',F[i-1],M[i-1]*(1-q.slFast),true)){wait=false;need=peak}
      if(wait200&&held.length<MAX&&!held.some(p=>p.kind==='BUY-CHAM')&&!bought&&C[i-1]>S[i-1]&&L[i]<=S[i-1]&&F[i-1]>S[i-1]&&M[i-1]>S[i-1])buy('BUY-CHAM',S[i-1],S[i-1]*(1-q.slSlow),false);
      const top=Math.max(x.sa[i],x.sb[i]),low=Math.min(x.sa[i],x.sb[i]),thick=top/low-1;
      if(waitCloud&&!held.length&&thick>q.cloudMin&&top<Math.min(F[i-1],M[i-1],S[i-1])&&L[i]<=(thick>q.cloudThick?low:top)){
        const deep=thick>q.cloudThick,before=deep?Math.min(x.sa[i-1],x.sb[i-1]):Math.max(x.sa[i-1],x.sb[i-1]);
        if(C[i-1]>before&&buy(deep?'BUY-MAY-2':'BUY-MAY-1',deep?low:top,low*(1-(deep?q.slThick:q.slThin)),false)){waitCloud=false;needC=peakC}}
    }
    /* Bước 3. Cập nhật trạng thái sau khi nến đóng */
    const up=F[i]>M[i]&&C[i]>F[i]&&C[i]>S[i]&&C[i]>Math.max(x.sa[i],x.sb[i])&&H[i]>=F[i]*(1+q.dist)&&(!(S[i]>F[i])||H[i]>S[i]*(1+q.noise));
    if(L[i]<=S[i-1]||F[i]<=S[i]||M[i]<=S[i])wait200=false;else if(up)wait200=true;
    const broken=F[i]<=M[i]||C[i]<M[i];
    if(broken){wait=waitMid=false;need=peak=0}else if(up&&H[i]>need)wait=true;
    if(waitMid&&C[i]>F[i]&&F[i]/M[i]-1<=q.far)waitMid=false;
    if(!broken)peak=Math.max(peak,H[i]);
    if(F[i]<=M[i]){waitCloud=false;needC=peakC=0}else{if(up&&H[i]>needC)waitCloud=true;peakC=Math.max(peakC,H[i])}
    const coin=held.reduce((a,p)=>a+p.q0*p.left,0)*C[i];total=cash+coin;
    if(live){if(n0<0)n0=i;at.push(i);eq.push(total);hold+=coin/total;if(coin)busy++}
  }
  const last=C[N-1];for(const p of trades){p.open=p.left>0;p.pnl=p.got+p.q0*p.left*last-p.paid;p.R=p.pnl/(p.q0*(p.e-p.sl))}
  return{x,trades,eq,at,small,expo:eq.length?hold/eq.length:0,busy:eq.length?busy/eq.length:0,cash,first:n0}}
/* bản diễn giải cho người xem; quy tắc chạy thật là phần mã ở trên, theo mã giả ở mục 9 của tài liệu */
const RULES=[
 ['Phạm vi',['Mua coin giao ngay, chỉ chiều mua lên. Không vay ký quỹ, không đòn bẩy, không bán khống, không hợp đồng tương lai.','Nến ngày và nến 1 giờ chạy độc lập, mỗi khung một tài khoản riêng. Nến ngày đóng lúc 0:00 UTC, tức 7:00 sáng giờ Việt Nam.','Mua xong bán được ngay, được mua lẻ.','Đã kiểm thử trên BTC/USD sàn Bitstamp. Chưa kiểm thử trên coin khác.']],
 ['Đường dùng để xét',['EMA 34, EMA 89, EMA 200 và mây Kumo 9, 26, 52, dịch 26 nến. Cần 210 nến trước khi xét tín hiệu đầu tiên.']],
 ['Điều kiện chờ mua',['EMA 34 trên EMA 89; giá đóng cửa trên EMA 34, EMA 200 và mây; giá cao nhất cách EMA 34 ít nhất 10%.','Nếu EMA 200 nằm trên EMA 34 thì giá cao nhất phải vượt EMA 200 hơn 5%.','Đã mua tại EMA 34 hoặc EMA 89 thì phải có đỉnh cao hơn mới chờ mua tiếp.','Huỷ chờ khi EMA 34 không còn trên EMA 89, hoặc đóng cửa dưới EMA 89. Riêng điểm mua tại mây chỉ huỷ khi EMA 34 không còn trên EMA 89.','Nến 1 giờ: chỉ mở lệnh mới khi nến ngày gần nhất đã đóng nằm trên EMA 89 và EMA 200 của khung ngày, và EMA 34 ngày trên EMA 89 ngày.']],
 ['Điểm mua',['EMA 34: giá lùi về chạm đường này. Cắt lỗ dưới EMA 89 4%.','EMA 89: dùng thay EMA 34 khi hai đường cách nhau hơn 10%. Cắt lỗ dưới EMA 89 7%.','EMA 200: giá lùi về chạm EMA 200 khi EMA 34 và EMA 89 còn ở trên. Cắt lỗ dưới EMA 200 7%.','Mây Kumo: chưa giữ lệnh nào, mây nằm dưới cả ba đường EMA. Mây dày hơn 3% tới 8% thì mua ở cạnh trên, cắt lỗ dưới đáy mây 4%. Mây dày hơn 8% thì mua ở đáy mây, cắt lỗ dưới đáy mây 8%.','Đường EMA lấy theo nến trước. Mở cửa thấp hơn điểm chờ mua thì mua ở giá mở cửa. Bỏ lệnh nếu giá mua không cao hơn giá cắt lỗ quá 0,5%.','Giữ cùng lúc tối đa 2 lệnh.']],
 ['Bán',['Chạm giá cắt lỗ thì bán hết. Một nến vừa chạm cắt lỗ vừa chạm chốt lời thì tính là cắt lỗ.','Lãi bằng mức rủi ro (1R): bán 10%. Tăng 30%: bán thêm 20%. Tăng 50%: bán thêm 20%. Tính trên khối lượng mua ban đầu.','Phần còn lại bán hết khi đang lãi mà đóng cửa dưới EMA 89 quá 4%. Lệnh mua tại EMA 200 hoặc mây chỉ áp dụng sau khi đã có nến đóng trên EMA 89.']],
 ['Vốn và phí',['Mỗi lệnh rủi ro 1,5% tổng tài sản, tính theo giá đóng cửa nến trước. Không đủ tiền thì mua bằng số tiền còn lại, nhỏ hơn 1% tài sản thì bỏ.','Mỗi lần mua hoặc bán trừ 0,10% phí và 0,05% trượt giá. Đây là số giả định, chưa tính thuế.']],
 ['Giới hạn cần biết',['Khung 1 giờ có rất ít lệnh, chưa đủ để kết luận về tỷ lệ thắng, và được chọn sau khi so vài phương án trên cùng dữ liệu nên có thể đẹp hơn thực tế.','Kết quả quá khứ không bảo đảm cho tương lai.']]];
g.Coin={RULES,CL,PCT,RISK,FEE,SLIP,WARM,MAX,indicators,kOf,dayFilter,walk};
})(typeof window!=='undefined'?window:globalThis);
