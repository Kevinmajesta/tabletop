import { expireMahjongClaim, mahjongDeadline } from './mahjong.js';
import { expandRangkaiKataBoard } from './rangkai-kata.js';
import { linkedGameView, resolveMinigame, removeMinigameTokens, setCoopLink } from './minigame-links.js';
import { bridgeView, newBridge, updateBridge } from './shifting-bridge.js';
import { bridgeMap, type BridgeView } from './bridge-board.js';
import express from "express";
import { mapTileStore } from "./map-tiles.js";
import { migrateTriviaBoard, isTriviaAudio, isTriviaImage, readTriviaBank } from "./buzz-trivia.js";
import multer from "multer";
import { createServer } from "node:http";
import { randomBytes, randomUUID, randomInt } from "node:crypto";
import { Worker } from "node:worker_threads";
import { persistence } from "./persistence.js";
import { diceCase, equippedDiceSkin, grantDiceSpins, spinDiceCase, type DiceCase } from "./dice-case.js";
import { resources } from "./resources.js";
import { availableAllyBuffIds, toggleEffect, rollEffects, consumeEffects, MAX_ATTUNED, attunedCount } from "./effects.js";
import { castSpell, spellRoll, spellMech } from "./spell-cast.js";
import { bagItemFrom, compendiumItems } from "./compendium.js";
import { ITEM_BONUSES, type MagicItem } from "./characters.js";
import { DicePool } from "./dice-pool.js";
import { applyInitiative } from "./initiative.js";
import { adjustHealth, updatePrepared } from "./character-actions.js";
import compression from "compression";
import { readdir, stat, unlink } from "node:fs/promises";
import type { DiceRoll } from "./dice-physics.js";
import {
  newScene,
  MAX_SCENES,
  areaBounds,
  readMinigameArea,
  attachmentPartner,
  attachmentMoves,
  translatePartyGroup,
  isPlayerColor,
  resolveDiceColor,
  isDiceSkin,
  type DiceSkin,
  isErasableMark,
  type PlayerColor,
  type TokenStep,
  visible,
  blocked,
  blocksMovement,
  conditions,
  weathers,
  coneDefaults,
  PROP_MIN,
  offTableAllowed,
  addWalk,
  walkAllowed,
  canReachDoor,
  canRotateToken,
  canMoveToken,
  followThread,
  lampRadius,
  seesToken,
  PROP_MAX,
  type Scene,
  type BoardToken,
  type Mark,
} from "./tabletop.js";
import { monsters, monsterTokens, monsterImage } from "./monsters.js";
import {
  armMinefield,
  cellCenter,
  cellOf,
  clampArea,
  inArea,
  key as cellKey,
  mineInfo,
  mineKinds,
  minefieldView,
  newMinefield,
  normalizeMinefield,
  pokeCell,
  walkField,
  type Blast,
} from "./minefield.js";
import { altarRect, altarView, armAltar, DEFAULT_RECT, indexAt as altarIndexAt, newAltar, normalizeRect, placeRune, runes as altarRunes, SIZE as ALTAR_SIZE, type Difficulty, type Rune } from "./rune-altar.js";
import { bestiaryMonsters } from "./bestiary.js";
import {
  catalogFor,
  equipItem,
  validateBuild,
  startingCurrency,
  coinDenominations,
  type Currency,
  type Character,
} from "./characters.js";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import type { CoopWordPeerPointer, WordSearchPointer } from "./word-search-grid.js";
import { scoreAudio } from "./false-score.js";
import {
  gameKinds,
  gameCatalog,
  isOpenParty,
  newGame,
  gameView,
  isPosterUpload,
  gameAction,
  declareGame,
  closeMemoryMismatch,
  type Game,
  type GameKind,
} from "./minigames.js";
import { isCasino, casinoAction, casinoHasStake, cancelCasino, tickCasino } from './casino.js';
import {
  dedupeMembers,
  mergeMembers,
  removePartyMember,
  sameName,
  transferOwnership,
} from "./members.js";
import {
  addToLibrary,
  canUse,
  findLibraryItem,
  libraryCharacter,
  libraryView,
  seedLibrary,
  type LibraryItem,
} from "./library.js";
import {
  applyRest,
  restSummary,
  type RestKind,
  type RestResult,
} from "./rest.js";

type Member = { name: string; secret: string; dm?: true; status?: "afk" | "hand"; diceColor?: PlayerColor; diceNumberColor?: PlayerColor; pointerColor?: PlayerColor; diceSkin?: DiceSkin; diceCase?: DiceCase };
type Token = BoardToken;
type Message = {
  id: string;
  authorId?: string;
  whisperTo?: { id: string; name: string };
  name: string;
  text: string;
  time: number;
  kind: "chat" | "roll" | "system" | "status";
  roll?: Omit<DiceRoll, "frames">;
  // Senjata yang dipakai dan efek Weapon Mastery-nya (hanya roll serangan karakter).
  label?: string;
  mastery?: { name: string; note: string };
};
type Room = {
  id: string;
  title: string;
  dmKey: string;
  map: string | null;
  members: Record<string, Member>;
  removedMemberIds?: string[];
  tokens: Token[];
  messages: Message[];
  scenes?: Scene[];
  activeSceneId?: string;
  preparedSceneId?: string;
  // Split party: pemain yang dikirim ke scene selain scene utama (playerId -> sceneId).
  playerScenes?: Record<string, string>;
  shownImage?: string | null;
  ambience?: { url: string; name: string } | null;
  // Layar jeda/istirahat yang dinyalakan DM untuk semua orang di ruang.
  rest?: {
    kind: "pause" | "short" | "long" | "countdown";
    note: string;
    since: number;
    // Lama hitung mundur dalam detik (dipilih DM, 1–600). Tidak ada = 5 detik.
    seconds?: number;
  } | null;
  characters?: Character[];
  library?: LibraryItem[];
  // Gambar pilihan DM per jenis monster: token monster itu yang ditaruh berikutnya memakai gambar ini.
  monsterImages?: Record<string, string>;
  minigames?: Game[];
  portraits?: string[];
};
type SafeRoom = Omit<Room, "dmKey" | "members" | "removedMemberIds"> & {
  bridge: BridgeView | null;
  publishedSceneId?: string;
  pairedScene?: { id: string; name: string; aspect: number } | null;
  allyBuffs: string[];
  members: {
    id: string;
    name: string;
    online: boolean;
    dm: boolean;
    status?: "afk" | "hand";
  }[];
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(root, "data");
const uploadDir = path.join(dataDir, "uploads");
mkdirSync(uploadDir, { recursive: true });
const dbFile = path.join(dataDir, "rooms.json");
let rooms: Record<string, Room> = {};
let removedLegacyGames = false;
try {
  if (existsSync(dbFile)) rooms = JSON.parse(readFileSync(dbFile, "utf8"));
  for (const room of Object.values(rooms)) {
    for (const character of room.characters || [])
      character.currency ??= startingCurrency();
    const migratedScores = new Set<string>();
    room.minigames = (room.minigames || []).map((game) => {
      if (game.kind === "buzztrivia" && migrateTriviaBoard(game)) removedLegacyGames = true;
      if (["organseal", "bellconcert"].includes(String(game.kind))) {
        migratedScores.add(game.tokenId);
        removedLegacyGames = true;
        return newGame(game.tokenId, "falsescore");
      }
      return game;
    });
    const removed = new Set(
      (room.minigames || [])
        .filter((game) => !gameKinds.includes(game.kind))
        .map((game) => game.tokenId),
    );
    if (removed.size) removedLegacyGames = true;
    room.minigames = (room.minigames || []).filter((game) =>
      gameKinds.includes(game.kind),
    );
    for (const game of room.minigames)
      if (game.kind === "rangkai-kata" && expandRangkaiKataBoard(game)) removedLegacyGames = true;
    // Puzzle jigsaw versi lama (berpapan) punya bentuk data berbeda: kembalikan ke menunggu supaya dimulai ulang.
    for (const game of room.minigames)
      if (game.kind === "jigsaw" && game.jigsaw && !game.jigsaw.config) {
        delete game.jigsaw;
        game.phase = "waiting";
      }
    room.tokens = (room.tokens || []).filter((token) => !removed.has(token.id));
    for (const scene of room.scenes || [])
      scene.tokens = scene.tokens.filter((token) => !removed.has(token.id));
    for (const token of [...room.tokens, ...(room.scenes ?? []).flatMap(scene => scene.tokens)]) {
      if (migratedScores.has(token.id)) {
        token.minigame = "falsescore";
        token.name = gameCatalog.falsescore.name;
      }
    }
    // Anggota bernama sama yang menumpuk dari sesi-sesi lama digabung menjadi satu.
    if (dedupeMembers(room)) removedLegacyGames = true;
    // Gudang Token: data lama diisi dari token yang sudah ada di scene.
    if (seedLibrary(room)) removedLegacyGames = true;
    for (const item of room.library ?? []) {
      const character = libraryCharacter(room, item);
      if (character && item.characterId !== character.id) {
        item.characterId = character.id;
        removedLegacyGames = true;
      }
    }
  }
} catch (error) {
  console.error("Gagal membaca data ruang:", error);
  process.exit(1);
}

const campaignStorage = persistence(
  dbFile,
  () => rooms,
  (status) => {
    for (const socket of io.sockets.sockets.values())
      if (socket.data.roomId) socket.emit("campaign:saved", { status });
  },
);
const save = campaignStorage.save;
// Ditunda sampai modul selesai dimuat: save() memberi kabar lewat `io`, yang baru dibuat di bawah.
// Tanpa penundaan, data berisi minigame yang sudah dihapus membuat server crash saat startup.
if (removedLegacyGames) setImmediate(save);
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, () => {
    void campaignStorage
      .flush()
      .then(() => process.exit(0))
      .catch((error) => {
        console.error(error);
        process.exit(1);
      });
  });

const app = express();
const http = createServer(app);
const io = new Server(http, { maxHttpBufferSize: 1e6 });
app.use(compression());
app.use(express.json({ limit: "16kb" }));
app.get("/api/character-catalog", (_req, res) =>
  res.json(catalogFor({ ruleset: "srd-2024" })),
);
app.get("/api/item-compendium", (_req, res) => res.json(compendiumItems));
const tileCacheDir = path.join(dataDir, "map-tiles");
const mapTiles = mapTileStore(uploadDir, path.join(root, "public"), tileCacheDir);
app.use("/map-tiles", express.static(tileCacheDir, { maxAge: "1y", immutable: true, index: false }));
app.get("/api/map-image", async (req, res) => {
  if (typeof req.query.src !== "string") { res.status(400).json({ error: "Invalid map" }); return; }
  try {
    const info = await mapTiles.prepare(req.query.src);
    if (!info) { res.status(404).json({ error: "Map unavailable" }); return; }
    res.set("Cache-Control", "no-cache").json(info);
  } catch (error) {
    console.error("Map tiles unavailable:", error);
    res.status(503).json({ error: "Map tiles unavailable" });
  }
});
app.use("/uploads", express.static(uploadDir, { maxAge: "1d" }));
// Binary fetch endpoint: keep download-manager extensions from intercepting a
// direct MP3/WAV media URL. The browser player supplies the MIME type in memory.
app.get("/api/trivia-audio/:id/:format", (req, res) => {
  const url = `/uploads/${req.params.id}.${req.params.format}`;
  if (!isTriviaAudio(url) || !existsSync(path.join(uploadDir, path.basename(url)))) {
    res.status(404).json({ error: "Audio tidak ditemukan." }); return;
  }
  res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" });
  res.sendFile(path.basename(url), { root: uploadDir, maxAge: "1d" });
});
app.use(
  "/manual",
  express.static(path.join(root, "public", "manual"), { maxAge: "1d" }),
);
const tokenScreenDir = path.join(root, "token_screen");
app.use("/token_screen", express.static(tokenScreenDir, { maxAge: "1d" }));
app.get("/api/token-screen", async (_req, res) => {
  try {
    const portraits = (await readdir(tokenScreenDir))
      .filter((file) => /\.(png|jpe?g|webp|gif)$/i.test(file))
      .sort()
      .slice(0, 4);
    if (portraits.length !== 4) throw new Error();
    res.json({
      portraits: portraits.map(
        (file) => `/token_screen/${encodeURIComponent(file)}`,
      ),
    });
  } catch {
    res
      .status(500)
      .json({ error: "Folder token_screen harus berisi empat gambar." });
  }
});
const code = () => randomBytes(4).toString("hex").toUpperCase();
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const isDMName = (name: string) => /^dm\d*$/i.test(name.trim());
// ---------- Istirahat ----------
const hitDieOf = (character: Character) =>
  catalogFor(character.build).classes.find(
    (c) => c.index === character.build.classId,
  )?.hit_die || 8;
function pushRestMessage(room: Room, kind: RestKind, results: RestResult[]) {
  if (!results.length) return;
  room.messages.push({
    id: randomUUID(),
    name: kind === "long" ? "Long Rest" : "Short Rest",
    text: results.map(restSummary).join("\n"),
    time: Date.now(),
    kind: "system",
  });
  room.messages = room.messages.slice(-100);
}
// HP dan kondisi token mengikuti karakter yang terhubung.
function characterTokenHealth(character: Character) {
  return { hp: character.hp, maxHp: character.sheet.hp, conditions: character.conditions };
}

function syncCharacterTokens(room: Room) {
  for (const scene of room.scenes || [])
    for (const token of scene.tokens) {
      const linked = room.characters?.find((c) => c.id === token.characterId);
      if (linked) Object.assign(token, characterTokenHealth(linked));
    }
}
const admission = new Map<string, { start: number; count: number }>();
function admitted(key: string, limit: number) {
  const now = Date.now();
  for (const [id, entry] of admission)
    if (now - entry.start > 60000) admission.delete(id);
  const entry = admission.get(key) || { start: now, count: 0 };
  entry.count++;
  admission.set(key, entry);
  return entry.count <= limit;
}

app.post("/api/rooms", (req, res) => {
  if (!admitted(`create:${req.ip}`, 10)) {
    res
      .status(429)
      .json({ error: "Terlalu banyak ruang baru. Tunggu satu menit." });
    return;
  }
  const title = clean(req.body?.title, 60) || "Petualangan Baru";
  let id = code();
  while (rooms[id]) id = code();
  const dmKey = randomBytes(24).toString("hex");
  rooms[id] = {
    id,
    title,
    dmKey,
    map: null,
    members: {},
    tokens: [],
    messages: [],
  };
  save();
  res.json({ id, dmKey });
});

app.get("/api/rooms/:id", (req, res) => {
  const room = rooms[req.params.id.toUpperCase()];
  if (!room) {
    res.status(404).json({ error: "Ruang tidak ditemukan." });
    return;
  }
  res.json({ id: room.id, title: room.title });
});

// Scene yang dilihat seseorang. DM melihat scene yang sedang disiapkannya. Pemain melihat scene tempat ia dikirim
// (split party), atau scene utama bila belum pernah dikirim ke scene tertentu.
// view: scene pilihan satu jendela DM (layar terbelah); tanpa itu DM melihat scene yang sedang disiapkan.
function sceneFor(room: Room, dm = false, playerId = "", view?: string) {
  if (!room.scenes?.length) {
    const scene = newScene("Peta pertama", randomUUID());
    scene.map = room.map;
    scene.tokens = room.tokens;
    room.scenes = [scene];
    room.activeSceneId = scene.id;
  }
  room.preparedSceneId ||= room.activeSceneId;
  const own = !dm && playerId ? room.playerScenes?.[playerId] : undefined;
  const id = dm
    ? view && room.scenes.some((s) => s.id === view)
      ? view
      : room.preparedSceneId
    : own && room.scenes.some((s) => s.id === own)
      ? own
      : room.activeSceneId;
  const primary = room.scenes.find((s) => s.id === id) || room.scenes[0];
  // A player may open only the companion explicitly shared by their assigned scene.
  // Recheck every request so removing a pair immediately revokes the extra view.
  if (!dm && view && view === primary.pairedSceneId)
    return room.scenes.find(s => s.id === view) || primary;
  return primary;
}
// Pemain lain hanya menerima ping/penunjuk/penggaris dari scene yang sedang mereka lihat.
function inScene(
  room: Room,
  peer: { data: { isDM?: boolean; playerId?: string; viewSceneId?: string } },
  scene: Scene,
) {
  return (
    sceneFor(room, !!peer.data.isDM, peer.data.playerId || "", peer.data.viewSceneId).id === scene.id
  );
}
function safeRoom(room: Room, playerId = "", dm = false, view?: string): SafeRoom {
  const scene = sceneFor(room, dm, playerId, view);
  const paired = (dm || scene.id === sceneFor(room, false, playerId).id)
    ? room.scenes?.find(s => s.id === scene.pairedSceneId && s.id !== scene.id)
    : undefined;
  const tokens = scene.tokens
    .filter(
      (t) =>
        (!t.minigame || gameKinds.includes(t.minigame)) &&
        (dm ||
          (!t.hidden &&
            // Gambar di peta adalah bagian dari peta: selalu dikirim, tertutup lapisan gelap fog/vision di klien.
            (t.prop || t.ownerId === playerId || seesToken(t, scene, playerId)))),
    )
    .map((t) => ({
      ...t,
      ...(!dm && t.minigame ? { name: "???" } : {}),
      // AC dan bonus initiative monster adalah rahasia DM.
      ...(!dm && t.ownerId !== playerId
        ? { ac: undefined, initBonus: undefined }
        : {}),
      characterRevision: room.characters?.find((c) => c.id === t.characterId)
        ?.revision,
    }));
  const combatIds = scene.combat.ids.filter((id) =>
    tokens.some((t) => t.id === id),
  );
  const sceneView = {
    ...scene,
    shiftingBridge: undefined,
    pairedSceneId: paired?.id,
    tokens,
    // Lantai Jebakan: ranjau yang belum meledak hanya untuk GM; pemain baru melihat ladang setelah diaktifkan.
    minefield: scene.minefield && (dm || scene.minefield.armed) ? minefieldView(normalizeMinefield(scene.minefield), dm) : undefined,
    // Altar Rune: jawaban hanya untuk GM; pemain baru melihat altar setelah diaktifkan.
    runeAltar: scene.runeAltar && (dm || scene.runeAltar.armed) ? altarView(scene.runeAltar, dm, scene.grid) : undefined,
    ...(scene.walked
      ? { walked: Object.fromEntries(Object.entries(scene.walked).filter(([id]) => tokens.some((t) => t.id === id))) }
      : {}),
    marks: scene.marks.filter(
      (m) =>
        dm ||
        ["wall", "door", "window", "light", "reveal"].includes(m.kind) ||
        visible(m.a, scene, playerId),
    ),
    combat: {
      ...scene.combat,
      ids: combatIds,
      turn: combatIds.indexOf(scene.combat.ids[scene.combat.turn]),
    },
  };
  const connected = Array.from(io.sockets.sockets.values()).filter(
    (s) => s.data.roomId === room.id,
  );
  return {
    id: room.id,
    title: room.title,
    map: scene.map,
    bridge: scene.shiftingBridge ? bridgeView(scene.shiftingBridge, playerId) : null,
    shownImage: room.shownImage ?? null,
    ambience: room.ambience ?? null,
    // Hitung mundur yang sudah lewat (mis. server sempat mati) tidak ditampilkan lagi.
    rest:
      room.rest &&
      !(
        room.rest.kind === "countdown" &&
        Date.now() > room.rest.since + (room.rest.seconds ?? 5) * 1000 + countdownHoldMs
      )
        ? room.rest
        : null,
    library: libraryView(room, playerId, dm),
    tokens,
    messages: dm ? room.messages : room.messages.filter(message =>
      !message.whisperTo || message.authorId === playerId || message.whisperTo.id === playerId),
    ...(dm ? { coopLinks: (room.scenes || []).flatMap(s => s.tokens.flatMap(token => {
      const game = resolveMinigame(room.minigames || [], token.id);
      return game?.kind === "cooprooms" ? [{ tokenId: token.id, sessionTokenId: game.tokenId, name: token.name, sceneName: s.name }] : [];
    })) } : {}),
    minigames: (room.minigames || [])
      .filter(
        (game) =>
          gameKinds.includes(game.kind) &&
          (tokens.some((token) => token.id === game.tokenId) ||
            (resolveMinigame(room.minigames || [], game.tokenId)?.declaration &&
              resolveMinigame(room.minigames || [], game.tokenId)?.players.includes(playerId) &&
              scene.tokens.some((token) => token.id === game.tokenId))),
      )
      .flatMap((game) => { const view = linkedGameView(room.minigames || [], game, playerId, dm); return view ? [view] : []; }),
    activeSceneId: scene.id,
    publishedSceneId: room.activeSceneId,
    pairedScene: paired ? { id: paired.id, name: paired.name, aspect: paired.grid.width / paired.grid.height } : null,
    // Hanya DM yang melihat pemain mana sedang berada di scene mana.
    ...(dm ? { playerScenes: room.playerScenes || {} } : {}),
    scenes: dm
      ? room.scenes!.map((s) =>
          s.id === scene.id ? sceneView : { ...s, shiftingBridge: undefined, tokens: [], marks: [] },
        )
      : [sceneView],
    allyBuffs: availableAllyBuffIds(room.characters || []),
    characters: (room.characters || [])
      .filter((c) => dm || c.ownerId === playerId)
      .map((c) => ({
        ...c,
        sheet: {
          ...c.sheet,
          features: c.sheet.features.map((feature) => {
            if (feature.desc.some((text) => text.trim())) return feature;
            const entry = catalogFor({ ruleset: "srd-2024" }).traits.find(
              (trait) => trait.name === feature.name,
            );
            return entry ? { ...feature, desc: entry.desc || [] } : feature;
          }),
        },
      })),
    members: Object.entries(room.members).map(([id, member]) => ({
      id,
      name: member.name,
      online: connected.some((s) => s.data.playerId === id),
      dm: !!member.dm || isDMName(member.name) || connected.some((s) => s.data.playerId === id && s.data.isDM),
      diceColor: member.diceColor,
      diceNumberColor: member.diceNumberColor,
      diceSkin: equippedDiceSkin(member),
      ...((id === playerId || dm) ? { diceCase: { spins: member.diceCase?.spins ?? 0, inventory: member.diceCase?.inventory ?? {}, results: member.diceCase?.results ?? [] } } : {}),
      pointerColor: member.pointerColor,
      ...(member.status ? { status: member.status } : {}),
    })),
  };
}
const propMaxSize = 80;
const countdownHoldMs = 2_500;
const sentStates = new WeakMap<object, SafeRoom>();
const STRUCTURAL = new Set(["wall", "door", "window"]);
const MAX_STRUCTURAL = 5000;
// Daftar dinding bisa ribuan. Saat yang berubah hanya token, kirim scene tanpa marks (keepMarks) supaya
// pemain tidak menerima ulang ratusan KB tiap token digeser.
function slimScenes(previous: Scene[] | undefined, next: Scene[] | undefined) {
  if (!previous || !next) return next;
  return next.map((scene) => {
    const old = previous.find((s) => s.id === scene.id);
    if (!old || scene.marks.length < 50 || JSON.stringify(old.marks) !== JSON.stringify(scene.marks)) return scene;
    const { marks: _marks, ...rest } = scene;
    return { ...rest, keepMarks: true } as unknown as Scene;
  });
}
// ---------- Lantai Jebakan ----------
// Token yang baru meledak tidak bisa digerakkan pemiliknya sebentar, supaya seretan yang masih berjalan berhenti.
const mineLocks = new Map<string, number>();
function playerOwnsToken(room: Room, token: Pick<BoardToken, 'ownerId'>) {
  if (!Object.hasOwn(room.members, token.ownerId)) return false;
  const owner = room.members[token.ownerId];
  return !!owner && !owner.dm && !isDMName(owner.name);
}
function canMoveRoomToken(room: Room, token: BoardToken, playerId: string, dm: boolean) {
  return canMoveToken(token, playerId, dm, playerOwnsToken(room, token));
}
function mineTrip(scene: Scene, token: BoardToken, to: { x: number; y: number }, isDM: boolean, playerId: string, playerOwned = false) {
  const field = scene.minefield;
  if (!field?.armed || isDM || (token.ownerId !== playerId && !playerOwned) || token.prop || token.minigame) return null;
  return walkField(normalizeMinefield(field), scene.grid, token, to);
}
// Ledakan ranjau api: hanya animasi di peta. Damage tidak dihitung otomatis; GM memerankannya sendiri.
function mineBlast(room: Room, scene: Scene, blasts: Blast[]) {
  io.to(room.id).emit("mine:blast", { sceneId: scene.id, blasts: blasts.map((b) => ({ ...cellCenter(b.cell, scene.grid), kind: b.kind })) });
}
function broadcast(room: Room) {
  for (const socket of io.sockets.sockets.values())
    if (socket.data.roomId === room.id) {
      const next = safeRoom(room, socket.data.playerId, socket.data.isDM, socket.data.viewSceneId);
      const previous = sentStates.get(socket);
      if (!socket.data.patches || !previous || previous.id !== next.id)
        socket.emit("room:state", next);
      else {
        const patch: Record<string, unknown> = {};
        for (const key of Object.keys(next) as (keyof SafeRoom)[])
          if (JSON.stringify(previous[key]) !== JSON.stringify(next[key]))
            patch[key] = key === "scenes" ? slimScenes(previous.scenes, next.scenes) : next[key];
        if (Object.keys(patch).length)
          socket.emit("room:patch", { id: next.id, patch });
      }
      sentStates.set(socket, structuredClone(next));
    }
}
const mahjongTimers = new WeakMap<Game, ReturnType<typeof setTimeout>>();
function scheduleMahjongClaim(room: Room, game: Game) {
  const existing = mahjongTimers.get(game);
  if (existing) clearTimeout(existing);
  mahjongTimers.delete(game);
  const deadline = mahjongDeadline(game);
  if (!deadline) return;
  const timer = setTimeout(() => {
    if (rooms[room.id] !== room || !room.minigames?.includes(game)) return;
    if (expireMahjongClaim(game)) {
      save();
      broadcast(room);
    }
    scheduleMahjongClaim(room, game);
  }, Math.max(0, deadline - Date.now()));
  timer.unref();
  mahjongTimers.set(game, timer);
}
const boardFlushes = new Map<string, ReturnType<typeof setTimeout>>();
function flushBoardChanges(room: Room, delay = 100) {
  if (boardFlushes.has(room.id)) return;
  boardFlushes.set(
    room.id,
    setTimeout(() => {
      boardFlushes.delete(room.id);
      if (rooms[room.id] !== room) return;
      save();
      broadcast(room);
    }, delay),
  );
}
const dicePool = new DicePool(2);
// Roll terakhir dari sheet per karakter, untuk lempar ulang dengan Heroic Inspiration.
const lastSheetRolls = new Map<string, Record<string, unknown>>();
let activeSimulations = 0;
const pendingCallers = new Set<string>();
const jobs: { run: () => Promise<void> }[] = [];
function drainJobs() {
  while (activeSimulations < 2 && jobs.length) {
    const job = jobs.shift()!;
    activeSimulations++;
    void job.run().finally(() => {
      activeSimulations--;
      drainJobs();
    });
  }
}
function scheduleRoll(
  sides: number,
  count: number,
  modifier: number,
): Promise<DiceRoll> {
  return new Promise((resolve, reject) => {
    jobs.push({
      run: async () => {
        try {
          resolve(await physicalRoll(sides, count, modifier));
        } catch (error) {
          reject(error);
        }
      },
    });
    drainJobs();
  });
}

function physicalRoll(
  sides: number,
  count: number,
  modifier: number,
): Promise<DiceRoll> {
  return dicePool.roll(sides, count, modifier);
}

const undoStates = new Map<
  string,
  {
    scenes?: Scene[];
    characters?: Character[];
    activeSceneId?: string;
    preparedSceneId?: string;
    after: string;
  }
>();
const pendingExports = new Set<string>();
io.on("connection", (socket) => {
  socket.on("campaign:undo", (reply?: (result: unknown) => void) => {
    const room = rooms[socket.data.roomId];
    if (!room || !socket.data.isDM) {
      if (typeof reply === "function") reply({ error: "Hanya DM boleh undo." });
      return;
    }
    const previous = undoStates.get(room.id);
    if (!previous) {
      if (typeof reply === "function")
        reply({ error: "Belum ada aksi DM yang bisa di-undo." });
      return;
    }
    if (
      JSON.stringify({ scenes: room.scenes, characters: room.characters }) !==
      previous.after
    ) {
      if (typeof reply === "function")
        reply({
          error:
            "Campaign berubah setelah aksi itu. Undo dibatalkan agar perubahan pemain tidak tertimpa.",
        });
      return;
    }
    room.scenes = previous.scenes;
    const currentRevisions = new Map(
      (room.characters || []).map((c) => [c.id, c.revision]),
    );
    room.characters = previous.characters?.map((c) => ({
      ...c,
      revision: Math.max(c.revision, currentRevisions.get(c.id) || 0) + 1,
    }));
    if (previous.activeSceneId) room.activeSceneId = previous.activeSceneId;
    if (previous.preparedSceneId)
      room.preparedSceneId = previous.preparedSceneId;
    const active = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    room.map = active.map;
    room.tokens = active.tokens;
    undoStates.delete(room.id);
    save();
    broadcast(room);
    if (typeof reply === "function") reply({ ok: true });
  });
  socket.on("campaign:export", async (reply?: (result: unknown) => void) => {
    const room = rooms[socket.data.roomId];
    if (!room || !socket.data.isDM) {
      if (typeof reply === "function")
        reply({ error: "Hanya DM boleh export campaign." });
      return;
    }
    const { dmKey, members, removedMemberIds, ...campaign } = room;
    if (
      pendingExports.size >= 1 ||
      !admitted(`export:${socket.handshake.address}`, 2)
    ) {
      if (typeof reply === "function")
        reply({
          error:
            "Backup sedang berjalan atau terlalu sering. Tunggu satu menit.",
        });
      return;
    }
    pendingExports.add(room.id);
    const references = new Set<string>();
    for (const scene of room.scenes || []) {
      if (scene.map) references.add(scene.map);
      for (const token of scene.tokens) references.add(token.image);
    }
    if (room.map) references.add(room.map);
    if (room.shownImage) references.add(room.shownImage);
    for (const item of room.library || []) references.add(item.image);
    for (const game of room.minigames || []) {
      if (game.jigsaw?.config.image) references.add(game.jigsaw.config.image);
      if (game.jigsawSetup?.image) references.add(game.jigsawSetup.image);
      for (const image of game.posterImages ?? []) references.add(image);
      if (game.kind === 'buzztrivia' && game.trivia && 'bank' in game.trivia)
        for (const category of game.trivia.bank ?? []) for (const clue of category.clues) {
          if (clue.audio) references.add(clue.audio);
          if (clue.image) references.add(clue.image);
        }
    }
    try {
      const images = [];
      let total = 0;
      for (const url of references) {
        if (!url.startsWith("/uploads/")) continue;
        const size = (await stat(path.join(uploadDir, path.basename(url))))
          .size;
        if (total + size > 100 * 1024 * 1024)
          throw new Error("Backup gambar maksimal 100 MB.");
        const buffer = await import("node:fs/promises").then((fs) =>
          fs.readFile(path.join(uploadDir, path.basename(url))),
        );
        total += buffer.length;
        if (total > 100 * 1024 * 1024)
          throw new Error("Backup gambar maksimal 100 MB.");
        images.push({ url, data: buffer.toString("base64") });
      }
      if (typeof reply === "function") reply({ version: 1, campaign, images });
    } catch (error) {
      if (typeof reply === "function")
        reply({
          error: error instanceof Error ? error.message : "Export gagal.",
        });
    } finally {
      pendingExports.delete(room.id);
    }
  });
  socket.on(
    "character:action",
    (
      payload: unknown,
      reply?: (result: { ok?: boolean; id?: string; error?: string }) => void,
    ) => {
      const respond = (result: {
        ok?: boolean;
        id?: string;
        error?: string;
      }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object") {
        respond({ error: "Masuk ke ruang dulu." });
        return;
      }
      if (!admitted(`character:${socket.handshake.address}`, 100)) {
        respond({ error: "Terlalu banyak perubahan karakter." });
        return;
      }
      const p = payload as Record<string, unknown>;
      room.characters ||= [];
      let character = room.characters.find((c) => c.id === p.id);
      if (
        p.type !== "create" &&
        (!character ||
          (!socket.data.isDM && character.ownerId !== socket.data.playerId))
      ) {
        respond({ error: "Karakter tidak tersedia." });
        return;
      }
      if (p.type === "create" || p.type === "rebuild") {
        if (p.type === "create" && room.characters.length >= 100) {
          respond({ error: "Maksimal 100 karakter per campaign." });
          return;
        }
        if (p.type === "rebuild" && p.revision !== character!.revision) {
          respond({
            error: "Karakter berubah di perangkat lain. Buka ulang sheet.",
          });
          return;
        }
        const result = validateBuild(p.build);
        if (result.errors.length || !result.build || !result.sheet) {
          respond({ error: result.errors.join("\n") });
          return;
        }
        if (p.type === "create") {
          character = {
            id: randomUUID(),
            ownerId: socket.data.playerId,
            revision: 1,
            ruleset: result.build.ruleset || "srd-2014",
            build: result.build,
            sheet: result.sheet,
            currency: startingCurrency(result.sheet),
            hp: result.sheet.hp,
            tempHp: 0,
            slotsUsed: 0,
            spellSlotsUsed: {},
            deathSuccess: 0,
            deathFailure: 0,
            conditions: [],
          };
          room.characters.push(character);
        } else {
          const gainedHp = Math.max(0, result.sheet.hp - character!.sheet.hp);
          character!.ruleset = result.build.ruleset || "srd-2014";
          character!.build = result.build;
          character!.sheet = result.sheet;
          character!.hp = Math.min(character!.hp + gainedHp, result.sheet.hp);
          character!.slotsUsed = Math.min(
            character!.slotsUsed,
            result.sheet.slots,
          );
          character!.spellSlotsUsed = Object.fromEntries(
            Object.entries(result.sheet.slotsByLevel || {}).map(
              ([level, count]) => [
                level,
                Math.min(character!.spellSlotsUsed?.[level] || 0, count),
              ],
            ),
          );
          character!.revision++;
        }
      } else if (
        p.type === "health" ||
        p.type === "concentration" ||
        p.type === "prepared" ||
        p.type === "currency"
      ) {
        if (p.revision !== character!.revision) {
          respond({
            error: "Karakter berubah. Coba lagi dengan data terbaru.",
          });
          return;
        }
        try {
          if (p.type === "health") {
            if (p.kind !== "damage" && p.kind !== "heal")
              throw new Error("Pilih damage atau heal.");
            adjustHealth(character!, p.kind, p.amount as number);
          }
          if (p.type === "currency") {
            if (room.minigames?.some(game => casinoHasStake(game, character!.id)))
              throw new Error('Selesaikan atau batalkan taruhan kasino sebelum mengedit kantong.');
            const submitted = p.currency as Record<string, unknown> | null;
            if (
              !submitted ||
              typeof submitted !== "object" ||
              Array.isArray(submitted) ||
              Object.keys(submitted).length !== coinDenominations.length ||
              coinDenominations.some(
                (coin) =>
                  !Object.hasOwn(submitted, coin) ||
                  typeof submitted[coin] !== "number" ||
                  !Number.isSafeInteger(submitted[coin]) ||
                  (submitted[coin] as number) < 0,
              )
            )
              throw new Error(
                "Saldo koin harus bilangan bulat aman minimal 0 untuk CP, SP, EP, GP, dan PP.",
              );
            character!.currency = Object.fromEntries(
              coinDenominations.map((coin) => [coin, submitted[coin]]),
            ) as Currency;
          }
          if (p.type === "prepared") updatePrepared(character!, p.spells);
          if (p.type === "concentration") {
            const id = clean(p.spell, 120);
            const spell = catalogFor({ ruleset: "srd-2024" }).spells.find(
              (s) => s.index === id,
            );
            if (
              id &&
              // Cantrip selalu siap dipakai, jadi juga boleh jadi concentration.
              ((!character!.sheet.prepared.includes(id) &&
                !character!.sheet.cantrips.includes(id)) ||
                !(spell as typeof spell & { concentration?: boolean })
                  ?.concentration)
            )
              throw new Error("Pilih spell concentration yang prepared.");
            character!.concentration = id;
            character!.concentrationSaveDC = undefined;
          }
        } catch (error) {
          respond({
            error: error instanceof Error ? error.message : "Perubahan gagal.",
          });
          return;
        }
        character!.revision++;
      } else if (p.type === "cast") {
        const result = castSpell(character!, String(p.spell ?? ""), Number(p.slot) || 0, p.ritual === true);
        if ("error" in result) {
          respond({ error: result.error });
          return;
        }
        room.messages.push({ id: randomUUID(), authorId: character!.ownerId, name: character!.sheet.name, text: result.note, time: Date.now(), kind: "system" });
        room.messages = room.messages.slice(-100);
        character!.revision++;
      } else if (p.type === "bag") {
        // Tas karakter: tambah (compendium/katalog/kustom), ubah jumlah, hapus, atau beri ke karakter lain.
        const bag = [...(character!.bag || [])];
        const op = String(p.op);
        const at = bag.findIndex((i) => i.id === p.itemId);
        if (op === "add") {
          const item = bagItemFrom((p.item || {}) as Record<string, unknown>, randomUUID());
          if (!item) { respond({ error: "Isi nama barang." }); return; }
          const same = bag.find((i) => i.name === item.name && i.heal === item.heal && i.desc === item.desc);
          if (same) same.count = Math.min(99, same.count + item.count);
          else {
            if (bag.length >= 60) { respond({ error: "Tas penuh (maksimal 60 jenis barang)." }); return; }
            bag.push(item);
          }
          room.messages.push({ id: randomUUID(), authorId: character!.ownerId, name: character!.sheet.name, text: `🎒 Mendapat ${item.count}× ${item.name}.`, time: Date.now(), kind: "system" });
          room.messages = room.messages.slice(-100);
        } else if (op === "count" || op === "remove") {
          if (at < 0) { respond({ error: "Barang tidak ada." }); return; }
          const count = op === "remove" ? 0 : Math.max(0, Math.min(99, Math.trunc(Number(p.count))));
          if (count) bag[at] = { ...bag[at], count };
          else bag.splice(at, 1);
        } else if (op === "give") {
          const target = room.characters.find((c) => c.id === p.to);
          if (at < 0 || !target || target.id === character!.id) { respond({ error: "Pilih barang dan karakter tujuan." }); return; }
          const count = Math.max(1, Math.min(bag[at].count, Math.trunc(Number(p.count) || 1)));
          const moved = { ...bag[at], id: randomUUID(), count };
          const targetBag = [...(target.bag || [])];
          const same = targetBag.find((i) => i.name === moved.name && i.heal === moved.heal && i.desc === moved.desc);
          if (same) same.count = Math.min(99, same.count + count);
          else targetBag.push(moved);
          target.bag = targetBag;
          target.revision++;
          if (bag[at].count - count > 0) bag[at] = { ...bag[at], count: bag[at].count - count };
          else bag.splice(at, 1);
          room.messages.push({ id: randomUUID(), authorId: character!.ownerId, name: character!.sheet.name, text: `🎒 Memberi ${count}× ${moved.name} ke ${target.sheet.name}.`, time: Date.now(), kind: "system" });
          room.messages = room.messages.slice(-100);
        } else {
          respond({ error: "Aksi tas tidak dikenal." });
          return;
        }
        character!.bag = bag;
        if (!bag.length) delete character!.bag;
        character!.revision++;
      } else if (p.type === "inspiration") {
        // Heroic Inspiration: pemilik atau DM menandai punya/tidak.
        character!.heroicInspiration = p.on === true;
        if (!character!.heroicInspiration) delete character!.heroicInspiration;
        room.messages.push({ id: randomUUID(), authorId: character!.ownerId, name: character!.sheet.name, text: p.on === true ? "✨ Mendapat Heroic Inspiration." : "Heroic Inspiration dilepas.", time: Date.now(), kind: "system" });
        room.messages = room.messages.slice(-100);
        character!.revision++;
      } else if (p.type === "item") {
        // Item sihir & modifier: tambah/ubah, nyala/mati, hapus. Attunement maksimal 3 item aktif.
        const items = [...(character!.items || [])];
        const op = String(p.op);
        const id = typeof p.itemId === "string" ? p.itemId : "";
        const at = items.findIndex((i) => i.id === id);
        if (op === "remove") {
          if (at < 0) { respond({ error: "Item tidak ada." }); return; }
          items.splice(at, 1);
        } else if (op === "toggle") {
          if (at < 0) { respond({ error: "Item tidak ada." }); return; }
          items[at] = { ...items[at], active: !items[at].active };
        } else if (op === "save") {
          const src = (p.item || {}) as Record<string, unknown>;
          const name = clean(src.name, 60);
          if (!name) { respond({ error: "Isi nama item." }); return; }
          const item: MagicItem = { id: at >= 0 ? id : randomUUID(), name, active: at >= 0 ? items[at].active : true };
          if (src.attune === true) item.attune = true;
          if (typeof src.weapon === "string" && character!.sheet.attacks.some((a) => a.id === src.weapon)) item.weapon = src.weapon;
          for (const k of ITEM_BONUSES) {
            const v = Number(src[k]);
            if (Number.isInteger(v) && v !== 0) item[k] = Math.max(-10, Math.min(10, v));
          }
          if (at >= 0) items[at] = item;
          else {
            if (items.length >= 30) { respond({ error: "Maksimal 30 item." }); return; }
            items.push(item);
          }
        } else {
          respond({ error: "Aksi item tidak dikenal." });
          return;
        }
        if (attunedCount(items) > MAX_ATTUNED) {
          respond({ error: `Attunement maksimal ${MAX_ATTUNED} item. Matikan item attuned lain dulu.` });
          return;
        }
        character!.items = items;
        if (!items.length) delete character!.items;
        character!.revision++;
      } else if (p.type === "effect") {
        // Saklar efek (Rage, Reckless Attack): dicatat di chat supaya semua tahu.
        const result = toggleEffect(character!, String(p.effect), p.on === true, (sides) => randomInt(1, sides + 1), room.characters || []);
        if ("error" in result) {
          respond({ error: result.error });
          return;
        }
        if (result.note) {
          room.messages.push({ id: randomUUID(), authorId: character!.ownerId, name: character!.sheet.name, text: result.note, time: Date.now(), kind: "system" });
          room.messages = room.messages.slice(-100);
        }
        character!.revision++;
      } else if (p.type === "rest") {
        if (p.revision !== character!.revision) {
          respond({ error: "Sheet berubah. Coba lagi." });
          return;
        }
        if (p.rest !== "short" && p.rest !== "long") {
          respond({ error: "Pilih short atau long rest." });
          return;
        }
        // Seperti tombol rest di sheet Roll20: pulihkan otomatis, Short Rest boleh langsung memakai Hit Dice,
        // lalu tulis ringkasannya di chat.
        const hitDice =
          typeof p.hitDice === "number" && Number.isInteger(p.hitDice)
            ? Math.max(0, Math.min(20, p.hitDice))
            : 0;
        const result = applyRest(character!, p.rest, {
          hitDice,
          die: hitDieOf(character!),
          roll: (sides) => randomInt(1, sides + 1),
        });
        pushRestMessage(room, p.rest, [result]);
        character!.revision++;
      } else if (p.type === "hitdie") {
        if (p.revision !== character!.revision) {
          respond({ error: "Sheet berubah. Coba lagi." });
          return;
        }
        const left =
          character!.sheet.level -
          (character!.resourcesUsed?.["hit-dice"] || 0);
        const die =
          catalogFor(character!.build).classes.find(
            (c) => c.index === character!.build.classId,
          )?.hit_die || 8;
        if (left < 1 || character!.hp >= character!.sheet.hp) {
          respond({ error: left < 1 ? "Hit Dice habis." : "HP sudah penuh." });
          return;
        }
        const rolled = randomInt(1, die + 1);
        const healed = Math.max(1, rolled + character!.sheet.modifiers.con);
        character!.hp = Math.min(character!.sheet.hp, character!.hp + healed);
        character!.resourcesUsed ||= {};
        character!.resourcesUsed["hit-dice"] =
          (character!.resourcesUsed["hit-dice"] || 0) + 1;
        room.messages.push({
          id: randomUUID(),
          name: character!.sheet.name,
          authorId: character!.ownerId,
          text: `Hit Die d${die}: ${rolled}${character!.sheet.modifiers.con >= 0 ? "+" : ""}${character!.sheet.modifiers.con} → pulih ${healed} HP (${character!.hp}/${character!.sheet.hp})`,
          time: Date.now(),
          kind: "roll",
        });
        room.messages = room.messages.slice(-100);
        character!.revision++;
      } else if (p.type === "resources") {
        if (p.revision !== character!.revision) {
          respond({
            error: "Karakter berubah. Coba lagi dengan data terbaru.",
          });
          return;
        }
        for (const key of [
          "hp",
          "tempHp",
          "slotsUsed",
          "deathSuccess",
          "deathFailure",
        ] as const)
          if (
            typeof p[key] === "number" &&
            Number.isInteger(p[key]) &&
            Number.isFinite(p[key])
          )
            character![key] = Math.max(
              0,
              Math.min(
                key === "hp"
                  ? character!.sheet.hp
                  : key === "slotsUsed"
                    ? character!.sheet.slots
                    : key.startsWith("death")
                      ? 3
                      : 999,
                p[key] as number,
              ),
            );
        if (p.spellSlotsUsed && typeof p.spellSlotsUsed === "object") {
          const submitted = p.spellSlotsUsed as Record<string, unknown>;
          character!.spellSlotsUsed ||= {};
          for (const [level, count] of Object.entries(
            character!.sheet.slotsByLevel || {},
          )) {
            const value = submitted[level];
            if (typeof value === "number" && Number.isInteger(value))
              character!.spellSlotsUsed[level] = Math.max(
                0,
                Math.min(count, value),
              );
          }
        }
        if (p.resourcesUsed && typeof p.resourcesUsed === "object") {
          character!.resourcesUsed ||= {};
          for (const resource of resources(
            character!.build,
            character!.sheet,
          )) {
            const value = (p.resourcesUsed as Record<string, unknown>)[
              resource.id
            ];
            if (typeof value === "number" && Number.isInteger(value))
              character!.resourcesUsed[resource.id] = Math.max(
                0,
                Math.min(resource.max, value),
              );
          }
        }
        character!.revision++;
      } else if (p.type === "equip") {
        if (p.revision !== character!.revision) {
          respond({ error: "Karakter berubah. Coba lagi dengan data terbaru." });
          return;
        }
        try {
          equipItem(character!, p.item, p.on);
        } catch (error) {
          respond({ error: error instanceof Error ? error.message : "Gagal mengubah equipment." });
          return;
        }
        character!.revision++;
      } else if (p.type === "link") {
        const token = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId).tokens.find((t) => t.id === p.tokenId);
        if (
          !token ||
          (!socket.data.isDM && token.ownerId !== socket.data.playerId) ||
          token.ownerId !== character!.ownerId
        ) {
          respond({ error: "Token dan karakter harus dimiliki pemain sama." });
          return;
        }
        token.characterId = character!.id;
        const item = findLibraryItem(room, token);
        if (item) item.characterId = character!.id;
      } else if (p.type === "delete") {
        if (room.minigames?.some(game => casinoHasStake(game, character!.id))) {
          respond({ error: 'Selesaikan atau batalkan taruhan karakter sebelum menghapusnya.' });
          return;
        }
        // Hapus karakter: DM atau pemiliknya (dicek di atas). Token yang tertaut tetap di peta, hanya lepas dari sheet.
        room.characters = room.characters.filter((c) => c.id !== character!.id);
        for (const scene of room.scenes || [])
          for (const token of scene.tokens)
            if (token.characterId === character!.id) delete token.characterId;
        for (const item of room.library ?? [])
          if (item.characterId === character!.id) delete item.characterId;
      } else if (p.type === "unlink") {
        const token = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId).tokens.find((t) => t.id === p.tokenId);
        if (
          !token ||
          token.characterId !== character!.id ||
          (!socket.data.isDM && token.ownerId !== socket.data.playerId)
        ) {
          respond({ error: "Token tidak tersedia." });
          return;
        }
        delete token.characterId;
        const item = findLibraryItem(room, token);
        if (item?.characterId === character!.id && !(room.scenes ?? []).some(scene => scene.tokens.some(other =>
          other.characterId === character!.id && other.ownerId === item.ownerId && other.image === item.image,
        ))) delete item.characterId;
      } else {
        respond({ error: "Aksi karakter tidak dikenal." });
        return;
      }
      syncCharacterTokens(room);
      save();
      broadcast(room);
      respond({ ok: true, id: character!.id });
    },
  );
  socket.on(
    "tabletop:action",
    (
      payload: unknown,
      reply?: (result: { ok?: boolean; error?: string }) => void,
    ) => {
      const fail = (error: string) => {
        if (typeof reply === "function") reply({ error });
      };
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object") {
        fail("Masuk ke ruang dulu.");
        return;
      }
      if (!admitted(`tabletop:${socket.handshake.address}`, 180)) {
        fail("Terlalu banyak perubahan. Tunggu sebentar.");
        return;
      }
      const p = payload as Record<string, unknown>;
      const dm = socket.data.isDM;
      const scene = sceneFor(room, dm, socket.data.playerId, socket.data.viewSceneId);
      if (p.sceneId !== scene.id) {
        fail("Scene sudah berganti. Coba lagi.");
        return;
      }
      const beforeUndo = dm
        ? structuredClone({
            scenes: room.scenes,
            characters: room.characters,
            activeSceneId: room.activeSceneId,
            preparedSceneId: room.preparedSceneId,
          })
        : undefined;
      const number = (value: unknown, min: number, max: number) =>
        typeof value === "number" && Number.isFinite(value)
          ? Math.max(min, Math.min(max, value))
          : undefined;
      const point = (value: unknown) => {
        if (!value || typeof value !== "object") return undefined;
        const v = value as Record<string, unknown>,
          x = number(v.x, 0, 100),
          y = number(v.y, 0, 100);
        return x === undefined || y === undefined ? undefined : { x, y };
      };
      const lampPatch = (src: Record<string, unknown>): Partial<Mark> => ({
        ...(typeof src.radius === "number" && src.radius >= 1 && src.radius <= 500 ? { radius: src.radius } : {}),
        ...(typeof src.off === "boolean" ? { off: src.off } : {}),
      });
      if (p.type === "grid") {
        if (!dm) {
          fail("Hanya DM bisa mengatur grid.");
          return;
        }
        for (const [key, min, max] of [
          ["columns", 4, 300],
          ["distance", 0.1, 1000],
          ["width", 1, 20000],
          ["height", 1, 20000],
          ["offsetX", 0, 99],
          ["offsetY", 0, 99],
        ] as const) {
          const value = number(p[key], min, max);
          if (value !== undefined)
            scene.grid[key] = key === "columns" ? Math.round(value) : value;
        }
        if (p.unit === "ft" || p.unit === "m") scene.grid.unit = p.unit;
        if (p.diagonal === "grid" || p.diagonal === "euclidean")
          scene.grid.diagonal = p.diagonal;
        const mapScale = number(p.mapScale, 0.5, 4);
        if (mapScale !== undefined) scene.mapScale = mapScale;
      } else if (p.type === "scene:create") {
        if (!dm) {
          fail("Hanya DM bisa membuat scene.");
          return;
        }
        if (room.scenes!.length >= MAX_SCENES) {
          fail(`Campaign sudah mencapai batas ${MAX_SCENES} scene.`);
          return;
        }
        const created = newScene(
          clean(p.name, 60) || "Scene baru",
          randomUUID(),
        );
        room.scenes!.push(created);
        if (socket.data.viewSceneId) socket.data.viewSceneId = created.id;
        else room.preparedSceneId = created.id;
      } else if (p.type === "scene:rename") {
        // Ganti nama scene mana pun dari menu scene (tidak harus scene yang sedang dibuka).
        const target = room.scenes!.find((s) => s.id === p.id);
        const name = clean(p.name, 60);
        if (!dm || !target || !name) {
          fail("Nama scene tidak boleh kosong.");
          return;
        }
        target.name = name;
      } else if (p.type === "scene:reorder") {
        // Urutkan scene di menu scene (seret-lepas). Harus berisi semua scene yang ada, masing-masing sekali.
        const ids = Array.isArray(p.ids) ? p.ids.filter((id): id is string => typeof id === "string") : [];
        const current = room.scenes!.map((s) => s.id);
        if (!dm || ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((id) => current.includes(id))) {
          fail("Urutan scene tidak valid.");
          return;
        }
        room.scenes = ids.map((id) => room.scenes!.find((s) => s.id === id)!);
      } else if (p.type === "scene:delete") {
        // Hapus scene dari menu scene. Scene utama pemain dan scene tempat pemain dipisahkan dilindungi,
        // supaya tidak ada pemain yang tiba-tiba berada di scene yang hilang. Bisa dibatalkan lewat Undo.
        const target = room.scenes!.find((s) => s.id === p.id);
        if (!dm || !target) {
          fail("Scene tidak tersedia.");
          return;
        }
        if (room.minigames?.some(game => target.tokens.some(token => token.id === game.tokenId) && casinoHasStake(game))) {
          fail('Selesaikan atau batalkan taruhan kasino di scene ini sebelum menghapusnya.');
          return;
        }
        if (room.scenes!.length <= 1) {
          fail("Scene terakhir tidak bisa dihapus.");
          return;
        }
        if (target.id === room.activeSceneId) {
          fail("Ini scene utama pemain. Kirim semua pemain ke scene lain dulu.");
          return;
        }
        if (Object.values(room.playerScenes || {}).includes(target.id)) {
          fail("Masih ada pemain di scene ini. Pindahkan mereka dulu.");
          return;
        }
        room.scenes = room.scenes!.filter((s) => s.id !== target.id);
        for (const remaining of room.scenes) if (remaining.pairedSceneId === target.id) delete remaining.pairedSceneId;
        // GM yang sedang membuka scene itu pindah ke scene utama.
        if (room.preparedSceneId === target.id) room.preparedSceneId = room.activeSceneId;
        if (socket.data.viewSceneId === target.id) socket.data.viewSceneId = room.activeSceneId;
      } else if (p.type === "scene:activate") {
        if (!dm || !room.scenes!.some((s) => s.id === p.id)) {
          fail("Scene tidak tersedia.");
          return;
        }
        // Jendela layar terbelah memilih scene-nya sendiri tanpa mengubah jendela DM lain.
        if (socket.data.viewSceneId) socket.data.viewSceneId = p.id as string;
        else room.preparedSceneId = p.id as string;
      } else if (p.type === "scene:pair") {
        if (!dm) { fail("Hanya DM bisa memilih dua map."); return; }
        if (p.id === null) delete scene.pairedSceneId;
        else if (typeof p.id === 'string' && p.id !== scene.id && room.scenes!.some(s => s.id === p.id))
          scene.pairedSceneId = p.id;
        else { fail("Pilih scene lain untuk map pendamping."); return; }
      } else if (p.type === "scene:publish") {
        if (!dm) {
          fail("Hanya DM bisa menerbitkan scene.");
          return;
        }
        // Kirim ke semua pemain: jadi scene utama dan party disatukan lagi.
        room.activeSceneId = scene.id;
        delete room.playerScenes;
      } else if (p.type === "scene:send") {
        // Split party: kirim pemain tertentu saja ke scene yang sedang disiapkan DM.
        const ids = Array.isArray(p.players)
          ? [
              ...new Set(
                p.players.filter(
                  (id): id is string =>
                    typeof id === "string" && !!room.members[id],
                ),
              ),
            ]
          : [];
        if (!dm || !ids.length) {
          fail("Pilih minimal satu pemain untuk dikirim.");
          return;
        }
        const map = (room.playerScenes ??= {});
        for (const id of ids) {
          if (scene.id === room.activeSceneId) delete map[id];
          else map[id] = scene.id;
        }
        if (!Object.keys(map).length) delete room.playerScenes;
      } else if (p.type === "image:show") {
        const allowedImages = new Set(
          room
            .scenes!.flatMap((s) => [s.map, ...s.tokens.map((t) => t.image)])
            .filter((url): url is string => !!url),
        );
        if (!dm || typeof p.url !== "string" || !allowedImages.has(p.url)) {
          fail("Hanya DM bisa menampilkan gambar.");
          return;
        }
        room.shownImage = p.url;
      } else if (p.type === "audio:stop") {
        if (!dm) {
          fail("Hanya DM bisa menghentikan audio.");
          return;
        }
        room.ambience = null;
      } else if (p.type === "rest:start") {
        if (
          !dm ||
          (p.kind !== "pause" &&
            p.kind !== "short" &&
            p.kind !== "long" &&
            p.kind !== "countdown")
        ) {
          fail("Hanya DM bisa menjeda permainan.");
          return;
        }
        const seconds =
          p.kind === "countdown"
            ? Math.round(Math.max(1, Math.min(600, Number(p.seconds) || 5)))
            : undefined;
        room.rest = {
          kind: p.kind,
          note: clean(p.note, 140),
          since: Date.now(),
          ...(seconds ? { seconds } : {}),
        };
        // Short/Long Rest dari menu Jeda hanya layar suasana; pemulihan HP/slot lewat tombol rest di sheet karakter.
        // Hitung mundur (lama dipilih DM): setelah 0 dan "Waktu habis!" sebentar, lapisan hilang sendiri untuk semua.
        if (p.kind === "countdown") {
          const since = room.rest.since;
          setTimeout(() => {
            if (room.rest?.kind !== "countdown" || room.rest.since !== since)
              return;
            room.rest = null;
            save();
            broadcast(room);
          }, seconds! * 1000 + countdownHoldMs);
        }
      } else if (p.type === "rest:end") {
        if (!dm) {
          fail("Hanya DM bisa melanjutkan permainan.");
          return;
        }
        room.rest = null;
      } else if (p.type === "image:hide") {
        if (!dm) {
          fail("Hanya DM bisa menutup tayangan.");
          return;
        }
        room.shownImage = null;
      } else if (p.type === "scene:settings") {
        if (!dm) {
          fail("Hanya DM bisa mengatur visibilitas.");
          return;
        }
        for (const key of ["fog", "vision", "daylight"] as const)
          if (typeof p[key] === "boolean") scene[key] = p[key];
        // Penghitung jarak tempuh: mematikannya sekaligus menghapus hitungan.
        if (typeof p.walkMeter === "boolean") {
          if (p.walkMeter) scene.walkMeter = true;
          else { delete scene.walkMeter; delete scene.walked; delete scene.walkLimit; }
        }
        // Batas kaki per giliran; 0/null = tanpa batas.
        if (p.walkLimit === null || p.walkLimit === 0) delete scene.walkLimit;
        else if (typeof p.walkLimit === "number" && Number.isFinite(p.walkLimit) && p.walkLimit > 0 && p.walkLimit <= 10000)
          scene.walkLimit = Math.round(p.walkLimit);
        // Garis grid: hanya DM yang menyalakan/mematikan, semua pemain mengikuti.
        if (typeof p.gridHidden === "boolean") {
          if (p.gridHidden) scene.gridHidden = true;
          else delete scene.gridHidden;
        }
        // Efek suasana: salah satu dari daftar, atau kosong untuk mematikan.
        if (p.weather === null || p.weather === "") delete scene.weather;
        else if (
          typeof p.weather === "string" &&
          (weathers as readonly string[]).includes(p.weather)
        )
          scene.weather = p.weather as Scene["weather"];
      } else if (p.type === "token:monster") {
        if (!dm) {
          fail("Hanya DM bisa menambahkan monster.");
          return;
        }
        const monster = monsters.find((m) => m.key === p.monster) ?? bestiaryMonsters.find((m) => m.key === p.monster);
        const count = number(p.count, 1, 8);
        if (!monster || count === undefined || !Number.isInteger(count)) {
          fail("Pilih monster dan jumlahnya (1–8).");
          return;
        }
        if (scene.tokens.length + count > 100) {
          fail("Maksimal 100 token per scene.");
          return;
        }
        const at = point(p.at) ?? { x: 50, y: 50 };
        const custom = room.monsterImages?.[monster.key];
        scene.tokens.push(
          ...monsterTokens(
            monster,
            count,
            scene.tokens,
            at,
            socket.data.playerId,
            p.hidden === true,
            randomUUID,
          ).map((t) => (custom ? { ...t, image: custom } : t)),
        );
      } else if (p.type === "token:image-reset") {
        // Kembalikan gambar bawaan monster (opsional untuk semua token jenis itu + monster berikutnya).
        const token = scene.tokens.find((t) => t.id === p.id);
        const base = token?.monster && (monsters.find((m) => m.key === token.monster) ?? bestiaryMonsters.find((m) => m.key === token.monster));
        if (!dm || !token || !base) {
          fail("Hanya DM bisa mengembalikan gambar bawaan monster.");
          return;
        }
        const image = monsterImage(base);
        for (const s of room.scenes || [])
          for (const t of s.tokens)
            if (t.id === token.id || (p.all === true && t.monster === token.monster)) t.image = image;
        if (p.all === true && room.monsterImages) delete room.monsterImages[token.monster!];
      } else if (p.type === "token:attach" || p.type === "token:detach") {
        const token = scene.tokens.find(t => t.id === p.id && !t.prop && !t.minigame);
        const partner = token && attachmentPartner(scene.tokens, token);
        const playerId = socket.data.playerId;
        if (!token || (!dm && token.ownerId !== playerId && (p.type !== "token:detach" || partner?.ownerId !== playerId))) {
          fail("Hanya pemilik token atau DM yang bisa mengatur kaitan.");
          return;
        }
        if (p.type === "token:detach") {
          if (partner?.attachedTo === token.id) delete partner.attachedTo;
          delete token.attachedTo;
        } else {
          const carrier = scene.tokens.find(t => t.id === p.carrierId && t.id !== token.id && !t.prop && !t.minigame);
          if (!carrier || (!dm && (carrier.hidden || !seesToken(carrier, scene, playerId)))) {
            fail("Token pembawa tidak tersedia di scene ini.");
            return;
          }
          if (partner || attachmentPartner(scene.tokens, carrier)) {
            fail("Lepas kaitan token yang sudah ada dulu.");
            return;
          }
          token.attachedTo = carrier.id;
        }
      } else if (p.type === "token:update") {
        const token = scene.tokens.find((t) => t.id === p.id);
        const playerId = socket.data.playerId;
        const rotationOnly = typeof p.rotation === "number" && Number.isFinite(p.rotation) &&
          Object.keys(p).every(key => key === "type" || key === "sceneId" || key === "id" || key === "rotation");
        if (!token || (!dm && token.ownerId !== playerId && !(rotationOnly && canRotateToken(token, playerId, false)))) {
          fail("Token bukan milikmu.");
          return;
        }
        // Pemilik token (DM saja), mis. familiar/summon druid diberikan ke pemain: pemain bisa menggerakkannya
        // dan melihat dari token itu sekaligus dari tokennya sendiri.
        if (p.ownerId !== undefined) {
          if (!dm || typeof p.ownerId !== "string" || !room.members[p.ownerId] || token.minigame) {
            fail("Hanya DM yang bisa memindahkan pemilik token ke anggota room.");
            return;
          }
          if (token.ownerId !== p.ownerId) {
            token.ownerId = p.ownerId;
            // Sheet karakter milik orang lain tidak ikut berpindah.
            const linked = room.characters?.find((c) => c.id === token.characterId);
            if (linked && linked.ownerId !== p.ownerId) delete token.characterId;
            // Token yang diberikan ke pemain otomatis jadi sumber penglihatan.
            if (p.ownerId !== socket.data.playerId && token.visionSource === undefined) token.visionSource = true;
          }
        }
        if (p.dead !== undefined && (!dm || typeof p.dead !== "boolean")) {
          fail("Hanya DM boleh mengubah status Dead dengan nilai boolean.");
          return;
        }
        const linkedCharacter = room.characters?.find(
          (c) => c.id === token.characterId,
        );
        if (
          linkedCharacter &&
          (p.hp !== undefined ||
            p.maxHp !== undefined ||
            p.conditions !== undefined) &&
          p.characterRevision !== linkedCharacter.revision
        ) {
          fail("Karakter berubah. Buka data token terbaru sebelum mengedit.");
          return;
        }
        for (const key of [
          "hp",
          "maxHp",
          "ac",
          "initiative",
          "visionRange",
          "lightRange",
        ] as const) {
          if ((key === "visionRange" || key === "lightRange") && !dm) continue;
          const value = number(
            p[key],
            key === "initiative" ? -100 : 0,
            key === "visionRange" ? 1000 : 9999,
          );
          if (value !== undefined) token[key] = value;
        }
        if (p.initiative !== undefined && scene.combat.active) {
          const currentId = scene.combat.ids[scene.combat.turn];
          scene.combat.ids.sort(
            (a, b) =>
              (scene.tokens.find((t) => t.id === b)?.initiative ?? 0) -
              (scene.tokens.find((t) => t.id === a)?.initiative ?? 0),
          );
          scene.combat.turn = Math.max(0, scene.combat.ids.indexOf(currentId));
        }
        if (typeof p.dead === "boolean" && dm) token.dead = p.dead;
        if (typeof p.hidden === "boolean" && dm) token.hidden = p.hidden;
        if (typeof p.visionSource === "boolean" && dm)
          token.visionSource = p.visionSource;
        // Bentuk cahaya: bulat (default) atau lancip/kerucut. Lebar sudut diatur DM; arah boleh diputar pemilik token.
        if (dm && (p.lightShape === "cone" || p.lightShape === "circle")) {
          if (p.lightShape === "cone") token.lightShape = "cone";
          else delete token.lightShape;
        }
        if (
          dm &&
          typeof p.lightAngle === "number" &&
          Number.isFinite(p.lightAngle)
        )
          token.lightAngle = Math.round(
            Math.max(10, Math.min(350, p.lightAngle)),
          );
        if (typeof p.lightDir === "number" && Number.isFinite(p.lightDir))
          token.lightDir = Math.round(((p.lightDir % 360) + 360) % 360);
        // Putar token: cahaya lancip ikut berputar sebesar perubahan sudutnya.
        else if (typeof p.rotation === "number" && Number.isFinite(p.rotation)) {
          const rotation = ((Math.round(p.rotation) % 360) + 360) % 360;
          const delta = rotation - (token.rotation ?? 0);
          if (token.lightShape === "cone")
            token.lightDir = Math.round(((((token.lightDir ?? coneDefaults.dir) + delta) % 360) + 360) % 360);
          if (rotation) token.rotation = rotation;
          else delete token.rotation;
        }
        // Ganti nama token; boleh kosong untuk NPC tanpa nama.
        if (typeof p.name === "string" && !token.minigame) token.name = clean(p.name, 32);
        // Token bersama: semua pemain boleh menggeser dan memutarnya (hanya DM yang mengatur).
        if (typeof p.movable === "boolean") {
          if (!dm) {
            fail("Hanya DM yang bisa mengatur token bersama.");
            return;
          }
          if (p.movable) token.movable = true;
          else delete token.movable;
        }
        // Cermin kiri-kanan (tombol R).
        if (typeof p.flipped === "boolean" && !token.minigame) {
          if (p.flipped) token.flipped = true;
          else delete token.flipped;
        }
        if (Array.isArray(p.conditions))
          token.conditions = [
            ...new Set(
              p.conditions.filter(
                (v): v is string =>
                  typeof v === "string" && conditions.includes(v),
              ),
            ),
          ];
        if (token.characterId) {
          const linked = room.characters?.find(
            (c) => c.id === token.characterId,
          );
          if (linked) {
            if (p.hp !== undefined)
              linked.hp = Math.min(linked.sheet.hp, token.hp ?? linked.hp);
            if (p.conditions !== undefined)
              linked.conditions = token.conditions || [];
            if (p.hp !== undefined || p.conditions !== undefined)
              linked.revision++;
            for (const s of room.scenes || [])
              for (const t of s.tokens)
                if (t.characterId === linked.id) {
                  t.hp = linked.hp;
                  t.maxHp = linked.sheet.hp;
                  t.conditions = linked.conditions;
                }
          }
        }
      } else if (p.type === "mark:add") {
        const kind = p.kind as Mark["kind"];
        // Goresan pensil: 2–600 titik; a/b diisi titik pertama/terakhir supaya filter visibilitas tetap jalan.
        const points =
          kind === "draw" && Array.isArray(p.points) && p.points.length >= 2 && p.points.length <= 600
            ? (p.points as unknown[]).map(point)
            : undefined;
        if (kind === "draw" && (!points || points.some((q) => !q))) {
          fail("Goresan tidak valid.");
          return;
        }
        const a = points ? points[0] : point(p.a),
          b = points ? points[points.length - 1] : point(p.b);
        if (
          ![
            "line",
            "circle",
            "cone",
            "rect",
            "text",
            "draw",
            "wall",
            "door",
            "window",
            "light",
            "reveal",
          ].includes(kind) ||
          !a ||
          !b
        ) {
          fail("Bentuk tidak valid.");
          return;
        }
        if (
          ["wall", "door", "window", "light", "reveal"].includes(kind) &&
          !dm
        ) {
          fail("Alat ini khusus DM.");
          return;
        }
        // Dinding/pintu/jendela punya batas sendiri (peta besar seperti labirin butuh ribuan); gambar biasa tetap 200.
        const structural = ["wall", "door", "window"].includes(kind);
        if (
          structural
            ? scene.marks.filter((m) => STRUCTURAL.has(m.kind)).length >= MAX_STRUCTURAL
            : scene.marks.filter((m) => !STRUCTURAL.has(m.kind)).length >= 200
        ) {
          fail(structural ? `Maksimal ${MAX_STRUCTURAL} dinding per scene.` : "Maksimal 200 bentuk per scene. Hapus bentuk lama dulu.");
          return;
        }
        scene.marks.push({
          id: randomUUID(),
          ownerId: socket.data.playerId,
          kind,
          a,
          b,
          text: kind === "draw" ? (/^#[0-9a-f]{6}$/i.test(String(p.text)) ? String(p.text) : "#f3d49a") : clean(p.text, 120),
          open: kind === "door" || kind === "window" ? false : undefined,
          ...(points ? { points: points as { x: number; y: number }[] } : {}),
          ...(kind === "light" ? lampPatch(p) : {}),
        });
      } else if (p.type === "thread:hold" || p.type === "thread:release" || p.type === "thread:clear") {
        // Benang Ariadne: pemilik token (atau DM) memegang/melepas; hanya DM yang menghapus seluruh benang.
        if (p.type === "thread:clear") {
          if (!dm) {
            fail("Hanya DM yang bisa menghapus benang.");
            return;
          }
          delete scene.thread;
        } else if (p.type === "thread:release") {
          const holder = scene.tokens.find((t) => t.id === scene.thread?.tokenId);
          if (!dm && holder && holder.ownerId !== socket.data.playerId) {
            fail("Hanya pemegang benang yang bisa melepasnya.");
            return;
          }
          if (scene.thread) scene.thread.tokenId = null;
        } else {
          const holder = scene.tokens.find((t) => t.id === p.id);
          if (!holder || holder.minigame || holder.prop || (!dm && holder.ownerId !== socket.data.playerId)) {
            fail("Token ini tidak bisa memegang benang.");
            return;
          }
          scene.thread ??= { tokenId: null, points: [] };
          scene.thread.tokenId = holder.id;
          followThread(scene, holder);
        }
      } else if (p.type === "light:update") {
        // Cahaya di peta: pindah, nyala/mati, jangkauan (hanya DM).
        const lamp = dm ? scene.marks.find((m) => m.id === p.id && m.kind === "light") : undefined;
        if (!lamp) {
          fail("Cahaya tidak tersedia.");
          return;
        }
        const at = point(p.a);
        if (at) {
          lamp.radius ??= lampRadius(lamp, scene.grid);
          lamp.a = at;
          lamp.b = at;
        }
        Object.assign(lamp, lampPatch(p));
      } else if (p.type === "draw:clear") {
        // Hapus goresan pensil: pemain hanya miliknya sendiri, DM semua.
        scene.marks = scene.marks.filter((m) => m.kind !== "draw" || (!dm && m.ownerId !== socket.data.playerId));
      } else if (p.type === "walls:import") {
        // Impor dinding dari file (mis. labirin buatan generator): satu aksi, satu undo.
        if (!dm) {
          fail("Hanya DM bisa mengimpor dinding.");
          return;
        }
        const list = p.walls;
        if (!Array.isArray(list) || !list.length || list.length > MAX_STRUCTURAL) {
          fail(`File dinding kosong atau lebih dari ${MAX_STRUCTURAL} dinding.`);
          return;
        }
        const walls: Mark[] = [];
        for (const item of list as unknown[]) {
          const w = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
          const a = point(w.a), b = point(w.b), kind = w.kind ?? "wall";
          if (!a || !b || (kind !== "wall" && kind !== "door" && kind !== "window")) {
            fail("Isi file dinding tidak valid.");
            return;
          }
          walls.push({ id: randomUUID(), ownerId: socket.data.playerId, kind, a, b, text: "", open: kind === "wall" ? undefined : false });
        }
        const kept = p.replace === false ? scene.marks : scene.marks.filter((m) => !STRUCTURAL.has(m.kind));
        if (kept.filter((m) => STRUCTURAL.has(m.kind)).length + walls.length > MAX_STRUCTURAL) {
          fail(`Maksimal ${MAX_STRUCTURAL} dinding per scene.`);
          return;
        }
        scene.marks = [...kept, ...walls];
        const columns = number(p.columns, 4, 300);
        if (columns !== undefined) scene.grid.columns = Math.round(columns);
        if (p.offset === true) { scene.grid.offsetX = 0; scene.grid.offsetY = 0; }
      } else if (p.type === "walls:clear") {
        if (!dm) {
          fail("Hanya DM bisa menghapus dinding.");
          return;
        }
        scene.marks = scene.marks.filter((m) => !STRUCTURAL.has(m.kind));
      } else if (p.type === "door:toggle" || p.type === "door:lock") {
        const door = scene.marks.find(
          (mark) =>
            mark.id === p.id &&
            (mark.kind === "door" || mark.kind === "window"),
        );
        if (!door) {
          fail("Pintu atau jendela tidak tersedia.");
          return;
        }
        const noun = door.kind === "door" ? "Pintu" : "Jendela";
        if (p.type === "door:lock") {
          // Kunci hanya diatur DM; pintu terkunci tidak bisa dibuka/ditutup pemain.
          if (!dm) {
            fail("Hanya DM bisa mengunci pintu atau jendela.");
            return;
          }
          if (door.locked) delete door.locked;
          else door.locked = true;
        } else {
          if (!dm) {
            if (door.locked) {
              fail(`${noun} ini terkunci.`);
              return;
            }
            if (!canReachDoor(scene, door, socket.data.playerId)) {
              fail(`Terlalu jauh. Dekati ${noun.toLowerCase()} dulu (maks. 2 kotak).`);
              return;
            }
          }
          door.open = !door.open;
        }
      } else if (p.type === "mark:erase") {
        if (!Array.isArray(p.ids) || !p.ids.length || p.ids.length > 200 || p.ids.some(id => typeof id !== "string")) {
          fail("Pilihan gambar tidak valid.");
          return;
        }
        const erased = new Set(p.ids);
        scene.marks = scene.marks.filter(mark => !(erased.has(mark.id) && isErasableMark(mark) && (dm || mark.ownerId === socket.data.playerId)));
      } else if (p.type === "mark:remove") {
        const mark = scene.marks.find((m) => m.id === p.id);
        if (!mark || (!dm && mark.ownerId !== socket.data.playerId)) {
          fail("Bentuk bukan milikmu.");
          return;
        }
        scene.marks = scene.marks.filter((m) => m.id !== mark.id);
      } else if (p.type === "fog:reset") {
        if (!dm) {
          fail("Hanya DM bisa menutup fog.");
          return;
        }
        scene.marks = scene.marks.filter((m) => m.kind !== "reveal");
        scene.fog = true;
      } else if (p.type === "combat:set") {
        if (!dm || !Array.isArray(p.ids)) {
          fail("Hanya DM mengatur combat.");
          return;
        }
        scene.combat.ids = [
          ...new Set(
            p.ids.filter(
              (id): id is string =>
                typeof id === "string" && scene.tokens.some((t) => t.id === id),
            ),
          ),
        ].sort(
          (a, b) =>
            (scene.tokens.find((t) => t.id === b)?.initiative ?? 0) -
            (scene.tokens.find((t) => t.id === a)?.initiative ?? 0),
        );
        scene.combat.turn = 0;
        scene.combat.round = 1;
        scene.combat.active = scene.combat.ids.length > 0;
        delete scene.walked;
      } else if (p.type === "combat:roll-npc") {
        if (!dm) {
          fail("Hanya DM mengatur combat.");
          return;
        }
        const fighters = scene.tokens.filter(
          (t) => !t.minigame && !t.conditions?.includes("Defeated"),
        );
        // Monster melempar d20 ditambah bonus initiative-nya sendiri.
        for (const t of fighters)
          if (!t.characterId)
            t.initiative = randomInt(1, 21) + (t.initBonus ?? 0);
        scene.combat.ids = fighters
          .sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0))
          .map((t) => t.id);
        scene.combat.turn = 0;
        scene.combat.round = 1;
        scene.combat.active = scene.combat.ids.length > 0;
        delete scene.walked;
      } else if (p.type === "combat:next") {
        const current = scene.tokens.find(
          (t) => t.id === scene.combat.ids[scene.combat.turn],
        );
        if (
          !scene.combat.active ||
          (!dm && current?.ownerId !== socket.data.playerId)
        ) {
          fail("Bukan giliranmu.");
          return;
        }
        const eligible = scene.combat.ids.filter(
          (id) =>
            !scene.tokens
              .find((t) => t.id === id)
              ?.conditions?.includes("Defeated"),
        );
        if (!eligible.length) {
          scene.combat.active = false;
        } else
          do {
            scene.combat.turn++;
            if (scene.combat.turn >= scene.combat.ids.length) {
              scene.combat.turn = 0;
              scene.combat.round++;
            }
          } while (!eligible.includes(scene.combat.ids[scene.combat.turn]));
        // Giliran berganti: jarak tempuh mulai dari nol lagi.
        delete scene.walked;
      } else if (p.type === "combat:end") {
        if (!dm) {
          fail("Hanya DM mengakhiri combat.");
          return;
        }
        scene.combat.active = false;
        delete scene.walked;
      } else if (typeof p.type === "string" && p.type.startsWith("bridge:")) {
        const bridge = scene.shiftingBridge;
        if (p.type === "bridge:setup" || p.type === "bridge:clear" || p.type === "bridge:map") {
          if (!dm) { fail("Hanya DM bisa memasang jembatan atau petanya."); return; }
          if (p.type === "bridge:map") {
            scene.map = bridgeMap;
            delete scene.mapScale;
            scene.grid.width = 2200;
            scene.grid.height = 1430;
          } else if (p.type === "bridge:clear") {
            if (!bridge || p.revision !== bridge.revision) { fail("Lobi sudah berubah."); return; }
            delete scene.shiftingBridge;
          } else if (!bridge) scene.shiftingBridge = newBridge();
        } else {
          if (!bridge) { fail("DM belum membuka lobi jembatan."); return; }
          if (scene.map !== bridgeMap && (p.type === "bridge:start" || !dm)) {
            fail("Pasang peta Jembatan Bergeser di scene ini dulu.");
            return;
          }
          const error = updateBridge(bridge, p, {
            id: socket.data.playerId,
            dm: !!dm,
            canSeat: id => playerOwnsToken(room, { ownerId: id }),
            online: id => [...io.sockets.sockets.values()].some(peer =>
              peer.data.roomId === room.id && peer.data.playerId === id && !peer.data.isDM && inScene(room, peer, scene)),
          });
          if (error) { fail(error); return; }
        }
      } else if (typeof p.type === "string" && p.type.startsWith("altar:")) {
        // ---------- Altar Rune (Sudoku 9x9 di peta) ----------
        const altar = scene.runeAltar;
        if (altar && !altar.rect) { altar.rect = altarRect(altar, scene.grid); delete altar.origin; }
        if (p.type === "altar:setup") {
          if (!dm) { fail("Hanya DM bisa memasang altar."); return; }
          const a = altar ?? newAltar();
          // Letak altar: dua titik sudut di peta (persen), atau "default" untuk peta Altar Rune bawaan.
          const corners = p.rect as Record<string, unknown> | undefined;
          const rect = p.rect === "default" ? DEFAULT_RECT
            : corners && point(corners.a) && point(corners.b) ? normalizeRect(point(corners.a)!, point(corners.b)!) : null;
          if (p.rect !== undefined && !rect) { fail("Area altar terlalu kecil. Klik dua pojok yang berseberangan."); return; }
          if (rect) a.rect = rect;
          if (p.difficulty === "mudah" || p.difficulty === "sedang" || p.difficulty === "sulit") a.difficulty = p.difficulty as Difficulty;
          if (typeof p.showConflicts === "boolean") a.showConflicts = p.showConflicts;
          // Memindah altar atau mengganti kesulitan mengembalikannya ke draf.
          if (rect || p.difficulty !== undefined || !altar) { a.armed = false; a.placed = {}; a.solved = false; delete a.wrong; }
          scene.runeAltar = a;
        } else if (p.type === "altar:arm") {
          if (!dm || !altar) { fail("Pasang altar dulu."); return; }
          armAltar(altar, (max) => randomInt(max));
        } else if (p.type === "altar:holders") {
          if (!dm || !altar || !p.holders || typeof p.holders !== "object") { fail("Hanya DM."); return; }
          const next: Partial<Record<Rune, string>> = {};
          for (const r of altarRunes) {
            const id = (p.holders as Record<string, unknown>)[r];
            if (typeof id === "string" && room.members[id]) next[r] = id;
          }
          altar.holders = next;
        } else if (p.type === "altar:reset") {
          if (!dm || !altar) { fail("Hanya DM."); return; }
          altar.placed = {}; altar.solved = false; delete altar.wrong;
        } else if (p.type === "altar:clear") {
          if (!dm) { fail("Hanya DM."); return; }
          delete scene.runeAltar;
        } else if (p.type === "altar:place") {
          if (!altar?.armed) { fail("Altar belum aktif."); return; }
          const rune = p.rune === null ? null : altarRunes.includes(p.rune as Rune) ? (p.rune as Rune) : undefined;
          if (rune === undefined) { fail("Rune tidak dikenal."); return; }
          // Pemain menaruh angka di kotak tempat tokennya berdiri; GM boleh memilih kotak langsung (index 0–80).
          const rect = altarRect(altar, scene.grid);
          let index = dm && Number.isInteger(p.index) ? (p.index as number) : -1;
          if (index < 0) {
            const own = scene.tokens.filter((t) => t.ownerId === socket.data.playerId && !t.prop && !t.minigame && (!p.tokenId || t.id === p.tokenId));
            index = own.map((t) => altarIndexAt(rect, t)).find((i) => i >= 0) ?? -1;
            if (index < 0) { fail("Berdirilah di salah satu kotak altar dulu."); return; }
          }
          if (index >= ALTAR_SIZE * ALTAR_SIZE) { fail("Kotak di luar altar."); return; }
          const wasSolved = altar.solved;
          const error = placeRune(altar, index, rune, socket.data.playerId, dm);
          if (error) { fail(error); return; }
          if (altar.solved && !wasSolved) {
            room.messages.push({ id: randomUUID(), name: "Altar Rune", text: "Kesembilan rune selaras. Altar menyala dan segelnya terbuka.", time: Date.now(), kind: "system" });
            room.messages = room.messages.slice(-100);
          }
        } else {
          fail("Aksi altar tidak dikenal.");
          return;
        }
      } else if (typeof p.type === "string" && p.type.startsWith("mine:")) {
        // ---------- Lantai Jebakan ----------
        const cellArg = (value: unknown) => {
          if (!value || typeof value !== "object") return null;
          const v = value as Record<string, unknown>;
          return Number.isInteger(v.c) && Number.isInteger(v.r) ? { c: v.c as number, r: v.r as number } : null;
        };
        const field = scene.minefield;
        if (p.type === "mine:setup") {
          if (!dm) { fail("Hanya DM bisa memasang lantai jebakan."); return; }
          const f = field ?? newMinefield(clampArea({ c0: 0, r0: 0, c1: 999, r1: 999 }, scene.grid));
          const area = cellArg((p.area as Record<string, unknown> | undefined)?.a);
          const areaEnd = cellArg((p.area as Record<string, unknown> | undefined)?.b);
          if (area && areaEnd) f.area = clampArea({ c0: area.c, r0: area.r, c1: areaEnd.c, r1: areaEnd.r }, scene.grid);
          for (const end of ["entry", "exit"] as const) {
            if (p[end] === null) f[end] = null;
            const cell = cellArg(p[end]);
            if (cell && inArea(f.area, cell)) f[end] = cell;
          }
          if (f.entry && !inArea(f.area, f.entry)) f.entry = null;
          if (f.exit && (!inArea(f.area, f.exit) || (f.entry && cellKey(f.exit) === cellKey(f.entry)))) f.exit = null;
          const density = number(p.density, 0.05, 0.35);
          if (density !== undefined) f.density = Math.round(density * 100) / 100;
          if (Array.isArray(p.kinds)) {
            const kinds = mineKinds.filter((k) => (p.kinds as unknown[]).includes(k));
            if (kinds.length) f.kinds = kinds;
          }
          const poles = number(p.poles, 0, 20);
          if (poles !== undefined) f.poles = Math.round(poles);
          // Mengubah susunan mematikan ladang; GM memasang ulang dengan tombol Acak & aktifkan.
          f.armed = false;
          f.mines = {}; f.open = {}; f.craters = {}; f.flags = {};
          delete f.revealAll;
          f.polesLeft = f.poles;
          scene.minefield = f;
        } else if (p.type === "mine:arm") {
          if (!dm || !field) { fail("Pasang lantai jebakan dulu."); return; }
          armMinefield(field, (max) => randomInt(max));
        } else if (p.type === "mine:reveal") {
          if (!dm || !field) { fail("Hanya DM."); return; }
          if (field.revealAll) delete field.revealAll;
          else field.revealAll = true;
        } else if (p.type === "mine:legend") {
          if (!dm || !field) { fail("Hanya DM."); return; }
          if (field.legend) delete field.legend;
          else field.legend = true;
        } else if (p.type === "mine:clear") {
          if (!dm) { fail("Hanya DM."); return; }
          delete scene.minefield;
        } else if (p.type === "mine:flag" || p.type === "mine:poke") {
          const cell = cellArg(p.cell);
          const k = cell && cellKey(cell);
          if (!field?.armed || !cell || !k || !inArea(field.area, cell) || k in field.open || field.craters[k]) {
            fail("Kotak itu tidak bisa dipilih.");
            return;
          }
          if (p.type === "mine:flag") {
            if (field.flags[k]) delete field.flags[k];
            else field.flags[k] = socket.data.playerId;
          } else {
            const name = room.members[socket.data.playerId]?.name || "Seseorang";
            if (field.polesLeft <= 0) { fail("Tongkat 10 kaki sudah habis dipakai."); return; }
            // Pemain harus berdiri tepat di samping kotak yang diketuk.
            const reach = scene.tokens.some((t) => {
              if (t.prop || t.minigame || (!dm && t.ownerId !== socket.data.playerId)) return false;
              const at = cellOf(t, scene.grid);
              return (at.c !== cell.c || at.r !== cell.r) && Math.abs(at.c - cell.c) <= 1 && Math.abs(at.r - cell.r) <= 1;
            });
            if (!reach) { fail("Berdirilah tepat di samping kotak yang mau diketuk."); return; }
            field.polesLeft--;
            const { blasts } = pokeCell(field, cell);
            // Ranjau yang diketuk meledak tanpa melukai siapa pun.
            const left = ` (sisa ${field.polesLeft})`;
            room.messages.push({
              id: randomUUID(),
              name: name,
              text: blasts.length
                ? `🦯 ${name} mengetuk kotak dengan tongkat 10 kaki... ${mineInfo[blasts[0].kind].name} meledak!${left}`
                : `🦯 ${name} mengetuk kotak dengan tongkat 10 kaki: aman${left}`,
              time: Date.now(),
              kind: "system",
            });
            if (blasts.length) mineBlast(room, scene, blasts);
            room.messages = room.messages.slice(-100);
          }
        } else {
          fail("Aksi jebakan tidak dikenal.");
          return;
        }
      } else if (p.type === "walk:reset") {
        if (!dm) {
          fail("Hanya DM bisa mereset jarak tempuh.");
          return;
        }
        delete scene.walked;
      } else {
        fail("Alat tidak dikenal.");
        return;
      }
      const active = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
      room.map = active.map;
      room.tokens = active.tokens;
      // Jeda/istirahat tidak mengubah peta, jadi tidak menimpa catatan undo terakhir DM.
      if (beforeUndo && p.type !== "rest:start" && p.type !== "rest:end")
        undoStates.set(room.id, {
          ...beforeUndo,
          after: JSON.stringify({
            scenes: room.scenes,
            characters: room.characters,
          }),
        });
      save();
      broadcast(room);
      if (
        (p.type === "combat:set" || p.type === "combat:next") &&
        scene.combat.active
      ) {
        const token = scene.tokens.find(
          (item) => item.id === scene.combat.ids[scene.combat.turn],
        );
        if (token)
          for (const peer of io.sockets.sockets.values())
            if (
              peer.data.roomId === room.id &&
              (peer.data.isDM ||
                (inScene(room, peer, scene) &&
                  visible(token, scene, peer.data.playerId)))
            )
              peer.emit("tabletop:ping", {
                x: token.x,
                y: token.y,
                id: randomUUID(),
                sceneId: scene.id,
                name: token.name,
                focus: false,
              });
      }
      if (typeof reply === "function") reply({ ok: true });
    },
  );
  socket.on("tabletop:ping", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (
      !room ||
      !payload ||
      typeof payload !== "object" ||
      !admitted(`ping:${socket.handshake.address}`, 60)
    )
      return;
    const p = payload as Record<string, unknown>,
      scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    if (
      p.sceneId !== scene.id ||
      typeof p.x !== "number" ||
      typeof p.y !== "number" ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    )
      return;
    const location = {
      x: Math.max(0, Math.min(100, p.x)),
      y: Math.max(0, Math.min(100, p.y)),
    };
    if (!socket.data.isDM && !visible(location, scene, socket.data.playerId))
      return;
    for (const peer of io.sockets.sockets.values())
      if (
        peer.data.roomId === room.id &&
        (peer.data.isDM ||
          (inScene(room, peer, scene) &&
            visible(location, scene, peer.data.playerId)))
      )
        peer.emit("tabletop:ping", {
          ...location,
          id: randomUUID(),
          sceneId: scene.id,
          name: room.members[socket.data.playerId].name,
          focus: !!p.focus && !!socket.data.isDM,
        });
  });
  socket.on("tabletop:pointer", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (!room || !payload || typeof payload !== "object") return;
    const p = payload as Record<string, unknown>,
      scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    if (
      p.sceneId !== scene.id ||
      typeof p.active !== "boolean" ||
      typeof p.x !== "number" ||
      typeof p.y !== "number" ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    )
      return;
    const location = {
      x: Math.max(0, Math.min(100, p.x)),
      y: Math.max(0, Math.min(100, p.y)),
    };
    if (
      p.active &&
      (!admitted(`pointer:${socket.id}`, 3600) ||
        (!socket.data.isDM && !visible(location, scene, socket.data.playerId)))
    )
      return;
    for (const peer of io.sockets.sockets.values())
      if (peer.data.roomId === room.id) {
        const active =
          p.active &&
          (peer.data.isDM ||
            (inScene(room, peer, scene) &&
              visible(location, scene, peer.data.playerId)));
        peer.emit("tabletop:pointer", {
          ...(active ? location : { x: 0, y: 0 }),
          active,
          sceneId: scene.id,
          playerId: socket.data.playerId,
          name: room.members[socket.data.playerId].name,
          color: room.members[socket.data.playerId].pointerColor,
        });
      }
  });
  // Penunjuk Cari Kata hanya diteruskan ke peserta Ruang Kursi dan DM.
  let lastCoopPointer = 0;
  let activeCoopPointer = "";
  socket.on("coop:word-pointer", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (!room || !payload || typeof payload !== "object") return;
    const { tokenId, round, pointer } = payload as Record<string, unknown>;
    if (typeof tokenId !== "string" || typeof round !== "number") return;
    const pointerKey = tokenId + ":" + round;
    const now = Date.now();
    if (pointer === null ? activeCoopPointer !== pointerKey : now - lastCoopPointer < 35) return;

    const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    const game = resolveMinigame(room.minigames || [], tokenId);
    const puzzle = game?.coop?.wordSearch;
    if (!game || game.kind !== "cooprooms" || game.phase !== "open" || game.round !== round || !puzzle ||
      !scene.tokens.some((token) => token.id === tokenId)) return;
    const chairs = game.coop?.teams[0] || [];
    const playerId = socket.data.playerId;
    const member = room.members[playerId];
    if (!member || (!socket.data.isDM && !chairs.includes(playerId))) return;

    let selection: WordSearchPointer | null = null;
    if (pointer !== null) {
      if (!pointer || typeof pointer !== "object") return;
      const { anchor, cell } = pointer as Record<string, unknown>;
      const validCell = (value: unknown): value is number =>
        typeof value === "number" && Number.isInteger(value) && value >= 0 && value < puzzle.size ** 2;
      if (!validCell(cell) || (anchor !== null && !validCell(anchor))) return;
      selection = { anchor, cell };
    }
    activeCoopPointer = selection ? pointerKey : "";
    lastCoopPointer = now;
    const message: CoopWordPeerPointer = { tokenId: game.tokenId, round, playerId, name: member.name, pointer: selection };
    const entrances = new Set((room.minigames || []).filter(entry => resolveMinigame(room.minigames || [], entry.tokenId) === game).map(entry => entry.tokenId));
    for (const peer of io.sockets.sockets.values()) {
      if (peer.data.roomId !== room.id || peer.data.playerId === playerId ||
        (!peer.data.isDM && !chairs.includes(peer.data.playerId))) continue;
      const peerScene = sceneFor(room, peer.data.isDM, peer.data.playerId, peer.data.viewSceneId);
      if (!peerScene.tokens.some(token => entrances.has(token.id))) continue;
      if (selection) peer.volatile.emit("coop:word-pointer", message);
      else peer.emit("coop:word-pointer", message);
    }
  });
  // Posisi keping jigsaw yang sedang diseret, diteruskan ke pemain lain supaya gerakannya terlihat halus.
  // Tidak disimpan: posisi akhir tetap lewat aksi jigsaw:drop.
  socket.on("jigsaw:drag", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (
      !room ||
      !payload ||
      typeof payload !== "object" ||
      !admitted(`jigsaw-drag:${socket.id}`, 2400)
    )
      return;
    const p = payload as Record<string, unknown>;
    if (
      typeof p.tokenId !== "string" ||
      !Number.isInteger(p.g) ||
      typeof p.dx !== "number" ||
      typeof p.dy !== "number" ||
      !Number.isFinite(p.dx) ||
      !Number.isFinite(p.dy)
    )
      return;
    const game = room.minigames?.find((g) => g.tokenId === p.tokenId);
    const hold =
      game?.kind === "jigsaw" && game.phase === "open"
        ? game.jigsaw?.held[String(p.g)]
        : undefined;
    if (!hold || hold.by !== socket.data.playerId) return;
    const clamp = (n: number) =>
      Math.round(Math.max(-1e5, Math.min(1e5, n)) * 10) / 10;
    const msg = {
      tokenId: p.tokenId,
      g: p.g,
      dx: clamp(p.dx),
      dy: clamp(p.dy),
      by: socket.data.playerId,
    };
    for (const peer of io.sockets.sockets.values())
      if (peer.data.roomId === room.id && peer.id !== socket.id)
        peer.volatile.emit("jigsaw:drag", msg);
  });
  socket.on("tabletop:ruler", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (
      !room ||
      !payload ||
      typeof payload !== "object" ||
      !admitted(`ruler:${socket.handshake.address}`, 300)
    )
      return;
    const p = payload as Record<string, unknown>,
      scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    if (
      p.sceneId !== scene.id ||
      !Array.isArray(p.points) ||
      p.points.length > 32
    )
      return;
    const points = p.points.filter(
      (point): point is { x: number; y: number } =>
        !!point &&
        typeof point === "object" &&
        typeof point.x === "number" &&
        typeof point.y === "number" &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.x >= 0 &&
        point.x <= 100 &&
        point.y >= 0 &&
        point.y <= 100,
    );
    if (points.length !== p.points.length) return;
    if (
      !socket.data.isDM &&
      !points.every((point) => visible(point, scene, socket.data.playerId))
    )
      return;
    for (const peer of io.sockets.sockets.values())
      if (
        peer.data.roomId === room.id &&
        (peer.data.isDM ||
          (inScene(room, peer, scene) &&
            points.every((point) => visible(point, scene, peer.data.playerId))))
      )
        peer.emit("tabletop:ruler", {
          sceneId: scene.id,
          playerId: socket.data.playerId,
          name: room.members[socket.data.playerId].name,
          points,
        });
  });
  socket.on(
    "room:join",
    (payload: unknown, reply: (result: unknown) => void) => {
      if (
        typeof reply !== "function" ||
        !payload ||
        typeof payload !== "object"
      )
        return;
      if (!admitted(`join:${socket.handshake.address}`, 60)) {
        reply({ error: "Terlalu banyak permintaan masuk. Tunggu satu menit." });
        return;
      }
      const p = payload as Record<string, unknown>;
      const roomId = clean(p.roomId, 20).toUpperCase();
      const room = rooms[roomId];
      const name = clean(p.name, 24);
      const playerId = clean(p.playerId, 100);
      const playerSecret = clean(p.playerSecret, 100);
      if (!room || !name || !playerId || !playerSecret) {
        reply({
          error: "Data masuk tidak lengkap atau ruang tidak ditemukan.",
        });
        return;
      }
      if (room.removedMemberIds?.includes(playerId)) {
        reply({ removed: true, error: "DM telah menghapus keanggotaanmu dari campaign ini." });
        return;
      }
      if (
        room.members[playerId] &&
        room.members[playerId].secret !== playerSecret
      ) {
        reply({ error: "Identitas pemain tidak cocok." });
        return;
      }
      if (socket.data.roomId) socket.leave(socket.data.roomId);
      // Orang yang kembali dengan nama sama tapi identitas baru: identitas lama yang offline digabung ke yang baru
      // (karakter, token, minigame) lalu dihapus, supaya daftar party tidak menumpuk.
      const onlineIds = new Set(
        [...io.sockets.sockets.values()]
          .filter(
            (peer) => peer.data.roomId === roomId && peer.id !== socket.id,
          )
          .map((peer) => peer.data.playerId as string),
      );
      const sameNameIds = Object.entries(room.members)
        .filter(
          ([id, member]) => id !== playerId && sameName(member.name, name),
        )
        .map(([id]) => id);
      const isDM = isDMName(name) || p.dmKey === room.dmKey;
      const prior = room.members[playerId] ?? room.members[sameNameIds.find(id => !onlineIds.has(id)) ?? ""];
      room.members[playerId] = {
        name, secret: playerSecret,
        ...(isDM || room.members[playerId]?.dm ? { dm: true } : {}),
        diceColor: prior?.diceColor,
        diceNumberColor: prior?.diceNumberColor,
        diceSkin: prior?.diceSkin,
        diceCase: prior?.diceCase,
        pointerColor: prior?.pointerColor,
      };
      // Karakter dan token selalu ikut ke identitas yang baru masuk; anggota lama hanya dihapus bila sedang offline.
      transferOwnership(room, playerId, sameNameIds);
      mergeMembers(
        room,
        playerId,
        sameNameIds.filter((id) => !onlineIds.has(id)),
      );
      socket.data.roomId = roomId;
      socket.data.playerId = playerId;
      socket.data.isDM = isDM;
      // DM can preview any scene; players can open only their shared companion.
      socket.data.viewSceneId =
        typeof p.view === "string" && room.scenes?.some((s) => s.id === p.view) &&
        (socket.data.isDM || sceneFor(room, false, playerId).pairedSceneId === p.view)
          ? p.view
          : undefined;
      socket.join(roomId);
      save();
      reply({ ok: true, isDM: socket.data.isDM });
      broadcast(room);
    },
  );

  socket.on("room:patches", () => {
    socket.data.patches = true;
  });
  socket.on("member:color", (payload: unknown, reply?: (result: { ok?: true; error?: string }) => void) => {
    const member = rooms[socket.data.roomId]?.members[socket.data.playerId];
    const p = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const { key, color } = p;
    if (!member || (key !== "diceColor" && key !== "diceNumberColor" && key !== "pointerColor") || (color !== null && !isPlayerColor(color))) {
      if (typeof reply === "function") reply({ error: "Pilihan warna tidak valid." });
      return;
    }
    if (color === null) delete member[key];
    else member[key] = color.toLowerCase() as PlayerColor;
    const room = rooms[socket.data.roomId];
    save();
    broadcast(room);
    if (typeof reply === "function") reply({ ok: true });
  });
  socket.on("member:dice-skin", (skin: unknown, reply?: (result: { ok?: true; error?: string }) => void) => {
    const room = rooms[socket.data.roomId];
    const member = room?.members[socket.data.playerId];
    if (!member || !isDiceSkin(skin)) {
      if (typeof reply === "function") reply({ error: "Invalid dice skin." });
      return;
    }
    if (skin !== "classic" && !((diceCase(member).inventory[skin] ?? 0) > 0)) {
      if (typeof reply === "function") reply({ error: "You do not own this skin yet." });
      return;
    }
    member.diceSkin = skin;
    save();
    broadcast(room);
    if (typeof reply === "function") reply({ ok: true });
  });
  socket.on("dice-case:spin", (payload: unknown, reply?: (result: unknown) => void) => {
    if (typeof reply !== "function") return;
    const room = rooms[socket.data.roomId];
    const member = room?.members[socket.data.playerId];
    const id = payload && typeof payload === "object" ? (payload as Record<string, unknown>).id : undefined;
    if (!member || typeof id !== "string" || !/^[a-zA-Z0-9_-]{12,80}$/.test(id)) return reply({ error: "Invalid spin request." });
    try {
      const result = spinDiceCase(member, id, randomInt);
      save();
      broadcast(room);
      reply({ result });
    } catch (error) {
      reply({ error: error instanceof Error ? error.message : "Could not open the case." });
    }
  });

  socket.on("dice-case:grant", (payload: unknown, reply?: (result: unknown) => void) => {
    if (typeof reply !== "function") return;
    const room = rooms[socket.data.roomId];
    const issuer = room?.members[socket.data.playerId];
    if (!room || !issuer || !socket.data.isDM) return reply({ error: "Only the DM can grant spins." });
    const data = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const { id, playerId } = data;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{12,80}$/.test(id) || typeof playerId !== "string" || !Object.hasOwn(room.members, playerId)) {
      return reply({ error: "Invalid player or grant request." });
    }
    try {
      grantDiceSpins(issuer, room.members[playerId], id, data.amount);
      save();
      broadcast(room);
      reply({ ok: true });
    } catch (error) {
      reply({ error: error instanceof Error ? error.message : "Could not grant spins." });
    }
  });

  socket.on("member:remove", (playerId: unknown, reply?: (result: { ok?: boolean; error?: string }) => void) => {
    const respond = (result: { ok?: boolean; error?: string }) => { if (typeof reply === "function") reply(result); };
    const room = rooms[socket.data.roomId];
    if (!room || !socket.data.isDM) return respond({ error: "Hanya DM yang bisa menghapus anggota party." });
    if (typeof playerId !== "string" || !Object.hasOwn(room.members, playerId)) return respond({ error: "Anggota party tidak ditemukan." });
    const member = room.members[playerId];
    const peers = [...io.sockets.sockets.values()].filter(peer => peer.data.roomId === room.id && peer.data.playerId === playerId);
    if (playerId === socket.data.playerId || member.dm || isDMName(member.name) || peers.some(peer => peer.data.isDM)) {
      return respond({ error: "Dungeon Master tidak bisa dihapus dari daftar party." });
    }
    for (const characterId of removePartyMember(room, playerId)) lastSheetRolls.delete(characterId);
    undoStates.delete(room.id);
    for (const peer of peers) {
      peer.emit("member:removed");
      delete peer.data.roomId;
      peer.disconnect(true);
    }
    save();
    broadcast(room);
    respond({ ok: true });
  });
  socket.on("minigame:score-audio", (payload: unknown, reply: unknown) => {
    if (typeof reply !== "function") return;
    const room = rooms[socket.data.roomId];
    if (!room || !payload || typeof payload !== "object") return reply({ error: "Masuk ke ruang dulu." });
    if (!admitted(`score-audio:${socket.id}`, 60)) return reply({ error: "Terlalu banyak permintaan audio. Tunggu sebentar." });
    const { tokenId, round, source, lane, measure } = payload as Record<string, unknown>;
    const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    const token = scene.tokens.find(token => token.id === tokenId && token.minigame === "falsescore");
    const game = token && room.minigames?.find(game => game.tokenId === token.id && game.round === round && game.kind === "falsescore");
    const puzzle = game?.scorePuzzle;
    if (!token || !game || game.phase === "waiting" || !puzzle || !("answer" in puzzle) ||
      (!socket.data.isDM && (token.hidden || !seesToken(token, scene, socket.data.playerId)))) return reply({ error: "Partitur tidak tersedia." });
    const wave = scoreAudio(puzzle, source, lane, measure);
    return reply(wave ? { wave } : { error: "Potongan musik tidak tersedia." });
  });
  socket.on(
    "minigame:action",
    (
      payload: unknown,
      reply?: (result: { error?: string; ok?: boolean }) => void,
    ) => {
      const respond = (result: { error?: string; ok?: boolean }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object") {
        respond({ error: "Ruang tidak tersedia." });
        return;
      }
      // Aksi ketik cepat (keping jigsaw, huruf TTS) punya batas lebih longgar; TTS penuh bisa >100 huruf.
      const isJigsaw =
        typeof (payload as Record<string, unknown>).type === "string" &&
        /^(jigsaw:|crossword:(letter|answer)$|coop:crossword$)/.test(String((payload as Record<string, unknown>).type));
      if (
        !admitted(
          `${isJigsaw ? "jigsaw" : "minigame"}:${socket.id}`,
          isJigsaw ? 600 : 120,
        )
      ) {
        respond({ error: "Terlalu banyak aksi. Tunggu sebentar." });
        return;
      }
      const action = payload as Record<string, unknown>;
      if (typeof action.type !== "string") {
        respond({ error: "Aksi permainan tidak valid." });
        return;
      }
      const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
      if (action.type === "area:edit" || (action.type === "create" && action.area !== undefined)) {
        const area = readMinigameArea(action.area);
        if (!socket.data.isDM || !scene.map || action.sceneId !== scene.id || !area) {
          respond({ error: "Area minigame tidak valid atau scene sudah berganti." });
          return;
        }
        const { left, top, width, height } = areaBounds(area.points);
        const position = { x: left + width / 2, y: top + height / 2 };
        if (action.type === "area:edit") {
          const token = scene.tokens.find((item) => item.id === action.tokenId && item.minigame);
          if (!token || !room.minigames?.some((game) => game.tokenId === token.id)) {
            respond({ error: "Minigame sudah tidak ada di scene ini." });
            return;
          }
          Object.assign(token, position, { minigameArea: area });
        } else {
          const kind = action.kind as GameKind;
          if (kind === "crossword" || !gameKinds.includes(kind) || (room.minigames?.length || 0) >= 30) {
            respond({ error: "Area minigame tidak bisa ditambahkan." });
            return;
          }
          const id = randomUUID();
          scene.tokens.push({ id, ownerId: socket.data.playerId, name: gameCatalog[kind].name, image: "", minigame: kind, minigameArea: area, ...position });
          (room.minigames ??= []).push(newGame(id, kind));
        }
        room.tokens = scene.tokens;
      } else if (action.type === "create") {
        if (
          !socket.data.isDM ||
          action.kind === "crossword" ||
          !gameKinds.includes(action.kind as GameKind) ||
          (room.minigames?.length || 0) >= 30
        ) {
          respond({ error: "Token tidak bisa ditambahkan." });
          return;
        }
        const id = randomUUID();
        const kind = action.kind as GameKind;
        const positions = Array.from({ length: 64 }, (_, i) => ({
          x: 15 + (i % 8) * 10,
          y: 15 + Math.floor(i / 8) * 10,
        }));
        const position =
          positions.find((point) =>
            scene.tokens.every(
              (token) => Math.hypot(token.x - point.x, token.y - point.y) >= 9,
            ),
          ) || positions[(room.minigames?.length || 0) % positions.length];
        scene.tokens.push({
          id,
          ownerId: socket.data.playerId,
          name: gameCatalog[kind].name,
          image: "",
          minigame: kind,
          ...position,
          size: 1.5,
        });
        room.tokens = scene.tokens;
        (room.minigames ??= []).push(newGame(id, kind));
      } else {
        const token = scene.tokens.find((token) => token.id === action.tokenId);
        const game = resolveMinigame(room.minigames || [], token?.id || "");
        if (
          !token ||
          !game ||
          !gameKinds.includes(game.kind) ||
          (!socket.data.isDM &&
            !(
              game.declaration && game.players.includes(socket.data.playerId)
            ) &&
            (token.hidden || !seesToken(token, scene, socket.data.playerId)))
        ) {
          respond({ error: "Token permainan tidak tersedia." });
          return;
        }
        if (action.type === "coop:link") {
          if (!socket.data.isDM) { respond({ error: "Hanya DM bisa menghubungkan token." }); return; }
          if (action.targetId !== null && !(room.scenes || []).some(s => s.tokens.some(t => t.id === action.targetId && t.minigame === "cooprooms"))) {
            respond({ error: "Token tujuan sudah tidak tersedia." }); return;
          }
          const result = setCoopLink(room.minigames || [], token.id, action.targetId);
          if (result.error) { respond({ error: result.error }); return; }
          room.minigames = result.games!;
          save(); broadcast(room); respond({ ok: true }); return;
        }
        let error: string | null;
        if (game.kind === "poster" && action.type === "poster:add" && (
          !socket.data.isDM || !isPosterUpload(action.url) || !existsSync(path.join(uploadDir, path.basename(action.url)))
        )) {
          respond({ error: "Foto gagal ditambahkan ke poster." });
          return;
        }
        if (game.kind === "cooprooms" && action.type === "declare") {
          respond({ error: "Gunakan pembagian dua tim di dalam sesi." });
          return;
        }
        if (game.kind === "lich" && action.type === "declare") {
          respond({ error: "Gunakan pembagian indra di dalam permainan." });
          return;
        }
        if (
          game.kind === "lich" &&
          action.type === "lich:seat" &&
          (!socket.data.isDM ||
            !Array.isArray(action.seats) ||
            !action.seats.every((id) => typeof id === "string" && room.members[id]))
        ) {
          respond({ error: "Pilih anggota ruangan yang valid." });
          return;
        }
        if (game.kind === "cooprooms" && action.type === "coop:assign") {
          if (
            !socket.data.isDM ||
            !Array.isArray(action.teams) ||
            !action.teams.every(
              (team) =>
                Array.isArray(team) &&
                team.every((id) => typeof id === "string" && room.members[id]),
            )
          ) {
            respond({ error: "Pilih anggota ruangan yang valid." });
            return;
          }
        }
        if (game.kind === 'unomercy' || game.kind === 'unoclassic') {
          if (action.type === 'uno:start' && (!socket.data.isDM || !Array.isArray(action.players) || !action.players.every(id=>typeof id==='string' && Object.hasOwn(room.members,id)))) {
            respond({error:'DM harus memilih peserta dari anggota party.'});return;
          }
          error = gameAction(game, socket.data.playerId, !!socket.data.isDM, action, randomInt);
        } else if (game.kind === "rangkai-kata") {
          if (action.type === "rangkai:start" && (
            !socket.data.isDM ||
            !Array.isArray(action.players) ||
            !action.players.every((id) => typeof id === "string" && Object.hasOwn(room.members, id))
          )) {
            respond({ error: "DM harus memilih empat anggota party." });
            return;
          }
          error = gameAction(game, socket.data.playerId, !!socket.data.isDM, action, randomInt);
        } else if (game.kind === "mahjong") {
          if (action.type === "mahjong:start" && (
            !socket.data.isDM ||
            !Array.isArray(action.players) ||
            !action.players.every((id) => typeof id === "string" && Object.hasOwn(room.members, id))
          )) {
            respond({ error: "DM harus memilih empat anggota party." });
            return;
          }
          error = gameAction(game, socket.data.playerId, !!socket.data.isDM, action);
          if (!error) scheduleMahjongClaim(room, game);
        } else if (game.kind === 'buzztrivia') {
          const audioUrls = action.type === 'trivia:edit' ? [action.audio] : action.type === 'trivia:bank' ? (readTriviaBank(action.bank) ?? []).flatMap(c => c.clues.map(q => q.audio)) : [];
          if (audioUrls.some(url => isTriviaAudio(url) && !existsSync(path.join(uploadDir, path.basename(url))))) {
            respond({ error: 'File audio tidak ditemukan. Unggah ulang potongan lagu di editor.' }); return;
          }
          const imageUrls = action.type === 'trivia:edit' ? [action.image] : action.type === 'trivia:bank' ? (readTriviaBank(action.bank) ?? []).flatMap(c => c.clues.map(q => q.image)) : [];
          if (imageUrls.some(url => isTriviaImage(url) && !existsSync(path.join(uploadDir, path.basename(url))))) {
            respond({ error: 'File gambar tidak ditemukan. Unggah ulang gambar di editor.' }); return;
          }
          if (action.type === 'trivia:start' && (
            !socket.data.isDM || !Array.isArray(action.players) ||
            !action.players.every(id => typeof id === 'string' && Object.hasOwn(room.members, id) && !room.members[id].dm && !isDMName(room.members[id].name) &&
              ![...io.sockets.sockets.values()].some(peer => peer.data.roomId === room.id && peer.data.playerId === id && peer.data.isDM))
          )) {
            respond({ error: 'Pilih peserta dari anggota party; DM bertugas sebagai host.' }); return;
          }
          error = gameAction(game, socket.data.playerId, !!socket.data.isDM, action, randomInt);
        } else if (isCasino(game.kind)) {
          error = casinoAction(game, room, socket.data.playerId, !!socket.data.isDM, action, randomInt);
          if (!error) undoStates.delete(room.id);
        } else if (action.type === "declare" && game.kind !== "poster") {
          if (!socket.data.isDM) {
            respond({ error: "Hanya GM boleh deklarasikan permainan." });
            return;
          }
          const roomPeers = [...io.sockets.sockets.values()].filter(
            (peer) => peer.data.roomId === room.id,
          );
          const gmIds = new Set(
            roomPeers
              .filter((peer) => peer.data.isDM)
              .map((peer) => peer.data.playerId),
          );
          const eligible = [
            ...new Set(roomPeers.map((peer) => peer.data.playerId as string)),
          ].filter(
            (id) =>
              gmIds.has(id) || (!token.hidden && seesToken(token, scene, id)),
          );
          const fixed =
            gameCatalog[game.kind].mode === "duel"
              ? 2
              : gameCatalog[game.kind].mode === "solo"
                ? 1
                : 0;
          if (fixed) {
            if (
              !Array.isArray(action.players) ||
              action.players.length !== fixed ||
              !action.players.every(
                (id) => typeof id === "string" && eligible.includes(id),
              )
            ) {
              respond({
                error:
                  fixed === 1
                    ? "Pilih satu pemain online yang bisa melihat token."
                    : "Pilih dua pemain online yang bisa melihat token.",
              });
              return;
            }
            error = declareGame(game, action.players as string[]);
          } else {
            // Ritual membagi gulungan ke setiap peserta, jadi GM tidak ikut supaya tidak ada gulungan yang tak terbaca pemain.
            const party =
              game.kind === "ritual" || game.kind === "mirrors" || game.kind === "lich"
                ? eligible.filter((id) => !gmIds.has(id))
                : eligible;
            if (!party.length) {
              respond({
                error: "Belum ada pemain online yang bisa melihat token.",
              });
              return;
            }
            error = declareGame(game, party);
          }
        } else {
          const openParty = isOpenParty(game.kind);
          if (
            ["join", "leave", "remove-player"].includes(action.type) ||
            (action.type === "start" && !game.declaration && !openParty)
          ) {
            respond({ error: "GM harus deklarasikan peserta lewat token." });
            return;
          }
          error = gameAction(
            game,
            socket.data.playerId,
            socket.data.isDM,
            action,
            randomInt,
          );
        }
        if (error) {
          respond({ error });
          return;
        }
        if (game.memoryCloseAt) {
          const closeAt = game.memoryCloseAt;
          setTimeout(
            () => {
              if (game.memoryCloseAt === closeAt && closeMemoryMismatch(game)) {
                save();
                broadcast(room);
              }
            },
            Math.max(0, closeAt - Date.now()),
          );
        }
      }
      save();
      broadcast(room);
      respond({ ok: true });
    },
  );
  function onTokenMovement(event: "token:move" | "token:moveMany", apply: (room: Room, scene: Scene, payload: Record<string, unknown>) => void) {
    socket.on(event, (payload: unknown, reply?: (positions: { id: string; x: number; y: number }[]) => void) => {
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object") { if (typeof reply === "function") reply([]); return; }
      const p = payload as Record<string, unknown>;
      const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
      if (p.sceneId !== undefined && p.sceneId !== scene.id) { if (typeof reply === "function") reply([]); return; }
      const raw = event === "token:move" ? [p] : p.moves;
      if (!Array.isArray(raw) || !raw.length || raw.length > 50) { if (typeof reply === "function") reply([]); return; }
      const ids = new Set<string>();
      const input: TokenStep[] = [];
      for (const move of raw) {
        if (!move || typeof move.id !== "string" || ids.has(move.id) || !Number.isFinite(move.x) || !Number.isFinite(move.y)) {
          if (typeof reply === "function") reply([]);
          return;
        }
        ids.add(move.id);
        input.push({ id: move.id, x: move.x, y: move.y });
      }
      let partyMembers: Set<string> | undefined;
      let requested = input;
      if (event === "token:moveMany" && p.partyGroup === true && !socket.data.isDM) {
        const playerId = socket.data.playerId;
        const group = input.map(move => scene.tokens.find(token => token.id === move.id));
        const anchor = group.findIndex(token => token?.ownerId === playerId);
        if (group.length < 2 || anchor === -1 || !group.every(token => token && !token.prop && !token.minigame &&
          !token.hidden && (token.ownerId === playerId ||
            (Object.hasOwn(room.members, token.ownerId) && !room.members[token.ownerId].dm &&
              !isDMName(room.members[token.ownerId].name) && seesToken(token, scene, playerId))))) {
          if (typeof reply === "function") reply([]);
          return;
        }
        const dx = input[anchor].x - group[anchor]!.x;
        const dy = input[anchor].y - group[anchor]!.y;
        requested = translatePartyGroup(group.filter((token): token is Token => !!token), dx, dy);
        partyMembers = new Set(requested.map(move => move.id));
      }
      const expanded = attachmentMoves(scene.tokens, requested);
      if (expanded && (expanded.carried.size || partyMembers)) {
        for (const move of expanded.moves) ids.add(move.id);
        moveMany(room, scene, { ...p, moves: expanded.moves }, expanded.carried, partyMembers);
      } else if (expanded) apply(room, scene, p);
      if (typeof reply !== "function") return;
      reply(scene.tokens
        .filter(token => ids.has(token.id) && (socket.data.isDM || token.ownerId === socket.data.playerId ||
          ((canMoveRoomToken(room, token, socket.data.playerId, false) || expanded?.carried.has(token.id) || partyMembers?.has(token.id)) && !token.minigame && !token.hidden && seesToken(token, scene, socket.data.playerId))))
        .map(({ id, x, y }) => ({ id, x, y })));
    });
  }
  function syncTokenMovement(room: Room, payload: Record<string, unknown>) {
    // Klien baru menerima posisi langsung, lalu state berat (fog, jarak, jejak) dikirim berkelompok.
    if (typeof payload.sceneId === "string") flushBoardChanges(room, 50);
    else { save(); broadcast(room); }
  }
  onTokenMovement("token:move", (room, scene, p) => {
    const token = scene.tokens.find((t) => t.id === p.id);
    if (!token || !canMoveRoomToken(room, token, socket.data.playerId, !!socket.data.isDM) ||
      (!socket.data.isDM && token.ownerId !== socket.data.playerId && !seesToken(token, scene, socket.data.playerId)))
      return;
    if (
      typeof p.x !== "number" ||
      typeof p.y !== "number" ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    )
      return;
    // Gambar peta (prop) boleh berada di luar tabel; token biasa tetap di dalam peta.
    const [lo, hi] = offTableAllowed(token) ? [PROP_MIN, PROP_MAX] : [0, 100];
    const destination = {
      x: Math.max(lo, Math.min(hi, p.x)),
      y: Math.max(lo, Math.min(hi, p.y)),
    };
    // Saat menyeret, posisi sudah diperbarui oleh pesan final:false. Pesan final biasanya
    // berada di titik yang sama, tapi tetap harus mengirim state lengkap: hanya lewat
    // broadcast pemain menerima token yang baru masuk ke pandangan mereka (mis. token minigame).
    const moved = token.x !== destination.x || token.y !== destination.y;
    if (!moved && p.final === false) return;
    if (moved) {
      if (!socket.data.isDM && (mineLocks.get(token.id) ?? 0) > Date.now()) {
        socket.emit("token:moved", { id: token.id, x: token.x, y: token.y });
        return;
      }
      if (
        !socket.data.isDM &&
        ((scene.vision && !visible(destination, scene, socket.data.playerId)) ||
          blocksMovement(token, destination, scene.marks) ||
          !walkAllowed(scene, token, destination))
      ) {
        // Kembalikan token di layar pengirim ke posisi yang sah.
        socket.emit("token:moved", { id: token.id, x: token.x, y: token.y });
        return;
      }
      if (
        !admitted(`move:${socket.id}`, 3600) ||
        !admitted(`move-room:${room.id}`, 18000)
      )
        return;
      // Lantai Jebakan: kotak yang dilewati dibuka; ranjau menghentikan langkah di kawah.
      const trip = mineTrip(scene, token, destination, !!socket.data.isDM, socket.data.playerId, playerOwnsToken(room, token));
      const target = trip?.stop ?? destination;
      // Gerakan oleh sesama pemain tetap memakai jatah gerak token; DM dapat mereposisi.
      if (token.ownerId === socket.data.playerId || (!socket.data.isDM && playerOwnsToken(room, token))) addWalk(scene, token, target);
      Object.assign(token, target);
      followThread(scene, token);
      socket.to(room.id).emit("token:moved", { id: token.id, ...target });
      if (trip?.blasts.length) {
        mineLocks.set(token.id, Date.now() + 1500);
        socket.emit("token:moved", { id: token.id, ...target });
        mineBlast(room, scene, trip.blasts);
        save();
        broadcast(room);
        return;
      }
      // Angka kotak yang baru terbuka langsung terlihat semua orang, juga saat masih menyeret.
      if (trip?.changed && p.final === false) broadcast(room);
    }
    if (p.final !== false) {
      syncTokenMovement(room, p);
    }
  });
  // Pindah beberapa token sekaligus (seleksi grup). Semua atau tidak sama sekali:
  // kalau satu token tidak boleh/terhalang, seluruh grup tidak bergerak.
  function moveMany(room: Room, scene: Scene, p: Record<string, unknown>, carried?: Set<string>, partyMembers?: Set<string>) {
    if (!Array.isArray(p.moves) || !p.moves.length) return;
    const planned: { token: (typeof scene.tokens)[number]; x: number; y: number }[] = [];
    const seen = new Set<string>();
    for (const move of p.moves as unknown[]) {
      if (!move || typeof move !== "object") return;
      const m = move as Record<string, unknown>;
      const token = scene.tokens.find((t) => t.id === m.id);
      const passenger = carried?.has(token?.id ?? "");
      if (!token || seen.has(token.id) || (!passenger && !partyMembers?.has(token.id) && !canMoveRoomToken(room, token, socket.data.playerId, !!socket.data.isDM)) ||
        (!passenger && !socket.data.isDM && token.ownerId !== socket.data.playerId && !seesToken(token, scene, socket.data.playerId))) return;
      if (typeof m.x !== "number" || typeof m.y !== "number" || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
      seen.add(token.id);
      const [lo, hi] = offTableAllowed(token) ? [PROP_MIN, PROP_MAX] : [0, 100];
      const destination = { x: Math.max(lo, Math.min(hi, m.x)), y: Math.max(lo, Math.min(hi, m.y)) };
      if (
        !socket.data.isDM &&
        (token.x !== destination.x || token.y !== destination.y) &&
        ((scene.vision && !visible(destination, scene, socket.data.playerId)) ||
          blocksMovement(token, destination, scene.marks) ||
          (!passenger && !walkAllowed(scene, token, destination)) ||
          ((carried?.size || partyMembers?.size) && (mineLocks.get(token.id) ?? 0) > Date.now()))
      ) {
        for (const t of scene.tokens) if (seen.has(t.id)) socket.emit("token:moved", { id: t.id, x: t.x, y: t.y });
        return;
      }
      planned.push({ token, ...destination });
    }
    if (
      !admitted(`move:${socket.id}`, 3600) ||
      !admitted(`move-room:${room.id}`, 18000)
    )
      return;
    let mineChanged = false;
    const linkedMoves: TokenStep[] = [];
    for (const { token, x, y } of planned) {
      if (token.x === x && token.y === y) continue;
      if (!socket.data.isDM && (mineLocks.get(token.id) ?? 0) > Date.now()) {
        socket.emit("token:moved", { id: token.id, x: token.x, y: token.y });
        continue;
      }
      const trip = mineTrip(scene, token, { x, y }, !!socket.data.isDM, socket.data.playerId, playerOwnsToken(room, token));
      const target = trip?.stop ?? { x, y };
      if (!carried?.has(token.id) && (token.ownerId === socket.data.playerId || partyMembers?.has(token.id) || (!socket.data.isDM && playerOwnsToken(room, token)))) addWalk(scene, token, target);
      Object.assign(token, target);
      followThread(scene, token);
      if (carried?.size || partyMembers?.size) linkedMoves.push({ id: token.id, ...target });
      else socket.to(room.id).emit("token:moved", { id: token.id, ...target });
      if (trip?.changed) mineChanged = true;
      if (trip?.blasts.length) {
        const partner = attachmentPartner(scene.tokens, token);
        if (partner?.attachedTo === token.id) delete partner.attachedTo;
        delete token.attachedTo;
        mineLocks.set(token.id, Date.now() + 1500);
        socket.emit("token:moved", { id: token.id, ...target });
        mineBlast(room, scene, trip.blasts);
      }
    }
    if (linkedMoves.length) socket.to(room.id).emit("token:movedMany", linkedMoves);
    if (mineChanged) {
      save();
      broadcast(room);
    } else if (p.final !== false) syncTokenMovement(room, p);
  }
  onTokenMovement("token:moveMany", moveMany);

  socket.on(
    "token:duplicate",
    (
      id: unknown,
      reply?: (result: { error?: string; ok?: boolean; id?: string }) => void,
    ) => {
      const room = rooms[socket.data.roomId];
      const scene =
        room && sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
      const token = scene?.tokens.find((item) => item.id === id);
      if (
        !room ||
        !scene ||
        !token ||
        token.minigame ||
        (!socket.data.isDM && token.ownerId !== socket.data.playerId) ||
        scene.tokens.length >= 100
      ) {
        reply?.({ error: "Token tidak bisa disalin." });
        return;
      }
      const copy = {
        ...token,
        id: randomUUID(),
        x: Math.min(100, token.x + 2),
        y: Math.min(100, token.y + 2),
      };
      delete copy.attachedTo;
      scene.tokens.push(copy);
      room.tokens = scene.tokens;
      save();
      broadcast(room);
      reply?.({ ok: true, id: copy.id });
    },
  );

  socket.on("token:resize", (payload: unknown) => {
    const room = rooms[socket.data.roomId];
    if (!room || !payload || typeof payload !== "object") return;
    const p = payload as Record<string, unknown>;
    const token = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId).tokens.find((t) => t.id === p.id);
    if (!token || (!socket.data.isDM && token.ownerId !== socket.data.playerId))
      return;
    if (typeof p.size !== "number" || !Number.isFinite(p.size)) return;
    // Gambar di peta (prop) boleh jauh lebih besar dari token biasa.
    const size = Math.round(Math.max(0.25, Math.min(token.prop ? propMaxSize : 6, p.size)) * 100) / 100;
    if ((token.size ?? 1) === size) return;
    if (
      !admitted(`resize:${socket.handshake.address}`, 120) ||
      !admitted(`resize-room:${room.id}`, 240)
    )
      return;
    token.size = size;
    flushBoardChanges(room);
  });

  socket.on("token:remove", (id: unknown) => {
    const room = rooms[socket.data.roomId];
    if (!room) return;
    const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
    const token = scene.tokens.find((t) => t.id === id);
    if (!token || (!socket.data.isDM && token.ownerId !== socket.data.playerId))
      return;
    // Hapus token biasa oleh DM bisa dibatalkan lewat Undo. Token minigame tidak, karena ronde permainannya ikut terhapus.
    const beforeUndo =
      socket.data.isDM && !token.minigame
        ? structuredClone({
            scenes: room.scenes,
            characters: room.characters,
            activeSceneId: room.activeSceneId,
            preparedSceneId: room.preparedSceneId,
          })
        : undefined;
    scene.tokens = scene.tokens.filter((t) => t.id !== id);
    for (const remaining of scene.tokens) if (remaining.attachedTo === id) delete remaining.attachedTo;
    for (const game of room.minigames ?? []) if (game.tokenId === id && isCasino(game.kind)) {
      cancelCasino(game, room.characters ?? []);
      undoStates.delete(room.id);
    }
    room.minigames = removeMinigameTokens(room.minigames || [], new Set([token.id]));
    scene.combat.ids = scene.combat.ids.filter((value) => value !== id);
    scene.combat.turn = Math.min(
      scene.combat.turn,
      Math.max(0, scene.combat.ids.length - 1),
    );
    room.tokens = scene.tokens;
    if (beforeUndo)
      undoStates.set(room.id, {
        ...beforeUndo,
        after: JSON.stringify({
          scenes: room.scenes,
          characters: room.characters,
        }),
      });
    save();
    broadcast(room);
  });

  // ---------- Gudang Token ----------
  // Taruh token dari gudang ke scene yang sedang dilihat. Pemilik token tetap pemilik gambar di gudang,
  // jadi token milik player yang ditaruh DM tetap bisa digerakkan player itu.
  socket.on(
    "library:place",
    (
      payload: unknown,
      reply?: (result: { ok?: boolean; error?: string; id?: string }) => void,
    ) => {
      const respond = (result: {
        ok?: boolean;
        error?: string;
        id?: string;
      }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object")
        return respond({ error: "Masuk ke ruang dulu." });
      if (!admitted(`library:${socket.id}`, 60))
        return respond({ error: "Terlalu cepat. Tunggu sebentar." });
      const p = payload as Record<string, unknown>;
      const item = room.library?.find((entry) => entry.id === p.id);
      if (!canUse(item, socket.data.playerId, socket.data.isDM))
        return respond({ error: "Token tidak ada di gudangmu." });
      const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
      if (scene.tokens.length >= 100)
        return respond({ error: "Maksimal 100 token per scene." });
      const num = (v: unknown) =>
        typeof v === "number" && Number.isFinite(v)
          ? Math.max(0, Math.min(100, v))
          : 50;
      const id = randomUUID();
      const linked = libraryCharacter(room, item);
      if (linked) item.characterId = linked.id;
      scene.tokens.push({
        id,
        name: item.name,
        image: item.image,
        x: num(p.x),
        y: num(p.y),
        ownerId: item.ownerId,
        size: item.size || 1,
        ...(linked && { characterId: linked.id, ...characterTokenHealth(linked) }),
      });
      room.tokens = scene.tokens;
      save();
      broadcast(room);
      respond({ ok: true, id });
    },
  );
  // Simpan token yang sudah ada di peta ke gudang pemiliknya.
  socket.on(
    "library:save",
    (
      tokenId: unknown,
      reply?: (result: { ok?: boolean; error?: string }) => void,
    ) => {
      const respond = (result: { ok?: boolean; error?: string }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      if (!room) return respond({ error: "Masuk ke ruang dulu." });
      const token = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId).tokens.find((t) => t.id === tokenId);
      if (
        !token ||
        token.minigame ||
        (!socket.data.isDM && token.ownerId !== socket.data.playerId)
      )
        return respond({ error: "Token ini tidak bisa disimpan." });
      const before = room.library?.length ?? 0;
      const previousCharacterId = findLibraryItem(room, token)?.characterId;
      const item = addToLibrary(room, {
        name: token.name,
        image: token.image,
        ownerId: token.ownerId,
        size: token.size,
        characterId: room.characters?.find(c => c.id === token.characterId && c.ownerId === token.ownerId)?.id,
      });
      if (!item)
        return respond({
          error: "Gambar token ini tidak bisa disimpan ke gudang.",
        });
      if ((room.library?.length ?? 0) === before && item.characterId === previousCharacterId)
        return respond({ error: "Token ini sudah ada di gudang." });
      save();
      broadcast(room);
      respond({ ok: true });
    },
  );
  socket.on(
    "library:rename",
    (
      payload: unknown,
      reply?: (result: { ok?: boolean; error?: string }) => void,
    ) => {
      const respond = (result: { ok?: boolean; error?: string }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      const p = (payload || {}) as Record<string, unknown>;
      const item = room?.library?.find((entry) => entry.id === p.id);
      const name = clean(p.name, 32);
      if (
        !room ||
        !canUse(item, socket.data.playerId, socket.data.isDM) ||
        !name
      )
        return respond({ error: "Nama tidak bisa diubah." });
      item.name = name;
      save();
      broadcast(room);
      respond({ ok: true });
    },
  );
  // Hapus dari gudang saja; token yang sudah ada di peta tidak ikut terhapus.
  socket.on(
    "library:remove",
    (
      id: unknown,
      reply?: (result: { ok?: boolean; error?: string }) => void,
    ) => {
      const respond = (result: { ok?: boolean; error?: string }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      const item = room?.library?.find((entry) => entry.id === id);
      if (!room || !canUse(item, socket.data.playerId, socket.data.isDM))
        return respond({ error: "Token tidak ada di gudangmu." });
      room.library = room.library!.filter((entry) => entry.id !== id);
      save();
      broadcast(room);
      respond({ ok: true });
    },
  );

  // Makro status seperti Roll20: AFK, Kembali, dan angkat tangan (ingin berbicara).
  // Statusnya tampil di daftar party; pesannya masuk chat sebagai baris status.
  socket.on(
    "member:status",
    (
      payload: unknown,
      reply?: (result: { ok?: boolean; error?: string }) => void,
    ) => {
      const respond = (result: { ok?: boolean; error?: string }) => {
        if (typeof reply === "function") reply(result);
      };
      const room = rooms[socket.data.roomId];
      if (!room || !payload || typeof payload !== "object")
        return respond({ error: "Masuk ke ruang dulu." });
      if (!admitted(`status:${socket.id}`, 30))
        return respond({ error: "Terlalu cepat. Tunggu sebentar." });
      const p = payload as Record<string, unknown>;
      // DM boleh menurunkan tangan pemain lain (sudah dipersilakan bicara).
      const targetId =
        socket.data.isDM && typeof p.playerId === "string"
          ? p.playerId
          : socket.data.playerId;
      const member = room.members[targetId];
      if (!member) return respond({ error: "Pemain tidak ditemukan." });
      const say = (text: string) => {
        room.messages.push({
          id: randomUUID(),
          name: member.name,
          authorId: targetId,
          text,
          time: Date.now(),
          kind: "status",
        });
        room.messages = room.messages.slice(-100);
      };
      if (p.status === "afk" && targetId === socket.data.playerId) {
        if (member.status === "afk") return respond({ error: "Udah AFK" });
        member.status = "afk";
        say(`${member.name} AFK bentar`);
      } else if (p.status === "back" && targetId === socket.data.playerId) {
        if (!member.status) return respond({ error: "Udah di meja" });
        delete member.status;
        say(`${member.name} dah balik`);
      } else if (p.status === "hand" && targetId === socket.data.playerId) {
        if (member.status === "hand")
          return respond({ error: "Tanganmu sudah terangkat." });
        member.status = "hand";
        say(`${member.name} mau ngomong`);
      } else if (p.status === "lower") {
        if (member.status !== "hand")
          return respond({ error: "Tidak ada tangan yang terangkat." });
        delete member.status;
      } else return respond({ error: "Status tidak dikenal." });
      save();
      broadcast(room);
      respond({ ok: true });
    },
  );

  // DM mengosongkan seluruh obrolan (semua pesan, termasuk hasil dadu dan pesan sistem).
  socket.on("chat:clear", (reply?: (result: { error?: string; ok?: boolean }) => void) => {
    const room = rooms[socket.data.roomId];
    const respond = (r: { error?: string; ok?: boolean }) => { if (typeof reply === "function") reply(r); };
    if (!room || !socket.data.isDM) return respond({ error: "Hanya DM boleh menghapus obrolan." });
    room.messages = [];
    save();
    broadcast(room);
    respond({ ok: true });
  });

  socket.on("chat:send", (text: unknown) => {
    const room = rooms[socket.data.roomId];
    const message = clean(text, 500);
    if (!room || !message) return;
    // Orang yang mengangkat tangan sudah bicara: tangannya turun otomatis.
    const speaker = room.members[socket.data.playerId];
    if (speaker?.status === "hand") delete speaker.status;
    room.messages.push({
      id: randomUUID(),
      name: room.members[socket.data.playerId]?.name || "Pemain",
      authorId: socket.data.playerId,
      text: message,
      time: Date.now(),
      kind: "chat",
    });
    room.messages = room.messages.slice(-100);
    save();
    broadcast(room);
  });

  socket.on("chat:whisper", (payload: unknown, reply?: (result: { ok?: true; error?: string }) => void) => {
    const respond = (result: { ok?: true; error?: string }) => { if (typeof reply === "function") reply(result); };
    const room = rooms[socket.data.roomId];
    const authorId = socket.data.playerId as string;
    const sender = room?.members[authorId];
    if (!room || !sender || !payload || typeof payload !== "object") {
      respond({ error: "Masuk ke ruang dulu." });
      return;
    }
    const p = payload as Record<string, unknown>;
    const text = clean(p.text, 500);
    const to = clean(p.to, 100);
    if (!to || to === authorId || !Object.hasOwn(room.members, to) || room.removedMemberIds?.includes(to)) {
      respond({ error: "Pilih anggota party yang masih ada." });
      return;
    }
    if (!text) { respond({ error: "Tulis pesan whisper dulu." }); return; }
    room.messages.push({
      id: randomUUID(),
      authorId,
      name: sender.name,
      text,
      time: Date.now(),
      kind: "chat",
      whisperTo: { id: to, name: room.members[to].name },
    });
    room.messages = room.messages.slice(-100);
    save();
    broadcast(room);
    respond({ ok: true });
  });

  socket.on(
    "dice:roll",
    async (
      expression: unknown,
      reply?: (result: { error?: string; ok?: boolean }) => void,
    ) => {
      const room = rooms[socket.data.roomId];
      let characterName = "";
      let rollAuthorId = socket.data.playerId as string;
      let initiativeCharacter:
        | { id: string; ownerId: string; sceneId: string }
        | undefined;
      let rollMode: "normal" | "advantage" | "disadvantage" = "normal";
      let conditionNote = "";
      let rollLabel: string | undefined;
      let rollMastery: { name: string; note: string } | undefined;
      // Dadu damage tambahan dari efek sheet (mis. Sneak Attack 2d6) dan efek sekali pakai yang habis setelah roll.
      let extraDice: { count: number; sides: number; type: string; name: string; flat?: number }[] = [];
      let consumeAfter: { characterId: string; ids: string[] } | undefined;
      let rerollNote = "";
      let deathFor: string | undefined;
      let potionFor: { from: string; item: string; target: string } | undefined;
      if (room && expression && typeof expression === "object") {
        const request = expression as Record<string, unknown>;
        // Heroic Inspiration: lempar ulang roll terakhir karakter ini dari sheet.
        if (request.reroll === true && typeof request.characterId === "string") {
          const owner = room.characters?.find((c) => c.id === request.characterId && (socket.data.isDM || c.ownerId === socket.data.playerId));
          const last = owner && lastSheetRolls.get(owner.id);
          if (!owner || !owner.heroicInspiration || !last) {
            if (typeof reply === "function")
              reply({ error: !owner ? "Karakter tidak tersedia." : !owner.heroicInspiration ? "Tidak punya Heroic Inspiration." : "Belum ada roll untuk dilempar ulang." });
            return;
          }
          Object.assign(request, last, { reroll: false });
          delete owner.heroicInspiration;
          owner.revision++;
          rerollNote = " (lempar ulang · Heroic Inspiration)";
        } else if (typeof request.characterId === "string" && typeof request.kind === "string" && request.kind !== "potion" && request.kind !== "death")
          lastSheetRolls.set(request.characterId, { characterId: request.characterId, kind: request.kind, key: request.key, mode: request.mode, critical: request.critical, slot: request.slot });
        if (typeof request.expression === "string") {
          expression = request.expression;
          // DM boleh memberi nama roll (mis. "Goblin 1 · Scimitar") untuk roll monster dari stat block.
          if (socket.data.isDM && typeof request.label === "string")
            characterName = clean(request.label, 60);
          rollMode =
            request.mode === "advantage" || request.mode === "disadvantage"
              ? request.mode
              : "normal";
        } else if (request.kind === "potion") {
          const owner = room.characters?.find((c) => c.id === request.characterId && (socket.data.isDM || c.ownerId === socket.data.playerId));
          const item = owner?.bag?.find((i) => i.id === request.key && i.count > 0 && i.heal);
          const target = room.characters?.find((c) => c.id === (request.target || request.characterId));
          if (!owner || !item || !target) {
            if (typeof reply === "function") reply({ error: !item ? "Barang ini tidak bisa diminum (tanpa dadu heal) atau sudah habis." : "Karakter tidak tersedia." });
            return;
          }
          expression = item.heal!;
          characterName = owner.sheet.name;
          rollAuthorId = owner.ownerId;
          rollLabel = target.id === owner.id ? `Minum ${item.name}` : `${item.name} → ${target.sheet.name}`;
          potionFor = { from: owner.id, item: item.id, target: target.id };
        } else if (request.kind === "spell-roll") {
          const character = room.characters?.find((c) => c.id === request.characterId && (socket.data.isDM || c.ownerId === socket.data.playerId));
          const id = String(request.key ?? ""), slot = Number(request.slot) || 0;
          const spell = character && catalogFor(character.build).spells.find((x) => x.index === id);
          const sr = character && spell ? spellRoll(character, id, Math.max(slot, spell.level ?? 0)) : null;
          if (!character || !spell || !sr) {
            if (typeof reply === "function") reply({ error: "Spell ini tidak punya damage/heal untuk dilempar." });
            return;
          }
          const mech = spellMech(id);
          const attackDamage = !!mech?.attack && sr.kind === "damage";
          const effects = attackDamage ? rollEffects(character, "damage", `spell:${id}`) : null;
          const critical = request.critical === true && attackDamage;
          const terms = sr.dice.map((d) => ({ ...d, count: critical ? d.count * 2 : d.count }));
          characterName = character.sheet.name;
          rollAuthorId = character.ownerId;
          rollLabel = `${spell.name} · ${sr.kind === "heal" ? "heal" : "damage"}${slot > (spell.level ?? 0) ? ` (slot ${slot})` : ""}`;
          const flat = sr.flat + (effects?.damageFlat || 0);
          if (!terms.length) {
            room.messages.push({ id: randomUUID(), authorId: character.ownerId, name: character.sheet.name, text: `${rollLabel}: ${flat} ${sr.kind === "heal" ? "HP" : "damage"} (tetap).`, time: Date.now(), kind: "roll" });
            room.messages = room.messages.slice(-100);
            save();
            broadcast(room);
            if (typeof reply === "function") reply({ ok: true });
            return;
          }
          const main = { ...terms[0] };
          const rest = terms.slice(1);
          if (main.count > 20) { rest.unshift({ count: main.count - 20, sides: main.sides }); main.count = 20; }
          extraDice = [
            ...rest.map((d) => ({ ...d, type: sr.type, name: spell.name })),
            ...(effects?.dice || []).map((d) => ({ ...d, count: critical ? d.count * 2 : d.count })),
          ];
          if (effects?.consumed.length) consumeAfter = { characterId: character.id, ids: effects.consumed };
          expression = `${main.count}d${main.sides}${flat ? (flat > 0 ? "+" : "") + flat : ""}`;
          const notes = [...(effects?.notes || []), ...(critical ? ["critical"] : [])];
          if (notes.length) conditionNote += ` (${notes.join(", ")})`;
          if (sr.type) conditionNote += ` ${sr.type}`;
        } else {
          const character = room.characters?.find(
            (c) =>
              c.id === request.characterId &&
              (socket.data.isDM || c.ownerId === socket.data.playerId),
          );
          if (!character) {
            if (typeof reply === "function")
              reply({ error: "Karakter tidak tersedia." });
            return;
          }
          let bonus: number | undefined;
          if (request.kind === "skill")
            bonus = character.sheet.skills.find(
              (s) => s.id === request.key,
            )?.bonus;
          if (request.kind === "save")
            bonus = character.sheet.saves.find(
              (s) => s.id === request.key,
            )?.bonus;
          if (
            request.kind === "ability" &&
            ["str", "dex", "con", "int", "wis", "cha"].includes(
              String(request.key),
            )
          )
            bonus =
              character.sheet.modifiers[
                request.key as keyof typeof character.sheet.modifiers
              ];
          if (request.kind === "attack")
            bonus = character.sheet.attacks.find(
              (s) => s.id === request.key,
            )?.bonus;
          if (request.kind === "attack" || request.kind === "damage") {
            const used = character.sheet.attacks.find((s) => s.id === request.key);
            if (used) {
              rollLabel = request.kind === "damage" ? `${used.name} · damage` : used.name;
              if (request.kind === "attack" && used.mastery)
                rollMastery = { name: used.mastery.name, note: used.mastery.note };
            }
          }
          if (request.kind === "death") {
            if (character.hp > 0) {
              if (typeof reply === "function") reply({ error: "Death save hanya saat HP 0." });
              return;
            }
            bonus = 0;
            deathFor = character.id;
            rollLabel = "Death Save";
          }
          if (request.kind === "initiative") bonus = character.sheet.initiative;
          if (request.kind === "initiative") {
            const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
            if (
              !scene.tokens.some(
                (token) =>
                  token.characterId === character.id &&
                  (socket.data.isDM || token.ownerId === socket.data.playerId),
              )
            ) {
              if (typeof reply === "function")
                reply({
                  error:
                    "Hubungkan karakter ke token pada scene aktif sebelum roll initiative.",
                });
              return;
            }
            initiativeCharacter = {
              id: character.id,
              ownerId: socket.data.playerId,
              sceneId: scene.id,
            };
          }
          if (request.kind === "spell") bonus = character.sheet.spellAttack;
          const damage =
            request.kind === "damage"
              ? character.sheet.attacks.find((s) => s.id === request.key)
                  ?.damage
              : undefined;
          if (
            (typeof bonus !== "number" || !Number.isFinite(bonus)) &&
            !damage
          ) {
            if (typeof reply === "function")
              reply({ error: "Roll tidak tersedia." });
            return;
          }
          // Efek aktif dari sheet (Rage, Reckless Attack, Sneak Attack, Hunter's Mark, ...) dan fitur pasif (Danger Sense).
          const effects = rollEffects(character, String(request.kind), String(request.key ?? ""));
          const critical = request.critical === true;
          extraDice = effects.dice.map((d) => ({ ...d, count: critical ? d.count * 2 : d.count }));
          if (effects.consumed.length) consumeAfter = { characterId: character.id, ids: effects.consumed };
          if (damage && /^\d+$/.test(damage)) {
            // Unarmed Strike tanpa dadu: damage tetap + efek.
            const extras = extraDice.map((d) => {
              const values = Array.from({ length: d.count }, () => randomInt(1, d.sides + 1));
              return { ...d, values, sum: values.reduce((a, b) => a + b, 0) + (d.flat || 0) };
            });
            const total = Number(damage) + effects.damageFlat + extras.reduce((a, d) => a + d.sum, 0);
            const parts = [`${damage}`, ...(effects.damageFlat ? [`${effects.damageFlat} (${effects.notes.join(", ")})`] : []), ...extras.map((d) => `${d.name} ${d.count}d${d.sides}${d.flat ? `+${d.flat}` : ""} [${d.values.join(", ")}]`)];
            room.messages.push({
              id: randomUUID(),
              name: character.sheet.name,
              authorId: character.ownerId,
              text: parts.length > 1 ? `Unarmed Strike: ${parts.join(" + ")} = ${total} damage.` : `Unarmed Strike: ${damage} damage tetap (tanpa die).`,
              time: Date.now(),
              kind: "roll",
            });
            room.messages = room.messages.slice(-100);
            consumeEffects(character, effects.consumed);
            if (effects.consumed.length) character.revision++;
            save();
            broadcast(room);
            if (typeof reply === "function") reply({ ok: true });
            return;
          }
          rollMode =
            request.mode === "advantage" || request.mode === "disadvantage"
              ? request.mode
              : "normal";
          // Kondisi (aturan 2024): Poisoned = disadvantage serangan & ability check; Blinded/Prone = disadvantage serangan;
          // Restrained = disadvantage serangan & save DEX; Stunned/Unconscious = save STR/DEX otomatis gagal.
          // Advantage dan disadvantage saling batal.
          const has = (name: string) => !!character.conditions?.includes(name);
          const kind = String(request.kind), key = String(request.key ?? "");
          const attackRoll = kind === "attack" || kind === "spell";
          const reasons = [
            ...(has("Poisoned") && (attackRoll || kind === "ability" || kind === "skill") ? ["Poisoned"] : []),
            ...(has("Blinded") && attackRoll ? ["Blinded"] : []),
            ...(has("Prone") && attackRoll ? ["Prone"] : []),
            ...(has("Restrained") && (attackRoll || (kind === "save" && key === "dex")) ? ["Restrained"] : []),
          ];
          const autoFail = kind === "save" && (key === "str" || key === "dex") && ["Stunned", "Unconscious"].find(has);
          if (reasons.length && !damage) {
            rollMode = rollMode === "advantage" ? "normal" : "disadvantage";
            conditionNote =
              rollMode === "disadvantage"
                ? ` (disadvantage dari kondisi: ${reasons.join(", ")})`
                : " (advantage dan disadvantage saling batal)";
          }
          if (autoFail) conditionNote += ` (${autoFail}: save ${key.toUpperCase()} otomatis gagal)`;
          const effectNotes = [...effects.notes];
          if (effects.advantage && !damage) {
            if (rollMode === "disadvantage") {
              rollMode = "normal";
              effectNotes.push("advantage dan disadvantage saling batal");
            } else rollMode = "advantage";
          }
          if (typeof bonus === "number") bonus += effects.toHit + effects.bonus;
          let damageRoll = damage;
          if (damage && effects.damageFlat) {
            const m = damage.match(/^(\d+d\d+)([+-]\d+)?$/);
            if (m) {
              const flat = Number(m[2] || 0) + effects.damageFlat;
              damageRoll = `${m[1]}${flat >= 0 ? "+" : ""}${flat}`;
            }
          }
          if (effectNotes.length) conditionNote += ` (${effectNotes.join(", ")})`;
          expression = damageRoll
            ? critical
              ? damageRoll.replace(/^(\d+)d/, (_, n) => `${Number(n) * 2}d`)
              : damageRoll
            : `${rollMode === "normal" ? 1 : 2}d20${bonus! >= 0 ? "+" : ""}${bonus}`;
          if (damage) rollMode = "normal";
          characterName = character.sheet.name;
          rollAuthorId = character.ownerId;
        }
      }
      if (!room || typeof expression !== "string" || expression.length > 64)
        return;
      if (expression === "coin") {
        if (!admitted(`roll:${socket.id}`, 20)) {
          if (typeof reply === "function")
            reply({ error: "Tunggu sebentar sebelum lempar lagi." });
          return;
        }
        const result = {
          id: randomUUID(),
          name: room.members[socket.data.playerId]?.name || "Pemain",
          face: randomInt(2) === 0 ? "Angka" : "Gambar",
        };
        io.to(room.id).emit("coin:animation", result);
        room.messages.push({
          id: result.id,
          name: result.name,
          authorId: socket.data.playerId,
          text: `Koin flip → ${result.face}`,
          time: Date.now(),
          kind: "roll",
        });
        room.messages = room.messages.slice(-100);
        save();
        broadcast(room);
        if (typeof reply === "function") reply({ ok: true });
        return;
      }
      const match = expression
        .replace(/\s/g, "")
        .toLowerCase()
        .match(/^(\d{1,2})d(4|6|8|10|12|20|100)([+-]\d{1,3})?$/);
      if (!match) return;
      const count = Number(match[1]);
      if (count < 1 || count > 20) return;
      const caller = socket.id;
      if (
        pendingCallers.has(caller) ||
        jobs.length >= 8 ||
        !admitted(`roll:${caller}`, 20)
      ) {
        if (typeof reply === "function")
          reply({ error: "Tunggu sebentar sebelum lempar lagi." });
        return;
      }
      const sides = Number(match[2]);
      const modifier = Number(match[3] || 0);
      let simulation: DiceRoll;
      pendingCallers.add(caller);
      try {
        simulation = await scheduleRoll(sides, count, modifier);
      } catch (error) {
        console.error("Dice simulation failed:", error);
        if (typeof reply === "function")
          reply({ error: "Dadu belum berhenti. Coba lempar lagi." });
        return;
      } finally {
        pendingCallers.delete(caller);
      }
      if (rollMode !== "normal")
        simulation.total =
          (rollMode === "advantage"
            ? Math.max(...simulation.values)
            : Math.min(...simulation.values)) + modifier;
      if (!socket.connected || socket.data.roomId !== room.id) return;
      if (room.removedMemberIds?.includes(rollAuthorId)) {
        if (typeof reply === "function") reply({ error: "Pemilik karakter sudah dihapus dari campaign." });
        return;
      }
      if (initiativeCharacter) {
        const scene = sceneFor(room, socket.data.isDM, socket.data.playerId, socket.data.viewSceneId);
        const character = room.characters?.find(
          (c) => c.id === initiativeCharacter!.id,
        );
        if (
          scene.id !== initiativeCharacter.sceneId ||
          !character ||
          (!socket.data.isDM && character.ownerId !== socket.data.playerId)
        ) {
          if (typeof reply === "function")
            reply({
              error:
                "Scene atau karakter berubah saat roll. Ulang initiative pada scene aktif.",
            });
          return;
        }
        if (
          !applyInitiative(
            scene,
            initiativeCharacter.id,
            initiativeCharacter.ownerId,
            simulation.total,
            !!socket.data.isDM,
          )
        ) {
          if (typeof reply === "function")
            reply({
              error:
                "Token tidak lagi terhubung. Ulang setelah menghubungkan token.",
            });
          return;
        }
      }
      // Dadu tambahan dari efek (dilempar biasa, ditambahkan ke total).
      const extraRolls = extraDice.map((d) => {
        const values = Array.from({ length: d.count }, () => randomInt(1, d.sides + 1));
        return { ...d, values };
      });
      simulation.total += extraRolls.reduce((sum, d) => sum + d.values.reduce((a, b) => a + b, 0) + (d.flat || 0), 0);
      if (deathFor) {
        // Death Save (PHB 2024): 10+ sukses, nat 20 bangun dengan 1 HP, nat 1 = dua gagal; 3 sukses = stabil, 3 gagal = mati.
        const dying = room.characters?.find((c) => c.id === deathFor);
        if (dying) {
          const natural = rollMode === "advantage" ? Math.max(...simulation.values) : rollMode === "disadvantage" ? Math.min(...simulation.values) : simulation.values[0];
          let result: string;
          if (natural === 20) {
            dying.hp = 1;
            dying.deathSuccess = 0;
            dying.deathFailure = 0;
            result = "Nat 20! Sadar kembali dengan 1 HP";
          } else {
            if (natural === 1) dying.deathFailure = Math.min(3, dying.deathFailure + 2);
            else if (simulation.total >= 10) dying.deathSuccess = Math.min(3, dying.deathSuccess + 1);
            else dying.deathFailure = Math.min(3, dying.deathFailure + 1);
            result = natural === 1 ? "Nat 1: dua kegagalan" : simulation.total >= 10 ? "Sukses" : "Gagal";
            if (dying.deathSuccess >= 3) {
              result += " · 3 sukses: STABIL (tetap 0 HP)";
              dying.deathSuccess = 0;
              dying.deathFailure = 0;
            } else if (dying.deathFailure >= 3) result += " · 3 gagal: MENINGGAL";
            else result += ` · sukses ${dying.deathSuccess}/3, gagal ${dying.deathFailure}/3`;
          }
          conditionNote += ` → ${result}`;
          dying.revision++;
          for (const sc of room.scenes || []) for (const t of sc.tokens) if (t.characterId === dying.id) t.hp = dying.hp;
        }
      }
      if (potionFor) {
        // Potion: kurangi 1 dari tas, pulihkan HP target; bangun dari 0 HP mengakhiri death save dan Unconscious.
        const owner = room.characters?.find((c) => c.id === potionFor!.from);
        const target = room.characters?.find((c) => c.id === potionFor!.target);
        const item = owner?.bag?.find((i) => i.id === potionFor!.item);
        if (owner && target && item) {
          item.count--;
          if (item.count <= 0) owner.bag = owner.bag!.filter((i) => i.id !== item.id);
          if (!owner.bag?.length) delete owner.bag;
          const before = target.hp;
          target.hp = Math.min(target.sheet.hp, target.hp + simulation.total);
          if (before === 0 && target.hp > 0) {
            target.deathSuccess = 0;
            target.deathFailure = 0;
            target.conditions = (target.conditions || []).filter((c) => c !== "Unconscious");
          }
          conditionNote += ` → ${target.sheet.name} HP ${before} → ${target.hp}/${target.sheet.hp}${item.count > 0 ? ` · sisa ${item.count}` : " · habis"}`;
          owner.revision++;
          if (target.id !== owner.id) target.revision++;
          for (const sc of room.scenes || []) for (const t of sc.tokens) if (t.characterId === target.id) { t.hp = target.hp; t.conditions = target.conditions; }
        }
      }
      conditionNote += rerollNote;
      const { frames, ...roll } = simulation;
      const id = randomUUID();
      const name =
        characterName || room.members[socket.data.playerId]?.name || "Pemain";
      const player = room.members[socket.data.playerId];
      const numberColor = isPlayerColor(player?.diceNumberColor) ? player.diceNumberColor : undefined;
      const color = resolveDiceColor(socket.data.playerId, player?.diceColor);
      const extraText = extraRolls.map((d) => ` + ${d.name} ${d.count}d${d.sides}${d.flat ? `+${d.flat}` : ""} [${d.values.join(", ")}]`).join("");
      const text = `${rollMode === "normal" ? "" : rollMode + ": "}${count}d${sides}${modifier ? (modifier > 0 ? "+" : "") + modifier : ""} → [${roll.values.join(", ")}]${modifier ? ` ${modifier > 0 ? "+" : "−"} ${Math.abs(modifier)}` : ""}${extraText} = ${roll.total}${conditionNote}`;
      if (consumeAfter) {
        const owner = room.characters?.find((c) => c.id === consumeAfter!.characterId);
        if (owner) { consumeEffects(owner, consumeAfter.ids); owner.revision++; }
      }
      io.to(room.id).emit("dice:animation", {
        id,
        name,
        text,
        roll: simulation,
        color,
        numberColor,
        skin: equippedDiceSkin(player),
      });
      room.messages.push({
        id,
        name,
        authorId: rollAuthorId,
        text,
        time: Date.now(),
        kind: "roll",
        roll,
        ...(rollLabel ? { label: rollLabel } : {}),
        ...(rollMastery ? { mastery: rollMastery } : {}),
      });
      room.messages = room.messages.slice(-100);
      save();
      broadcast(room);
      if (typeof reply === "function") reply({ ok: true });
    },
  );

  socket.on("disconnect", () => {
    const room = rooms[socket.data.roomId];
    if (!room) return;
    // Identitas yang keluar sementara orang bernama sama masih online (misalnya tab lama ditutup):
    // gabungkan ke identitas yang masih online supaya tidak tertinggal sebagai anggota ganda.
    const id = socket.data.playerId as string | undefined;
    const leaving = id ? room.members[id] : undefined;
    const peers = [...io.sockets.sockets.values()].filter(
      (peer) => peer.id !== socket.id && peer.data.roomId === room.id,
    );
    if (id && leaving && !peers.some((peer) => peer.data.playerId === id)) {
      const twin = peers
        .map((peer) => peer.data.playerId as string)
        .find(
          (other) =>
            other !== id &&
            room.members[other] &&
            sameName(room.members[other].name, leaving.name),
        );
      if (twin) {
        mergeMembers(room, twin, [id]);
        save();
      }
    }
    broadcast(room);
  });
});

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, cb) =>
    cb(
      null,
      `${randomUUID()}${({ "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" } as Record<string, string>)[file.mimetype] || ".bin"}`,
    ),
});
const uploadOptions: multer.Options = {
  storage,
  fileFilter: (_req, file, cb) => {
    cb(
      null,
      ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
        file.mimetype,
      ),
    );
  },
};
const mapUpload = multer(uploadOptions);
const tokenUpload = multer({
  ...uploadOptions,
  limits: { fileSize: 10 * 1024 * 1024 },
});
app.get("/api/hero-lobby/members", (_req, res) => {
  const names = new Map<string, string>();
  for (const { name } of Object.values(rooms.AGEOFHEROES?.members ?? {})) {
    names.set(name.trim().toLowerCase(), name);
  }
  res.set("Cache-Control", "no-store").json({ names: [...names.values()].sort((a, b) => a.localeCompare(b, "id")) });
});
app.post("/api/hero-lobby/reset", (_req, res) => {
  delete rooms.AGEOFHEROES;
  save();
  res.json({ ok: true });
});
app.post("/api/hero-lobby", async (_req, res) => {
  const id = "AGEOFHEROES";
  const lookup = (): Room | undefined => rooms[id];
  const existing = lookup();
  if (existing) {
    res.json({ id, title: existing.title });
    return;
  }
  try {
    const portraits = (await readdir(tokenScreenDir))
      .filter((file) => /\.(png|jpe?g|webp|gif)$/i.test(file))
      .sort()
      .slice(0, 4);
    const createdWhileReading = lookup();
    if (createdWhileReading) {
      res.json({ id, title: createdWhileReading.title });
      return;
    }
    if (portraits.length !== 4) throw new Error();
    const dmKey = randomBytes(24).toString("hex");
    rooms[id] = {
      id,
      title: "The Age of Heroes",
      dmKey,
      map: null,
      members: {},
      tokens: [],
      messages: [],
      portraits: portraits.map(
        (file) => `/token_screen/${encodeURIComponent(file)}`,
      ),
    };
    save();
    res.json({
      id,
      dmKey,
      title: rooms[id].title,
      portraits: rooms[id].portraits,
    });
  } catch {
    res
      .status(500)
      .json({ error: "Folder token_screen harus berisi empat gambar." });
  }
});

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) =>
      cb(
        null,
        `${randomUUID()}${({ "audio/mpeg": ".mp3", "audio/ogg": ".ogg", "audio/wav": ".wav", "audio/x-wav": ".wav" } as Record<string, string>)[file.mimetype] || ".bin"}`,
      ),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    cb(
      null,
      ["audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav"].includes(
        file.mimetype,
      ),
    ),
});
app.post(
  ["/api/rooms/:id/audio", "/api/rooms/:id/audio/trivia"],
  (req, res, next) => {
    const room = rooms[req.params.id.toUpperCase()];
    const player = clean(req.headers["x-player-id"], 100);
    const secret = req.headers["x-player-secret"];
    const member =
      room && Object.hasOwn(room.members, player)
        ? room.members[player]
        : undefined;
    const dm =
      !!member &&
      typeof secret === "string" &&
      member.secret === secret &&
      (isDMName(member.name) ||
        req.headers["x-dm-key"] === room.dmKey);
    if (!dm || !admitted(`upload:${player}`, 12)) {
      res.status(dm ? 429 : 403).json({
        error: dm
          ? "Terlalu banyak upload. Tunggu satu menit."
          : "Hanya DM bisa mengunggah audio.",
      });
      return;
    }
    next();
  },
  audioUpload.single("audio"),
  (req, res) => {
    const room = rooms[req.params.id.toUpperCase()];
    if (!room || !req.file) {
      if (req.file) unlinkSync(req.file.path);
      res
        .status(400)
        .json({ error: "Gunakan file MP3, OGG, atau WAV (maks 15 MB)." });
      return;
    }
    if (req.path.endsWith('/trivia')) {
      res.json({ ok: true, url: `/uploads/${req.file.filename}` }); return;
    }
    room.ambience = {
      url: `/uploads/${req.file.filename}`,
      name: clean(req.body?.name, 60) || req.file.originalname.slice(0, 60),
    };
    save();
    broadcast(room);
    res.json({ ok: true });
  },
);

let activeUploads = 0;
app.post(
  "/api/rooms/:id/upload/:kind",
  (req, res, next) => {
    const room = rooms[req.params.id.toUpperCase()];
    const player = clean(req.headers["x-player-id"], 100);
    const kind = req.params.kind;
    const secret = req.headers["x-player-secret"];
    if (
      !room ||
      !Object.hasOwn(room.members, player) ||
      typeof secret !== "string" ||
      !secret ||
      room.members[player].secret !== secret ||
      !["map", "token", "handout", "puzzle", "prop"].includes(kind) ||
      (kind !== "token" &&
        !isDMName(room.members[player].name) &&
        req.headers["x-dm-key"] !== room.dmKey)
    ) {
      res.status(403).json({ error: "Upload ditolak." });
      return;
    }
    if (!admitted(`upload:${player}`, 12)) {
      res
        .status(429)
        .json({ error: "Terlalu banyak upload. Tunggu satu menit." });
      return;
    }
    if (activeUploads >= 4) {
      res.status(429).json({ error: "Upload sedang penuh. Coba lagi." });
      return;
    }
    activeUploads++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      activeUploads--;
    };
    res.once("finish", release);
    res.once("close", release);
    next();
  },
  (req, res, next) =>
    (req.params.kind === "token" ? tokenUpload : mapUpload).single("image")(
      req,
      res,
      next,
    ),
  (req, res) => {
    const room = rooms[req.params.id.toUpperCase()];
    const kind = req.params.kind;
    const playerId = clean(req.headers["x-player-id"], 100);
    const playerSecret = clean(req.headers["x-player-secret"], 100);
    const authorized = room && room.members[playerId]?.secret === playerSecret;
    const dm =
      authorized &&
      (isDMName(room.members[playerId].name) ||
        req.headers["x-dm-key"] === room.dmKey);
    if (
      !room ||
      !authorized ||
      !["map", "token", "handout", "puzzle", "prop"].includes(kind) ||
      (kind !== "token" && !dm) ||
      !req.file
    ) {
      if (req.file) unlinkSync(req.file.path);
      res.status(403).json({
        error:
          "Upload ditolak. Periksa akses dan format gambar (PNG, JPG, WebP, GIF).",
      });
      return;
    }
    const url = `/uploads/${req.file.filename}`;
    // Gambar puzzle jigsaw: cukup disimpan; GM memakainya lewat pengaturan minigame.
    if (kind === "puzzle") {
      res.json({ ok: true, url });
      return;
    }
    const scene = sceneFor(room, dm, playerId, clean(req.headers["x-view-scene"], 100) || undefined);
    if (
      ((kind === "token" && req.body.place !== "0" && !req.body.replaceToken) || kind === "prop") &&
      scene.tokens.length >= 100
    ) {
      unlinkSync(req.file.path);
      res.status(429).json({ error: "Maksimal 100 token per scene." });
      return;
    }
    let createdTokenId: string | undefined;
    if (kind === "prop") {
      // Gambar bebas di peta (bukan token): persegi panjang sesuai rasio gambar, DM yang menaruh.
      const aspect = Number(req.body.aspect);
      const columns = scene.grid.columns || 20;
      scene.tokens.push({
        id: randomUUID(),
        name: clean(req.body.name, 32) || "Gambar",
        image: url,
        x: 50,
        y: 50,
        ownerId: playerId,
        prop: true,
        aspect: Number.isFinite(aspect) ? Math.round(Math.max(0.05, Math.min(20, aspect)) * 1000) / 1000 : 1,
        size: Math.max(1, Math.round(columns * 0.3 * 4) / 4),
      });
    } else if (kind === "handout") {
      // Handout: shown to everyone immediately, not added to the scene or tokens.
      room.shownImage = url;
    } else if (kind === "map") {
      const previous = scene.map;
      scene.map = url;
      room.map = url;
      void mapTiles.prepare(url).catch(error => console.error("Map tile preparation failed:", error));
      if (
        previous?.startsWith("/uploads/") &&
        !Object.values(rooms).some(
          (r) =>
            r.map === previous ||
            r.tokens.some((t) => t.image === previous) ||
            r.library?.some((item) => item.image === previous) ||
            r.scenes?.some(
              (s) =>
                s.map === previous ||
                s.tokens.some((t) => t.image === previous),
            ),
        )
      )
        void mapTiles.discard(previous).then(() => unlink(path.join(uploadDir, path.basename(previous)))).catch(
          (error) => console.error("Gagal menghapus peta lama:", error),
        );
    } else if (typeof req.body.replaceToken === "string" && req.body.replaceToken) {
      // Ganti gambar token yang sudah ada (DM: token apa pun; pemain: token miliknya).
      const target = scene.tokens.find((t) => t.id === req.body.replaceToken);
      if (!target || target.minigame || (!dm && target.ownerId !== playerId)) {
        unlinkSync(req.file.path);
        res.status(403).json({ error: "Gambar token ini tidak bisa diganti." });
        return;
      }
      const linked = room.characters?.find(c => c.id === target.characterId && c.ownerId === target.ownerId);
      addToLibrary(room, { name: clean(req.body.name, 32) || target.name, image: url, ownerId: linked?.ownerId ?? playerId, characterId: linked?.id });
      // Monster: opsional terapkan ke semua token jenis yang sama + monster berikutnya.
      const all = dm && req.body.applyAll === "1" && target.monster;
      for (const s of room.scenes || [])
        for (const t of s.tokens)
          if (t.id === target.id || (all && t.monster === target.monster)) t.image = url;
      if (all) (room.monsterImages ||= {})[target.monster!] = url;
    } else {
      // Optional characterId links the new token to the uploader's own sheet in one step.
      const linked = room.characters?.find(
        (c) => c.id === req.body.characterId && c.ownerId === playerId,
      );
      // Setiap token yang diunggah ikut tersimpan di Gudang Token pemiliknya.
      addToLibrary(room, {
        name: clean(req.body.name, 32) || "Token",
        image: url,
        ownerId: playerId,
        characterId: linked?.id,
      });
      // place=0: hanya simpan ke Gudang, tidak langsung ditaruh di peta.
      if (req.body.place !== "0") {
        createdTokenId = randomUUID();
        scene.tokens.push({
          id: createdTokenId,
          // Nama dikosongkan sengaja (NPC tanpa nama): label tidak tampil di peta.
          name: typeof req.body.name === "string" ? clean(req.body.name, 32) : "Token",
          image: url,
          x: 50,
          y: 50,
          ownerId: playerId,
          size: 1,
          ...(linked && { characterId: linked.id, ...characterTokenHealth(linked) }),
        });
      }
    }
    room.tokens = scene.tokens;
    save();
    broadcast(room);
    res.json({ ok: true, ...(createdTokenId ? { id: createdTokenId } : {}) });
  },
);

app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    res.status(error instanceof multer.MulterError ? 413 : 500).json({
      error:
        error instanceof multer.MulterError
          ? "Gambar token maksimal 10 MB."
          : "Terjadi kesalahan server.",
    });
  },
);

const dist = path.join(root, "dist");
app.use(express.static(dist));
app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
for (const room of Object.values(rooms))
  for (const game of room.minigames ?? [])
    if (game.kind === "mahjong") scheduleMahjongClaim(room, game);

const port = Number(process.env.PORT) || 3001;
// Settlement belongs to the server. Persisted deadlines also recover a wheel
// spin after a restart, even if every browser has closed the minigame dialog.
setInterval(() => {
  for (const room of Object.values(rooms)) {
    let changed = false;
    for (const game of room.minigames ?? []) if (tickCasino(game, room)) changed = true;
    if (changed) { undoStates.delete(room.id); save(); broadcast(room); }
  }
}, 200).unref();
http.listen(port, "0.0.0.0", () =>
  console.log(`Meja Petualang berjalan di http://localhost:${port}`),
);
