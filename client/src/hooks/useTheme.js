import React, { useState, useLayoutEffect } from 'react';

export function useTheme() {
    const [theme, setTheme] = useState(() => {
        let saved;
        try { saved = localStorage.getItem('ic.theme'); } catch { return 'light'; }
        if (saved === 'light' || saved === 'dark') return saved;
        return 'light';
    });

    useLayoutEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.classList.toggle('dark', theme === 'dark');
        try { localStorage.setItem('ic.theme', theme); } catch { /* Storage may be disabled. */ }
    }, [theme]);

    return [theme, setTheme];
}
