import WebSources from './WebSources';
import {useState,useEffect,useRef} from 'react';
import ReactMarkdown from 'react-markdown';
import {loadLocal, saveLocal, STORAGE_KEYS} from '../lib/storage';

function SessionDebrief({turns,socket,connected,debrief,setDebrief,busy}) {
    const [pending,setPending]=useState(false);
    const [error,setError]=useState('');
    const request=useRef(null);
    const replies=turns.filter(t=>t.reply?.trim());
    const selected=(replies.length?replies:turns).slice(0,8);
    useEffect(()=>{
        setPending(false); setError('');
        return ()=>{request.current=null;};
    },[turns]);
    async function review(){
        const id=Symbol('debrief');
        request.current=id;
        setPending(true);setError('');
        try{
            const result=await socket.timeout(30000).emitWithAck('practice:debrief',selected.map(t=>({
                question:t.question.slice(0,550),reply:(t.reply||'').trim().slice(0,1500)
            })));
            if(id!==request.current) return;
            if(result?.report) setDebrief(result.report);
            else setError(result?.error||'Could not prepare feedback. Try again.');
        }catch{
            if(id===request.current) setError('Feedback timed out. Your answers are still here.');
        }finally{if(id===request.current) setPending(false);}
    }
    return <section className="card debrief">
        <div className="row spread wrap">
            <div><div className="eyebrow">{replies.length?'Your practice':'Next practice'}</div>
                <h2>{replies.length?'Session debrief':'Practice plan'}</h2></div>
            <button className="pill main" disabled={pending||!connected||busy} onClick={review}>
                {pending?'Reviewing…':debrief?'Refresh':replies.length?'Get feedback':'Build plan'}</button>
        </div>
        <p className="small">{replies.length?
            'Feedback uses your latest '+selected.length+' '+(selected.length===1?'reply':'replies')+' and the matching questions.':
            'Add your own answer under a question for personal feedback. You can also build a plan from your latest '+selected.length+' '+(selected.length===1?'question.':'questions.')}
            {' '}Only that text goes to Gemini when you click. Copilot suggestions stay out.</p>
        {!connected && <p className="small">Reconnect to request feedback.</p>}
        {error && <p role="alert">{error}</p>}
        {debrief && <div aria-live="polite" className="debrief-grid">
            {[[replies.length?'What stood out':'Topic',debrief.takeaway],['Focus on',debrief.focus],['Try this',debrief.exercise]].map(([label,text])=>
                <div key={label}><h3>{label}</h3><p>{text}</p></div>)}
        </div>}
    </section>;
}

export default function Analytics({turns,sessionButtons,navigate,socket,connected,debrief,setDebrief,saveReply,busy}) {
    const [mocks,update] = useState(()=>loadLocal(STORAGE_KEYS.mockHistory,[]).slice().reverse());
    const graded=mocks.filter(x=>Number.isFinite(x.score) && x.live);
    const mean=graded.length?(graded.reduce((sum,t)=>sum+t.score,0)/graded.length).toFixed(1)+'/10':'—';
    return <div className="shell review">
        <div className="row spread wrap"><h1>Session review</h1>{sessionButtons}</div>
        <div className="waypoints">
            {[[turns.length,'Copilot answers'],[turns.filter(t=>t.ctx?.grounded).length,'Answers with sources'],[mean,'Average AI mock score']].map(([value,label])=><div key={label} className="card p-5"><h2 className="section-title">{value}</h2><p className="small">{label}</p></div>)}
        </div>
        {turns.length>0 && <SessionDebrief {...{turns,socket,connected,debrief,setDebrief,busy}}/>}
        <h2 className="section-title">Conversation</h2>
        <p className="small mb-4">Last 80 answers in this tab. Export before reloading. Your download can contain personal information.</p>
        {turns.map(t=><details className="card" key={t.at}><summary>{t.question}{t.reply?.trim() && <span className="reply-mark">Answered</span>}</summary>
            <div className="small my-2">{new Date(t.at).toLocaleTimeString()} · {t.ctx?.provider||'Practice library'}</div>
            <label className="review-reply"><span className="eyebrow">My answer</span>
                <textarea rows={3} value={t.reply||''} placeholder="Add your own reply for feedback" onChange={e=>saveReply(t.at,e.target.value,false)}/>
            </label>
            <p className="eyebrow mt-4 mb-2">Copilot suggestion</p>
            <ReactMarkdown skipHtml components={{img:()=>null}}>{t.answer}</ReactMarkdown>
            <WebSources context={t.ctx}/>
            {t.ctx?.sources?.map(s=><p key={s.chunkId} className="small mt-2">{s.filename} · {s.excerpt}</p>)}
            <button className="pill mt-4" onClick={()=>navigate('mock',t.question)}>Practice this question</button>
        </details>)}
        {!turns.length && <button className="pill" onClick={()=>navigate('copilot')}>Ask your first question</button>}
        <div className="row spread wrap mt-8 mb-3"><h2 className="section-title">Mock interviews</h2>
            {mocks.length>0 && <button className="link" onClick={()=>{if(window.confirm('Delete mock history in this browser?')){saveLocal(STORAGE_KEYS.mockHistory,[]);update([]);}}}>Clear mock history</button>}
        </div>
        {!mocks.length && <button className="pill" onClick={()=>navigate('mock')}>Start a mock interview</button>}
        {mocks.map((m,i)=><details className="card" key={i}><summary>{m.question}</summary>
            <div className="small my-3">{new Date(m.at).toLocaleDateString()} · {m.seconds}s · {m.live?m.score+'/10':'Unscored'}</div>
            <p>{m.answer}</p><p className="my-3"><strong>Feedback</strong> {m.feedback}</p>
            <button className="pill" onClick={()=>navigate('mock',m.question)}>Try again</button>
        </details>)}
    </div>;
}
