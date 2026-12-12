export default function WebSources({context}) {
    if(!context?.webSources?.length) return null;
    return <section className="web-evidence" aria-label="Web sources">
        <div className="row spread wrap">
            <strong>Web sources</strong>
            <span className="fine">{new Date(context.checkedAt).toLocaleDateString()}</span>
        </div>
        <div className="row wrap">{context.webSources.map(({url,title},i)=>
            <a key={url} href={url} className="source-link" target="_blank" rel="noreferrer noopener">{i+1}. {title} ↗</a>
        )}</div>
        {context.searchSuggestions && <iframe title="Related Google searches" referrerPolicy="no-referrer"
            sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={context.searchSuggestions} />}
    </section>;
}
