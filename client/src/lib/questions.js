// Lightweight speech routing. Only final captions reach this filter.
const smallTalk = /^(?:can (?:you|everyone) (?:hear|see) (?:me|my screen|us)|how (?:are you|is it going)|are you (?:there|ready)|is (?:my|the) (?:audio|mic|screen|sound) (?:okay|ok|visible|working)|do you hear me|shall we (?:begin|start)|could you (?:unmute|mute|share your screen)|can you (?:unmute|mute|share your screen)|give me (?:a |one )?(?:second|minute)|thanks?(?: you)?|thank you|sounds good|got it|nice to meet you|yes|no|okay|right|sure|great|perfect|hello|hey|hi)\b/i;
const opener = /^(?:why|how|who|what|when|where|which|whose|can|could|would|should|did|does|do|are|is|have|has|will|was|were|explain|describe|compare|contrast|design|implement|build|write|show|demonstrate|solve|reverse|find|sort|calculate|outline|define|discuss|elaborate|introduce|expand|list|give me|tell (?:me|us)|walk (?:me|us)|talk (?:me|us)|take (?:me|us)|share (?:an?|your)|and (?:why|how|what)|any (?:example|trade.?offs|questions)|thoughts on|imagine|suppose|let.s say|help me understand)\b/i;
const trailing = /\b(?:a|an|and|or|the|your|our|ever|to|of|when|with|for|between|in|would|could|can|if|how do|is|was|are|did|does|about|through|using|versus|from|then|on|by|where|which|like|than|why did you choose)\s*$/i;
const lead = /^(?:(?:um+|uh+|okay|ok|right|so|great|well|please|next question|my question is|the question is|i was wondering if you could|i'd like you to|i want you to|thanks|thank you)[,.:!\s]+)+/i;
const short = /^(?:why|how|why not|what else|example|an example|any other way|trade.?offs|complexity|space complexity|time complexity|how so|what next|elaborate|go on|anything else|tell me more|say more|can you elaborate|why is that|how would you do that|what do you mean|what about that|explain that|how did you do it|how about you|what would you do|can you give an example)$/i;
const nonEnglish = /^(?:क्या|कैसे|क्यों|कब|कौन|बताइए|समझाइए|किस|आपने|आप कैसे|por qué |qué |cómo |cuál |explique|décrivez|comment |pourquoi |qu['’]est|quel|est-ce|pouvez|wie |was |warum |welche|erklären|como |qual |o que |por que |descreva|explique|¿)|(?:ですか|ますか|ください|क्या है|बताइए|बताओ|समझाएं|समझाइए|करेंगे|किया था|किया है)$/iu;

export function routeCaption(raw, state = {}, now = Date.now()) {
    const text = raw.trim().replace(/\s+/g,' ');
    const clean = text.replace(lead,'').trim() || text;
    const body = clean.replace(/[?？!.।,\s]+$/gu,'');
    const questionMark = /[?？]$/.test(clean);
    const previous = state.fragment && now-state.fragment.at < 6500 ? state.fragment.text : '';
    const ignore = (reason, caption=text) => ({kind:'skip', text:caption, reason});
    if (/^(?:hello|hi|good morning|good afternoon|okay|ok)?[, ]*(?:how are you|how.s it going|are we good to go|can you (?:hear|see) me|is (?:that|this) clear|does that make sense|are you able to hear me|are you ready|can you repeat that|am i audible|are you comfortable|do you understand)(?: (?:now|today|clearly|alright|okay|ok))?$/i.test(body)) return ignore('Conversation');
    if (!body || !/[\p{L}\p{N}]/u.test(body)) return ignore('No speech');
    if (smallTalk.test(body) && !/\b(what|why|how (?:did|would|do|can)|explain|describe|tell me about|walk me through)\b/i.test(body)) {
        return ignore('Conversation');
    }
    const continuation = previous && !short.test(body) && (!opener.test(body) || /\b(?:you|to|would|could|should|us|me)$/i.test(previous) || /^(?:how|when|why|what|which|where|if|you|your|the)\b/i.test(body));
    const complete = continuation ? previous.replace(/[.,!?]+$/,'')+' '+clean : clean;
    const plain = complete.replace(/[?？!.।,\s]+$/gu,'');
    const key = plain.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    if (key === state.last?.key && now-state.last.at < 9000) return ignore('Repeated caption',complete);
    if (!short.test(plain) && !questionMark && !nonEnglish.test(plain) &&
        (opener.test(plain) || continuation) && (trailing.test(plain) || plain.split(' ').length===1 || /^((?:(?:how|what|when|why|where|which) )?(?:can|could|should|do|did|would|will|are|were|have) you|tell me|walk me|can you explain|could you explain|describe a time|give me an example|tell me about a time|can you give me an example|how would you (?:handle|design|build|implement|solve)|what is the difference between)$/i.test(plain))) {
        return {kind:'hold',reason:'Waiting for the rest',text:complete,fragment:{text:complete,at:now}};
    }
    const embedded = /\b(?:how (?:would|do|did|can) you|what (?:is|are|would|was)|why (?:did|would|do) you|can you (?:explain|describe|walk|tell|give)|tell me about)\b/i.test(plain);
    if (!short.test(plain) && !questionMark && !nonEnglish.test(plain) && !opener.test(plain) && !embedded)
        return ignore('Statement',complete);
    return {kind:'ask',text:complete,last:{key,at:now}};
}
