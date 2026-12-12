export function createSegmenter(emit) {
    let frames = [], speaking = 0, quiet = 0;
    return frame => {
        const rms = Math.sqrt(frame.reduce((sum, n) => sum + n*n, 0) / frame.length);
        frames.push(frame);
        if (rms > 240) { speaking++; quiet = 0; }
        else quiet++;
        if (!speaking) frames = frames.slice(-3);
        if (quiet >= 9 || frames.length >= 185) {
            if (speaking >= 3) {
                const pcm = new Int16Array(frames.length * frame.length);
                frames.forEach((part, i) => pcm.set(part, i * frame.length));
                emit(pcm.buffer);
            }
            frames = []; speaking = quiet = 0;
        }
    };
}

export function microphone(language, partial, commit, fail) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) throw new Error('Browser dictation unavailable. Try Chrome or type instead.');
    const rec = new Recognition();
    let pending = '', interim = '', timer, closed = false, restarts = 0;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = language;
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
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const r = event.results[i];
            if (r.isFinal) pending += ' ' + r[0].transcript;
            else interim += r[0].transcript;
        }
        partial((pending + ' ' + interim).trim());
        if (pending && !interim) timer = setTimeout(flush, 900);
    };
    rec.onerror = e => {
        if (!closed && e.error !== 'no-speech') fail('Microphone stopped (' + e.error + '). Check browser permissions or type instead.');
    };
    rec.onend = () => {
        if (closed) return;
        flush();
        if (++restarts > 3) return fail('Dictation paused. Start the microphone again to continue.');
        try { rec.start(); } catch { fail('Could not restart dictation.'); }
    };
    rec.start();
    return () => {
        closed = true;
        clearTimeout(timer);
        rec.abort();
        return (pending + ' ' + interim).trim();
    };
}

export async function tabAudio(socket, partial, commit, fail, signal) {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.AudioWorkletNode)
        throw new Error('Shared audio requires a supported desktop browser over HTTPS.');
    const ctx = new AudioContext({ sampleRate: 16000 });
    let stream, node, closed = false;
    const stop = () => {
        closed = true;
        stream?.getTracks().forEach(t => t.stop());
        node?.disconnect();
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
    };
    signal.addEventListener('abort', stop, {once:true});
    try {
        stream = await navigator.mediaDevices.getDisplayMedia({video:true, audio:true});
        if (signal.aborted) { stop(); return stop; }
        if (!stream.getAudioTracks().length) throw new Error('Select a browser tab and enable “Share tab audio”.');
        for (const track of stream.getTracks()) track.onended = () => { if (!closed) fail('Tab sharing ended.'); };
        await ctx.audioWorklet.addModule('/voice-frames.js');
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
                if (!socket.connected) throw new Error('Connection lost. Share your tab again after reconnecting.');
                partial('Transcribing tab audio…');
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
                partial('');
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
