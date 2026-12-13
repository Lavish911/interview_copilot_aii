const { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain,
    net, protocol, screen, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');

const HOME = 'copilot://app/';
const UI = path.join(__dirname,'ui');
const test = process.argv.includes('--self-test');
if (test) app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'),'copilot-check-')));
app.setAppUserModelId('com.lavish911.interviewcopilot');
protocol.registerSchemesAsPrivileged([{scheme:'copilot',privileges:{
    standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,codeCache:true
}}]);
const settings = path.join(app.getPath('userData'),'window.json');
let win, pinned = false, privacy = false, compact = false, restoreBounds, maximized;
const conflicts = [];
let generation = 0;
try {
    const prefs = JSON.parse(fs.readFileSync(settings,'utf8'));
    pinned = prefs.pinned === true;
    privacy = prefs.privacy === true;
} catch { /* First launch */ }

async function serve({url}) {
    try {
        if (!url.startsWith(HOME)) return new Response(null,{status:403});
        const name = decodeURIComponent(new URL(url).pathname.slice(1)) || 'index.html';
        if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.split('/').includes('..')) throw Error();
        const file = path.resolve(UI,name);
        if (!file.startsWith(UI + path.sep)) throw Error();
        const response = await net.fetch(pathToFileURL(file).href);
        const headers = new Headers(response.headers);
        headers.set('Content-Security-Policy', name.startsWith('assets/jsRunner-')
            ? "default-src 'none'; script-src 'unsafe-eval'"
            : "default-src 'self'; base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://interview-copilot-aii.onrender.com wss://interview-copilot-aii.onrender.com");
        return new Response(response.body,{headers,status:response.status});
    } catch { return new Response(null,{status:404}); }
}

function trusted(frame) {
    return !!frame && win && !win.isDestroyed() && frame === win.webContents.mainFrame && frame.url === HOME;
}
function allowed(frame, at) {
    return trusted(frame) && !test && at === generation && !win.isMinimized() && win.isVisible();
}
function permissions(s) {
    s.setPermissionCheckHandler((contents,permission,_origin,details) =>
        contents === win.webContents && trusted(contents.mainFrame) && (permission === 'display-capture' || (permission === 'media' && details.mediaType !== 'video')));
    s.setPermissionRequestHandler(async (contents,permission,done,details) => {
        const at = generation;
        if (!contents || !allowed(contents.mainFrame,at) || !details.isMainFrame) return done(false);
        // Screen selection and consent run in the display handler below.
        if (permission === 'display-capture') return done(true);
        if (permission !== 'media' || details.mediaTypes?.join() !== 'audio') return done(false);
        try {
            const choice = await dialog.showMessageBox(win,{
                type:'question',message:'Use your microphone?',buttons:['Cancel','Start microphone'],
                defaultId:0,cancelId:0,detail:'With everyone’s permission, send short speech clips to Gemini through the Copilot server for transcription. Minimize to stop.'
            });
            done(choice.response === 1 && allowed(contents.mainFrame,at));
        } catch { done(false); }
    });
    s.setDisplayMediaRequestHandler(async (request,done) => {
        const at = generation;
        if (!allowed(request.frame,at) || !request.userGesture || !request.videoRequested) return done({});
        try {
            const sources = await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}});
            if (!sources.length || !allowed(request.frame,at)) return done({});
            const audio = request.audioRequested;
            const result = await dialog.showMessageBox(win,{
                type:'question',message:audio?'Listen to all Windows playback?':'Choose a screen for one screenshot',
                detail:audio?'Audio from all apps, including notifications, can be sent in short clips to Gemini. Get permission first. The screen track is discarded immediately. Minimize to stop.':'Review the image before pressing Answer. It can include personal information or other windows.',
                buttons:['Cancel',...(audio?['Start system audio']:sources.map(s=>s.name))],
                cancelId:0,defaultId:0
            });
            if (!result.response || !allowed(request.frame,at)) return done({});
            done(audio?{video:sources[0],audio:'loopback'}:{video:sources[result.response-1]});
        } catch { done({}); }
    });
}
function status() {
    return {pinned:win.isAlwaysOnTop(),privacy:win.isContentProtected(),compact,conflicts,version:app.getVersion()};
}
function notify() {
    win.webContents.send('desktop:changed',status());
    if (!test) fs.writeFile(settings,JSON.stringify({pinned,privacy}),()=>{});
}
function pin() {
    pinned = !win.isAlwaysOnTop();
    win.setAlwaysOnTop(pinned);
    notify();
}
function protect() {
    win.setContentProtection(!win.isContentProtected());
    privacy = win.isContentProtected();
    notify();
}
function resize() {
    if (!compact) {
        maximized = win.isMaximized();
        if (maximized) win.unmaximize();
        restoreBounds = win.getNormalBounds();
        const area = screen.getDisplayMatching(restoreBounds).workArea;
        const width = Math.min(460,area.width);
        win.setBounds({x:area.x+area.width-width-10,y:area.y+10,width,height:Math.min(760,area.height-20)});
    } else {
        win.setBounds(restoreBounds);
        if (maximized) win.maximize();
    }
    compact = !compact;
    notify();
}
function stop() {
    generation++;
    win.webContents.send('desktop:stop');
}
function show() {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}
function create() {
    const s = session.defaultSession;
    s.protocol.handle('copilot',serve);
    win = new BrowserWindow({
        width:1260,height:860,minWidth:390,minHeight:480,title:'Interview Copilot',
        icon:path.join(UI,'icon.png'),backgroundColor:'#0d211e',show:false,alwaysOnTop:pinned,
        webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,
            sandbox:true,contextIsolation:true,webSecurity:true,webviewTag:false,devTools:!app.isPackaged}
    });
    win.removeMenu();
    win.setContentProtection(privacy);
    permissions(s);
    win.on('minimize',stop);
    const wc = win.webContents;
    wc.on('will-navigate',e=>e.preventDefault());
    wc.on('will-attach-webview',e=>e.preventDefault());
    wc.setWindowOpenHandler(({url})=>{
        if (trusted(wc.mainFrame) && url.startsWith('https://') && !test) {
            dialog.showMessageBox(win,{type:'question',buttons:['Cancel','Open browser'],defaultId:0,cancelId:0,
                message:'Open this link in your browser?',detail:url}).then(({response})=>{
                if (response===1) return shell.openExternal(url);
            }).catch(()=>{});
        }
        return {action:'deny'};
    });
    const actions = {status,pin,privacy:protect,compact:resize,minimize:()=>win.minimize()};
    for (const [name,action] of Object.entries(actions)) ipcMain.handle('desktop:'+name,event=>{
        if (!trusted(event.senderFrame)) throw new Error('Denied');
        return action();
    });
    for (const [key,action] of Object.entries({Space:()=>win.isMinimized()?show():win.minimize(),P:pin,J:resize,K:stop})) {
        const accelerator = 'Ctrl+Shift+'+key;
        if (!globalShortcut.register(accelerator,action)) conflicts.push(accelerator);
    }
    if (test) {
        const checks = {version:app.getVersion(),packaged:app.isPackaged,conflicts};
        const finish = () => {
            fs.writeFileSync(path.join(app.getPath('temp'),'interview-copilot-self-test.json'),JSON.stringify(checks));
            app.exit(checks.renderer && checks.online && checks.audio?.secure && checks.audio.mic && checks.audio.playback && checks.audio.frames && checks.privacy && checks.pin && checks.resize ? 0 : 1);
        };
        wc.on('did-fail-load',(_event,code)=>{checks.loadError=code;});
        ipcMain.on('desktop:ready',(event,online)=>{
            if (!trusted(event.senderFrame)) return;
            checks.renderer=true;
            if (!online || checks.online) return;
            checks.online=true;
            protect(); checks.privacy=status().privacy; protect();
            pin(); checks.pin=status().pinned; pin();
            resize(); checks.resize=win.getBounds().width<=460; resize();
            wc.send('desktop:check-audio');
        });
        ipcMain.once('desktop:audio-checked',(event,report)=>{
            if (!trusted(event.senderFrame)) return;
            checks.audio=report;
            finish();
        });
        setTimeout(finish,95000);
    } else win.once('ready-to-show',show);
    win.loadURL(HOME);
}
if (!test && !app.requestSingleInstanceLock()) app.quit();
else {
    app.on('second-instance',()=>{if(win && !win.isDestroyed()) show();});
    app.on('window-all-closed',()=>app.quit());
    app.on('will-quit',()=>globalShortcut.unregisterAll());
    app.whenReady().then(create);
}
