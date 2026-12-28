// All GLSL. Physically based shading, volumetric sky, screen-space GI and reflections.
'use strict';
const GL_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265
layout(std140) uniform G { mat4 VP, iVP, pVP, S0, S1; vec4 cam, sun, sunC, misc, misc2, amb; vec4 cars[10]; };
// cam.w time | sun.w wetness | sunC.w rain | misc: dome blend, dome lods, width, height | misc2: near, far, cloud shadow, car count
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float sat(float x){ return clamp(x,0.,1.); }
// Undefined GLSL maths gives NaN on some GPUs, and bloom then spreads it over the whole screen in white.
// The compile step routes these calls through guarded versions.
float Pow(float a,float b){ return pow(max(abs(a),float(1e-7)),b); } float Sqrt(float a){ return sqrt(max(a,float(0.))); } float Step(float a,float b,float x){ float d=b-a; d=mix(d,float(1e-6),abs(d)<1e-6); float q=clamp((x-a)/d,0.,1.); return q*q*(3.-2.*q); }
vec2 Pow(vec2 a,vec2 b){ return pow(max(abs(a),vec2(1e-7)),b); } vec2 Sqrt(vec2 a){ return sqrt(max(a,vec2(0.))); } vec2 Norm(vec2 a){ return a*inversesqrt(max(dot(a,a),1e-24)); } vec2 Step(vec2 a,vec2 b,vec2 x){ vec2 d=b-a; d=mix(d,vec2(1e-6),lessThan(abs(d),vec2(1e-6))); vec2 q=clamp((x-a)/d,0.,1.); return q*q*(3.-2.*q); }
vec3 Pow(vec3 a,vec3 b){ return pow(max(abs(a),vec3(1e-7)),b); } vec3 Sqrt(vec3 a){ return sqrt(max(a,vec3(0.))); } vec3 Norm(vec3 a){ return a*inversesqrt(max(dot(a,a),1e-24)); } vec3 Step(vec3 a,vec3 b,vec3 x){ vec3 d=b-a; d=mix(d,vec3(1e-6),lessThan(abs(d),vec3(1e-6))); vec3 q=clamp((x-a)/d,0.,1.); return q*q*(3.-2.*q); }
vec4 Pow(vec4 a,vec4 b){ return pow(max(abs(a),vec4(1e-7)),b); } vec4 Sqrt(vec4 a){ return sqrt(max(a,vec4(0.))); } vec4 Norm(vec4 a){ return a*inversesqrt(max(dot(a,a),1e-24)); } vec4 Step(vec4 a,vec4 b,vec4 x){ vec4 d=b-a; d=mix(d,vec4(1e-6),lessThan(abs(d),vec4(1e-6))); vec4 q=clamp((x-a)/d,0.,1.); return q*q*(3.-2.*q); }
vec2 Step(float a,float b,vec2 x){ return Step(vec2(a),vec2(b),x); } vec3 Step(float a,float b,vec3 x){ return Step(vec3(a),vec3(b),x); }
vec3 clean(vec3 c,float m){ return vec3(c.x>=0.&&c.x<=m?c.x:c.x>m?m:0.,c.y>=0.&&c.y<=m?c.y:c.y>m?m:0.,c.z>=0.&&c.z<=m?c.z:c.z>m?m:0.); }
`;
const GL_LIT = `
uniform sampler2D domeA, domeB, tNoise; uniform sampler3D tVol; uniform sampler2DShadow sh0, sh1;
vec2 domeUV(vec3 d){ d.y=max(d.y,0.); d=normalize(d); return d.xz/(1.+d.y)*.485+.5; }
vec3 sky(vec3 d,float lod){ vec2 u=domeUV(d); return mix(textureLod(domeA,u,lod).rgb,textureLod(domeB,u,lod).rgb,misc.x); }
vec3 envSpec(vec3 r,float rough){ float l=misc.y*sqrt(rough)*.95; vec3 s=sky(vec3(r.x,abs(r.y)*.9+.02,r.z),l); return mix(amb.rgb*.55,s,smoothstep(-.12,.10,r.y)); }
vec3 irr(vec3 n){ vec3 up=sky(vec3(n.x*.55,max(n.y,0.)+.35,n.z*.55),misc.y-2.); return mix(amb.rgb,up,smoothstep(-1.,.7,n.y)); }
float pcf(sampler2DShadow s,vec3 p,float t){ float a=0.; for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1))-.5; a+=texture(s,vec3(p.xy+o*t*1.5,p.z)); } return a*.25; }
float cloudSh(vec3 P){ vec2 q=P.xz+sun.xz/max(sun.y,.15)*(1500.-P.y); float n=textureLod(tVol,vec3(q*.00012+cam.w*.0008,.3).xzy,1.).r; return mix(1.,smoothstep(.72,.5,n),misc2.z); }
float shadow(vec3 P,vec3 N){
  float d=distance(P,cam.xyz); vec3 a=(S0*vec4(P+N*.025,1)).xyz*.5+.5, b=(S1*vec4(P+N*.22,1)).xyz*.5+.5; float s=1.;
  if(all(lessThan(abs(b-.5),vec3(.495)))){ float e=max(abs(b.x-.5),abs(b.y-.5))*2.; s=mix(pcf(sh1,b,1./2048.),1.,smoothstep(.85,.99,e)); }
  if(all(lessThan(abs(a-.5),vec3(.495)))){ float e=max(abs(a.x-.5),abs(a.y-.5))*2.; s=min(mix(pcf(sh0,a,1./2048.),1.,smoothstep(.85,.99,e)),1.)*mix(s,1.,smoothstep(.99,.8,e)*.0); }
  return s*cloudSh(P); }
float D(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d+1e-6); }
float Vis(float nl,float nv,float a){ float k=a*.5+.0001; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec2 envBRDF(float r,float nv){ vec4 c=r*vec4(-1,-.0275,-.572,.022)+vec4(1,.0425,1.04,-.04); float a=min(c.x*c.x,exp2(-9.28*nv))*c.x+c.y; return vec2(-1.04,1.04)*a+c.zw; }
// Cook-Torrance GGX + image light from the volumetric sky; coat = clear lacquer
vec3 pbr(vec3 P,vec3 N,vec3 V,vec3 alb,float met,float ro,float ao,float coat,float sh,bool noSpec){
  vec3 L=sun.xyz,H=normalize(L+V); float nl=sat(dot(N,L)),nv=max(dot(N,V),.02),nh=sat(dot(N,H)),vh=sat(dot(V,H)); ro=clamp(ro,.045,1.); float a=ro*ro;
  vec3 F0=mix(vec3(.04),alb,met),F=F0+(1.-F0)*pow(1.-vh,5.),df=alb*(1.-met);
  vec3 c=(df/PI*(1.-F)+D(nh,a)*Vis(nl,nv,a)*F)*nl*sh*sunC.rgb;
  c+=df*irr(N)*ao;
  if(!noSpec){ vec2 e=envBRDF(ro,nv); vec3 R=reflect(-V,N); float so=sat(pow(nv+ao,2.)-1.+ao); c+=envSpec(R,ro)*(F0*e.x+e.y)*so;
    if(coat>0.){ float f=(.04+.96*pow(1.-nv,5.))*coat; c=c*(1.-f)+envSpec(R,.03)*f*so+D(nh,.004)*Vis(nl,nv,.004)*(.04+.96*pow(1.-vh,5.))*nl*sh*sunC.rgb*coat; } }
  return c; }
vec3 fog(vec3 c,vec3 P){ vec3 d=P-cam.xyz; float l=length(d); d/=l; float k=mix(.00016,.0021,sunC.w)*exp(-max(P.y,0.)*.004); float f=1.-exp(-l*k-l*l*mix(1.2e-8,9e-7,sunC.w)); vec3 s=sky(vec3(d.x,.03,d.z),misc.y*.55); s+=sunC.rgb*.035*pow(sat(dot(d,sun.xyz)),6.); return mix(c,s,f); }
float carAO(vec3 P){ float o=1.; for(int i=0;i<int(misc2.w);i++){ vec2 d=P.xz-cars[i].xy; if(dot(d,d)>25.) continue; vec2 q=vec2(d.x*cars[i].w-d.y*cars[i].z,d.x*cars[i].z+d.y*cars[i].w); vec2 b=abs(q)-vec2(.62,2.0); float e=length(max(b,0.))+min(max(b.x,b.y),0.); o*=1.-.82*smoothstep(.55,-.35,e);
   vec2 w=abs(vec2(abs(q.x)-.79,abs(q.y)-1.8))-vec2(.16,.07); float g=length(max(w,0.)); o*=1.-.85*smoothstep(.26,0.,g); } return o; }
// Long-lens cameras: drop whatever stands between the lens and the player's car
void clearView(vec3 P){ if(amb.w>.999) return; vec2 a=cars[0].xy-cam.xz,b=P.xz-cam.xz; float l=length(a); a/=l; float t=dot(a,b); if(t>l-2.) return; float w=max(5.5*max(t,0.)/l*1.6,.9)+1.2; float e=abs(a.x*b.y-a.y*b.x); if(e<w*(.86+.28*h12(floor(gl_FragCoord.xy)))) discard; }
layout(location=0) out vec4 oC; layout(location=1) out vec4 oN;
void emit(vec3 c,vec3 N,float ro,float flag){ oC=vec4(clean(c,60.),1.); if(dot(N,N)<.01||N!=N) N=vec3(0,1,0); ro=clamp(ro,0.,1.); vec2 o=N.xz/(abs(N.x)+abs(N.y)+abs(N.z)); if(N.y<0.) o=(1.-abs(o.yx))*vec2(o.x>=0.?1.:-1.,o.y>=0.?1.:-1.); oN=vec4(o*.5+.5,ro,flag); }
`;
const GL_QUAD = `#version 300 es
out vec2 uv; void main(){ uv=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; gl_Position=vec4(uv*2.-1.,1.,1.); }`;

const SH = {};
// ---------- one-off texture bakes ----------
const TILE = `
vec2 hp(vec2 p,float n){ p=mod(p,n); return h22(p+n*7.3); }
float vn(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=hp(i,n).x,b=hp(i+vec2(1,0),n).x,c=hp(i+vec2(0,1),n).x,d=hp(i+1.,n).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fb(vec2 u,float n){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(u*n,n); n*=2.; a*=.5; } return s; }
vec2 wo(vec2 p,float n){ vec2 i=floor(p),f=fract(p); float d=9.,e=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y),o=hp(i+g,n); vec2 r=g+.15+.7*o-f; float q=dot(r,r); if(q<d){ d=q; e=hp(i+g+31.,n).y; } } return vec2(sqrt(d),e); }`;
SH.noise = `in vec2 uv; out vec4 o;` + TILE + `void main(){ o=vec4(fb(uv,4.),fb(uv+.37,8.),fb(uv+.71,16.),wo(uv*12.,12.).x); }`;
SH.asphalt = `in vec2 uv; out vec4 o;` + TILE + `
vec2 hgt(vec2 u){ vec2 a=wo(u*64.,64.),b=wo(u*120.+.5,120.); float s1=sqrt(max(0.,1.-a.x*a.x*3.4))*(.55+.45*a.y),s2=sqrt(max(0.,1.-b.x*b.x*3.4))*(.4+.4*b.y); float h=max(s1,s2*.8); return vec2(h+.18*fb(u,32.),mix(b.y,a.y,step(s2*.8,s1))); }
void main(){ float e=1./1024.; vec2 h=hgt(uv); float x=hgt(uv+vec2(e,0)).x-h.x,y=hgt(uv+vec2(0,e)).x-h.x; vec3 n=normalize(vec3(-x*3.2,-y*3.2,1.)); o=vec4(n.xy*.5+.5,h.x*.8,h.y); }`;
SH.ground = `in vec2 uv; out vec4 o;` + TILE + `
float bl(vec2 u){ float h=0.; for(int k=0;k<4;k++){ float a=float(k)*.8+.3; vec2 q=u+vec2(vn(u*20.,20.),vn(u*20.+9.,20.))*.02*float(k); float n=vn(vec2(q.x*(200.-float(k)*30.),q.y*(26.+float(k)*24.)),1000.); h=max(h,n*(.6+.4*vn(u*40.+float(k)*7.,40.))); } return h; }
void main(){ float e=1./1024.,h=bl(uv); float x=bl(uv+vec2(e,0))-h,y=bl(uv+vec2(0,e))-h; vec3 n=normalize(vec3(-x*2.,-y*2.,1.)); o=vec4(n.xy*.5+.5,h,fb(uv,8.)); }`;
SH.vol = `in vec2 uv; out vec4 o; uniform float z;
vec3 h3(vec3 p,float n){ p=mod(p,n); p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
float pn(vec3 p,float n){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); float r=0.; for(int k=0;k<8;k++){ vec3 g=vec3(k&1,(k>>1)&1,k>>2); vec3 w=mix(1.-u,u,g); r+=w.x*w.y*w.z*dot(h3(i+g,n)*2.-1.,f-g); } return r; }
float wn(vec3 p,float n){ vec3 i=floor(p),f=fract(p); float d=9.; for(int k=0;k<27;k++){ vec3 g=vec3(k%3,(k/3)%3,k/9)-1.; vec3 r=g+h3(i+g,n)-f; d=min(d,dot(r,r)); } return 1.-sqrt(d); }
void main(){ vec3 p=vec3(uv,z); float pf=0.,a=1.,n=4.; for(int i=0;i<4;i++){ pf+=a*pn(p*n,n); n*=2.; a*=.5; } pf=pf*.5+.5; float w=wn(p*4.,4.)*.625+wn(p*8.,8.)*.25+wn(p*16.,16.)*.125; float g=wn(p*8.,8.)*.6+wn(p*16.,16.)*.3+wn(p*24.,24.)*.1; o=vec4(clamp(w+pf*(1.-w)*.95-.12,0.,1.),g,wn(p*20.,20.),pf); }`;

// ---------- volumetric sky dome, ray-marched a few tiles per frame ----------
SH.dome = `in vec2 uv; out vec4 o; uniform sampler3D tVol; uniform vec4 sunD; uniform vec4 cl; // cl: coverage, density, storm, time
const float Re=6371e3,Ra=6451e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6);
float ex(float mu,float h,float r){ return sqrt(max(0.,r*r*0.+2.*0.+(Re+h)*(Re+h)*mu*mu+Ra*Ra-(Re+h)*(Re+h)))-(Re+h)*mu; }
vec2 od(float mu,float h){ float t=ex(mu,h,0.),d=t/5.; vec2 s=vec2(0); for(int i=0;i<5;i++){ float q=d*(float(i)+.5),y=sqrt(q*q+2.*q*mu*(Re+h)+(Re+h)*(Re+h))-Re; s+=exp(-max(y,0.)/vec2(8000.,1200.))*d; } return s; }
vec3 trans(float mu,float h){ vec2 d=od(max(mu,.0),h); return exp(-bR*d.x-6e-6*d.y*1.1); }
vec3 atm(vec3 d){ float mu=dot(d,sunD.xyz),t=ex(d.y,50.,0.),pr=.0597*(1.+mu*mu),g=.76,pm=.1194*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5)); vec3 s=vec3(0); vec2 D=vec2(0); float p=0.;
 for(int i=0;i<14;i++){ float a=float(i+1)/14.; a*=a; float q=t*a,dt=q-p,m=(p+q)*.5; p=q; float r=sqrt(m*m+2.*m*d.y*Re+Re*Re),y=r-Re; vec2 e=exp(-y/vec2(8000.,1200.))*dt; D+=e; vec3 n=vec3(0,Re,0)+d*m; float sm=dot(n,sunD.xyz)/r; vec2 l=od(max(sm,.0),y); vec3 T=exp(-bR*(D.x+l.x)-6e-6*(D.y+l.y)*1.1); s+=T*(e.x*bR*pr+e.y*6e-6*pm); }
 return s*22.*sunD.w+vec3(.010,.018,.034)*sunD.w; }
float dens(vec3 p,bool fine){ float lo=mix(1300.,600.,cl.z),hi=mix(3300.,2800.,cl.z),h=(p.y-lo)/(hi-lo); if(h<0.||h>1.) return 0.; vec3 w=p+vec3(cl.w*14.,0,cl.w*6.);
 vec4 n=textureLod(tVol,w*vec3(1.2e-4,1.7e-4,1.2e-4),0.); float cv=cl.x+.22*(textureLod(tVol,vec3(w.x*2.1e-5,.4,w.z*2.1e-5),0.).a-.5)*2.; float pr=smoothstep(0.,.12,h)*smoothstep(1.,mix(.35,.6,cl.z),h);
 float b=n.r*pr; float d=sat((b-(1.-cv))/max(cv,.05)); if(fine&&d>0.){ vec4 e=textureLod(tVol,w*9e-4,0.); d=sat(d-(1.-d)*.42*(1.-(e.g*.65+e.b*.35))); } return d*cl.y; }
float hg(float m,float g){ return .0796*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5); }
void main(){ vec2 p=(uv-.5)/.485; float r=dot(p,p); if(r>1.){ p/=sqrt(r); r=1.; } vec3 d=normalize(vec3(2.*p.x,max(1.-r,.004),2.*p.y));
 vec3 c=atm(d); float lo=mix(1300.,600.,cl.z),hi=mix(3300.,2800.,cl.z);
 float A=Re*d.y,a=(2.*Re*lo+lo*lo)/(A+sqrt(A*A+2.*Re*lo)),b=(2.*Re*hi+hi*hi)/(A+sqrt(A*A+2.*Re*hi)); b=min(b,a+14000.);
 vec3 ss=trans(sunD.y,1500.)*22.*sunD.w, top=atm(normalize(vec3(d.x*.2,1.,d.z*.2)))*1.35, bot=mix(vec3(.30,.29,.25),vec3(.16),cl.z)*(ss*max(sunD.y,0.)*.10+top*.5);
 float mu=dot(d,sunD.xyz),ph=mix(hg(mu,.75),hg(mu,-.15),.45)*1.15; const int N=STEPS; float dt=(b-a)/float(N),t=a+dt*h12(gl_FragCoord.xy); vec3 S=vec3(0); float T=1.,dw=0.,ws=0.;
 for(int i=0;i<N&&T>.01;i++,t+=dt){ vec3 q=d*t; q.y+=t*t*(1.-d.y*d.y)/(2.*Re); float k=dens(q,true); if(k<=.001) continue; float l=0.,st=90.; vec3 z=q; for(int j=0;j<5;j++){ z+=sunD.xyz*st; l+=dens(z,j<2)*st; st*=1.7; }
  float ab=l*.030; float be=max(exp(-ab),.45*exp(-ab*.25))*mix(1.,1.-exp(-k*60.*.030*2.),.35); float h=sat((q.y-lo)/(hi-lo)); vec3 L=ss*be*ph*3.1*mix(1.,.14,cl.z)+mix(bot,top,h*.75+.15)*mix(.62,.58,cl.z)*mix(1.,.42+.58*h,cl.z); float e=exp(-k*dt*.030); S+=T*(1.-e)*L; dw+=T*(1.-e)*t; ws+=T*(1.-e); T*=e; }
 float dist=ws>0.?dw/ws:0.; float f=exp(-dist/mix(26000.,11000.,cl.z)); vec3 cc=S+c*T; c=mix(mix(c,cc,.0),cc,f);
 vec3 gr=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.93,1.,1.07),cl.z*.8); c=mix(gr,vec3(dot(top,vec3(.33)))*vec3(.44,.47,.50),cl.z*.75*smoothstep(.25,0.,d.y));
 o=vec4(clean(c,200.),sat(T)); }`;
SH.sky = `in vec2 uv; uniform float sunVis;` + GL_LIT + `void main(){ vec4 p=iVP*vec4(uv*2.-1.,1.,1.); vec3 d=normalize(p.xyz/p.w-cam.xyz); vec3 c=sky(vec3(d.x,max(d.y,.004),d.z),0.); float m=dot(d,sun.xyz),t=mix(texture(domeA,domeUV(d)).a,texture(domeB,domeUV(d)).a,misc.x); c+=sunC.rgb*(smoothstep(.99988,.99996,m)*18.+pow(sat(m),1800.)*.7+pow(sat(m),90.)*.03)*t*t*sunVis; emit(c,vec3(0,1,0),1.,0.); }`;

// ---------- world geometry ----------
SH.meshV = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in float aM; layout(location=4) in vec3 aC;
uniform mat4 M; out vec3 P,N,O; out vec2 U; out vec3 C; flat out int m; void main(){ vec4 p=M*vec4(aP,1); P=p.xyz; O=aP; N=mat3(M)*aN; U=aU; C=aC; m=int(aM+.5); gl_Position=VP*p; }`;
SH.ribV = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in float aM; layout(location=4) in vec3 aC;
out vec3 P,N; out vec2 U; out vec4 K; void main(){ P=aP; N=aN; U=aU; K=vec4(aM,aC); gl_Position=VP*vec4(aP,1); }`;
const GRASS = `
vec3 grass(vec3 P,vec3 N,float dT,out vec3 n,out float ro){ vec4 a=texture(tGround,P.xz*.32),b=texture(tGround,P.zx*.071+.3),l=texture(tNoise,P.xz*.0023),q=texture(tNoise,P.xz*.017); float d=distance(P,cam.xyz)*amb.w,f=exp(-d*.02);
 float h=mix(.45,a.b,f*.8+.2)*.7+b.b*.3; vec3 c=mix(vec3(.030,.052,.012),vec3(.115,.160,.036),h*(.6+.8*q.r)); c=mix(c,vec3(.20,.18,.075),smoothstep(.46,.72,l.r*.6+q.g*.45)*.65); c=mix(c,vec3(.045,.060,.018),smoothstep(.2,.7,dT)*.6); c=mix(c,vec3(.16,.15,.13),smoothstep(.80,.62,N.y));
 c*=mix(1.,.72,sun.w); vec2 g=(a.xy*2.-1.)*f*.9; n=normalize(N+vec3(g.x,0,g.y)); ro=mix(.92,.55,sun.w*.6); return c; }`;
SH.terrain = `in vec3 P,N; in vec2 U; in vec4 K; uniform sampler2D tGround;` + GL_LIT + GRASS + `void main(){ vec3 V=normalize(cam.xyz-P),n; float ro; vec3 a=grass(P,normalize(N),K.y,n,ro); emit(fog(pbr(P,n,V,a,0.,ro,1.,0.,shadow(P,N),false),P),n,ro,0.); }`;
SH.road = `in vec3 P,N; in vec2 U; in vec4 K; uniform sampler2D tGround,tAsph; uniform vec2 trk;` + GL_LIT + GRASS + `
float ripple(vec2 p,out vec2 g){ g=vec2(0); for(int k=0;k<3;k++){ vec2 q=p*(3.1+float(k)*1.3)+float(k)*17.3,i=floor(q),f=fract(q)-.5; vec2 h=h22(i); float t=fract(cam.w*(1.1+h.x*.5)+h.y),r=length(f+(h-.5)*.4); float w=sin((r-t*.45)*48.)*smoothstep(.07,0.,abs(r-t*.45))*(1.-t); g+=normalize(f+(h-.5)*.4+1e-4)*w; } return 0.; }
void main(){ vec3 V=normalize(cam.xyz-P),n,Ng=normalize(N); float s=U.x,l=U.y,a=abs(l),ro,flag=0.,dist=distance(P,cam.xyz)*amb.w,fw=fwidth(l)+.004,sh=shadow(P,N),ao=carAO(P);
 vec4 q=texture(tNoise,P.xz*.017),big=texture(tNoise,P.xz*.0043); vec3 c;
 float edge=7.+(K.y>.5?0.:0.), run=K.x*K.z>.3?1.:0.; float gravE=smoothstep(.35,.5,K.x*K.z+(q.g-.5)*.12)*smoothstep(10.6,11.,a+(q.r-.5)*.8);
 bool kerb=a>7.&&a<8.55&&K.y>.25; bool road=a<7.||(a<9.&&!kerb&&K.y>.25&&a>8.55)||(a<7.35);
 if(a<7.35||kerb||(K.y>.25&&a<9.6)){
  float f=exp(-dist*.035); vec4 t=texture(tAsph,P.xz*.62),t2=texture(tAsph,P.zx*.23+.31); vec2 g=(t.xy*2.-1.)*.85*(.25+.75*f)+(t2.xy*2.-1.)*.35;
  float seam=smoothstep(.03,0.,abs(a-3.4+(q.b-.5)*.05))*.35; float line=exp(-l*l/10.24);
  vec3 as=mix(vec3(.060,.060,.062),vec3(.125,.122,.118),t.a*.65+q.r*.35)*(.55+.55*t.b); as*=mix(1.,.62,line*.6*(0.6+q.g))*(1.-seam)*(.86+.28*big.g);
  float mk=smoothstep(.62,.72,texture(tNoise,vec2(l*.35,s*.0021)).r)*line; as*=1.-.45*mk;
  ro=mix(.86,.68,line*.5); c=as; float paint=0.;
  if(kerb){ float b=smoothstep(-.02,.02,sin(s*PI/1.5)); c=mix(vec3(.62,.62,.60),vec3(.52,.028,.022),b)*(.75+.35*q.r); g*=.35; ro=.5; }
  else { paint=smoothstep(fw,0.,abs(a-6.88)-.075); float g0=s-trk.x;
   if(g0>-150.&&g0<4.&&a<6.2){ float r=mod(-g0,8.),sd=step(.5,fract(floor(-g0/8.)*.5)); float lx=l-(sd*2.-1.)*-3.; if(g0<0.&&abs(lx)<1.35&&r<.18) paint=1.; if(g0<0.&&abs(abs(lx)-1.27)<.08&&r<1.1) paint=1.; }
   if(abs(g0-1.)<.55&&a<6.8){ vec2 k=floor(vec2(l,g0)*3.6); c=mix(vec3(.03),vec3(.7),mod(k.x+k.y,2.)); paint=0.; ro=.5; }
   c=mix(c,vec3(.66)*(.8+.3*q.r)*(.75+.35*t.b),paint*.93); }
  // water: film everywhere, standing pools in the low spots
  float w=sun.w, pool=smoothstep(.50,.60,big.r*.55+q.r*.30+t2.b*.10+(a>5.?.03:0.))*smoothstep(.35,.9,w), film=w*(.62+.38*pool);
  c*=mix(1.,mix(.66,.50,pool),w*(paint>.5||kerb?.5:1.)); vec2 rp; ripple(P.xz,rp); float rr=sunC.w*exp(-dist*.06);
  g*=mix(1.,mix(.10,.004,pool),film); g+=rp*.16*rr*(.25+.75*pool); ro=mix(ro,mix(.16,.035,pool),film); n=normalize(Ng+vec3(g.x,0,g.y)*.55); flag=w>.02?1./3.:0.; ao*=mix(.7+.3*t.b,1.,film);
 } else { c=grass(P,Ng,0.,n,ro); float st=smoothstep(-.03,.03,sin(l*.9)); c*=mix(1.,.86+.28*st,exp(-dist*.006));
  if(gravE>0.){ vec4 g=texture(tAsph,P.xz*.21); vec3 gc=mix(vec3(.26,.22,.16),vec3(.52,.47,.38),g.a)*(.5+.6*g.b)*mix(1.,.6,sun.w); c=mix(c,gc,gravE); n=normalize(mix(n,Ng+vec3(g.x*2.-1.,0,g.y*2.-1.)*exp(-dist*.02),gravE)); ro=mix(ro,.9-.3*sun.w,gravE); } }
 vec3 col=pbr(P,n,V,c,0.,ro,ao,0.,sh,flag>.1); emit(fog(col,P),n,ro,flag); }`;

SH.object = `in vec3 P,N,O; in vec2 U; in vec3 C; flat in int m; uniform sampler2D tSide,tTop,tWall,tAtlas,tScreen; uniform vec3 pA,pB,pC,pT; uniform vec4 st; uniform float spin; uniform sampler2D tWeb; // st: rain light, brake heat, screen, is-car
` + GL_LIT + `
vec3 bump(vec3 P,vec3 n,float h){ vec3 x=dFdx(P),y=dFdy(P),r1=cross(y,n),r2=cross(n,x); float d=dot(x,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(max(abs(d),1e-12)*n-g); }
void main(){ vec3 V=normalize(cam.xyz-P),n=normalize(N)*(gl_FrontFacing?1.:-1.),a=C,e=vec3(0); float met=0.,ro=.6,coat=0.,ao=1.,dist=distance(P,cam.xyz)*amb.w; bool car=st.w>.5; if(!car&&(m==13||m==14||m==12||m==10||m==11)) clearView(P);
 float w=sun.w;
 if(m==0){ vec3 onr=normalize(cross(dFdx(O),dFdy(O))),on=abs(onr); if(U.x>8.){ a=pC; } else { vec4 d; if(on.y>.72) d=texture(tTop,vec2((O.z+2.5)/5.5,.5-O.x/2.)); else { float z=(O.z+2.5)/5.5; d=texture(tSide,vec2(onr.x>0.?1.-z:z,clamp(1.-O.y/1.1,.01,.99)*.5+(onr.x>0.?.5:0.)));  }
   a=d.rgb*d.rgb; }
   float fl=h12(floor(O.xz*900.)+floor(O.y*900.)*7.)*exp(-dist*.35); met=.38; ro=.34-.06*fl; coat=1.; }
 else if(m==1){ vec2 q=(on_uv(O,N))*170.; }
 else if(m==2){ // tread: machining lines, graining and wear on slicks; cut channels with depth on wets
   vec4 q=texture(tNoise,U*vec2(1.6,2.1)),q2=texture(tNoise,U*vec2(9.,1.3)); float y=U.y,near=smoothstep(26.,3.,dist),still=sat(1.-spin*7.),h=0.;
   float edge=smoothstep(.0,.10,y)*smoothstep(1.,.90,y),grain=smoothstep(.42,.70,q2.g*.6+q.b*.45);
   h+=.0016*q2.b*still+.0007*sin(y*230.)*edge*smoothstep(1.4,.5,fwidth(y)*230.); h-=.0026*grain*edge*still; a=mix(vec3(.016),vec3(.034,.032,.031),grain*.7+.3*q.r)*(.75+.4*edge); a=mix(a,vec3(.055,.050,.044),smoothstep(.62,.8,q.g)*.35*(1.-edge)); ro=mix(.92,.58,edge*(1.-grain*.6));
   if(st.z>.5){ float c=y-.5,ac=abs(c),v=U.x*2.4+ac*3.4; float g1=smoothstep(.080,.045,abs(fract(v)-.5)),g2=smoothstep(.024,.014,abs(ac-.13)),g3=smoothstep(.018,.010,abs(ac-.31)),g4=smoothstep(.05,.03,abs(fract(v*3.+.2)-.5))*step(.33,ac)*.5; g1*=step(.13,ac)*step(ac,.47); float gr=max(max(g1,g4)*mix(.35,1.,still),max(g2,g3)); h-=gr*.010; a*=1.-.85*gr; ao=1.-.8*gr; ro=mix(ro,.95,gr); }
   n=bump(P,n,h*near); ro-=.30*w; }
 else if(m==7){ // sidewall: moulded letters, ribs, knurled band, scuffs. Letters smear as the wheel spins.
   vec4 d=vec4(0); for(int k=0;k<5;k++) d+=texture(tWall,vec2(1.-U.x+(float(k)-2.)*spin*.10,1.-U.y))*.2; float y=U.y,near=smoothstep(16.,2.,dist),still=sat(1.-spin*7.),h=0.;
   h+=.0014*smoothstep(.2,.8,d.a); h+=.0011*(smoothstep(.012,.004,abs(y-.17))+smoothstep(.012,.004,abs(y-.80))+smoothstep(.009,.003,abs(y-.835)));
   h+=.0013*still*smoothstep(-.2,.6,sin(U.x*6.2832*150.))*smoothstep(.03,.015,abs(y-.885)); h+=.0006*still*texture(tNoise,U*vec2(14.,2.)).b;
   vec4 q=texture(tNoise,U*vec2(3.,.7)); a=mix(vec3(.013),vec3(.030,.029,.028),q.r*.7); a=mix(a,vec3(.060,.054,.046),smoothstep(.55,.8,q.g)*.35*smoothstep(.55,1.,y)); vec3 k=d.r>d.b*1.6?pT:d.rgb; a=mix(a,k*(.80+.2*q.b),d.a*.92); ro=mix(mix(.70,.55,q.b),.46,d.a)-.28*w; n=bump(P,n,h*near); }
 else if(m==3){ a=vec3(.055,.056,.06); met=.75; ro=.34; e=vec3(2.4,.45,.06)*st.y*smoothstep(.20,.10,length(O.yz))*.35; }
 else if(m==4){ a=vec3(.014); ro=.45; }
 else if(m==5){ a=vec3(.25,.01,.01); ro=.3; coat=.6; e=vec3(26.,.55,.28)*st.x*(.65+.35*step(.3,fract(O.y*62.))); }
 else if(m==6){ a=mix(pB,pA,smoothstep(-.02,.02,sin(O.y*70.+O.z*22.))); a=mix(a,vec3(.8),smoothstep(.885,.89,O.y)); ro=.25; coat=1.; }
 else if(m==8){ a=vec3(.75,.55,.30); met=1.; ro=.06; if(O.y>.75&&car&&abs(O.x)<.2) a=vec3(.35,.18,.5); }
 else if(m==9){ a=mix(pA,vec3(.03),.55); ro=.95; }
 else if(m==10){ ro=.72-.35*w*sat(n.y+.3); a*=.92; if(!car&&U.x>1.){ } }
 else if(m==11){ e=C*mix(.12,1.,smoothstep(.0,.6,w)); a=vec3(.5); }
 else if(m==12){ a=texture(tAtlas,U).rgb; a*=a; ro=.45; }
 else if(m==13){ float f=length(fwidth(U))*8.; vec2 q=abs(fract(vec2(U.x+U.y,U.x-U.y)*7.)-.5); float l=max(q.x,q.y); float g=l>.44?1.:0.; if(U.y>2.62||abs(U.y-1.3)<.025) g=1.; if(f>1.6) g=U.y>2.62?1.:0.; else if(f>.9) g=step(.84,h12(floor(gl_FragCoord.xy)+.5)); if(g<.5) discard; met=.8; ro=.45; }
 else if(m==14){ met=.85; ro=.40+.12*texture(tNoise,O.xz*.15+O.y).r; a*=.75; }
 else if(m==15){ met=0.; a*=.35; ro=.05; coat=1.; if(car){ if(h12(floor(gl_FragCoord.xy))>.28) discard; } else { vec2 q=fract((P.xz*.27).xy+P.z*.06); float fr=step(.94,fract((P.x+P.z)*.33)); a=mix(a,vec3(.3),fr); e=vec3(1.,.82,.55)*.35*step(.62,h12(floor(vec2((P.x+P.z)*.33,P.y*.31))))*(.12+.6*w); } }
 else if(m==16){ vec4 q=texture(tNoise,O.xz*.05+O.y*.07); a*=.75+.4*q.r; ro=.85-.45*w*sat(n.y); }
 else if(m==18){ a=vec3(.012); float t=texture(tWeb,vec2(1.-U.x,.5+(U.y-.5)*(C.g<.5?-1.12:1.12))).r; a=mix(a,vec3(.86),t); e=irr(vec3(0,1,0))*t*.6; ro=.3; coat=1.; }
 else if(m==17){ vec4 t=texture(tScreen,U); vec2 px=fract(U*vec2(220.,90.)); a=vec3(.02); e=t.rgb*t.rgb*(car?1.6:3.2); ro=.2; }
 if(m==1){ vec2 q=(abs(n.y)>.5?O.xz:abs(n.x)>.5?O.zy:O.xy)*150.; vec2 i=floor(q),f=fract(q); float tw=mod(i.x+i.y,4.)<2.?1.:0.,vis=smoothstep(1.1,.25,length(fwidth(q))); vec2 b=(tw>.5?vec2(f.x-.5,0):vec2(0,f.y-.5))*.7*vis; vec3 T=normalize(abs(n.y)>.5?vec3(1,0,0):vec3(0,0,1)); a=vec3(mix(.030,mix(.018,.046,tw),vis)); n=normalize(n+(T*b.x+cross(n,T)*b.y)*.5); met=.25; ro=.32; coat=.85; }
 if(car){ ao*=mix(.45,1.,smoothstep(.02,.42,O.y)); if(m!=2&&w>.2){ vec2 q=(abs(n.y)>.5?O.xz:abs(n.x)>.5?O.zy:O.xy)*95.; vec2 i=floor(q),f=fract(q)-.5; vec2 h=h22(i); vec2 d=f-(h-.5)*.5; float r=.12+.24*h.x,k=smoothstep(r,r*.6,length(d))*step(.45,h.y)*w*exp(-dist*.28); n=normalize(n+vec3(d.x,0,d.y)*k*1.6); ro=mix(ro,.05,k); coat=max(coat,k); } }
 vec3 c=pbr(P,n,V,a,met,ro,ao,coat,shadow(P,n),false)+e; emit(fog(c,P),n,ro,car?2./3.:0.); }`.replace(`{ vec2 q=(on_uv(O,N))*170.; }`, `{ }`);

// ---------- instanced trees, impostors, crowd ----------
SH.treeV = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in float aM; layout(location=4) in vec3 aC; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB;
out vec3 P,N; out vec2 U; out vec3 C; out vec2 T; flat out int m; void main(){ float c=cos(iB.x),s=sin(iB.x); vec3 p=aP; p.xz*=.9+.25*iB.z; p.xz+=aC.g*aC.g*vec2(sin(cam.w*1.3+iA.x),cos(cam.w*1.1+iA.z))*(.006+.02*sunC.w); p=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s)*iA.w+iA.xyz; P=p; N=vec3(aN.x*c+aN.z*s,aN.y,aN.z*c-aN.x*s); U=aU; C=aC; T=iB.zw; m=int(aM+.5); gl_Position=VP*vec4(p,1); }`;
const LEAFC = `vec3 leaf(float con,vec2 T){ return con>.5?mix(vec3(.020,.045,.018),vec3(.040,.070,.022),T.x):mix(vec3(.050,.095,.018),mix(vec3(.105,.135,.026),vec3(.150,.115,.025),step(.86,T.y)),T.x); }`;
SH.tree = `in vec3 P,N; in vec2 U; in vec3 C; in vec2 T; flat in int m; uniform sampler2D tLeaf;` + GL_LIT + LEAFC + `
void main(){ clearView(P); vec3 V=normalize(cam.xyz-P),n=normalize(N),a; float ao=C.r; if(m==1){ vec4 t=texture(tLeaf,U); if(t.a<.42) discard; a=leaf(C.b,T)*(.45+1.25*t.g); } else { a=vec3(.085,.065,.045)*(.6+.8*texture(tNoise,U).b); n*=gl_FrontFacing?1.:-1.; }
 float sh=shadow(P,n*2.); vec3 c=pbr(P,n,V,a,0.,.75-.25*sun.w,ao,0.,sh*mix(.45,1.,ao),false); if(m==1) c+=a*vec3(1.1,1.25,.5)*pow(sat(dot(-V,sun.xyz)),3.)*.45*sunC.rgb*sh*ao/PI; emit(fog(c,P),n,.9,0.); }`;
SH.bbV = `layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; uniform vec3 face; out vec3 P,N; out vec2 U; out vec4 T; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 f=face; if(dot(f,f)<.1) f=cam.xyz-iA.xyz; f.y=0.; f=normalize(f); vec3 r=vec3(f.z,0,-f.x); float w=.37; P=iA.xyz+iA.w*(r*(q.x*2.-1.)*w*(.9+.25*iB.z)+vec3(0,q.y*1.02,0)); N=normalize(r*(q.x*2.-1.)*.9+vec3(0,q.y*1.1-.25,0)+f*.7); U=vec2((iB.w>.5?q.x:1.-q.x)*.5+iB.y*.5,q.y); T=vec4(iB.y,q.y,iB.zw); gl_Position=VP*vec4(P,1); }`;
SH.bb = `in vec3 P,N; in vec2 U; in vec4 T; uniform sampler2D tImp;` + GL_LIT + LEAFC + `
void main(){ vec4 t=texture(tImp,U); if(t.a<.36) discard; clearView(P); vec3 V=normalize(cam.xyz-P),n=normalize(N+vec3(t.r-.5,0,t.r-.5)*.6); float con=T.x,ao=mix(.35,1.,T.y)*(.4+.9*t.r); vec3 a=mix(vec3(.085,.065,.045),leaf(con,T.zw)*(.45+1.25*t.g),t.b); float sh=shadow(P,vec3(0,3,0)); vec3 c=pbr(P,n,V,a,0.,.85,min(ao,1.),0.,sh*mix(.5,1.,ao),false); c+=a*vec3(1.1,1.25,.5)*pow(sat(dot(-V,sun.xyz)),3.)*.4*sunC.rgb*sh*ao/PI; emit(fog(c,P),n,.9,0.); }`;
SH.impV = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in float aM; layout(location=4) in vec3 aC; uniform float con; out vec2 U; out vec3 C; out float m; void main(){ U=aU; C=aC; m=aM; vec2 p=vec2(aP.x/.37,aP.y/1.02*2.-1.); p.x=p.x*.5+con-.5; gl_Position=vec4(p,-aP.z*.8,1); }`;
SH.imp = `in vec2 U; in vec3 C; in float m; uniform sampler2D tLeaf; out vec4 o; void main(){ vec4 t=texture(tLeaf,U); if(m>.5&&t.a<.42) discard; o=vec4(C.r,m>.5?t.g:.5,step(.5,m),1.); }`;
SH.crowdV = `layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; out vec3 P,N; out vec2 U; flat out vec4 T; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 f=normalize(vec3(cam.x-iA.x,0,cam.z-iA.z)),r=vec3(f.z,0,-f.x); float j=max(0.,sin(cam.w*(5.+iB.w*3.)+iB.x*40.))*.10*step(.7,iB.w); P=iA.xyz+vec3(0,q.y*1.15*iB.z-.12+j,0)+r*(q.x-.5)*.62; N=normalize(f+vec3(0,.3,0)); U=q; T=iB; gl_Position=VP*vec4(P,1); }`;
SH.crowd = `in vec3 P,N; in vec2 U; flat in vec4 T;` + GL_LIT + `vec3 hue(float h){ return .5+.5*cos(6.283*(h+vec3(0,.33,.67))); }
void main(){ vec2 p=vec2((U.x-.5)*.62,U.y*1.15); float hd=length(p-vec2(0,.93))-.115,bd=max(abs(p.x)-mix(.23,.17,smoothstep(.4,.8,p.y)),abs(p.y-.42)-.38); float up=step(.8,T.w)*step(0.,sin(cam.w*4.+T.x*30.)),ar=max(abs(abs(p.x)-.25)-.045,abs(p.y-mix(.5,.85,up))-.26); bool wet=sunC.w>.3&&T.y>.45; float um=wet?length((p-vec2(0,1.0))*vec2(1.,1.7))-.30:1.; if(wet&&p.y<1.0) um=1.; if(min(min(hd,bd),min(ar,um))>0.) discard;
 vec3 a=mix(hue(T.x)*.55+.05,vec3(.7),step(.7,T.y)); if(T.x>.55) a=mix(vec3(.55,.03,.03),vec3(.04,.12,.38),step(.8,T.x)); if(p.y<.22) a=vec3(.05,.06,.10); if(hd<0.) a=p.y>.97?mix(vec3(.05,.03,.02),a,step(.5,T.y)):mix(vec3(.50,.31,.21),vec3(.22,.12,.07),step(.7,T.x)); if(um<0.) a=hue(T.x+.4)*.5; vec3 c=pbr(P,N,normalize(cam.xyz-P),a,0.,.9,.6+.4*U.y,0.,shadow(P,N),false); emit(fog(c,P),N,.9,0.); }`;

// ---------- depth-only ----------
SH.depV = `layout(location=0) in vec3 aP; layout(location=3) in float aM; uniform mat4 M,LP; flat out int m; out vec3 O; void main(){ m=int(aM+.5); O=aP; gl_Position=LP*(M*vec4(aP,1)); }`;
SH.dep = `flat in int m; in vec3 O; void main(){ if(m==13||m==15) discard; }`;
SH.depTV = `layout(location=0) in vec3 aP; layout(location=2) in vec2 aU; layout(location=3) in float aM; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; uniform mat4 LP; out vec2 U; out float m; void main(){ float c=cos(iB.x),s=sin(iB.x); vec3 p=aP; p.xz*=.9+.25*iB.z; p=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s)*iA.w+iA.xyz; U=aU; m=aM; gl_Position=LP*vec4(p,1); }`;
SH.depT = `in vec2 U; in float m; uniform sampler2D tLeaf; void main(){ if(m>.5&&texture(tLeaf,U).a<.4) discard; }`;

// ---------- screen space ----------
const GL_SS = `in vec2 uv; uniform sampler2D tC,tN,tD; float lin(float z){ float n=misc2.x,f=misc2.y; return 2.*n*f/(f+n-(z*2.-1.)*(f-n)); }
vec3 wp(vec2 u,float z){ vec4 p=iVP*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }
vec3 dn(vec4 t){ vec2 o=t.xy*2.-1.; vec3 n=vec3(o.x,1.-abs(o.x)-abs(o.y),o.y); if(n.y<0.) n.xz=(1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.); return normalize(n); }`;
// Ambient occlusion plus one bounce of coloured light gathered from neighbouring surfaces
SH.gi = GL_SS + `out vec4 o; void main(){ float z=texture(tD,uv).r; if(z>=1.){ o=vec4(0,0,0,1); return; } vec3 P=wp(uv,z),n=dn(texture(tN,uv)); float d=lin(z),R=clamp(d*.12,.7,3.2),rs=R/d*.75/amb.w; float ph=h12(gl_FragCoord.xy)*6.283; float oc=0.; vec3 b=vec3(0);
 for(int i=0;i<GISAMP;i++){ float f=(float(i)+.5)/float(GISAMP),a=ph+float(i)*2.39996; vec2 u=uv+vec2(cos(a)*misc.w/misc.z,sin(a))*rs*sqrt(f)*f; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) continue; float y=textureLod(tD,u,0.).r; vec3 q=wp(u,y)-P; float l=length(q)+1e-3; q/=l; float c=max(dot(n,q)-.06,0.),w=sat(1.-l/R); oc+=c*w; vec3 m=dn(textureLod(tN,u,0.)); b+=min(textureLod(tC,u,2.).rgb,vec3(4.))*c*sat(dot(-q,m)+.15)*w; }
 o=vec4(b/float(GISAMP)*2.6,sat(1.-oc/float(GISAMP)*2.5)); }`;
SH.blur = GL_SS + `uniform sampler2D tG; uniform vec2 dir; out vec4 o; void main(){ float d=lin(texture(tD,uv).r),w=1.; vec4 s=texture(tG,uv); for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 u=uv+dir*float(i); float k=exp(-abs(lin(texture(tD,u).r)-d)/(d*.03+.05)); s+=texture(tG,u)*k; w+=k; } o=s/w; }`;
// Screen-space reflections: march the depth buffer, blur by roughness, fall back to the sky
SH.comp = GL_SS + `uniform sampler2D tG; uniform sampler2D domeA,domeB; out vec4 o;
vec3 sky(vec3 d,float lod){ d.y=max(d.y,0.); d=normalize(d); vec2 u=d.xz/(1.+d.y)*.485+.5; return mix(textureLod(domeA,u,lod).rgb,textureLod(domeB,u,lod).rgb,misc.x); }
void main(){ vec4 c=texture(tC,uv); float z=texture(tD,uv).r; if(z>=1.){ o=c; return; } vec4 g=texture(tG,uv),nn=texture(tN,uv); float lum=dot(c.rgb,vec3(.3,.6,.1)); vec3 tint=c.rgb/(lum+.25); float road=step(.2,nn.a)*step(nn.a,.45);
 c.rgb*=mix(1.,g.a,.85); c.rgb+=g.rgb*min(tint,vec3(1.6))*.38;
#if SSR
 if(road>.5){ vec3 P=wp(uv,z),n=dn(nn),V=normalize(P-cam.xyz); float ro=nn.b,d0=length(P-cam.xyz); vec3 R=reflect(V,n); R.y=max(R.y,.01); R=normalize(R); float nv=max(dot(-V,n),0.),F=(.024+.976*pow(1.-nv,5.))*mix(1.,.55,smoothstep(.05,.5,ro))*smoothstep(.02,.3,sun.w);
  float lod=misc.y*sqrt(ro)*.8; vec3 rc=sky(R,lod); float j=h12(gl_FragCoord.xy+fract(cam.w)*61.),t=.12+d0*.004,hit=0.; vec2 hu; float stp=1.17+.0; t*=1.+j*.5; vec3 pv=P;
  for(int i=0;i<SSRN;i++){ vec3 q=P+R*t; vec4 h=VP*vec4(q,1.); if(h.w<.05) break; vec2 u=h.xy/h.w*.5+.5; if(u.x<0.||u.x>1.||u.y>1.||u.y<0.) break; float sd=lin(textureLod(tD,u,0.).r),dz=h.w-sd; if(dz>0.&&dz<.35+t*.22){ vec3 a=pv,b=q; for(int k=0;k<5;k++){ vec3 m=(a+b)*.5; vec4 e=VP*vec4(m,1.); vec2 v=e.xy/e.w*.5+.5; if(e.w>lin(textureLod(tD,v,0.).r)) b=m; else a=m; u=v; } hu=u; hit=1.; break; } pv=q; t*=1.24; t+=.05; }
  if(hit>.5){ vec2 e=smoothstep(vec2(0),vec2(.07),hu)*smoothstep(vec2(1),vec2(.93),hu); float k=e.x*e.y; float l=clamp(log2(1.+ro*t*60./(d0*.25+1.)),0.,5.); vec3 rr=min(textureLod(tC,hu,l).rgb,vec3(30.)); rc=mix(rc,rr,k); }
  c.rgb=mix(c.rgb,rc*mix(.5,1.,g.a),F); }
#endif
 o=vec4(clean(c.rgb,60.),1.); }`;
// ---------- particles ----------
SH.partV = `layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; uniform vec3 cr,cu; out vec2 q; out vec4 c; out float vd; flat out float kd; out vec3 P;
void main(){ float t=cam.w-a0.w,life=a1.w,f=t/life; q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; if(f>=1.||f<0.){ gl_Position=vec4(9,9,9,1); return; } kd=a2.x; vec3 v=a1.xyz; float dr=kd>1.5?.5:2.4; vec3 p=a0.xyz+v*(1.-exp(-dr*t))/dr; p.y+=kd>1.5?-4.9*t*t:(kd<.5?.35*t-.25*t*t:.5*t); p.y=max(p.y,a0.y-.05);
 float sz=a2.y*(kd>1.5?1.:(.35+3.1*sqrt(f))); vec3 r=cr,u=cu; if(kd>1.5){ vec3 w=normalize(v-vec3(0,9.8*t,0)); vec3 e=normalize(p-cam.xyz); u=w*(3.+length(v)*.12); r=normalize(cross(w,e)); } else { float a=a2.z*6.28+t*(a2.z-.5)*2.; float C=cos(a),S=sin(a); r=cr*C+cu*S; u=cu*C-cr*S; }
 p+=(r*q.x+u*q.y)*sz; P=p; c=vec4(0,0,0,a2.w*(1.-f)*smoothstep(0.,.04,f)); gl_Position=VP*vec4(p,1); vd=gl_Position.w; }`;
SH.part = `in vec2 q; in vec4 c; in float vd; flat in float kd; in vec3 P; uniform sampler2D tD,tNoise,domeA; out vec4 o; void main(){ float r=dot(q,q); if(r>1.) discard; float n=misc2.x,f=misc2.y,z=texelFetch(tD,ivec2(gl_FragCoord.xy*2.),0).r,l=2.*n*f/(f+n-(z*2.-1.)*(f-n)); if(kd>1.5){ if(l<vd) discard; if(kd>2.5){ vec3 s=textureLod(domeA,vec2(.5),misc.y-2.).rgb; float k=c.a*(1.-r); o=vec4(s*1.9*k,k*.55); } else o=vec4(vec3(30.,12.,3.)*c.a*(1.-r),0.); return; } float so=sat((l-vd)*1.6)*sat((vd-.6)*.7); float tx=texture(tNoise,q*.22+P.xz*.03+c.a*.2).g,a=c.a*so*smoothstep(1.,.1,r)*smoothstep(.25,.62,tx+.18*(1.-r)); vec3 am=textureLod(domeA,vec2(.5),misc.y-2.).rgb; vec3 L=am*1.18+sunC.rgb*(.06+.25*pow(sat(dot(normalize(P-cam.xyz),sun.xyz)),8.)); if(kd>.5) L*=vec3(.62,.50,.36); o=vec4(L*a,a); }`;
SH.rainV = `uniform vec3 vel; out float a; out vec2 q; void main(){ int id=gl_InstanceID; vec3 h=vec3(h12(vec2(id,1.7)),h12(vec2(id,5.3)),h12(vec2(id,9.1))); vec3 B=vec3(26,14,26),w=vec3(1.6,-15.-3.*h.x,.8); vec3 p=mod(h*B+w*cam.w-cam.xyz,B)-B*.5; vec3 v=normalize(w-vel); p+=cam.xyz; q=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 e=normalize(p-cam.xyz),r=normalize(cross(v,e)); float d=distance(p,cam.xyz); p+=v*(q.y-.5)*min(length(w-vel)*.016,1.1)+r*(q.x-.5)*(.0035+d*.0011); gl_Position=VP*vec4(p,1); a=smoothstep(13.,5.,d)*smoothstep(.4,1.5,d)*sunC.w; }`;
SH.rain = `in float a; in vec2 q; uniform sampler2D tD,domeA; out vec4 o; void main(){ if(gl_FragCoord.z>texelFetch(tD,ivec2(gl_FragCoord.xy),0).r) discard; vec3 s=textureLod(domeA,vec2(.5),misc.y-2.).rgb; float k=a*(1.-abs(q.y*2.-1.))*.30; o=vec4(s*1.5*k,k*.6); }`;
// ---------- bloom and output ----------
SH.down = `in vec2 uv; uniform sampler2D t; uniform vec3 px; out vec4 o; void main(){ vec3 s=vec3(0); float w=0.; for(int i=0;i<4;i++){ vec2 d=(vec2(i&1,i>>1)*2.-1.)*px.xy; vec3 c=clean(texture(t,uv+d).rgb,40.); float k=1.; if(px.z>0.){ float l=max(c.r,max(c.g,c.b)); c*=max(l-px.z,0.)/max(l,1e-3); k=1./(1.+l*.25); } s+=c*k; w+=k; } o=vec4(s/w,1); }`;
SH.up = `in vec2 uv; uniform sampler2D t; uniform vec3 px; out vec4 o; void main(){ vec3 s=vec3(0); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++) s+=texture(t,uv+vec2(x,y)*px.xy).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(s/16.*px.z,1); }`;
const GL_ACES = `vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }`;
SH.final = `in vec2 uv; uniform sampler2D tC,tB,tF,tD,tN; uniform vec4 fx; out vec4 o; // fx: exposure, motion blur, lens drops, bloom
` + GL_ACES + `
void main(){ vec2 u=uv; float asp=misc.z/misc.w;
 if(fx.z>.01){ for(int k=0;k<2;k++){ float sc=k==0?9.:17.; vec2 g=uv*vec2(asp,1.)*sc+float(k)*3.7; g.y+=cam.w*(k==0?.10:.0); vec2 i=floor(g),f=fract(g)-.5; vec2 h=h22(i); float t=fract(cam.w*.13+h.y),r=.05+.13*h.x*h.x; vec2 d=f-(h-.5)*.6; float e=smoothstep(r,r*.3,length(d))*step(.72,h.y)*(1.-t); u-=d*e*.35*fx.z; } }
 vec3 c=clean(texture(tC,u).rgb,60.); float z=texture(tD,u).r,fl=texture(tN,u).a;
 if(fx.y>.0&&!(fl>.55&&fl<.8)){ vec4 p=iVP*vec4(vec3(u,z)*2.-1.,1.),q=pVP*(p/p.w); vec2 v=(u-(q.xy/q.w*.5+.5))*fx.y; float l=length(v); v*=min(l,.045)/max(l,1e-5); if(l>.0008){ float j=h12(gl_FragCoord.xy)-.5,w=1.; for(int i=1;i<=6;i++){ vec2 s=u-v*(float(i)+j)/6.; float m=texture(tN,s).a; float k=(m>.55&&m<.8)?0.:1.; c+=texture(tC,s).rgb*k; w+=k; } c/=w; } }
 vec4 f=texture(tF,u); c=c*(1.-f.a)+f.rgb; c=mix(c,clean(texture(tB,u).rgb,200.),fx.w); vec2 k=uv-.5; c*=1.-dot(k,k)*.55; c=aces(c*fx.x); c=mix(vec3(dot(c,vec3(.25,.65,.1))),c,1.10); c=pow(c,vec3(1./2.2)); c+=(h12(gl_FragCoord.xy+fract(cam.w)*91.)-.5)/160.; o=vec4(c,dot(c,vec3(.299,.587,.114))); }`;
SH.fxaa = `in vec2 uv; uniform sampler2D t; uniform vec2 px; out vec4 o; void main(){ vec4 m=texture(t,uv); float a=texture(t,uv+vec2(-1,-1)*px).a,b=texture(t,uv+vec2(1,-1)*px).a,c=texture(t,uv+vec2(-1,1)*px).a,d=texture(t,uv+px).a,mn=min(m.a,min(min(a,b),min(c,d))),mx=max(m.a,max(max(a,b),max(c,d))); if(mx-mn<max(.03,mx*.08)){ o=vec4(m.rgb,1); return; } vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008)),-8.,8.)*px; vec3 A=.5*(texture(t,uv+g*(-1./6.)).rgb+texture(t,uv+g/6.).rgb),B=A*.5+.25*(texture(t,uv-g*.5).rgb+texture(t,uv+g*.5).rgb); float l=dot(B,vec3(.299,.587,.114)); o=vec4(l<mn||l>mx?A:B,1); }`;

// ---------- studio (garage) ----------
SH.studio = `in vec2 uv; out vec4 o; float bx(vec2 p,vec2 c,vec2 h,float s){ vec2 d=abs(p-c)-h; return 1.-smoothstep(-s,s,max(d.x,d.y)); }
void main(){ vec2 p=(uv-.5)/.485; float r=min(dot(p,p),1.); vec3 d=normalize(vec3(2.*p.x,1.-r,2.*p.y)); vec2 q=d.xz/(d.y+.35); vec3 c=mix(vec3(.004,.0045,.005),vec3(.26,.29,.33),smoothstep(.03,.75,d.y)); c+=vec3(3.4,3.5,3.7)*bx(q,vec2(-.62,.1),vec2(.13,1.15),.05); c+=vec3(3.0,2.95,2.85)*bx(q,vec2(.62,.1),vec2(.13,1.15),.05); c+=vec3(1.7)*bx(q,vec2(0.,1.5),vec2(.9,.10),.05); c+=vec3(1.2,1.3,1.5)*bx(q,vec2(0.,-1.6),vec2(1.1,.16),.08); o=vec4(c,1.); }`;
SH.floor = `in vec3 P,N; in vec2 U; in vec4 K;` + GL_LIT + `void main(){ float r=length(P.xz-cars[0].xy); vec2 q=P.xz-cars[0].xy; vec3 c=mix(vec3(.030,.034,.040),vec3(.50,.545,.60),exp(-r*r*.030)); c+=vec3(.16,.18,.21)*exp(-dot(q-vec2(3.5,1.),q-vec2(3.5,1.))*.05); float ao=carAO(P),sh=shadow(P,vec3(0,1,0)); c*=mix(.42,1.,ao)*mix(.55,1.,sh); c=mix(vec3(.004,.0045,.005),c,smoothstep(26.,9.,r)); emit(c,vec3(0,1,0),.16,1./3.); }`;

// ---------- sharpness ----------
// Stretch to the screen with a Catmull-Rom filter: much crisper than plain bilinear, clamped so it cannot ring
SH.sharp = `in vec2 uv; uniform sampler2D t; uniform vec4 px; out vec4 o; void main(){ vec2 p=uv*px.zw,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 a=(c-1.)*px.xy,b=(c+w2/w12)*px.xy,d=(c+2.)*px.xy;
 vec3 s=texture(t,vec2(b.x,a.y)).rgb*w12.x*w0.y+texture(t,vec2(a.x,b.y)).rgb*w0.x*w12.y+texture(t,b).rgb*w12.x*w12.y+texture(t,vec2(d.x,b.y)).rgb*w3.x*w12.y+texture(t,vec2(b.x,d.y)).rgb*w12.x*w3.y; s/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
 vec3 q=texture(t,(c)*px.xy).rgb,r=texture(t,(c+vec2(1,0))*px.xy).rgb,u=texture(t,(c+vec2(0,1))*px.xy).rgb,v=texture(t,(c+1.)*px.xy).rgb; vec3 lo=min(min(q,r),min(u,v)),hi=max(max(q,r),max(u,v)); vec3 e=(hi-lo)*.12+.004; o=vec4(clamp(s+(s-(q+r+u+v)*.25)*.35,lo-e,hi+e),1.); }`;
// The player's car, drawn again at full screen resolution with 4x edge smoothing, laid over the picture
SH.focus = `in vec2 uv; uniform sampler2D tH,tG,tB,tF,tD; uniform vec4 fx; uniform float far; out vec4 o; ` + GL_ACES + `
float lin(float z){ float n=misc2.x,f=misc2.y; return 2.*n*f/(f+n-(z*2.-1.)*(f-n)); }
void main(){ vec4 h=texture(tH,uv); if(h.a<.004) discard; if(lin(texture(tD,uv).r)<far) discard; vec3 c=clean(h.rgb/h.a,60.); if(h.a<.995) c=min(c,vec3(.9)); c*=mix(1.,texture(tG,uv).a,.6); vec4 f=texture(tF,uv); c=c*(1.-f.a)+f.rgb; c=mix(c,clean(texture(tB,uv).rgb,200.),fx.w); vec2 k=uv-.5; c*=1.-dot(k,k)*.55; c=aces(c*fx.x); c=mix(vec3(dot(c,vec3(.25,.65,.1))),c,1.10); c=pow(c,vec3(1./2.2)); o=vec4(c*h.a,h.a); }`;
