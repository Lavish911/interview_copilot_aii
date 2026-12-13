const test = require('node:test');
const assert = require('node:assert/strict');

test('Desktop audio handles consent, loopback, late replies and stop while minimized', async t => {
    const {dictateAudio,tabAudio} = await import('../client/src/lib/capture.js');
    const listeners=new Set();
    const events=[], words=[], errors=[];
    const audio={kind:'audio',stop(){events.push('audio stopped');}};
    const video={kind:'video',stop(){events.push('video stopped');}};
    const tracks={getTracks:()=>[audio,video],getVideoTracks:()=>[video],getAudioTracks:()=>[audio]};
    let port,respond;
    const globals=['window','AudioContext','AudioWorkletNode','navigator'];
    const previous=globals.map(name=>Object.getOwnPropertyDescriptor(globalThis,name));
    t.after(()=>globals.forEach((key,i)=>{
        if (previous[i]) Object.defineProperty(globalThis,key,previous[i]);
        else delete globalThis[key];
    }));
    globalThis.AudioContext=class {
        audioWorklet={addModule:async url=>assert.equal(url,'/voice-frames.js')};
        async resume(){}
        async close(){this.state='closed';}
        createMediaStreamSource(){return {connect:node=>node};}
    };
    globalThis.AudioWorkletNode=class {
        constructor(){this.port=port={};}
        disconnect(){}
        connect(){}
    };
    globalThis.window={AudioWorkletNode,copilotDesktop:{
        onStop(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
    }};
    let consent;
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{
        getDisplayMedia:async()=>tracks,
        getUserMedia:opts=>{
            assert.equal(opts.video,false);
            return new Promise(resolve=>{consent=resolve;});
        }
    }}});
    const tick=()=>new Promise(resolve=>setImmediate(resolve));
    const socket={connected:true,timeout(){return this;},emitWithAck(name,pcm){
        assert.equal(name,'transcribeAudio');
        assert.equal(pcm.byteLength,28800);
        return new Promise(resolve=>{respond=resolve;});
    }};
    const args=[()=>{},s=>words.push(s),err=>errors.push(err)];
    const controller=new AbortController();
    await tabAudio(socket,...args,controller.signal);
    assert.deepEqual(events,['video stopped']);
    for(let i=0;i<9;i++) port.onmessage({data:new Int16Array(1600).fill(i<3?1000:0)});
    await tick();
    listeners.forEach(stop=>stop());
    respond({text:'too late'});
    await tick();
    assert.deepEqual(words,[]);
    assert.equal(errors.length,1);
    assert.ok(events.includes('audio stopped'));
    assert.equal(listeners.size,0);
    events.length=0;
    const stopMic=dictateAudio(socket,'en-US',...args);
    stopMic();
    consent(tracks);
    await tick();
    assert.ok(events.includes('audio stopped'));
    assert.equal(listeners.size,0);
});
