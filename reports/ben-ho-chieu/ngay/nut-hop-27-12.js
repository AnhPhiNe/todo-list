/* Hành vi chung của nút trong mẫu: khóa có lý do, đang chạy, xong. */
const TICH='<svg class="ve" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function bao(cau,cho){const b=(cho||document).querySelector('.bao');if(!b)return;b.innerHTML='<div class="tin">'+TICH+'<span></span></div>';b.querySelector('span').textContent=cau;clearTimeout(b.h);b.h=setTimeout(()=>b.innerHTML='',4000)}
function ganNut(goc){goc.querySelectorAll('[data-gui]').forEach(b=>{
 const ten=b.textContent,o=b.dataset.can&&goc.querySelector('#'+b.dataset.can),vo=o&&o.closest('.o');
 const xet=()=>{const thieu=o&&o.value.trim().length<3;b.setAttribute('aria-disabled',!!thieu);b.textContent=thieu?b.dataset.thieu:ten;if(!thieu&&vo){vo.classList.remove('sai');vo.querySelector('em').textContent=''}return thieu};
 if(o){o.addEventListener('input',xet);xet()}
 b.addEventListener('click',()=>{if(b.classList.contains('dang')||b.dataset.roi)return;
  if(o&&xet()){vo.classList.add('sai');vo.classList.remove('lac');void vo.offsetWidth;vo.classList.add('lac');vo.querySelector('em').textContent='Viết ít nhất 3 chữ cái.';o.focus();return}
  b.style.minWidth=b.offsetWidth+'px';b.classList.add('dang');b.setAttribute('aria-busy','true');b.textContent=b.dataset.gui;
  setTimeout(()=>{b.classList.remove('dang');b.removeAttribute('aria-busy');b.dataset.roi=1;b.innerHTML=TICH+'<span></span>';b.lastChild.textContent=b.dataset.xong;if(b.dataset.bao)bao(b.dataset.bao);b.dispatchEvent(new CustomEvent('xong',{bubbles:true}));if('lap' in b.dataset)setTimeout(()=>{delete b.dataset.roi;b.style.minWidth='';b.textContent=ten},1600)},1500)})})}
