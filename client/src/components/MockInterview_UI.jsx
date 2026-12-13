import {correctSpeech} from '../lib/dictation';
import {dictateAudio} from '../lib/capture';
import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { loadLocal, saveLocal, STORAGE_KEYS } from '../lib/storage';
import { toast } from './Toaster';

const MockInterviewUI = ({ socket, onExit, seed, connected, language, vocabulary, glossary }) => {
    const [question, setQuestion] = useState(seed||"");
    const [answer, setAnswer] = useState("");
    const [feedback, setFeedback] = useState(null);
    const [loading, setLoading] = useState(false);
    const [questionCount, setQuestionCount] = useState(seed?1:0);
    const [elapsed, setElapsed] = useState(0);
    const [, setHistory] = useState(() => loadLocal(STORAGE_KEYS.mockHistory, []));
    const questionStartRef = useRef(seed?Date.now():null);
    const spelling=useRef();
    spelling.current = raw=>correctSpeech(raw,vocabulary,glossary);
    const recorder = useRef(null);
    const [listening, setListening]=useState(false);
    const [partial, setPartial]=useState('');
    const [saveHistory, setSaveHistory]=useState(false);
    const saveRef = useRef(false);
    function stop() {
        const tail = recorder.current?.();
        if (tail) setAnswer(prev=>(prev+' '+spelling.current(tail)).trim().slice(0,5000));
        recorder.current=null; setListening(false); setPartial('');
    }
    function dictate() {
        if (listening) return stop();
        window.speechSynthesis?.cancel();
        try {
            recorder.current=dictateAudio(socket,language||'en-US', raw=>setPartial(spelling.current(raw)),
                text=>setAnswer(prev=>(prev+' '+spelling.current(text)).trim().slice(0,5000)),
                error=>{stop();toast(error,'error');});
            setListening(true);
        } catch(e) { toast(e.message,'error'); }
    }
    useEffect(()=>()=>{
        recorder.current?.();
    },[]);
    useEffect(()=>{
        if(!loading) return;
        const timer=setTimeout(()=>{setLoading(false);toast('Request timed out. Try again.', 'error');},45000);
        return ()=>clearTimeout(timer);
    },[loading]);
    useEffect(()=>{ if(!connected) {setLoading(false);stop();} },[connected]);
    const questionRef = useRef("");
    const answerRef = useRef("");

    useEffect(() => { questionRef.current = question; }, [question]);
    useEffect(() => { answerRef.current = answer; }, [answer]);

    useEffect(() => {
        const id = setInterval(() => {
            if (questionStartRef.current && !feedback) {
                setElapsed(Math.floor((Date.now() - questionStartRef.current) / 1000));
            }
        }, 1000);
        return () => clearInterval(id);
    }, [feedback]);

    const speakText = (text) => {
        if (!('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const synth = window.speechSynthesis;
        const pick = () => {
            const voices = synth.getVoices();
            const preferred = voices.find(v => v.name.includes('Google US English')) || voices[0];
            const u = new SpeechSynthesisUtterance(text);
            if (preferred) u.voice = preferred;
            u.rate = 1.0;
            synth.speak(u);
        };
        if (synth.getVoices().length === 0) {
            synth.onvoiceschanged = () => { pick(); synth.onvoiceschanged = null; };
        } else {
            pick();
        }
    };

    useEffect(() => {
        const onMockQuestion = (q) => {
            if (q.startsWith('⏳')) { setLoading(false); return; }
            questionRef.current = q;
            setQuestion(q);
            setFeedback(null);
            setAnswer("");
            setLoading(false);
            setQuestionCount(c => c + 1);
            questionStartRef.current = Date.now();
            setElapsed(0);
            speakText(q);
        };

        const onMockFeedback = (data) => {
            const fb = data || { score: 0, feedback: "Error", betterAnswer: "N/A" };
            if (!('providerTier' in fb) && fb.score===0) {setLoading(false);toast(fb.feedback,'error');return;}
            setFeedback(fb);
            setLoading(false);
            const seconds = questionStartRef.current ? Math.round((Date.now() - questionStartRef.current) / 1000) : 0;
            const entry = {
                question: questionRef.current,
                answer: answerRef.current,
                score: fb.score, live: fb.providerTier==='gemini_live',
                feedback: fb.feedback,
                at: Date.now(),
                seconds
            };
            if (saveRef.current) setHistory(prev => {
                const next = [...prev, entry].slice(-50);
                saveLocal(STORAGE_KEYS.mockHistory, next);
                return next;
            });
            if (fb.score) speakText(`I give that a ${fb.score} out of 10.`);
        };

        socket.on('mockQuestion', onMockQuestion);
        socket.on('mockFeedback', onMockFeedback);

        return () => {
            socket.off('mockQuestion', onMockQuestion);
            socket.off('mockFeedback', onMockFeedback);
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        };
    }, [socket]);

    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    return (
        <div className="p-6 md:p-8 max-w-[860px] mx-auto w-full">
            <div className="cluely-hero p-6 flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <div className="text-[11px] tracking-wide uppercase" style={{ color: 'var(--text-faint)' }}>Mock Interview</div>
                    <h2 className="text-xl font-semibold tracking-tight mt-1">Practice like it's real</h2>
                    <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{questionCount ? `Question #${questionCount}` : 'Not started'}</div>
                </div>
                <button onClick={onExit} className="px-3 py-2 rounded-lg border text-xs font-medium" style={{ borderColor: 'var(--border)' }}>Exit</button>
            </div>

            <label className="row small mb-3"><input type="checkbox" checked={saveHistory} onChange={e=>{saveRef.current=e.target.checked;setSaveHistory(e.target.checked);}}/> Save my mock answers and feedback in this browser for Review</label>
            {!connected && <div className="notice">Waiting for the interview server…</div>}
            {!question ? (
                <div className="card p-8 text-center">
                    <h3 className="text-[15px] font-semibold">Ready?</h3>
                    <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>Practice one question at a time. Add your résumé for personalized prompts. AI feedback includes an example answer when available.</p>
                    <button
                        onClick={() => { setLoading(true); socket.emit('startMockInterview'); }}
                        disabled={loading||!connected}
                        className="mt-5 px-6 py-2.5 rounded-lg bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-[13px] font-medium disabled:opacity-50"
                    >
                        {loading ? 'Getting question…' : 'Start Interview'}
                    </button>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="card p-5">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] tracking-wide uppercase" style={{ color: 'var(--text-faint)' }}>Interviewer asks</span>
                            <span className="text-xs font-mono px-2 py-1 rounded-full border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>{fmt(elapsed)}</span>
                        </div>
                        <h3 className="text-[15px] font-medium leading-relaxed">{question}</h3>
                    </div>

                    <div className="card p-4">
                        
                        <textarea maxLength={5000} readOnly={!!feedback || loading}
                            value={answer}
                            onChange={(e) => setAnswer(e.target.value)}
                            placeholder="Use STAR: Situation, Task, Action, Result."
                            className="w-full h-32 rounded-lg border p-3 text-[13px] leading-relaxed resize-none"
                            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                        {!feedback && <div className="row wrap mt-2"><button className="pill" disabled={loading||!connected} onClick={dictate}>{listening?'Stop dictation':'Dictate answer'}</button>
                            <button className="link" disabled={listening} onClick={()=>speakText(question)}>Read question aloud</button>
                            {partial && <p className="small">{partial}</p>}</div>}
                        {!feedback && (
                            <button
                                onClick={() => { setLoading(true); socket.emit('submitMockAnswer', { question, answer }); }}
                                disabled={loading || !answer.trim() || !connected || listening}
                                className="mt-3 w-full py-2.5 rounded-lg bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-[13px] font-medium disabled:opacity-50"
                            >
                                {loading ? 'Scoring…' : 'Submit answer'}
                            </button>
                        )}
                    </div>

                    {feedback && (
                        <div className="card p-5">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-[13px] font-semibold">Feedback</span>
                                <span className="w-9 h-9 rounded-full bg-[#0A0A0A] dark:bg-white text-white dark:text-black flex items-center justify-center text-sm font-semibold">{feedback.score??'—'}</span>
                            </div>
                            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text)' }}>{feedback.feedback}</p>
                            {feedback.betterAnswer && <div className="mt-3 rounded-lg border p-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                                <div className="text-[11px] tracking-wide uppercase mb-1" style={{ color: 'var(--text-faint)' }}>Sample answer</div>
                                <div className="prose prose-sm max-w-none text-[13px]" style={{ color: 'var(--text)' }}>
                                    <ReactMarkdown>{feedback.betterAnswer}</ReactMarkdown>
                                </div>
                            </div>
                            }
                            <div className="mt-3 flex flex-wrap gap-2">
                                <button className="pill" onClick={()=>{setFeedback(null);questionStartRef.current=Date.now();}}>Retry</button>
                                <button
                                    disabled={!feedback.betterAnswer} onClick={() => { navigator.clipboard.writeText(feedback.betterAnswer || ''); toast('Copied', 'success'); }}
                                    className="px-4 py-2 rounded-lg border text-[13px] font-medium"
                                    style={{ borderColor: 'var(--border)' }}
                                >
                                    Copy
                                </button>
                                <button
                                    disabled={!connected||loading} onClick={() => { setLoading(true); socket.emit('startMockInterview',{previous: question+' '+answer}); }}
                                    className="flex-1 py-2 rounded-lg bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-[13px] font-medium"
                                >
                                    Ask follow-up
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default MockInterviewUI;
