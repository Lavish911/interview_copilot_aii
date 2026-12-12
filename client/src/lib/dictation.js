// Only touch recognized speech. Never rewrite an edited draft, pasted code or notes.
const terms = [
    ['React', 're act|react js|react j s'], ['Virtual DOM','virtual dorm|virtual don|virtual d o m'],
    ['useState','use state|you state'], ['useEffect','use effect|used effect'],
    ['Node.js','node js|node j s|note js|know js'], ['Next.js','next js|next j s'],
    ['JavaScript','java script'], ['TypeScript','type script|tight script'],
    ['REST API','rest a p i|rest api'], ['GraphQL','graph q l|graph ql'],
    ['NoSQL','no sequel|no s q l'], ['PostgreSQL','post grass|post gress|post gres|postgres q l|postgre sequel|post gre sql'],
    ['SQL','s q l'], ['MongoDB','mongo db|mongo d b'], ['Redis','red is|read is'],
    ['Kubernetes','cooper netties|kuber netis|k 8 s|kuberneties'],
    ['CI/CD','ci cd|c i c d|see i see d'], ['AWS','a w s'], ['Docker','docker'],
    ['LangChain','lang chain'], ['GitHub','git hub'], ['FastAPI','fast api'],
    ['event loop','even loop|event luke'], ['machine learning','machine leaning'],
    ['LLM','l l m'], ['RAG','r a g'], ['Spring Boot','spring boot'],
].map(([term,forms])=>[term,new RegExp('\\b(?:'+forms+')\\b','gi')]);

const flat = word => word.toLowerCase().replace(/[^a-z0-9]/g,'');
const tech = /\b(?:code|react|hook|component|function|database|cache|query|memory|server|backend|eviction|redis|api|js|render|state|data|key|scal\w+|project|sql|index|kubernetes|postgres)\b/i;
const ambiguous = new Set(['useState','useEffect','Redis']);
const ordinary = new Set('skills education experience professional project projects developer engineer software technical engineering computer science technology management application languages development summary university bachelor college internship solutions systems design designed implemented developed worked created optimized improved built using integrated'.split(' '));

function near(a,b) {
    if (a.length < 6 || a.length !== b.length || a[0]!==b[0]) return false;
    let changes = 0;
    for (let i=0;i<a.length;i++) if(a[i]!==b[i] && ++changes>1) return false;
    return changes===1;
}

export function correctSpeech(raw, vocabulary=[], custom='') {
    if (!raw || /[\n\r\x60]/.test(raw)) return raw;
    let text=raw.trim();
    if (!text || !/[\p{L}\p{N}]/u.test(text)) return text;
    const customTerms = custom.split(',').map(x=>x.trim()).filter(x=>/^[\w+#. -]{2,40}$/.test(x));
    const names=[...customTerms,...vocabulary.filter(x=>!ordinary.has(flat(x)))];
    const contextual = tech.test(text);
    for (const [word,pattern] of terms) {
        if (ambiguous.has(word) && !contextual && !names.includes(word)) continue;
        if (word==='Redis' && /\b(?:color|colour|red is (?:my|a|the|an))\b/i.test(text)) continue;
        text=text.replace(pattern,word);
    }
    if (contextual && !/\b(?:payment|money|bank|withdraw|balance|currency|flow|wallet)\b/i.test(text))
        text=text.replace(/\bcash\b/gi,'cache').replace(/\bcashing\b/gi,'caching');
    if (/\b(database|query|table|join|select|postgres)\b/i.test(text)) text=text.replace(/\bsequel\b/gi,'SQL');
    const spellings=new Map();
    for (const name of names) {
        const key=flat(name);
        if (key.length>=3 && !/[+#]/.test(name) && !spellings.has(key)) spellings.set(key,name);
    }
    if (!spellings.size) return text;
    // Join names split by the recognizer, e.g. "maple flow" → "MapleFlow".
    const tokens=[...text.matchAll(/[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*/g)];
    let result='', pos=0;
    for(let i=0;i<tokens.length;i++){
        const match=tokens[i], start=match.index;
        let end=start+match[0].length, key=flat(match[0]), found=spellings.get(key);
        for(let j=i+1;j<=i+2 && j<tokens.length;j++){
            if(!/^\s+$/.test(text.slice(end,tokens[j].index))) break;
            key+=flat(tokens[j][0]); end=tokens[j].index+tokens[j][0].length;
            if(spellings.has(key) && key.length>=5 && !ambiguous.has(spellings.get(key))){ found=spellings.get(key);i=j;break; }
        }
        if(!found && /\b(project|built|used|using|deploy|about|worked on|explain|describe|for)\s+$/i.test(text.slice(0,start))){
            const candidates=names.filter(n=>(customTerms.includes(n)||/[a-z][A-Z]/.test(n)) && near(flat(match[0]),flat(n)));
            if(new Set(candidates).size===1) found=candidates[0];
        }
        result+=text.slice(pos,start)+(found||match[0]);
        pos=tokens[i].index+tokens[i][0].length;
    }
    return result+text.slice(pos);
}
