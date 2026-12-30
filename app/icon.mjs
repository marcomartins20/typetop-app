import fs from 'node:fs'
import * as R from 'resedit'
const target=process.argv[2]
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version.split('.').map(Number)
if(!target) throw new Error('Use build.ps1 to set the output file.')
const exe=R.NtExecutable.from(fs.readFileSync('node_modules/electron/dist/electron.exe'),{ignoreCert:true}),res=R.NtExecutableResource.from(exe)
const group=R.Resource.IconGroupEntry.fromEntries(res.entries)[0]
const ico=R.Data.IconFile.from(fs.readFileSync('tiptop.ico'))
R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,ico.icons.map(i=>i.data))
for (const vi of R.Resource.VersionInfo.fromEntries(res.entries)) {
 const lang=vi.getAllLanguagesForStringValues()[0]||{lang:1033,codepage:1200}
 vi.setStringValues(lang,{ProductName:"typetop — Font Manager",FileDescription:"typetop — Font Manager",InternalName:"typetop",OriginalFilename:"tiptop.exe",CompanyName:"typetop"})
 vi.setProductVersion(...version,0,lang.lang)
 vi.setFileVersion(...version,0,lang.lang)
 vi.outputToResourceEntries(res.entries)
}
res.outputResource(exe);fs.writeFileSync(target,Buffer.from(exe.generate()))
