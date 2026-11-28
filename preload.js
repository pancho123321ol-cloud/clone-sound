// Puente seguro entre la interfaz y el programa de escritorio
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('native',{api:(path,body)=>ipcRenderer.invoke('api',path,body)});
