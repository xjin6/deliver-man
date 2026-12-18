// The three silhouettes, colour pair and walking rhythm vary independently.
// Both the distant crowd and the skinned models use this same wardrobe.
const shirts = [
  0x667968,0x9cb4bf,0xdb875e,0xede4ca,0x4f627c,0xb66d66,
  0x385454,0xc4a776,0x8f7995,0xc97648,0x7396a0,0xebe6d7,
  0x7e4340,0x929988,0x518278,0x8698b6,0xeee4d5,0x815365,
  0xbe9760,0x536267,0x9eaa8d,0x57698a,0x779c9e,0xd2a073,
  0x98a9a6,0x875553,0x534350,0xa7887f,0x596646,0x50758f,
  0x2f3640,0x9c9087,0xb8554d,0xd1c29c,0x8d7972,0x574c3e,
];
const trousers = [0x394858,0x33343c,0x475763,0x736c5b,0x595647,0x263b49,0x403438];
const hair = [0x251d19,0x494138,0x2c1e1d,0x1c1a1a,0x513b35,0x3a2b24,0x302824];
const skin = [0xd5a987,0xc8936e,0xe6b795,0xc89378,0xbc885d,0xf1c69e,0xdeaf8f];
const stature = [0,.038,-.021,.067,-.04,.022,-.015,.012,-.048,.055,.012];

export function civilianPalette(variant=0) {
  const i = Number.isFinite(variant) ? Math.abs(Math.trunc(variant)) : 0;
  const height=[1.75,1.734,1.614][i%3]+stature[i%stature.length];
  return { shirt:shirts[i%shirts.length], pants:trousers[(i*5)%trousers.length],
    skin:skin[(i+Math.floor(i/3))%skin.length], hair:hair[i%hair.length], height };
}
