/** GLSL original do Estúdio Felps. Convenção: uv com v=0 no topo; cores pré-multiplicadas pelo alfa. */
export const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a; gl_Position=vec4(a*2.-1.,0.,1.); }`
export const VS_FLIP = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a; gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,0.,1.); }`
export const VS_LAYER = `#version 300 es
in vec2 a; out vec2 uv; uniform mat4 mvp; uniform vec2 size,anchor; void main(){ uv=a; gl_Position=mvp*vec4((a-.5)*size-anchor,0.,1.); }`

const HEAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform vec2 res; uniform float time; uniform float k;
`
const LIB = `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+71.7)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
float luma(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 rgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 un(vec4 c){ return c.a>0.?c.rgb/c.a:vec3(0.); }
vec2 mir(vec2 p){ p=abs(mod(p+1.,2.)-1.); return p; }
vec3 screen(vec3 a,vec3 b){ return a+b-a*b; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
`

export const COPY = HEAD + `uniform float op; void main(){ o=texture(tex,uv)*op; }`
/** cópia final para a tela, com pontilhado que evita faixas ao reduzir para 8 bits */
export const OUT = HEAD + LIB + `uniform vec3 bg; uniform float keep; void main(){ vec4 c=texture(tex,uv); c.rgb=clamp(c.rgb+bg*(1.-c.a),0.,1.); float a=mix(1.,c.a,keep); if(keep>.5) c.rgb=c.a>0.?texture(tex,uv).rgb/c.a:vec3(0.); float n=(hash(gl_FragCoord.xy)-.5)/255.; o=vec4(clamp(c.rgb+n,0.,1.),a); }`

export const LAYER = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform vec2 size; uniform vec4 crop; uniform float radius,opacity,reveal; uniform bool premul;
uniform int nMask; uniform vec4 mBox[4]; uniform vec4 mOpt[4]; uniform float mRot[4]; uniform int mType[4]; uniform int mN[4]; uniform vec2 mPts[48];
float sdBox(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }
float poly(vec2 p,int off,int n){ float d=1e9,s=1.; for(int i=0,j=n-1;i<n;j=i,i++){ vec2 a=mPts[off+i]*size,b=mPts[off+j]*size,e=b-a,w=p-a; vec2 q=w-e*clamp(dot(w,e)/dot(e,e),0.,1.); d=min(d,dot(q,q)); bvec3 c=bvec3(p.y>=a.y,p.y<b.y,e.x*w.y>e.y*w.x); if(all(c)||all(not(c))) s*=-1.; } return s*sqrt(d); }
void main(){
  vec4 c=texture(tex,uv); if(!premul) c.rgb*=c.a;
  vec2 px=uv*size, lo=crop.xz*size, hi=(1.-crop.yw)*size, mid=(lo+hi)*.5;
  float d=sdBox(px-mid,max((hi-lo)*.5,vec2(0.)),radius), fw=max(length(vec2(dFdx(px.x),dFdy(px.y)))*.7,1e-4);
  float a=opacity*((crop!=vec4(0.)||radius>0.)?1.-smoothstep(-fw,fw*.3,d):1.);
  if(reveal<1.) a*=1.-smoothstep(reveal*1.15-.15,reveal*1.15,uv.x);
  float m=1.; bool any=false;
  if(nMask>0){ float add=0.; bool hasAdd=false; float sub=1.;
    for(int i=0;i<nMask;i++){ vec2 p=(uv-mBox[i].xy)*size; float cs=cos(mRot[i]),sn=sin(mRot[i]); p=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); vec2 h=max(mBox[i].zw*size*.5,vec2(.5)); float dd;
      if(mType[i]==0) dd=sdBox(p,h,0.); else if(mType[i]==1){ float l=length(p/h); dd=(l-1.)*min(h.x,h.y); } else dd=poly(px,i*12,mN[i]);
      float f=max(mOpt[i].x*min(size.x,size.y),fw); float v=1.-smoothstep(-f*.5,f*.5,dd);
      if(mOpt[i].z>.5) sub*=1.-v*mOpt[i].y; else { add=max(add,v*mOpt[i].y); hasAdd=true; } }
    m=(hasAdd?add:1.)*sub; }
  o=c*a*m;
}`

export const BLEND_IDS: Record<string, number> = { normal: 0, multiply: 1, screen: 2, overlay: 3, add: 4, softlight: 5, darken: 6, lighten: 7, difference: 8, colordodge: 9 }
export const BLEND = HEAD + `uniform sampler2D base; uniform int mode;
float ov(float b,float s){ return b<.5?2.*b*s:1.-2.*(1.-b)*(1.-s); }
float sl(float b,float s){ return s<.5?b-(1.-2.*s)*b*(1.-b):b+(2.*s-1.)*((b<.25?((16.*b-12.)*b+4.)*b:sqrt(b))-b); }
vec3 bl(vec3 b,vec3 s){ if(mode==1) return b*s; if(mode==2) return b+s-b*s; if(mode==3) return vec3(ov(b.r,s.r),ov(b.g,s.g),ov(b.b,s.b)); if(mode==4) return min(b+s,1.); if(mode==5) return vec3(sl(b.r,s.r),sl(b.g,s.g),sl(b.b,s.b)); if(mode==6) return min(b,s); if(mode==7) return max(b,s); if(mode==8) return abs(b-s); if(mode==9) return min(b/max(1.-s,1e-3),1.); return s; }
void main(){ vec4 S=texture(tex,uv),B=texture(base,uv); vec3 s=S.a>0.?S.rgb/S.a:vec3(0.),b=B.a>0.?B.rgb/B.a:vec3(0.); vec3 c=mix(s,bl(b,clamp(s,0.,1.)),B.a); o=vec4(c*S.a+B.rgb*(1.-S.a),S.a+B.a*(1.-S.a)); }`
/** camada de ajuste: mistura original e processado por opacidade/máscara (alfa de m) */
export const MIXM = HEAD + `uniform sampler2D base,m; void main(){ o=mix(texture(base,uv),texture(tex,uv),texture(m,uv).a); }`

export const BLUR = HEAD + `uniform vec2 dir; uniform float sigma; void main(){ vec4 c=texture(tex,uv); float w=1.; int n=int(ceil(sigma*2.6)); for(int i=1;i<=40;i+=2){ if(i>n+1) break; float a=float(i),b=a+1.,wa=exp(-a*a/(2.*sigma*sigma)),wb=exp(-b*b/(2.*sigma*sigma)),t=wa+wb,p=(a*wa+b*wb)/t; c+=(texture(tex,uv+dir*p)+texture(tex,uv-dir*p))*t; w+=2.*t; } o=c/w; }`
export const BRIGHT = HEAD + LIB + `uniform float th; void main(){ vec4 c=texture(tex,uv); float l=max(c.r,max(c.g,c.b)); o=c*smoothstep(th-.1,th+.2,l); }`

export const GRADE = HEAD + LIB + `
precision highp sampler3D;
uniform float mixv,exposure,contrast,highlights,shadows,whites,blacks,temperature,tint,saturation,vibrance,hue,vignette,vignetteSoft,lutMix,lutSize; uniform vec3 lift,gam,gain; uniform sampler2D curves; uniform sampler3D lut; uniform bool selOn; uniform float sHue,sRange,sSoft,sDH,sDS,sDL;
void main(){ vec4 s=texture(tex,uv); if(s.a<=0.){o=s;return;} vec3 src=s.rgb/s.a,c=max(src,0.);
  vec3 l=pow(c,vec3(2.2))*exp2(exposure*2.); l*=vec3(1.+temperature*.35,1.-tint*.25,1.-temperature*.35)*vec3(1.+tint*.12,1.,1.+tint*.12); c=pow(max(l,0.),vec3(1./2.2));
  c=c*(1.+gain)+lift*(1.-c); c=pow(max(c,0.),1./max(1.+gam,.05));
  float y=luma(c); c+=c*shadows*.9*(1.-smoothstep(0.,.55,y))*(1.-y); c+=highlights*.35*smoothstep(.45,1.,y)*(highlights>0.?1.-y*.6:1.); c+=whites*.25*smoothstep(.6,1.,y); c+=blacks*.2*(1.-smoothstep(0.,.35,y));
  if(contrast!=0.){ float q=contrast>0.?1.+contrast*1.6:1.+contrast*.8; vec3 x=clamp(c,0.,1.),p=vec3(.435); vec3 S=mix(p*pow(x/p,vec3(q)),1.-(1.-p)*pow((1.-x)/(1.-p),vec3(q)),step(p,x)); c=S+max(c-1.,0.); }
  y=luma(c); float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)); float st=mx>0.?(mx-mn)/mx:0.; c=mix(vec3(y),c,max(0.,1.+saturation+vibrance*(1.-st)*(1.-st*.4)));
  c=clamp(c,0.,1.);
  if(hue!=0.){ float a=radians(hue); vec3 kk=vec3(.57735); c=clamp(c*cos(a)+cross(kk,c)*sin(a)+kk*dot(kk,c)*(1.-cos(a)),0.,1.); }
  vec3 e=(c*255.+.5)/256.; c=vec3(texture(curves,vec2(e.r,.5)).r,texture(curves,vec2(e.g,.5)).g,texture(curves,vec2(e.b,.5)).b);
  if(selOn){ vec3 h=rgb2hsv(c); float d=abs(fract(h.x-sHue/360.+.5)-.5)*360.,w=(1.-smoothstep(sRange,sRange+max(sSoft,1.),d))*smoothstep(.06,.2,h.y)*smoothstep(.04,.14,h.z); vec3 n=vec3(fract(h.x+sDH/360.),clamp(h.y*(1.+sDS),0.,1.),clamp(h.z*(1.+sDL*.8),0.,1.)); c=mix(c,hsv2rgb(n),w); }
  if(lutSize>0.) c=mix(c,texture(lut,(c*(lutSize-1.)+.5)/lutSize).rgb,lutMix);
  if(vignette!=0.){ vec2 v=(uv-.5)*vec2(min(res.x/res.y,1.6),1.); float d=length(v)*1.35; c*=1.-vignette*smoothstep(1.-vignetteSoft*.8-.25,1.35,d*1.25); }
  o=vec4(mix(src,c,mixv)*s.a,s.a); }`

/** Efeitos de uma passada: corpo de vec4 fx(vec2 p, vec4 s). Parâmetros chegam como u_<nome>. */
export const FX: Record<string, string> = {
  grain: `float t=floor(time*24.); vec2 q=floor(p*res/max(u_size*k,1.)); vec3 n=vec3(hash(q+t*1.7),hash(q+t*2.3+40.),hash(q+t*3.1+80.))-.5; n=mix(n.xxx,n,u_chroma); float y=luma(un(s)); return vec4(s.rgb+n*u_amount*.35*(1.-.65*y)*s.a,s.a);`,
  flare: `vec2 A=vec2(res.x/res.y,1.),c=vec2(u_x,u_y),d=(p-c)*A; float r=length(d); vec3 L=color*(.035/(r*r*3.+.02))*.55; L+=color*vec3(.7,.85,1.2)*exp(-abs(d.y)*90.)*exp(-abs(d.x)*1.6)*u_streak; vec2 ax=vec2(.5)-c; for(int i=1;i<6;i++){ float f=float(i); vec2 g=(p-(c+ax*f*.42))*A; float sz=.025+.03*hash(vec2(f,3.)); L+=hsv2rgb(vec3(fract(f*.19+.05),.55,1.))*smoothstep(sz,sz*.7,length(g))*.13; } L+=vec3(1.,.8,.6)*smoothstep(.02,.0,abs(r-.34))*.06; L*=u_amount; return vec4(screen(s.rgb,clamp(L,0.,1.)*s.a),s.a);`,
  vignette: `float d=length((p-.5)*vec2(min(res.x/res.y,1.6),1.)); return vec4(s.rgb*(1.-u_amount*smoothstep(u_size,u_size+u_soft,d*1.3)),s.a);`,
  chromatic: `vec2 d=(p-.5)*u_amount*.03*(1.+dot(p-.5,p-.5)*4.); vec4 a=vec4(0.); float R=0.,G=0.,B=0.,al=0.; for(int i=0;i<6;i++){ float t=float(i)/5.; R+=texture(tex,p+d*t).r; B+=texture(tex,p-d*t).b; vec4 g=texture(tex,p+d*(t-.5)*.4); G+=g.g; al+=g.a; } return vec4(R,G,B,al)/6.;`,
  dirblur: `vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle)))*u_amount*k/res; vec4 c=vec4(0.); float j=hash(gl_FragCoord.xy)-.5; for(int i=0;i<24;i++) c+=texture(tex,p+d*((float(i)+j)/23.-.5)); return c/24.;`,
  leak: `float t=time*u_speed*.25; vec2 q=p*vec2(res.x/res.y,1.); float a=fbm(q*1.1+vec2(t,-t*.6)); float e=pow(clamp(1.-min(p.x,1.-p.x)*2.2+(a-.5)*1.4,0.,1.),2.)*(.6+.4*sin(t*3.+p.y*2.)); vec3 c=mix(color,vec3(1.,.75,.35),a)*e*u_amount; return vec4(screen(s.rgb,clamp(c,0.,1.)*s.a),s.a);`,
  filmlook: `float fr=floor(time*24.); vec2 w=(hash2(vec2(fr,1.))-.5)*u_weave*.004; vec4 b=texture(tex,p+w); vec3 h=vec3(0.); for(int i=0;i<16;i++){ float a=float(i)*2.4,r=sqrt(float(i)+.5)*4.5*k; vec3 q=texture(tex,p+w+vec2(cos(a),sin(a))*r/res).rgb; h+=max(q-.72,0.); } h=h/16.*vec3(1.,.35,.12)*3.*u_halation; vec3 c=un(b)+h; c=mix(vec3(luma(c)),c,.88); c=c/(c+.18)*1.17; c=mix(c,c*vec3(1.03,1.,.93)+vec3(.012,.012,.03),1.); vec2 g=floor(p*res/max(1.4*k,1.)); c+=(hash(g+fr*1.3)-.5)*.075; c*=1.+(hash(vec2(fr,9.))-.5)*.025; return mix(s,vec4(clamp(c,0.,1.)*b.a,b.a),u_amount);`,
  letterbox: `float h=(res.x/u_ratio)/res.y; float b=max(0.,(1.-h)*.5); float m=step(b,p.y)*step(p.y,1.-b); return mix(vec4(0.,0.,0.,1.),s,m);`,
  shake: `float t=time*u_speed; vec2 d=vec2(fbm(vec2(t*1.7,3.))-.47,fbm(vec2(9.,t*1.9))-.47)*u_amount*.09; float a=(fbm(vec2(t*1.3,20.))-.47)*u_amount*.07; float z=1.+u_amount*.1; vec2 A=vec2(res.x/res.y,1.); vec2 q=rot(a)*((p-.5)*A)/A/z+.5+d; return texture(tex,mir(q));`,
  zoomblur: `vec2 c=vec2(u_x,u_y); vec4 a=vec4(0.); float j=hash(gl_FragCoord.xy); for(int i=0;i<28;i++) a+=texture(tex,c+(p-c)*(1.-u_amount*.6*(float(i)+j)/28.)); return a/28.;`,
  sharpen: `vec2 e=u_radius*k/res; vec4 b=(texture(tex,p+vec2(e.x,0.))+texture(tex,p-vec2(e.x,0.))+texture(tex,p+vec2(0.,e.y))+texture(tex,p-vec2(0.,e.y)))*.25; return vec4(clamp(s.rgb+(s.rgb-b.rgb)*u_amount*1.8,0.,s.a),s.a);`,
  noise: `float n=hash(p*res+fract(time)*917.)-.5; return vec4(clamp(s.rgb+n*u_amount*s.a,0.,1.),s.a);`,
  distort: `float t=time*u_speed*3.; vec2 q=p+vec2(sin(p.y*u_freq*3.+t),cos(p.x*u_freq*3.+t*.8))*u_amount*.04; return texture(tex,mir(q));`,
  bulge: `vec2 A=vec2(res.x/res.y,1.),c=vec2(u_x,u_y),d=(p-c)*A; float r=length(d)/.75; float f=r<1.?pow(max(r,1e-4),u_amount>0.?u_amount*.9:u_amount*.5):1.; return texture(tex,mir(c+d*f/A));`,
  pixelate: `vec2 z=max(u_size*k,1.)/res; return texture(tex,(floor((p-.5)/z)+.5)*z+.5);`,
  glitch: `float t=floor(time*u_speed*14.); float on=step(1.-u_amount*.75,hash(vec2(t,2.))); float b=floor(p.y*mix(8.,40.,hash(vec2(t,5.)))); float h=step(.72,hash(vec2(b,t))); float dx=(hash(vec2(b,t+7.))-.5)*.25*u_amount*h*on; float c=.012*u_amount*(.3+on); vec2 q=vec2(p.x+dx,p.y); vec4 g=texture(tex,mir(q)); vec4 r=vec4(texture(tex,mir(q+vec2(c,0.))).r,g.g,texture(tex,mir(q-vec2(c,0.))).b,g.a); r.rgb*=1.-.12*u_amount*step(.5,fract(p.y*res.y/k/4.)); return r;`,
  rgbsplit: `vec2 d=vec2(cos(radians(u_angle)),sin(radians(u_angle)))*u_amount*k/res; vec4 a=texture(tex,p+d),b=texture(tex,p-d); return vec4(a.r,s.g,b.b,max(s.a,max(a.a,b.a)));`,
  displace: `float t=time*u_speed*.35; vec2 q=p*u_scale; vec2 d=vec2(fbm(q+t),fbm(q+vec2(5.2,1.3)-t))-.47; return texture(tex,mir(p+d*u_amount*.25));`,
  coloradjust: `vec3 c=un(s)+u_bright*.5; c=(c-.5)*(1.+u_contrast*(u_contrast>0.?1.5:1.))+.5; c=mix(vec3(luma(c)),c,1.+u_sat*(u_sat>0.?1.5:1.)); float a=radians(u_hue); vec3 kk=vec3(.57735); c=c*cos(a)+cross(kk,c)*sin(a)+kk*dot(kk,c)*(1.-cos(a)); return vec4(clamp(c,0.,1.)*s.a,s.a);`,
  mono: `return vec4(mix(s.rgb,vec3(luma(s.rgb)),u_amount),s.a);`,
  duotone: `float y=smoothstep(.02,.98,luma(un(s))); vec3 c=mix(hsv2rgb(vec3(u_hueA/360.,.75,.22)),hsv2rgb(vec3(u_hueB/360.,.45,1.)),y); return vec4(mix(s.rgb,c*s.a,u_amount),s.a);`,
  edges: `vec2 e=1.2*k/res; float gx=0.,gy=0.; for(int i=-1;i<=1;i++){ float w=i==0?2.:1.; gx+=w*(luma(texture(tex,p+vec2(e.x,float(i)*e.y)).rgb)-luma(texture(tex,p+vec2(-e.x,float(i)*e.y)).rgb)); gy+=w*(luma(texture(tex,p+vec2(float(i)*e.x,e.y)).rgb)-luma(texture(tex,p+vec2(float(i)*e.x,-e.y)).rgb)); } float g=clamp(length(vec2(gx,gy))*u_amount*1.5,0.,1.); return vec4(vec3(g)*s.a,s.a);`,
  halftone: `float z=u_size*k; mat2 R=rot(.785); vec2 q=R*(p*res)/z; vec2 g=fract(q)-.5; vec3 c=un(texture(tex,(transpose(R)*((floor(q)+.5)*z))/res)); float r=sqrt(1.-luma(c))*.72; float m=smoothstep(r+.08,r-.08,length(g)); return vec4(mix(s.rgb,mix(vec3(.97),c*.35,m)*s.a,u_amount),s.a);`,
  paper: `vec2 q=p*res/k/u_scale; float f=fbm(q*.035)*.5+fbm(q*vec2(.5,.09))*.25+vn(q*.9)*.25; float g=(f-.47)*u_amount; vec3 c=un(s); c=c*(1.+g*1.1)+g*.18; c=mix(c,c*vec3(1.02,.99,.93),u_amount*.8); return vec4(clamp(c,0.,1.)*s.a,s.a);`,
  dust: `vec2 A=vec2(res.x/res.y,1.); vec3 L=vec3(0.); for(int i=0;i<3;i++){ float f=float(i)+1.; vec2 q=p*A*(5.+f*4.)+vec2(time*u_speed*.12*f,-time*u_speed*.2/f)+f*13.; vec2 id=floor(q),g=fract(q)-.5; vec2 o2=(hash2(id)-.5)*.7; float h=hash(id+5.); float z=.02+.07*hash(id+9.); L+=smoothstep(z,z*.2,length(g-o2))*step(1.-u_amount*.45,h)*(.35+.4*sin(time*2.*h+h*40.)); } return vec4(screen(s.rgb,clamp(L*vec3(1.,.95,.86),0.,1.)*s.a),s.a);`,
  scratches: `float t=floor(time*u_speed*12.); vec3 c=s.rgb; for(int i=0;i<5;i++){ float f=float(i); float x=hash(vec2(t,f)); float on=step(1.-u_amount*.8,hash(vec2(t,f+20.))); float d=abs(p.x-x-(vn(vec2(p.y*4.,f+t))-.5)*.01); c+=on*smoothstep(1.4*k/res.x,0.,d)*.45*step(.25,vn(vec2(p.y*9.,t+f)))*s.a; } vec2 q=p*vec2(res.x/res.y,1.)*9.+hash2(vec2(t))*40.; float b=step(.985-u_amount*.03,hash(floor(q)))*smoothstep(.22,.05,length(fract(q)-.5+(vn(q*6.)-.5)*.3)); return vec4(clamp(c-b*.7*s.a,0.,1.),s.a);`,
  smoke: `vec2 q=p*vec2(res.x/res.y,1.)*u_scale; float t=time*u_speed*.12; vec2 w=vec2(fbm(q+t),fbm(q+vec2(3.1,7.7)-t)); float d=smoothstep(.35,.85,fbm(q+w*1.6+vec2(-t*.7,t*.9)))*u_amount*(.55+.45*p.y); return vec4(mix(s.rgb,color*s.a,clamp(d,0.,1.)),s.a);`,
  rays: `vec2 A=vec2(res.x/res.y,1.),d=(p-vec2(u_x,u_y))*A; float a=atan(d.y,d.x),r=length(d),t=time*u_speed*.15; float v=vn(vec2(a*7.+t,t*2.))*.6+vn(vec2(a*17.-t*1.5,t))*.4; v=smoothstep(.42,.95,v)*exp(-r*1.1)*1.7*u_amount; return vec4(screen(s.rgb,clamp(color*v,0.,1.)*s.a),s.a);`,
  overlay: `float n=fbm(p*vec2(res.x/res.y,1.)*u_scale*6.+time*u_speed*.4); vec3 b=un(s); vec3 c=mix(2.*b*n,1.-2.*(1.-b)*(1.-n),step(.5,b)); return vec4(mix(b,c,u_amount)*s.a,s.a);`,
  organic: `vec2 q=p*vec2(res.x/res.y,1.)*u_scale*2.; float t=time*u_speed*.3,m=9.,m2=9.; vec2 id=floor(q),g=fract(q); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 n=vec2(x,y); vec2 h=.5+.4*sin(t+6.28*hash2(id+n)); float d=length(n+h-g); if(d<m){m2=m;m=d;} else m2=min(m2,d);} float e=smoothstep(.02,.22,m2-m); vec3 c=mix(color*.35,color,e)*(1.1-m*.6); return vec4(mix(s.rgb,screen(s.rgb*.75,c*.55*s.a),u_amount),s.a);`,
  chroma: `vec3 c=un(s); vec2 K=vec2(dot(color,vec3(-.1687,-.3313,.5)),dot(color,vec3(.5,-.4187,-.0813))),C=vec2(dot(c,vec3(-.1687,-.3313,.5)),dot(c,vec3(.5,-.4187,-.0813))); float d=distance(C,K); float a=smoothstep(u_sim,u_sim+u_smooth+.001,d); float sp=pow(clamp(1.-(d-u_sim)/.3,0.,1.),1.5)*u_spill; float g=luma(c); if(color.g>color.b){ float lim=max(c.r,c.b); c.g=mix(c.g,min(c.g,lim),sp>0.?u_spill:0.); } else { float lim=max(c.r,c.g); c.b=mix(c.b,min(c.b,lim),sp>0.?u_spill:0.); } float al=s.a*a; return vec4(c*al,al);`,
}
export function fxSource(id: string, params: string[]) {
  return HEAD + LIB + `uniform vec3 color; uniform float mixv; ${params.map((p) => `uniform float u_${p};`).join('')}
vec4 fx(vec2 p, vec4 s){ ${FX[id]} }
void main(){ vec4 s=texture(tex,uv); o=mix(s,fx(uv,s),mixv); }`
}
/** composições das passadas múltiplas: b = versão desfocada */
export const FX_MULTI: Record<string, string> = {
  bloom: `return vec4(screen(s.rgb,clamp(b.rgb*u_amount,0.,1.)*max(s.a,b.a)),s.a);`,
  glow: `float a=clamp(b.a*u_amount,0.,1.); vec3 g=mix(b.rgb,color*b.a,.65)*u_amount; vec4 r; r.a=s.a+a*(1.-s.a); r.rgb=s.a>.999?screen(s.rgb,clamp(max(b.rgb-.25,0.)*u_amount*color,0.,1.)):s.rgb+clamp(g,0.,1.)*(1.-s.a)+max(b.rgb-.4,0.)*u_amount*.4*s.a; return r;`,
  dof: `float d=length((p-vec2(u_x,u_y))*vec2(res.x/res.y,1.)); return mix(s,b,smoothstep(u_size,u_size+u_soft,d));`,
  dropshadow: `float a=texture(blurred,p-vec2(u_dx,u_dy)*k/res).a*u_amount*(1.-s.a); return vec4(s.rgb+color*a,s.a+a);`,
}
export function fxMulti(id: string, params: string[]) {
  return HEAD + LIB + `uniform sampler2D blurred; uniform vec3 color; uniform float mixv; ${params.map((p) => `uniform float u_${p};`).join('')}
vec4 fx(vec2 p, vec4 s, vec4 b){ ${FX_MULTI[id]} }
void main(){ vec4 s=texture(tex,uv); o=mix(s,fx(uv,s,texture(blurred,uv)),mixv); }`
}

/** Transições: A(p) = cena que sai, B(p) = cena que entra, t = progresso linear, I = intensidade, D = direção */
const TR: Record<string, string> = {
  dissolve: `return mix(A(p),B(p),smoothstep(0.,1.,t));`,
  fadeblack: `vec4 c=t<.5?A(p)*(1.-smoothstep(0.,.48,t)):B(p)*smoothstep(.52,1.,t); float al=t<.5?A(p).a:B(p).a; return vec4(c.rgb,al);`,
  fadewhite: `vec4 a=A(p),b=B(p); vec4 c=t<.5?mix(a,vec4(a.a),smoothstep(0.,.5,t)):mix(vec4(b.a),b,smoothstep(.5,1.,t)); return c;`,
  zoom: `float e=ez(t); float za=1.+e*2.2*I,zb=1.+(1.-e)*-.55*I; vec4 a=vec4(0.),b=vec4(0.); float bl=sin(t*3.14159)*.22*I,j=hash(gl_FragCoord.xy); for(int i=0;i<12;i++){ float f=1.-bl*(float(i)+j)/12.; a+=A(mir((p-.5)/za*f+.5)); b+=B(mir((p-.5)/zb*f+.5)); } return mix(a,b,smoothstep(.35,.65,t))/12.;`,
  whip: `float e=ez(t); vec4 c=vec4(0.); float v=sin(t*3.14159)*.35*I,j=hash(gl_FragCoord.xy); for(int i=0;i<16;i++){ vec2 q=p+D*(e*2.+v*((float(i)+j)/16.-.5)); float s=dot(q-.5,D); c+=(e<.5?A(mir(q)):B(mir(q-D*2.))); } return c/16.;`,
  glitch: `float f=floor(t*14.); float b=floor(p.y*18.); float h=hash(vec2(b,f)); float pw=sin(t*3.14159)*I; vec2 q=p+vec2((h-.5)*.35*pw*step(.45,h),0.); float c=.03*pw; bool u=hash(vec2(b*.37,f+3.))<smoothstep(.15,.85,t); vec4 x=u?B(mir(q)):A(mir(q)); float r=u?B(mir(q+vec2(c,0.))).r:A(mir(q+vec2(c,0.))).r; float g=u?B(mir(q-vec2(c,0.))).b:A(mir(q-vec2(c,0.))).b; return vec4(r,x.g,g,x.a);`,
  light: `vec4 c=mix(A(p),B(p),smoothstep(.4,.6,t)); float e=pow(sin(t*3.14159),1.6)*I; float s=1.-abs(p.x-mix(-.3,1.3,t)+(p.y-.5)*.35); vec3 L=vec3(1.,.82,.58)*pow(clamp(s,0.,1.),3.)*e*1.5+vec3(1.,.9,.75)*e*.35; return vec4(screen(c.rgb,clamp(L,0.,1.)*c.a),c.a);`,
  blur: `float r=sin(t*3.14159)*.055*I; vec4 c=vec4(0.); float j=hash(gl_FragCoord.xy)*6.28,m=smoothstep(.3,.7,t); for(int i=0;i<32;i++){ float a=float(i)*2.39996+j,q=sqrt((float(i)+.5)/32.)*r; vec2 d=vec2(cos(a),sin(a))*q/vec2(asp,1.); c+=mix(A(mir(p+d)),B(mir(p+d)),m); } return c/32.;`,
  mask: `float e=ez(t); float d=length((p-.5)*vec2(asp,1.)); float R=e*length(vec2(asp,1.))*.55; return mix(A(p),B(p),1.-smoothstep(R-.012,R+.004,d));`,
  wipe: `float s=dot(p-.5,D)+.5; float e=ez(t)*1.08-.04; return mix(A(p),B(p),smoothstep(-.03,.03,s-(1.-e)));`,
  push: `float e=ez(t); vec2 q=p+D*e; vec2 c=step(vec2(0.),q)*step(q,vec2(1.)); return c.x*c.y>0.?A(q):B(q-D);`,
  slide: `float e=ez(t); vec2 q=p-D*(1.-e); vec2 c=step(vec2(0.),q)*step(q,vec2(1.)); vec4 a=A(p)*vec4(vec3(1.-.45*e*I),1.); if(c.x*c.y>0.){ vec4 b=B(q); return b+a*(1.-b.a); } return a;`,
  spin: `float e=ez(t); vec4 c=vec4(0.); float bl=sin(t*3.14159)*.5*I,j=hash(gl_FragCoord.xy); vec2 S=vec2(asp,1.); for(int i=0;i<14;i++){ float w=bl*((float(i)+j)/14.-.5); vec2 q=(p-.5)*S; vec2 qa=rot(-(e*3.1416*I+w))*q/(1.+e*.6)/S+.5,qb=rot((1.-e)*3.1416*I-w)*q/(1.6-e*.6)/S+.5; c+=t<.5?A(mir(qa)):B(mir(qb)); } return c/14.;`,
  ink: `float n=fbm(p*vec2(asp,1.)*4.)*.7+length((p-.5)*vec2(asp,1.))*.45; float e=t*1.5-.2; float m=smoothstep(e+.05,e-.05,n); vec4 c=mix(A(p),B(p),m); float ed=smoothstep(.08,0.,abs(n-e)); return vec4(c.rgb*(1.-ed*.45*I),c.a);`,
}
export const TR_IDS = Object.keys(TR)
export const trSource = (id: string) => HEAD + LIB + `uniform sampler2D texB; uniform float t,I,asp; uniform vec2 D;
vec4 A(vec2 p){ return texture(tex,p); } vec4 B(vec2 p){ return texture(texB,p); }
float ez(float x){ return x<.5?8.*x*x*x*x:1.-pow(-2.*x+2.,4.)/2.; }
vec4 tr(vec2 p){ ${TR[id] ?? TR.dissolve} }
void main(){ o=tr(uv); }`
export const HEAD_MIX = HEAD + `uniform sampler2D b; uniform float m; void main(){ o=mix(texture(tex,uv),texture(b,uv),m); }`
