#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Keep ChatGPT and other desktop apps on the user's proxy. This process always
# removes proxy variables and marks HNU hosts as direct destinations.
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
export NO_PROXY="localhost,127.0.0.1,::1,.hnu.edu.cn,cas.hnu.edu.cn,hdjw.hnu.edu.cn,xgxt.hnu.edu.cn,webvpn2.hnu.edu.cn"
export no_proxy="$NO_PROXY"
export PATH="$HOME/.cargo/bin:$PATH"
export SDKROOT="${SDKROOT:-/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk}"

if route -n get hdjw.hnu.edu.cn 2>/dev/null | grep -q 'interface: utun'; then
  print -u2 '提示：hdjw.hnu.edu.cn 当前仍经过 utun 隧道。这个进程不会使用 HTTP/SOCKS 代理，但隧道路由仍可能触发湖大 WebVPN。'
fi

exec cargo run --manifest-path server/Cargo.toml
