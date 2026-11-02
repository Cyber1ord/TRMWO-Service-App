// Story detection on phrasings not used for tuning: node tests/stories-heldout.js <index.html>
const fs=require("fs"),vm=require("vm");const [html]=process.argv.slice(2);
const src=/<script id="engine">([\s\S]*?)<\/script>/.exec(fs.readFileSync(html,"utf8"))[1];
const ctx={console,setTimeout,Map,Set,performance,module:{}};vm.createContext(ctx);vm.runInContext(src+"\nthis.E={findStories};",ctx);
const T=[["the little shepherd boy who defeated the philistine champion","David and Goliath"],["they threw daniel to the lions","Daniel in the lions' den"],
["a great fish swallowed jonah for three days","Jonah and the big fish"],["jesus multiplied the bread and the fish for the multitude","Feeding the five thousand"],
["the israelites walked through the sea on dry ground","Crossing the Red Sea"],["delilah cut samson's hair","Samson"],["the boy that came back to his father after wasting everything","The prodigal son"],
["elisha told the widow to borrow empty vessels","Elisha and the widow's oil"],["at midnight paul and silas prayed","Paul and Silas in prison"],["noah and his family entered the ark","Noah and the ark (the flood)"],
["they marched around jericho seven times","The walls of Jericho"],["the storm and the waves obeyed jesus","Jesus calms the storm"],["jacob wrestled all night until the breaking of day","Jacob wrestles with God"],
["a man was lowered through the roof by his four friends","The paralysed man let down through the roof"],["the man that had been sick for thirty eight years at the pool","The man at the pool of Bethesda"]];
const N=["the youth fellowship will meet on saturday","the lions club donated chairs","our pastor travelled to damascus road estate","please bring your empty bottles for recycling","the bread and the fish are ready in the canteen","we need two ushers at the gate"];
let ok=0;for(const [t,w] of T){const r=ctx.E.findStories(t,{heard:true}).map(x=>x.title);if(r[0]===w)ok++;else console.log("MISS",t,"→",r.join(" | ")||"-");}
let fp=0;for(const t of N){const r=ctx.E.findStories(t,{heard:true});if(r.length){fp++;console.log("FALSE",t,"→",r.map(x=>x.title).join(" | "));}}
console.log(`held-out ${ok}/${T.length} · false ${fp}/${N.length}`);
