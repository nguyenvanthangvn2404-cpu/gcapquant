/* Nguồn dữ liệu FiinGroup: gọi qua kết nối Fiin trong tài khoản Claude của người đang xem. */
window.FIIN=(function(){
const SERVER='Fiingroup MCP',TOOL='fiinquantx_call_method',METHOD='FiinQuantX.Fetch_Trading_Data.get_data';
let series={},none=new Set(),stamp='',mcp,queue=Promise.resolve();
const vnNow=()=>new Date(Date.now()+7*36e5).toISOString(); /* giờ Việt Nam */
const keyNow=()=>{const s=vnNow();return s.slice(0,10)+(s.slice(11,13)>='15'?' sau phiên':' trong ngày')};
function idb(mode,fn){return new Promise((ok,no)=>{const o=indexedDB.open('gcapquant',1);o.onupgradeneeded=()=>o.result.createObjectStore('k');o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('k',mode),r=fn(t.objectStore('k'));t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error)}})}
const ready=(async()=>{try{const v=await idb('readonly',o=>o.get('fiin'));if(v&&v.stamp===keyNow()){series=v.series;stamp=v.stamp}}catch(e){}})();
function fresh(){if(stamp&&stamp!==keyNow()){series={};none=new Set();stamp=''}}
async function connect(){if(mcp===undefined)mcp=window.claude&&window.claude.use?await window.claude.use('mcp'):null;return mcp}
function explain(e){
  const c=e&&e.code;
  if(c==='server_not_connected'||c==='needs_reauth')return'Tài khoản Claude đang xem chưa kết nối Fiin, hoặc kết nối đã hết hạn. Hãy kết nối lại Fiin trong phần cài đặt kết nối.';
  if(c==='consent_required'||c==='not_granted'||c==='denied')return'Bạn chưa cho phép trang này dùng Fiin. Hãy tải lại trang và chọn cho phép.';
  return'Fiin đang báo lỗi: '+((e&&e.message)||c||'không rõ nguyên nhân')+'.';
}
/* lấy bảng giá ra khỏi câu trả lời, dù nó được gói kiểu nào */
function records(x,depth){
  if(depth>5||x==null)return null;
  if(typeof x==='string'){try{return records(JSON.parse(x),depth+1)}catch(e){return null}}
  if(Array.isArray(x)){for(const i of x){const r=records(i,depth+1);if(r)return r}return null}
  if(typeof x!=='object')return null;
  if(x.data&&Array.isArray(x.data.records)){
    const p=x.pagination,d=x.data;if((p&&p.has_more)||(d.returned_rows!=null&&d.rows>d.returned_rows))throw new Error('Fiin trả thiếu dữ liệu (bị chia trang)');
    return d.records}
  if(x.status&&x.status!=='OK'&&x.status!=='NO_DATA')throw new Error((x.error&&(x.error.message||x.error))||x.message||x.status);
  if(x.status==='NO_DATA')return[];
  for(const k of['result','payload','structuredContent','content','text','data']){if(x[k]!=null){const r=records(x[k],depth+1);if(r)return r}}
  return null;
}
/* Fiin chỉ cho một truy vấn chạy cùng lúc trên mỗi tài khoản: bận thì chờ rồi thử lại */
async function call(args){
  for(let i=0;;i++){
    try{const res=await mcp.callTool(SERVER,TOOL,args),text=JSON.stringify(res&&(res.payload??res.content)||'');
      if(!text.slice(0,600).includes('PROVIDER_USER_CONCURRENCY_LIMIT'))return res;throw new Error('Fiin đang bận một truy vấn khác')}
    catch(e){if(i>=4||!/CONCURRENCY|truy vấn dữ liệu khác|đang bận/i.test((e&&e.message)||''))throw e;await new Promise(r=>setTimeout(r,2000*(i+1)))}
  }
}
async function one(t,note){
  const today=vnNow().slice(0,10),year=+today.slice(0,4),rows=new Map(),div=t==='VNINDEX'?1:1000; /* Fiin trả đồng, robot tính theo nghìn đồng */
  const todayNum=+today.replace(/-/g,''),open=vnNow().slice(11,13)<'15';
  for(let y=2007;y<=year;y+=5){
    note(`Đang lấy ${t} từ Fiin (${y}–${Math.min(y+4,year)})…`);
    const res=await call({method_id:METHOD,params:{tickers:[t],fields:['open','high','low','close','volume'],adjusted:true,by:'1d',lasted:true,realtime:false,from_date:y+'-01-01',to_date:y+4>=year?today:(y+4)+'-12-31'}});
    const list=records(res&&(res.payload!==undefined?res.payload:res),0)||records(res&&res.content,0);
    if(!list)throw new Error('Không đọc được câu trả lời của Fiin');
    if(list.length>=10000)throw new Error('Fiin cắt bớt dữ liệu (quá 10.000 dòng)');
    for(const r of list){
      const d=+String(r.timestamp).slice(0,10).replace(/-/g,''),c=r.close/div;
      if(!d||!(c>0)||(open&&d===todayNum))continue; /* bỏ nến hôm nay khi phiên chưa đóng */
      rows.set(d,[(r.open||0)/div,(r.high/div)||c,(r.low||0)/div,c,r.volume||0]);
    }
  }
  if(!rows.size){none.add(t);return}
  series[t]=window.Core.pack({[t]:rows})[t];
}
function ensure(codes,note){
  const job=queue.then(async()=>{
    await ready;fresh();
    const need=[...new Set(codes)].filter(t=>!series[t]&&!none.has(t));
    if(!need.length)return series;
    if(!await connect())throw new Error('Trang đang mở ở nơi không dùng được Fiin. Nguồn Fiin chỉ chạy khi mở trang trên claude.ai bằng tài khoản đã kết nối Fiin.');
    try{for(const t of need){await one(t,note||(()=>{}));stamp=stamp||keyNow()}}
    catch(e){throw new Error(explain(e))}
    finally{if(stamp)try{await idb('readwrite',o=>o.put({stamp,series},'fiin'))}catch(e){}}
    return series;
  });
  queue=job.catch(()=>{});return job;
}
async function clear(){await ready;series={};none=new Set();stamp='';try{await idb('readwrite',o=>o.delete('fiin'))}catch(e){}}
return{ensure,clear,ready,data:()=>series,has:codes=>{fresh();return codes.every(t=>series[t]||none.has(t))}};
})();
