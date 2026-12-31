/* Trang Chiến lược: hai ô giới thiệu, mở backtest */
(function(){
const $=id=>document.getElementById(id),r=ROBOTS[0];
$('fullrules').innerHTML=[...r.rules,['Cách mô phỏng',window.Core.NOTES]].map(([h,l])=>`<h3>${h}</h3><ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul>`).join('');
document.querySelector('.strats').onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;const open=b.getAttribute('aria-expanded')!=='true';
  document.querySelectorAll('.strats button').forEach(x=>{const on=x===b&&open;x.setAttribute('aria-expanded',on);$('s-'+x.dataset.s).hidden=!on});
  if(open)$('s-'+b.dataset.s).scrollIntoView({behavior:'smooth',block:'nearest'})};
document.querySelector('.gobt').onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;document.querySelector('.modes [data-m="many"]').click();$('compound').value=b.dataset.c;$('robot').value=r.id;$('robot').dispatchEvent(new Event('change'));location.hash='backtest';setTimeout(()=>{$('run').click();window.scrollTo(0,0)},60)};
document.querySelector('.jump').onclick=e=>{const b=e.target.closest('[data-go]');if(!b)return;const c=$(b.dataset.go).closest('.card');if(c.tagName==='DETAILS')c.open=true;c.scrollIntoView({behavior:'smooth',block:'start'})};
})();
