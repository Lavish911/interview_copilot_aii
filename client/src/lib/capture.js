export function createSegmenter(emit) {
    let frames = [], speaking = 0, quiet = 0;
    return frame => {
        const rms = Math.sqrt(frame.reduce((sum, n) => sum + n*n, 0) / frame.length);
        frames.push(frame);
        if (rms > 240) { speaking++; quiet = 0; }
        else quiet++;
        if (!speaking) frames = frames.slice(-3);
        if (quiet >= 6 || frames.length >= 185) {
            if (speaking >= 3) {
                const pcm = new Int16Array(frames.length * frame.length);
                frames.forEach((part, i) => pcm.set(part, i * frame.length));
                emit(pcm.buffer);
            }
            frames = []; speaking = quiet = 0;
        }
    };
}

// Restrict start(track) to supported desktop Chromium. Older browsers can
// silently ignore the argument and listen to the default microphone.
export function supportsTabCaptions(ua) {
    return !/Android|Mobile/i.test(ua) && Number(/Chrome\/(\d+)/.exec(ua)?.[1]) >= 135;
}

export async function liveTab(language, partial, commit, fail, signal) {
    if (!supportsTabCaptions(navigator.userAgent) || !navigator.mediaDevices?.getDisplayMedia)
        throw new Error('Use a recent desktop Chrome browser, or try audio clips.');
    const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
    const track = stream.getAudioTracks()[0];
    let close;
    const release = () => stream.getTracks().forEach(t=>t.stop());
    if (signal.aborted) { release(); return; }
    try {
        if (!track || track.readyState !== 'live') throw new Error('Choose a tab and enable Share tab audio.');
        for(const t of stream.getTracks()) t.onended=()=>{if(!signal.aborted) fail('Tab sharing ended.');};
        close=microphone(language,partial,commit,fail,track);
        signal.addEventListener('abort',()=>{close();release();},{once:true});
        return close;
    } catch(e) {release();throw e;}
}

export function microphone(language, partial, commit, fail, track = null) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) throw new Error('Browser dictation unavailable. Try Chrome or type instead.');
    const rec = new Recognition();
    let finalized = 0, pending = '', interim = '', timer, closed = false, restarts = 0;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = language;
    const start = () => {
        if (!track) return rec.start();
        if (track.kind!=='audio' || track.readyState!=='live') throw new Error('The tab audio track ended.');
        rec.start(track);
    };
    function flush() {
        clearTimeout(timer);
        const text = (pending + ' ' + interim).trim();
        if (text) commit(text);
        interim = '';
        pending = '';
        partial('');
    }
    rec.onresult = event => {
        if (closed) return;
        restarts = 0;
        clearTimeout(timer);
        interim = '';
        for (let i = finalized; i < event.results.length; i++) {
            const r = event.results[i];
            if (r.isFinal) { pending += ' ' + r[0].transcript; finalized=i+1; }
            else interim += r[0].transcript;
        }
        partial((pending + ' ' + interim).trim());
        if (pending && !interim) timer = setTimeout(flush, /[?？]$/.test(pending.trim()) ? 120 : 320);
    };
    rec.onerror = e => {
        if (!closed && e.error !== 'no-speech') fail(track ? 'Live tab captions stopped (' + e.error + '). Try audio clips.' : 'Microphone stopped (' + e.error + '). Check browser permissions or type instead.');
    };
    rec.onend = () => {
        if (closed) return;
        flush();
        if (++restarts > 3) return fail('Dictation paused. Start the microphone again to continue.');
        finalized=0;
        try { start(); } catch { fail('Could not restart dictation.'); }
    };
    start();
    return () => {
        if (closed) return "";
        closed = true;
        clearTimeout(timer);
        rec.abort();
        return (pending + ' ' + interim).trim();
    };
}

// Keep the synchronous stop handle used by mock interviews and reply dictation.
// Electron has no browser speech service. Use the same PCM transport as loopback.
export function dictateAudio(socket, language, partial, commit, fail) {
    if (!window.copilotDesktop) return microphone(language, partial, commit, fail);
    const controller = new AbortController();
    tabAudio(socket,partial,commit,fail,controller.signal,true).catch(error=>{
        if (!controller.signal.aborted) fail(error.message);
    });
    return () => controller.abort();
}

export async function tabAudio(socket, partial, commit, fail, signal, mic=false) {
    const desktop = window.copilotDesktop;
    const label = mic ? 'microphone' : desktop ? 'system audio' : 'tab audio';
    if (!navigator.mediaDevices?.getDisplayMedia || !window.AudioWorkletNode)
        throw new Error('Shared audio requires a supported desktop browser over HTTPS.');
    const ctx = new AudioContext({ sampleRate: 16000 });
    let stream, node, unsubscribe, closed = false;
    const stop = () => {
        closed = true;
        unsubscribe?.();
        stream?.getTracks().forEach(t => t.stop());
        node?.disconnect();
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
    };
    signal.addEventListener('abort', stop, {once:true});
    try {
        unsubscribe = desktop?.onStop(()=>{
            stop();
            fail('Listening stopped. Start again when ready.');
        });
        stream = mic
            ? await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
            : await navigator.mediaDevices.getDisplayMedia({video:true, audio:true});
        if (desktop) stream.getVideoTracks().forEach(t=>t.stop());
        if (closed || signal.aborted) { stop(); return stop; }
        if (!stream.getAudioTracks().length) throw new Error(desktop ? 'No audio stream. Check Windows audio settings.' : 'Select a browser tab and enable “Share tab audio”.');
        for (const track of stream.getTracks()) track.onended = () => { if (!closed && track.kind==='audio') fail('Audio capture ended.'); };
        await ctx.audioWorklet.addModule('/voice-frames.js');
        if (closed) return stop;
        await ctx.resume();
        if (closed) return stop;
        const source = ctx.createMediaStreamSource(stream);
        node = new AudioWorkletNode(ctx, 'voice-frames');
        let queued = 0, lastRequest = 0, misses = 0, chain = Promise.resolve();
        const segment = createSegmenter(buffer => {
            if (closed) return;
            if (++queued > 4) return fail('Transcription fell behind. Start sharing again.');
            chain = chain.then(async () => {
                if (closed) return;
                if (!socket.connected) throw new Error('Connection lost. Restart listening after reconnecting.');
                partial('Transcribing '+label+'…');
                const delay = lastRequest + 1500 - Date.now();
                if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
                if (closed || !socket.connected) return;
                lastRequest = Date.now();
                const reply = await socket.timeout(22000).emitWithAck('transcribeAudio', buffer);
                if (closed) return;
                if (reply.missedClip && ++misses === 1) {
                    partial(reply.error + ' Still listening…');
                    return;
                }
                if (reply.error) throw new Error(reply.error);
                misses = 0;
                partial(reply.text ? '' : 'No words recognized. Please repeat the question.');
                if (reply.text) commit(reply.text);
            }).catch(e => { if (!closed) fail(e.message); }).finally(() => queued--);
        });
        node.port.onmessage = e => segment(e.data);
        source.connect(node).connect(ctx.destination);
        return stop;
    } catch (e) {
        stop();
        throw e;
    }
}

export function jpeg(canvas, source, width, height) {
    const scale = Math.min(1, 1500 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [.83, .62, .42]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (data.length < 850000) return data;
    }
    throw new Error('Image too large. Crop it and try again.');
}
