/**
 * The recordings that Etoki's sound effects are compared with. All are CC0. None is part of Etoki or of this repository:
 * they are downloaded into out/, from fixed commits, and used only if they are the bytes that were chosen.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PACKS = {
  // Ben Burnes' packs, SoundKit by Soundza and a motion-graphics set; the READMEs and licence files of each give them to the public domain (CC0).
  sounds: 'Robj1925/free-sfx-library/813cc8a0956de622a273504a2d173e1462894e3b',
  // Versilian Community Sample Library by Versilian Studios, CC0 1.0.
  instruments: 'sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409',
};
type File = readonly [path: string, sha256: string];

/** Heard in the blind test. The tuner (tune.ts) never had them. */
export const HEARD: File[] = [
  ['sounds/lavender-cc0-sounds/bb - Keyboard Sounds (Mar 2021)/Model D - Switch 5.wav', 'ffb6344c7c1c0f0a28f3002d9a1f35b1217e4dfeced83f9c9c0955beb91d8a58'],
  ['sounds/lavender-cc0-sounds/bb - Keyboard Sounds (Mar 2021)/Model D - Switch 2.wav', '7bb02d5927bbbc40e3c1ef41ee1b7e679bba8ce4866cb0e618ac547c244711b2'],
  ['sounds/lavender-cc0-sounds/bb - Smol Mechanisms (May 2021)/Click Button 4.wav', 'e14bc74d0fe963e8f4919f349645eeb352793585bff706b1bd257a7de3a09d46'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Classic Swish 2.wav', '713cd3b0c389b5650e665aa359f061033fdeb329b7e1e23a5b231629b5b97c59'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Swish 2.wav', '2d3574dfe8a9e170ce4f24c229f5f79b2687326da82ca1bd2496183724f3d26e'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Swish 6.wav', '685dace0d0dbe8760051878d846898678e91add72d9884e78a78f7fbe3b67c72'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_C4_med_01.wav', '3e88c006eef05e8f7891f8f6027042006199a4ec3b53a0ad7308f9782a52d4df'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_C4_soft_01.wav', '4d03d005166e8b366e6a983b7a4a89e0847e1d58a6d34dda35ddf74289cace94'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_G4_med_01.wav', '278e738d8214cdc192e63c3350b1e464a72c86dc135ddf0c5ce035569be66c71'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_G4_soft_01.wav', 'd3e23f018b091a60d91c3c93b38b605d02a9e26c7cf5830ffb866cfe84130cd0'],
  // For pop, tick and error. Chosen by name and set aside before anything was measured.
  ['Idiophones/Struck Idiophones/Claves/Legacy/claves_pp1.wav', '0e6cd83418789c62e53520f6e569a4875ceb57d1fb1e6c87ed113619a13ed64e'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_B2_soft_01.wav', '10e4a47853920c93423fd72f224e46bf1bce60319d5e7ae501d1b8431ec7d78a'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_F3_soft_01.wav', '6eb7ccf5fa10b1bdaf10f0cc7a50d8c42ef086636a9e88c6527fb3af58e5ee1f'],
  ['Idiophones/Struck Idiophones/Slit Drum/LogDrumHi_MedM_v2_rr1_Sum.wav', '8c4f61b36a13a8559f1777845ee9795bec52e07d2e86f05d50097bee6abd08b0'],
  ['Idiophones/Struck Idiophones/Slit Drum/LogDrumLo_MedM_v2_rr1_Sum.wav', '609a9ae5441a007371e0dc3120d7e6d4ad5d23073f5f4fb3f16d0dc08823dfc4'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click3_vl1.wav', 'b38a06f037de70bb2cf98fd89f06af8d104d4123773d2e625691189a67495be5'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click_pp_rr2.wav', '94db112d562381852c6f7356a85090db25980ec6c9f1dbda0615bafac0fad7db'],
  ['sounds/soundkit/sfx/clean-mouth-pop.wav', 'cfdcbe83afa6e81f0771a934f8dc135e7c5700cf95ee3bc014eea2dc9c75dd12'],
  ['sounds/soundkit/sfx/magic-potion-cork-pop.wav', '4a47b3f04cc8a5ed2de5d8dbf6ed2c70a44aa2135adcbc5ec115db6f94fe6c76'],
  ['sounds/soundkit/sfx/pop-lip-cork.wav', 'eb4dad12fd057f09cb87a34df9d663c65e39d2263f89bcd44ac9229cf7e6e529'],
];
/** What the tuner measured itself against. */
export const TUNED_ON: File[] = [
  ['sounds/lavender-cc0-sounds/bb - Keyboard Sounds (Mar 2021)/Model D - Switch 1.wav', '40343cdb37bbd0bc1db8f4bfde101db6c0634baa7626647525cc40023f0dc1a0'],
  ['sounds/lavender-cc0-sounds/bb - Keyboard Sounds (Mar 2021)/Model D - Switch 4.wav', '72321d30674254fec850accd76af8d19562d52fa977eee0aa65c8f44e5b7daa3'],
  ['sounds/lavender-cc0-sounds/bb - Keyboard Sounds (Mar 2021)/Model D - Switch 7.wav', '261e57a096cc6dee37b7429c32fd6e13423f7defbc2ab62c1c34ff2e76dccb48'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Gentle Swish.wav', '11d39fa96334ef67edd9ba8c09880b4eae1fb1d4bbfd978bf9a845bebffc5885'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Classic Swish 1.wav', '672db5f3decc2c6de750ac8d8d9095f9868c37d64af2ae518d0377c915ead1bd'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Classic Swish 3.wav', '09e4e4a44828a35a93a549bcc202cceb4f888d11d5f7f2cb30bd516d7659059d'],
  ['sounds/lavender-cc0-sounds/Micro Pack - Organic Wooshes/Swish 3.wav', '59461c4daac23f50ccacbe1bfe39e9df6afdd4ebf4de55c3ff68efa34a3ab379'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_F3_med_01.wav', 'a493b31ac2e588ed961c522a66b790acc584b59a08918bd7193d6e6fa8df4756'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_B4_med_01.wav', 'd676b76e3850d85333c85b1fc77d20f4524ff2e9e6f03551f52c5b22fbe8ab30'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_F5_med_01.wav', '430da3d4f0a323838b7495d9cc5a98bc3829e2f11be11335af526a48ea88b8e6'],
  ['Idiophones/Struck Idiophones/Claves/Legacy/claves_mf.wav', '7906ca75132d3374a00d12c23b030807107e4576716b6a437a9a6a8c7824b291'],
  ['Idiophones/Struck Idiophones/Claves/Legacy/claves_mp.wav', 'd2d6d73c5a91baa06f0a43af2f6fa11b3184c75b626fa4446e578b74d55a9ccc'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_G2_med_01.wav', 'e9c2d33b9f50f0689b349dc9aee20a5b621961cf8294abb5ac4ba5a4674bd7c2'],
  ['Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_G2_soft_01.wav', 'bb41b6fce6b5cf73086480754f83a4b33ae61a7e6f19c7e7ee3b01d0171e7f63'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click2_mp.wav', 'cfb04b07ceb70b6056ab1849cbbba53f658b4453982a6f44b4a05e19676361dd'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click3_vl2.wav', 'eb93ee3fa02d66588a48b34d8b686638dd4e90433c8c75f2397a3dbc35c61d10'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click_mp.wav', '00b76f9fe96c118f29dfc69866c12ec11f2e1264f6cb9c0b36912c2210b015fe'],
  ['Idiophones/Struck Idiophones/Woodblock/wood_click_pp_rr1.wav', '2c21a5de6f3ddd51ce851325ba6caa4a187422c51299da7b2fdc4f51ae5e9ee1'],
  ['sounds/cc0-motion/cc_pop_s.wav', '1ac632c2eea96257471d84cce3cf783b8d8cca3e8d6414536d191b34f4ff0497'],
  ['sounds/soundkit/sfx/crisp-mouth-pop.wav', '519e68e61436163eecd3c4fa27d3bf365638536f27a7a3e7a106ef35d7ce7ebf'],
  ['sounds/soundkit/sfx/lip-pop.wav', '33edbc0548ea95314027aad40ef4bb4df0559b6286c3267e264ac3ee739f8bc7'],
  ['sounds/soundkit/sfx/mouth-bubble-pop-2.wav', '9d9cc637680923f51ef3327e7cd62d0fcedc0919662d25945bf66f9e9cc0307b'],
  ['sounds/soundkit/sfx/short-pop.wav', '1752abd834a9068b0ab109026b720d2926ee54b08f6a8a5b8d24820eaca7b6c2'],
];

/** The name a recording has here: its file name without spaces. */
export const nameOf = (path: string) => path.split('/').pop()!.replace(/[^\w.#-]+/g, '_');

/** Put `files` into `folder`, unless they are there. */
export async function fetchRecordings(folder: string, files: File[]): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const right = (bytes: Buffer, sha256: string) => createHash('sha256').update(bytes).digest('hex') === sha256;
  await Promise.all(files.map(async ([path, sha256]) => {
    const file = join(folder, nameOf(path));
    if (existsSync(file) && right(readFileSync(file), sha256)) return;
    const pack = path.startsWith('sounds/') ? PACKS.sounds : PACKS.instruments;
    const answer = await fetch(`https://raw.githubusercontent.com/${pack}/${path.split('/').map(encodeURIComponent).join('/')}`);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (!right(bytes, sha256)) throw new Error(`${path} is not the file it was`);
    writeFileSync(file, bytes);
  }));
}
