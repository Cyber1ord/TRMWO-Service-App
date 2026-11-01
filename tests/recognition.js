// Measures how well quoted verses and spoken references are recognised (full KJV): node tests/recognition.js <index.html> <kjv.json>
const fs=require("fs"),vm=require("vm");const [html,kjv]=process.argv.slice(2);
const src=/<script id="engine">([\s\S]*?)<\/script>/.exec(fs.readFileSync(html,"utf8"))[1];
const ctx={console,setTimeout,Map,Set,performance};vm.createContext(ctx);
vm.runInContext(src+"\nthis.E={Bible,Index,detectRefs,BOOKS,toBookArray};",ctx);
const {Bible,Index,BOOKS,toBookArray,detectRefs}=ctx.E;vm.runInContext("setLearned([{h:'jogg',m:'john'}])",ctx);
const books=toBookArray(JSON.parse(fs.readFileSync(kjv,"utf8").replace(/^﻿/,"")));Bible.books=books;Bible.code="kjv";
const Q=[
 ["for god so loved the world that he gave his only begotten son","John 3:16"],
 ["he said for god so love the world he gave his only son that whosoever believe in him should not perish","John 3:16"],
 ["all things work together for good to them that love god","Romans 8:28"],
 ["i can do all things through christ who strengthens me","Philippians 4:13"],
 ["the lord is my shepherd i shall not want he maketh me to lie down in green pastures","Psalms 23:1"],
 ["he maketh me to lie down in green pastures he leadeth me beside the still waters","Psalms 23:2"],
 ["trust in the lord with all your heart and lean not on your own understanding","Proverbs 3:5"],
 ["in all thy ways acknowledge him and he shall direct thy paths","Proverbs 3:6"],
 ["for i know the thoughts that i think toward you saith the lord thoughts of peace and not of evil","Jeremiah 29:11"],
 ["the thief cometh not but for to steal and to kill and to destroy i am come that they might have life","John 10:10"],
 ["jesus wept","John 11:35"],
 ["no weapon that is formed against thee shall prosper","Isaiah 54:17"],
 ["fear thou not for i am with thee be not dismayed for i am thy god","Isaiah 41:10"],
 ["for all have sinned and come short of the glory of god","Romans 3:23"],
 ["for the wages of sin is death but the gift of god is eternal life through jesus christ our lord","Romans 6:23"],
 ["if we confess our sins he is faithful and just to forgive us our sins","1 John 1:9"],
 ["now faith is the substance of things hoped for the evidence of things not seen","Hebrews 11:1"],
 ["but without faith it is impossible to please him","Hebrews 11:6"],
 ["ask and it shall be given you seek and ye shall find knock and it shall be opened unto you","Matthew 7:7"],
 ["but seek ye first the kingdom of god and his righteousness and all these things shall be added unto you","Matthew 6:33"],
 ["come unto me all ye that labour and are heavy laden and i will give you rest","Matthew 11:28"],
 ["i am the way the truth and the life no man cometh unto the father but by me","John 14:6"],
 ["charity suffereth long and is kind charity envieth not","1 Corinthians 13:4"],
 ["the fruit of the spirit is love joy peace longsuffering gentleness goodness faith","Galatians 5:22"],
 ["be careful for nothing but in everything by prayer and supplication with thanksgiving","Philippians 4:6"],
 ["this is the day which the lord hath made we will rejoice and be glad in it","Psalms 118:24"],
 ["thy word is a lamp unto my feet and a light unto my path","Psalms 119:105"],
 ["the joy of the lord is your strength","Nehemiah 8:10"],
 ["and ye shall know the truth and the truth shall make you free","John 8:32"],
 ["greater is he that is in you than he that is in the world","1 John 4:4"],
 ["let us come before his presence with thanksgiving","Psalms 95:2"],
 ["for god so loved the world that he gave his one and only son","John 3:16"],
 ["i can do all this through him who gives me strength","Philippians 4:13"],
 ["do not be anxious about anything but in every situation by prayer and petition","Philippians 4:6"],
 ["for i know the plans i have for you declares the lord plans to prosper you and not to harm you","Jeremiah 29:11"],
 ["rejoice evermore pray without ceasing","1 Thessalonians 5:17"],
 ["the lord is my shepherd i shall not want he maketh me to lie down in green pastures he leadeth me beside the still waters","Psalms 23:1-2"],
 ["now turn to romans chapter eight verse twenty eight for god so loved the world","John 3:16"],
 ["and he said the steadfast love of the lord never ceases","Lamentations 3:22"],
 ["i want to thank god for his goodness and his mercy over our lives","" ],
 ["let us all stand to our feet and lift up holy hands to the lord","" ],
 ["we thank god for this morning and we are going to pray now","" ],
 ["the choir will now come and minister a song to us","" ],
 ["turn to your neighbour and tell them god is good all the time","" ],
];
const R=[
 ["turn with me to john chapter three verse sixteen","John 3:16"],
 ["romans eight twenty eight","Romans 8:28"],
 ["first corinthians thirteen verse four","1 Corinthians 13:4"],
 ["first john one nine","1 John 1:9"],
 ["psalm twenty three","Psalms 23"],
 ["isaiah fifty four seventeen","Isaiah 54:17"],
 ["hebrews eleven verse one","Hebrews 11:1"],
 ["jeremiah 29 11","Jeremiah 29:11"],
 ["philippians chapter four verse thirteen","Philippians 4:13"],
 ["proverbs three five to six","Proverbs 3:5"],
 ["the book of genesis chapter one verse one","Genesis 1:1"],
 ["second timothy three sixteen","2 Timothy 3:16"],
 ["matthew six thirty three","Matthew 6:33"],
 ["please turn with me to jog chapter free verse sixteen","John 3:16"],
 ["i went to my job three five times this week",""],
 ["philippines four thirteen","Philippians 4:13"],
 ["the third chapter of john verse sixteen","John 3:16"],
 ["the sixteenth verse of john chapter three","John 3:16"],
 ["romans eight starting from verse twenty eight","Romans 8:28"],
 ["the first time i went to church",""],
 ["the year he was genesis forty one years old",""],
 ["turn with me to genesis forty one","Genesis 41"],
 ["jogg chapter three verse sixteen","John 3:16"],
 ["romance eight twenty eight","Romans 8:28"],
 ["second carinthians five seventeen","2 Corinthians 5:17"],
 ["hebrew eleven verse one","Hebrews 11:1"],
 ["we prayed for the philippines and for ghana",""],
 ["make a mark two times on the paper",""],
 ["turn with me to job three five","Job 3:5"],
 ["mark chapter two verse five","Mark 2:5"],
 ["rooms chapter eight verse one","Romans 8:1"],
 ["sam chapter twenty three","Psalms 23"],
];
Index.build(books,()=>{
  let ok=0,tq=0;
  for(const [t,w] of Q){const t0=performance.now();const q=Index.findQuote(t);tq+=performance.now()-t0;const got=q?`${BOOKS[q.bi][0]} ${q.c}:${q.vs}${q.ve&&q.ve!==q.vs?"-"+q.ve:""}`:"";if(got===w||(!w.includes("-")&&q&&`${BOOKS[q.bi][0]} ${q.c}:${q.vs}`===w)||(!w.includes("-")&&q&&`${BOOKS[q.bi][0]} ${q.c}:${q.ve}`===w))ok++;else console.log(`::warning title=quote miss::${t.slice(0,70)} → ${got||"nothing"} (want ${w||"nothing"})${q?" score "+q.score.toFixed(2):""}`);}
  // quotes in modern wording, found through the built-in modern versions (BSB, WEB) when present next to kjv.json
  const path=require("path"),extra=[];for(const v of ["bsb","web"]){const f=path.join(path.dirname(kjv),v+".json");if(fs.existsSync(f)){const ix=Object.assign(Object.create(Index),{ready:false,memo:{k:"",v:null}});ix.build(toBookArray(JSON.parse(fs.readFileSync(f,"utf8"))),()=>{});extra.push([v,ix]);}}
  if(extra.length){setTimeout(()=>{let ok3=0;const M=Q.filter(([t,w])=>w&&!Index.findQuote(t));
    for(const [t,w] of M){let q=null;for(const [,ix] of extra){const r=ix.findQuote(t);if(r&&(!q||r.score>q.score))q=r;}const got=q?`${BOOKS[q.bi][0]} ${q.c}:${q.vs}`:"";if(got===w||(q&&`${BOOKS[q.bi][0]} ${q.c}:${q.ve}`===w))ok3++;else console.log(`::warning title=modern quote miss::${t.slice(0,60)} → ${got||"nothing"} (want ${w})`);}
    const fp=Q.filter(([t,w])=>!w).filter(([t])=>extra.some(([,ix])=>ix.findQuote(t)));
    console.log(`::notice title=modern versions::${ok3}/${M.length} KJV misses found in ${extra.map(e=>e[0].toUpperCase()).join("+")}; false matches on ordinary talk: ${fp.length}${fp.length?" ("+fp.map(x=>x[0].slice(0,30)).join(" | ")+")":""}`);},3000);}
  console.log(`::notice title=quotes::${ok}/${Q.length}, avg ${(tq/Q.length).toFixed(1)} ms`);
  let ok2=0,tr=0;
  for(const [t,w] of R){const t0=performance.now();const r=detectRefs(t,{final:true});tr+=performance.now()-t0;const x=r&&r[0];const got=x?`${BOOKS[x.bi][0]} ${x.c}${x.vs&&x.kind!=="chapter"?":"+x.vs:""}`:"";if(got===w)ok2++;else console.log(`::warning title=reference miss::${t} → ${got||JSON.stringify(r).slice(0,120)} (want ${w})`);}
  console.log(`::notice title=references::${ok2}/${R.length}, avg ${(tr/R.length).toFixed(2)} ms`);
});
