const { Resvg } = require('@resvg/resvg-js');
const fs = require('node:fs');
const path = require('node:path');

async function build() {
    const client = path.resolve(__dirname, '../client');
    const vite = path.dirname(require.resolve('vite/package.json',{paths:[client]}));
    require('node:child_process').execFileSync(process.execPath, [
        path.join(vite,'bin','vite.js'),'build','--outDir',path.join(__dirname,'ui'),'--emptyOutDir'
    ], {cwd:client,stdio:'inherit'});
    const mark = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
        <rect x="16" y="16" width="480" height="480" rx="112" fill="#0e3932"/>
        <path stroke="#b9e9cc" stroke-width="36" stroke-linecap="round"
              d="M106 232v48 M181 160v192 M256 103v306 M331 181v150 M406 231v50"/>
    </svg>`).render().asPng();
    fs.mkdirSync(path.join(__dirname,'build'),{recursive:true});
    for (const dir of ['ui','build']) fs.writeFileSync(path.join(__dirname,dir,'icon.png'),mark);
}
build().catch(error=>{console.error(error);process.exitCode=1;});
