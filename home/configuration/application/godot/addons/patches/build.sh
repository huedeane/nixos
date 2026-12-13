# Rebuilds the patched editor library: clone lihop/godot-xterm v4.0.3 with submodules, apply both patches from the clone root, then run this there
set -euxo pipefail
cd addons/godot_xterm/native/thirdparty/libuv
cmake -S . -B build/linux-x86_64 -DCMAKE_BUILD_TYPE=debug -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=TRUE
cmake --build build/linux-x86_64 --config debug -j"$(nproc)"
cd ../..
LIBUV_BUILD_DIR=build/linux-x86_64 scons -j"$(nproc)" target=template_debug arch=x86_64
strip ../lib/libgodot-xterm.linux.template_debug.x86_64.so
