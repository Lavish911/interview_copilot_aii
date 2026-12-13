import {newsPage,leadershipPage,releasePage,referencePage,webPlan,webPrompt,webEvidence,wantsExperience} from '../server/web.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctSpeech } from '../client/src/lib/dictation.js';
import { supportsTabCaptions } from '../client/src/lib/capture.js';
import { RAGEngine } from '../server/rag_engine.js';
import {routeCaption} from '../client/src/lib/questions.js';
import {clearTurns, isIntroduction, earlierMatches, parseDebrief, debriefInput, debriefPrompt, resumeTerms, rememberTurn, retrievalQuery, contextPrompt, audioPart, practiceFallback, resumeFallback } from '../server/studio.js';
import { createSegmenter, microphone } from '../client/src/lib/capture.js';
import { AIEngine, freeGeminiConfig, normalizeSpeechQuery } from '../server/ai_engine.js';

test('short follow-ups use recent context, unrelated queries stay separate', () => {
    const state = {context: [], settings: {language:'Hindi'}};
    for(let i=0;i<7;i++) rememberTurn(state,'topic '+i,'a'.repeat(3000));
    assert.equal(state.context.length,4);
    assert.equal(state.context[0].answer.length,1100);
    assert.match(retrievalQuery('Expand on that',state.context),/topic 6/);
    assert.equal(retrievalQuery('Explain ACID',state.context),'Explain ACID');
    assert.doesNotMatch(contextPrompt(state),/topic 0/);
    assert.match(contextPrompt(state),/Hindi/);
});

test('fallback coaching derives from the input without fake numeric grades', () => {
    assert.equal(practiceFallback('Yes.').score,null);
    const result = resumeFallback('Python PostgreSQL','Python React PostgreSQL');
    assert.equal(result.score,null);
    assert.deepEqual(result.keywords_missing,['react']);
    assert.deepEqual(result.improvements,[]);
});

test('silence is ignored and speech emits one valid 16 kHz mono WAV', () => {
    const clips=[];
    const receive=createSegmenter(data=>clips.push(Buffer.from(data)));
    for(let i=0;i<30;i++) receive(new Int16Array(1600));
    assert.equal(clips.length,0);
    for(let i=0;i<10;i++) receive(new Int16Array(1600).fill(800));
    for(let i=0;i<12;i++) receive(new Int16Array(1600));
    assert.equal(clips.length,1);
    const wav=Buffer.from(audioPart(clips[0]).inlineData.data,'base64');
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(24),16000);
    assert.equal(wav.readUInt32LE(40),clips[0].length);
    assert.equal(wav.readUInt16LE(22),1);
    assert.equal(audioPart(Buffer.alloc(640001)),null);
    assert.equal(audioPart('data'),null);
});

test('continuous audio is split below the socket payload limit', () => {
    const clips=[];
    const receive=createSegmenter(data=>clips.push(data.byteLength));
    for(let i=0;i<390;i++) receive(new Int16Array(1600).fill(430));
    assert.deepEqual(clips,[592000,592000]);
});

test('OpenAI stream assembles deltas and preserves the final answer', async () => {
    const engine = new AIEngine({geminiKeys:[]});
    const chunks=[];
    engine.openaiClient={chat:{completions:{create:async function*({stream}){
        assert.equal(stream,true);
        for(const content of ['one',' two']) yield {choices:[{delta:{content}}]};
    }}}};
    const result=await engine.generateAnswer('hello',null,{},'stream-test',(part,first)=>chunks.push([part,first]));
    assert.equal(result.text,'one two');
    assert.deepEqual(chunks,[['one',true],[' two',false]]);
});

test('manual mic stop returns pending words without auto-sending or accepting later speech', t => {
    let rec;
    globalThis.window = {SpeechRecognition: class {
        constructor(){ rec = this; }
        start() {}
        abort(){ this.onend(); }
    }};
    t.after(()=>{ delete globalThis.window; });
    const sent = [];
    const close = microphone('en-IN', ()=>{}, text=>sent.push(text), assert.fail);
    const event = {resultIndex:0, results:[
        {0:{transcript:'How does'},isFinal:true}, {0:{transcript:'React work'},isFinal:false}
    ]};
    rec.onresult(event);
    assert.equal(close(),'How does React work');
    rec.onresult(event);
    assert.deepEqual(sent,[]);
});

test('dictation tries Flash Lite first without changing general answer routing', async () => {
    const calls = [];
    class FakeProvider {
        models = {generateContent: async ({model}) => {calls.push(model); return {text:'hello'};}};
    }
    const engine = new AIEngine({GoogleGenAIClass: FakeProvider, geminiKeys:['AIza'+'a'.repeat(35)]});
    await engine.cascadeGemini(['dictate'], {transcription:true});
    await engine.cascadeGemini(['answer']);
    assert.deepEqual(calls,['gemini-3.5-flash-lite','gemini-4-hydrogen']);
});

test('code review preserves newlines, indentation and repeated words', () => {
    const code = "Review this:\n  const cash = 'data data';\n  console.log(cash);";
    assert.equal(normalizeSpeechQuery(code), code);
});

test('corrects split terms, single-letter recognition errors and technical speech',()=>{
    const words=resumeTerms('MapleFlow used Node.js, PostgreSQL and Redis. Contact Hidden@Example.com');
    assert.equal(words.includes('Hidden'),false);
    assert.equal(correctSpeech('How did maple flow use node j s and post grass?',words),'How did MapleFlow use Node.js and PostgreSQL?');
    assert.equal(correctSpeech('Tell me about MapleFlaw',words),'Tell me about MapleFlow');
    assert.equal(correctSpeech('Explain orchid desk',[], 'OrchidDesk'),'Explain OrchidDesk');
    assert.equal(correctSpeech('How does red is cash data?', words),'How does Redis cache data?');
    assert.equal(correctSpeech('Red is my favorite color. Can I pay cash?',words),'Red is my favorite color. Can I pay cash?');
    assert.equal(correctSpeech('How much cash is in the bank database?',words),'How much cash is in the bank database?');
    assert.equal(correctSpeech('Tell me about maple flow',[]),'Tell me about maple flow');
});

test('live captions bind the selected track and commit finalized speech once', async t=>{
    assert.equal(supportsTabCaptions('Chrome/134'),false);
    assert.equal(supportsTabCaptions('Chrome/135 Android'),false);
    assert.equal(supportsTabCaptions('Chrome/135'),true);
    const audio={kind:'audio',readyState:'live'}, results=[], previews=[];
    let rec;
    globalThis.window={SpeechRecognition:class{
        constructor(){rec=this;}
        start(track){assert.equal(track,audio);}
        abort(){this.onend();}
    }};
    t.after(()=>{delete globalThis.window;});
    const close=microphone('en-IN',x=>previews.push(x),x=>results.push(x),assert.fail,audio);
    const speech=(transcript,isFinal)=>({0:{transcript},isFinal});
    rec.onresult({results:[speech('What',false)]});
    assert.deepEqual(previews,['What']);
    const final={results:[speech('What is SQL?',true)]};
    rec.onresult(final);
    rec.onresult(final);
    await new Promise(resolve=>setTimeout(resolve,210));
    assert.deepEqual(results,['What is SQL?']);
    rec.onend();
    assert.equal(close(),'');
    assert.throws(()=>microphone('en-US',()=>{},()=>{},assert.fail,{kind:'video'}),/track ended/);
});

test('fast speech retrieval stays in the current session, omits vectors and honors filters',async()=>{
    const db=new RAGEngine();
    const part={ownerId:'me',docId:'a',docType:'resume',filename:'notes.txt',text:'MapleFlow stores retries in Redis',embedding:[1,2]};
    db.chunksByOwner.set('me',[part,{...part,ownerId:'other',text:'MapleFlow stores retries in another database'}]);
    const result=await db.retrieveContext('me','How does MapleFlow store retries?',{voice:true});
    assert.equal(result.sources.length,1);
    assert.equal(result.chunks[0].text,part.text);
    assert.equal('embedding' in result.chunks[0],false);
    await assert.rejects(db.retrieveContext('me','MapleFlow retries',{voice:true,docIds:['b']}),/EMBEDDING_PROVIDER_UNAVAILABLE/);
    await assert.rejects(db.retrieveContext('me','unrelated question',{voice:true}),/EMBEDDING_PROVIDER_UNAVAILABLE/);
});

test('style preferences reach both grounded and general answers, without rewriting edited speech',async()=>{
    const engine=new AIEngine({geminiKeys:['AIza'+'a'.repeat(35)]});
    const requests=[];
    engine.cascadeGemini=async (parts,opts)=>{requests.push([parts.join(' '),opts]);return {response:{text:()=> 'Short answer.'}};};
    const profile={settings:{speakingSample:'I like keeping it simple.',detailLevel:'Concise'}};
    await engine.generateAnswer('red is my color',null,profile,'voice',null,{verbatim:true,fastAnswer:true});
    assert.match(requests[0][0],/red is my color/);
    assert.match(requests[0][0],/I like keeping it simple/);
    assert.equal(requests[0][1].fastAnswer,true);
    await engine.generateAnswer('Why?',null,profile,'voice',null,{ragContext:{chunks:[{filename:'note',text:'Used Node.js'}]}});
    assert.match(requests[1][0],/I like keeping it simple/);
    assert.match(requests[1][0],/one short paragraph/);
});

test('auto-answer skips small talk, audio checks and statements',()=>{
    for(const phrase of ['OK','Thanks for that.','How are you today?', 'Good morning, how are you?',
        'Can you hear me now?', 'Is my screen visible?', 'Am I audible?', 'Does that make sense?',
        'I use Redis all the time.', 'Let me think for a moment.', 'I did that in my last job.']){
        assert.equal(routeCaption(phrase).kind,'skip',phrase);
    }
});

test('prompts, brief follow-ups and multilingual questions survive filtering',()=>{
    for(const phrase of ['Why?', 'Why not', 'How so', 'Time complexity', 'What about retries',
        'Tell me about yourself', 'How did you solve that', 'Okay, describe a recent project',
        'Walk me through your resume', 'Implement a queue using two stacks',
        'So I was wondering if you could explain SQL', 'The question is why should we hire you',
        'What are closures?', 'What would you do', 'आपने क्या किया', 'Explique la récursion', '¿Qué es SQL?']){
        assert.equal(routeCaption(phrase).kind,'ask',phrase);
    }
});

test('incomplete prompts join across final speech events and expire',()=>{
    for(const [left,right] of [['How would you','design a cache'],['Tell me about','a difficult bug'],
        ['What is the difference between','HTTP and HTTPS'],['Have you ever','worked with Kubernetes'],
        ['Could you explain','how Redis stores keys']]){
        const first=routeCaption(left,{},100);
        assert.equal(first.kind,'hold',left);
        const next=routeCaption(right,first,2400);
        assert.equal(next.kind,'ask');
        assert.equal(next.text,left+' '+right);
        assert.equal(routeCaption('Explain closures',first,9000).text,'Explain closures');
    }
});

test('caption duplicates are filtered locally without blocking intentional repeats later',()=>{
    const a=routeCaption('Explain React hooks?',{},1000);
    assert.equal(routeCaption('Okay, explain react hooks',a,4000).kind,'skip');
    assert.equal(routeCaption('Explain React hooks',a,12000).kind,'ask');
    assert.equal(routeCaption('Explain React hooks',{},4500).kind,'ask');
});

test('older relevant turns can be recalled without leaking unrelated conversations',()=>{
    const s={context:[]};
    rememberTurn(s,'Explain the MapleFlow cache','Retries lasted 47 hours.');
    for(let i=0;i<12;i++) rememberTurn(s,'Interview example '+i,'Some other subject');
    assert.match(contextPrompt(s,'Back to MapleFlow'),/47 hours/);
    assert.doesNotMatch(contextPrompt(s,'Explain JavaScript closures'),/47 hours/);
    assert.equal(earlierMatches(s,'What was my first question?')[0].question,'Explain the MapleFlow cache');
    assert.doesNotMatch(contextPrompt({context:[]},'Back to MapleFlow'),/47 hours/);
    for(let i=0;i<100;i++) rememberTurn(s,'Other topic '+i,'Answer');
    assert.equal(s.context.length+s.earlier.length,80);
    clearTurns(s);
    assert.deepEqual(s.earlier,[]);
    assert.deepEqual(s.context,[]);
});

test('debrief accepts only bounded question and candidate text and excludes AI answers',()=>{
    const t={question:'Design a cache',reply:'Use Redis',answer:'Private suggestion',ctx:{sources:['notes']}};
    const items=debriefInput([null,t,{},'hello']);
    assert.deepEqual(items,[{question:t.question,reply:t.reply}]);
    assert.doesNotMatch(debriefPrompt(items,'English'),/Private suggestion|notes/);
    assert.match(debriefPrompt(debriefInput([{question:t.question}]),'English'),/no candidate replies/);
    const capped=debriefInput(Array(20).fill({question:'q'.repeat(900),reply:'r'.repeat(5000)}));
    assert.equal(capped.length,8);
    assert.equal(capped[0].reply.length,1500);
    assert.equal(capped[0].question.length,550);
});

test('debrief validates structured output and rejects missing fields',()=>{
    const valid={takeaway:'Clear example.',focus:'Name a trade-off.',exercise:'Try again.'};
    assert.deepEqual(parseDebrief(JSON.stringify({...valid,score:95})),valid);
    assert.throws(()=>parseDebrief('{}'));
    assert.throws(()=>parseDebrief('not JSON'));
});

test('company questions use the interview profile or ask for the missing company',()=>{
    for(const q of ['Tell me about this company','Why join us?','Why do you want to work here?','Who is our CEO?', 'What do you know about us?', 'What are their products?']){
        assert.equal(webPlan(q,{settings:{company:'General Tech'}})?.needsCompany,true,q);
        assert.equal(webPlan(q,{settings:{company:'Infosys'}})?.topic,'Infosys',q);
    }
    const p=webPlan('Tell me about Shopify',{settings:{company:'Infosys'}});
    assert.match(p.topic,/Shopify/);
    assert.equal(webPlan('What about their competitors?',{webTopic:p}).topic,p.topic);
    assert.match(webPlan('What is the latest version of React?').question,/React/);
    assert.equal(webPlan('Why should we hire you?'),null);
    assert.equal(webPlan('Explain closures'),null);
    assert.ok(webPlan('Explain closures',{},'always'));
    assert.equal(webPlan('Tell me about Infosys',{},'off'),null);
});

test('web search never includes profile documents, style, past turns or attachments',()=>{
    const s={settings:{company:'Infosys',speakingSample:'PRIVATE_SAMPLE'},resume:'PRIVATE_CV MapleFlow',context:[{answer:'PRIVATE_HISTORY'}]};
    for(const q of ['Explain my resume','My email is x@example.org','Show the latest version of our internal API','Review the uploaded file','What was your last job?']){
        assert.equal(webPlan(q,s,'always'),null,q);
    }
    assert.equal(webPlan('Tell me about MapleFlow',s),null);
    assert.equal(webPlan('Latest React docs',s,'always',true),null);
    const prompt=webPrompt(webPlan('Tell me about our company',s),s.settings);
    assert.match(prompt,/Infosys/);
    assert.doesNotMatch(prompt,/PRIVATE_/);
    assert.equal(wantsExperience('What is a database transaction?'),false);
    assert.equal(wantsExperience('Tell me about yourself'),true);
});

test('search evidence only accepts valid unique HTTPS links supplied by the provider',()=>{
    const links=['https://example.org/news','https://example.org/news','http://example.org','javascript:alert(1)','https://name:pass@example.org','bogus'];
    const meta={groundingChunks:links.map(uri=>({web:{uri,title:'Article'}})),searchEntryPoint:{renderedContent:'<div>Related</div>'}};
    const evidence=webEvidence(meta);
    assert.deepEqual(evidence.sources,[{url:links[0],title:'Article'}]);
    assert.equal(evidence.suggestions,'<div>Related</div>');
    assert.deepEqual(webEvidence().sources,[]);
});

test('web tool uses search and does not pass an ungrounded completion off as researched',async()=>{
    let grounded=false;
    const calls=[];
    class Fake {
        models={generateContent:async p=>{
            calls.push(p);
            return {text:'A fact',candidates:[{groundingMetadata:grounded?{groundingChunks:[{web:{uri:'https://example.org/'}}]}:{}}]};
        }};
    }
    const engine=new AIEngine({GoogleGenAIClass:Fake,geminiKeys:['AIza'+'b'.repeat(35)]});
    const plan=webPlan('What are the latest industry trends?');
    assert.equal(await engine.searchPublic(plan),null);
    grounded=true;
    assert.equal((await engine.searchPublic(plan)).text,'A fact');
    assert.deepEqual(calls[0].config.tools,[{googleSearch:{}}]);
    const controller=new AbortController();
    controller.abort();
    assert.equal(await engine.searchPublic(plan,{},controller.signal),null);
    assert.equal(calls.length,2);
    assert.ok(calls.every(call=>call.model==='gemini-2.5-flash-lite'));
});

test('company fallback is restricted to a fixed reference host and stable questions',async()=>{
    const calls=[];
    const request=async url=>{
        calls.push(url);
        return {ok:true,json:async()=>({type:'standard',title:'Test Company',extract:'Test Company is a software business building tools that help people organize work.'})};
    };
    const state={settings:{company:'Test Company'}};
    const plan=webPlan('What do you know about us?',state);
    const page=await referencePage(plan,null,request);
    assert.equal(page.url,'https://en.wikipedia.org/wiki/Test_Company');
    assert.match(calls[0],/^https:\/\/en\.wikipedia\.org\/api\/rest_v1\/page\/summary\/Test_Company$/);
    assert.equal(await referencePage(webPlan('Who is our CEO?',state),null,request),null);
    assert.equal(await referencePage({...plan,company:'//fake.example'},null,request),null);
    assert.equal(calls.length,2);
    const follow=webPlan('What about their main products?',{webTopic:plan});
    assert.equal(follow.topic,'Test Company');
    assert.equal(webPlan('Make that shorter',{webTopic:plan},'always'),null);
});

test('primary release lookup excludes previews, respects LTS and never fetches unrecognized packages',async()=>{
    const calls=[];
    const request=async url=>{
        calls.push(url);
        return {ok:true,json:async()=>url.includes('nodejs.org')?[{version:'v20.0.1-alpha'},{version:'v19.0.0',lts:false},{version:'v18.9.1',lts:'Demo'}]:{version:'2.3.4'}};
    };
    assert.match((await releasePage('latest Node.js version?',null,request)).excerpt,/v19.0.0/);
    assert.match((await releasePage('latest Node JS LTS?',null,request)).excerpt,/v18.9.1/);
    assert.match((await releasePage('latest React version?',null,request)).excerpt,/2.3.4/);
    assert.equal(await releasePage('latest custom package version?',null,request),null);
    assert.equal(calls.length,3);
});

test('company lookup includes relevant article sections beyond the summary',async()=>{
    const request=async url=>{
        if(url.includes('api/rest_v1/'))return {ok:true,json:async()=>({title:'Maple',type:'standard',extract:'Maple is a technology company making software for booking appointments.'})};
        const params=new URL(url).searchParams;
        if(params.has('exchars')) return {ok:true,json:async()=>({error:{code:'badinteger'}})};
        return {ok:true,json:async()=>({query:{pages:[{extract:'== History ==\n'+'History. '.repeat(1500)+'\n== Products and services ==\nThe company offers OrchidDesk for small clinics.'}]}})};
    };
    const page=await referencePage({reference:true,company:'Maple'},null,request);
    assert.match(page.excerpt,/OrchidDesk/);
    assert.doesNotMatch(page.excerpt,/History/);
});

test('short speech gets silent margins only after validating the source clip', () => {
    const wav = pcm => Buffer.from(audioPart(pcm,{padShort:true}).inlineData.data,'base64');
    const short = Buffer.alloc(32000,42);
    const clip = wav(short);
    const edge = 20800;
    assert.equal(clip.readUInt32LE(40),short.length+2*edge);
    assert.deepEqual(clip.subarray(44,44+edge),Buffer.alloc(edge));
    assert.deepEqual(clip.subarray(44+edge,-edge),short);
    assert.deepEqual(clip.subarray(-edge),Buffer.alloc(edge));
    assert.equal(wav(Buffer.alloc(160000)).length,160044);
    assert.equal(audioPart(Buffer.alloc(3000),{padShort:true}),null);
});

test('spoken introductions stay personal even when web search is forced',()=>{
    for(const q of ['Tell me about yourself','Tell us a little bit about your self',
        'Please introduce yourself','Walk me through your résumé','Give me a quick intro','Who are you?']){
        assert.ok(isIntroduction(q),q);
        assert.equal(webPlan(q,{settings:{}},'always'),null);
    }
    for(const q of ['Give me a brief introduction to Java','How should I answer tell me about yourself?',
        'Tell me about this company','Describe your hardest project']) assert.equal(isIntroduction(q),false,q);
});

test('typed and spoken intros take the active résumé across sections without a semantic lookup',async()=>{
    const db=new RAGEngine();
    const chunk={ownerId:'a',docId:'current',docType:'resume',filename:'practice.txt',embedding:[1,2]};
    const parts=Array.from({length:20},(_,i)=>({...chunk,chunkIndex:i,text:'part '+i}));
    db.chunksByOwner.set('a',[{...chunk,docId:'old',text:'OLD'},...parts,
        {...chunk,ownerId:'b',text:'FOREIGN'},{...chunk,docType:'job_description',text:'REQUIREMENTS'}]);
    for (const voice of [true,false]) {
        const result=await db.retrieveContext('a','Tell me about yourself',{voice});
        assert.equal(result.chunks[0].text,'part 0');
        assert.equal(result.chunks.at(-1).text,'part 19');
        assert.ok(result.chunks.every(c=>c.text.startsWith('part ') && !c.embedding));
        assert.equal(result.sources.length,result.chunks.length);
    }
    assert.equal((await db.retrieveContext('a','Introduce yourself',{docIds:['other']})).chunks.length,0);
});

test('intro prompts use specific evidence, style and length without the general answer limit',async()=>{
    const engine=new AIEngine({geminiKeys:['AIza'+'a'.repeat(35)]});
    const calls=[];
    engine.cascadeGemini=async(parts,options)=>{
        calls.push(parts.join(' '));
        options.streamCallback?.('I built QueueGarden.',true);
        return {response:{text:()=> 'I built QueueGarden.'}};
    };
    const profile={settings:{detailLevel:'Concise',speakingSample:'Here is how I think about it.'},
        context:[{question:'other',answer:'FICTIONAL JOB'}],resume:'Mira built QueueGarden'};
    const ragContext={chunks:[{docType:'resume',text:'Mira built QueueGarden for a clinic. hello@example.com'},
        {docType:'job_description',text:'MANAGEMENT REQUIREMENT'}],sources:[{docType:'resume'}]};
    const streamed=[];
    const result=await engine.generateAnswer('Tell me about yourself',null,profile,'req',s=>streamed.push(s),{ragContext});
    assert.equal(result.grounded,true);
    assert.equal(streamed.join(''),result.text);
    assert.match(calls[0],/115–145 words/);
    assert.match(calls[0],/QueueGarden for a clinic/);
    assert.match(calls[0],/Here is how I think/);
    assert.doesNotMatch(calls[0],/FICTIONAL JOB|MANAGEMENT REQUIREMENT|45 to 75|one short paragraph|example\.com/);
    await engine.generateAnswer('Briefly introduce yourself',null,profile);
    assert.match(calls[1],/55–75 words/);
    assert.match(calls[1],/Mira built QueueGarden/);
    profile.settings.detailLevel='Detailed';
    await engine.generateAnswer('Walk me through your CV',null,profile);
    assert.match(calls[2],/155–190 words/);
    profile.resume='Mira Rao\nEducation: River College\nInternship: Northbank Labs, booking API\nProjects: QueueGarden for the campus clinic. I added request IDs and a database constraint to prevent duplicate bookings when students retried.';
    await engine.generateAnswer('Briefly introduce yourself',null,profile);
    assert.match(calls[3],/QueueGarden/);
    assert.match(calls[3],/River College/);
    assert.doesNotMatch(calls[3],/Northbank/);
    await engine.generateAnswer('Briefly introduce yourself and explain your internship',null,profile);
    assert.match(calls[4],/Northbank/);
});

test('missing profile and unavailable AI cannot invent a candidate biography',async()=>{
    const engine=new AIEngine();
    const missing=await engine.generateAnswer('Introduce yourself');
    const offline=await engine.generateAnswer('Tell me about yourself',null,{resume:'Mira studied economics.'});
    assert.match(missing.text,/Docs/);
    assert.match(offline.text,/retry/);
    for(const r of [missing,offline]) {
        assert.equal(r.grounded,false);
        assert.doesNotMatch(r.text,/full-stack|software engineer|React|Node\.js/);
    }
});

test('deployed provider uses a single free project, even with alternate keys and a configured OpenAI secret', async()=>{
    const primary='AIza'+'a'.repeat(35);
    const secondary='AIza'+'b'.repeat(35);
    const free=freeGeminiConfig({GEMINI_API_KEY:primary,GEMINI_API_KEY_1:secondary,
        OPENAI_KEY:'sk-'+'x'.repeat(35),GEMINI_EMBEDDING_MODEL:'other',RAG_EMBEDDING_PROVIDER:'openai'});
    assert.deepEqual(free.geminiKeys,[primary]);
    assert.deepEqual(freeGeminiConfig({GEMINI_API_KEY_1:secondary}).geminiKeys,[secondary]);
    assert.deepEqual(free.geminiEmbeddingModels,['gemini-embedding-001']);
    assert.equal(free.embeddingProvider,'gemini');
    assert.deepEqual(free.fallbackModels,['gemini-4-hydrogen','gemini-3.5-flash-lite','gemini-3.8-flash','gemini-2.5-flash-lite']);
    const used=[];
    class Exhausted {
        constructor({apiKey}){used.push(apiKey);}
        models={generateContent:async()=>{throw Object.assign(new Error('quota'),{status:429});}};
    }
    const engine=new AIEngine({...free,GoogleGenAIClass:Exhausted});
    assert.equal(engine.openaiClient,null);
    await assert.rejects(engine.cascadeGemini(['test']),/QUOTA_EXHAUSTED/);
    assert.deepEqual([...new Set(used)],[primary]);
    const n=used.length;
    await assert.rejects(engine.cascadeGemini(['retry']));
    assert.equal(used.length,n);
});

test('Fast voice uses Flash-Lite, introductions and complex requests use Hydrogen',async()=>{
    const calls=[];
    class Fake {
        models={
            generateContent:async req=>{calls.push(req);return {text:'Answer'};},
            generateContentStream:async function*(req){calls.push(req);yield {text:'Work'};yield {text:'s'};}
        };
    }
    const engine=new AIEngine({GoogleGenAIClass:Fake,geminiKeys:['AIza'+'a'.repeat(35)]});
    const parts=[];
    const result=await engine.generateAnswer('What is an API?',null,{},'voice',s=>parts.push(s),{fastAnswer:true});
    assert.equal(result.text,parts.join(''));
    assert.equal(result.model,'gemini-3.5-flash-lite');
    const intro=await engine.generateAnswer('Tell me about yourself',null,{resume:'Mira studied economics.'},'voice',s=>parts.push(s),{fastAnswer:true});
    assert.equal(intro.model,'gemini-4-hydrogen');
    assert.equal(intro.thinkingLevel,'LOW');
    await engine.generateAnswer('Implement a queue',null,{},'code');
    await engine.generateAnswer('Explain indexes',null,{settings:{detailLevel:'Detailed'}},'detail');
    assert.deepEqual(calls.slice(1).map(c=>c.config.thinkingConfig),[{thinkingLevel:'LOW'},{thinkingLevel:'MEDIUM'},{thinkingLevel:'MEDIUM'}]);
    assert.ok(calls.slice(1).every(c=>c.model==='gemini-4-hydrogen'&&!c.config.tools));
});

test('Hydrogen unavailable falls back on the same project and reports actual model',async()=>{
    const seen=[];
    class Fake {
        models={generateContent:async req=>{
            seen.push(req.model);
            if (req.model==='gemini-4-hydrogen') throw Object.assign(new Error('not found'),{status:404});
            return {text:'Fallback answer'};
        }};
    }
    const engine=new AIEngine({GoogleGenAIClass:Fake,geminiKeys:['AIza'+'a'.repeat(35)]});
    const result=await engine.generateAnswer('Explain a queue');
    assert.deepEqual(seen,['gemini-4-hydrogen','gemini-3.5-flash-lite']);
    assert.equal(result.model,'gemini-3.5-flash-lite');
    assert.equal(result.thinkingLevel,undefined);
});

test('Wikidata fallback looks up the named company and excludes expired, future or ambiguous appointments',async()=>{
    const plan=webPlan('Who is the current CEO of Example Company?',{settings:{company:'Another Co'}});
    assert.equal(plan.company,'Example Company');
    const record={rank:'preferred',references:[{}],mainsnak:{datavalue:{value:{id:'Q567'}}}};
    const current={...record,qualifiers:{P580:[{datavalue:{value:{time:'+2014-02-04T00:00:00Z'}}}]}};
    const appointments=[{...record,qualifiers:{P582:[{}]}},{...record,qualifiers:{P580:[{datavalue:{value:{time:'+2099-01-01T00:00:00Z'}}}]}}];
    const request=async url=>({ok:true,json:async()=>url.includes('/summary/')?
        {type:'standard',title:'Example Company',wikibase_item:'Q123'}:url.includes('wbgetclaims')?
        {claims:{P169:appointments}}:{entities:{Q567:{labels:{en:{value:'Taylor Doe'}}}}}});
    assert.equal(await leadershipPage(plan,null,request),null);
    appointments.push(current);
    const result=await leadershipPage(plan,null,request);
    assert.equal(result.url,'https://www.wikidata.org/wiki/Q123#P169');
    assert.equal(JSON.parse(result.excerpt).CEO,'Taylor Doe');
    appointments.push(record);
    assert.equal(await leadershipPage(plan,null,request),null);
    assert.equal(await leadershipPage({...plan,question:'Who was CEO in 2019?'},null,request),null);
});

test('publisher lookup requires a recent matching story from the same HTTPS origin',async()=>{
    const date=Date.UTC(2026,11,12),plan=webPlan('What are the latest updates from Microsoft about Azure?');
    const item=(host,day)=>'<item><title>Sample &amp; announcement</title><description><![CDATA[<p>More details about a published update from this company.</p>]]></description><pubDate>'+new Date(day).toUTCString()+'</pubDate><link>https://'+host+'/story/</link></item>';
    const host='azure.microsoft.com';
    let xml=item('wrong.example',date)+item(host,date+86400000)+item(host,date-50*86400000);
    const request=async(url,opts)=>{
        assert.equal(url,'https://www.microsoft.com/releasecommunications/api/v2/azure/rss');
        assert.equal(opts.redirect,'error');
        return {ok:true,text:async()=>xml};
    };
    assert.equal(await newsPage(plan,null,request,date),null);
    xml+=item(host,date);
    const found=await newsPage(plan,null,request,date);
    assert.equal(found.url,'https://azure.microsoft.com/story/');
    assert.match(found.excerpt,/Sample & announcement/);
    assert.doesNotMatch(found.excerpt,/CDATA|<p>/);
    for(const question of ['Latest Azure pricing updates','Latest Azure and AWS news','What is the latest version of Azure?']){
        assert.equal(await newsPage({question},null,request,date),null);
    }
});

test('Google search backs off after quota without disabling other models',async()=>{
    let calls=0;
    class Limited {
        models={generateContent:async req=>{
            if(!req.config.tools)return {text:'Answer'};
            calls++;
            throw Object.assign(new Error('quota'),{status:429});
        }};
    }
    const engine=new AIEngine({GoogleGenAIClass:Limited,geminiKeys:['AIza'+'a'.repeat(35)]});
    const plan=webPlan('What are the latest industry trends?');
    assert.equal(await engine.searchPublic(plan),null);
    assert.equal(await engine.searchPublic(plan),null);
    assert.equal(calls,1);
    assert.equal((await engine.generateAnswer('Explain a queue')).text,'Answer');
});
