import {useState} from 'react';
import {Pin, Shield, PanelRight, Minus, CircleHelp} from 'lucide-react';

export default function DesktopBar({state}) {
    const bridge = window.copilotDesktop;
    const [help,showHelp] = useState(false);
    return <div className="desktop-bar">
        <div className="row">
            <button title="Always on top (Ctrl+Shift+P)" aria-pressed={state.pinned} onClick={bridge.pin}><Pin/>{state.pinned?'Pinned':'Pin'}</button>
            <button title="Exclude this window from supported screen captures" aria-pressed={state.privacy}
                onClick={()=>{if(state.privacy || window.confirm('Request Windows capture protection? Some screen sharing and remote support tools may still show the window.')) bridge.privacy();}}>
                <Shield/>Privacy {state.privacy?'on':'off'}</button>
            <button title="Toggle compact window (Ctrl+Shift+J)" aria-pressed={state.compact} onClick={bridge.compact}>
                <PanelRight/>{state.compact?'Expand':'Compact'}</button>
            <button title="Keyboard shortcuts and updates" aria-expanded={help} aria-label="Desktop help" onClick={()=>showHelp(!help)}><CircleHelp/></button>
            <button title="Stop listening and minimize (Ctrl+Shift+Space)" aria-label="Minimize and stop" onClick={bridge.minimize}><Minus/></button>
        </div>
        {help && <section className="desktop-guide">
            <strong>Windows · v{state.version}</strong>
            <p>Hold Ctrl + Shift and press Space to minimize or restore, J to resize, P to pin or K to stop listening.</p>
            {state.conflicts?.length>0 && <p role="alert">Shortcut in use by another app — {state.conflicts.join(', ')}</p>}
            <p>Privacy asks Windows to exclude this window from compatible captures. Remote viewers may still see it. Get permission before listening.</p>
            <a className="link" target="_blank" rel="noreferrer" href="https://github.com/Lavish911/interview_copilot_aii/releases/latest">Check for updates ↗</a>
        </section>}
    </div>;
}
