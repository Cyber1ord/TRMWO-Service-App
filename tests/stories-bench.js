// Story detection from speech: node stories-bench.js <index.html> <kjv.json>
const fs=require("fs"),vm=require("vm");const [html,kjv]=process.argv.slice(2);
const src=/<script id="engine">([\s\S]*?)<\/script>/.exec(fs.readFileSync(html,"utf8"))[1];
const ctx={console,setTimeout,Map,Set,performance,module:{}};vm.createContext(ctx);vm.runInContext(src+"\nthis.E={Bible,toBookArray,findStories};",ctx);
const {Bible,toBookArray,findStories}=ctx.E;Bible.books=toBookArray(JSON.parse(fs.readFileSync(kjv,"utf8").replace(/^﻿/,"")));Bible.code="kjv";
const POS=[
 ["remember the story of david and goliath","David and Goliath"],
 ["when david killed the giant with a sling and a stone","David and Goliath"],
 ["the vid and goliad in the valley of elah","David and Goliath"],
 ["daniel was thrown into the den of lions","Daniel in the lions' den"],
 ["daniel in the lines then","Daniel in the lions' den"],
 ["jonah was swallowed by a great fish","Jonah and the big fish"],
 ["jesus fed five thousand people with five loaves and two fish","Feeding the five thousand"],
 ["five loafs and two fishes","Feeding the five thousand"],
 ["moses parted the red sea","Crossing the Red Sea"],
 ["peter walked on the water","Jesus walks on water"],
 ["elijah called down fire on mount carmel","Elijah on Mount Carmel"],
 ["samson's hair was cut by delilah","Samson"],
 ["joseph's brothers sold him into slavery","Joseph sold by his brothers (coat of many colours)"],
 ["joseph and his coat of many colors","Joseph sold by his brothers (coat of many colours)"],
 ["the three hebrew men thrown into the fiery furnace","Shadrach, Meshach and Abednego (the fiery furnace)"],
 ["shadrack meshack and abednigo","Shadrach, Meshach and Abednego (the fiery furnace)"],
 ["the woman who touched the hem of his garment","The woman with the issue of blood"],
 ["the woman with the issue of blood touched jesus","The woman with the issue of blood"],
 ["zacheus climbed a sycamore tree to see jesus","Zacchaeus"],
 ["zakayos the tax collector","Zacchaeus"],
 ["the prodigal son came back to his father","The prodigal son"],
 ["the son who wasted his inheritance and came home","The prodigal son"],
 ["the good samaritan helped the man on the road to jericho","The good Samaritan"],
 ["jesus turned water into wine at the wedding","Water turned into wine at Cana"],
 ["jesus raised lazarus from the dead","The raising of Lazarus"],
 ["the walls of jericho fell down","The walls of Jericho"],
 ["noah built an ark before the flood","Noah and the ark (the flood)"],
 ["the valley of dry bones in ezekiel","The valley of dry bones"],
 ["blind bartimaeus cried out son of david","Blind Bartimaeus"],
 ["hannah prayed for a child in shiloh","Hannah prays for a son"],
 ["the widow's oil and elisha","Elisha and the widow's oil"],
 ["elisha and the widow whose jars were filled with oil","Elisha and the widow's oil"],
 ["paul and silas sang praises at midnight in prison","Paul and Silas in prison"],
 ["saul on the road to damascus","Saul's conversion on the road to Damascus"],
 ["jesus calmed the storm on the sea","Jesus calms the storm"],
 ["the woman at the well of samaria","The Samaritan woman at the well"],
 ["abraham was going to sacrifice isaac on the mountain","Abraham offers Isaac"],
 ["jacob wrestled with the angel","Jacob wrestles with God"],
 ["gideon and his three hundred men","Gideon"],
 ["ruth followed naomi","Ruth and Naomi"],
 ["esther went to the king for such a time as this","Esther: for such a time as this"],
 ["nehemiah rebuilt the walls of jerusalem","Nehemiah rebuilds the wall"],
 ["the ten lepers that were healed","The ten lepers"],
 ["the day of pentecost tongues of fire","Pentecost: the Holy Spirit comes"],
 ["moses and the burning bush","Moses and the burning bush"],
 ["the israelites ate manna in the wilderness","Manna from heaven"],
 ["jesus washed the disciples feet","Jesus washes the disciples' feet"],
 ["the parable of the ten virgins","The ten virgins"],
 ["naaman dipped himself seven times in the jordan","Naaman healed of leprosy"],
 ["the lame man at the beautiful gate","The lame man at the Beautiful gate"],
];
const NEG=["we thank god for the house of david and all our pastors","daniel please come and collect the microphone","the giant screen is not working",
"we went to the river and caught some fish","my brother joseph will lead the prayer","the choir will sing five songs","welcome to our visitors from jericho road",
"the water bill and the light bill have been paid","let us pray for our brothers and sisters","peter and john will take the offering","we had rice and fish at the party"];
let ok=0;const fails=[];
for(const [t,w] of POS){const r=findStories(t,{heard:true});const got=r.map(x=>x.title);if(got[0]===w)ok++;else fails.push(`MISS "${t}" → ${got.join(" | ")||"-"} (want ${w})`);}
let fp=0;for(const t of NEG){const r=findStories(t,{heard:true});if(r.length){fp++;fails.push(`FALSE "${t}" → ${r.map(x=>x.title).join(" | ")}`);}}
console.log(fails.join("\n"));console.log(`stories ${ok}/${POS.length} · false ${fp}/${NEG.length}`);
