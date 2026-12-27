/* Shader của hồ ở trang Hôm nay (mockup reports/ben-ho-chieu/ngay/ho-den-22-12.html, duyệt 22/12).
 * CANH: tranh, nước, trời, bóng và vệt sáng, vẽ vào khung nhỏ. MAN: phóng khung đó lên màn. VAT: thuyền buồm, đèn, vịt, đèn trời, vẽ đúng độ nét màn hình.
 * Tấm vật (thuyen.webp, vat.webp) có 4 hàng: ánh trời, nắng ngược, nến, độ trong; nhờ vậy một vật đổi sáng theo mọi cảnh. */
/* hd: cột hoa đăng (8 hổ phách, 11 đỏ cam). Đáy hoa cong nên bóng nước cũng gập theo đường cong đó. */
const CHUNG = `bool hd(float c){return(c>7.5&&c<8.5)||c>10.5;}
float base(float c){return c<5.5?.748:c<6.5?.672:c<7.5?.85:hd(c)?.722:.734;}
vec4 cel(float col,vec2 t,float lit,float l){t=clamp(t,.008,.992);bool v=col>5.5;vec2 u=vec2((col-(v?6.:0.)+t.x)/6.,t.y*.25);vec3 a,r,n;float al;
  if(v){a=textureLod(uV,u,l).rgb;r=textureLod(uV,u+vec2(0.,.25),l).rgb;n=textureLod(uV,u+vec2(0.,.5),l).rgb;al=textureLod(uV,u+vec2(0.,.75),l).r;}
  else{a=textureLod(uS,u,l).rgb;r=textureLod(uS,u+vec2(0.,.25),l).rgb;n=textureLod(uS,u+vec2(0.,.5),l).rgb;al=textureLod(uS,u+vec2(0.,.75),l).r;}
  bool hoa=hd(col);float lua=hoa?smoothstep(.62,1.,n.b)*smoothstep(0.,.3,lit):0.;n*=n;vec3 L=a*a*uAmb+r*r*uSunC+n/(n+.27)*(hoa?vec3(1.42,.76,.34):vec3(1.62,.98,.50))*lit+lua*mix(vec3(.9,.42,.08),vec3(1.55,1.02,.48),lua);return vec4(sqrt(L/(1.+.18*L)),smoothstep(.18,.82,al));}
vec4 spr(float col,vec2 t,float lit,float l){if(col<4.99){float f=floor(col),w=col-f;if(w>.02){vec4 A=cel(f,t,lit,l),B=cel(f+1.,t,lit,l);w=smoothstep(0.,1.,w);float al=mix(A.a,B.a,w);return vec4(mix(A.rgb*A.a,B.rgb*B.a,w)/max(al,.001),al);}}return cel(col,t,lit,l);}
`;
/** lớp dịu sau chữ và tối dần ở mép màn hình */
const POST = `vec3 post(vec3 c,vec2 uv){c=mix(c,c*vec3(.30,.27,.42),uDim*mix(smoothstep(uDimX,0.,uv.x)*(1.-.35*smoothstep(.55,1.,uv.y)),smoothstep(uDimX,uDimX*.35,uv.y),uNar));
  c*=1.-.48*pow(length((uv-.5)*vec2(.9,1.05)),2.4);return mix(c,c*vec3(.42,.42,.56),smoothstep(mix(.86,.70,uNar),mix(1.,.88,uNar),uv.y)*mix(.45,.66,uNar));}`;

const NHIEU = `float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.55+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.15;}`;

export const FULL = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;

export const CANH = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uDpr,uT,uLod,uMix,uNight,uMist,uDim,uDimX,uNar,uDay,uPhase;
uniform vec4 uMap,uSun,uMoon; uniform vec2 uPar; uniform vec3 uAmb,uSunC; uniform float uRain;
uniform sampler2D uA,uB,uM,uS,uV;
uniform vec4 uL[30],uP[30]; uniform int uN; uniform vec3 uR[8]; uniform vec3 uCua;
out vec4 o;
/* cửa sổ chưa sáng: kính thành màu trời tối, quầng ấm quanh cửa dịu xuống. r = tâm và nửa cạnh, đơn vị điểm ảnh của tranh 1600x1001 */
vec3 cua(vec3 c,vec2 p,vec4 r,float t){vec2 q=abs(p-r.xy)-r.zw;float g=length(max(q,0.));float am=smoothstep(.02,.30,c.r-c.b);
  float kinh=smoothstep(.9,-.4,max(q.x,q.y));vec3 l=vec3(dot(c,vec3(.3,.59,.11)));c=mix(c,l*vec3(.20,.25,.42)+vec3(.015,.02,.05),t*kinh*am);
  return mix(c,mix(l,c,.55)*vec3(.62,.62,.78),t*(1.-kinh)*exp(-g*g/70.)*.8);}
${NHIEU}
vec3 M1(vec2 a){return textureLod(uM,vec2(a.x,clamp(a.y,0.,.996)*.5),0.).rgb;}
vec3 M2(vec2 a,float l){return textureLod(uM,vec2(a.x,clamp(a.y,.004,1.)*.5+.5),l).rgb;}
vec3 sc(vec2 a,float l){float d=abs(a.y-.56)*.84;float k=smoothstep(0.,1.,clamp(uMix*1.48-d*.6,0.,1.));
  return mix(textureLod(uA,a,l).rgb,textureLod(uB,a,l).rgb,k);}
${CHUNG}
${POST}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uDpr; vec2 sz=uRes/uDpr; vec2 uv=px/sz;
  vec2 a=(px-uMap.xy)/uMap.zw; float low=max(a.y-.992,0.); if(a.y>.992)a.y=1.984-a.y;
  float d=M1(a).r; vec2 b=a+uPar*(d-.12); d=M1(b).r; b=a+uPar*(d-.12);
  vec2 s=b; vec3 m1=M1(s),m2=M2(s,0.); float front=m2.r,water=m1.g*(1.-front),sky=m2.g; float lod=uLod;
  vec2 k=vec2(1.6,1.); vec3 c;
  if(sky>.01){float v=.020*(1.-smoothstep(.33,.44,s.y))*smoothstep(0.,.04,1.-s.x);
    float p1=fract(uT*.016),p2=fract(p1+.5);c=mix(sc(s-vec2((p1-.5)*v,0.),lod),sc(s-vec2((p2-.5)*v,0.),lod),abs(2.*p1-1.));}
  else c=sc(s,lod);
  /* nước */
  float p=clamp((s.y-.641)/.2,0.,1.7),z=.10+p*.95; vec2 w=vec2((s.x-.6)*1.6/z,.42/z);
  vec2 n=vec2(0); float ring=0.;
  if(m1.g>.01){
    n=vec2(ns(vec2(w.x*7.+uT*.12,w.y*30.-uT*.55)),ns(vec2(w.x*5.-uT*.1+9.,w.y*24.+uT*.42)))-.5;
    vec2 of=n*vec2(.0085,.0085)*z;
    for(int i=0;i<8;i++){float ag=uT-uR[i].z;if(ag>0.&&ag<4.5){vec2 q=(s-uR[i].xy)*vec2(1.6,3.4);float r=length(q)+1e-4,x=r-ag*.085;float g=sin(x*210.)*exp(-abs(x)*52.)*exp(-ag*.85);ring+=g;of+=q/r*g*.0042;}}
    if(uRain>.01)for(int j=0;j<2;j++){float fj=float(j);vec2 g=vec2(w.x*(5.+fj*3.),w.y*(9.+fj*6.))+fj*3.7,id=floor(g),f=fract(g)-.5;float h=h1(id+fj*17.),ag=fract(uT*(.55+.3*h)+h*7.);
      vec2 q=f-(vec2(h1(id+2.3),h1(id+5.1))-.5)*.4;float rr=length(q*vec2(1.,1.25)),x=rr-ag*.42;float g2=exp(-x*x*900.)*(1.-ag)*step(.35,h);ring+=g2*uRain*1.1;of+=normalize(q+1e-4)*g2*.0025*uRain;}
    vec2 t=s+of*water;t.y=max(t.y,.6425);float ok=smoothstep(.35,.8,M1(t).g);c=mix(c,sc(t,lod),ok*water);
    float lx=mix(uSun.x,uMoon.x,step(uSun.w,uMoon.w));float gl=ns(vec2(w.x*24.,w.y*70.-uT*.9))*ns(vec2(w.x*41.+3.,w.y*52.+uT*.7));
    float col=exp(-pow((s.x-lx+n.x*.02)/(.016+.055*p),2.));vec3 lc=uSun.w>uMoon.w?vec3(1.,.74,.42):vec3(.80,.86,1.);
    c+=lc*water*(1.-smoothstep(.75,1.25,p))*smoothstep(.40,.72,gl)*(col*1.15*max(uSun.w*(1.-uDay),uMoon.w)+uDay*.30);
    c+=water*ring*mix(vec3(.10),vec3(.16,.14,.12),uNight);
  }
  /* sao, mặt trời, trăng */
  if(sky>.01){vec2 q=s*k;
    if(uNight>.01){vec2 g=q*46.,i=floor(g),f=fract(g)-.5;float r=h1(i);float st=step(.90,r)*smoothstep(.10,.0,length(f-(vec2(h1(i+3.),h1(i+7.))-.5)*.7));
      c+=sky*uNight*st*(.55+.45*sin(uT*(.6+r*2.)+r*90.))*smoothstep(.46,.12,s.y)*vec3(1.,.95,.86)*(.5+fract(r*31.));}
    if(uSun.w>.001){float r=length(q-uSun.xy*k)/uSun.z;
      c+=sky*uSun.w*vec3(1.,.62,.30)*(.24*exp(-r*.55)+.16*exp(-r*.18))*(1.-uDay*.45);}
    if(uMoon.w>.001){float r=length(q-uMoon.xy*k)/uMoon.z;
      float full=.5-.5*cos(uPhase);c+=sky*uMoon.w*vec3(.62,.70,1.)*(.30*exp(-r*.75)+.13*exp(-r*.22))*(.35+.65*full);}
  }
  /* cửa sổ căn nhà sáng dần theo việc đã xong */
  if(uCua.x+uCua.y+uCua.z>.004){vec2 q=s*vec2(1600.,1001.);if(q.x>1300.&&q.x<1470.&&q.y>585.&&q.y<655.){
    if(uCua.x>.002)c=cua(c,q,vec4(1345.2,621.8,15.4,14.6),uCua.x);if(uCua.y>.002)c=cua(c,q,vec4(1405.,621.8,8.8,14.),uCua.y);if(uCua.z>.002)c=cua(c,q,vec4(1433.,621.8,9.2,14.),uCua.z);}
    if(uNight>.01&&water>.01&&q.x>1300.&&q.x<1475.&&q.y>655.&&q.y<830.){ /* vệt cửa sổ in dưới nước cũng tắt theo */
      float e=min(1.,uCua.x*smoothstep(34.,18.,abs(q.x-1345.))+uCua.y*smoothstep(24.,10.,abs(q.x-1403.))+uCua.z*smoothstep(26.,12.,abs(q.x-1435.)));
      float am=smoothstep(-.02,.16,c.r-c.b);vec3 l=vec3(dot(c,vec3(.3,.59,.11)));c=mix(c,l*vec3(.42,.48,.80),e*am*water*uNight*smoothstep(830.,780.,q.y));}}
  /* khói bếp */
  {float y=(.512-b.y)/.17;if(y>0.&&y<1.){float cx=.8735+.012*y*sin(uT*.3+y*3.)+.022*y*y;float wd=.0035+.016*y;float x=(b.x-cx)/wd;
    float t=exp(-x*x)*fb(vec2(x*.8+3.,y*5.-uT*.5))*smoothstep(0.,.08,y)*pow(1.-y,1.6);c=mix(c,mix(vec3(.93,.90,.93),vec3(.55,.56,.72),uNight),t*.55*(1.-m2.b));}}
  /* sương sớm */
  if(uMist>.01){float g=fb(vec2(s.x*4.-uT*.03,s.y*16.))*fb(vec2(s.x*7.+uT*.045,s.y*9.+4.));float bd=exp(-pow((s.y-.645)/.055,2.));c=mix(c,mix(vec3(.96,.86,.90),vec3(.62,.62,.80),uNight),.74*(1.-exp(-g*bd*2.9*uMist*(1.-front*.85))));}
  /* dưới mỗi vật: bóng tiếp xúc, bóng phản chiếu, vệt sáng trên nước */
  for(int i=0;i<uN;i++){vec4 L=uL[i],P=uP[i];vec2 q=(b-L.xy)*k/L.z;float far=L.w>.01?3.4:1.1;if(abs(q.x)>far||abs(q.y)>far||P.z<.01)continue;
    float col=P.x,bs=base(col);bool hoa=hd(col),sk=col>6.5&&col<7.5;vec2 hc=vec2(q.x,q.y+(sk?.42:.17));float rr=dot(hc,hc);
    if(!sk){vec2 gq=vec2(q.x*(1.+.5*max(q.y,0.)),(q.y-.05)*.60);c+=vec3(1.,.55,.23)*water*L.w*P.z*exp(-dot(gq,gq)*1.9)*(.20+1.05*max(n.y+n.x,-.2));
      if(abs(q.x)<.55&&q.y>-.2&&q.y<.8){float vy=q.y+bs,t0=bs-(hoa?.06*min(1.,q.x*q.x*9.):0.);vec2 sh=vec2(q.x*2.6,(vy-t0-.012)*11.);c*=1.-.44*water*P.z*exp(-dot(sh,sh));
        if(vy>t0&&!sk){float dy=vy-t0;vec2 t=vec2(q.x+n.x*.30*(.25+dy*2.),t0-dy*.95+n.y*.10);if(P.w<0.)t.x=-t.x;
          vec4 e=spr(col,t+vec2(.5,0.),L.w,2.2);c=mix(c,e.rgb*(hoa?vec3(.92,.80,.74):vec3(1.)),e.a*water*P.z*(hoa?.74:.50)*clamp(1.-dy*(hoa?1.6:1.9),0.,1.));}}
      /* ánh nến vỡ thành vệt vàng lung linh dưới hoa đăng, gợn sóng đi qua cũng bắt sáng */
      if(hoa&&L.w>.01){float y=q.y+.02;if(y>0.&&y<2.&&abs(q.x)<.8){float g=ns(vec2(w.x*22.+uT*.12,w.y*88.-uT*.75))*ns(vec2(w.x*37.+5.,w.y*61.+uT*.55));
          c+=vec3(1.,.60,.19)*water*L.w*P.z*exp(-pow(q.x/(.13+.15*y),2.))*exp(-y*1.35)*(.10+1.15*smoothstep(.26,.52,g));}
        c+=vec3(1.,.62,.24)*water*max(ring,0.)*L.w*P.z*exp(-rr*.7)*.55;}}
    c+=vec3(1.,.52,.24)*L.w*P.z*(1.-front*.45)*(.30*exp(-rr*4.2)+.075*exp(-rr*.62));}
  c*=1.-smoothstep(0.,.10,low)*.72; c=post(c,uv);
  c+=(h1(gl_FragCoord.xy+fract(uT))-.5)/180.; o=vec4(c,1.);
}`;

/* Nước và trời lấy từ tấm cảnh (30 hình/giây). Nhà, cây, núi, cầu đứng yên nên lấy nét thẳng từ tranh ở đúng độ nét màn hình:
 * màu = tấm cảnh × (tranh nét / tranh mờ cùng chỗ), nhờ vậy vẫn giữ đủ ánh đèn, sương, cửa sổ, lớp dịu của tấm cảnh.
 * NET tính sẵn tỉ số đó vào một tấm (chia 4), chỉ tính lại khi cảnh dịch chuyển hay đổi màu; độ trong = 1 ở chỗ đứng yên. */
export const NET = `#version 300 es
precision highp float;uniform sampler2D uA,uB,uM;uniform vec2 uOut,uPar,uPar0;uniform float uDpr,uLod,uLod0,uMix;uniform vec4 uMap;out vec4 o;
vec3 M1(vec2 a){return textureLod(uM,vec2(a.x,clamp(a.y,0.,.996)*.5),0.).rgb;}
vec2 M2(vec2 a){return textureLod(uM,vec2(a.x,clamp(a.y,.004,1.)*.5+.5),0.).rg;}
/* phóng tranh bằng Catmull-Rom (5 lần đọc): nét hơn hẳn phóng thường */
vec3 cr(sampler2D t,vec2 a){vec2 z=vec2(textureSize(t,0)),p=a*z,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,m=(c+w2/w)/z,l=(c-1.)/z,h=(c+2.)/z;
  vec4 r=vec4(textureLod(t,vec2(m.x,l.y),0.).rgb,1.)*(w.x*w0.y)+vec4(textureLod(t,vec2(l.x,m.y),0.).rgb,1.)*(w0.x*w.y)+vec4(textureLod(t,m,0.).rgb,1.)*(w.x*w.y)+vec4(textureLod(t,vec2(h.x,m.y),0.).rgb,1.)*(w3.x*w.y)+vec4(textureLod(t,vec2(m.x,h.y),0.).rgb,1.)*(w.x*w3.y);return max(r.rgb/r.a,0.);}
vec3 net(sampler2D t,vec2 a){return uLod>.05?textureLod(t,a,uLod).rgb:cr(t,a);}
void main(){vec2 v=gl_FragCoord.xy/uOut,uv=vec2(v.x,1.-v.y),a=(uv*uOut/uDpr-uMap.xy)/uMap.zw;
  float d=M1(a).r;d=M1(a+uPar*(d-.12)).r;vec2 b=a+uPar*(d-.12),b0=a+uPar0*(d-.12),m2=M2(b);float nuoc=M1(b).g*(1.-m2.x);
  float dat=(1.-smoothstep(.975,.99,a.y))*(1.-smoothstep(.02,.35,nuoc))*(1.-smoothstep(.1,.9,m2.y)*(1.-smoothstep(.36,.45,b.y)));
  vec3 r=vec3(1.);
  if(dat>.001){float k=smoothstep(0.,1.,clamp(uMix*1.48-abs(b.y-.56)*.504,0.,1.)),l=uLod0+.6;vec3 n=vec3(0),g=vec3(0);
    if(k<.999){n+=net(uA,b)*(1.-k);g+=textureLod(uA,b0,l).rgb*(1.-k);}if(k>.001){n+=net(uB,b)*k;g+=textureLod(uB,b0,l).rgb*k;}
    r=mix(r,clamp((n+.012)/(g+.012),0.,4.),dat);}
  o=vec4(r*.25,step(.5,dat));}`;

/* Đưa lên màn: hòa hai tấm cảnh, nhân tấm nét, rồi vẽ đĩa mặt trời, trăng (quầng sáng đã có trong tấm cảnh). */
export const MAN = `#version 300 es
precision highp float;uniform sampler2D uT0,uT1,uN0,uM;uniform vec2 uOut,uPar;uniform float uHoa,uDpr,uDay,uPhase,uDim,uDimX,uNar;uniform vec4 uK0,uK1,uMap,uSun,uMoon;out vec4 o;
${POST}
${NHIEU}
void main(){vec2 v=gl_FragCoord.xy/uOut;vec3 m=texture(uT0,v*uK0.xy+uK0.zw).rgb;vec4 r=texelFetch(uN0,ivec2(gl_FragCoord.xy),0);
  if(uHoa<.999&&r.a<.5)m=mix(texture(uT1,v*uK1.xy+uK1.zw).rgb,m,uHoa);
  m*=r.rgb*4.;
  if(uSun.w+uMoon.w>.001){vec2 uv=vec2(v.x,1.-v.y),b=(uv*uOut/uDpr-uMap.xy)/uMap.zw-uPar*.12,k=vec2(1.6,1.);
    float r0=length((b-uSun.xy)*k)/uSun.z;vec2 q=(b-uMoon.xy)*k/uMoon.z;float r1=length(q);
    if((r0<1.03&&uSun.w>.001)||(r1<1.03&&uMoon.w>.001)){float sky=textureLod(uM,vec2(b.x,b.y*.5+.5),0.).g;
      m=mix(m,post(mix(vec3(1.,.95,.68),vec3(1.,.98,.88),uDay),uv),smoothstep(1.02,.98,r0)*sky*uSun.w);
      if(r1<1.03){q=vec2(q.x*.94-q.y*.34,q.x*.34+q.y*.94);float zz=sqrt(max(0.,1.-r1*r1)),li=smoothstep(-.06,.22,q.x*sin(uPhase)-zz*cos(uPhase)),n=fb(q*2.1+4.)*.6+fb(q*4.6)*.4;
        vec3 mc=mix(vec3(.80,.80,.86),vec3(1.,.97,.88),smoothstep(.30,.66,n))*(.80+.20*zz);float al=smoothstep(1.02,.98,r1)*sky*uMoon.w;m=mix(m,post(mc,uv),al*li)+vec3(.05,.06,.10)*al*(1.-li);}}}
  o=vec4(m,1.);}`;

/* Cành hoa: lớp riêng (hoa.webp, tách bằng scripts/gen_canh_hoa.py), vẽ đúng độ nét màn hình và đổi màu theo cảnh.
 * Gốc cành ở mép phải đứng yên, càng ra ngọn càng đưa nhiều; mỗi nhánh lệch nhịp nhau một chút. uCA, uCB: ma trận màu của hai cảnh đang hòa vào nhau. */
export const HOA_V = `#version 300 es
uniform vec4 uMap;uniform vec2 uCss;out vec2 vA;
void main(){int v=gl_VertexID;vec2 c=vec2(v==1||v==2||v==4?1.:0.,v==2||v==4||v==5?1.:0.);vA=mix(vec2(.60,-.03),vec2(1.03,.46),c);
  vec2 p=uMap.xy+vA*uMap.zw;gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0.,1.);}`;

export const HOA_F = `#version 300 es
precision highp float;
uniform vec4 uMap;uniform vec2 uPar,uCss;uniform float uDpr,uT,uGust,uMix,uDim,uDimX,uNar;uniform vec3 uAmb,uSunC;uniform sampler2D uS,uV,uT1;uniform mat4x3 uCA,uCB;in vec2 vA;out vec4 o;
${CHUNG}
${POST}
void main(){vec2 b=vA+uPar*.30;vec2 g=vec2((1.-b.x)*1.6,b.y-.12);float w=smoothstep(.0,.52,length(g));w*=w;
  float gu=.55+.45*sin(uT*.23+b.x*2.)+uGust,f=b.x*7.+b.y*11.;
  vec2 s=b+w*gu*vec2(sin(uT*.8+b.y*3.)*.0034+sin(uT*1.7+f)*.0011,sin(uT*.95+b.x*4.)*.0040+sin(uT*2.1+f*1.3)*.0010);
  vec4 h=texture(uT1,(s*vec2(1600.,1001.)-vec2(992.,0.))/vec2(608.,440.));if(h.a<.004)discard;
  float k=smoothstep(0.,1.,clamp(uMix*1.48-abs(vA.y-.56)*.504,0.,1.));
  vec3 c=max(mix(uCA*h,uCB*h,k),0.);vec2 uv=vec2(gl_FragCoord.x/uDpr/uCss.x,1.-gl_FragCoord.y/uDpr/uCss.y);o=vec4(post(c,uv),h.a);}`;

export const VAT_V = `#version 300 es
precision highp float;
uniform vec4 uMap; uniform vec2 uPar,uCss; uniform vec4 uL[30],uP[30];
out vec2 vT;out vec2 vB;flat out vec4 vL,vP;
void main(){vec4 L=uL[gl_InstanceID],P=uP[gl_InstanceID];int v=gl_VertexID;vec2 c=vec2(v==1||v==2||v==4?1.:0.,v==2||v==4||v==5?1.:0.);
  float col=P.x,bs=col<5.5?.748:col<6.5?.672:col<7.5?.85:col<8.5||col>10.5?.722:.734;vec2 t=c-vec2(.5,bs);float cs=cos(P.y),sn=sin(P.y);vec2 q=vec2(t.x*cs+t.y*sn,-t.x*sn+t.y*cs);
  vec2 b=L.xy+q*L.z/vec2(1.6,1.);float d=.14+.5*pow(clamp((L.y-.641)/.2,0.,1.6),.8);if(col>6.5&&col<7.5)d=.12;vec2 px=uMap.xy+(b-uPar*(d-.12))*uMap.zw;
  vT=c;vB=b;vL=L;vP=P;gl_Position=vec4(px.x/uCss.x*2.-1.,1.-px.y/uCss.y*2.,0.,1.);}`;

export const VAT_F = `#version 300 es
precision highp float;
uniform vec4 uMap; uniform vec2 uPar,uCss; uniform vec4 uL[30],uP[30];
uniform float uDpr,uDim,uDimX,uNar;uniform vec3 uAmb,uSunC;uniform sampler2D uM,uS,uV;in vec2 vT;in vec2 vB;flat in vec4 vL,vP;out vec4 o;
${CHUNG}
${POST}
void main(){vec2 t=vT;if(vP.w<0.)t.x=1.-t.x;float l=clamp(log2(512./(vL.z*uMap.w/1.6*uDpr)),0.,4.);vec4 e=spr(vP.x,t,vL.w,l);
  float bs=base(vP.x);if(vP.x<6.5||vP.x>7.5)e.a*=smoothstep(bs+.022,bs-.004,t.y);
  /* hoa đăng: chân hoa ướt sẫm lại, chiếc ở xa lẫn dần vào sương trên mặt hồ */
  if(hd(vP.x)){e.rgb*=mix(.70,1.,smoothstep(bs,bs-.09,t.y));e.rgb=mix(e.rgb,sqrt(uAmb)*.62,(1.-smoothstep(.655,.74,vL.y))*(.34-.16*min(vL.w,1.)));}
  float fr=textureLod(uM,vec2(vB.x,clamp(vB.y,.004,1.)*.5+.5),0.).r;if(vB.y>.55&&vL.y>.668&&!(vP.x>6.5&&vP.x<7.5))fr=0.;vec2 uv=vec2(gl_FragCoord.x/uDpr,gl_FragCoord.y/uDpr);uv=vec2(uv.x/uCss.x,1.-uv.y/uCss.y);
  float al=e.a*vP.z*(1.-fr);o=vec4(post(e.rgb,uv)*al,al);}`;
