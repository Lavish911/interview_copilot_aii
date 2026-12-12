import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rememberTurn, retrievalQuery, contextPrompt, audioPart, practiceFallback, resumeFallback } from '../server/studio.js';
import { createSegmenter, microphone } from '../client/src/lib/capture.js';
import { AIEngine, normalizeSpeechQuery } from '../server/ai_engine.js';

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
    assert.deepEqual(calls,['gemini-2.5-flash-lite','gemini-2.5-flash']);
});

test('code review preserves newlines, indentation and repeated words', () => {
    const code = "Review this:\n  const cash = 'data data';\n  console.log(cash);";
    assert.equal(normalizeSpeechQuery(code), code);
});
