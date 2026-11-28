/* Clone Sound — analizador de audio (se ejecuta en un Web Worker; también se puede cargar con require() para pruebas) */
'use strict';
function makeFFT(n){
  const levels=Math.round(Math.log2(n)),rev=new Uint32Array(n);
  for(let i=0;i<n;i++) rev[i]=(rev[i>>1]>>1)|((i&1)<<(levels-1));
  const cs=new Float64Array(n/2),sn=new Float64Array(n/2);
  for(let i=0;i<n/2;i++){cs[i]=Math.cos(2*Math.PI*i/n);sn[i]=Math.sin(2*Math.PI*i/n);}
  return function(re,im){
    for(let i=0;i<n;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
    for(let size=2;size<=n;size<<=1){
      const half=size>>1,step=n/size;
      for(let i=0;i<n;i+=size) for(let j=i,k=0;j<i+half;j++,k+=step){
        const l=j+half,c=cs[k],s=sn[k],tr=re[l]*c+im[l]*s,ti=im[l]*c-re[l]*s;
        re[l]=re[j]-tr;im[l]=im[j]-ti;re[j]+=tr;im[j]+=ti;
      }
    }
  };
}
function hann(n){const w=new Float32Array(n);for(let i=0;i<n;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/n);return w;}
function percentile(arr,p){const a=Float32Array.from(arr).sort();if(!a.length)return 0;return a[Math.min(a.length-1,Math.max(0,Math.floor(p*(a.length-1))))];}
function median(arr){return percentile(arr,0.5);}
function quickMedian(buf,n){
  const k=n>>1;let l=0,r=n-1;
  while(l<r){const piv=buf[k];let i=l,j=r;
    do{while(buf[i]<piv)i++;while(piv<buf[j])j--;if(i<=j){const t=buf[i];buf[i]=buf[j];buf[j]=t;i++;j--;}}while(i<=j);
    if(j<k)l=i;if(k<i)r=j;}
  return buf[k];
}
function normEnv(env){const p=percentile(env,0.99)||1,o=new Float32Array(env.length);for(let i=0;i<env.length;i++)o[i]=env[i]/p;return o;}
function pickPeaks(e,preMax,postMax,preAvg,postAvg,delta,wait){
  const n=e.length,out=[];let last=-1e9;
  for(let t=1;t<n;t++){
    const v=e[t];if(v<=0.02)continue;
    let ok=true;for(let u=Math.max(0,t-preMax);u<=Math.min(n-1,t+postMax);u++)if(e[u]>v){ok=false;break;}
    if(!ok)continue;
    let s=0,c=0;for(let u=Math.max(0,t-preAvg);u<=Math.min(n-1,t+postAvg);u++){s+=e[u];c++;}
    if(v<s/c+delta)continue;
    if(t-last<wait)continue;
    out.push(t);last=t;
  }
  return out;
}
function maxNear(e,f,r){let m=0;for(let u=Math.max(0,f-r);u<=Math.min(e.length-1,f+r);u++)if(e[u]>m)m=e[u];return m;}

/* ---------- pulso (Ellis 2007) ---------- */
function beatTrack(env,fps){
  const n=env.length;
  let m=0;for(let i=0;i<n;i++)m+=env[i];m/=n;
  let sd=0;for(let i=0;i<n;i++)sd+=(env[i]-m)*(env[i]-m);sd=Math.sqrt(sd/Math.max(1,n-1))||1;
  const e=new Float32Array(n),z=new Float32Array(n);
  for(let i=0;i<n;i++){e[i]=env[i]/sd;z[i]=(env[i]-m)/sd;}
  const minLag=Math.max(2,Math.floor(fps*60/240)),maxLag=Math.min(n-3,Math.ceil(fps*60/45));
  const sc=new Float64Array(maxLag+3);
  for(let lag=Math.max(1,minLag-1);lag<=maxLag+1;lag++){
    let s=0;for(let t=0;t+lag<n;t++)s+=z[t]*z[t+lag];
    sc[lag]=s/(n-lag)*Math.exp(-0.5*Math.pow(Math.log2(60*fps/lag/120)/0.9,2));
  }
  let best=minLag;for(let l=minLag;l<=maxLag;l++)if(sc[l]>sc[best])best=l;
  let period=best;const a=sc[best-1],b=sc[best],c=sc[best+1],den=a-2*b+c;
  if(den<0){const off=0.5*(a-c)/den;if(Math.abs(off)<1)period=best+off;}
  if(!(sc[best]>0))period=fps*0.5;
  const W=Math.round(period),ls=new Float32Array(n),g=[];
  for(let k=-W;k<=W;k++)g.push(Math.exp(-0.5*Math.pow(k*32/period,2)));
  for(let i=0;i<n;i++){let s=0;for(let k=-W;k<=W;k++){const j=i+k;if(j>=0&&j<n)s+=g[k+W]*e[j];}ls[i]=s;}
  const cum=new Float64Array(n),back=new Int32Array(n),tight=100,lo=Math.round(2*period),hi=Math.max(1,Math.round(period/2));
  const txw=new Float64Array(lo+1);for(let d=hi;d<=lo;d++)txw[d]=-tight*Math.pow(Math.log(d/period),2);
  for(let i=0;i<n;i++){
    let bs=-Infinity,arg=-1;
    for(let d=hi;d<=lo;d++){const j=i-d;if(j<0)break;const s=cum[j]+txw[d];if(s>bs){bs=s;arg=j;}}
    if(arg<0){cum[i]=ls[i];back[i]=-1;}else{cum[i]=ls[i]+bs;back[i]=arg;}
  }
  const lm=[];for(let i=1;i<n-1;i++)if(cum[i]>cum[i-1]&&cum[i]>=cum[i+1])lm.push(cum[i]);
  const thr=0.5*median(lm);
  let last=n-1;for(let i=n-2;i>0;i--)if(cum[i]>cum[i-1]&&cum[i]>=cum[i+1]&&cum[i]>=thr){last=i;break;}
  const beats=[];for(let i=last;i>=0;i=back[i])beats.push(i);beats.reverse();
  if(beats.length>2){
    let q=0;for(const f of beats)q+=ls[f]*ls[f];const t2=0.5*Math.sqrt(q/beats.length);
    while(beats.length>2&&ls[beats[0]]<=t2)beats.shift();
    while(beats.length>2&&ls[beats[beats.length-1]]<=t2)beats.pop();
  }
  return {period,frames:beats};
}
function cleanBeats(t){
  if(t.length<4)return t;
  const iv=[];for(let i=0;i+1<t.length;i++)iv.push(t[i+1]-t[i]);
  const M=median(iv),out=[t[0]];
  for(let i=1;i<t.length;i++){
    const base=out[out.length-1],d=t[i]-base;
    if(d<0.6*M)continue;
    if(d>1.5*M){const k=Math.round(d/M);for(let j=1;j<k;j++)out.push(base+d*j/k);}
    out.push(t[i]);
  }
  return out;
}
function fitLine(t,a,b){
  a=a||0;b=(b==null)?t.length-1:b;
  let n=0,mi=0,mt=0;for(let i=a;i<=b;i++){n++;mi+=i;mt+=t[i];}mi/=n;mt/=n;
  let sxy=0,sxx=0;for(let i=a;i<=b;i++){sxy+=(i-mi)*(t[i]-mt);sxx+=(i-mi)*(i-mi);}
  const slope=sxx?sxy/sxx:0,inter=mt-slope*mi;
  let r=0;for(let i=a;i<=b;i++){const d=t[i]-(inter+slope*i);r+=d*d;}
  return {slope,inter,sd:Math.sqrt(r/Math.max(1,n))};
}

/* ---------- seguimiento de tono (Viterbi sobre la saliencia armónica) ---------- */
function trackPitch(sal,nF,nb,res,lo){
  const lam=0.09/res,J=1.6,W=12*res;
  const V=new Float32Array(nb),NV=new Float32Array(nb),bp=new Int16Array(nF*nb),path=new Float32Array(nF),conf=new Float32Array(nF);
  const em=new Float32Array(nb);
  for(let t=0;t<nF;t++){
    const o=t*nb;let mx=0;for(let j=0;j<nb;j++)if(sal[o+j]>mx)mx=sal[o+j];
    for(let j=0;j<nb;j++)em[j]=Math.log(0.02+(mx>0?sal[o+j]/mx:0));
    if(t===0){V.set(em);continue;}
    let gb=0;for(let j=1;j<nb;j++)if(V[j]>V[gb])gb=j;
    for(let j=0;j<nb;j++){
      let best=V[gb]-J,arg=gb;
      const a=Math.max(0,j-W),z=Math.min(nb-1,j+W);
      for(let i=a;i<=z;i++){const s=V[i]-lam*Math.abs(i-j);if(s>best){best=s;arg=i;}}
      NV[j]=best+em[j];bp[o+j]=arg;
    }
    let m=-Infinity;for(let j=0;j<nb;j++)if(NV[j]>m)m=NV[j];
    for(let j=0;j<nb;j++)V[j]=NV[j]-m;
  }
  let s=0;for(let j=1;j<nb;j++)if(V[j]>V[s])s=j;
  for(let t=nF-1;t>=0;t--){
    path[t]=lo+s/res;
    const o=t*nb;let mx=0,tot=0;for(let j=0;j<nb;j++){tot+=sal[o+j];if(sal[o+j]>mx)mx=sal[o+j];}
    conf[t]=sal[o+s];
    if(t>0)s=bp[o+s];
  }
  return {path,conf};
}
/* convierte un contorno de tono + ataques en notas */
function segmentNotes(onsets,env,pm,voiced,fps,cfg){
  const nF=pm.length;
  // contorno suavizado (mediana de 5 cuadros)
  const ps=new Float32Array(nF),buf=new Float32Array(8);
  for(let t=0;t<nF;t++){let n=0;for(let u=Math.max(0,t-2);u<=Math.min(nF-1,t+2);u++)buf[n++]=pm[u];ps[t]=quickMedian(buf,n);}
  const stableFrom=(t,len)=>{if(t+len>=nF)return false;for(let u=t;u<t+len;u++){if(!voiced[u]||Math.abs(ps[u]-ps[t])>0.5)return false;}return true;};
  const bnd=new Map();
  for(const f of onsets) bnd.set(f,{f,s:Math.min(1.5,env[f]),on:true});
  let ref=NaN;
  for(let t=0;t<nF;t++){
    if(!voiced[t]){if(t>0&&!voiced[t-1])ref=NaN;continue;}
    const changed=isNaN(ref)||Math.abs(ps[t]-ref)>=0.75;
    if(changed&&stableFrom(t,cfg.stable)){
      ref=Math.round(ps[t]);
      let near=false;for(let u=t-cfg.merge;u<=t+cfg.merge;u++)if(bnd.has(u)){near=true;break;}
      if(!near) bnd.set(t,{f:t,s:cfg.changeS,on:false});
      t+=cfg.stable-1;
    }
  }
  const list=[...bnd.values()].sort((a,b)=>a.f-b.f);
  const out=[];let prev=null;
  for(let i=0;i<list.length;i++){
    const f=list[i].f,next=i+1<list.length?list[i+1].f:nF;
    const a=Math.min(nF-1,f+2),z=Math.min(next,f+16,nF);
    const vals=[];for(let u=a;u<z;u++)if(voiced[u])vals.push(ps[u]);
    let p=NaN;if(vals.length>=Math.max(2,0.4*(z-a)))p=Math.round(median(vals));
    let e=f+1;
    if(!isNaN(p)){e=a;while(e<nF&&voiced[e]&&Math.abs(ps[e]-p)<=1)e++;}
    const s=list[i].on?(isNaN(p)?list[i].s*0.7:list[i].s):list[i].s;
    // ataque débil sobre la misma nota que sigue sonando: no es una nota nueva
    if(prev&&!isNaN(p)&&p===prev.p&&prev.ef>=f-1&&s<0.35) continue;
    prev={t:f/fps,s,p,sus:(e-f)/fps,ef:e};
    out.push(prev);
  }
  return out.map(n=>({t:n.t,s:n.s,p:n.p,sus:n.sus}));
}

function analyze(x,sr,report,opts){
  report=report||function(){};
  const N=2048,hop=256,half=N/2,nBins=half+1,fps=sr/hop;
  const nF=Math.max(16,Math.ceil(x.length/hop)),duration=x.length/sr;
  const B=144,fmin=30,fmax=Math.min(10500,sr*0.47);
  const bandF=new Float32Array(B),ratio=Math.pow(fmax/fmin,1/(B-1)),binHz=sr/N;
  for(let b=0;b<B;b++)bandF[b]=fmin*Math.pow(ratio,b);
  const fIdx=[],fW=[];
  for(let b=0;b<B;b++){
    const c=bandF[b],lo=c/ratio,hi=c*ratio,idx=[],w=[];
    for(let k=Math.ceil(lo/binHz);k<=Math.floor(hi/binHz)&&k<nBins;k++){const f=k*binHz,ww=f<=c?(f-lo)/(c-lo):(hi-f)/(hi-c);if(ww>0){idx.push(k);w.push(ww);}}
    if(!idx.length){idx.push(Math.min(nBins-1,Math.round(c/binHz)));w.push(1);}
    const s=w.reduce((p,v)=>p+v,0);fIdx.push(Int32Array.from(idx));fW.push(Float32Array.from(w.map(v=>v/s)));
  }
  const win=hann(N),fft=makeFFT(N),re=new Float64Array(N),im=new Float64Array(N),mag=new Float32Array(nBins);
  const S=new Float32Array(nF*B),rms=new Float32Array(nF);
  for(let t=0;t<nF;t++){
    const st=t*hop-half;
    for(let i=0;i<N;i++){const j=st+i;re[i]=(j>=0&&j<x.length)?x[j]*win[i]:0;im[i]=0;}
    fft(re,im);
    for(let k=0;k<nBins;k++)mag[k]=Math.sqrt(re[k]*re[k]+im[k]*im[k]);
    const o=t*B;
    for(let b=0;b<B;b++){const id=fIdx[b],w=fW[b];let s=0;for(let q=0;q<id.length;q++)s+=mag[id[q]]*w[q];S[o+b]=s;}
    let e=0;const r0=Math.max(0,t*hop-128),r1=Math.min(x.length,t*hop+128);
    for(let j=r0;j<r1;j++)e+=x[j]*x[j];rms[t]=Math.sqrt(e/Math.max(1,r1-r0));
    if(t%600===0)report(0.02+0.25*t/nF);
  }
  /* separación armónico / percusivo */
  const SH=new Float32Array(nF*B),SP=new Float32Array(nF*B),MH=new Float32Array(nF*B),buf=new Float32Array(40);
  for(let b=0;b<B;b++){
    for(let t=0;t<nF;t++){let n=0;const u1=Math.min(nF-1,t+8);for(let u=Math.max(0,t-8);u<=u1;u++)buf[n++]=S[u*B+b];SH[t*B+b]=quickMedian(buf,n);}
    if(b%16===0)report(0.27+0.13*b/B);
  }
  for(let t=0;t<nF;t++){const o=t*B;for(let b=0;b<B;b++){let n=0;const u1=Math.min(B-1,b+6);for(let u=Math.max(0,b-6);u<=u1;u++)buf[n++]=S[o+u];SP[o+b]=quickMedian(buf,n);}}
  for(let i=0;i<S.length;i++){const h=SH[i]*SH[i],p=SP[i]*SP[i],m=h/(h+p+1e-12);MH[i]=m;SH[i]=S[i]*m;SP[i]=S[i]*(1-m);}
  report(0.45);
  let mx=0;for(let i=0;i<S.length;i++)if(S[i]>mx)mx=S[i];
  const gain=1000/(mx||1);
  const logOf=A=>{const L=new Float32Array(A.length);for(let i=0;i<A.length;i++)L[i]=Math.log1p(A[i]*gain);return L;};
  const LS=logOf(S),LH=logOf(SH),LP=logOf(SP);
  const br=(f1,f2)=>{let a=0;while(a<B-1&&bandF[a]<f1)a++;let z=B-1;while(z>0&&bandF[z]>f2)z--;return [a,Math.max(a,z)];};
  function flux(L,ranges,maxf){
    const env=new Float32Array(nF);
    for(let t=1;t<nF;t++){let s=0;const o=t*B,p=(t-1)*B;
      for(const [a,z] of ranges)for(let b=a;b<=z;b++){let prev=L[p+b];
        if(maxf){if(b>0&&L[p+b-1]>prev)prev=L[p+b-1];if(b<B-1&&L[p+b+1]>prev)prev=L[p+b+1];}
        const d=L[o+b]-prev;if(d>0)s+=d;}
      env[t]=s;}
    return env;
  }
  const envAll=flux(LS,[[0,B-1]],false);
  const eG=normEnv(flux(LH,[br(150,4000)],true));
  const eB=normEnv(flux(LH,[br(35,250)],true));
  const eK=normEnv(flux(LP,[br(35,130)],false));
  const eS=normEnv(flux(LP,[br(180,4500)],false));
  const eH=normEnv(flux(LP,[br(6000,10500)],false));
  const ePr=new Float32Array(nF);for(let t=0;t<nF;t++)ePr[t]=eK[t]+eS[t]+0.7*eH[t];
  const eP=normEnv(ePr);
  report(0.5);

  /* ---------- saliencia armónica para melodía y bajo ---------- */
  const NP=4096,hP=NP/2,binP=sr/NP,winP=hann(NP),fftP=makeFFT(NP),reP=new Float64Array(NP),imP=new Float64Array(NP),magP=new Float32Array(hP+1);
  const binBand=new Int16Array(hP+1);
  for(let k=0;k<=hP;k++){const f=Math.max(fmin,k*binP);binBand[k]=Math.max(0,Math.min(B-1,Math.round(Math.log(f/fmin)/Math.log(ratio))));}
  const RES=3,ML=52,MHI=93,BL=28,BHI=58;
  const nbM=(MHI-ML)*RES+1,nbB=(BHI-BL)*RES+1;
  const salM=new Float32Array(nF*nbM),salB=new Float32Array(nF*nbB);
  const kMin=Math.ceil(35/binP),kMax=Math.min(hP-1,Math.floor(5000/binP));
  const hW=[];for(let h=0;h<10;h++)hW.push(Math.pow(0.8,h));
  const pf=new Float32Array(400),pa=new Float32Array(400);
  const PF=new Float32Array(nF*40),PA=new Float32Array(nF*40),PN=new Uint8Array(nF);
  // sonoridad: hay nota si la saliencia es suficiente y hay energía armónica
  const voicing=(conf,lo,hi)=>{
    const [a,z]=br(lo,hi),he=new Float32Array(nF);
    for(let t=0;t<nF;t++){let s=0;for(let b=a;b<=z;b++)s+=SH[t*B+b];he[t]=s;}
    const cT=0.12*percentile(conf,0.95),hT=0.08*percentile(he,0.95),v=new Uint8Array(nF);
    for(let t=0;t<nF;t++)v[t]=conf[t]>cT&&he[t]>hT?1:0;
    return v;
  };
  const addSal=(sal,o,nb,lo,c,w)=>{
    const pos=(c-lo)*RES,j0=Math.max(0,Math.ceil(pos-RES)),j1=Math.min(nb-1,Math.floor(pos+RES));
    for(let j=j0;j<=j1;j++){const d=Math.abs(j-pos)/RES;if(d<1){const cc=Math.cos(d*Math.PI/2);sal[o+j]+=w*cc*cc;}}
  };
  for(let t=0;t<nF;t++){
    const st=t*hop-hP;
    for(let i=0;i<NP;i++){const j=st+i;reP[i]=(j>=0&&j<x.length)?x[j]*winP[i]:0;imP[i]=0;}
    fftP(reP,imP);
    const mo=t*B;let mxm=0;
    for(let k=0;k<=hP;k++){magP[k]=Math.sqrt(reP[k]*reP[k]+imP[k]*imP[k])*MH[mo+binBand[k]];if(k>=kMin&&k<=kMax&&magP[k]>mxm)mxm=magP[k];}
    if(mxm<=0)continue;
    const thr=mxm*0.01;let np=0;
    for(let k=kMin;k<=kMax;k++){
      const v=magP[k];
      if(v>thr&&v>magP[k-1]&&v>=magP[k+1]){
        const a=Math.log(magP[k-1]+1e-12),b=Math.log(v),c=Math.log(magP[k+1]+1e-12),den=a-2*b+c;
        const d=den<0?Math.max(-0.5,Math.min(0.5,0.5*(a-c)/den)):0;
        if(np<400){pf[np]=(k+d)*binP;pa[np]=v;np++;}
      }
    }
    // solo los 40 picos más fuertes (se guardan para la segunda pasada)
    let idx=Array.from({length:np},(_,i)=>i);
    if(np>40){idx.sort((i,j)=>pa[j]-pa[i]);idx=idx.slice(0,40);}
    const oB=t*nbB;
    PN[t]=idx.length;
    idx.forEach((i,q)=>{PF[t*40+q]=pf[i];PA[t*40+q]=pa[i];
      const f=pf[i],a=pa[i];
      if(f<1200) for(let h=1;h<=6;h++){const c=69+12*Math.log2(f/h/440);if(c<BL-1)break;if(c<=BHI+1)addSal(salB,oB,nbB,BL,c,a*hW[h-1]);}
    });
    if(t%500===0)report(0.5+0.22*t/nF);
  }
  report(0.72);
  const bas=trackPitch(salB,nF,nbB,RES,BL);
  const vB=voicing(bas.conf,35,300);
  report(0.78);
  // melodía: se ignoran los armónicos del bajo detectado
  for(let t=0;t<nF;t++){
    const oM=t*nbM,bf=vB[t]?440*Math.pow(2,(bas.path[t]-69)/12):0;
    for(let q=0;q<PN[t];q++){
      const f=PF[t*40+q];let a=PA[t*40+q];
      if(bf){const h=Math.round(f/bf);if(h>=1&&h<=12&&Math.abs(12*Math.log2(f/(h*bf)))<0.6)a*=0.08;}
      for(let h=1;h<=8;h++){const c=69+12*Math.log2(f/h/440);if(c<ML-1)break;if(c<=MHI+1)addSal(salM,oM,nbM,ML,c,a*hW[h-1]);}
    }
  }
  const mel=trackPitch(salM,nF,nbM,RES,ML);
  report(0.88);
  const vM=voicing(mel.conf,110,4000);

  /* ---------- pulso ---------- */
  const LAT=0.022; // compensación del adelanto de la ventana de análisis
  const bt=beatTrack(envAll,fps);
  let times=bt.frames.map(f=>f/fps+LAT);
  if(times.length<4){times=[];for(let t=0.05;t<duration;t+=0.5)times.push(t);}
  times=cleanBeats(times);
  const fit=fitLine(times);
  const beatsConst=times.map((_,i)=>fit.inter+fit.slope*i);
  const beats=times.map((_,i)=>{const f=fitLine(times,Math.max(0,i-4),Math.min(times.length-1,i+4));return f.inter+f.slope*i;});
  for(let i=1;i<beats.length;i++)if(beats[i]<=beats[i-1]+0.05)beats[i]=beats[i-1]+0.05;
  const ph=[0,0,0,0];
  beats.forEach((t,i)=>{
    const f=Math.round((t-LAT)*fps),kv=maxNear(eK,f,2),gv=maxNear(eG,f,2),cv=maxNear(eH,f,2)*kv,sv=maxNear(eS,f,2);
    for(let k=0;k<4;k++){const rel=((i-k)%4+4)%4;
      if(rel===0)ph[k]+=kv+0.7*gv+cv-0.6*sv;else if(rel===2)ph[k]+=0.5*kv-0.6*sv;else ph[k]+=0.6*sv-0.3*kv;}
  });
  let downPhase=0;for(let k=1;k<4;k++)if(ph[k]>ph[downPhase])downPhase=k;
  report(0.92);

  /* ---------- notas ---------- */
  const shiftT=o=>{o.t+=LAT;return o;};
  const gOn=pickPeaks(eG,3,3,12,6,0.06,5);
  // ¿Qué línea se "toca" en los ataques: la melodía aguda o el riff grave? (rock suele ser el riff)
  // articulación: ¿empieza una nota de esa línea justo en el ataque? (0 = nada nuevo, 1 = nota nueva clara)
  const artAt=(path,sal,nb,lo,f)=>{
    const j=Math.round((path[Math.min(nF-1,f+3)]-lo)*RES);let pre=0,post=0;
    for(let jj=Math.max(0,j-1);jj<=Math.min(nb-1,j+1);jj++){
      for(let k=f-4;k<=f-2;k++)if(k>=0)pre=Math.max(pre,sal[k*nb+jj]);
      let s2=0;for(let k=f+1;k<=f+5;k++)if(k<nF)s2+=sal[k*nb+jj]/5;post=Math.max(post,s2);}
    return Math.max(0,post-pre)/(post+pre+1e-9);};
  const artHi=gOn.map(f=>artAt(mel.path,salM,nbM,ML,f)),artLo=gOn.map(f=>artAt(bas.path,salB,nbB,BL,f));
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const gtrLine=sum(artHi)>=sum(artLo)?'hi':'lo';
  // los ataques donde la línea elegida realmente empieza una nota valen más
  const artSel=gtrLine==='hi'?artHi:artLo,eGw=Float32Array.from(eG);
  // (probado: ponderar los ataques por articulación empeora el ritmo frente a charts humanos)
  const gtr=(gtrLine==='hi'?segmentNotes(gOn,eGw,mel.path,vM,fps,{stable:7,merge:4,changeS:0.45})
                            :segmentNotes(gOn,eGw,bas.path,vB,fps,{stable:7,merge:4,changeS:0.45})).map(shiftT);
  const bOn=pickPeaks(eB,3,3,12,6,0.07,8);
  const bass=segmentNotes(bOn,eB,bas.path,vB,fps,{stable:9,merge:6,changeS:0.4}).map(shiftT);
  const drums=pickPeaks(eP,3,3,10,4,0.07,5).map(f=>{
    const k=maxNear(eK,f,1),sn=maxNear(eS,f,1),h=maxNear(eH,f,1);
    let kick=k>0.32&&k>=sn*0.6,snare=sn>0.32&&sn>=k*0.5&&sn>=h*0.55,hat=h>0.28&&!(snare&&h<sn*0.9),crash=hat&&h>0.85&&k>0.5;
    if(!kick&&!snare&&!hat){const m=Math.max(k,sn,h);if(m===k)kick=true;else if(m===sn)snare=true;else hat=true;}
    return {t:f/fps+LAT,s:Math.min(1.5,eP[f]),k:kick,sn:snare,h:hat&&!crash,c:crash};
  });
  report(1);
  // croma (12 notas) del contenido armónico, ~21 por segundo: sirve para encontrar compases que se repiten
  const CH=4,nC=Math.ceil(nF/CH),chroma=new Float32Array(nC*12),pcOf=bandF.map(f=>((Math.round(12*Math.log2(f/440)+69)%12)+12)%12);
  for(let c=0;c<nC;c++){const o=c*12;
    for(let t=c*CH;t<Math.min(nF,(c+1)*CH);t++)for(let b=0;b<B;b++){if(bandF[b]<70||bandF[b]>2500)continue;chroma[o+pcOf[b]]+=SH[t*B+b];}
    let n=0;for(let k=0;k<12;k++){chroma[o+k]=Math.sqrt(chroma[o+k]);n+=chroma[o+k]*chroma[o+k];}n=Math.sqrt(n)||1;for(let k=0;k<12;k++)chroma[o+k]/=n;}
  const iv=[];for(let i=0;i+1<beats.length;i++)iv.push(beats[i+1]-beats[i]);
  return {version:3,chroma,chromaRate:fps/CH,sr,fps,duration,bpm:60/median(iv),beats,beatsConst,constSd:fit.sd,downPhase,gtr,bass,drums,rms,
    melody:{path:gtrLine==="hi"?mel.path:bas.path,voiced:gtrLine==="hi"?vM:vB,line:gtrLine},
    debug:opts&&opts.debug?{salM,salB,nbM,nbB,ML,BL,RES,bas,vB,SH,S,B,bandF:Array.from(bandF),eG,eB}:undefined};
}

if(typeof module!=='undefined'&&module.exports) module.exports={analyze};
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=e=>{
    const {id,samples,sr}=e.data;
    try{let lastP=0;
      const res=analyze(samples,sr,p=>{if(p-lastP>0.02||p>=1){lastP=p;self.postMessage({id,progress:p});}});
      self.postMessage({id,result:res});
    }catch(err){self.postMessage({id,error:String(err&&err.stack||err)});}
  };
}
