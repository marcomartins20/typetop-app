from pathlib import Path as P
import zipfile,plistlib,hashlib,copy,sys
source=P(sys.argv[1])
assert hashlib.sha256(source.read_bytes()).hexdigest()=="4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e"
prefix="typetop-0.6.1-arm64/"
app=prefix+"typetop.app/Contents/"
res=app+"Resources/"
out=P(sys.argv[2])
out.parent.mkdir(exist_ok=True,parents=True)
with zipfile.ZipFile(source) as src,zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 def write(name,data,mode=0o644):
  info=zipfile.ZipInfo(name)
  info.create_system=3
  info.external_attr=(0o100000|mode)<<16
  z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED)
 for original in src.infolist():
  n=original.filename
  if not n.startswith('Electron.app/'):
   write(prefix+n,src.read(original));continue
  if n in ['Electron.app/Contents/Resources/default_app.asar','Electron.app/Contents/Resources/electron.icns'] or n.startswith('Electron.app/Contents/_CodeSignature/'):continue
  i=copy.copy(original)
  i.filename=prefix+n.replace('Electron.app/','typetop.app/',1)
  data=src.read(original)
  if i.filename==app+'Info.plist':
   info=plistlib.loads(data)
   info.update(CFBundleName='typetop',CFBundleDisplayName='typetop',CFBundleIdentifier='com.marcomartins.typetop',CFBundleIconFile='typetop.icns',CFBundleVersion='0.6.1',CFBundleShortVersionString='0.6.1',NSAppleEventsUsageDescription='Check fonts in open Adobe documents when requested.')
   data=plistlib.dumps(info)
  z.writestr(i,data)
 write(res+'typetop.icns',P('typetop.icns').read_bytes())
 files=[f for f in P('.').glob('*.cjs') if not f.name.startswith('test-') and f.name not in ('instance.cjs','windows.cjs','local.cjs')]
 files+=[P(n) for n in 'package.json ui.js websites.js index.html style.css mac.png tiptop.svg styles.json squirrel.json mac-scripts.json lucide.woff2 lucide-license.txt moji-LICENSE.txt'.split()]
 for d in ['legal','brands','node_modules']:
  files.extend(f for f in P(d).rglob('*') if f.is_file() and not any(x.startswith('.') for x in f.parts))
 for f in files:
  assert f.suffix not in ('.node','.exe','.dll')
  write(res+'app/'+f.as_posix(),f.read_bytes())
 write(prefix+'Preparar.command',b'''#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [ "$(uname -m)" != arm64 ]; then echo "Apple Silicon required"; exit 1; fi
/usr/bin/codesign --force --deep --sign - ./typetop.app
/usr/bin/codesign --verify --deep --strict ./typetop.app
echo "typetop is ready. Move typetop.app to Applications."
''',0o755)
 write(prefix+'LEIA-ME.txt',"""typetop 0.6.1 para Apple Silicon | macOS 13 ou posterior
Compilação de teste sem assinatura Developer ID ou notarização.
Extraia a pasta completa no Mac. Abra o Terminal, escreva bash seguido de um espaço,
arraste Preparar.command para o Terminal e prima Enter. O comando aplica uma assinatura
local e verifica a aplicação. Se a verificação falhar, pare. Não desative o Gatekeeper.
Mova typetop.app para Aplicações e abra-a. O macOS pode bloquear esta compilação.
As atualizações da aplicação são manuais. As versões públicas podem ser só para Windows.
A ativação copia fontes para ~/Library/Fonts/typetop. Desative-as antes de apagar a app.
Teste primeiro com uma pasta de cópias. A integração Adobe pode pedir acesso a Automação.
""".encode())
with zipfile.ZipFile(out) as z:
 assert z.testzip() is None
 assert z.read(app+'MacOS/Electron')[:8]==bytes.fromhex('cffaedfe0c000001')
 assert sum((i.external_attr>>28)==10 for i in z.infolist())==14
 assert z.getinfo(app+'MacOS/Electron').external_attr>>16 & 0o111
 print(out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
