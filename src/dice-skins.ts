import { diceSkins, type DiceSkin, type PlayerColor } from "../server/tabletop";

// Original dice materials inspired by the collection references at:
// https://valorant-api.com/ and https://valorant.gs/collections/
type ThemeName = (Exclude<(typeof diceSkins)[number], { id: "classic" }>)["theme"];
type Pattern = "armor" | "gothic" | "lacquer" | "scales" | "reactor" | "roots" | "void" | "royal" | "circuit" | "runes" | "rings" | "spectrum" | "copper" | "orb" | "alien" | "water" | "camo" | "abyss" | "toy" | "frontier" | "blossom" | "storm" | "crystal" | "comic" | "arcade" | "ice" | "cloud" | "flowers";
type Theme = {
  pattern: Pattern;
  palette: readonly [string, string, string, string];
  metalness: number;
  roughness: number;
};
const themes: Record<ThemeName, Theme> = {
  prime: { pattern: "armor", palette: ["#eee9dd", "#352555", "#d4b161", "#87e3ff"], metalness: .65, roughness: .25 },
  reaver: { pattern: "gothic", palette: ["#241b37", "#090b12", "#a9a3b7", "#b581ff"], metalness: .55, roughness: .32 },
  oni: { pattern: "lacquer", palette: ["#7f2834", "#e9d8ae", "#bfa65d", "#79d3ac"], metalness: .25, roughness: .28 },
  elderflame: { pattern: "scales", palette: ["#38271f", "#151519", "#925e39", "#ff873f"], metalness: .15, roughness: .7 },
  ion: { pattern: "reactor", palette: ["#e6eff3", "#304456", "#a0b7c8", "#66d8ff"], metalness: .35, roughness: .22 },
  gaia: { pattern: "roots", palette: ["#e5dfd2", "#6e5545", "#ad9680", "#ef625e"], metalness: .05, roughness: .7 },
  singularity: { pattern: "void", palette: ["#1e202c", "#070911", "#555071", "#b589ff"], metalness: .6, roughness: .28 },
  sovereign: { pattern: "royal", palette: ["#eee9d8", "#625748", "#d2af62", "#a6c9ff"], metalness: .65, roughness: .25 },
  rgx: { pattern: "circuit", palette: ["#1d2923", "#101714", "#53695c", "#a1ff52"], metalness: .5, roughness: .28 },
  forsaken: { pattern: "runes", palette: ["#263b35", "#101c1b", "#7c9983", "#74efaa"], metalness: .5, roughness: .4 },
  glitchpop: { pattern: "circuit", palette: ["#2a234d", "#152b49", "#ff72cc", "#5ae5ff"], metalness: .35, roughness: .3 },
  origin: { pattern: "rings", palette: ["#252a27", "#111613", "#bca575", "#a4f5cd"], metalness: .8, roughness: .28 },
  spectrum: { pattern: "spectrum", palette: ["#f1efef", "#353b46", "#e85acf", "#6acbff"], metalness: .15, roughness: .2 },
  magepunk: { pattern: "copper", palette: ["#454442", "#232b2d", "#c98d57", "#6de7f3"], metalness: .75, roughness: .38 },
  chronovoid: { pattern: "orb", palette: ["#493124", "#1b191c", "#d6995b", "#ffc365"], metalness: .75, roughness: .22 },
  araxys: { pattern: "alien", palette: ["#716355", "#242725", "#b3a187", "#ff8063"], metalness: .8, roughness: .28 },
  neptune: { pattern: "water", palette: ["#308b9a", "#153e54", "#b6d1bc", "#8cfff0"], metalness: .2, roughness: .16 },
  recon: { pattern: "camo", palette: ["#68715b", "#333b33", "#a0a084", "#d1cc9a"], metalness: .25, roughness: .75 },
  prelude: { pattern: "abyss", palette: ["#282535", "#0c1117", "#6c6288", "#b66aff"], metalness: .55, roughness: .3 },
  blastx: { pattern: "toy", palette: ["#61a95c", "#65508c", "#e79b4a", "#d0ef79"], metalness: .05, roughness: .5 },
  protocol: { pattern: "armor", palette: ["#b9bdb6", "#303c40", "#626f72", "#f48070"], metalness: .6, roughness: .4 },
  frontier: { pattern: "frontier", palette: ["#634435", "#252d32", "#c19a6c", "#8edee9"], metalness: .65, roughness: .5 },
  prime2: { pattern: "armor", palette: ["#deded5", "#292d34", "#d4b86a", "#f5d77d"], metalness: .7, roughness: .22 },
  sentinels: { pattern: "crystal", palette: ["#d7d2c9", "#494741", "#d8b776", "#f7e5ab"], metalness: .55, roughness: .22 },
  mystbloom: { pattern: "blossom", palette: ["#e4c6d8", "#5b485f", "#d59f9f", "#ffb5f2"], metalness: .25, roughness: .25 },
  kuronami: { pattern: "storm", palette: ["#354353", "#141c26", "#98acb7", "#8de4f5"], metalness: .65, roughness: .32 },
  imperium: { pattern: "scales", palette: ["#356a53", "#17392f", "#ceac66", "#96eed0"], metalness: .5, roughness: .32 },
  ruination: { pattern: "gothic", palette: ["#243c38", "#0b1b1b", "#748b80", "#65f3bd"], metalness: .6, roughness: .38 },
  crisis: { pattern: "comic", palette: ["#d8e3cd", "#59665d", "#283a36", "#ebbf63"], metalness: .05, roughness: .8 },
  arcade: { pattern: "arcade", palette: ["#332f5d", "#151d36", "#f37b8c", "#66dcd7"], metalness: .25, roughness: .3 },
  overdrive: { pattern: "circuit", palette: ["#852f3d", "#261f29", "#d9bab0", "#ffad8f"], metalness: .65, roughness: .25 },
  cryostasis: { pattern: "ice", palette: ["#aec6c9", "#354b54", "#e5eff0", "#a6efff"], metalness: .3, roughness: .55 },
  celestial: { pattern: "cloud", palette: ["#31526b", "#182c45", "#d3b575", "#d5e7f4"], metalness: .25, roughness: .4 },
  sakura: { pattern: "flowers", palette: ["#eee3dc", "#645861", "#9b7080", "#e9a8bb"], metalness: .05, roughness: .55 },
  aristocrat: { pattern: "royal", palette: ["#405468", "#192b3c", "#c5ab78", "#e6d8b3"], metalness: .7, roughness: .32 },
};
const previews = new Map<DiceSkin, string>();
const images = new Map<string, Promise<HTMLImageElement | null>>();

export function diceSkinDetails(skin: DiceSkin) {
  return diceSkins.find(option => option.id === skin);
}
export function diceSkinMaterial(skin: DiceSkin) {
  const details = diceSkinDetails(skin);
  return details && "theme" in details ? themes[details.theme] : undefined;
}
export function automaticDiceNumberColor(color: number, skin: DiceSkin): PlayerColor {
  const theme = diceSkinMaterial(skin);
  const body = theme ? Number.parseInt(theme.palette[0].slice(1), 16) : color;
  const linear = (shift: number) => {
    const channel = ((body >> shift) & 255) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  };
  const threshold = theme ? .24 : .18;
  return linear(16) * .2126 + linear(8) * .7152 + linear(0) * .0722 < threshold ? "#fff6e5" : "#20170f";
}

function texture(theme: Theme, seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const [base, dark, trim, energy] = theme.palette;
  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const polygon = (points: number[][], fill: string, outline?: string) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 2; ctx.stroke(); }
  };
  const line = (points: number[][], color: string, width = 2, glow = false) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = glow ? 7 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  const circle = (x: number, y: number, radius: number, color: string, width = 2) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const petal = (x: number, y: number, radius: number) => {
    ctx.fillStyle = energy;
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(i * Math.PI * 2 / 5);
      ctx.beginPath();
      ctx.ellipse(0, -radius * .6, radius * .35, radius * .7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    circle(x, y, 2, trim, 3);
  };
  const gradient = ctx.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, base);
  gradient.addColorStop(1, dark);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalAlpha = .12;
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = random() > .5 ? "#fff" : "#000";
    ctx.fillRect(random() * 256, random() * 256, 1, 1);
  }
  ctx.globalAlpha = 1;

  switch (theme.pattern) {
    case "armor":
      polygon([[0, 0], [105, 0], [54, 91], [0, 178]], base, trim);
      polygon([[256, 0], [151, 0], [202, 91], [256, 178]], base, trim);
      polygon([[0, 256], [0, 190], [65, 118], [91, 151], [54, 256]], trim);
      polygon([[256, 256], [256, 190], [191, 118], [165, 151], [202, 256]], trim);
      line([[24, 20], [84, 20], [48, 80]], energy, 4, true);
      line([[232, 20], [172, 20], [208, 80]], energy, 4, true);
      for (let i = 0; i < 5; i++) line([[98 + i * 13, 225], [105 + i * 13, 210]], dark, 4);
      break;
    case "gothic":
      for (const x of [26, 230]) {
        line([[x, 256], [128, 38], [256 - x, 256]], trim, 5);
        line([[x, 0], [128, 220], [256 - x, 0]], energy, 2, true);
      }
      polygon([[95, 24], [128, 5], [161, 24], [128, 68]], dark, trim);
      for (let y = 76; y < 242; y += 42) line([[18, y], [49, y - 18], [34, y + 17]], trim);
      break;
    case "lacquer":
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 5; i++) {
        const y = 25 + i * 48;
        ctx.beginPath();
        ctx.moveTo(-20, y);
        ctx.bezierCurveTo(70, y - 50, 155, y + 70, 280, y - 20);
        ctx.strokeStyle = i % 2 ? trim : dark;
        ctx.lineWidth = i % 2 ? 3 : 12;
        ctx.stroke();
      }
      polygon([[0, 0], [80, 0], [0, 80]], theme.palette[1], trim);
      polygon([[256, 256], [176, 256], [256, 176]], theme.palette[1], trim);
      circle(128, 128, 46, energy, 3);
      break;
    case "scales":
    case "alien":
      for (let row = -1; row < 8; row++) for (let column = -1; column < 7; column++) {
        const x = column * 46 + (row % 2) * 23, y = row * 40;
        polygon([[x, y], [x + 23, y - 12], [x + 46, y], [x + 35, y + 27], [x + 23, y + 36], [x + 11, y + 27]], row % 2 ? base : dark, trim);
        if ((row + column) % 4 === 0) line([[x + 11, y + 6], [x + 23, y + 24], [x + 35, y + 6]], energy, 2, true);
      }
      if (theme.pattern === "alien") for (let y = 40; y < 240; y += 45) {
        line([[8, y], [72, y - 12]], energy, 4, true);
        line([[248, y], [184, y - 12]], energy, 4, true);
      }
      break;
    case "reactor":
    case "orb":
      for (const r of [48, 65, 92, 112]) circle(128, 128, r, r === 65 ? energy : trim, r === 65 ? 4 : 2);
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        line([[128 + Math.cos(angle) * 75, 128 + Math.sin(angle) * 75], [128 + Math.cos(angle) * 88, 128 + Math.sin(angle) * 88]], dark, 5);
      }
      for (const x of [12, 224]) polygon([[x, 30], [x + 20, 46], [x + 20, 210], [x, 226]], base, trim);
      circle(128, 128, 30, energy, 2);
      break;
    case "roots":
    case "frontier":
      for (let x = -30; x < 300; x += 28) {
        const points = Array.from({ length: 9 }, (_, i) => [x + Math.sin(i * 1.8 + x) * 14, i * 32]);
        line(points, trim, theme.pattern === "roots" ? 5 : 2);
      }
      if (theme.pattern === "roots") {
        for (const x of [34, 222]) line([[x, 256], [128, 180], [x, 64], [128, 8]], dark, 8);
        circle(128, 66, 17, energy, 9);
      } else {
        for (const y of [22, 234]) {
          line([[12, y], [244, y]], trim, 8);
          for (let x = 25; x < 250; x += 30) circle(x, y, 3, dark, 2);
        }
        line([[20, 40], [20, 216]], energy, 3, true);
      }
      break;
    case "void":
    case "crystal":
      for (let i = 0; i < 17; i++) {
        const x = random() * 256, y = random() * 256, r = 20 + random() * 50;
        polygon([[x, y - r], [x + r * .6, y], [x + r * .2, y + r], [x - r * .5, y + r * .4]], i % 3 ? dark : base, trim);
        line([[x, y - r], [x + r * .2, y + r]], energy, 2, true);
      }
      break;
    case "royal":
    case "runes":
      for (let i = 0; i < 6; i++) {
        const inset = i * 9;
        line([[inset, 0], [65 + inset, 64], [inset, 128], [65 + inset, 192], [inset, 256]], i % 2 ? trim : energy, 2);
        line([[256 - inset, 0], [191 - inset, 64], [256 - inset, 128], [191 - inset, 192], [256 - inset, 256]], trim, 2);
      }
      polygon([[128, 20], [152, 43], [128, 66], [104, 43]], dark, trim);
      polygon([[128, 190], [152, 213], [128, 236], [104, 213]], dark, energy);
      break;
    case "circuit":
    case "copper":
      for (let i = 0; i < 7; i++) {
        const y = 18 + i * 35, offset = i % 2 ? 60 : 24;
        line([[0, y], [offset, y], [offset + 22, y + 22], [190, y + 22], [220, y - 5], [256, y - 5]], i % 3 ? trim : energy, theme.pattern === "copper" ? 5 : 3, i % 3 === 0);
        circle(offset + 22, y + 22, 4, dark, 2);
      }
      for (const x of [15, 241]) for (const y of [15, 241]) circle(x, y, 5, trim, 3);
      break;
    case "rings":
      for (let i = 0; i < 5; i++) circle(i % 2 ? 256 : 0, i * 64, 80 + i * 7, trim, 3);
      for (const r of [40, 58, 88]) circle(128, 128, r, r === 58 ? energy : trim, 3);
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        line([[128 + Math.cos(a) * 94, 128 + Math.sin(a) * 94], [128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102]], energy, 2);
      }
      break;
    case "spectrum":
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 6; i++) {
        const color = ["#e67bac", "#e8aa63", "#ece284", "#87d5ac", "#80b7e5", "#b798e5"][i];
        line([[0, 40 + i * 9], [65, 40 + i * 9], [190, 180 + i * 9], [256, 180 + i * 9]], color, 5);
      }
      line([[18, 18], [238, 18], [238, 238], [18, 238], [18, 18]], dark, 3);
      break;
    case "water":
    case "cloud":
    case "storm":
      for (let i = 0; i < 10; i++) {
        const y = i * 30;
        ctx.beginPath();
        ctx.moveTo(-20, y);
        ctx.bezierCurveTo(60, y - 65, 148, y + 65, 280, y - 18);
        ctx.strokeStyle = i % 3 ? trim : energy;
        ctx.lineWidth = theme.pattern === "storm" ? 2 : 4;
        ctx.stroke();
      }
      if (theme.pattern === "water") for (let i = 0; i < 25; i++) circle(random() * 256, random() * 256, 2 + random() * 10, energy, 1);
      if (theme.pattern === "cloud") circle(190, 48, 23, trim, 9);
      if (theme.pattern === "storm") line([[194, 0], [160, 72], [190, 72], [72, 256], [110, 142], [79, 142]], energy, 4, true);
      break;
    case "camo":
      for (let i = 0; i < 55; i++) {
        const x = random() * 256, y = random() * 256;
        polygon([[x, y], [x + 26, y - 7], [x + 49, y + 13], [x + 38, y + 29], [x + 5, y + 36]], theme.palette[i % 3]);
      }
      line([[10, 10], [80, 10]], energy, 4);
      line([[246, 246], [176, 246]], energy, 4);
      break;
    case "abyss":
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.translate(128, 128);
        ctx.rotate(i * Math.PI / 4);
        line([[20, 10], [70, 20], [110, 0], [145, 40]], i % 2 ? trim : energy, 3, true);
        ctx.restore();
      }
      circle(128, 128, 45, energy, 5);
      circle(128, 128, 57, trim, 2);
      break;
    case "toy":
    case "arcade":
      for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
        const x = col * 64, y = row * 64;
        ctx.fillStyle = theme.palette[(row + col) % 3];
        ctx.fillRect(x + 3, y + 3, 58, 58);
        if (theme.pattern === "toy") circle(x + 32, y + 32, 14, energy, 4);
        else {
          polygon([[x + 16, y + 16], [x + 28, y + 16], [x + 28, y + 28], [x + 40, y + 28], [x + 40, y + 40], [x + 16, y + 40]], energy);
        }
      }
      break;
    case "blossom":
    case "flowers":
      line([[0, 230], [65, 190], [90, 110], [170, 65], [256, 25]], dark, 7);
      line([[65, 190], [26, 120]], trim, 3);
      line([[170, 65], [155, 10]], trim, 3);
      for (const [x, y, r] of [[31, 116, 14], [93, 108, 20], [170, 64, 17], [225, 36, 12], [65, 190, 15], [204, 212, 10]]) petal(x, y, r);
      if (theme.pattern === "blossom") {
        circle(128, 128, 104, trim, 3);
        for (let i = 0; i < 15; i++) circle(random() * 256, random() * 256, 2, energy);
      }
      break;
    case "comic":
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 9) for (let x = 0; x < 256; x += 9) circle(x, y, 1, trim, 1);
      polygon([[0, 0], [81, 0], [45, 85], [0, 100]], energy, dark);
      polygon([[256, 256], [170, 256], [209, 175], [256, 160]], energy, dark);
      line([[15, 120], [85, 103], [63, 153], [143, 162]], dark, 5);
      break;
    case "ice":
      for (let i = 0; i < 23; i++) {
        const x = random() * 256, y = random() * 256;
        line([[x - 30, y - 40], [x, y], [x + 20, y + 60]], i % 3 ? trim : energy, 1 + random() * 3);
        line([[x, y], [x + 35, y - 8]], trim);
      }
      for (const y of [15, 241]) line([[15, y], [241, y]], dark, 4);
      break;
  }
  const shine = ctx.createLinearGradient(0, 0, 256, 256);
  shine.addColorStop(0, "#ffffff25");
  shine.addColorStop(.45, "#ffffff00");
  shine.addColorStop(1, "#00000020");
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

export function diceSkinPreview(skin: DiceSkin) {
  const theme = diceSkinMaterial(skin);
  if (!theme) return undefined;
  const existing = previews.get(skin);
  if (existing) return existing;
  const seed = [...skin].reduce((hash, char) => Math.imul(hash, 31) + char.charCodeAt(0), 7);
  const url = texture(theme, seed).toDataURL("image/png");
  previews.set(skin, url);
  return url;
}

export function loadDiceSkinImage(skin: DiceSkin) {
  const url = diceSkinPreview(skin);
  if (!url) return Promise.resolve(null);
  const cached = images.get(url);
  if (cached) return cached;
  const image = new Image();
  const pending = new Promise<HTMLImageElement | null>(resolve => {
    image.onload = () => resolve(image);
    image.onerror = () => { images.delete(url); resolve(null); };
  });
  images.set(url, pending);
  image.src = url;
  return pending;
}
