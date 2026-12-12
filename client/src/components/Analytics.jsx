import {useState} from 'react';
import ReactMarkdown from 'react-markdown';
import {loadLocal, saveLocal, STORAGE_KEYS} from '../lib/storage';

export default function Analytics({turns,sessionButtons,navigate}) {
    const [mocks,update] = useState(()=>loadLocal(STORAGE_KEYS.mockHistory,[]).slice().reverse());
    const graded=mocks.filter(x=>Number.isFinite(x.score) && x.live);
    const mean=graded.length?(graded.reduce((sum,t)=>sum+t.score,0)/graded.length).toFixed(1)+'/10':'—';
    return <div className="shell review">
        <div className="row spread wrap"><h1>Session review</h1>{sessionButtons}</div>
        <div className="waypoints">
            {[[turns.length,'Copilot answers'],[turns.filter(t=>t.ctx?.grounded).length,'Answers with sources'],[mean,'Average AI mock score']].map(([value,label])=><div key={label} className="card p-5"><h2 className="section-title">{value}</h2><p className="small">{label}</p></div>)}
        </div>
        <h2 className="section-title">Conversation</h2>
        <p className="small mb-4">Last 80 answers in this tab. Export before reloading. Your download can contain personal information.</p>
        {turns.map(t=><details className="card" key={t.at}><summary>{t.question}</summary>
            <div className="small my-2">{new Date(t.at).toLocaleTimeString()} · {t.ctx?.provider||'Practice library'}</div>
            <ReactMarkdown>{t.answer}</ReactMarkdown>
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
