# puts studio.js inside the app's main script (it needs the app's private names), between markers
import sys,re
d=sys.argv[1];p=d+'/index.html';s=open(p,encoding='utf8').read()
s=s.replace('<script src="studio.js"></script>\n','')
js=open(d+'/studio.js',encoding='utf8').read()+'\n'+open(d+'/virality.js',encoding='utf8').read()
A='/* ==== studio layout (studio.js) ==== */\n';B='/* ==== end of studio layout ==== */\n'
if A in s: s=s[:s.index(A)]+s[s.index(B)+len(B):]
end=s.rindex('})();\n</script>')
s=s[:end]+A+js+'\n'+B+s[end:]
open(p,'w',encoding='utf8').write(s);print('studio synced',len(js))
