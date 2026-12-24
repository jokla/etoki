# How should Etoki be tested on other machines and browsers, and how fast and good is it?

24 December 2026. Research only: nothing here is built yet, and the proposal at the end waits for the author's approval.

**Marks on claims:** **[M]** measured here, on the machine under [How it was measured](#how-it-was-measured). **[R]** read in official docs or in code. **[A]** assumed or estimated.

## Answer

1. **Most of it can run in ordinary CI, without a graphics card.** Three checks gave the same verdict on every run: the video's bytes, how evenly a Beat moves, and how its settled frame looks in each browser. [M]
2. **Frame rate cannot be a CI limit.** On two cores without a graphics card, the version *with* the fix for the Firefox stutter ran at 46 frames a second, the one with the stutter at 53. A frame rate limit would have refused the fix. [M]
3. **Measure how evenly a Beat moves instead.** Before that fix, 365 to 369 frames of an 8 s stretch moved by the wrong amount; after it, none. This also shows on two cores, without a graphics card and even without a sound device. With the voice off, the stutter is invisible. [M]
4. **Compare pictures with Chrome, not with Etoki's own Snapshots, and tile by tile.** One score for a whole frame is misleading: with VMAF, a frame with a missing label got 96, and a healthy Firefox got 57 against the Snapshot. [M]
5. **Do not make one final score.** It would hide exactly what went wrong before. Show a short table, and pass only if every line passes.
6. **It costs nothing once the repo is public.** While it is private, it takes about $12 a month, which is all that GitHub's free plan includes; the iPhone simulator would come on top. [R, A]
7. **Simulated phones can be tested automatically,** Android and iPhone: whether things work, not how smooth they are. [R]
8. **Smoothness on real phones, and what the eye sees, stay checks by hand**, helped by a page that measures itself.

**Two faults turned up on the way,** both in Playwright's WebKit, the engine that Safari is built on. In `how-a-camera-sees` and `smart-camera`, labels are hidden where they lie over the 3D picture. In `how-a-camera-sees`, the Footage on the monitor stays dark. The page still reports its pictures as ready, so today's kind of test would pass. Whether real Safari does the same is not known. [M]

![Chrome on the left, WebKit on the right: the label lines end where the product begins](images/webkit-labels.jpg)

## 1. What is tested today

Read in the code, and run here:

| | Covered | Not covered |
| --- | --- | --- |
| **Where** | Linux, by hand | No CI at all; macOS and Windows never run |
| **Browsers** | Playwright's pinned headless Chromium | Firefox, Safari/WebKit, branded Chrome, Android, iPhone |
| **Rendering** | Same bytes twice, with one core or all, with the graphics driver visible or hidden; two videos pinned by hash | Another processor; the time it takes |
| **Presentation** | Stepping, Pause, Autoplay, voice, touch (emulated), resolution, lost WebGL, stills | How smooth it is; how it looks in another browser |
| **Sound** | Which speech plays when; one test imitates Firefox's 40 ms audio clock in Chromium | The real Firefox clock |
| **Install** | `npm run test:install`, Linux | macOS, Windows |

There are 75 test files with 1,039 tests; 34 files start a browser or the CLI. All pass here in 4 min on 32 cores. [M]

**They are not ready for a small CI machine.** On 4 cores they took 11.6 min and four failed, in `assembly-presentation` (3) and `footage-presentation` (1). Those two files alone passed twice on the same 4 cores, so it is timing under load, not a fault. [M]

## 2. What others do

Read in their workflow files and test code on 24 December 2026.

| Project | Where it runs | Pictures | Speed | Real Safari, phones |
| --- | --- | --- | --- | --- |
| [HyperFrames](https://github.com/heygen-com/hyperframes/tree/d0c96cb/.github/workflows) | GitHub Linux, Windows, macOS | PSNR, SSIM | [Measured](https://github.com/heygen-com/hyperframes/blob/d0c96cb/.github/workflows/player-perf.yml), does not block | [Desktop Safari with sound](https://github.com/heygen-com/hyperframes/blob/d0c96cb/.github/workflows/player-safari-audio.yml) on GitHub's macOS |
| [Remotion](https://github.com/remotion-dev/remotion/blob/8e0d321/.github/workflows/push.yml) | GitHub Linux, macOS | Against the [browser's own drawing](https://github.com/remotion-dev/remotion/blob/8e0d321/packages/web-renderer/src/test/utils.ts), taken in the same run | No | Playwright WebKit on macOS |
| [three.js](https://github.com/mrdoob/three.js/blob/0fe7e6bb91025073059da5e532e569a2e0f377a0/test/e2e/puppeteer.js) | GitHub Linux, 5 parts | At most 0.1% of pixels differ; software Vulkan, [frozen clock](https://github.com/mrdoob/three.js/blob/0fe7e6bb91025073059da5e532e569a2e0f377a0/test/e2e/deterministic-injection.js) | No | No |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js/blob/3f3262c/.azure-pipelines/ci-browser-testing.yml) | Azure, GitHub, BrowserStack | Playwright screenshots | [Two releases side by side](https://github.com/BabylonJS/Babylon.js/blob/3f3262c/packages/tools/tests/test/playwright/performance.test.ts), does not block | BrowserStack on macOS |
| [MapLibre](https://github.com/maplibre/maplibre-gl-js/blob/ba1bab1/test/integration/render/render.test.ts) | GitHub Linux, Windows | Best match of several approved pictures | [8 runs after a warm-up](https://github.com/maplibre/maplibre-gl-js/blob/ba1bab1/test/bench/e2e/run.ts) | No |
| [Excalidraw](https://github.com/excalidraw/excalidraw/blob/c2afe49/.github/workflows/stats.yml) | GitHub Linux | No | [Two builds, alternating](https://github.com/excalidraw/excalidraw/blob/c2afe49/scripts/stats/perf.mjs) on one machine | No |
| [Shaka Player](https://github.com/shaka-project/shaka-player/blob/2b1f86d/.github/workflows/selenium-lab-tests.yaml) | GitHub, and [its own lab](https://github.com/shaka-project/shaka-player/blob/2b1f86d/build/shaka-lab.yaml), nightly | At least 95% alike | No | Safari; real Android |
| [hls.js](https://github.com/video-dev/hls.js/tree/7d51214/.github/workflows) | GitHub, Sauce Labs, BrowserStack | No | No | Safari on macOS |
| [Mediabunny](https://github.com/Vanilagy/mediabunny/blob/b9841632e89f9258e7d54039c18d239767e627ea/.github/workflows/test.yml) | GitHub Linux, with a virtual screen | No | No | No |
| [Lottie](https://github.com/airbnb/lottie-web/blob/bede03d/test/index.js) | GitHub Linux | Old and new drawn on the same machine | No | No |
| [Manim](https://github.com/ManimCommunity/manim/tree/71e5b7f/.github/workflows) | GitHub Linux, macOS, Windows | Frames with a tolerance | No | Not a browser |

Motion Canvas, PlayCanvas, PixiJS and model-viewer were looked at too. They test on Linux only and add nothing new.

**What to take from them:**

- **HyperFrames made the same discovery.** It [dropped its frame rate limit](https://github.com/heygen-com/hyperframes/blob/d0c96cb/packages/player/tests/perf/scenarios/02-fps.ts), which passed while the player stood still, and now checks that the video's clock moves on. For Safari it [counts how long the sound's clock stands still](https://github.com/heygen-com/hyperframes/blob/d0c96cb/packages/player/tests/playbench/webkit-stops.ts).
- **Times are compared side by side** on one machine, old against new, never with a stored number.
- **Pictures block a pull request; times mostly do not.**
- **No project had automated iPhone tests** in the files that were read, and none records the sound that comes out.
- Google's own [guide to smoothness](https://web.dev/articles/smoothness) also warns that counting page frames misses things.

## 3. What CI can do

### Machines and prices

From GitHub's [runner list](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [prices](https://docs.github.com/en/billing/reference/actions-runner-pricing), [included amounts](https://docs.github.com/en/billing/concepts/product-billing/github-actions) and [limits](https://docs.github.com/en/actions/reference/limits). [R]

| GitHub's machine | Private repo | Public repo |
| --- | --- | --- |
| Linux | 2 cores, 8 GB, $0.006 a minute | 4 cores, 16 GB, free |
| Windows | 2 cores, 8 GB, $0.010 | 4 cores, 16 GB, free |
| macOS (M1) | 3 cores, 7 GB, $0.062 | the same, free |
| Included each month | $12 (Free) or $18 (Pro) | not needed |
| With a graphics card | Linux $0.052, Windows $0.102 | the same price, not free |

- The $12 are about 2,000 Linux, 1,200 Windows or 190 macOS minutes. Each job is rounded up to a minute.
- Machines with a graphics card need an organization on the Team or Enterprise plan, so a personal account cannot use them.
- Our own machine as a runner costs nothing; a fee announced for March 2026 was [postponed](https://github.com/resources/insights/2026-pricing-changes-for-github-actions). GitHub says it should [almost never be used with a public repo](https://docs.github.com/en/actions/reference/security/secure-use), as any pull request could run code on it.

### What works there

| | On GitHub's machines | |
| --- | --- | --- |
| Render, voice, video | Yes. A 44 s Script with 3D took 5.6 min on 4 cores here | [M] |
| Same bytes | Linux only; elsewhere `render` warns, as there is no `taskset` | [R] |
| Chromium, Firefox, WebKit | Yes, on all three systems, with Playwright | [R] |
| Graphics card on Linux, Windows | No, software drawing | [A] |
| Graphics card on macOS | A virtual one. [One project's test](https://github.com/niivue/mono/issues/199) found it works in full Chromium, not in the headless one, and is no good for timing | [R] |
| Real Safari | In principle, on macOS. On `macos-26` it [currently shows a blank page](https://github.com/actions/runner-images/issues/15474); that report does not name `macos-15` | [R] |
| WebKit instead of Safari | Close, but [not the same](https://playwright.dev/docs/browsers); on macOS it is closest | [R] |
| Android | Yes, simulated: see below | [R] |
| iPhone | Yes, simulated, on macOS: see below | [R] |
| Sound | Expect no sound device. The stutter showed here without one too, more weakly: 107 to 120 uneven frames instead of 323 or more | [A], [M] |

### Simulated phones

Read, not tried. [R]

| | Android | iPhone |
| --- | --- | --- |
| What runs | The Android emulator with Chrome | Apple's simulator with its own Safari |
| Where | GitHub's Linux, with [fast emulation](https://github.com/ReactiveCircus/android-emulator-runner); probably the author's computer too [A] | macOS only; `macos-15` has [iPhone 16 and 17 with iOS 26](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-arm64-Readme.md) |
| Controlled by | Appium | Apple's Safari driver, which [supports the simulator](https://webkit.org/blog/9395/webdriver-is-coming-to-safari-in-ios-13/) |

- **They can check** that labels and Footage show, taps and swipes, the layout of a phone, and probably that the voice goes on from Beat to Beat [A]. The iPhone simulator is the best automatic way to see whether Safari has the two WebKit faults.
- **They cannot check smoothness.** They use the computer's processor and graphics, so frame rates, freezes and heat say nothing about a phone [A].
- **The risk:** whether the blank page of Safari on `macos-26` also affects `macos-15` or the simulator is not known. One short run should come first.
- Playwright's "iPhone" and "Pixel" settings are neither of these: they only give a desktop browser a phone's [size, name and touch](https://playwright.dev/docs/emulation).

### Real devices from a service

| | Price | While the repo is private |
| --- | --- | --- |
| [AWS Device Farm](https://aws.amazon.com/device-farm/pricing/) | $0.17 a device minute; 1,000 minutes free once | Possible; not tried with a web page |
| [BrowserStack](https://www.browserstack.com/pricing?product=automate) | From $175 a month with phones; [free for open source](https://www.browserstack.com/open-source) | Expensive |
| [TestMu AI](https://www.testmuai.com/pricing.md) (was LambdaTest) | $199 a month for real devices; a programme for public repos | Expensive |
| [Sauce Labs](https://saucelabs.com/pricing) | About $200 a month | Expensive |

Each would receive the Presentation, by upload or tunnel. None claims that its frame rates can be trusted, and remote control and screen recording probably disturb them [A]. They answer "does it play there?". Our own phones answer that for free.

## 4. What the experiments showed

### Would a benchmark have caught the earlier stutters?

Each version from just before a fix was built again from git and played full screen in 4K with sound, 5 times for 8 s. Median, and lowest to highest. [M]

**The author's Firefox**

| Version | Frames a second | Late frames | **Uneven frames** | Pictures over 30 ms late | Latest picture |
| --- | --- | --- | --- | --- | --- |
| Before all fixes | 58.5 (58.0–58.6) | 10 (9–13) | 360 (357–361) | **11 (11–16)** | 54 ms (51–59) |
| + size only goes down | 59.1 (58.5–59.6) | 6 (3–8) | 366 (359–369) | **4 (2–13)** | 47 ms (37–64) |
| + shown on its own canvas | 59.5 (59.4–59.8) | 4 (2–5) | 366 (365–367) | 0 | 19 ms (15–21) |
| + canvas keeps one size | 59.6 (59.5–59.8) | 3 (2–4) | **367 (365–369)** | 0 | 18 ms (16–18) |
| + even clock (all fixes) | 59.6 (59.5–59.6) | 3 (3–4) | **0 (0–0)** | 0 | 19 ms (16–25) |
| Without the even clock, voice off | 59.7 (59.4–59.8) | 2 (2–5) | 0 (0–0) | 0 | 19 ms (18–19) |

**Chrome**

| Version | Frames a second | Late frames | **Uneven frames** | Pictures over 30 ms late | Latest picture |
| --- | --- | --- | --- | --- | --- |
| Before all fixes | 58.5 (56.3–59.5) | 3 (3–17) | 15 (13–29) | 3 (3–17) | 70 ms (69–79) |
| + size only goes down | 58.2 (58.0–59.7) | 3 (3–3) | 13 (12–15) | 3 (3–3) | 68 ms (54–72) |
| + shown on its own canvas | 58.1 (57.4–59.2) | 6 (4–6) | 12 (10–16) | **3 (2–4)** | **72 ms (43–115)** |
| + canvas keeps one size | 59.0 (58.9–60.0) | 2 (1–2) | **12 (10–12)** | 0 | 8 ms (6–9) |
| + even clock (all fixes) | 59.2 (58.7–60.0) | 1 (1–1) | **0 (0–0)** | 0 | 7 ms (7–17) |

- **Frames a second shows none of it.** The last two versions score the same in Firefox, and one of them visibly stutters.
- **Two measures together catch every step:** uneven frames, and pictures that come late.
- **It takes both browsers.** The canvas that kept growing showed in Chrome, not in this Firefox run, although the author saw it in Firefox.
- The audio clock troubled Chrome a little too: 10 to 12 frames, now none.

**A freeze needs its own line.** With the preparing of shaders taken out, the worst freeze of `smart-camera` in Chrome went from 24 ms (24–25) to 152 ms (102–202), in 3 runs each. In Firefox it stayed at 50 ms either way. The average frame rate hardly moved (60.0 to 59.6). [M]

### The same on a small machine

Playwright's Firefox, headless, held to a few cores and drawing in software; 5 runs each. [M]

| | Frames a second | Late frames | **Uneven frames** |
| --- | --- | --- | --- |
| 4 cores, stutter | 57.7 (54.8–58.1) | 12 (6–13) | **361 (361–364)** of 378 |
| 4 cores, fixed | 57.2 (57.1–57.5) | 20 (18–21) | **0** |
| 2 cores, stutter | 52.7 (49.5–53.7) | 40 (32–43) | **333 (323–336)** of 344 |
| 2 cores, fixed | 46.0 (45.7–46.0) | 94 (90–97) | **0** |
| 2 cores, no sound device, stutter | 48.5 (48.0–48.9) | 74 (69–75) | **108 (107–111)** of 297 |
| 2 cores, no sound device, fixed | 46.2 (46.1–46.3) | 93 (90–94) | **0** |

- The fixed version is slower because it draws a new picture for every frame: up to twice as many.
- Without 3D, even two cores in software keep 60 frames a second, with none late.
- With 3D, Chromium in software reaches 26 to 32, with freezes of 0.4 to 0.8 s, and up to 9 uneven frames without any fault. So the check for evenness in CI belongs in **Firefox**.
- WebKit plays the voice and moves evenly: 0 uneven frames, against 3 of 393 before the fix.

### How much the numbers vary

| | Between runs | A limit in CI? |
| --- | --- | --- |
| Video and voice bytes, same machine | None | **Yes** |
| Settled frame, same browser | None: every pixel the same, 21 frames in 4 browsers | **Yes** |
| Uneven frames, Firefox | 0 every time when fixed, 107 or more when not | **Yes** |
| Late pictures, worst freeze | Small on a quiet machine with a graphics card | Only on our own machine |
| Late frames | 3 to 17 for one version | No, show it |
| Frames a second | Under 1 to 4 | No, show it |
| Time to first picture | 337 to 557 ms for one Presentation | Only a generous limit |
| Render time | 1% in a row; about 20% between a quiet and a busy machine | Only old against new, side by side |

**The surroundings matter more than expected.** In a first try, all runs opened as tabs of one Firefox by mistake. The fixed version then had 41 to 61 late frames, not 3 to 4. Those runs were thrown away. The uneven frames were right even so (1 to 3, against 279 or more). A benchmark must start a fresh browser each time and refuse to run on a busy machine. [M]

**Chrome's own trace of dropped frames** was tried as a second opinion. It counted 65 and 93 for the fixed version and 31 to 149 for the others, loading included. It is useful for finding a cause, not as a limit. [M]

### How good it looks

The reference was first Etoki's Snapshot of each Beat, then Chrome. "Worst tile" is the lowest SSIM of any 64×64 square in any Beat, at full size. [M]

| `frame-scheduling` and `smart-camera`, worst Beat | VMAF | SSIM, whole frame | Worst tile |
| --- | --- | --- | --- |
| **Healthy:** Firefox against the Snapshot | 57 | 0.978 | 0.46 |
| **Healthy:** Firefox against Chrome | 94 | 0.999 | **0.98** |
| **Real fault:** WebKit's cut label lines, against Chrome | 91 | 0.997 | **0.78** |
| **Fault:** one label missing | 91 to 96 | 0.995 to 0.999 | **0.67** |
| **Fault:** 3D at half resolution | 89 | 0.991 | **0.78** |
| **Fault:** everything 1 pixel off | 40 to 42 | 0.90 to 0.94 | **0.45 to 0.62** |
| **Fault:** wrong font | 36 | 0.953 | **0.27** |
| **Fault:** 3D missing | 42 | 0.938 | **0.10** |

- **Snapshots are the wrong reference for browsers.** The headless Chromium that renders places letters slightly differently from every full browser, so all of them look equally wrong. Chrome, Firefox and WebKit agree with each other.
- **Against Chrome, a limit of 0.90 on the worst tile separates everything tried.** The lowest healthy one was 0.93 (Firefox, `how-a-camera-sees`). WebKit's real faults gave 0.78 and 0.21.
- **VMAF cannot do that, even against Chrome.** That same healthy Firefox got 90.5, and WebKit with its label lines cut off 90.6.
- **The whole frame hides small faults.** A missing label changes too few pixels.
- **Compare at full size.** At a quarter of the size, halved resolution passed (0.97).
- **VMAF suits the exported video,** which it was made for: how much did compression cost? Reference: the lossless Snapshot of the same moment.
- **Not covered:** how it looks *while it moves*. The Presentation then draws with fewer pixels when it is slow, so a benchmark must also show the lowest resolution it fell to. Otherwise a blurred picture would count as progress.

### Exported video

1920×1080, 30 frames a second. [M]

| | Software, 32 cores | Software, 4 cores | Graphics card |
| --- | --- | --- | --- |
| `frame-scheduling`, no 3D, 65 s | 16 s | 16 s (1 core: 19 s) | 15 to 16 s |
| `smart-camera`, 3D, 44 s | 172 and 185 s | 336 s | 15 s |
| `how-a-camera-sees`, 3D, 75 s | 506 s | not run | 27 to 29 s |
| Size, no 3D and 3D | 5.25 and 7.25 MB | the same | 5.75 and 7.77 MB |
| Bytes | the same | **the same** | the same in 3 runs, but others than in software |
| VMAF, worst Beat | 95.9 to 96.8 | the same bytes | 94.4 to 95.3 |

- The video without 3D had the same bytes on 1, 2, 4, 8 and 32 cores, the one with 3D on 4 and 32, and the voice on 2, 4 and 32.
- **Not proven: the same bytes on another processor.** All of this ran on one, and drawing and encoding may take other paths on chips with other instructions. The first CI run will tell, as two tests already hold the hash of a video.
- VMAF was taken from one settled frame per Beat, not from movement.

## Proposal

### What to test where

| When | Where | What | Blocks? |
| --- | --- | --- | --- |
| Every pull request | GitHub, Linux | Types; today's tests; video hashes; evenness in Firefox with sound; settled frames in Chrome, Firefox and WebKit | Yes |
| Weekly, and before a release | GitHub, Windows and macOS | Install, `setup`, a short render, one voiced Beat; the Presentation in WebKit on macOS and in Edge on Windows | No, it reports |
| Weekly | GitHub, Linux: the Android emulator | The Presentation in Chrome: pictures, labels, taps, layout, voice from Beat to Beat | No, it reports |
| Before a release; weekly once the repo is public | GitHub, macOS: the iPhone simulator | The same in Safari | No, it reports |
| Before a release, and after changes to the Presentation or 3D | The author's computer, one command | The whole benchmark, old against new, in real Chrome and Firefox, in 4K with sound | The author decides |
| Before a release | The author's phones, and any iPhone or Mac at hand | A page that plays and measures itself, plus a look and a listen | The author decides |

The author's computer should not become a CI runner: one command is as good, and safe when the repo goes public.

### What the benchmark measures

**The Presentation**, each of three examples: `frame-scheduling` (no 3D), `what-is-etoki` (3D) and `smart-camera` (3D in a Style). 5 runs, each in a fresh browser with sound on, old and new in turn.

| Line | What it means | Limit on our own machine | Limit in CI |
| --- | --- | --- | --- |
| **Uneven frames** | The Beat moved more than half a frame too far or too little | 1% | 5%, in Firefox |
| **Late pictures** | A 3D picture came over 30 ms after its frame began | 1 in 10 s | none |
| **Worst freeze** | Longest time between two frames | 90 ms | none |
| **Time to first picture** | From opening until everything is drawn | 1.5 s | none |
| **Worst tile** | Settled frames against Chrome | 0.90 | 0.90 |
| Lowest resolution while moving | Share of full size | shown | none |
| Late frames, frames a second | For orientation | shown | shown |

**The video**, one example with 3D and one without:

| Line | Limit |
| --- | --- |
| Same bytes on 2 and all cores, and as recorded | Must be the same |
| VMAF of settled frames against the Snapshots | At least 93 in every Beat |
| Size | Shown; a change of more than 10% needs a reason |
| Render time, old and new in turn | Shown; more than 10% slower needs a reason |

The limits lie between the healthy and the faulty values measured here. They rest on one computer and few faults, so expect to adjust them after some weeks. The 90 ms are the tightest: healthy runs reached 67 ms, the fault began at 102. The limits for time to first picture and VMAF have only healthy values behind them. [A]

**One final score?** No. An average would have called the stuttering version equal or better. If a single line is wanted, for a README say, make it the worst: "smooth in 3 of 3 examples, worst freeze 50 ms".

### Costs

| A month, with 40 pull request runs | Private | Public |
| --- | --- | --- |
| Pull requests, Linux, about 30 min each | $7.20 | $0 |
| Windows weekly, 40 min | $1.70 | $0 |
| macOS weekly, 10 min | $2.70 | $0 |
| Android emulator weekly, 15 min | $0.40 | $0 |
| **Together** | **$12**, all of what is included | **$0** |
| iPhone simulator, 15 min | $0.90 each time; $4 if weekly | $0 |

The minutes are estimates: today's tests took 11.6 min on 4 fast cores, and a private repo gets 2 slower ones. Without a payment method GitHub stops at the included amount and charges nothing. [A, R]

### What stays a check by hand

- A real iPhone, and Safari on a Mac: smoothness and sound, and whatever the simulator does not show.
- A real Android phone: smoothness, and warming up over some minutes. On a USB cable it can be driven by a script, so this could become one command.
- Whether the voice sounds right and fits the picture. No project that was looked at checks its sound automatically.
- The author's eye at 4K, once per release. The benchmark knows only faults that have been seen before.

### Steps, the cheapest useful one first

| | Step | Effort | What it gives |
| --- | --- | --- | --- |
| 1 | Open `how-a-camera-sees.html` on an iPhone or a Mac and look for the "Pinwheel" label and the picture on the monitor | 5 minutes, by hand | Whether Safari users see the WebKit faults |
| 2 | A test for evenness in Firefox with sound | Small | The stutter cannot come back unnoticed |
| 3 | A test of settled frames in three browsers, against Chrome | Small | Finds faults like the two in WebKit |
| 4 | CI for pull requests on Linux: types and today's tests, after steadying the four that failed on 4 cores | Medium | Tests that run by themselves; first proof of the same bytes on another processor |
| 5 | Steps 2 and 3 in that CI | Small | Three browsers for every change |
| 6 | `npm run bench`: the tables above, old against new | Medium | Numbers before a release |
| 7 | Weekly Windows and macOS | Medium, likely with fixes | The README can say what works |
| 8 | Weekly Android emulator | Medium | Faults in Chrome on Android |
| 9 | iPhone simulator: one short trial, then before releases, and weekly once public | Medium | Faults in Safari on the iPhone, without owning one |
| 10 | The page that measures itself, opened on a phone | Small, after 6 | Smoothness on real phones |
| 11 | BrowserStack's free plan, if the repo goes public | Small | Real iPhones that nobody here owns |

Steps 1 to 3 need no CI and no account. In step 3, WebKit fails until its faults are fixed.

**To decide:** whether to start with steps 1 to 5, and whether the two WebKit faults are fixed first.

## How it was measured

- **Machine:** Ryzen 9 9950X3D, RTX 5080, Linux, one 3840×2160 screen at 60 Hz. Firefox 154 and Chrome 159 full screen; Playwright 1.65.1's Chromium 159, Firefox 159 and WebKit, headless at 1920×1080.
- **Fewer cores** means `taskset` on the same fast processor. GitHub's are slower, so times there will be longer.
- **The probe** is a small script put into a copy of the HTML. It starts Autoplay and notes for every frame: its time, the Beat's progress bar (which shows the Beat's clock), and when each picture became ready. It reports to a local server, so any browser can run it, phones too.
- **An uneven frame** is one where the bar moved more than half a 60 Hz frame too far or too little for the time that passed. **A late frame** came more than 25 ms after the one before.
- **Sound** went to a virtual device, so nobody heard it. A real loudspeaker's clock may differ a little.
- **Another program** used about a third of the processor during most Firefox and some Chrome runs of the first two tables, and some renders. The fixed and faulty versions were affected alike.
- **Pictures:** 21 Beats of three examples, captions off. Planted faults were compared with the Snapshot in the same engine.
- The scripts were throwaway and are not in the repo.

## Limits

- One computer, one screen, 60 Hz. No Mac, no Windows, no phone, real or simulated, and no real Safari.
- The probe sees what the page does, not what reaches the glass. A fault between the two would be missed; filming the screen in slow motion would show it.
- The freeze at the first xray was not tried.
- Nothing ran on GitHub's machines. What works there is read, not measured.
- The cause of the WebKit faults is not settled. Raising the drawing above the picture with one line of CSS (`#stage>svg{position:relative;z-index:1}`) brought the label back in a quick try; the dark monitor was not looked into.
