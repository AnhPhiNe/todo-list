/** Khung HTML của trang Hôm nay (cảnh vẽ bằng canvas và SVG). Mã cảnh trong engine.ts điền nội dung vào đây. */
export const TODAY_MARKUP = `  <aside class="panel" id="panel" aria-label="Hôm nay">
    <div class="pk" id="pdate">Chủ nhật · 22 tháng 11</div>
    <h1 class="ph" id="ptitle">Chiều tốt lành, <em>bạn.</em></h1>
    <p class="pl" id="plead">Còn 6 việc hôm nay.</p>
    <section class="pnow" aria-label="Việc đang làm">
      <div class="rg"><svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="5"/><circle id="pring" cx="29" cy="29" r="24" fill="none" stroke="#FFD27A" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 151"/></svg><b id="pleft">25p</b></div>
      <div><div class="k" id="pk2">Đang làm</div><div class="n" id="pn">…</div></div>
      <div class="acts"><button type="button" class="a1" id="pdone">Xong rồi</button><button type="button" class="a2">Bắt đầu tập trung</button></div>
    </section>
    <div class="psec"><span>Kế tiếp</span><span id="pcount"></span></div>
    <div id="plist"></div>
    <div class="psec"><span>Thói quen</span><span id="phc">2/4</span></div>
    <div class="phab" id="phab"></div>
    <div class="pst"><div><b id="ps1">1/7</b><span>việc xong</span></div><div><b>1g15</b><span>tập trung</span></div><div><b>11</b><span>ngày chuỗi</span></div></div>
  </aside>
  <main class="stage" id="stage" aria-label="Trang chủ Nhịp">
    <canvas id="sky" aria-hidden="true"></canvas>
    <div class="rays" id="rays" aria-hidden="true"></div>
    <svg class="birds" width="120" height="40" viewBox="0 0 120 40" aria-hidden="true"><path d="M10 20q8-8 16 0q8-8 16 0"/><path d="M50 10q6-6 12 0q6-6 12 0" style="animation-delay:-.3s"/><path d="M82 26q7-7 14 0q7-7 14 0" style="animation-delay:-.15s"/></svg>
    <svg id="arc" aria-hidden="true"></svg>
    <div id="clouds" aria-label="Các việc chưa xong, mỗi việc là một đám mây"></div>
    <div class="orb" id="orb" role="slider" aria-label="Kéo mặt trời để xem các giờ trong ngày" aria-valuemin="360" aria-valuemax="1440" tabindex="0"><span class="bub" id="bub">14:20</span></div>
    <div class="hills" id="hills" aria-hidden="true">
      <svg viewBox="0 0 1440 400" preserveAspectRatio="none">
        <defs>
          <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop id="g1a" offset="0"/><stop id="g1b" offset=".6"/></linearGradient>
          <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop id="g2a" offset="0"/><stop id="g2b" offset=".7"/></linearGradient>
          <linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop id="g3a" offset="0"/><stop id="g3b" offset=".8"/></linearGradient>
          <linearGradient id="g4" x1="0" y1="0" x2="0" y2="1"><stop id="g4a" offset="0"/><stop id="g4b" offset="1"/></linearGradient>
          <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        </defs>
        <path id="h1" d="M0 120 C120 70 220 60 330 96 S540 40 690 70 S930 30 1080 72 S1320 50 1440 80 V400 H0Z"/>
        <rect class="mist" x="0" y="96" width="1440" height="90" fill="url(#mist)"/>
        <path id="h2" d="M0 190 C160 130 300 150 440 175 S700 120 880 150 S1180 120 1440 150 V400 H0Z"/>
        <rect class="mist" x="0" y="170" width="1440" height="80" fill="url(#mist)"/>
        <path id="h3" d="M0 250 C200 205 380 225 560 240 S900 205 1100 228 S1340 215 1440 210 V400 H0Z"/>
        <path id="h4" d="M0 315 C240 282 500 296 760 306 S1180 290 1440 286 V400 H0Z"/>
      </svg>
    </div>
    <div class="lake" id="lake" aria-hidden="true"><div class="refl" id="refl"></div></div>
    <svg id="flora" aria-hidden="true"></svg>
    <svg id="habsvg" aria-label="Thói quen hôm nay: bấm một bụi cây để tưới"></svg>
    <div id="decoS" aria-hidden="true"><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:5%;width:170px;animation-duration:230s;animation-delay:-30s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:10%;width:110px;animation-duration:190s;animation-delay:-95s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:14%;width:190px;animation-duration:280s;animation-delay:-160s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:7%;width:140px;animation-duration:210s;animation-delay:-45s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:3%;width:95px;animation-duration:170s;animation-delay:-125s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:12%;width:160px;animation-duration:250s;animation-delay:-210s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="dc" viewBox="0 0 120 52" aria-hidden="true" style="top:16%;width:105px;animation-duration:200s;animation-delay:-75s"><circle cx="38" cy="32" r="16"/><circle cx="62" cy="24" r="21"/><circle cx="87" cy="32" r="15"/><rect x="24" y="32" width="76" height="17" rx="8.5"/></svg><svg class="balloon" viewBox="0 0 50 78" aria-hidden="true"><path d="M25 2C11 2 3 13 3 25c0 12 8 21 15 27h14c7-6 15-15 15-27C47 13 39 2 25 2z" fill="#FF8A6B"/><path d="M25 2c-6 6-9 14-9 23 0 12 4 21 8 27h2c4-6 8-15 8-27 0-9-3-17-9-23z" fill="#FFE27A"/><path d="M18 52l3 8M32 52l-3 8" stroke="#8C6A47" stroke-width="1.4"/><rect x="20" y="60" width="10" height="8" rx="2" fill="#8C6A47"/></svg></div><div id="decoG" aria-hidden="true"><svg class="windmill" viewBox="0 0 44 60" aria-hidden="true"><path d="M13 58l4-30h10l4 30z" fill="#7C6A5A"/><path d="M12 29l10-8 10 8z" fill="#5A4A3E"/><g class="wmb"><path d="M22 20L19 0h6zM22 20L44 17v6zM22 20l3 20h-6zM22 20L0 23v-6z" fill="#EFE3CC"/></g><circle cx="22" cy="20" r="3" fill="#5A4A3E"/></svg><i class="sm"></i><i class="sm" style="animation-delay:-1.7s"></i><i class="sm" style="animation-delay:-3.4s"></i><svg class="boat" viewBox="0 0 60 56" aria-hidden="true"><path d="M30 4v36L10 40z" fill="#fff" opacity=".95"/><path d="M33 12v28h17z" fill="#FFE1A8" opacity=".95"/><path d="M6 42h48l-8 10H14z" fill="#8C5A3C"/></svg><svg class="bf" viewBox="0 0 26 20" aria-hidden="true" style="left:41%;top:71%;animation-delay:0s"><g class="wg"><path d="M13 10C8 0 1 1 2 8c1 5 7 5 11 2zM13 10c5-10 12-9 11-2-1 5-7 5-11 2z" fill="#FFB1D6"/><path d="M13 10c-4 2-9 6-6 10 3 2 5-4 6-10zM13 10c4 2 9 6 6 10-3 2-5-4-6-10z" fill="#FFB1D6" opacity=".85"/></g><rect x="12.3" y="5" width="1.4" height="11" rx=".7" fill="#4A3B2E"/></svg><svg class="bf" viewBox="0 0 26 20" aria-hidden="true" style="left:56%;top:74%;animation-delay:-4s"><g class="wg"><path d="M13 10C8 0 1 1 2 8c1 5 7 5 11 2zM13 10c5-10 12-9 11-2-1 5-7 5-11 2z" fill="#9EC8FF"/><path d="M13 10c-4 2-9 6-6 10 3 2 5-4 6-10zM13 10c4 2 9 6 6 10-3 2-5-4-6-10z" fill="#9EC8FF" opacity=".85"/></g><rect x="12.3" y="5" width="1.4" height="11" rx=".7" fill="#4A3B2E"/></svg><svg class="bf" viewBox="0 0 26 20" aria-hidden="true" style="left:67%;top:70%;animation-delay:-8s"><g class="wg"><path d="M13 10C8 0 1 1 2 8c1 5 7 5 11 2zM13 10c5-10 12-9 11-2-1 5-7 5-11 2z" fill="#FFD36B"/><path d="M13 10c-4 2-9 6-6 10 3 2 5-4 6-10zM13 10c4 2 9 6 6 10-3 2-5-4-6-10z" fill="#FFD36B" opacity=".85"/></g><rect x="12.3" y="5" width="1.4" height="11" rx=".7" fill="#4A3B2E"/></svg></div><div class="scrim" aria-hidden="true"></div>
    <div class="light" id="light" aria-hidden="true"></div>

    <div class="ui">
      <div class="hero-stack">
        <div class="head">
          <div class="kick"><span id="dname">Chủ nhật · 22 tháng 11</span><span>·</span><b id="clock">14:20</b></div>
          <h1 class="title" id="title"></h1>
          <p class="lead" id="lead">Bầu trời còn 6 đám mây. Xong một việc, mây tan và một bông hoa nở.</p>
        </div>
        <section class="focus" id="focus" aria-label="Việc đang làm">
          <div class="ring"><svg viewBox="0 0 66 66"><circle cx="33" cy="33" r="28" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="6"/><circle id="fring" cx="33" cy="33" r="28" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-dasharray="0 176" style="transition:stroke-dasharray .8s"/></svg><b id="fleft">25p</b></div>
          <div class="tx"><div class="k" id="fk">Đang diễn ra · 14:00 – 14:45</div><div class="n" id="fn">Gọi điện chốt tiến độ với nhóm thiết kế</div></div>
          <button class="btn g" type="button" id="fdone" title="Đánh dấu xong việc này" aria-label="Đánh dấu xong việc này"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
          <button class="btn w" type="button"><svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>Tập trung</button>
        </section>
        <button type="button" class="day-replan-trigger">Xếp lại hôm nay</button>
      </div>
      <div class="ghint" id="ghint"></div>
      <section class="side l" id="sideL" aria-label="Tuần này"><h3>Thời tiết tuần này <span id="nxc">8g tập trung</span></h3><div id="nxl"></div></section>
      <section class="side r" id="sideR" aria-label="Thói quen và gợi ý"><h3>Thói quen hôm nay <span id="hbc">2/4</span></h3><div class="habs" id="habs"></div>
        <div class="ai" id="aibox"><span class="s"><svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg></span><div id="aitx">Chiều nay dồn 3 việc. Dời <b>Rà soát biểu đồ</b> sang 15:15 và nghỉ lúc 15:00 nhé?<br><button type="button" id="aiok">Áp dụng</button></div></div></section>
      <nav class="dock" id="dock" aria-label="Tóm tắt và thời điểm">
        <div class="st"><b id="sd">1/7</b>việc</div><div class="sep"></div>
        <div class="st"><b id="sh">2/4</b>thói quen</div><div class="sep"></div>
        <div class="st"><b>1g15</b>tập trung</div><div class="sep"></div>
        <button type="button" class="addb"><svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M12 5v14M5 12h14"/></svg>Thêm việc</button>
        <div class="tm" role="group" aria-label="Xem thử thời điểm">
          <button type="button" data-t="now" class="on">Bây giờ</button>
          <button type="button" data-t="375">Bình minh</button>
          <button type="button" data-t="720">Trưa</button>
          <button type="button" data-t="1070">Hoàng hôn</button>
          <button type="button" data-t="1320">Đêm</button>
        </div>
      </nav>
      <div class="hint"><svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M8 13V5a2 2 0 114 0v6"/><path d="M12 11V9a2 2 0 114 0v2"/><path d="M16 11a2 2 0 114 0v4a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L5 14a2 2 0 013-2.6l0 1.6"/></svg>Bấm vào một đám mây khi bạn xong việc đó</div>
    </div>
    <div class="tip" id="tip"></div>
    <div class="toast" id="toast"></div>
  </main>`;
