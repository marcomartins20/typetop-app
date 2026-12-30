$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
if($args -contains 'setup'){
 node -e "if (!require('./accounts.cjs').validConfig(require('./accounts.json'))) process.exit(1)"
 if($LASTEXITCODE){throw 'Configure the public Supabase project reference and publishable key before packaging.'}
}
$target=[IO.Path]::GetFullPath("$PSScriptRoot\..\work\package-0.6.0")
if(Test-Path -LiteralPath "$target\data"){throw "Build directory contains personal data"}
$dir="$target\resources\app"
if(Test-Path -LiteralPath $target){
 $workRoot=(Resolve-Path -LiteralPath "$PSScriptRoot\..\work").Path
 $actual=(Resolve-Path -LiteralPath $target).Path
 if($actual -ne (Join-Path $workRoot 'package-0.6.0') -or
   (Get-Item -LiteralPath $target).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
   (Get-ChildItem -LiteralPath $target -Recurse -Force -Attributes ReparsePoint | Select-Object -First 1)){
   throw 'Unexpected build path'
 }
 if(!(Test-Path -LiteralPath "$dir\package.json") -or (Get-Content -LiteralPath "$dir\package.json" -Raw | ConvertFrom-Json).name -ne 'typetop'){throw 'Unrecognized staging directory'}
 Remove-Item -LiteralPath $actual -Recurse -Force
}
if(!(Test-Path "$target\tiptop.exe")){
 New-Item -ItemType Directory -Force $dir | Out-Null
 Copy-Item node_modules/electron/dist/* $target -Exclude default_app.asar -Recurse -Force
 Rename-Item "$target\electron.exe" "tiptop.exe" -Force
 if(Test-Path "$target\resources\default_app.asar"){Remove-Item -LiteralPath "$target\resources\default_app.asar"}
}
New-Item -ItemType Directory -Force "$dir\brands"|Out-Null
Copy-Item -LiteralPath instance.cjs,reset.cjs,font-updates.cjs,font-auto.cjs -Destination $dir -Force
New-Item -ItemType Directory -Force "$dir\legal" | Out-Null
Copy-Item -LiteralPath legal/terms.md,legal/privacy.md -Destination "$dir\legal" -Force
Get-ChildItem brands -File | Where-Object BaseName -In 0,1,2,3,4,5,15,20,21 | Copy-Item -Destination "$dir\brands" -Force
Copy-Item -LiteralPath brands/google.svg,brands/google-fonts.svg,brands/github.svg -Destination "$dir\brands" -Force
Copy-Item -Path google-login.cjs,accounts.cjs,accounts.json,directories.cjs,directory-download.cjs,family-remove.cjs,search.cjs,families.cjs,fontmeta.cjs,styles.json,squirrel.json,remove.cjs,photoshop.cjs,moji-LICENSE.txt,websites.js,versions.cjs,catalog.cjs,ui.js,main.cjs,providers.cjs,desktop.cjs,adobe.cjs,storage.cjs,updates.cjs,windows.cjs,indexer.cjs,preload.cjs,index.html,style.css,tiptop.svg,tiptop.ico,package*.json -Destination $dir -Force
& C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:exe /out:"$dir\font-check.exe" FontCheck.cs
if($LASTEXITCODE){throw 'Adobe'}
& C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:exe /out:"$dir\profile.exe" Profile.cs LocalCleanup.cs /reference:System.Web.Extensions.dll
if($LASTEXITCODE){throw 'Profile'}
if($args -contains 'offline'){
 $location=(Get-ItemProperty 'HKLM:/SOFTWARE/Microsoft/Windows/CurrentVersion/Uninstall/tiptop').InstallLocation
 if(!$location){$location=Join-Path $env:ProgramFiles 'tiptop'}
 $deps=Join-Path $location 'resources\app\node_modules'
 node -e "const fs=require('fs'),p=process.argv[1],a=JSON.parse(fs.readFileSync(p+'/.package-lock.json')).packages,b=require('./package-lock.json').packages;for(const [k,v] of Object.entries(a)){if(!b[k]||v.version!==b[k].version||b[k].dev||!v.integrity||b[k].integrity!==v.integrity)throw Error('Different dependencies: '+k)}" $deps
 if($LASTEXITCODE){throw 'Offline dependencies differ'}
 if(Get-ChildItem -LiteralPath $deps -Recurse -Force -Attributes ReparsePoint | Select-Object -First 1){throw 'Redirected dependencies'}
 Copy-Item -LiteralPath $deps -Destination $dir -Recurse
}
if(!(Test-Path "$dir\node_modules\@supabase\auth-js\package.json")){npm.cmd ci --prefix $dir --omit=dev --ignore-scripts --prefer-offline --no-audit --no-fund;if($LASTEXITCODE){throw 'dependencies'}}
# Build metadata and dependency tooling are not required at runtime.
node -e "const fs=require('fs'),p=process.argv[1]+'/package.json',j=JSON.parse(fs.readFileSync(p));delete j.scripts;delete j.devDependencies;j.channel='stable';fs.writeFileSync(p,JSON.stringify(j,null,2))" $dir
if($LASTEXITCODE){throw 'package metadata'}
Remove-Item -LiteralPath "$dir\package-lock.json" -ErrorAction SilentlyContinue
node icon.mjs "$target\tiptop.exe"
if($LASTEXITCODE){throw 'icon'}

& C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /main:TrayHost /platform:x64 /win32icon:tiptop.ico /out:"$dir\tiptop-tray.exe" Tray.cs Profile.cs LocalCleanup.cs /reference:System.Web.Extensions.dll
if($LASTEXITCODE){throw 'Tray'}
$compiler="C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$opts=@('/nologo','/target:winexe','/platform:x64','/win32manifest:setup.manifest','/win32icon:tiptop.ico','/reference:System.IO.Compression.dll','/reference:System.IO.Compression.FileSystem.dll')
& $compiler @opts /out:"$target\remove.exe" Setup.cs LocalCleanup.cs /reference:System.Web.Extensions.dll
if($LASTEXITCODE){throw 'remove'}
if($args -contains 'setup'){
 if(Test-Path "$target\data"){throw "Build directory contains personal data"}
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $payload=Join-Path ([IO.Path]::GetTempPath()) ("tiptop-"+[guid]::NewGuid()+".zip")
 [IO.Compression.ZipFile]::CreateFromDirectory($target,$payload)
 & $compiler @opts "/resource:$payload,payload" /resource:legal\terms.md,terms /resource:legal\privacy.md,privacy /out:..\typetop-0.6.0-setup.exe Setup.cs LocalCleanup.cs /reference:System.Web.Extensions.dll
 if($LASTEXITCODE){throw 'setup'}
 Remove-Item -LiteralPath $payload
}

