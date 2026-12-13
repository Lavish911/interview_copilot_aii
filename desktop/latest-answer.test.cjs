// Build desktop/ui first, then run this file with desktop's Electron binary.
// Simulate a stream locally without a microphone, external service or API key.
const {app, BrowserWindow} = require('electron');
const {Server} = require('socket.io');
const {createServer} = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {setTimeout: sleep} = require('node:timers/promises');

app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'copilot-layout-')));
const server = createServer((req, res) => {
    const name = req.url === '/' ? 'index.html' : req.url.slice(1);
    if (!/^(index\.html|assets\/[A-Za-z0-9_.-]+)$/.test(name)) return res.writeHead(404).end();
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'");
    res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(fs.readFileSync(path.join(__dirname, 'ui', name)));
});
let client, turns = 0;
new Server(server).on('connection', socket => {
    client = socket;
    socket.on('question', () => socket.emit('answerChunk', {
        chunk: 'Beginning '+(++turns)+' '+('A long answer. '.repeat(220)), isFirst: true
    }));
});

async function run() {
    await app.whenReady();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const win = new BrowserWindow({show:false, useContentSize:true, webPreferences:{backgroundThrottling:false}});
    const read = js => win.webContents.executeJavaScript(js);
    async function until(js) {
        for (let i=0; i<100; i++) {
            if (await read(js)) return;
            await sleep(45);
        }
        throw Error('Timed out waiting for '+js);
    }
    async function visible() {
        await until("$('.prose p')?.textContent.startsWith('Beginning '+window.expected+' ')");
        await sleep(100);
        assert.equal(await read("document.querySelectorAll('.asked').length"), 1);
        assert.equal(await read("document.querySelectorAll('.live-grid .prose').length"), 1);
        assert(await read("$('.asked').getBoundingClientRect().top >= $('main').getBoundingClientRect().top - 1"));
        assert(await read("$('.prose p').getBoundingClientRect().top + 45 < $('main').getBoundingClientRect().bottom"));
        assert(await read("$('main').scrollWidth <= $('main').clientWidth+1"));
    }
    await win.loadURL('http://127.0.0.1:'+server.address().port);
    await read("window.$=s=>document.querySelector(s); window.expected=0; document.querySelectorAll('nav button')[1].click()");
    for (const [width,height,compact] of [[1200,720,false],[460,665,true],[375,640,false]]) {
        win.setContentSize(width,height);
        await until("!!$('.composer textarea')");
        await read("$('.studio').classList.toggle('compact',"+compact+")");
        await read(`(()=>{
            const t=$('.composer textarea');
            t.focus();
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Explain a queue?');
            t.dispatchEvent(new Event('input',{bubbles:true}));
        })()`);
        await until("!$('.composer button.main').disabled");
        await read("window.expected++; $('.composer button.main').click()");
        await visible();
        const pos = await read("$('main').scrollTop+=220; $('main').scrollTop");
        client.emit('answerChunk',{chunk:'Another example.',isFirst:false});
        await until("$('.prose p').textContent.includes('Another example.')");
        assert.equal(await read("$('main').scrollTop"),pos);
        client.emit('answer','Finished. '+('Long answer. '.repeat(480)));
        await until("!!$('.my-answer')");
        await read(`$('main').scrollTop=$('main').scrollHeight;
            window.expected++;
            Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Go deeper').click()`);
        await visible();
        if (width===1200) {
            // Simulate Electron notifying React after the native window already resized.
            await read(`void(window.copilotDesktop={
                onChange(cb){window.changeLayout=cb;return ()=>delete window.changeLayout},
                onStop(){return ()=>{}}, ready(){}, warmSpeech(){},
                status:async()=>({compact:false})
            })`);
            client.emit('providerStatus',{isOnline:true});
            await until("typeof window.changeLayout==='function'");
            win.setContentSize(446,670);
            await until("innerWidth<500 && $('.asked').getBoundingClientRect().top >= $('main').getBoundingClientRect().top-1");
            await read("window.changeLayout({compact:true})");
            await until("!!$('.studio.compact')");
            await visible();
            await read("window.changeLayout({compact:false})");
            win.setContentSize(1200,720);
            await until("innerWidth>1000 && $('.asked').getBoundingClientRect().top >= $('main').getBoundingClientRect().top-1");
            await visible();
            await read("delete window.copilotDesktop");
            client.emit('providerStatus',{isOnline:true});
            await until("!$('.desktop-bar')");
        }
        if (width<920) {
            await read("$('.asked .turn-jump').click()");
            await until("$('.composer').getBoundingClientRect().top < $('main').getBoundingClientRect().top+160");
            await read("$('.stack>.turn-jump').click()");
            await visible();
        }
        client.emit('answer','Earlier answer');
        await until("!!$('.my-answer')");
        console.log('PASS',width,'latest answer, scroll and follow-up');
    }
    await read("document.querySelectorAll('nav button')[5].click()");
    await until("document.querySelectorAll('.review details').length===6");
    console.log('PASS all six turns retained in Review');
    app.exit(0);
}
setTimeout(()=>app.exit(2),55000);
run().catch(error=>{console.error(error);app.exit(1);});
