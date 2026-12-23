# 나뭇가지 파일 검사: 나무의 나뭇가지 목록과 표가 같은지, 열 칸(①~⑩), 잎 번호와 "땅:", 번호 참조.
# 쓰는 법: python3 design/plan/tools/check_branches.py [파일 ...]  (파일을 안 주면 branches/ 전부)
import re, pathlib, sys
root=pathlib.Path(__file__).resolve().parents[1]
APPS={'0':'0-start','A':'A-design','B':'B-dev','C':'C-art','D':'D-sound','E':'E-ops'}
def tree_branches():
    d={}
    for p in (root/'trees').glob('*/*.md'):
        t=p.read_text()
        for sec in re.split(r'^## ',t,flags=re.M)[1:]:
            tid=sec.split()[0]
            d[tid]=re.findall(r'^- `('+re.escape(tid)+r'\.\d+)` ([^—→\n]*)',sec,re.M)
    return d
TB=tree_branches()
CIRC='①②③④⑤⑥⑦⑧⑨⑩'
bad=0; nbr=0; nleaf=0
files=sys.argv[1:] or [str(p) for p in (root/'branches').glob('*/*.md') if p.name!='README.md']
for f in files:
    p=pathlib.Path(f); t=p.read_text(); tid=p.stem
    if tid not in TB: print(f,'no such tree'); bad+=1; continue
    rows=re.findall(r'^\| ('+re.escape(tid)+r'\.\d+) \| ([^|]+) \| ([^|]+) \|',t,re.M)
    want=[b for b,_ in TB[tid]]
    if [r[0] for r in rows]!=want: print(f,'table mismatch',[r[0] for r in rows],want); bad+=1
    for (b,n),(rb,rn,ph) in zip(TB[tid],rows):
        tn=re.sub(r'\s*\(\d차\)$','',n.strip())
        if tn!=rn.strip(): print(f,b,'name',repr(tn),repr(rn.strip())); bad+=1
    secs=re.split(r'^## ',t,flags=re.M)[1:]
    written=[s.split()[0] for s in secs]
    for s in secs:
        b=s.split()[0]; nbr+=1
        if b not in want: print(f,b,'not in tree'); bad+=1
        for i,c in enumerate(CIRC):
            if f'**{c} ' not in s: print(f,b,'missing',c); bad+=1
        leaves=re.findall(r'^- `('+re.escape(b)+r'\.(\d+))`',s,re.M); nleaf+=len(leaves)
        if [int(k) for _,k in leaves]!=list(range(1,len(leaves)+1)): print(f,b,'leaf numbering'); bad+=1
        for l in re.findall(r'^- `'+re.escape(b)+r'\.\d+` (.*)',s,re.M):
            if '땅:' not in l: print(f,b,'leaf without 땅',l[:40]); bad+=1
    for (rb,rn,ph) in rows:
        if '아직 안 씀' not in ph and rb not in written: print(f,rb,'row says written but missing'); bad+=1
        if '아직 안 씀' in ph and rb in written: print(f,rb,'written but marked 아직'); bad+=1
# refs
names=set(TB)|{b for v in TB.values() for b,_ in v}|{f'{a}{i}' for a in 'ABCDE' for i in range(1,13)}|{f'0-{i}' for i in range(1,10)}
for f in files:
    t=pathlib.Path(f).read_text()
    for r in re.findall(r'(?<![\w.`/#-])((?:0-\d|[A-E]\d{1,2})(?:\.\d+){0,2})(?![\d])',t):
        r=r.rstrip('.')
        parts=r.split('.')
        base='.'.join(parts[:3])
        if base not in names and '.'.join(parts[:2]) not in names: print(f,'bad ref',r); bad+=1
print('files',len(files),'branches',nbr,'leaves',nleaf,'bad',bad)
sys.exit(1 if bad else 0)
