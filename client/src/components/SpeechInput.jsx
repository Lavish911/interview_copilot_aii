import {useState, useRef, useEffect, useCallback} from 'react';
import {Mic, AudioLines, Monitor, Paperclip, ArrowUp, X, Square} from 'lucide-react';
import {correctSpeech} from '../lib/dictation';
import {microphone, tabAudio, liveTab, supportsTabCaptions, jpeg} from '../lib/capture';

export default function SpeechInput({socket, connected, busy, ask, draft, setDraft, language, vocabulary, glossary}) {
    const [queued,setQueued]=useState([]);
    const [original,setOriginal]=useState(null);
    const lastSent=useRef(0);
    const liveAvailable = Boolean((window.SpeechRecognition || window.webkitSpeechRecognition) && supportsTabCaptions(navigator.userAgent));
    const [clips,setClips]=useState(!liveAvailable);
    const [mode, setMode] = useState('');
    const [partial, setPartial] = useState('');
    const [auto, setAuto] = useState(false);
    const [error, setError] = useState('');
    const [image, setImage] = useState('');
    const file = useRef(null), capture = useRef(null), latest = useRef();
    const change = useCallback(s => { latest.current.draft = s; setDraft(s); }, [setDraft]);
    latest.current = {auto, draft, ask, image, busy, vocabulary, glossary};

    useEffect(()=>{
        if (!queued.length || !auto || !connected || busy || draft || image || !mode) return;
        const timer=setTimeout(()=>{
            if (!capture.current || !latest.current.auto || latest.current.image || latest.current.draft) return;
            if (latest.current.ask(queued[0],null,'voice')) {
                lastSent.current=Date.now();
                setQueued(q=>q.slice(1));
            }
        },Math.max(0,lastSent.current+1600-Date.now()));
        return ()=>clearTimeout(timer);
    },[queued,auto,connected,busy,draft,image,mode]);

    const stop = useCallback((message = '') => {
        const current = capture.current;
        capture.current = null;
        const remainder = current?.closeMic?.();
        if (remainder) change((latest.current.draft + ' ' + correctSpeech(remainder,latest.current.vocabulary,latest.current.glossary)).trim());
        current?.abort();
        if (current) setAuto(false);
        setMode(''); setPartial(''); setError(message);
    }, [change]);
    useEffect(() => () => { const c = capture.current; capture.current = null; c?.closeMic?.(); c?.abort(); }, []);
    useEffect(() => { if (!connected) stop(); }, [connected, stop]);

    async function listen(kind) {
        if (mode) { stop(); return; }
        const c = new AbortController();
        capture.current = c;
        setMode(kind); setError('');
        const commit = text => {
            if (!text || c.signal.aborted) return;
            const current = latest.current;
            const corrected = correctSpeech(text,current.vocabulary,current.glossary);
            if (!corrected) return;
            if (current.auto && !current.image && !current.draft && corrected.length<=5000) {
                setQueued(q=>[...q,corrected]);
            } else {
                const question=(current.draft+' '+corrected).trim();
                setOriginal(corrected===text ? null : {before:(current.draft+' '+text).trim(),after:question});
                change(question);
            }
        };
        const fail = message => { if (!c.signal.aborted) stop(message); };
        try {
            const caption = raw => setPartial(correctSpeech(raw,latest.current.vocabulary,latest.current.glossary));
            if (kind === 'mic') {
                c.closeMic = microphone(language, caption, commit, fail);
            } else if (!clips) {
                c.closeMic=await liveTab(language,caption,commit,fail,c.signal);
            } else await tabAudio(socket, setPartial, commit, fail, c.signal);
        } catch (e) { fail(e.message); }
    }

    async function attach(blob) {
        if (!blob) return;
        setError('');
        if (blob.size > 10*1024*1024) return setError('Choose an image under 10 MB.');
        let bitmap;
        try {
            bitmap = await createImageBitmap(blob);
            setImage(jpeg(document.createElement('canvas'), bitmap, bitmap.width, bitmap.height));
        } catch { setError('Could not read the image. Try a smaller JPEG or PNG.'); }
        finally { bitmap?.close(); }
    }

    async function screenshot() {
        let stream;
        try {
            setError('');
            if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Use Attach to choose a screenshot on this device.');
            stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
            const video = document.createElement('video');
            video.muted = true;
            video.srcObject = stream;
            await video.play();
            setImage(jpeg(document.createElement('canvas'), video, video.videoWidth, video.videoHeight));
        } catch(e) { setError(e.name === 'NotAllowedError' ? 'Capture cancelled or blocked.' : e.message); }
        finally { stream?.getTracks().forEach(t=>t.stop()); }
    }

    function submit() {
        const text = draft.trim() || (image ? 'Walk me through the problem in this screenshot.' : '');
        if (ask(text, image, mode ? 'voice' : 'edited')) { lastSent.current=Date.now(); setOriginal(null); change(''); setImage(''); setError(''); }
    }
    return <div className="card composer">
        <div className="row spread"><h2>Question</h2>
            <label className="row small"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Auto-answer</label>
        </div>
        <div className="row wrap">
            <button className={'pill '+(mode==='mic'?'record':'')} onClick={()=>listen('mic')} disabled={mode==='tab'}>
                {mode==='mic'?<Square/>:<Mic/>}{mode==='mic'?'Stop mic':'Microphone'}
            </button>
            <button className={'pill '+(mode==='tab'?'record':'')} onClick={()=>listen('tab')} disabled={!connected || mode==='mic'}>
                {mode==='tab'?<Square/>:<AudioLines/>}{mode==='tab'?'Stop sharing':'Tab audio'}
            </button>
        </div>
        {liveAvailable && <label className="row small"><input type="checkbox" checked={clips} disabled={Boolean(mode)} onChange={e=>setClips(e.target.checked)}/> Use Gemini audio clips for tab sharing</label>}
        <p className="fine">Use with permission. {clips ? 'Your browser handles the mic. Tab audio goes to Gemini in short clips.' : 'Live captions use your browser’s speech service.'} Choose a tab and enable audio sharing.</p>
        {queued.length>0 && <div className="notice">
            <div className="row spread wrap"><strong>{queued.length} waiting</strong>
                <button className="link" onClick={()=>{change([draft,...queued].filter(Boolean).join(' '));setQueued([]);setAuto(false);}}>Edit instead</button>
                <button className="link" onClick={()=>setQueued([])}>Discard</button>
            </div>
            <p className="small">{queued[0]}</p>
        </div>}
        {mode && <div className="listening" role="status">{partial || (mode==='mic'?'Listening to microphone…':'Waiting for shared audio…')}</div>}
        <textarea rows={5} aria-label="Interview question" value={draft} maxLength={5000}
            onPaste={e=>{const p=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));if(p){e.preventDefault();attach(p);}}}
            onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}
            placeholder="Type a question, dictate it, or paste a screenshot…"/>
        {original && draft===original.after && <button className="link" onClick={()=>{change(original.before);setOriginal(null);}}>Undo voice corrections</button>}
        {image && <div className="row wrap"><img src={image} className="attachment" alt="Screenshot ready to send"/><button type="button" className="pill" onClick={()=>setImage('')}><X/> Remove</button></div>}
        <input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{attach(e.target.files[0]);e.target.value='';}}/>
        <div className="row wrap">
            <button className="pill" onClick={()=>file.current.click()}><Paperclip/> Attach</button>
            <button className="pill" onClick={screenshot}><Monitor/> Capture</button>
            <button className="pill main ml-auto" disabled={busy||!connected||(!draft.trim()&&!image)||draft.length>5000} onClick={submit}>{busy?'Thinking…':'Answer'} <ArrowUp/></button>
        </div>
        {draft.length>5000 && <p role="alert">Trim the question to 5,000 characters.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="fine">Enter to send · Shift + Enter for a new line. Images are sent only when you press Answer.</div>
    </div>;
}
