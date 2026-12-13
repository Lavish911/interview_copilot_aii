import {useState} from 'react';
import {Download, ArrowUpRight, ArrowRight, Mic, FileText, SlidersHorizontal, Plus, Headphones, Braces, Search} from 'lucide-react';

const bank = [
    ['Behavioral','Tell me about a decision you made with incomplete information.'],
    ['Backend','How would you prevent a retried API request from creating two invoices?'],
    ['AI & ML','How would you measure whether a retrieval system finds useful evidence?'],
    ['Frontend','How would you diagnose a React page that slows down as you type?'],
    ['System design','Design an appointment service that prevents double booking.'],
    ['Behavioral','Walk me through a project failure and the change you made afterward.'],
    ['Backend','When would you choose optimistic locking over a database lock?'],
    ['AI & ML','Why might a model with high accuracy fail on rare events?'],
    ['Frontend','How do you make a complex form accessible by keyboard?'],
    ['System design','Design an image upload pipeline that can recover from worker failures.'],
    ['Behavioral','Tell me about a technical disagreement with a teammate.'],
    ['Backend','What is the trade-off between adding an index and increasing write throughput?'],
    ['AI & ML','How do you detect data leakage before deploying a model?'],
    ['Frontend','What belongs in a server component and what belongs in the browser?'],
    ['System design','How would you keep a chat application responsive during a traffic spike?'],
    ['Behavioral','Explain your strongest project to a customer with no engineering background.'],
    ['Backend','How would you isolate tenants in a shared database?'],
    ['AI & ML','How would you evaluate a chatbot when several answers could be correct?'],
    ['Frontend','What causes a stale closure and how can you avoid one?'],
    ['System design','Design a rate limiter for a public API used across regions.'],
];

function Soundprint() {
    return <svg className="soundprint" viewBox="0 0 440 250" aria-hidden="true">
        {Array.from({length:48},(_,i)=>{
            const y=12+i*4.85, phase=i/47;
            return <path key={i} fill="none" stroke={i%6===0?'#ffd694':'#a7e5ce'} strokeWidth="1.1"
                d={'M0 '+y+' C95 '+y+' 126 '+(265-240*phase)+' 205 '+(170-120*phase)+' S292 '+(245*phase-35)+' 350 '+(145-52*phase)+' S423 '+y+' 470 '+y}/>;
        })}
    </svg>
}

export default function Dashboard({navigate,setup,prefs,openDocs,docs,turns}) {
    const [group,filter]=useState('All');
    const [query,search]=useState('');
    const [all,expand]=useState(false);
    const matches=bank.filter(([tag,q])=>(group==='All'||group===tag)&&(q+' '+tag).toLowerCase().includes(query.toLowerCase().trim()));
    return <div className="shell home">
        <div className="row spread wrap mb-5"><h1>Practice room</h1><div className="row wrap">
            {!window.copilotDesktop && <a className="pill" href="https://github.com/Lavish911/interview_copilot_aii/releases/latest/download/Interview-Copilot-Setup.exe" title="Download Windows x64 installer"><Download/> Windows app</a>}
            <button onClick={setup} className="pill"><SlidersHorizontal/>{prefs.role.slice(0,32)}</button></div></div>
        <section className="hero">
            <Soundprint/>
            <div className="eyebrow">Live interview copilot</div>
            <h2>Find the words.<br/><em>Make them yours.</em></h2>
            <p>Ask a question out loud or type it in. Build an answer around your own experience and check the sources.</p>
            <div className="row wrap"><button onClick={()=>navigate('copilot')} className="pill start"><Mic/>{turns.length?'Resume session':'Start session'} <ArrowRight/></button>
            <button onClick={openDocs} className="pill inverse"><Plus/>{docs.length?docs.length+' documents':'Add résumé or notes'}</button></div>
        </section>
        <div className="waypoints">
            {[[Headphones,'Mock interview','Answer out loud and get feedback.','mock'],[FileText,'Résumé review','Check your fit against a job description.','resume'],[Braces,'Code lab','Run JavaScript and review your approach.','code']].map(([Icon,label,detail,key])=>
                <button key={key} className="card waypoint" onClick={()=>navigate(key)}><div className="row spread"><span className="stamp"><Icon/></span><ArrowUpRight/></div><h3>{label}</h3><p>{detail}</p></button>)}
        </div>
        <section>
            <div className="row spread wrap"><h2 className="section-title">Question bank</h2><label className="search row"><Search/><input type="search" aria-label="Search questions" placeholder="Search questions" value={query} onChange={e=>search(e.target.value)}/></label></div>
            <div className="row wrap my-4">{['All',...new Set(bank.map(([tag])=>tag))].map(g=><button key={g} aria-pressed={g===group} className={'pill '+(g===group?'main':'')} onClick={()=>{filter(g);expand(false);}}>{g}</button>)}</div>
            <div className="card list">
                {matches.slice(0,all?bank.length:5).map(([tag,q])=><div key={q} className="bank-row"><div><div className="eyebrow">{tag}</div>{q}</div><div className="row">
                    <button className="link" onClick={()=>navigate('copilot',q)}>Ask copilot</button>
                    <button className="pill" onClick={()=>navigate('mock',q)}>Practice</button></div></div>)}
                {!matches.length && <p className="p-5">No matching questions. Try another topic or clear your search.</p>}
            </div>
            {matches.length>5 && <button className="link my-5" onClick={()=>expand(!all)}>{all?'Show fewer':'Show all '+matches.length+' questions'}</button>}
        </section>
    </div>
}
