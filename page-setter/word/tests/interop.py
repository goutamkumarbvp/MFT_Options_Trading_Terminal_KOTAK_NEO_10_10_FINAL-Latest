"""Reads Microsoft's Word interop assembly into {type: {member: {get,set,call,args,ret}}} and {enum: {name: value}}."""
import dnfile, json, sys, struct
def sig_types(blob, pe):
    # method signature: [callconv][paramcount][ret][params...]; returns (n, ret, [params])
    b=bytes(blob); i=0
    def num():
        nonlocal i
        x=b[i]
        if x&0x80==0: i+=1; return x
        if x&0xC0==0x80: v=((x&0x3F)<<8)|b[i+1]; i+=2; return v
        v=((x&0x1F)<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3]; i+=4; return v
    def tok():
        v=num(); t=v&3; r=v>>2
        tab=[pe.net.mdtables.TypeDef,pe.net.mdtables.TypeRef,pe.net.mdtables.TypeSpec][t]
        return str(tab.rows[r-1].TypeName) if t<2 else 'spec'
    def ty():
        nonlocal i
        e=b[i]; i+=1
        prim={1:'void',2:'bool',3:'char',4:'sbyte',5:'byte',6:'short',7:'ushort',8:'int',9:'uint',10:'long',11:'ulong',12:'float',13:'double',14:'string',24:'IntPtr',28:'object'}
        if e in prim: return prim[e]
        if e in(17,18): return tok()
        if e==16: return '&'+ty()
        if e==15: return '*'+ty()
        if e==29: return ty()+'[]'
        if e in(31,32): tok(); return ty()
        if e==20:
            t=ty(); r=num(); n=num(); [num() for _ in range(n)]; n=num(); [num() for _ in range(n)]; return t+'[,]'
        return f'?{e}'
    cc=b[i]; i+=1; n=num(); ret=ty(); return n,ret,[ty() for _ in range(n)]
def load(path):
    pe=dnfile.dnPE(path); T=pe.net.mdtables; types={}; enums={}
    impl={}
    for r in T.InterfaceImpl.rows: impl.setdefault(r.Class.row_index,[]).append(str(r.Interface.row.TypeName))
    const={}
    for c in T.Constant.rows:
        if c.Parent.table.name=='Field': const[c.Parent.row_index]=bytes(c.Value.value if hasattr(c.Value,'value') else c.Value)
    for idx,t in enumerate(T.TypeDef.rows,1):
        name=str(t.TypeName); ext=str(t.Extends.row.TypeName) if t.Extends and t.Extends.row else ''
        if ext=='Enum':
            enums[name]={str(f.row.Name):struct.unpack('<i',const[f.row_index][:4])[0] for f in t.FieldList if f.row_index in const}; continue
        m={}
        for ref in t.MethodList:
            r=ref.row; nm=str(r.Name); sig=r.Signature.value if hasattr(r.Signature,'value') else r.Signature
            try: n,ret,ps=sig_types(sig,pe)
            except Exception as e: n,ret,ps=-1,'?',[]
            opt=[]
            for p in r.ParamList:
                if p.row and p.row.Sequence: opt.append((str(p.row.Name),bool(p.row.Flags.pdOptional)))
            kind='call'
            if nm.startswith('get_'): kind,nm='get',nm[4:]
            elif nm.startswith('set_'): kind,nm='set',nm[4:]
            e=m.setdefault(nm,{}); e[kind]={'n':n,'ret':ret,'params':ps,'names':opt}
        types[name]={'members':m,'bases':impl.get(idx,[])}
    return types,enums
if __name__=='__main__':
    types,enums=load(sys.argv[1]); json.dump({'types':types,'enums':enums},open(sys.argv[2],'w'))
    print(len(types),len(enums))
