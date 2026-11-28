// Clone Sound — versión de escritorio (Electron). Abre la app en su propia ventana, sin navegador ni consola.
'use strict';
const {app,BrowserWindow,ipcMain,dialog,shell,Menu,net}=require('electron');
const fs=require('fs'),path=require('path');

const CFG=()=>path.join(app.getPath('userData'),'config.json');
let cfg={songsDir:''},win=null;
function loadCfg(){
  try{cfg=Object.assign(cfg,JSON.parse(fs.readFileSync(CFG(),'utf8')));}catch(e){}
  if(!cfg.songsDir){
    const home=app.getPath('home'),docs=app.getPath('documents');
    for(const c of [path.join(docs,'Clone Hero','Songs'),path.join(home,'OneDrive','Documentos','Clone Hero','Songs'),path.join(home,'Documents','Clone Hero','Songs')])
      if(fs.existsSync(c)){cfg.songsDir=c;break;}
  }
}
const saveCfg=()=>{try{fs.mkdirSync(path.dirname(CFG()),{recursive:true});fs.writeFileSync(CFG(),JSON.stringify(cfg,null,2));}catch(e){}};
const cleanName=s=>String(s||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'').replace(/^\.+/,'');

/* ---------- búsqueda de datos de la canción en internet (iTunes y Deezer, sin cuenta) ---------- */
const UA={'User-Agent':'CloneSound/1.0'};
async function getJSON(url){
  const r=await net.fetch(url,{headers:UA});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
async function searchItunes(q){
  const j=await getJSON('https://itunes.apple.com/search?media=music&entity=song&limit=12&term='+encodeURIComponent(q));
  return (j.results||[]).map(r=>({source:'iTunes',title:r.trackName,artist:r.artistName,album:r.collectionName||'',
    year:(r.releaseDate||'').slice(0,4),genre:r.primaryGenreName||'',duration:r.trackTimeMillis?r.trackTimeMillis/1000:0,
    art:r.artworkUrl100?r.artworkUrl100.replace(/\/\d+x\d+bb\./,'/600x600bb.'):'',thumb:r.artworkUrl100||''}));
}
async function searchDeezer(q){
  const j=await getJSON('https://api.deezer.com/search?limit=10&q='+encodeURIComponent(q));
  const list=(j.data||[]).map(r=>({source:'Deezer',title:r.title,artist:r.artist&&r.artist.name||'',album:r.album&&r.album.title||'',
    year:'',genre:'',duration:r.duration||0,art:r.album&&(r.album.cover_xl||r.album.cover_big)||'',thumb:r.album&&r.album.cover_medium||'',albumId:r.album&&r.album.id}));
  // año y género vienen en la ficha del álbum (solo para los primeros resultados)
  await Promise.all(list.slice(0,4).map(async c=>{try{const a=await getJSON('https://api.deezer.com/album/'+c.albumId);
    c.year=(a.release_date||'').slice(0,4);c.genre=a.genres&&a.genres.data&&a.genres.data[0]?a.genres.data[0].name:'';}catch(e){}}));
  return list;
}
async function lookup(q){
  const out=[];
  for(const fn of [searchItunes,searchDeezer]){try{out.push(...await fn(q));}catch(e){}}
  return out;
}
const ART_HOSTS=/(^|\.)(mzstatic\.com|dzcdn\.net|deezer\.com)$/i;
async function getImage(url){
  const u=new URL(url);
  if(u.protocol!=='https:'||!ART_HOSTS.test(u.hostname))throw new Error('Origen de imagen no permitido');
  const r=await net.fetch(url,{headers:UA});if(!r.ok)throw new Error('HTTP '+r.status);
  return {type:r.headers.get('content-type')||'image/jpeg',data:await r.arrayBuffer()};
}

/* ---------- historial de canciones ya hechas ---------- */
const HIST=()=>path.join(app.getPath('userData'),'history.json');
function readHist(){try{return JSON.parse(fs.readFileSync(HIST(),'utf8'));}catch(e){return [];}}
function writeHist(h){fs.mkdirSync(path.dirname(HIST()),{recursive:true});fs.writeFileSync(HIST(),JSON.stringify(h));}

// Mismas rutas que usa la interfaz con el servidor local, pero atendidas aquí directamente
async function route(p,body){
  const u=new URL(p,'app://x');
  switch(u.pathname){
    case '/api/history':return {items:readHist().map(e=>({...e,exists:!!e.folder&&fs.existsSync(e.folder)}))};
    case '/api/history/add':{
      let e;try{e=JSON.parse(Buffer.from(body).toString('utf8'));}catch(err){return {error:'Datos no válidos'};}
      if(!e||!e.id)return {error:'Datos no válidos'};
      const h=readHist().filter(x=>x.id!==e.id&&x.folder!==e.folder);h.unshift(e);writeHist(h.slice(0,2000));
      return {ok:true};
    }
    case '/api/history/remove':{const id=u.searchParams.get('id');writeHist(readHist().filter(x=>x.id!==id));return {ok:true};}
    case '/api/openpath':{
      const d=String(u.searchParams.get('path')||'');
      // solo carpetas que están en el historial
      if(readHist().some(x=>x.folder===d)&&fs.existsSync(d))shell.openPath(d);
      return {ok:true};
    }
    case '/api/lookup':{const q=String(u.searchParams.get('q')||'').trim();if(!q)return {results:[]};
      try{return {results:await lookup(q)};}catch(e){return {error:'Sin conexión a internet o servicio no disponible'};}}
    case '/api/image':try{return await getImage(String(u.searchParams.get('url')||''));}catch(e){return {error:String(e.message||e)};}
    case '/api/config':return {songsDir:cfg.songsDir,exists:!!cfg.songsDir&&fs.existsSync(cfg.songsDir)};
    case '/api/pick':{
      const r=await dialog.showOpenDialog(win,{title:'Elige la carpeta donde se guardan las canciones de Clone Hero',
        defaultPath:cfg.songsDir&&fs.existsSync(cfg.songsDir)?cfg.songsDir:app.getPath('documents'),properties:['openDirectory','createDirectory']});
      if(r.canceled||!r.filePaths.length)return {songsDir:cfg.songsDir,picked:false};
      cfg.songsDir=r.filePaths[0];saveCfg();return {songsDir:cfg.songsDir,picked:true};
    }
    case '/api/setdir':{
      const d=String(u.searchParams.get('path')||'').trim().replace(/^"+|"+$/g,'');
      if(!d||!path.isAbsolute(d))return {error:'Escribe una ruta completa, por ejemplo C:\\Games\\Clone Hero\\Songs'};
      if(!fs.existsSync(d)||!fs.statSync(d).isDirectory())return {error:'Esa carpeta no existe: '+d};
      cfg.songsDir=path.resolve(d);saveCfg();return {songsDir:cfg.songsDir};
    }
    case '/api/open':{
      const dir=u.searchParams.get('dir')?path.join(cfg.songsDir,cleanName(u.searchParams.get('dir'))):cfg.songsDir;
      if(dir&&fs.existsSync(dir))shell.openPath(dir);return {ok:true};
    }
    case '/api/save':{
      const dir=cleanName(u.searchParams.get('dir')),file=cleanName(u.searchParams.get('file'));
      if(!cfg.songsDir)return {error:'Primero elige la carpeta de canciones.'};
      if(!fs.existsSync(cfg.songsDir))return {error:'La carpeta de canciones ya no existe: '+cfg.songsDir};
      if(!dir||!file||!body)return {error:'Datos no válidos'};
      const target=path.join(cfg.songsDir,dir);fs.mkdirSync(target,{recursive:true});
      const dest=path.join(target,file),tmp=dest+'.part';
      fs.writeFileSync(tmp,Buffer.from(body));fs.renameSync(tmp,dest);
      return {ok:true,path:dest};
    }
    case '/api/ping':return {ok:true};
  }
  return {error:'Ruta desconocida: '+u.pathname};
}

function createWindow(){
  win=new BrowserWindow({
    width:1320,height:900,minWidth:900,minHeight:600,backgroundColor:'#0f1117',title:'Clone Sound',
    icon:path.join(__dirname,'build','icon.png'),autoHideMenuBar:true,show:false,
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}
  });
  win.once('ready-to-show',()=>win.show());
  // los enlaces externos se abren en el navegador, nunca dentro de la app
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))shell.openExternal(url);return {action:'deny'};});
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.loadFile(path.join(__dirname,'app','index.html'));
}

if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
  app.whenReady().then(()=>{
    Menu.setApplicationMenu(null);
    loadCfg();
    ipcMain.handle('api',(e,p,body)=>route(p,body).catch(err=>({error:String(err.message||err)})));
    createWindow();
  });
  app.on('window-all-closed',()=>app.quit());
}
