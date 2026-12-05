// Finds names the page or a js/ module uses but cannot see (the kind of mistake that only shows when a button is pressed).
// Run: node tests/names.js   (needs the "typescript" package: npm i -g typescript)
const fs=require("fs"),path=require("path"),cp=require("child_process"),os=require("os");
let ts;try{ts=require("typescript");}catch{ts=require(cp.execSync("npm root -g").toString().trim()+"/typescript");}
const app=path.join(__dirname,"..","app"),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"trmwo-"));
const html=fs.readFileSync(path.join(app,"index.html"),"utf8");
const big=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).sort((a,b)=>b.length-a.length)[0];
const page=path.join(tmp,"page.js");fs.writeFileSync(page,big);
const mods=fs.readdirSync(path.join(app,"js")).filter(f=>f.endsWith(".js")).map(f=>path.join(app,"js",f));
// names that come from the other scripts in index.html (Bible engine, speech, face finder) and from the browser
const OK=new Set("rankAlts aiCheck esc Bible BOOKS cleanVerse setLearned ALIAS_MAP detectRefs prLookList showDirectoryPicker toBookArray Index bookIndexByName findStories whereMentioned stem ARCH STOP terms wordsOf lcs phon NUMW editDist applyLearned Vosk faceapi".split(" "));
const files=[page,...mods];
const prog=ts.createProgram(files,{allowJs:true,checkJs:true,noEmit:true,target:ts.ScriptTarget.ES2022,lib:["lib.es2022.d.ts","lib.dom.d.ts","lib.dom.iterable.d.ts"],types:[],skipLibCheck:true});
let bad=0;
for(const f of files){const sf=prog.getSourceFile(f);
  for(const d of [...prog.getSyntacticDiagnostics(sf),...prog.getSemanticDiagnostics(sf)].filter(x=>x.code===2304||x.code===2552)){
    const m=ts.flattenDiagnosticMessageText(d.messageText,"\n").match(/'([^']+)'/),n=m&&m[1];if(OK.has(n))continue;
    const pos=sf.getLineAndCharacterOfPosition(d.start);console.log("MISSING NAME",n,"in",f===page?"index.html script":path.basename(f),"line",pos.line+1);bad++;}}
console.log(bad?bad+" missing name(s)":"names: all found ("+files.length+" files)");process.exit(bad?1:0);
