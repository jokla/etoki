#!/usr/bin/env bash
# The phone check in Safari on a simulated iPhone or iPad. Needs a Mac with Xcode.
#   ETOKI_DEVICE_PAGE=out/devices/presentation.html bash scripts/devices/ios.sh iPad 18
# On a Mac of your own, "sudo safaridriver --enable" asks for your password, once.
set -euo pipefail

device=${1:?"say which device: iPhone or iPad"}
ios=${2:?"say which iOS, such as 18"}

# The newest simulator system of that iOS, and its first device of that kind.
udid=$(xcrun simctl list devices available --json | node -e '
  const [device, ios] = process.argv.slice(1);
  const { devices } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  // "…iOS-18-3-1" is 18.3.1.
  const version = (runtime) => runtime.split(".iOS-")[1].split("-").map(Number);
  const newer = (a, b) => version(b).reduce((order, part, i) => order || part - (version(a)[i] ?? 0), 0) || version(b).length - version(a).length;
  const runtimes = Object.keys(devices).filter((r) => r.includes(`.iOS-${ios}-`)).sort(newer);
  const found = runtimes.flatMap((r) => devices[r]).find((d) => d.name.startsWith(`${device} `));
  if (!found) { console.error(`No ${device} with iOS ${ios}. There are: ${Object.keys(devices).join(", ")}`); process.exit(1); }
  console.error(`${found.name}, iOS ${ios}, ${found.udid}`);
  console.log(found.udid);
' "$device" "$ios")

sudo safaridriver --enable
xcrun simctl boot "$udid" || true # it may run already
xcrun simctl bootstatus "$udid" -b

# The first start of Safari in a new simulator is slow enough for its driver to give up, so it is started once before.
for try in 1 2 3; do
  if xcrun simctl openurl "$udid" http://127.0.0.1/; then break; fi
  echo "Safari did not open, try $try"
  sleep 20
done
sleep 25
xcrun simctl terminate "$udid" com.apple.mobilesafari || true

ETOKI_DEVICE=ios ETOKI_DEVICE_UDID=$udid npm run test:devices
