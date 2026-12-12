import React, { useState } from 'react';
import { loadLocal, saveLocal, STORAGE_KEYS } from '../lib/storage';
import { toast } from './Toaster';

const ToneSettings = ({ socket, onClose, languages }) => {
    const saved = loadLocal(STORAGE_KEYS.settings, {});
    const [role, setRole] = useState(saved.role || "Software Engineer");
    const [company, setCompany] = useState(saved.company==='General Tech'?'':saved.company||'');
    const [tone, setTone] = useState(saved.tone || "Conversational");
    const [detailLevel, setDetailLevel] = useState(saved.detailLevel || "Concise");

    const [language,setLanguage] = useState(saved.language || languages[0]);
    const [speakingSample, sample] = useState(saved.speakingSample || '');
    const [glossary, terms] = useState(saved.glossary || '');
    const handleSave = () => {
        const settings = { role:role.trim()||'Software Engineer', company:company.trim()||'General Tech', tone, detailLevel, language, speakingSample:speakingSample.trim(), glossary:glossary.trim() };
        if (socket.connected) socket.emit('updateSettings', {...settings,glossary:undefined});
        saveLocal(STORAGE_KEYS.settings, settings);
        toast('Context saved — answers will match this role', 'success');
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-[20px] border shadow-2xl max-h-[92dvh] overflow-y-auto animate-fade-up" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}>
                <div className="p-6 pb-5 border-b" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-semibold flex items-center gap-2">Interview settings</h2>
                        <button onClick={onClose} className="w-8 h-8 rounded-full border flex items-center justify-center" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>✕</button>
                    </div>
                    <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>Saved in this browser. Used to tailor interview answers.</p>
                </div>

                <div className="p-6 space-y-4">
                    <label className="block small">Dictation and answer language
                        <select className="mt-1.5 w-full rounded-xl border px-3 py-3 text-sm" style={{ background:'var(--surface-2)',color:'var(--text)',borderColor:'var(--border)' }} value={language} onChange={e=>setLanguage(e.target.value)}>
                            {languages.map(name=><option key={name}>{name}</option>)}
                        </select>
                    </label>
                    <label className="block">
                        <span className="text-[11px] font-semibold tracking-widest uppercase" style={{ color: 'var(--text-faint)' }}>Target role</span>
                        <input
                            maxLength={150} value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="e.g. Frontend Engineer"
                            className="mt-1.5 w-full rounded-xl border px-3.5 py-3 text-sm"
                            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                    </label>

                    <label className="block">
                        <span className="text-[11px] font-semibold tracking-widest uppercase" style={{ color: 'var(--text-faint)' }}>Company</span>
                        <input
                            maxLength={120} value={company}
                            onChange={(e) => setCompany(e.target.value)}
                            placeholder="e.g. Infosys or Microsoft"
                            className="mt-1.5 w-full rounded-xl border px-3.5 py-3 text-sm"
                            style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                        />
                        <span className="fine">Used when you ask about “this company” or “why join us?”</span>
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                            <span className="text-[11px] font-semibold tracking-widest uppercase" style={{ color: 'var(--text-faint)' }}>Tone</span>
                            <select
                                value={tone}
                                onChange={(e) => setTone(e.target.value)}
                                className="mt-1.5 w-full rounded-xl border px-3 py-3 text-sm"
                                style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                            >
                                <option>Conversational</option>
                                <option>Professional</option>
                                <option>Confident</option>
                                <option>Casual</option>
                                <option>Friendly</option>
                            </select>
                        </label>
                        <label className="block">
                            <span className="text-[11px] font-semibold tracking-widest uppercase" style={{ color: 'var(--text-faint)' }}>Detail</span>
                            <select
                                value={detailLevel}
                                onChange={(e) => setDetailLevel(e.target.value)}
                                className="mt-1.5 w-full rounded-xl border px-3 py-3 text-sm"
                                style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                            >
                                <option>Concise</option>
                                <option>Detailed</option>
                            </select>
                        </label>
                    </div>
                    <label className="block small">How I speak (optional)
                        <textarea rows={3} maxLength={450} value={speakingSample} onChange={e=>sample(e.target.value)}
                            placeholder="I’d start small. First I’d check the logs to see where the request slows down. Then I’d fix that part and test it again."
                            className="mt-1.5 w-full rounded-xl border px-3 py-2 text-sm" style={{background:'var(--surface-2)',borderColor:'var(--border)'}}/>
                        <span className="fine">Write a few lines the way you speak. Shared with the AI for style only. Leave out personal details.</span>
                    </label>
                    <label className="block small">Extra spellings for dictation
                        <input value={glossary} maxLength={300} onChange={e=>terms(e.target.value)} placeholder="MapleFlow, Next.js, LangChain"
                            className="mt-1.5 w-full rounded-xl border px-3 py-2 text-sm" style={{background:'var(--surface-2)',borderColor:'var(--border)'}}/>
                        <span className="fine">Separate terms with commas. Résumé terms are picked up automatically.</span>
                    </label>
                </div>

                <div className="p-6 pt-0">
                    <button onClick={handleSave} className="w-full py-3 rounded-lg bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-[13px] font-medium">
                        Save and continue
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ToneSettings;
