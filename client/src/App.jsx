import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, lazy, Suspense } from 'react';
import io from 'socket.io-client';
import {Home, Mic, Braces, FileText, BookOpen, Settings, Headphones, Sun, Moon, AudioLines, Download, FileStack, Trash2} from 'lucide-react';

import DesktopBar from './components/DesktopBar';
import Dashboard from './components/Dashboard';
const MockInterviewUI = lazy(() => import('./components/MockInterview_UI'));
const ResumeAnalyzer = lazy(() => import('./components/ResumeAnalyzer'));
const CodeEditor = lazy(() => import('./components/CodeEditor'));
import MyAnswer from './components/MyAnswer';
import Analytics from './components/Analytics';
import ToneSettings from './components/ToneSettings';
import SpeechInput from './components/SpeechInput';
import SuggestionPanel from './components/SuggestionPanel';
import StealthOverlay from './components/StealthOverlay';
import ResumeUploader from './components/ResumeUploader';
import Toaster, {toast} from './components/Toaster';
import { useTheme } from './hooks/useTheme';
import { loadLocal, saveLocal, STORAGE_KEYS } from './lib/storage';

// Resolve backend URL across Vercel (Render backend), Vite dev (port 5173 -> 3000), and unified same-origin (AI Studio / Render full-stack)
function resolveBackendUrl() {
    if (window.copilotDesktop) return 'https://interview-copilot-aii.onrender.com';
    if (import.meta.env.VITE_SOCKET_URL) {
        return import.meta.env.VITE_SOCKET_URL.replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined') {
        const { hostname, port, origin } = window.location;
        if (hostname.endsWith('.vercel.app')) {
            return 'https://interview-copilot-aii.onrender.com';
        }
        if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '5173') {
            return 'http://localhost:3000';
        }
        return origin;
    }
    return 'http://localhost:3000';
}

const BACKEND_URL = resolveBackendUrl();
const SOCKET_URL = BACKEND_URL;
const API_BASE_URL = (typeof window !== 'undefined' && BACKEND_URL === window.location.origin) ? '' : BACKEND_URL;
const socket = io(SOCKET_URL);


const NAV = [
    ['dashboard','Home',Home], ['copilot','Copilot',Mic], ['mock','Mock',Headphones],
    ['code','Code',Braces], ['resume','Résumé',FileText], ['analytics','Review',BookOpen],
];
const defaults = { role:'Software Engineer', company:'General Tech', language:'English (US)', tone:'Conversational', detailLevel:'Concise' };
const languages = {'English (US)':'en-US','English (India)':'en-IN','Hindi':'hi-IN','French':'fr-FR','Spanish':'es-ES','German':'de-DE','Portuguese':'pt-BR','Japanese':'ja-JP'};
const settings = () => ({...defaults, ...loadLocal(STORAGE_KEYS.settings,{})});

export default function App() {
    const [tab, setTab] = useState('dashboard');
    const [theme, setTheme] = useTheme();
    const [modal,setModal] = useState('');
    const [prefs,setPrefs] = useState(settings);
    const [webMode,setWebMode]=useState('auto');
    const [needsCompany,requireCompany]=useState(false);
    const [companyDraft,editCompany]=useState('');
    const [connected,setConnected] = useState(socket.connected);
    const desktop = window.copilotDesktop;
    const [windowState,setWindowState] = useState({});
    useEffect(()=>{
        if (!desktop) return;
        const unsubscribe=desktop.onChange(setWindowState);
        desktop.status().then(setWindowState);
        const stop=desktop.onStop(()=>window.speechSynthesis?.cancel());
        return ()=>{unsubscribe();stop();};
    },[desktop]);
    useEffect(()=>{desktop?.ready(connected);},[desktop,connected]);
    const [provider,setProvider] = useState(null);
    const [docs,setDocs] = useState([]);
    const [vocabulary,setVocabulary]=useState([]);
    useEffect(()=>{
        let active=true;
        setVocabulary([]);
        if (connected && docs.some(d=>d.docType==='resume')) socket.timeout(5000).emitWithAck('speech:terms')
            .then(words=>{if(active && Array.isArray(words)) setVocabulary(words);}).catch(()=>{});
        return ()=>{active=false;};
    },[connected,docs]);
    const [draft,setDraft] = useState('');
    const [active,setActive] = useState(null);
    const [turns,setTurns] = useState([]);
    const [source,setSource]=useState('');
    const [replyListening,setReplyListening]=useState(false);
    const [debrief,setDebrief]=useState(null);
    const [captureKey,resetCapture]=useState(0);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState('');
    const [isStealth,setIsStealth] = useState(false);
    const [pipWindow,setPipWindow] = useState(null);
    const pending = useRef(null);
    const content = useRef(null);
    const controls = useRef(null);
    const latest = useRef(null);
    const turnId = active?.at;
    useLayoutEffect(()=>{
        if(tab!=='copilot') return;
        if(error || needsCompany) {
            content.current?.scrollTo(0,0);
            return;
        }
        if(!turnId) return;
        // The desktop compact flag can arrive after the width breakpoint changes.
        // Re-align after either layout change, but never on each streamed chunk.
        const narrow = window.matchMedia('(max-width: 920px)');
        function revealTurn() {
            latest.current?.scrollIntoView({block:'start',behavior:'instant'});
        }
        revealTurn();
        narrow.addEventListener('change',revealTurn);
        return ()=>narrow.removeEventListener('change',revealTurn);
    },[tab,turnId,error,needsCompany,windowState.compact]);
    const [mockSeed,setMockSeed] = useState('');
    const openStealthPip = useCallback(async () => {
        if ('documentPictureInPicture' in window) {
            try {
                const pip = await window.documentPictureInPicture.requestWindow({ width: 360, height: 520 });
                [...document.head.querySelectorAll('style, link[rel="stylesheet"]')].forEach(el =>
                    pip.document.head.appendChild(el.cloneNode(true))
                );
                pip.document.body.style.margin = "0";
                pip.document.body.style.height = "100vh";
                pip.document.body.style.backgroundColor = "#0A0A0A";
                const rootDiv = pip.document.createElement('div');
                rootDiv.id = 'pip-root';
                rootDiv.style.height = "100%";
                pip.document.body.appendChild(rootDiv);
                pip.addEventListener('pagehide', () => {
                    setIsStealth(false);
                    setPipWindow(null);
                });
                setPipWindow(pip);
                setIsStealth(true);
            } catch (err) {
                console.error("PiP failed", err);
                setIsStealth(true);
            }
        } else {
            setIsStealth(true);
        }
    }, []);


    function navigate(next, question='') {
        if(next==='mock') setMockSeed(question);
        if(next==='copilot' && question) setDraft(question);
        setTab(next);
        content.current?.scrollTo(0,0);
    }
    useEffect(()=>{
        function finish() {
            clearTimeout(pending.current?.timer);
            pending.current = null;
            setBusy(false);
        }
        function fail(message) {
            if (!pending.current) return;
            const question = pending.current.question;
            setDraft(prev=>prev || question);
            setError(message);
            finish();
        }
        const listeners = {
            connect() {
                setConnected(true);
                socket.emit('requestSessionState');
                socket.emit('updateSettings',{...settings(),glossary:undefined});
            },
            disconnect() {
                fail('Connection lost. Review your question and retry after reconnecting.');
                setDocs([]); setConnected(false); setProvider(null);
            },
            connect_error() { setConnected(false); },
            providerStatus: setProvider,
            'rag:documentsList': setDocs,
            'rag:contextUsed'(ctx) { if (pending.current) pending.current.ctx=ctx; },
            answerChunk({chunk,isFirst}) {
                if(pending.current) setActive(prev=>({...prev,answer:(isFirst?'':prev?.answer||'')+chunk}));
            },
            answer(answer) {
                if(!pending.current) return;
                if (!answer?.trim()) return fail('Empty response. Please retry.');
                const {question,ctx,at} = pending.current;
                setDebrief(null);
                const turn={question,answer,ctx,at};
                setActive(turn);
                setTurns(prev=>[turn,...prev].slice(0,80));
                finish();
            },
            searchingWeb(){ if(pending.current) setActive(t=>({...t,searching:true})); },
            companyRequired(){
                if(!pending.current) return;
                const question=pending.current.question;
                setDraft(prev=>prev || question);
                requireCompany(true);setActive(null);finish();
            },
            questionError(message){setActive(null);fail(message);},
            rateLimited(info) {
                if(info.operation==='question' || (!info.operation && pending.current && /question/i.test(info.message))) fail(info.message);
                else toast(info.message,'error');
            }
        };
        for(const [event,handler] of Object.entries(listeners)) socket.on(event,handler);
        if(socket.connected) listeners.connect();
        return ()=>{
            clearTimeout(pending.current?.timer);
            for(const [event,handler] of Object.entries(listeners)) socket.off(event,handler);
        };
    },[]);

    function saveReply(at,text,append=false){
        setTurns(list=>list.map(t=>t.at===at?{...t,reply:append?((t.reply||'')+' '+text).trim():text}:t));
        setDebrief(null);
    }

    function ask(text, image, inputMode='edited') {
        const question=text.trim();
        if(replyListening || !socket.connected || pending.current || !question || question.length>5000) return false;
        const at=Date.now();
        const timer=setTimeout(()=>{
            if (pending.current?.at!==at) return;
            setDraft(prev=>prev||question);
            pending.current=null;
            setBusy(false);
            setError('No response. Reconnect and try again. Documents may need to be added again.');
            socket.disconnect().connect();
        },49000);
        pending.current={question,at,timer};
        requireCompany(false);setBusy(true); setError(''); setActive({question,at,answer:''});
        socket.emit('question',{transcript:question,image:image||null,inputMode,webMode});
        return true;
    }

    function useCompany(e){
        e.preventDefault();
        const company=companyDraft.trim();
        if(!company || !connected || busy) return;
        const updated={...prefs,company};
        saveLocal(STORAGE_KEYS.settings,updated);
        setPrefs(updated);
        socket.emit('updateSettings',{company});
        requireCompany(false);
        if(ask(draft)) setDraft('');
    }

    function clear() {
        if(pending.current || !window.confirm('Clear the conversation and follow-up context? Indexed documents stay available.')) return;
        requireCompany(false);editCompany('');resetCapture(k=>k+1);setDebrief(null);
        setActive(null); setDraft(''); setTurns([]); setError('');
        if(socket.connected) socket.emit('clearConversation');
    }

    function download() {
        const txt=turns.slice().reverse().map(t=>[
            new Date(t.at).toLocaleString(), 'Question · '+t.question,'Copilot suggestion · '+t.answer,
            ...(t.reply?['My answer · '+t.reply]:[]),
            ...(t.ctx?.webSources||[]).map(s=>'Web · '+s.title+' '+s.url),
            ...(t.ctx?.sources||[]).map(s=>'Source · '+s.filename+(s.pageNumber?' p. '+s.pageNumber:''))
        ].join('\n\n')).join('\n\n---\n\n') + (debrief?'\n\nSession debrief\n'+[debrief.takeaway,debrief.focus,debrief.exercise].join('\n\n'):'');
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([txt],{type:'text/plain'}));
        link.download='interview-'+new Date().toISOString().slice(0,10)+'.txt';
        link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }

    const closeSettings=()=>{setModal('');setPrefs(settings());};
    const openDocs=()=>setModal('docs');
    const setup=()=>setModal('setup');
    const engine=!connected?'Reconnecting…':!provider?'Checking AI…':provider.liveVerified?.gemini?'Gemini ready':provider.liveVerified?.openai?'OpenAI ready':provider.isOnline?'AI configured':'Practice library';
    const sessionButtons=<div className="row wrap">
        <button className="pill" onClick={download} disabled={!turns.length}><Download/> Export</button>
        <button className="pill" disabled={busy||(!turns.length&&!draft&&!active)} onClick={clear}><Trash2/> Clear</button>
    </div>;
    const closeFloat=()=>{pipWindow?.close();setIsStealth(false);setPipWindow(null);};

    return <div className={'studio'+(windowState.compact?' compact':'')}>
        <Toaster/>
        {modal==='setup' && <ToneSettings socket={socket} languages={Object.keys(languages)} onClose={closeSettings}/>}
        {modal==='docs' && <ResumeUploader socket={socket} documents={docs} apiBaseUrl={API_BASE_URL} onClose={()=>setModal('')}/>}
        {isStealth && <StealthOverlay turnId={turnId} suggestions={active?.answer||''} lastTranscript={active?.question||''} ragContext={active?.ctx}
            pipWindow={pipWindow} onClear={clear} onClose={closeFloat}/>}
        <aside className="rail">
            <button className="brand" onClick={()=>navigate('dashboard')}><span><AudioLines/></span>Interview Copilot</button>
            <nav aria-label="Workspace">{NAV.map(([key,label,Icon])=>
                <button key={key} aria-current={tab===key?'page':undefined} onClick={()=>navigate(key)}><Icon/>{label}</button>)}</nav>
            <div className="rail-note"><span className="eyebrow">Current profile</span><strong>{prefs.role}</strong>
                <span>{prefs.company==='General Tech'?'Set company':prefs.company} · {prefs.language}</span><button onClick={setup}>Edit profile ↗</button></div>
        </aside>
        <div className="workspace">
            {desktop && <DesktopBar state={windowState}/>}
            <header className="topbar">
                <div className="row"><AudioLines className="mobile-mark"/><span className={'led '+(connected&&provider?.isOnline?'ok':'')}/>{engine}</div>
                <div className="row">
                    <button className="pill" onClick={openDocs}><FileStack/> Docs{docs.length?' · '+docs.length:''}</button>
                    <button className="pill" onClick={setup} aria-label="Interview settings"><Settings/><span className="desktop-label">Settings</span></button>
                    <button className="pill" aria-label="Toggle theme" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun/>:<Moon/>}</button>
                </div>
            </header>
            <main ref={content}>
                <Suspense fallback={<div className="shell">Opening workspace…</div>}>
                    {tab==='dashboard' && <Dashboard {...{navigate,setup,prefs,openDocs,docs,turns}}/>}
                    {tab==='copilot' && <div className="shell">
                        <div className="row spread wrap mb-5"><div><div className="eyebrow">Live session</div><h1>Copilot</h1></div>{sessionButtons}</div>
                        {!connected && <div className="notice">Waiting for the server. Keep your draft here. Add your documents again after a reconnection.</div>}
                        {error && <div role="alert" className="notice">{error}</div>}
                        <div className="live-grid">
                            <div className="stack" ref={controls}>
                                {active && <button className="link turn-jump" onClick={()=>latest.current?.scrollIntoView({block:'start'})}>Latest answer ↓</button>}
                                <button onClick={setup} className="row spread card profile-link"><span>{prefs.role} · {prefs.company==='General Tech'?'Set company':prefs.company}</span><Settings/></button>
                                {needsCompany && <form className="card composer" onSubmit={useCompany}>
                                    <h2>Which company?</h2>
                                    <label className="small">Company name
                                        <input className="company-input" required maxLength={120} value={companyDraft} placeholder="e.g. Infosys" onChange={e=>editCompany(e.target.value)}/>
                                    </label>
                                    <p className="fine">Save the company on this device and search for the question below.</p>
                                    <div className="row wrap"><button className="pill main" disabled={busy||!connected||!draft.trim()||!companyDraft.trim()}>Save and answer</button>
                                    <button className="link" type="button" onClick={()=>requireCompany(false)}>Cancel</button></div>
                                </form>}
                                <SpeechInput webMode={webMode} setWebMode={setWebMode} key={captureKey} onSource={setSource} replyListening={replyListening} {...{socket,connected,ask,busy,draft,setDraft,vocabulary}} glossary={prefs.glossary} language={languages[prefs.language]||'en-US'}/>
                            </div>
                            <div className="stack min-w-0">
                                {active && <div key={'question-'+turnId} ref={latest} className="asked">
                                    <div className="turn-question">{active.question}</div>
                                    <button className="link turn-jump" onClick={()=>controls.current?.scrollIntoView({block:'start'})}>Controls ↑</button>
                                </div>}
                                <SuggestionPanel key={'suggestion-'+turnId} suggestions={active?.answer||''} loading={busy} searching={active?.searching}
                                    onPopOut={desktop?desktop.compact:isStealth?closeFloat:openStealthPip} ragContext={active?.ctx} documentsCount={docs.length} onManageDocs={openDocs}/>
                                {active?.answer && !busy && <div className="row wrap">
                                    {['Give a concrete example','Make that shorter','Go deeper','Ask me a follow-up'].map(q=>
                                        <button key={q} className="pill" disabled={!connected||replyListening} onClick={()=>ask(q)}>{q}</button>)}
                                </div>}
                                {!busy && turns[0]?.at===active?.at && active && <MyAnswer key={'reply-'+turnId} turn={turns[0]} {...{socket,connected,source,vocabulary}}
                                    language={languages[prefs.language]||'en-US'} glossary={prefs.glossary} onReply={saveReply} onListening={setReplyListening}/>}
                            </div>
                        </div>
                        {turns.length>0 && <button className="pill mt-5" onClick={()=>navigate('analytics')}>Review conversation · {turns.length}</button>}
                    </div>}
                    {tab==='mock' && <MockInterviewUI socket={socket} seed={mockSeed} connected={connected} glossary={prefs.glossary} vocabulary={vocabulary} language={languages[prefs.language]} onExit={()=>navigate('dashboard')}/>}
                    {tab==='code' && <div className="shell"><CodeEditor onReview={code=>navigate('copilot','Review this JavaScript solution. Explain complexity, edge cases and a test to add.\n'+code)}/></div>}
                    {tab==='resume' && <ResumeAnalyzer socket={socket} apiBaseUrl={API_BASE_URL} onExit={()=>navigate('dashboard')}/>}
                    {tab==='analytics' && <Analytics {...{turns,sessionButtons,navigate,socket,connected,debrief,setDebrief,saveReply,busy}}/>}
                </Suspense>
            </main>
        </div>
    </div>;
}
