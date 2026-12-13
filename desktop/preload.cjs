const {contextBridge, ipcRenderer} = require('electron');
function listen(channel, fn) {
    const handler = (_event, state) => fn(state);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
}
contextBridge.exposeInMainWorld('copilotDesktop', {
    status: () => ipcRenderer.invoke('desktop:status'),
    pin: () => ipcRenderer.invoke('desktop:pin'),
    privacy: () => ipcRenderer.invoke('desktop:privacy'),
    compact: () => ipcRenderer.invoke('desktop:compact'),
    minimize: () => ipcRenderer.invoke('desktop:minimize'),
    onChange: fn => listen('desktop:changed', fn),
    onStop: fn => listen('desktop:stop', fn),
    ready: online => ipcRenderer.send('desktop:ready', !!online)
});

// Exercise the bundled audio processor with a generated tone, never a live device.
ipcRenderer.once('desktop:check-audio', async () => {
    const report = {secure:window.isSecureContext,
        mic:!!navigator.mediaDevices?.getUserMedia, playback:!!navigator.mediaDevices?.getDisplayMedia};
    try {
        const ctx = new OfflineAudioContext(1,3200,16000);
        await ctx.audioWorklet.addModule('/voice-frames.js');
        const frames = new AudioWorkletNode(ctx,'voice-frames');
        const received = new Promise(resolve=>{frames.port.onmessage=e=>resolve(e.data.length===1600 && e.data.some(n=>n!==0));});
        const tone = ctx.createOscillator();
        tone.connect(frames).connect(ctx.destination);
        tone.start();
        await ctx.startRendering();
        report.frames = await Promise.race([received,new Promise(resolve=>setTimeout(()=>resolve(false),3000))]);
    } catch (error) { report.error = error.message; }
    ipcRenderer.send('desktop:audio-checked',report);
});
