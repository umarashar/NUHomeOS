// The picture on the window page: sun through a window, and the children's two soft toys on a table.
// One full-screen shader draws it. The toys are worked out once into small 3D pictures, and their short fur is drawn
// strand by strand through a thin shell. The rabbit's ears are weighted cloth. A tap and the two
// snuggle up; a finger drawn over the fur leaves it brushed for a few seconds.
// windowpage.js owns the page around it. Opened at most now and then, so nothing here is loaded until it is needed.
// The rabbit, the little one, lies back on the cat's chest at an angle, with both its arms round her.
// x from the anchor, height, depth; then turned to the side, rolled over and tipped back (radians); size;
// how far each leans, sideways and forward or back; and how far the head tips over.
const SIT = [{ x: -.004, y: .020, z: .442, turn: .16, roll: .34, back: .50, size: .78, lean: [0, .006], tip: .20 },
  { x: -.208, y: 0, z: .270, turn: .08, roll: 0, back: 0, size: 1, lean: [-.034, -.004], tip: -.02 }];
// Which way each face is turned on its own shoulders (radians: aside, then down), about the middle of the head.
const HEAD = [{ aside: -.62, down: -.10, c: [0, .322, .004] }, { aside: .36, down: .22, c: [0, .305, 0] }];
const FACE = HEAD.map(({ aside, down }) => { const [c, s, e, f] = [Math.cos(aside), Math.sin(aside), Math.cos(down), Math.sin(down)]; return [[c, 0, -s], [s * f, e, c * f], [s * e, -f, c * e]]; });
const turned = (k, p) => { const c = HEAD[k].c, v = p.map((x, i) => x - c[i]); return c.map((x, i) => x + FACE[k][0][i] * v[0] + FACE[k][1][i] * v[1] + FACE[k][2][i] * v[2]); };
// The camera: how far back it stands, how much closer it looks, and the point it closes in on.
const EYE = { back: 2.3, zoom: 1.34, x: -.115, y: -.40, up: .035 };
// from a toy's own space to the room, one column after another
const FRAME = SIT.map(({ turn, roll, back }) => {
  const [c, s, a, b, e, f] = [Math.cos(turn), Math.sin(turn), Math.cos(roll), Math.sin(roll), Math.cos(back), Math.sin(back)];
  const side = ([x, y, z]) => [c * x + s * z, y, c * z - s * x], over = ([x, y, z]) => [a * x - b * y, b * x + a * y, z];
  return [[1, 0, 0], [0, e, -f], [0, f, e]].map((v) => side(over(v)));
});
const inward = (k, v) => FRAME[k].map((m) => m[0] * v[0] + m[1] * v[1] + m[2] * v[2]); // from the room to the toy
// Snuggled up: how much further each leans, how far the head tips over (to the right is more), all from the same slow 0 to 1.
const SNUG = [{ lean: [-.018, -.010], tip: -.15 }, { lean: [.018, .012], tip: .14 }];
const STROKES = 28; // marks left in the fur, at most
const num = (v) => v.toFixed(4);
const VERTEX = `#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 R;uniform float T,Hr,Wind,Cov,Expo,Out;uniform vec2 Par,Day;uniform vec3 Paper;uniform sampler2D Leaf;uniform highp sampler3D Vol,Col,Fur;uniform vec3 Mn[2],Sz[2],Nose[2];uniform vec4 Eye[2];uniform vec3 Pose[2];uniform float Hug;uniform int Sn;uniform vec4 Sp[${STROKES}],Sd[${STROKES}];uniform sampler2D Flo;uniform vec3 EN[18],EF[18],EB[4];out vec4 o;
vec3 D,Sun,Amb;vec2 C;float K,A,Lamp,El;vec2 HW;const float TY=-.43;vec3 TP[2];mat3 TR[2],HM[2];vec3 HC[2];float TS[2];
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float bx(float x,float w,float s){return smoothstep(-s,s,w-abs(x));}
vec2 wm(vec2 p){float q=p.x-C.x;return vec2(q,p.y-C.y+K*q);}
float win(vec2 q,float s){float m=bx(q.x,HW.x,s)*bx(q.y,HW.y,s*1.3);
  m*=1.-bx(q.x,.017,s*.8);m*=1.-bx(q.y-HW.y*.34,.015,s*.9);m*=1.-bx(q.y+HW.y*.34,.015,s*.9);return m;}
float lf(vec2 uv,float l,int ch){float s=0.,r=exp2(l)/1024.*.9;
  s+=textureLod(Leaf,uv,l)[ch]*2.;s+=textureLod(Leaf,uv+vec2(r,r*.4),l)[ch];s+=textureLod(Leaf,uv+vec2(-r*.4,r),l)[ch];s+=textureLod(Leaf,uv-vec2(r,r*.4),l)[ch];s+=textureLod(Leaf,uv-vec2(-r*.4,r),l)[ch];return s/6.;}
vec2 sway(vec2 q,vec2 root,float a){vec2 d=q-root;float an=a*(.35+length(d)*.6);float c=cos(an),s=sin(an);return root+mat2(c,s,-s,c)*d;}
float leaves(vec2 q){
  float g=Wind,w1=.05*sin(T*.7)+.03*sin(T*1.33+1.)+g*.16*sin(T*3.1),w2=.045*sin(T*.5+2.)+.025*sin(T*1.1)+g*.12*sin(T*2.5+1.);
  vec2 a=sway(q,vec2(.75,.8),w1);a+=.006*(1.+g*3.)*vec2(sin(T*1.9+q.y*9.),cos(T*1.6+q.x*8.));
  vec2 b=sway(q,vec2(-.8,.9),w2);b+=.007*(1.+g*3.)*vec2(sin(T*1.4+q.y*6.),cos(T*1.2+q.x*7.));
  float x=lf(vec2(.5+a.x*.62,.5-(a.y-.12)*.62),2.6,0),y=lf(vec2(.5+b.x*.5,.5-(b.y-.1)*.5),4.2,1);
  return (1.-.86*x)*(1.-.62*y);}
// toys: baked distance volumes, in each toy's own space
vec3 loc(int k,vec3 p){return (p-TP[k])*TR[k]/TS[k];}
vec3 dir(int k,vec3 d){return d*TR[k];}
vec3 und(int k,vec3 d){return TR[k]*d;}
// how far the toy has moved at p: it leans from the seat, the head tips, and the cat's arms draw in
vec3 disp(int k,vec3 p){float y=max(p.y,0.),f=pow(y/.38,1.6),g=Pose[k].z*smoothstep(.20,.30,y);vec3 u=vec3(Pose[k].x*f+g*(y-.27),-g*p.x,Pose[k].y*f);
  if(k==1)u+=Hug*smoothstep(.07,.13,p.z)*smoothstep(.10,.13,y)*smoothstep(.255,.225,y)*vec3((.115-p.x)*.11,0.,-.008);return u;}
// fur a finger has gone over: which way it was laid (xyz) and how much (w)
vec4 brushed(int k,vec3 p){vec3 b=vec3(0);float m=0.;for(int i=0;i<Sn;i++){if(int(Sd[i].w)!=k)continue;vec3 q=p-Sp[i].xyz;float w=Sp[i].w*exp(-dot(q,q)*1500.);b+=Sd[i].xyz*w;m=max(m,w);}
  float l=length(b);return l<1e-4?vec4(0):vec4(b/l,smoothstep(.08,.62,m));}
vec3 vu(int k,vec3 p){p-=disp(k,p);vec3 u=clamp((p-Mn[k])/Sz[k],.01,.99);u.z=(u.z+float(k))*.5;return u;}
bool box(int k,vec3 ro,vec3 rd,out float a,out float b){vec3 mn=k<2?Mn[k]-.015:EB[k-2],mx=k<2?Mn[k]+Sz[k]+.015:EB[k],i=1./rd,x=(mn-ro)*i,y=(mx-ro)*i,l=min(x,y),h=max(x,y);a=max(max(l.x,l.y),max(l.z,0.));b=min(h.x,min(h.y,h.z));return b>a;}
// fabric ear: k=2,3. Sets its own surface frame so the pile travels with the cloth
mat3 gM;vec3 gR,gN;float gS,gU;const float EL=.240;
float ear(int k,vec3 p){int o=(k-2)*9,bi=0;float bt=0.,bd=1e9;vec3 d=vec3(0);
  for(int i=0;i<8;i++){vec3 a=EN[o+i],ab=EN[o+i+1]-a,q=p-a;float t=clamp(dot(q,ab)/dot(ab,ab),0.,1.);q-=ab*t;float e=dot(q,q);if(e<bd){bd=e;bi=i;bt=t;d=q;}}
  vec3 tA=EN[o+min(bi+1,8)]-EN[o+max(bi-1,0)],tB=EN[o+min(bi+2,8)]-EN[o+bi],Tn=normalize(mix(normalize(tA),normalize(tB),bt)),N=mix(EF[o+bi],EF[o+bi+1],bt);N=normalize(N-Tn*dot(N,Tn));vec3 B=cross(Tn,N);
  float s=(float(bi)+bt)/8.,W=.0325*(.36+.64*smoothstep(0.,.42,s))*sqrt(max(.06,1.-pow(max(0.,(s-.5)/.52),2.4))),Ht=.0078;
  vec3 c=vec3(dot(d,B),dot(d,Tn),dot(d,N)),r1=vec3(W,.016,Ht),u=c/r1,g=u/r1;float k0=length(u),k1=length(g);
  gM=mat3(B,Tn,N);gR=vec3(c.x,s*EL+c.y,c.z)+float(k)*.31;gN=g/max(k1,1e-4);gS=s;gU=u.x;return k1<1e-3?-Ht:k0*(k0-1.)/k1;}
vec4 fd(int k,vec3 p){if(k<2)return textureLod(Vol,vu(k,p),0.);float d=ear(k,p);return vec4(gM*gN,d);}
vec4 fc(int k,vec3 p){if(k<2)return textureLod(Col,vu(k,p),0.);float m=smoothstep(.90,.78,abs(gU))*smoothstep(.10,.16,gS)*smoothstep(.945,.90,gS)*smoothstep(-.0005,.002,gN.z*.01);return vec4(1.,.815,.765,1.-m);}
float shade(vec3 p){vec3 w=-normalize(D);float s=1.;for(int k=0;k<4;k++){int j=k<2?k:0;vec3 q=loc(j,p),d=dir(j,w);float a,b;if(!box(k,q,d,a,b))continue;float t=max(a,.02);
  for(int i=0;i<26;i++){float h=(k<2?textureLod(Vol,vu(k,q+d*t),0.).w:ear(k,q+d*t)*.8)-.007;s=min(s,.5+h*22./t*.5);if(s<0.||t>b)break;t+=clamp(h*.9,.009,.06);}}
  s=clamp(s,0.,1.);return s*s*(3.-2.*s);}
float sunAt(vec3 p){vec2 q=wm(p.xy+D.xy*p.z);return win(q,.016+.01*abs(q.y-.2))*leaves(q);}
float glow(vec3 p){vec2 q=wm(p.xy);return bx(q.x,HW.x,.55)*bx(q.y,HW.y,.6);}
vec3 lamp(vec3 p,vec3 n){vec3 l=vec3(A+.12,-.05,.75)-p;float d=dot(l,l);return Lamp*vec3(1.,.47,.29)*max(dot(n,normalize(l)),0.)*.62/(.35+d);}
void setup(){
  A=R.x/R.y;float t=(Hr-Day.x)/(Day.y-Day.x),day=clamp(t,0.,1.);El=sin(3.1416*day);float lo=smoothstep(.0,.62,El),on=smoothstep(0.,.05,t)*smoothstep(1.,.95,t);
  float tw=smoothstep(-.11,.1,t)*smoothstep(1.11,.9,t),az=mix(.95,-.95,day);
  Sun=mix(vec3(1.75,.74,.45),vec3(1.7,1.48,1.22),lo)*on*mix(.8,1.,lo);
  Amb=mix(vec3(.03,.083,.098),mix(vec3(.62,.66,.67),vec3(.70,.79,.79),lo),tw);
  Lamp=1.-smoothstep(.06,.4,tw);
  float moon=(1.-smoothstep(0.,.05,tw));if(moon>0.){az=.62;El=.55;Sun=vec3(.10,.245,.27)*moon;}
  D=vec3(az*1.05,-(.16+.5*El),-1.);K=az*(.18+.5*El);
  HW=vec2(min(.66,A*.74),.66);C=vec2(-az*.06+.03,mix(.2,.0,El));
  float vx=min(A*.42,.5);${SIT.map((s, k) => `TP[${k}]=vec3(vx+(${num(s.x)}),TY+${num(s.y)},${num(s.z)});TR[${k}]=mat3(${FRAME[k].flat().map(num)});TS[${k}]=${num(s.size)};HM[${k}]=mat3(${FACE[k].flat().map(num)});HC[${k}]=vec3(${HEAD[k].c.map(num)});`).join('')}}
// short tufted pile, marched strand by strand through a thin shell
vec4 toy(int kk_,vec3 wo,vec3 wd,float tmax,out float dep){
  int id=kk_,k=id<2?id:0;dep=1e8;vec3 ro=loc(k,wo),rd=dir(k,wd);float a,b;if(!box(id,ro,rd,a,b))return vec4(0);float S=TS[k];b=min(b,tmax/S);
  float te=1e9;int hit=0;vec3 hn=vec3(0,0,1);
  if(id<2)for(int i=0;i<2;i++){vec3 c=Eye[k].xyz;c.x*=i==0?1.:-1.;c=HC[k]+HM[k]*(c-HC[k]);c+=disp(k,c);vec3 m=ro-c;float B=dot(m,rd),l2=dot(rd,rd),h=B*B-l2*(dot(m,m)-Eye[k].w*Eye[k].w);if(h>0.){float t=(-B-sqrt(h))/l2;if(t>0.&&t<te){te=t;hit=1;hn=(m+rd*t)/Eye[k].w;}}}
  vec3 l=dir(k,-normalize(D)),acc=vec3(0),V=-rd;float al=0.,sun=-1.,F=k==0?.0168:.0160,t=a+.0016*h2(gl_FragCoord.xy+fract(T)*17.);vec4 cm=vec4(0),br=vec4(0);bool felt=false;float near=1.;
  for(int i=0;i<110;i++){
    if(t>b||al>.975)break;
    if(t>te){dep=min(dep,te*S);vec3 w=wo+wd*te*S;if(sun<0.)sun=sunAt(w)*shade(w+und(k,hn)*.02);vec3 h=normalize(l+V),c;
      {c=vec3(.018,.016,.016)+(Amb*.5+Sun*sun)*pow(max(dot(hn,h),0.),90.)*1.6+Amb*.55*smoothstep(.72,.95,dot(hn,normalize(vec3(-.45,.6,.7))))+Lamp*vec3(1.,.5,.3)*.35*smoothstep(.8,.96,dot(hn,normalize(vec3(.6,.2,.7))));}
      acc+=(1.-al)*c;al=1.;break;}
    vec3 p=ro+rd*t;vec4 v=fd(id,p);
    if(v.w>F){t+=max((v.w-F)*(id<2?.85:.7),.0013);continue;}
    cm=fc(id,p);float L=max(F*cm.a,1e-4);vec3 rn=id<2?normalize(v.xyz):normalize(gN),p0=id<2?p-disp(k,p):p,ph=(p0-HC[k])*HM[k]+HC[k],rp=id<2?p0:gR;mat3 M=id<2?mat3(1):gM;float eS=gS,eU=gU;
    if(v.w>L){t+=max((v.w-L)*.7,.0013);continue;}
    vec3 n=normalize(v.xyz),w=wo+wd*t*S;float h=clamp(v.w/L,0.,1.);
    if(sun<0.){sun=sunAt(w)*shade(w+und(k,n)*.016);}
    if(!felt){felt=true;
      // darker in the folds, and where one is held against the other
      vec3 out_=w+und(k,n)*.030;float fold=1.;for(int j=0;j<2;j++){vec3 q=loc(j,out_),e=max(abs(q-Mn[j]-Sz[j]*.5)-Sz[j]*.5,0.);float dd=textureLod(Vol,vu(j,q),0.).w*TS[j]+length(e);fold*=mix(.30,1.,smoothstep(-.012,j==k&&id<2?.024:.036,dd));}near=fold;
      if(id<2&&Sn>0){br=brushed(k,p0);br.w*=smoothstep(.45,.72,cm.a)*(ph.z>.03&&ph.y>Nose[k].y-.05&&ph.y<Nose[k].y+.02?smoothstep(.02,.05,abs(ph.x)):1.); // not over the face
      br.xyz-=rn*dot(br.xyz,rn);}}
    if(dep>1e7&&h<.8)dep=t*S;vec3 r0=rp-rn*v.w,wv=textureLod(Fur,r0*2.3+.37,0.).xyz-.5;                    // slow swirl in the nap
    vec3 ln=vec3(0,id<2?-.75:.9,.1)+wv*3.4;ln-=rn*dot(ln,rn);ln=mix(ln,br.xyz*1.9,br.w);r0-=ln*h*h*L*.85;
    vec3 tu=(textureLod(Fur,r0*6.2,0.).xyz-.5)*.0645;tu*=1.-.75*br.w;float o=length(tu)/.022;        // tuft centre
    float pull=.58*h;r0-=tu*(pull/(1.-pull))*.8;
    r0-=br.xyz*dot(r0,br.xyz)*.72*br.w; // the strands lie along the way the finger went
    float st=textureLod(Fur,r0*9.5,0.).a,fine=textureLod(Fur,r0*21.+.2,0.).a;
    float ht=mix(.62,1.,textureLod(Fur,r0*3.1+.6,0.).a)*(1.08-.5*o*o)*(1.-.28*br.w);
    float de=smoothstep(.0,.26,st*.72+fine*.38-h/max(ht,.25)*.74+.05);
    float dp=clamp(v.w<.0012?1.:de*.62,0.,1.);
    if(dp>.01){
      vec3 tn=normalize(n+M*(ln*h*.9-tu*16.*h));float nl=dot(n,l),wr=clamp(nl*.72+.28,0.,1.),tl=dot(tn,l),kk=sqrt(max(0.,1.-tl*tl));
      float oc=mix(.40,1.,pow(h,.7))*mix(1.,.74,o*(1.-h)),th=dot(tn,normalize(l+V));
      vec3 ac=cm.rgb*mix(vec3(.88,.84,.83),vec3(1.09),st*.5+h*.5)*(.93+.14*fine);ac*=1.-br.w*(.14+.72*dot(br.xyz,normalize(l+vec3(0,.6,0)))); // laid down it catches the light, pushed up it goes dark
      oc=mix(mix(oc,1.,.55),oc,smoothstep(.35,.8,cm.a));
      if(id<2&&ph.z>.03&&abs(ph.x)<.05&&ph.y>Nose[k].y-.06){vec2 m=ph.xy-Nose[k].xy;vec2 nw=k==0?vec2(.021,.0095):vec2(.0195,.0140);
        float yy=clamp(m.y/nw.y,-1.3,1.3),hw=nw.x*mix(.34,1.,smoothstep(-1.15,.35,yy))*sqrt(max(0.,1.-pow(abs(yy),3.))),nm=smoothstep(.0012,-.0012,abs(m.x)-hw)*step(abs(yy),1.);
        float wd=k==0?.013:.011,my=k==0?-.0310:-.0285,up=k==0?.004:.0045,q=abs(m.y-(my+up*pow(min(abs(m.x)/wd,1.3),2.)))+max(0.,abs(m.x)-wd);
        if(k==1)q=min(q,max(abs(m.x)-.0003,0.)+max(0.,abs(m.y+.0205)-.0078)+.0005);ac=mix(k==0?vec3(.36,.28,.27):vec3(.40,.40,.44),ac,smoothstep(.0005,.0019,q));
        vec3 nc=(k==0?vec3(.99,.68,.62):vec3(.96,.735,.735))*(.90+.10*sin(m.x*1700.+sin(m.y*900.)))*mix(.86,1.05,smoothstep(-1.,.8,yy));ac=mix(ac,nc,nm);oc=mix(oc,.97,nm);tn=normalize(mix(tn,n,nm));}
      if(id>1){float bare=1.-smoothstep(.10,.40,cm.a);if(bare>0.){vec2 uv=vec2(.5+eU*.52,1.-eS);vec3 fl=texture(Flo,vec2((clamp(uv.x,.03,.97)+float(id-2))*.5,clamp(uv.y,.02,.98))).rgb;fl=pow(fl,vec3(1.12))*vec3(1.,1.07,1.2);
        fl*=.95+.05*sin(eU*7.+eS*5.);ac=mix(ac,fl,bare);oc=mix(oc,.96,bare);tn=normalize(mix(tn,n,bare));}}
      float ao=.42+.58*smoothstep(0.,.13,w.y-TY);float sd=mix(1.1,.72,smoothstep(-A,A,w.x));
      ao*=near;vec3 c=ac*(Amb*vec3(1.24,1.04,.98)*ao*sd*(.92+.5*max(n.y*.6+.5,0.))*oc+Sun*sun*wr*mix(.55,1.,kk)*oc*mix(.7,1.,near)*1.12+(lamp(w,und(k,n))+Lamp*vec3(1.,.47,.29)*.03)*ao*oc*1.1);
      c+=mix(ac,vec3(1),.5)*Sun*sun*pow(sqrt(max(0.,1.-th*th)),22.)*.13*h*max(nl,0.)+ac*Amb*pow(1.-max(dot(n,normalize(V)),0.),3.)*.3*h*ao;
      acc+=(1.-al)*dp*c;al+=(1.-al)*dp;}
    if(v.w<.0012){al=1.;break;}
    t+=.0021;}
  return vec4(acc,al);}
void main(){
  setup();vec2 s=(gl_FragCoord.xy*2.-R)/R.y;
  vec2 at=vec2(min(A*.42,.5)+(${num(EYE.x)}),${num(EYE.y)});vec3 ro=vec3(Par*.07+vec2(0,.24),${num(EYE.back)}),rd=normalize(vec3((s-vec2(0,${num(EYE.y)}+${num(EYE.up)}))/${num(EYE.zoom)}+at,0.)-ro);
  float tw=-ro.z/rd.z,tt=rd.y<0.?(TY-ro.y)/rd.y:1e9;bool table=tt<tw;float t=min(tw,tt);vec3 p=ro+rd*t,n=table?vec3(0,1,0):vec3(0,0,1),al;float ao=1.,spec=0.;int id=table?1:0;
  if(id==0){vec2 u=p.xy;float f=fb(u*vec2(3.,4.)+3.),e=.004;vec2 g=u*vec2(17.,23.);float h0=fb(g+f*2.),hx=fb(g+f*2.+vec2(.16,0)),hy=fb(g+f*2.+vec2(0,.16));
    n=normalize(vec3((h0-hx)*.55,(h0-hy)*.55,1.));al=mix(vec3(.90,.835,.79),vec3(.94,.89,.85),f)*(.97+.05*h0);
    ao=.55+.45*smoothstep(0.,.34,p.y-TY);ao*=1.-.3*exp(-dot((p.xy-TP[0].xy-vec2(0,.12))*vec2(1.,.7),(p.xy-TP[0].xy-vec2(0,.12))*vec2(1.,.7))*13.);}
  else if(id==1){vec2 u=p.xz;float gr=fb(vec2(u.x*2.2,u.y*26.)+fb(u*2.)*1.6);al=mix(vec3(.47,.30,.215),vec3(.64,.44,.33),gr);al*=.93+.07*fb(vec2(u.x*9.,u.y*140.));
    ao=.5+.5*smoothstep(0.,.3,p.z);for(int k=0;k<2;k++){vec3 q=loc(k,p);vec3 e=max(abs(q-Mn[k]-Sz[k]*.5)-Sz[k]*.5,0.);float dd=textureLod(Vol,vu(k,q+vec3(0,.012,0)),0.).w+length(e);ao*=1.-.72*exp(-max(0.,dd)*26.);}}
  vec3 l=-normalize(D);float nl=max(dot(n,l),0.),sh=nl>0.?sunAt(p):0.;if(sh>.002)sh*=shade(p+n*.004);
  float nr=id==0?nl/max(.35,l.z):nl*2.1;
  vec3 sky=Amb*ao;sky*=mix(1.12,.72,smoothstep(-A,A,p.x));
  vec3 c=al*(sky+Sun*(sh*nr*1.02+.2*glow(p)*ao)+lamp(p,n)*ao);
  if(id==1){vec3 rf=reflect(rd,n);float fr=.05+.3*pow(1.-max(-rd.y,0.),5.);vec3 q=p+rf*(-p.z/rf.z);c+=fr*(Amb*.9+Sun*win(wm(q.xy),.12)*.9)*.55*ao;}
  {vec4 f[4];float dp[4];for(int i=0;i<4;i++)f[i]=toy(i,ro,rd,t,dp[i]);
    for(int i=0;i<4;i++){int m=0;for(int j=1;j<4;j++)if(dp[j]>dp[m])m=j;c=c*(1.-f[m].a)+f[m].rgb;dp[m]=-1.;}}
  // sheer curtain, close to the lens
  float sx=gl_FragCoord.x/R.x,sy=gl_FragCoord.y/R.y,g=.4+Wind;
  float ed=Cov+(.018+.03*min(Cov,.6))*sin(sy*3.1-T*.8)*(1.2-sy)*g*1.6+.02*sin(sy*7.+T*1.1)*(1.-sy)*g+.07*(1.-sy)*(1.-sy)*min(1.,Cov*4.);
  float cw=Cov+.06,ph=sx/cw*mix(17.,30.,smoothstep(.1,1.,Cov))+.9*sin(sy*2.1+T*.5)*(1.2-sy)+.5*sin(sy*5.-T*.9+sx*6.)*(1.-sy)*g;
  float f=.5+.5*sin(ph)*.72+.5*sin(ph*2.37+1.7)*.28,df=cos(ph);
  float in_=smoothstep(.012,-.02,sx-ed);
  vec3 cl=(Amb*1.05+Sun*(.42+.5*f)*.8+Lamp*vec3(.22,.10,.06))*vec3(1.,.965,.935)*(.5+.52*f);
  cl*=.985+.03*sin(gl_FragCoord.y*1.7)*sin(gl_FragCoord.x*1.7);
  c=mix(c,cl,in_*clamp(.5+.34*(1.-f)+.1*abs(df)+.3*smoothstep(.2,.9,Cov)+Out,0.,.985));
  c*=Expo;c=1.-exp(-c*1.55);c=pow(c,vec3(.92));
  c*=1.-.16*dot(s/vec2(max(A,1.),1.),s/vec2(max(A,1.),1.))*.6;
  c=mix(c,Paper,Out);
  c+=(h2(gl_FragCoord.xy+fract(T)*61.)-.5)*.014;o=vec4(c,1);
}`;
const c01=x=>Math.min(1,Math.max(0,x));

// cv: the canvas. hour(): the real time now, in hours. day: [sunrise, sunset] in hours. paper: the app's background, [r, g, b] from 0 to 1.
// play: dragging moves the sun; otherwise it only stirs the air.
// top([r, g, b]): the wall's colour along the top edge, from 0 to 255, at the start and as the light changes.
// seen(hour): called as the time shown changes. failed(): the picture was lost.
export async function createScene(cv,{hour,day,paper,calm,play,sharp,signal,seen,failed,slower,top}){
const gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
if(!gl)throw new Error('window: no WebGL2');
const st={off:0,want:0,wind:0,gust:0,held:0,idle:0,cov:calm?.055:1.15,covTo:.055,expo:calm?1:.55,out:0,leaving:0,px:0,py:0,tx:0,ty:0};
let dead=false,raf=0,grab=null,press=null;
const stop=()=>{if(dead)return;dead=true;cancelAnimationFrame(raf);gl.getExtension('WEBGL_lose_context')?.loseContext()};
signal.addEventListener('abort',stop);
cv.addEventListener('webglcontextlost',()=>{if(!dead){dead=true;cancelAnimationFrame(raf);failed()}});
// hands the phone back every few milliseconds, so the app goes on loading underneath
let since=performance.now();
const breathe=async()=>{if(performance.now()-since>10){await new Promise(r=>setTimeout(r));since=performance.now()}if(dead)throw new Error('window: closed')};
const busy=()=>!!(grab||press);
let lx=0,moved=0;
cv.addEventListener('pointerdown',e=>{st.held=1;lx=e.clientX;moved=0;try{cv.setPointerCapture(e.pointerId)}catch{/* fine without */}});
cv.addEventListener('pointermove',e=>{st.tx=e.clientX/innerWidth*2-1;st.ty=1-e.clientY/innerHeight*2;if(!st.held)return;const d=e.clientX-lx;moved+=Math.abs(d);lx=e.clientX;if(play&&moved>6&&!busy()){st.want+=d/innerWidth*11;st.idle=performance.now()}st.gust=Math.min(1,st.gust+Math.abs(d)*(play||busy()?.002:.005))});
const up=()=>{if(st.held&&moved<=6&&!busy())st.gust=1;st.held=0;st.idle=performance.now()};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);

const pr=gl.createProgram(),shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);gl.attachShader(pr,s)};
shader(gl.VERTEX_SHADER,VERTEX);shader(gl.FRAGMENT_SHADER,FRAGMENT);gl.linkProgram(pr);
gl.bindVertexArray(gl.createVertexArray());
// foliage drawn once: branch in red, palm frond in green
const N=1024,c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,N,N);g.globalCompositeOperation='lighter';
let sd=7;const rn=()=>(sd=(sd*16807)%2147483647)/2147483647;
const leaf=(x,y,a,l,w)=>{g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(0,0);g.bezierCurveTo(l*.25,-w,l*.7,-w*.8,l,0);g.bezierCurveTo(l*.7,w*.7,l*.25,w*.9,0,0);g.fill();g.restore()};
const twig=(x,y,a,len,d)=>{const n=Math.round(len/34);let side=1;for(let i=0;i<n;i++){const k=i/n,x1=x+Math.cos(a)*34,y1=y+Math.sin(a)*34;g.lineWidth=(d?3:7)*(1-k*.7)+1;g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke();x=x1;y=y1;a+=(rn()-.46)*.17;side=-side;
  leaf(x,y,a+side*(.55+rn()*.5),74+rn()*52*(1-k*.3),13+rn()*8);if(!d&&i>1&&i%3==0)twig(x,y,a+side*(.5+rn()*.3),150+rn()*150,1)}leaf(x,y,a,96,15)};
g.fillStyle=g.strokeStyle='#f00';g.lineCap='round';twig(1000,60,2.72,800,0);twig(1010,400,2.95,470,0);twig(640,20,2.2,330,1);
g.fillStyle=g.strokeStyle='#0f0';const frond=(x,y,a,len,cv)=>{const n=46;for(let i=0;i<n;i++){const k=i/n,s=len/n,x1=x+Math.cos(a)*s,y1=y+Math.sin(a)*s;g.lineWidth=9*(1-k)+2;g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke();x=x1;y=y1;a+=cv;const l=250*Math.sin(Math.PI*(.12+k*.85))+30;leaf(x,y,a-.85+k*.35,l,9);leaf(x,y,a+.85-k*.35,l,9)}};
frond(20,40,.25,860,.022);frond(10,300,.1,640,.03);
g.globalCompositeOperation='source-over';g.strokeStyle='#000';g.lineWidth=10;g.strokeRect(0,0,N,N);
gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.generateMipmap(gl.TEXTURE_2D);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
// --- soft toys: the family's handmade rabbit and cat, baked into 3D textures ---
const H=Math.hypot;
const blush=[1,.815,.765],grey=[.465,.515,.63];
// E: ellipsoid, Q: ellipsoid turned in the picture plane, C: tapered capsule (zs flattens it). then blend, colour, pile length
const both=a=>[a,a.map((v,i)=>i==1||(a[0]=='C'&&i==4)?-v:v)];
const white=[1,.985,.955];
const rab=[['E',0,.100,-.01,.083,.100,.074,.01,blush,1],['E',0,.205,-.008,.055,.080,.050,.06,blush,1],['E',0,.045,.0,.085,.045,.075,.03,blush,1],
 ['E',0,.336,.010,.072,.065,.064,.008,blush,.95],['E',0,.300,.049,.040,.033,.030,.03,blush,.9],
 ...both(['C',.046,.252,.0,.088,.172,.022,.015,.017,1,.010,blush,1]),...both(['C',.088,.172,.022,.101,.094,.044,.017,.021,1,.014,blush,1]),
 ...both(['C',.040,.040,.03,.055,-.002,.092,.032,.031,1,.020,blush,1]),...both(['E',.060,-.004,.124,.034,.042,.034,.016,blush,1])];
// cat: measured from the sitting photo, with the pile thickness taken off
const kit=[['E',0,.094,-.01,.070,.096,.064,.01,grey,.82],['E',0,.185,-.008,.043,.075,.042,.06,grey,.82],['E',0,.042,.0,.070,.042,.066,.03,grey,.82],
 ['E',0,.309,.006,.0745,.0665,.065,.007,grey,.64],['E',0,.285,.054,.0500,.0430,.041,.003,white,.28],
 ...both(['C',.061,.344,-.004,.079,.376,-.009,.034,.0245,1.6,.006,grey,.60]),
 // arms: one behind her with its paw on the far shoulder, one round the near side. No longer than they hang at rest.
 ['C',.040,.226,.0,.136,.222,.056,.0135,.0150,1,.006,grey,.78],['C',.136,.222,.056,.196,.212,.116,.0150,.0170,1,.006,grey,.78],['C',.196,.212,.116,.182,.168,.180,.0170,.0225,1,.008,grey,.78],
 ['C',-.040,.226,.0,-.046,.168,.070,.0135,.0150,1,.006,grey,.78],['C',-.046,.168,.070,.056,.132,.160,.0150,.0225,1,.014,grey,.78],
 // legs apart, either side of her
 ['C',-.036,.038,.03,-.070,.038,.108,.029,.029,1,.010,grey,.82],['E',-.076,.044,.136,.0395,.0355,.028,.014,grey,.82],
 ['C',.036,.038,.03,.160,.038,.082,.029,.029,1,.010,grey,.82],['E',.186,.044,.100,.0380,.0355,.030,.014,grey,.82],
 ['C',-.03,.05,-.06,-.105,.036,-.052,.0145,.015,1,.010,grey,.8],['C',-.105,.036,-.052,-.150,.029,-.020,.015,.016,1,.01,grey,.8],['C',-.150,.029,-.020,-.168,.029,.024,.016,.0165,1,.01,grey,.8]];
function field(P,x0,y0,z0,floor){const{m,c:o,to}=P,vx=x0-o[0],vy=y0-o[1],vz=z0-o[2],hx=o[0]+m[0][0]*vx+m[0][1]*vy+m[0][2]*vz,hy=o[1]+m[1][0]*vx+m[1][1]*vy+m[1][2]*vz,hz=o[2]+m[2][0]*vx+m[2][1]*vy+m[2][2]*vz;let d=9,n_=0,cr=0,cg=0,cb=0,cl=0;for(const a of P){const head=n_>2&&n_<=to,x=head?hx:x0,y=head?hy:y0,z=head?hz:z0;n_++;let e,i;let px=x,py=y;if(a[0]=='Q'){const c=Math.cos(a[10]),n=Math.sin(a[10]),u=x-a[1],v=y-a[2];px=a[1]+c*u+n*v;py=a[2]-n*u+c*v}
  if(a[0]=='E'||a[0]=='Q'){const X=px-a[1],Y=py-a[2],Z=z-a[3],k0=H(X/a[4],Y/a[5],Z/a[6]),k1=H(X/a[4]**2,Y/a[5]**2,Z/a[6]**2);e=k1<1e-6?-Math.min(a[4],a[5],a[6]):k0*(k0-1)/k1;i=7}
  else if(a[0]=='C'){const s=a[9],ax=x-a[1],ay=y-a[2],az=(z-a[3]),bx=a[4]-a[1],by=a[5]-a[2],bz=a[6]-a[3],t=c01((ax*bx+ay*by+az*bz)/(bx*bx+by*by+bz*bz));e=(H(ax-bx*t,ay-by*t,(az-bz*t)*s)-(a[7]+(a[8]-a[7])*t))/Math.sqrt(s);i=10}
  const k=a[i],c=a[i+1],h=c01(.5+.5*(d-e)/k);d=d+(e-d)*h-k*h*(1-h);cr+=(c[0]-cr)*h;cg+=(c[1]-cg)*h;cb+=(c[2]-cb)*h;cl+=(a[i+2]-cl)*h}
  return[floor?Math.max(d,.004-y0):d,cr,cg,cb,cl]}
// the head of each: its parts from the fourth on, turned as FACE says
Object.assign(rab,{m:FACE[0],c:HEAD[0].c,to:4});Object.assign(kit,{m:FACE[1],c:HEAD[1].c,to:6});
const nx=76,ny=84,nz=54,toys=[{P:rab,mn:[-.16,-.065,-.125],sz:[.32,.505,.33],e:[.0400,.3330],r:.0066,n:.3085,nw:[.021,.0095]},{P:kit,mn:[-.212,-.005,-.12],sz:[.482,.450,.365],e:[.0435,.3225],r:.0054,n:.2865,nw:[.0195,.0140]}];
const V=new Float32Array(nx*ny*nz*2*4),K=new Uint8Array(nx*ny*nz*2*4),eye=[],nose=[];
for(const[k,o]of toys.entries()){const front=(x,y,g)=>{let z=.24;for(let i=0;i<60;i++){const d=field(o.P,...turned(k,[x,y,z]),k)[0]-g;if(d<.0004)break;z-=d*.8}return z};
  const ez=front(o.e[0],o.e[1],.001);o.ez=ez;eye.push(o.e[0],o.e[1],ez+.0035,o.r);nose.push(0,o.n,front(0,o.n,.004));
  const B=k*nx*ny*nz,ds=new Float32Array(nx*ny*nz);
  for(let c=0,i=0;c<nz;c++){await breathe();for(let b=0;b<ny;b++)for(let a=0;a<nx;a++,i++){const x=o.mn[0]+(a+.5)/nx*o.sz[0],y=o.mn[1]+(b+.5)/ny*o.sz[1],z=o.mn[2]+(c+.5)/nz*o.sz[2];
    let[d,cr,cg,cb,l]=field(o.P,x,y,z,k);ds[i]=d;const j=(B+i)*4;
    const ov=[x-HEAD[k].c[0],y-HEAD[k].c[1],z-HEAD[k].c[2]],[fx,fy,fz]=FACE[k].map((m,i)=>HEAD[k].c[i]+m[0]*ov[0]+m[1]*ov[1]+m[2]*ov[2]);
    const de=H(Math.abs(fx)-o.e[0],fy-o.e[1],fz-ez);l*=1-.62*Math.exp(-((de/.0105)**2));
    if(k){const ux=Math.abs(fx)-.062,uy=fy-.344,al=(ux*.018+uy*.032)/.001348,ac=Math.abs(ux*.032-uy*.018)/.0367,hd=H(fx/.0745,(fy-.309)/.0665,(fz-.006)/.065),rr=al<0?H(ac,al*.0367):al>1?H(ac,(al-1)*.0367):ac,R=.0300-.0095*c01(al),m=c01((fz+.005)/.004)*c01((R-rr)/.005)*c01((hd-1.10)/.05);cr+=(white[0]-cr)*m;cg+=(white[1]-cg)*m;cb+=(white[2]-cb)*m;l+=(.42-l)*m}
    if(fz>.03){const q=H(fx/(o.nw[0]*1.05),(fy-o.n)/(o.nw[1]*1.1));l*=1-.9*c01((1.12-q)/.25);if(!k)l*=1-.8*Math.exp(-((H(fx*.75,fy-o.n+.029)/.012)**2))}
    K[j]=cr*255;K[j+1]=cg*255;K[j+2]=cb*255;K[j+3]=c01(l)*255}}
  const at=(a,b,c)=>ds[(Math.min(nz-1,Math.max(0,c))*ny+Math.min(ny-1,Math.max(0,b)))*nx+Math.min(nx-1,Math.max(0,a))];
  for(let c=0,i=0;c<nz;c++)for(let b=0;b<ny;b++)for(let a=0;a<nx;a++,i++){const j=(B+i)*4;let X=(at(a+1,b,c)-at(a-1,b,c))*nx/o.sz[0],Y=(at(a,b+1,c)-at(a,b-1,c))*ny/o.sz[1],Z=(at(a,b,c+1)-at(a,b,c-1))*nz/o.sz[2];const m=H(X,Y,Z)||1;V[j]=X/m;V[j+1]=Y/m;V[j+2]=Z/m;V[j+3]=ds[i]}}
// fur noise: rgb = direction to the nearest tuft centre, a = strand core
const M=48,Fu=new Uint8Array(M**3*4),cellp=(n,s0)=>{let s=s0;const p=new Float32Array(n**3*3);for(let i=0;i<p.length;i++){s=(s*16807)%2147483647;p[i]=s/2147483647}return p};
const near=(p,n,x,y,z,o)=>{const X=x*n,Y=y*n,Z=z*n,i=X|0,j=Y|0,k=Z|0;let m=9;for(let c=-1;c<2;c++)for(let b=-1;b<2;b++)for(let a=-1;a<2;a++){const q=(((k+c+n)%n*n+(j+b+n)%n)*n+(i+a+n)%n)*3,dx=i+a+p[q]-X,dy=j+b+p[q+1]-Y,dz=k+c+p[q+2]-Z,d=dx*dx+dy*dy+dz*dz;if(d<m){m=d;o[0]=dx;o[1]=dy;o[2]=dz}}return Math.sqrt(m)};
{const ca=cellp(6,11),cb=cellp(13,29),u=[0,0,0],w=[0,0,0];for(let c=0,i=0;c<M;c++){if(c%4==0)await breathe();for(let b=0;b<M;b++)for(let a=0;a<M;a++,i+=4){const x=(a+.5)/M,y=(b+.5)/M,z=(c+.5)/M;near(ca,6,x,y,z,u);const s=near(cb,13,x,y,z,w);Fu[i]=127.5+u[0]*105;Fu[i+1]=127.5+u[1]*105;Fu[i+2]=127.5+u[2]*105;Fu[i+3]=255*c01(1.08-s*1.15)}}}
await breathe();
if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error('window: '+(gl.getProgramInfoLog(pr)||'shader'));
gl.useProgram(pr);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
const t3=(u,n,w,h,d,f,ty,data,wrap)=>{gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());gl.texImage3D(gl.TEXTURE_3D,0,f,w,h,d,0,gl.RGBA,ty,data);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,k,wrap);gl.uniform1i(gl.getUniformLocation(pr,n),u)};
t3(1,'Vol',nx,ny,nz*2,gl.RGBA16F,gl.FLOAT,V,gl.CLAMP_TO_EDGE);t3(2,'Col',nx,ny,nz*2,gl.RGBA8,gl.UNSIGNED_BYTE,K,gl.CLAMP_TO_EDGE);t3(3,'Fur',M,M,M,gl.RGBA8,gl.UNSIGNED_BYTE,Fu,gl.REPEAT);
const found={},ul=n=>found[n]??=gl.getUniformLocation(pr,n);gl.uniform3fv(ul('Mn[0]'),toys.flatMap(o=>o.mn));gl.uniform3fv(ul('Sz[0]'),toys.flatMap(o=>o.sz));gl.uniform3fv(ul('Nose[0]'),nose);gl.uniform4fv(ul('Eye[0]'),eye);
// --- rabbit ears: two strips of weighted fabric (verlet nodes, fixed step) ---
const EL=.240,NN=8,sl=EL/(NN-1),earS=[[-.054,.366,.000,-.62,-.10,.62],[.050,.369,.006,.97,.08,.16]].map(r=>{const t0=turned(0,[0,0,0]),b=[...turned(0,r.slice(0,3)),...turned(0,r.slice(3)).map((v,i)=>v-t0[i])],L=H(b[3],b[4],b[5]),d=[b[3]/L,b[4]/L,b[5]/L],x=[];for(let i=0;i<NN;i++)x.push([0,1,2].map(a=>b[a]+d[a]*sl*i));return{b,d,x,o:x.map(v=>[...v])}});
const solids=[[0,.336,.010,.072,.065,.064],[...turned(0,[0,.300,.050]),.036,.031,.036],[0,.100,-.01,.083,.1,.074],[0,.215,-.008,.055,.08,.05],[-.067,.212,.011,.028,.044,.022],[.067,.212,.011,.028,.044,.022],[-.095,.133,.033,.024,.046,.026],[.095,.133,.033,.024,.046,.026],[.054,.225,.045,.022,.030,.030]];
// his muzzle and chest, as she has them: her ears lie against them, never through
const his=(p,r)=>{const q=turned(1,p).map((v,i)=>i?v:v+SIT[1].lean[0]*.7),w=[0,1,2].map(i=>FRAME[1][0][i]*q[0]+FRAME[1][1][i]*q[1]+FRAME[1][2][i]*q[2]+[SIT[1].x,SIT[1].y,SIT[1].z][i]-[SIT[0].x,SIT[0].y,SIT[0].z][i]),z=SIT[0].size;return[...inward(0,w).map(v=>v/z),r/z,r/z,r/z]};
solids.push(his([0,.285,.054],.044),his([0,.305,.0],.060));
const DOWN=inward(0,[0,-13,0]);let acc=0,simT=0;
// --- the two together: one slow 0 to 1, with no spring in it. Each leans from its seat and the heads tip in ---
const hug={v:0,d:0,until:-1},ss=(a,b,x)=>{x=c01((x-a)/(b-a));return x*x*(3-2*x)},pose=k=>[SIT[k].lean[0]+SNUG[k].lean[0]*hug.v,SIT[k].lean[1]+SNUG[k].lean[1]*hug.v,SIT[k].tip+SNUG[k].tip*hug.v];
// the same sum as disp() in the shader
const dis=(k,p)=>{const[a,b,c]=pose(k),y=Math.max(p[1],0),f=Math.pow(y/.38,1.6),g=c*ss(.20,.30,y),m=k?hug.v*ss(.07,.13,p[2])*ss(.10,.13,y)*(1-ss(.225,.255,y)):0;return[a*f+g*(y-.27)+m*(.115-p[0])*.11,-g*p[0],b*f-m*.008]};
function cuddle(h){const on=simT<hug.until||(press&&press.still&&simT-press.at>.3),w=on?3:2;hug.d+=(w*w*((on?1:0)-hug.v)-2*w*hug.d)*h;hug.v+=hug.d*h}
function step(h,ax){simT+=h;cuddle(h);for(const[ei,e]of earS.entries()){const{x,o,b,d}=e;
  for(let i=2;i<NN;i++){const f=i/NN,wx=(.25*Math.sin(simT*1.3+ei*2+i*.35)+st.wind*7*(.6+.4*Math.sin(simT*6.5+i*.7+ei)))*f,wz=(.2*Math.sin(simT*1.05+ei+i*.3)+st.wind*2.5*Math.sin(simT*4.7+i*.6))*f,a=[ax+wx+DOWN[0],DOWN[1],wz+DOWN[2]];
    for(let c=0;c<3;c++){const v=(x[i][c]-o[i][c])*.978;o[i][c]=x[i][c];x[i][c]+=v+a[c]*h*h}}
  for(let it=0;it<7;it++){
    const u0=dis(0,b),u1=[b[0]+d[0]*sl,b[1]+d[1]*sl,b[2]+d[2]*sl];for(let c=0;c<3;c++){x[0][c]=b[c]+u0[c];x[1][c]=u1[c]+u0[c]}
    for(let i=2;i<NN;i++){const p=x[i-1],q=x[i-2],L=H(p[0]-q[0],p[1]-q[1],p[2]-q[2])||1,kb=.0035*Math.pow(1-i/(NN+1),1.5);for(let c=0;c<3;c++){const t=p[c]+(p[c]-q[c])/L*sl-x[i][c];x[i][c]+=t*kb;if(i>2)x[i-1][c]-=t*kb*.5}}
    if(grab&&grab.e==ei)for(let c=0;c<3;c++)x[grab.i][c]+=(grab.p[c]-x[grab.i][c])*.35;
    for(let i=1;i<NN;i++){const p=x[i-1],q=x[i],dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2],L=H(dx,dy,dz)||1,g=(L-sl)/L,w=i<3?1:.5;q[0]-=dx*g*w;q[1]-=dy*g*w;q[2]-=dz*g*w;if(i>2){p[0]+=dx*g*.5;p[1]+=dy*g*.5;p[2]+=dz*g*.5}}
    for(let i=2;i<NN;i++)for(const k of solids){const m=i<3?.012:.033,A=k[3]+m,B=k[4]+m,C=k[5]+m,ku=dis(0,k),K0=k[0]+ku[0],K1=k[1]+ku[1],K2=k[2]+ku[2],X=x[i][0]-K0,Y=x[i][1]-K1,Z=x[i][2]-K2,u=H(X/A,Y/B,Z/C);if(u<1&&u>1e-4){const s=1/u;x[i][0]=K0+X*s;x[i][1]=K1+Y*s;x[i][2]=K2+Z*s;for(let c=0;c<3;c++)o[i][c]+=(x[i][c]-o[i][c])*.06}}}}}
const EN=new Float32Array(54),EF=new Float32Array(54),EB=new Float32Array(12);
function pack(){earS.forEach((e,k)=>{const x=e.x,cr=(u)=>{const i=Math.min(NN-2,u|0),t=u-i,a=x[Math.max(0,i-1)],b=x[i],c=x[i+1],d=x[Math.min(NN-1,i+2)];return[0,1,2].map(n=>.5*(2*b[n]+(c[n]-a[n])*t+(2*a[n]-5*b[n]+4*c[n]-d[n])*t*t+(3*b[n]-a[n]-3*c[n]+d[n])*t*t*t))};
  const P=[];for(let i=0;i<9;i++)P.push(cr(i*(NN-1)/8));let N=[...FACE[0][2]];const lo=[9,9,9],hi=[-9,-9,-9];
  P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(8,i+1)],T=b.map((v,n)=>v-a[n]),L=H(...T);const q=T.map(v=>v/L),dt=N[0]*q[0]+N[1]*q[1]+N[2]*q[2];N=N.map((v,n)=>v-q[n]*dt);const M=H(...N)||1;N=N.map(v=>v/M);
    for(let n=0;n<3;n++){EN[(k*9+i)*3+n]=p[n];EF[(k*9+i)*3+n]=N[n];lo[n]=Math.min(lo[n],p[n]);hi[n]=Math.max(hi[n],p[n])}});
  for(let n=0;n<3;n++){EB[k*3+n]=lo[n]-.052;EB[6+k*3+n]=hi[n]+.052}});
  gl.uniform3fv(ul('EN[0]'),EN);gl.uniform3fv(ul('EF[0]'),EF);gl.uniform3fv(ul('EB[0]'),EB)}
for(let i=0;i<1400;i++){if(i%100==0)await breathe();step(1/180,0)}earS.forEach(e=>e.o=e.x.map(v=>[...v]));pack();
// pick an ear up by hand
const toL=(cx,cy,lz)=>{const[o,d]=ray(0,cx,cy),t=(lz-o[2])/d[2];return[o[0]+d[0]*t,o[1]+d[1]*t,lz]};
cv.addEventListener('pointerdown',e=>{let best=.03;earS.forEach((s,k)=>s.x.forEach((p,i)=>{if(i<3)return;const q=toL(e.clientX,e.clientY,p[2]),d=H(q[0]-p[0],q[1]-p[1]);if(d<best){best=d;grab={e:k,i,p:q,z:Math.max(p[2],.03)}}}))});
cv.addEventListener('pointermove',e=>{if(grab)grab.p=toL(e.clientX,e.clientY,grab.z)});for(const n of['pointerup','pointercancel'])cv.addEventListener(n,()=>grab=null);
// the real ear fabric, from the family's photo
gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([250,236,232,255]));
for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);gl.uniform1i(ul('Flo'),4);
const fab=new Image();fab.onload=()=>{if(dead)return;gl.activeTexture(gl.TEXTURE4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,fab)};fab.src='./window-fabric.jpg';
// touch: cast a ray at the baked shapes, so the dent lands exactly under the finger
const TPk=k=>[Math.min(innerWidth/innerHeight*.42,.5)+SIT[k].x,-.43+SIT[k].y,SIT[k].z];
const ray=(k,cx,cy)=>{const A=innerWidth/innerHeight,T0=TPk(k),ro=[st.px*.07,.24+st.py*.07,EYE.back],sx=(cx/innerWidth*2-1)*A/EYE.zoom+Math.min(A*.42,.5)+EYE.x,sy=(1-cy/innerHeight*2-EYE.y-EYE.up)/EYE.zoom+EYE.y,d=[sx-ro[0],sy-ro[1],-ro[2]],L=H(...d);return[inward(k,ro.map((v,i)=>(v-T0[i])/SIT[k].size)),inward(k,d.map(v=>v/L))]};
const pick=(cx,cy)=>{let best=null;for(const k of[0,1]){const[o,d]=ray(k,cx,cy),m=toys[k];for(let t=1.2;t<3.6;t+=.004){const w=o.map((v,i)=>v+d[i]*t);if(w.some((v,i)=>v<m.mn[i]-.04||v>m.mn[i]+m.sz[i]+.04))continue;const mv=dis(k,w),p=w.map((v,i)=>v-mv[i]),u=p.map((v,i)=>(v-m.mn[i])/m.sz[i]);if(u.some(v=>v<0||v>=1))continue;const j=(((u[2]*nz|0)+k*nz)*ny+(u[1]*ny|0))*nx*4+(u[0]*nx|0)*4;if(V[j+3]<.008){if(!best||t*SIT[k].size<best.t*SIT[best.k].size)best={k,t,p};break}}}return best};
const marks=[];
cv.addEventListener('pointerdown',e=>{if(grab)return;const h=pick(e.clientX,e.clientY);if(h)press={k:h.k,p:h.p,x:e.clientX,y:e.clientY,at:simT,still:true}});
cv.addEventListener('pointermove',e=>{if(!press)return;if(press.still&&H(e.clientX-press.x,e.clientY-press.y)<7)return;press.still=false;
  const h=pick(e.clientX,e.clientY);if(!h)return;if(h.k!==press.k){press.k=h.k;press.p=h.p;return}
  const d=h.p.map((v,i)=>v-press.p[i]),L=H(...d),n=Math.min(6,Math.floor(L/.016));if(!n)return;
  if(L<.12)for(let i=1;i<=n;i++){marks.push({k:h.k,p:press.p.map((v,c)=>v+d[c]*i/n),d:d.map(v=>v/L),at:simT});if(marks.length>STROKES)marks.shift()}press.p=h.p});
cv.addEventListener('pointerup',()=>{if(press&&press.still)hug.until=simT+2.6;press=null});cv.addEventListener('pointercancel',()=>press=null);
const SP=new Float32Array(STROKES*4),SD=new Float32Array(STROKES*4);
// each mark comes up quickly, stays a little, then the fur slowly stands again
function furMarks(){while(marks.length&&simT-marks[0].at>6)marks.shift();marks.forEach((m,i)=>{const a=simT-m.at;SP.set([...m.p,ss(0,.15,a)*(1-ss(2,6,a))*(marks.length>STROKES-5?c01((i+1)/5):1)],i*4);SD.set([...m.d,m.k],i*4)});
  gl.uniform1i(ul('Sn'),marks.length);if(marks.length){gl.uniform4fv(ul('Sp[0]'),SP);gl.uniform4fv(ul('Sd[0]'),SD)}}
const posed=()=>{gl.uniform3fv(ul('Pose[0]'),[...pose(0),...pose(1)]);f1('Hug',hug.v)};
let q=sharp,slow=0,T=0,pt=performance.now();
const size=()=>{cv.width=Math.round(innerWidth*q);cv.height=Math.round(innerHeight*q);gl.viewport(0,0,cv.width,cv.height)};addEventListener('resize',size,{signal});size();
const f1=(n,...v)=>gl['uniform'+v.length+'f'](ul(n),...v),t0=pt;
f1('Day',...day);f1('Paper',...paper);
const edge=()=>{const n=cv.width,px=new Uint8Array(n*4),s=[0,0,0];gl.readPixels(0,cv.height-1,n,1,gl.RGBA,gl.UNSIGNED_BYTE,px);let m=0;for(let i=Math.round(n*.16);i<n;i+=4,m++)for(let c=0;c<3;c++)s[c]+=px[i*4+c];top(s.map(v=>Math.round(v/m)))};
let edged=pt;
// drawn once with the curtain already open, unseen, to know the wall's colour before the first frame
const hr0=((hour()%24)+24)%24;f1('R',cv.width,cv.height);f1('T',30);f1('Hr',hr0);f1('Wind',0);f1('Cov',.055);f1('Expo',1);f1('Out',0);f1('Par',0,0);posed();gl.drawArrays(gl.TRIANGLES,0,3);edge();
function frame(t){if(dead)return;raf=requestAnimationFrame(frame);
  const dt=Math.min(.1,Math.max(0,(t-pt)/1000));pt=t;
  // a phone that cannot keep up gets a slightly softer picture, and remembers it
  if(t-t0>1500){if(dt>.03)slow++;else slow=Math.max(0,slow-1);if(slow>30&&q>.6){q=Math.max(.6,q*.8);slow=0;size();slower(q)}}
  const ez=r=>calm?1:1-Math.exp(-dt*r);
  if(!st.held&&t-st.idle>3500){const w=((st.want+12)%24+24)%24-12;if(Math.abs(w-st.want)>.01){st.off+=w-st.want;st.want=w}st.want-=st.want*ez(.9)}
  st.off+=(st.want-st.off)*ez(6);const hr=(((hour()+st.off)%24)+24)%24;st.gust-=st.gust*ez(.8);st.wind+=(st.gust-st.wind)*ez(2.2);if(!calm)T+=dt;
  st.cov+=(st.covTo-st.cov)*ez(st.leaving?3.2:1.5);st.expo+=(1-st.expo)*ez(1.4);st.out+=((st.leaving&&st.cov>.7?1:0)-st.out)*ez(5);
  st.px+=((calm?0:st.tx)-st.px)*ez(2);st.py+=((calm?0:st.ty)-st.py)*ez(2);
  seen(hr);f1('R',cv.width,cv.height);f1('T',T+30);f1('Hr',hr);f1('Wind',st.wind);f1('Cov',st.cov);f1('Expo',st.expo);f1('Out',st.out);f1('Par',st.px,st.py);
  acc=Math.min(acc+dt,.06);while(acc>1/180){step(1/180,0);acc-=1/180}pack();
  posed();furMarks();
  gl.drawArrays(gl.TRIANGLES,0,3);
  if(!st.leaving&&st.cov<.07&&t-edged>(play?600:15000)){edged=t;edge()}
  if(st.leaving&&st.out>.97){st.leaving();st.leaving=0}}
frame(pt);
return{
  // the curtain is drawn across and turns into the app's background
  leave:done=>{st.leaving=done;st.covTo=1.3;st.gust=1},
  setHour:h=>{st.want=h-hour();st.idle=performance.now()+6000},
};
}
