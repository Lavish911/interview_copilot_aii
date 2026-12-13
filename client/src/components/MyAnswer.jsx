import {useRef,useState,useEffect} from 'react';
import {Mic,Square} from 'lucide-react';
import {dictateAudio} from '../lib/capture';
import {correctSpeech} from '../lib/dictation';

export default function MyAnswer({socket,turn,source,language,vocabulary,glossary,onReply,onListening,connected}) {
    const [partial,setPartial]=useState('');
    const [error,setError]=useState('');
    const [recording,setRecording]=useState(false);
    const capture=useRef(null);
    const append=useRef(null);
    append.current=raw=>{
        const text=correctSpeech(raw,vocabulary,glossary);
        if(text) onReply(turn.at,text,true);
    };
    useEffect(()=>{
        const finish=()=>{
            const tail=capture.current?.();
            capture.current=null;
            if(tail) append.current(tail);
            onListening(false);
        };
        if (!connected) {finish();setRecording(false);setPartial('');}
        return finish;
    },[connected,onListening]);
    const blocked=source==='mic'||source==='tab';
    function stop(message=''){
        const tail=capture.current?.();
        if(tail) append.current(tail);
        capture.current=null;
        setPartial('');setRecording(false);onListening(false);setError(message);
    }
    function toggle(){
        if(recording) return stop();
        try{
            setError('');
            capture.current=dictateAudio(socket,language,setPartial,t=>append.current(t),stop);
            setRecording(true);onListening(true);
        } catch(e){stop(e.message);}
    }
    return <section className="card my-answer">
        <div className="row spread wrap">
            <h2>My answer</h2>
            <button className={'pill '+(recording?'record':'')} disabled={blocked||!connected} onClick={toggle}>
                {recording?<Square/>:<Mic/>}{recording?'Stop dictation':'Dictate my answer'}
            </button>
        </div>
        <p className="fine">{blocked?'Stop live question captions to dictate here, or type while listening.':'Use your microphone for your reply. Auto-answer waits during dictation.'} {window.copilotDesktop?'Gemini transcribes speech clips. Wait for your words to appear before stopping.':'Replies stay in this tab until you request feedback.'}</p>
        {recording && <p className="listening" role="status">{partial || 'Listening to your reply…'}</p>}
        {error && <p role="alert">{error}</p>}
        <textarea aria-label="My answer" rows={3} placeholder="How would you say it? Type or dictate your version." value={turn.reply||''} onChange={e=>onReply(turn.at,e.target.value,false)} />
        <p className="fine">Review includes your reply automatically. Only the first 1,500 characters go into an AI debrief.</p>
    </section>;
}
