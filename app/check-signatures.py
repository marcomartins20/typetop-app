"""Verify arm64 Mach-O ad hoc CodeDirectory page hashes on the mounted copy."""
from pathlib import Path
import struct
import hashlib
checked = 0
for path in Path("disk/typetop.app").rglob("*"):
    if not path.is_file() or path.is_symlink():
        continue
    with path.open("rb") as stream:
        if stream.read(4) != bytes.fromhex("cffaedfe"):
            continue
        data = path.read_bytes()
    assert struct.unpack_from("<I",data,4)[0] == 0x0100000c, path
    offset = 32
    for _ in range(struct.unpack_from("<I",data,16)[0]):
        command,size = struct.unpack_from("<II",data,offset)
        if command == 0x1d:
            start,length = struct.unpack_from("<II",data,offset+8)
            break
        offset += size
    else:
        raise ValueError(f"No signature for {path}")
    blob=data[start:start+length]
    assert blob[:4].hex()=="fade0cc0"
    slots=dict(struct.iter_unpack(">II",blob[12:12+8*int.from_bytes(blob[8:12],"big")]))
    cd=blob[slots[0]:]
    magic,_,_,flags,table,_,_,count,limit=struct.unpack_from(">9I",cd)
    assert magic==0xfade0c02 and flags & 2 and limit==start, path
    assert cd[36:38]==bytes([32,2])
    page=1<<cd[39]
    assert count==(limit+page-1)//page
    for n in range(count):
        digest=hashlib.sha256(data[n*page:min(limit,(n+1)*page)]).digest()
        assert digest==cd[table+n*32:table+(n+1)*32],path
    checked+=1
    print("Verified",path)
assert checked>=5
