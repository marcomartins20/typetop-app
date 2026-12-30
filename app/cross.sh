#!/bin/bash
set -euo pipefail
mkdir work
cd work
curl -fsSL "https://deb.debian.org/debian/pool/non-free/h/hfsprogs/hfsprogs_540.1.linux3-5+b1_amd64.deb" -o hfs.deb
echo '705714dca92c95c646233b84e872366e95f7051015800e160834a4492a358b5c  hfs.deb' | sha256sum -c
dpkg-deb -x hfs.deb hfs
curl -fsSL https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz -o sign.tar.gz
echo 'dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002  sign.tar.gz' | sha256sum -c
tar xzf sign.tar.gz --strip-components=1
git clone -q https://github.com/planetbeing/libdmg-hfsplus.git tools
git -C tools checkout -q 7ac55ec64c96f7800d9818ce64c79670e7f02b67
sed -i '/^INCLUDE(FindOpenSSL)/d' tools/dmg/CMakeLists.txt
cmake -S tools -B bin -DCMAKE_DISABLE_FIND_PACKAGE_OpenSSL=TRUE -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_C_FLAGS=-fcommon
cmake --build bin --target dmg-bin -j4
truncate -s 650M disk.hfs
"$(find hfs -name mkfs.hfsplus -o -name newfs_hfs | head -1)" -v typetop disk.hfs
mkdir disk
sudo modprobe hfsplus
sudo mount -t hfsplus -o loop disk.hfs disk
sudo chown "$(id -u)" disk
cd ../app
sed '/^test "$(uname/,$d' build-mac.sh > prepare.sh
bash prepare.sh
cd ../work
unzip -q typetop-0.6.1-arm64.zip
mv typetop-0.6.1-arm64/typetop.app .
cp typetop-0.6.1-arm64/LICENSE* typetop.app/Contents/Resources/
./rcodesign sign typetop.app
cp -a typetop.app disk/
ln -s /Applications disk/Applications
sudo umount disk
bin/dmg/dmg build disk.hfs typetop-0.6.1-Apple-Silicon.dmg
bin/dmg/dmg extract typetop-0.6.1-Apple-Silicon.dmg readback.hfs
sudo mount -t hfsplus -o loop,ro readback.hfs disk
test "$(readlink disk/Applications)" = /Applications
diff -qr --no-dereference typetop.app disk/typetop.app
test -x disk/typetop.app/Contents/MacOS/Electron
./rcodesign verify disk/typetop.app/Contents/MacOS/Electron
sudo umount disk
sha256sum *.dmg

