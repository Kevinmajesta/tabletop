import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from 'react-dom';
import { io, type Socket } from "socket.io-client";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Coffee,
  Compass,
  Crown,
  Dice5,
  Grid2X2,
  GripVertical,
  Hand,
  ImagePlus,
  Link2,
  LogIn,
  Footprints,
  Rows2,
  Columns2,
  MessageCircle,
  Minus,
  MousePointer2,
  Package,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  RotateCw,
  Send,
  Shield,
  Sparkles,
  Trash2,
  UserRound,
  Skull,
  Eye,
  EyeOff,
  Upload,
  Users,
  X,
} from "lucide-react";
import "./style.css";
import "./dice-animation.css";
import "./tabletop.css";
import "./characters.css";
import "./theme.css";
import "./start-templates/template-3.css"; // ganti ke template-1.css / template-2.css untuk tampilan lain
import DieIcon from "./DieIcon";
import RollCard from "./RollCard";
import RuleSearch from "./RuleSearch";
import TokenVisionSettings from "./TokenVisionSettings";
import AdjacentMap, { type AdjacentMapHandle } from "./AdjacentMap";
import { adjacentMapLayout, boundMapPan, cameraTransform, readSurfaceCamera, type CanvasInput } from "./map-layout";
import { tokenLayoutStyle } from "./token-layout";
import TokenConditionPicker, { TokenConditionBadge } from "./TokenConditions";
import TokenLibrary, { LIBRARY_DRAG, type LibraryItem } from "./TokenLibrary";
import { RestControl, RestOverlay, type RestState } from "./RestScreen";
import "./table-polish.css";
import "./weather.css";
import "./table-motion.css";
import "./dice-panel.css";
import "./chat-macros.css";
import "./split-party.css";
const AnimatedDiceScene = lazy(() => import("./DiceScene"));
const DiceAppearancePreview = lazy(() => import("./DiceScene").then(module => ({ default: module.DiceAppearancePreview })));
const NaturalRollEffect = lazy(() => import("./NaturalRollEffect"));
const BoardTools = lazy(() => import("./BoardTools"));
const Minigames = lazy(() => import("./Minigames"));
function DiceScene(props: { roll: DiceRoll; onComplete: () => void; color?: number; numberColor?: PlayerColor; skin?: DiceSkin }) {
  const instant = localStorage.getItem("meja-dice-animation") === "off";
  useEffect(() => {
    if (instant) props.onComplete();
  }, [props.roll, instant]);
  return instant ? (
    <p>Animasi dimatikan. Hasil dadu fisika tetap digunakan.</p>
  ) : (
    <Suspense fallback={<p role="status">Memuat dadu 3D…</p>}>
      <AnimatedDiceScene {...props} />
    </Suspense>
  );
}
function DiceOverlay({ children }: { children: React.ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const overlay = layer.current;
    if (!overlay?.showPopover) return;
    overlay.showPopover();
    return () => {
      if (overlay.isConnected) overlay.hidePopover();
    };
  }, []);
  return createPortal(
    <div className="dice-animation" popover="manual" ref={layer}>{children}</div>,
    document.body,
  );
}
import type { Game } from '../server/minigames';
import { gameCatalog } from '../server/game-catalog';
import type { Character } from "../server/characters";
import { blocksMovement, canMoveToken, canRotateToken, distance, PROP_MIN, PROP_MAX, offTable, offTableAllowed, walkAllowed, insideMinigameArea, readMinigameArea, attachmentPartner, attachmentMoves, translatePartyGroup, type BoardToken, type MinigameArea, type Scene } from "../server/tabletop";
import { MinigameAreas, type AreaDrawing } from "./MinigameAreas";
import { MinefieldLayer, MinefieldPanel, type MineBurst, type MineMode } from "./Minefield";
import { pathCells, type Cell } from "../server/minefield";
import { RuneAltarLayer, RuneAltarPanel } from "./RuneAltar";
// Gambar peta bebas di mana saja; token minigame boleh keluar tabel tapi snap ke grid di dalam tabel.
const freeOf = (t?: { prop?: true; minigame?: string }) => (t?.prop ? true : t?.minigame ? ("edge" as const) : false);
import type { DiceRoll } from "../server/dice-physics";
import { randomId } from "./random-id";
import { PlayerColorPicker } from "./PlayerColorPalette";
import { resolveDiceColor, type DiceSkin, type PlayerColor, type PlayerColorKey } from "../server/tabletop";
import DiceCasePanel, { type CaseReply } from "./DiceCasePanel";
import type { DiceCase } from "../server/dice-case";
import { automaticDiceNumberColor, diceSkinPreview } from "./dice-skins";

const MAP_MIN_ZOOM = 0.5;
const MAP_MAX_ZOOM = 10;
const TOKEN_ROTATION_STEP = 15;

const rotationDegrees = (angle: number) => ((Math.round(angle) % 360) + 360) % 360;
const pointerBearing = (x: number, y: number) => Math.atan2(y, x) * 180 / Math.PI;

type Token = BoardToken;
type TokenMove = Pick<Token, "id" | "x" | "y">;
type TokenPreview = TokenMove & { sceneId: string; request: number };

function withTokenPositions(room: Room | null, moves: readonly TokenMove[]) {
  if (!room || !moves.length) return room;
  const positions = new Map(moves.map(move => [move.id, move]));
  let changed = false;
  const tokens = room.tokens.map(token => {
    const move = positions.get(token.id);
    if (!move || (token.x === move.x && token.y === move.y)) return token;
    changed = true;
    return { ...token, x: move.x, y: move.y };
  });
  return changed ? { ...room, tokens, scenes: room.scenes?.map(scene => scene.id === room.activeSceneId ? { ...scene, tokens } : scene) } : room;
}
// Gambar token: putaran (non-prop; prop diputar di wadahnya) lalu cermin kiri-kanan.
function tokenImageTransform(token: Token): React.CSSProperties | undefined {
  const parts = [token.rotation && !token.prop ? `rotate(${token.rotation}deg)` : "", token.flipped ? "scaleX(-1)" : ""].filter(Boolean);
  return parts.length ? { transform: parts.join(" ") } : undefined;
}
type Message = {
  id: string;
  whisperTo?: { id: string; name: string };
  name: string;
  text: string;
  time: number;
  kind: "chat" | "roll" | "system" | "status";
  roll?: { sides: number; modifier: number; values: number[]; total: number };
  label?: string;
  mastery?: { name: string; note: string };
};
type Room = {
  id: string;
  title: string;
  map: string | null;
  tokens: Token[];
  messages: Message[];
  scenes?: Scene[];
  activeSceneId?: string;
  publishedSceneId?: string;
  pairedScene?: { id: string; name: string; aspect: number } | null;
  playerScenes?: Record<string, string>;
  shownImage?: string | null;
  ambience?: { url: string; name: string } | null;
  rest?: RestState | null;
  library?: LibraryItem[];
  characters?: Character[];
  allyBuffs?: string[];
  minigames?: Game[];
  members: { id: string; name: string; online: boolean; dm: boolean; status?: "afk" | "hand"; diceColor?: PlayerColor; diceNumberColor?: PlayerColor; pointerColor?: PlayerColor; diceSkin?: DiceSkin; diceCase?: Omit<DiceCase, "grants"> }[];
};
type Identity = {
  name: string;
  playerId: string;
  playerSecret: string;
  dmKey?: string;
};

const getRoomId = () =>
  new URLSearchParams(location.search).get("room")?.toUpperCase() || "";
const identityKey = (id: string) => `meja-petualang:${id}`;
// Layar terbelah DM: tiap panel adalah jendela aplikasi sendiri (?view=<scene>&embed=1) dengan scene pilihannya.
const urlParams = new URLSearchParams(location.search);
const embedded = urlParams.get("embed") === "1";
const surfaceMode = embedded && urlParams.get('surface') === '1';
const viewScene = { current: urlParams.get("view") || "" };
const readIdentity = (id: string): Identity | null => {
  try {
    return JSON.parse(localStorage.getItem(identityKey(id)) || "null");
  } catch {
    return null;
  }
};
const Characters = lazy(() => import("./Characters"));
const MonsterSheet = lazy(() => import("./MonsterSheet"));

function fitLobbyNamePicker(element: HTMLDetailsElement) {
  if (!element.open) return;
  const rect = element.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - 16;
  const above = rect.top - 16;
  const opensUp = below < 150 && above > below;
  element.dataset.opensUp = String(opensUp);
  element.style.setProperty("--lobby-menu-height", `${Math.max(0, Math.min(232, opensUp ? above : below))}px`);
}

function LobbyNamePicker({ names, name, disabled, onSelect }: {
  names: string[]; name: string; disabled: boolean; onSelect: (name: string) => void;
}) {
  const picker = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const element = picker.current;
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) element.open = false;
    };
    const fit = () => { if (picker.current) fitLobbyNamePicker(picker.current); };
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("resize", fit);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <details className="lobby-name-picker" ref={picker} onToggle={event => fitLobbyNamePicker(event.currentTarget)}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={event => {
        if (disabled) return;
        const panel = event.currentTarget;
        if (event.key === "Escape" && panel.open) {
          event.preventDefault();
          event.stopPropagation();
          panel.open = false;
          trigger.current?.focus();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && (!panel.open || (event.key !== "Home" && event.key !== "End"))) return;
        event.preventDefault();
        panel.open = true;
        const buttons = [...panel.querySelectorAll("button")];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
          : event.key === "ArrowDown" ? (index + 1) % buttons.length : (index <= 0 ? buttons.length - 1 : index - 1);
        buttons[next]?.focus();
      }}>
      <summary ref={trigger} aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}>
        <Users size={16} aria-hidden="true" /> Pilih nama <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul aria-label="Daftar nama pemain">
        {names.map(playerName => (
          <li key={playerName}>
            <button type="button" disabled={disabled} aria-current={name === playerName ? true : undefined} onClick={() => {
              onSelect(playerName);
              if (picker.current) picker.current.open = false;
              trigger.current?.focus();
            }}>
              {playerName}{name === playerName && <Check size={15} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function App() {
  const [roomId, setRoomId] = useState(getRoomId);
  const [serverRoom, setRoom] = useState<Room | null>(null);
  const pendingTokenMoves = useRef(new Map<string, TokenPreview>());
  const [tokenPreviews, setTokenPreviews] = useState<ReadonlyMap<string, TokenPreview>>(pendingTokenMoves.current);
  const moveRequestId = useRef(0);
  const room = useMemo(() => tokenPreviews.size
    ? withTokenPositions(serverRoom, [...tokenPreviews.values()].filter(move => move.sceneId === serverRoom?.activeSceneId))
    : serverRoom, [serverRoom, tokenPreviews]);
  const [identity, setIdentity] = useState<Identity | null>(() =>
    readIdentity(getRoomId()),
  );
  const [isDM, setIsDM] = useState(false);
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState("");
  const [lobbyNames, setLobbyNames] = useState<string[]>([]);
  const [lobbyVersion, setLobbyVersion] = useState(0);
  const [tokenScreen, setTokenScreen] = useState<string[]>([]);
  const [joinCode, setJoinCode] = useState(getRoomId);
  const [mode] = useState<"create">("create");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState("");
  const [chatRecipient, setChatRecipient] = useState("");
  const [whisperSending, setWhisperSending] = useState(false);
  const [whisperError, setWhisperError] = useState("");
  const chatRecipientExists = !chatRecipient || !!room?.members.some(member => member.id === chatRecipient);
  useEffect(() => {
    setChat("");
    setChatRecipient("");
    setWhisperSending(false);
    setWhisperError("");
  }, [roomId, identity]);
  const [selected, setSelected] = useState<string | null>(null);
  // Seleksi grup: Ctrl+klik token atau Shift+seret kotak di peta. Seret salah satu anggota memindahkan semuanya.
  const [group, setGroup] = useState<string[]>([]);
  const [box, setBox] = useState<{ pointerId: number; x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  // Lantai Jebakan: mode klik kotak, sudut area pertama (GM), dan animasi ledakan.
  const [mineMode, setMineMode] = useState<MineMode>(null);
  const [mineCorner, setMineCorner] = useState<Cell | null>(null);
  // Altar Rune: GM sedang memilih letak (klik kotak kiri-atas).
  const [altarPick, setAltarPick] = useState(false);
  const [mineBursts, setMineBursts] = useState<(MineBurst & { sceneId: string })[]>([]);
  const groupDrag = useRef<{ lead: { x: number; y: number }; prop: boolean | "edge"; together: boolean; members: { id: string; x: number; y: number; prop: boolean }[] } | null>(null);
  const dragPositions = useRef<TokenMove[]>([]);
  const [openMinigame, setOpenMinigame] = useState<string | null>(null);
  const [areaDrawing, setAreaDrawing] = useState<AreaDrawing | null>(null);
  const [showMinigameAreas, setShowMinigameAreas] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sidebar, setSidebar] = useState<"chat" | "players">("chat");
  const [removingMember, setRemovingMember] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(() => !embedded && window.innerWidth >= 900);
  // Dua meja (GM): meja bawah menampilkan scene kedua di bawah meja utama; menu tetap satu untuk meja atas.
  const [dualScene, setDualScene] = useState<string | null>(null);
  const [pairingScene, setPairingScene] = useState(false);
  const [mapTool, setMapTool] = useState<"select" | "pan">("select");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(true);
  useEffect(() => setImageOpen(true), [room?.shownImage]);
  const [audioMuted, setAudioMuted] = useState(() => localStorage.getItem("meja-audio-muted") === "1");
  const [audioVolume, setAudioVolume] = useState(() => Number(localStorage.getItem("meja-audio-volume") ?? 0.5));
  const ambience = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ambience.current;
    if (!el) return;
    el.volume = audioVolume;
    el.muted = audioMuted;
    // Browsers block autoplay until a user gesture; the catch keeps a silent failure from throwing.
    if (room?.ambience) el.play().catch(() => undefined);
    localStorage.setItem("meja-audio-muted", audioMuted ? "1" : "0");
    localStorage.setItem("meja-audio-volume", String(audioVolume));
  }, [room?.ambience?.url, audioMuted, audioVolume]);
  const [zoom, setZoom] = useState(1);
  const [sharedZoom, setSharedZoom] = useState(1);
  const [surfaceSize, setSurfaceSize] = useState<{ width: number; height: number } | null>(null);
  const surfaceSizeRef = useRef(surfaceSize);
  const sharedZoomRef = useRef(1);
  const surfacePanDistance = useRef(0);
  const surfacePanOrigin = useRef({ x: 0, y: 0 });
  const surfacePanLast = useRef({ x: 0, y: 0 });
  const renderZoom = surfaceMode ? sharedZoom : zoom;
  const zoomRef = useRef(zoom);
  const panRef = useRef({ x: 0, y: 0 });
  const worldRef = useRef<HTMLDivElement>(null);
  const adjacentMapRef = useRef<AdjacentMapHandle>(null);
  const cameraBounds = useRef({ viewport: { width: 1200, height: 800 }, world: { width: 1200, height: 800, primaryWidth: 1200, secondaryLeft: 1200 } });
  const cameraFrame = useRef<number | null>(null);
  useEffect(() => {
    const cancelFrames = () => {
      if (cameraFrame.current !== null) cancelAnimationFrame(cameraFrame.current);
      cameraFrame.current = null;
    };
    // Strict Mode and Fast Refresh reuse these refs after effect cleanup.
    cancelFrames();
    setPan(current => current);
    return cancelFrames;
  }, []);
  function setPan(next: { x: number; y: number } | ((current: { x: number; y: number }) => { x: number; y: number })) {
    if (surfaceMode) return;
    const proposed = typeof next === 'function' ? next(panRef.current) : next;
    if (!Number.isFinite(proposed.x) || !Number.isFinite(proposed.y)) return;
    panRef.current = boundMapPan(proposed, cameraBounds.current.viewport, cameraBounds.current.world, zoomRef.current);
    if (cameraFrame.current !== null) return;
    cameraFrame.current = requestAnimationFrame(() => {
      cameraFrame.current = null;
      if (worldRef.current) worldRef.current.style.transform = cameraTransform(panRef.current, zoomRef.current);
      adjacentMapRef.current?.paint(panRef.current, zoomRef.current);
    });
  }
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [mapSize, setMapSize] = useState({ width: 1200, height: 800 });
  const [uploading, setUploading] = useState(false);
  const [diceOpen, setDiceOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryDrop, setLibraryDrop] = useState(false);
  useEffect(() => {
    if (diceOpen && window.innerWidth <= 900) setPanelOpen(false);
  }, [diceOpen]);
  useEffect(() => {
    void fetch('/api/token-screen').then(response => response.ok ? response.json() : null).then(data => setTokenScreen(data?.portraits || []));
  }, []);
  const [charactersLoaded, setCharactersLoaded] = useState(false);
  // Ganti gambar token: untuk monster, default diterapkan ke semua monster sejenis.
  const [imageForAll, setImageForAll] = useState(true);
  // Token monster yang stat block-nya sedang dibuka DM.
  const [monsterSheet, setMonsterSheet] = useState<string | null>(null);
  const [requestedCharacter, setRequestedCharacter] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  useEffect(() => {
    const open = () => mapInput.current?.click();
    window.addEventListener("tabletop:dm-upload", open);
    return () => window.removeEventListener("tabletop:dm-upload", open);
  }, []);
  const [diceEffects, setDiceEffects] = useState(
    () => localStorage.getItem("meja-dice-animation") !== "off",
  );
  const [modifier, setModifier] = useState(0);
  const [rollMode, setRollMode] = useState<"normal" | "advantage" | "disadvantage">("normal");
  const [diceCount, setDiceCount] = useState(1);
  const [diceHover, setDiceHover] = useState<number | null>(null);
  type DiceAnimation = {
    id: string;
    name: string;
    text: string;
    roll: DiceRoll;
    color: number;
    numberColor?: PlayerColor;
    skin?: DiceSkin;
    revealed: boolean;
    revealedAt?: number;
  };
  const [diceAnimations, setDiceAnimations] = useState<DiceAnimation[]>([]);
  const [pendingRollIds, setPendingRollIds] = useState<string[]>([]);
  const [rolling, setRolling] = useState(false);
  const [rollError, setRollError] = useState("");
  const socketRef = useRef<Socket | null>(null);
  const mapInput = useRef<HTMLInputElement>(null);
  const tokenInput = useRef<HTMLInputElement>(null);
  const handoutInput = useRef<HTMLInputElement>(null);
  const propInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const panning = useRef<{
    pointerId: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);
  const messagesEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const release = (event: Event) => {
      const drag = panning.current;
      if (!drag || ('pointerId' in event && event.pointerId !== drag.pointerId)) return;
      if (surfaceMode) sendSurfacePan('pan-end', { pointerId: drag.pointerId, clientX: surfacePanLast.current.x, clientY: surfacePanLast.current.y, type: 'pointercancel' });
      panning.current = null;
    };
    window.addEventListener('blur', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('lostpointercapture', release);
    return () => { window.removeEventListener('blur', release); window.removeEventListener('pointercancel', release); window.removeEventListener('lostpointercapture', release); };
  }, []);
  const dragging = useRef<string | null>(null);
  const copiedToken = useRef<string | null>(null);
  const lastTokenMove = useRef(0);
  const tokenDragStart = useRef<{ x: number; y: number } | null>(null);
  const [movement, setMovement] = useState<{
    id: string;
    a: { x: number; y: number };
    b: { x: number; y: number };
  } | null>(null);
  const [previewTokenId, setPreviewTokenId] = useState<string | null>(null);
  const [combatOrderOpen, setCombatOrderOpen] = useState(true);
  // Panel urutan combat bisa diseret lewat judulnya. Posisinya diingat per browser.
  const combatOrderRef = useRef<HTMLElement>(null);
  const combatDrag = useRef<{ pointerId: number; offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null);
  const combatDragged = useRef(false);
  const [combatOrderPos, setCombatOrderPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("meja-combat-order-pos") || "null");
      return saved && typeof saved.x === "number" && typeof saved.y === "number" ? saved : null;
    } catch {
      return null;
    }
  });
  const clampCombatOrder = (x: number, y: number) => {
    const panel = combatOrderRef.current;
    const area = panel?.offsetParent as HTMLElement | null;
    if (!panel || !area) return { x, y };
    return {
      x: Math.round(Math.max(0, Math.min(x, area.clientWidth - panel.offsetWidth))),
      y: Math.round(Math.max(0, Math.min(y, area.clientHeight - panel.offsetHeight))),
    };
  };
  function startCombatDrag(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !combatOrderRef.current) return;
    const rect = combatOrderRef.current.getBoundingClientRect();
    combatDrag.current = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveCombatDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = combatDrag.current;
    const area = combatOrderRef.current?.offsetParent as HTMLElement | null;
    if (!drag || drag.pointerId !== event.pointerId || !area) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    drag.moved = true;
    const box = area.getBoundingClientRect();
    setCombatOrderPos(clampCombatOrder(event.clientX - box.left - drag.offsetX, event.clientY - box.top - drag.offsetY));
  }
  function endCombatDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = combatDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    combatDrag.current = null;
    combatDragged.current = drag.moved;
    if (drag.moved) {
      setCombatOrderPos((pos) => {
        try { if (pos) localStorage.setItem("meja-combat-order-pos", JSON.stringify(pos)); } catch { /* storage diblokir: posisi hanya bertahan sampai reload */ }
        return pos;
      });
    }
  }
  const activeScene = room?.scenes?.find((s) => s.id === room.activeSceneId);
  const myColors = room?.members.find(member => member.id === identity?.playerId);
  const selectedDiceSkin = myColors?.diceSkin ?? "classic";
  const diceBodyColor = resolveDiceColor(identity?.playerId ?? "", myColors?.diceColor);
  const diceBodyHex: PlayerColor = `#${diceBodyColor.toString(16).padStart(6, "0")}`;
  const diceNumberFallback = automaticDiceNumberColor(diceBodyColor, selectedDiceSkin);
  const selectedDiceTexture = diceOpen ? diceSkinPreview(selectedDiceSkin) : undefined;
  function changePlayerColor(key: PlayerColorKey, color: PlayerColor | null) {
    libraryCall("member:color", { key, color }, "Warna gagal disimpan.");
  }
  function requestPlayerAction(event: string, payload: unknown): Promise<CaseReply> {
    return new Promise((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket?.connected) return reject(new Error("Connection lost. Reconnect and try again."));
      socket.timeout(8000).emit(event, payload, (timeout: Error | null, reply?: CaseReply) => {
        if (timeout || !reply) reject(new Error("No result received yet. Select Retry to check."));
        else resolve(reply);
      });
    });
  }
  const areaTokens = (room?.tokens || []).filter(token => token.minigameArea && (room?.minigames || []).some(game => game.tokenId === token.id));
  // Jendela layar terbelah: ingat scene yang sedang dibuka supaya tetap sama saat tersambung ulang atau di-refresh.
  useEffect(() => {
    if (!viewScene.current || !room?.activeSceneId || viewScene.current === room.activeSceneId) return;
    viewScene.current = room.activeSceneId;
    const url = new URL(location.href);
    url.searchParams.set("view", room.activeSceneId);
    history.replaceState(null, "", url);
  }, [room?.activeSceneId]);
  // Garis grid diatur DM per scene dan berlaku untuk semua pemain.
  const gridVisible = !activeScene?.gridHidden && !surfaceMode && !(!embedded && !dualScene && room?.pairedScene);
  function toggleGrid() {
    if (!isDM || !activeScene) return;
    socketRef.current?.emit("tabletop:action", { type: "scene:settings", sceneId: activeScene.id, gridHidden: gridVisible });
  }
  const toggleGridRef = useRef(toggleGrid);
  toggleGridRef.current = toggleGrid;

  const combatants = activeScene?.combat.active
    ? activeScene.combat.ids.map((id) => activeScene.tokens.find((token) => token.id === id)).filter((token): token is Token => !!token)
    : [];
  const hasCombatants = combatants.length > 0;
  const combatTurn = activeScene?.combat.turn ?? -1;
  const [advancingCombat, setAdvancingCombat] = useState(false);
  useEffect(() => {
    const panel = combatOrderRef.current;
    const area = panel?.offsetParent;
    if (!combatOrderPos || !panel || !area) return;
    const observer = new ResizeObserver(() => setCombatOrderPos((pos) => {
      if (!pos) return pos;
      const next = clampCombatOrder(pos.x, pos.y);
      return next.x === pos.x && next.y === pos.y ? pos : next;
    }));
    observer.observe(panel);
    observer.observe(area);
    return () => observer.disconnect();
  }, [!!combatOrderPos, hasCombatants]);
  function advanceCombat() {
    const socket = socketRef.current;
    if (!isDM || !connected || !socket || !activeScene?.combat.active || advancingCombat) return;
    setAdvancingCombat(true);
    setError("");
    socket.timeout(5000).emit("tabletop:action", { type: "combat:next", sceneId: activeScene.id }, (timeout: Error | null, result?: { error?: string }) => {
      setAdvancingCombat(false);
      if (timeout || result?.error) setError(result?.error || "Pergantian giliran belum terkonfirmasi.");
    });
  }
  // Tirai transisi saat DM mengganti scene. Tidak muncul saat pertama kali masuk room.
  const [sceneCurtain, setSceneCurtain] = useState<{ id: string; name: string } | null>(null);
  const lastSceneId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = activeScene?.id;
    if (id && lastSceneId.current && lastSceneId.current !== id) setSceneCurtain({ id, name: activeScene?.name || "" });
    lastSceneId.current = id;
  }, [activeScene?.id]);
  const nextCombatant = combatants.length > 1 ? combatants[(combatTurn + 1) % combatants.length] : undefined;
  const nextCombatantLabel = nextCombatant && <small>Berikutnya: {nextCombatant.name || "Tanpa nama"}</small>;
  const displayMap = activeScene?.map;
  const pairedScene = !embedded && !(isDM && dualScene) ? room?.pairedScene : null;
  function pairScene(id: string | null) {
    const socket = socketRef.current;
    if (!isDM || !connected || !activeScene || !socket || pairingScene) return;
    setPairingScene(true);
    setError('');
    socket.timeout(5000).emit('tabletop:action', { type: 'scene:pair', sceneId: activeScene.id, id }, (timeout: Error | null, result?: { ok?: boolean; error?: string }) => {
      setPairingScene(false);
      if (timeout || !result?.ok) setError(result?.error || 'Dua map gagal diatur. Coba lagi.');
      else { zoomRef.current = 1; setZoom(1); setPan({ x: 0, y: 0 }); }
    });
  }
  useEffect(() => {
    if (!surfaceMode) return;
    const apply = (value: unknown) => {
      const camera = readSurfaceCamera(value);
      if (!camera) return;
      panRef.current = { x: camera.x, y: camera.y };
      zoomRef.current = camera.zoom;
      if (worldRef.current) worldRef.current.style.transform = cameraTransform(panRef.current, camera.zoom);
      if (surfaceSizeRef.current?.width !== camera.width || surfaceSizeRef.current.height !== camera.height) {
        surfaceSizeRef.current = { width: camera.width, height: camera.height };
        setSurfaceSize(surfaceSizeRef.current);
      }
      if (sharedZoomRef.current !== camera.zoom) { sharedZoomRef.current = camera.zoom; setSharedZoom(camera.zoom); }
    };
    const message = (event: MessageEvent) => {
      if (event.origin === location.origin && event.source === window.parent && event.data?.type === 'tabletop:canvas-camera') apply(event.data);
    };
    const camera = (event: Event) => apply((event as CustomEvent).detail);
    window.addEventListener('message', message);
    window.addEventListener('tabletop:canvas-camera', camera);
    window.parent.postMessage({ type: 'tabletop:canvas-ready' }, location.origin);
    return () => { window.removeEventListener('message', message); window.removeEventListener('tabletop:canvas-camera', camera); };
  }, []);
  const columns = activeScene?.grid.columns ?? 20;
  const selectedToken = room?.tokens.find((token) => token.id === selected);
  // Mode klik kotak berakhir saat ladang dihapus, diaktifkan/dikembalikan ke draf, atau scene berganti.
  const mineState = activeScene?.minefield ? `${activeScene.id}:${activeScene.minefield.armed}` : "";
  useEffect(() => { setMineMode(null); setMineCorner(null); }, [mineState]);
  // Altar Rune: posisi token milik penonton ini (untuk menaruh angka), dan batalkan pilih-letak saat scene berganti.
  const myAltarCells = activeScene?.runeAltar && identity
    ? (room?.tokens || []).filter((t) => t.ownerId === identity.playerId && !t.prop && !t.minigame).map((t) => ({ x: t.x, y: t.y }))
    : [];
  useEffect(() => { setAltarPick(false); }, [activeScene?.id, activeScene?.runeAltar?.armed]);
  const canEditSelected = selectedToken && (isDM || selectedToken.ownerId === identity?.playerId);
  function canMovePartyToken(token: Token) {
    return canMoveToken(token, identity?.playerId ?? "", isDM,
      room?.members.some(member => member.id === token.ownerId && !member.dm) ?? false);
  }
  function canGroupToken(token: Token) {
    return isDM || (!token.minigame && canMovePartyToken(token));
  }
  const partyGroup = !isDM && group.length > 1 &&
    group.every(id => room?.tokens.some(token => token.id === id && !token.prop && !token.minigame &&
      room.members.some(member => member.id === token.ownerId && !member.dm))) &&
    room?.tokens.some(token => group.includes(token.id) && token.ownerId === identity?.playerId && !token.prop && !token.minigame) &&
    room?.tokens.some(token => group.includes(token.id) && token.ownerId !== identity?.playerId);
  const canRotateSelected = selectedToken && canRotateToken(selectedToken, identity?.playerId ?? "", isDM);
  // Stat block yang sedang terbuka ikut pindah ke monster lain yang dipilih DM.
  useEffect(() => {
    if (monsterSheet && selectedToken?.monster && selectedToken.id !== monsterSheet) setMonsterSheet(selectedToken.id);
  }, [selectedToken?.id]);
  const arrowMoveRef = useRef<(dx: number, dy: number) => boolean>(() => false);
  useEffect(() => {
    const onArrow = (event: KeyboardEvent) => {
      const dir = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[event.key];
      if (!dir || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable],[role=dialog],dialog")) return;
      if (document.querySelector("dialog[open]")) return;
      if (arrowMoveRef.current(dir[0], dir[1])) event.preventDefault();
    };
    window.addEventListener("keydown", onArrow);
    return () => window.removeEventListener("keydown", onArrow);
  }, []);
  // Q/E memutar token terpilih 15° (hanya token yang boleh diubah).
  const rotateHotkeyRef = useRef((_step: number) => {});
  rotateHotkeyRef.current = (step: number) => {
    if (!connected || !canRotateSelected || !selectedToken) return;
    turnToken(selectedToken.id, (selectedToken.rotation ?? 0) + step, true);
  };
  // R mencerminkan token terpilih (kiri-kanan). Tanpa token terpilih, R tetap membuka penggaris.
  const flipHotkeyRef = useRef((): boolean => false);
  flipHotkeyRef.current = () => {
    if (!canEditSelected || !selectedToken || selectedToken.minigame) return false;
    flipToken(selectedToken.id, !selectedToken.flipped);
    return true;
  };
  useEffect(() => {
    const onFlip = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "r" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable],[role=dialog],dialog") || document.querySelector("dialog[open]")) return;
      if (flipHotkeyRef.current()) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    // Capture: jalan sebelum shortcut R (penggaris) di BoardTools.
    window.addEventListener("keydown", onFlip, true);
    return () => window.removeEventListener("keydown", onFlip, true);
  }, []);
  // Esc menutup panel token (Dead/ukuran) dengan melepas pilihan, kecuali saat sedang mengetik.
  useEffect(() => {
    if (!selected && !group.length) return;
    const close = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "Escape" || el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      setSelected(null);
      setGroup([]);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selected, group.length]);
  useEffect(() => {
    setSelected(null);
    setGroup([]);
    updateTokenPreviews(new Map());
    setAreaDrawing(null);
    groupDrag.current = null;
    setPan({ x: 0, y: 0 });
    setMovement(null);
    dragging.current = null;
    dragPositions.current = [];
    turningToken.current = null;
    copiedToken.current = null;
  }, [room?.activeSceneId]);
  // One floating panel at a time: announce ours, close ours when another opens.
  useEffect(() => {
    if (toolsOpen || diceOpen) window.dispatchEvent(new Event("tabletop:popover-open"));
  }, [toolsOpen, diceOpen]);
  useEffect(() => {
    const close = () => { setToolsOpen(false); setDiceOpen(false); };
    for (const name of ["tabletop:tools-open", "tabletop:quick-open", "tabletop:pages-open"]) window.addEventListener(name, close);
    return () => { for (const name of ["tabletop:tools-open", "tabletop:quick-open", "tabletop:pages-open"]) window.removeEventListener(name, close); };
  }, []);
  useEffect(() => {
    // Plain-key rail shortcuts; R/P are owned by BoardTools.
    const hotkeys = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (key === "v") setMapTool("select");
      else if (key === "h") setMapTool("pan");
      else if (key === "g") toggleGridRef.current();
      else if (key === "d") { setDiceOpen((value) => !value); setToolsOpen(false); }
      else if (key === "q" || key === "e") rotateHotkeyRef.current(key === "e" ? TOKEN_ROTATION_STEP : -TOKEN_ROTATION_STEP);
    };
    window.addEventListener("keydown", hotkeys);
    return () => window.removeEventListener("keydown", hotkeys);
  }, []);
  useEffect(() => {
    // "/" atau Ctrl+K membuka pencarian aturan & spell; "/" tidak aktif saat mengetik, keduanya tidak aktif saat ada dialog.
    const openRules = (event: KeyboardEvent) => {
      const ctrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (!ctrlK && !slash) return;
      if (slash && (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setRulesOpen((value) => (ctrlK ? !value : true));
    };
    window.addEventListener("keydown", openRules);
    return () => window.removeEventListener("keydown", openRules);
  }, []);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      if (event.key.toLowerCase() === "c" && canEditSelected && !selectedToken?.minigame) {
        event.preventDefault();
        copiedToken.current = selectedToken!.id;
      }
      if (event.key.toLowerCase() === "v" && copiedToken.current && socketRef.current) {
        event.preventDefault();
        socketRef.current.timeout(5000).emit("token:duplicate", copiedToken.current, (timeout: Error | null, result?: { error?: string; id?: string }) => {
          if (timeout || result?.error) setError(result?.error || "Token gagal ditempel.");
          else if (result?.id) { copiedToken.current = result.id; setSelected(result.id); }
        });
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [canEditSelected, selectedToken]);
  // Delete / Backspace menghapus token yang dipilih. Tidak aktif saat mengetik atau saat ada dialog terbuka.
  const [removedNotice, setRemovedNotice] = useState<{ name: string; at: number } | null>(null);
  useEffect(() => {
    if (!removedNotice) return;
    const timer = window.setTimeout(() => setRemovedNotice(null), 7000);
    return () => window.clearTimeout(timer);
  }, [removedNotice]);
  function removeSelectedToken() {
    if (group.length > 1 && socketRef.current) {
      const doomed = (room?.tokens || []).filter((t) => group.includes(t.id) && !t.minigame && (isDM || t.ownerId === identity?.playerId));
      for (const t of doomed) socketRef.current.emit("token:remove", t.id);
      setSelected(null);
      setGroup([]);
      if (doomed.length) setRemovedNotice({ name: doomed.length === 1 ? doomed[0].name : `${doomed.length} token`, at: Date.now() });
      return;
    }
    if (!selectedToken || !canEditSelected || !socketRef.current) return;
    socketRef.current.emit("token:remove", selectedToken.id);
    setSelected(null);
    if (!selectedToken.minigame) setRemovedNotice({ name: selectedToken.name, at: Date.now() });
  }
  useEffect(() => {
    const onDelete = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      if (document.querySelector("dialog[open]")) return;
      if (group.length > 1) { event.preventDefault(); removeSelectedToken(); return; }
      if (!selectedToken || !canEditSelected) return;
      event.preventDefault();
      if (selectedToken.minigame) { setError("Token minigame dihapus lewat menu Minigame, karena ronde permainannya ikut terhapus."); return; }
      removeSelectedToken();
    };
    window.addEventListener("keydown", onDelete);
    return () => window.removeEventListener("keydown", onDelete);
  }, [canEditSelected, selectedToken, group, room?.tokens]);

  useEffect(() => {
    if (!roomId || !identity) return;
    const socket = io();
    socketRef.current = socket;

    const memberRemoved = () => {
      if (readIdentity(roomId)?.playerId === identity.playerId) localStorage.removeItem(identityKey(roomId));
      history.replaceState({}, "", location.pathname);
      setConnected(false);
      setIsDM(false);
      setRoom(null);
      setRoomId("");
      setIdentity(null);
      setError("DM telah menghapus keanggotaanmu dari campaign ini.");
    };
    const join = () =>
      socket.emit(
        "room:join",
        { roomId, ...identity, ...(viewScene.current ? { view: viewScene.current } : {}) },
        (result: { ok?: boolean; isDM?: boolean; error?: string; removed?: boolean }) => {
          if (result.ok) {
            socket.emit("room:patches");
            setConnected(true);
            setIsDM(!!result.isDM);
            setError("");
          } else if (result.removed) {
            memberRemoved();
          } else {
            setConnected(false);
            setError(result.error || "Tidak dapat masuk ke ruang.");
          }
        },
      );
    const rollTimers = new Set<number>();
    socket.on("connect", join);
    socket.on("member:removed", memberRemoved);
    socket.on("disconnect", () => {
      setConnected(false);
      updateTokenPreviews(new Map());
    });
    socket.on(
      "dice:animation",
      (animation: {
        id: string;
        name: string;
        text: string;
        roll: DiceRoll;
        color: number;
        numberColor?: PlayerColor;
        skin?: DiceSkin;
      }) => {
        if (embedded) return;
        setDiceAnimations((current) => [...current, { ...animation, revealed: false }].slice(-8));
        if (localStorage.getItem("meja-dice-animation") !== "off") {
          setPendingRollIds((current) => [...current, animation.id]);
          const timer = window.setTimeout(() => {
            setPendingRollIds((current) => current.filter(id => id !== animation.id));
            rollTimers.delete(timer);
          }, 2500);
          rollTimers.add(timer);
        }
      },
    );
    socket.on("room:state", (next: Room) => {
      setRoom(next);
    });
    socket.on("campaign:saved", ({ status }: { status: string }) =>
      setSaveStatus(status),
    );
    socket.on(
      "room:patch",
      ({ id, patch }: { id: string; patch: Partial<Room> }) =>
        setRoom((current) => {
          if (current?.id !== id) return current;
          // Server tidak mengirim ulang daftar dinding yang tidak berubah (keepMarks): pakai milik kita.
          const scenes = patch.scenes?.map((scene) => {
            const slim = scene as typeof scene & { keepMarks?: boolean };
            if (!slim.keepMarks) return scene;
            const { keepMarks: _keep, ...rest } = slim;
            return { ...rest, marks: current.scenes?.find((s) => s.id === scene.id)?.marks || [] };
          });
          return { ...current, ...patch, ...(scenes ? { scenes } : {}) };
        }),
    );
    socket.on("mine:blast", ({ sceneId, blasts }: { sceneId: string; blasts: Omit<MineBurst, "id">[] }) => {
      const added = blasts.map((b) => ({ ...b, sceneId, id: `${Date.now()}-${Math.random()}` }));
      setMineBursts((current) => [...current, ...added].slice(-24));
      window.setTimeout(() => setMineBursts((current) => current.filter((b) => !added.includes(b))), 1800);
    });
    socket.on("token:moved", (move: TokenMove) => setRoom(current => withTokenPositions(current, [move])));
    socket.on("token:movedMany", (moves: TokenMove[]) => setRoom(current => withTokenPositions(current, moves)));
    return () => {
      rollTimers.forEach(window.clearTimeout);
      setPendingRollIds([]);
      socket.disconnect();
      socketRef.current = null;
      setDiceAnimations([]);
      setRolling(false);
      setConnected(false);
    };
  }, [roomId, identity]);

  useEffect(() => {
    const active = diceAnimations.filter((animation) => animation.revealed);
    if (!active.length) return;
    const expiresAt = Math.min(...active.map((animation) => animation.revealedAt! + 2000));
    const timer = window.setTimeout(() => {
      setDiceAnimations((current) => current.filter((animation) => !animation.revealed || animation.revealedAt! + 2000 > Date.now()));
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [diceAnimations]);

  function finishAnimation(id: string) {
    setDiceAnimations((current) => current.filter((animation) => animation.id !== id));
  }

  // Rumus lemparan yang ditampilkan dan dikirim, mis. "2d6 + 3". Advantage/disadvantage melempar 2d20.
  function diceFormula(sides: number) {
    const count = sides === 20 && diceCount === 1 && rollMode !== "normal" ? 2 : diceCount;
    return `${count}d${sides}${modifier ? ` ${modifier > 0 ? "+" : "−"} ${Math.abs(modifier)}` : ""}`;
  }

  function throwDice(sides: number) {
    if (!socketRef.current || rolling) return;
    setDiceOpen(false);
    setDiceHover(null);
    setRolling(true);
    setRollError("");
    socketRef.current
      .timeout(15000)
      .emit(
        "dice:roll",
        { expression: diceFormula(sides).replace(/\s/g, '').replace('−', '-'), mode: sides === 20 && diceCount === 1 ? rollMode : "normal" },
        (error: Error | null, result?: { error?: string }) => {
          setRolling(false);
          if (error || result?.error)
            setRollError(
              result?.error ||
                "Lemparan belum terkonfirmasi. Periksa koneksi dan chat sebelum mencoba lagi.",
            );
        },
      );
  }

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [room?.messages.at(-1)?.id, pendingRollIds]);
  useEffect(() => {
    if (!displayMap) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active) {
        setMapSize({ width: image.naturalWidth, height: image.naturalHeight });
        if (
          isDM &&
          activeScene &&
          (activeScene.grid.width !== image.naturalWidth ||
            activeScene.grid.height !== image.naturalHeight)
        )
          socketRef.current?.emit("tabletop:action", {
            type: "grid",
            sceneId: activeScene.id,
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
      }
    };
    image.src = displayMap;
    return () => {
      active = false;
    };
  }, [displayMap, isDM, activeScene?.id]);
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setViewportSize({ width, height });
    });
    observer.observe(board);
    return () => observer.disconnect();
  }, [roomId, identity]);
  useEffect(() => {
    const board = boardRef.current;
    if (!board || !displayMap) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (surfaceMode) {
        window.parent.postMessage({ type: 'tabletop:canvas-input', phase: 'wheel', x: event.clientX, y: event.clientY, deltaY: event.deltaY }, location.origin);
        return;
      }
      changeZoom(
        zoomRef.current * (event.deltaY < 0 ? 1.1 : 1 / 1.1),
        event.clientX,
        event.clientY,
      );
    };
    board.addEventListener("wheel", onWheel, { passive: false });
    return () => board.removeEventListener("wheel", onWheel);
  }, [displayMap]);
  useEffect(() => {
    const onPop = () => {
      const id = getRoomId();
      setRoomId(id);
      setIdentity(readIdentity(id));
      setRoom(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (id: string, who: Identity | null) => {
    history.pushState({}, "", id ? `?room=${id}` : location.pathname);
    setRoom(null);
    setRoomId(id);
    setIdentity(who);
    setError("");
  };

  function removeMember(member: Room["members"][number]) {
    const socket = socketRef.current;
    if (!isDM || !connected || !identity || !socket || removingMember || member.dm || member.id === identity.playerId) return;
    if (!window.confirm(`Hapus ${member.name} dari campaign? Token, karakter, isi Gudang Token, dan data terkait akan dihapus. Ronde minigame yang melibatkannya akan direset. Penghapusan ini tidak bisa dibatalkan.`)) return;
    setRemovingMember(member.id);
    socket.timeout(5000).emit("member:remove", member.id, (timeout: Error | null, result?: { error?: string }) => {
      setRemovingMember(null);
      if (timeout || result?.error) setError(result?.error || "Penghapusan anggota belum terkonfirmasi.");
    });
  }

  useEffect(() => {
    if (roomId && identity) return;
    const controller = new AbortController();
    void fetch("/api/hero-lobby/members", { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<{ names: string[] }> : { names: [] })
      .then(({ names }) => { if (!controller.signal.aborted) setLobbyNames(names); })
      .catch(() => { if (!controller.signal.aborted) setLobbyNames([]); });
    return () => controller.abort();
  }, [roomId, identity, lobbyVersion]);

  async function enter() {
    if (!name.trim()) {
      setError("Masukkan nama panggilanmu dulu.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/hero-lobby", { method: "POST" });
      if (!response.ok) throw new Error((await response.json()).error || "Game sudah dimulai.");
      const created = await response.json();
      const id = created.id;
      const enteredName = name.trim().slice(0, 24);
      const saved = readIdentity(id);
      const who = saved?.name.toLowerCase() === enteredName.toLowerCase()
        ? saved
        : {
            name: enteredName,
            playerId: randomId(),
            playerSecret: randomId(),
            ...(created.dmKey ? { dmKey: created.dmKey } : {}),
          };
      localStorage.setItem(identityKey(id), JSON.stringify(who));
      navigate(id, who);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  }

  async function resetSession() {
    if (prompt("Ketik RESET untuk menghapus campaign dan membuka klaim DM baru:") !== "RESET") return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/hero-lobby/reset", { method: "POST" });
      if (!response.ok) throw new Error("Session gagal di-reset.");
      localStorage.removeItem(identityKey("AGEOFHEROES"));
      setLobbyNames([]);
      setLobbyVersion(version => version + 1);
      setError("Session di-reset. Orang berikutnya yang START GAME menjadi DM.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Session gagal di-reset.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadAudio(file?: File) {
    if (!file || !identity) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("audio", file);
      const response = await fetch(`/api/rooms/${roomId}/audio`, { method: "POST", headers: { "x-player-id": identity.playerId, "x-player-secret": identity.playerSecret, "x-dm-key": identity.dmKey || "", "x-view-scene": viewScene.current }, body: form });
      if (!response.ok) throw new Error((await response.json()).error || "Upload audio gagal.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload audio gagal.");
    } finally {
      setUploading(false);
      if (audioInput.current) audioInput.current.value = "";
    }
  }

  // Gambar untuk Puzzle Gambar: diunggah GM dari dalam minigame, server hanya menyimpan dan mengembalikan alamatnya.
  async function uploadTriviaAudio(file: File): Promise<string> {
    if (!identity) throw new Error("Masuk ke ruang dulu.");
    if (!["audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav"].includes(file.type) || file.size > 15 * 1024 * 1024) throw new Error("Gunakan MP3, OGG, atau WAV maksimal 15 MB.");
    const form = new FormData(); form.append("audio", file);
    const response = await fetch(`/api/rooms/${roomId}/audio/trivia`, {
      method: "POST", headers: { "x-player-id": identity.playerId, "x-player-secret": identity.playerSecret, "x-dm-key": identity.dmKey || "" }, body: form,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.url !== "string") throw new Error(result.error || "Upload audio gagal.");
    return result.url;
  }

  async function uploadPuzzleImage(file: File): Promise<string> {
    if (!identity) throw new Error("Masuk ke ruang dulu.");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Gunakan gambar PNG, JPG, atau WebP.");
    const form = new FormData();
    form.append("image", file);
    const response = await fetch(`/api/rooms/${roomId}/upload/puzzle`, {
      method: "POST",
      headers: { "x-player-id": identity.playerId, "x-player-secret": identity.playerSecret, "x-dm-key": identity.dmKey || "", "x-view-scene": viewScene.current },
      body: form,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.url !== "string") throw new Error(result.error || "Upload gagal.");
    return result.url;
  }

  async function upload(kind: "map" | "token" | "handout", file?: File, extra?: { name?: string; characterId?: string; place?: boolean; replaceToken?: string; applyAll?: boolean }) {
    if (!file || !identity) return;
    if (
      !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
        file.type,
      )
    ) {
      setError("Gunakan gambar PNG, JPG, WebP, atau GIF.");
      return;
    }
    if (kind === "token" && file.size > 10 * 1024 * 1024) {
      setError("Gambar token maksimal 10 MB.");
      return;
    }
    const tokenName =
      kind === "token"
        ? extra?.name ?? prompt("Nama token:", file.name.replace(/\.[^.]+$/, "").slice(0, 32))
        : null;
    if (kind === "token" && tokenName === null) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("image", file);
      if (tokenName !== null) form.append("name", tokenName.trim());
      if (extra?.characterId) form.append("characterId", extra.characterId);
      // place=false: hanya simpan ke Gudang Token tanpa menaruhnya di peta.
      if (extra?.place === false) form.append("place", "0");
      // Ganti gambar token yang sudah ada (opsional: semua monster sejenis).
      if (extra?.replaceToken) form.append("replaceToken", extra.replaceToken);
      if (extra?.applyAll) form.append("applyAll", "1");
      const response = await fetch(`/api/rooms/${roomId}/upload/${kind}`, {
        method: "POST",
        headers: {
          "x-player-id": identity.playerId,
          "x-player-secret": identity.playerSecret,
          "x-dm-key": identity.dmKey || "",
          "x-view-scene": viewScene.current,
        },
        body: form,
      });
      if (!response.ok)
        throw new Error((await response.json()).error || "Upload gagal.");
      if (kind === "token" && extra?.place !== false && !extra?.replaceToken) {
        const result = await response.json();
        if (typeof result.id === "string") {
          setGroup([]);
          setSelected(result.id);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload gagal.");
    } finally {
      setUploading(false);
      if (mapInput.current) mapInput.current.value = "";
      if (tokenInput.current) tokenInput.current.value = "";
      if (handoutInput.current) handoutInput.current.value = "";
    }
  }

  // Gambar bebas di peta (prop): DM mengunggah, rasio gambar ikut dikirim supaya bentuknya tidak gepeng.
  async function uploadProp(file?: File) {
    if (!file || !identity) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) { setError("Gunakan gambar PNG, JPG, WebP, atau GIF."); return; }
    setUploading(true);
    setError("");
    try {
      const aspect = await new Promise<number>((resolve) => {
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => { resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1); URL.revokeObjectURL(url); };
        img.onerror = () => { resolve(1); URL.revokeObjectURL(url); };
        img.src = url;
      });
      const form = new FormData();
      form.append("image", file);
      form.append("name", file.name.replace(/.[^.]+$/, "").slice(0, 32));
      form.append("aspect", String(aspect));
      const response = await fetch(`/api/rooms/${roomId}/upload/prop`, {
        method: "POST",
        headers: { "x-player-id": identity.playerId, "x-player-secret": identity.playerSecret, "x-dm-key": identity.dmKey || "", "x-view-scene": viewScene.current },
        body: form,
      });
      if (!response.ok) throw new Error((await response.json()).error || "Upload gagal.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload gagal.");
    } finally {
      setUploading(false);
      if (propInput.current) propInput.current.value = "";
    }
  }

  // ---------- Gudang Token ----------
  function libraryCall(event: string, payload: unknown, fallback: string, done?: (result: { id?: string }) => void) {
    socketRef.current?.timeout(5000).emit(event, payload, (timeout: Error | null, result?: { error?: string; id?: string }) => {
      if (timeout || result?.error) setError(result?.error || fallback);
      else done?.(result || {});
    });
  }
  // Lantai Jebakan aktif: seretan pemain baru dikirim saat dilepas (jalur lurus dari titik awal),
  // supaya gerakan tangan yang melenceng di tengah seretan tidak ikut menginjak kotak lain.
  const commitOnDrop = () => !isDM && !!activeScene?.minefield?.armed;
  // Lantai Jebakan: kirim aksi dan tangani klik kotak sesuai mode.
  function mineAction(payload: Record<string, unknown>) {
    socketRef.current?.timeout(5000).emit("tabletop:action", { ...payload, sceneId: activeScene?.id }, (timeout: Error | null, result?: { error?: string }) => {
      if (timeout || result?.error) setError(result?.error || "Aksi lantai jebakan gagal.");
    });
  }
  function pickMineCell(cell: Cell) {
    if (mineMode === "flag") mineAction({ type: "mine:flag", cell });
    else if (mineMode === "poke") { mineAction({ type: "mine:poke", cell }); setMineMode(null); }
    else if (mineMode === "entry" || mineMode === "exit") { mineAction({ type: "mine:setup", [mineMode]: cell }); setMineMode(null); }
    else if (mineMode === "area") {
      if (!mineCorner) { setMineCorner(cell); return; }
      mineAction({ type: "mine:setup", area: { a: mineCorner, b: cell } });
      setMineCorner(null);
      setMineMode(null);
    }
  }
  function placeFromLibrary(id: string, at: { x: number; y: number } = { x: 50, y: 50 }) {
    if (!displayMap) { setError("Pasang peta dulu sebelum menaruh token."); return; }
    libraryCall("library:place", { id, ...at }, "Token gagal ditaruh di peta.", (result) => { if (result.id) setSelected(result.id); });
  }

  // free: gambar peta (prop) boleh ditaruh di luar tabel, tanpa snap ke grid.
  // "edge": token minigame juga boleh di luar tabel, tapi tetap snap ke grid selama di dalam tabel.
  function tokenPosition(event: { clientX: number; clientY: number; altKey: boolean }, free: boolean | "edge" = false) {
    const rect = mapRef.current!.getBoundingClientRect();
    if (free) {
      const loose = (v: number) => Math.round(Math.max(PROP_MIN, Math.min(PROP_MAX, v)) * 100) / 100;
      const at = { x: loose(((event.clientX - rect.left) / rect.width) * 100), y: loose(((event.clientY - rect.top) / rect.height) * 100) };
      if (free === true || offTable(at)) return at;
    }
    const cell = rect.width / columns;
    const coordinate = (
      pointer: number,
      start: number,
      length: number,
      offset: number,
    ) => {
      const pixel = Math.max(0, Math.min(length, pointer - start));
      // Grid tampil: snap ke tengah kotak (Alt = bebas). Grid dimatikan DM: bebas (Alt = snap).
      if (event.altKey === gridVisible) return (pixel / length) * 100;
      const cellStart = Math.floor((pixel - offset) / cell) * cell + offset;
      const left = Math.max(0, cellStart),
        right = Math.min(length, cellStart + cell);
      return ((left + right) / 2 / length) * 100;
    };
    return {
      x: coordinate(
        event.clientX,
        rect.left,
        rect.width,
        ((activeScene?.grid.offsetX ?? 0) / 100) * cell,
      ),
      y: coordinate(
        event.clientY,
        rect.top,
        rect.height,
        ((activeScene?.grid.offsetY ?? 0) / 100) * cell,
      ),
    };
  }
  // Posisi baru setiap anggota grup, dengan pergeseran yang sama seperti token yang diseret.
  function groupTargets(event: React.PointerEvent, drag = groupDrag.current!) {
    const lead = tokenPosition(event, drag.prop);
    const dx = lead.x - drag.lead.x, dy = lead.y - drag.lead.y;
    const clamp = (v: number, prop: boolean) => Math.round(Math.max(prop ? PROP_MIN : 0, Math.min(prop ? PROP_MAX : 100, v)) * 100) / 100;
    const moves = drag.together ? translatePartyGroup(drag.members, dx, dy) :
      drag.members.map(m => ({ id: m.id, x: clamp(m.x + dx, m.prop), y: clamp(m.y + dy, m.prop) }));
    const blocked = !isDM && !!activeScene && moves.some((m) => {
      const t = room?.tokens.find((item) => item.id === m.id);
      return !!t && (blocksMovement(t, m, activeScene.marks) || !walkAllowed(activeScene, t, m));
    });
    return { lead, moves, blocked };
  }
  function updateTokenPreviews(next: Map<string, TokenPreview>) {
    pendingTokenMoves.current = next;
    setTokenPreviews(next);
  }
  function previewTokenMoves(moves: readonly TokenMove[], sceneId: string, request: number) {
    const next = new Map(pendingTokenMoves.current);
    for (const move of moves) next.set(move.id, { ...move, sceneId, request });
    updateTokenPreviews(next);
  }
  function clearTokenPreviews(moves: readonly TokenMove[], request: number) {
    const next = new Map(pendingTokenMoves.current);
    for (const move of moves) if (next.get(move.id)?.request === request) next.delete(move.id);
    if (next.size !== pendingTokenMoves.current.size) updateTokenPreviews(next);
  }
  function sendTokenMoves(moves: TokenMove[], sceneId: string, final: boolean, together = false) {
    const socket = socketRef.current;
    const preview = attachmentMoves(room?.tokens ?? [], moves);
    if (!socket?.connected || !moves.length || !preview) {
      if (final) clearTokenPreviews([...pendingTokenMoves.current.values()], 0);
      return;
    }
    const event = moves.length === 1 ? "token:move" : "token:moveMany";
    const payload = { ...(moves.length === 1 ? moves[0] : { moves, partyGroup: together }), sceneId, final };
    if (!final) {
      socket.emit(event, payload);
      return;
    }
    const request = ++moveRequestId.current;
    previewTokenMoves(preview.moves, sceneId, request);
    socket.timeout(4000).emit(event, payload, (error: Error | null, positions?: TokenMove[]) => {
      if (!error && positions?.length && socketRef.current === socket)
        setRoom(current => current?.activeSceneId === sceneId ? withTokenPositions(current, positions) : current);
      clearTokenPreviews(preview.moves, request);
    });
  }
  function moveToken(event: React.PointerEvent) {
    const id = dragging.current;
    if (!id || !mapRef.current || !activeScene) return;
    const start = tokenDragStart.current;
    if (!dragPositions.current.length && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 3) return;
    const original = room?.tokens.find(token => token.id === id);
    if (!original) return;
    const lead = tokenPosition(event, freeOf(original));
    const group = groupDrag.current ? groupTargets(event) : null;
    if (group?.blocked || (!group && !isDM && (blocksMovement(original, lead, activeScene.marks) || !walkAllowed(activeScene, original, lead)))) return;
    const moves = group?.moves ?? [{ id, ...lead }];
    const preview = attachmentMoves(room?.tokens ?? [], moves);
    if (!preview || (!isDM && preview.moves.some(move => {
      const passenger = preview.carried.has(move.id) && room?.tokens.find(token => token.id === move.id);
      return passenger && blocksMovement(passenger, move, activeScene.marks);
    })) || preview.moves.every(move => {
      const current = pendingTokenMoves.current.get(move.id) ?? room?.tokens.find(token => token.id === move.id);
      return current?.x === move.x && current.y === move.y;
    })) return;
    dragPositions.current = moves;
    const now = performance.now();
    if (!commitOnDrop() && now - lastTokenMove.current >= 50) {
      lastTokenMove.current = now;
      sendTokenMoves(moves, activeScene.id, false, groupDrag.current?.together);
    }
    setMovement(current => ({ id, a: current?.a ?? groupDrag.current?.lead ?? { x: original.x, y: original.y }, b: lead }));
    previewTokenMoves(preview.moves, activeScene.id, 0);
  }
  function finishDrag(event: React.PointerEvent) {
    const id = dragging.current;
    const group = groupDrag.current;
    const last = dragPositions.current;
    const preview = [...pendingTokenMoves.current.values()];
    const start = tokenDragStart.current;
    dragging.current = null;
    tokenDragStart.current = null;
    groupDrag.current = null;
    dragPositions.current = [];
    setMovement(null);
    if (!id || !mapRef.current || !activeScene) { clearTokenPreviews(preview, 0); return; }
    if (event.type === "pointercancel") {
      if (commitOnDrop()) clearTokenPreviews(preview, 0);
      else sendTokenMoves(group ? group.members.map(({ id, x, y }) => ({ id, x, y })) : last, activeScene.id, true, group?.together);
      return;
    }
    if (!last.length && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 3) {
      // Klik biasa (tanpa seret) pada anggota grup: pilih token itu saja.
      if (group) { setGroup([]); setSelected(id); }
      return;
    }
    if (group) {
      const { moves, blocked } = groupTargets(event, group);
      sendTokenMoves(blocked ? (last.length ? last : group.members) : moves, activeScene.id, true, group.together);
      return;
    }
    const token = room?.tokens.find((item) => item.id === id);
    if (!token) { clearTokenPreviews(preview, 0); return; }
    const destination = tokenPosition(event, freeOf(token));
    const blockedMove = !isDM && (blocksMovement(token, destination, activeScene.marks) || !walkAllowed(activeScene, token, destination));
    sendTokenMoves([{ id, ...(blockedMove ? { x: token.x, y: token.y } : destination) }], activeScene.id, true);
  }

  // Putar token: tampilan lokal langsung berubah (termasuk arah cahaya lancip), server dikirimi tiap ~80 ms.
  const lastTokenTurn = useRef(0);
  function turnToken(id: string, rotation: number, final: boolean) {
    const deg = rotationDegrees(rotation);
    setRoom((current) => {
      if (!current) return current;
      const turn = (t: Token) => {
        if (t.id !== id) return t;
        const delta = deg - (t.rotation ?? 0);
        return { ...t, rotation: deg, ...(t.lightShape === "cone" ? { lightDir: ((((t.lightDir ?? 0) + delta) % 360) + 360) % 360 } : {}) };
      };
      return { ...current, tokens: current.tokens.map(turn), scenes: current.scenes?.map((scene) => ({ ...scene, tokens: scene.tokens.map(turn) })) };
    });
    const now = performance.now();
    if (final || now - lastTokenTurn.current >= 80) {
      lastTokenTurn.current = now;
      socketRef.current?.emit("tabletop:action", { type: "token:update", sceneId: activeScene?.id, id, rotation: deg });
    }
  }
  // Cermin kiri-kanan (tombol R): tampilan lokal langsung berubah, lalu dikirim ke server.
  function flipToken(id: string, flipped: boolean) {
    setRoom((current) => {
      if (!current) return current;
      const flip = (t: Token) => {
        if (t.id !== id) return t;
        const { flipped: _old, ...rest } = t;
        return flipped ? { ...rest, flipped: true as const } : rest;
      };
      return { ...current, tokens: current.tokens.map(flip), scenes: current.scenes?.map((scene) => ({ ...scene, tokens: scene.tokens.map(flip) })) };
    });
    socketRef.current?.timeout(5000).emit("tabletop:action", { type: "token:update", sceneId: activeScene?.id, id, flipped }, (timeout: Error | null, result?: { error?: string }) => {
      if (timeout || result?.error) setError(result?.error || "Token gagal dicerminkan.");
    });
  }
  const turningToken = useRef<{
    id: string; pointerId: number; x: number; y: number; centerX: number; centerY: number;
    bearing: number; rotation: number; last: number | null;
  } | null>(null);
  function startTokenRotation(event: React.PointerEvent<HTMLSpanElement>, token: Token) {
    if (event.button !== 0 || !event.isPrimary) return;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const x = event.clientX, y = event.clientY;
    const centerX = box.left + box.width / 2, centerY = box.top + box.height / 2;
    event.stopPropagation();
    turningToken.current = { id: token.id, pointerId: event.pointerId, x, y, centerX, centerY,
      bearing: pointerBearing(x - centerX, y - centerY), rotation: token.rotation ?? 0, last: null };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function updateTokenRotation(event: React.PointerEvent<HTMLSpanElement>, final: boolean) {
    const drag = turningToken.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (final) turningToken.current = null;
    if (drag.last === null && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    const dx = event.clientX - drag.centerX, dy = event.clientY - drag.centerY;
    if (Math.hypot(dx, dy) >= 6) {
      const delta = pointerBearing(dx, dy) - drag.bearing;
      const offset = event.shiftKey ? delta : Math.round(delta / TOKEN_ROTATION_STEP) * TOKEN_ROTATION_STEP;
      const next = rotationDegrees(drag.rotation + offset);
      if (next !== (drag.last ?? drag.rotation)) drag.last = next;
      else if (!final) return;
    } else if (!final) return;
    if (drag.last !== null) turnToken(drag.id, drag.last, final);
  }
  function cancelTokenRotation(event: React.PointerEvent<HTMLSpanElement>) {
    const drag = turningToken.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    turningToken.current = null;
    if (drag.last !== null) turnToken(drag.id, drag.last, true);
  }

  function changeZoom(next: number, clientX?: number, clientY?: number) {
    if (!Number.isFinite(next)) return;
    const clamped = Math.max(MAP_MIN_ZOOM, Math.min(MAP_MAX_ZOOM, Math.round(next * 100) / 100));
    const previous = zoomRef.current;
    if (clamped === previous) return;
    const previousPan = panRef.current;
    zoomRef.current = clamped;
    if (clientX !== undefined && clientY !== undefined && boardRef.current) {
      const rect = boardRef.current.getBoundingClientRect();
      const x = clientX - rect.left - rect.width / 2;
      const y = clientY - rect.top - rect.height / 2;
      setPan((current) => ({
        x: x - ((x - current.x) * clamped) / previous,
        y: y - ((y - current.y) * clamped) / previous,
      }));
    }
    else setPan(current => current);
    if (panning.current) {
      panning.current.startX += panRef.current.x - previousPan.x;
      panning.current.startY += panRef.current.y - previousPan.y;
    }
    setZoom(clamped);
  }
  function startPan(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if (event.target !== event.currentTarget && mapTool !== "pan") return;
    panning.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: panRef.current.x,
      startY: panRef.current.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    sendSurfacePan('pan-start', event);
  }
  function panMove(event: React.PointerEvent) {
    if (panning.current?.pointerId !== event.pointerId) return;
    if (surfaceMode) { sendSurfacePan('pan-move', event); return; }
    const proposed = {
      x: panning.current.startX + event.clientX - panning.current.x,
      y: panning.current.startY + event.clientY - panning.current.y,
    };
    setPan(proposed);
    panning.current.startX += panRef.current.x - proposed.x;
    panning.current.startY += panRef.current.y - proposed.y;
  }
  function stopPan(event: React.PointerEvent) {
    if (panning.current?.pointerId === event.pointerId) {
      if (surfaceMode) sendSurfacePan('pan-end', event);
      panning.current = null;
    }
  }
  function sendSurfacePan(phase: 'pan-start' | 'pan-move' | 'pan-end', event: Pick<React.PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'type'>) {
    if (!surfaceMode) return;
    if (phase === 'pan-start') { surfacePanDistance.current = 0; surfacePanOrigin.current = { x: event.clientX, y: event.clientY }; }
    else if (phase === 'pan-move') surfacePanDistance.current = Math.max(surfacePanDistance.current, Math.hypot(event.clientX - surfacePanOrigin.current.x, event.clientY - surfacePanOrigin.current.y));
    // The input viewport is fixed and unscaled. The parent batches camera painting.
    if (event.type !== 'pointercancel') surfacePanLast.current = { x: event.clientX, y: event.clientY };
    const input: CanvasInput = { phase, pointerId: event.pointerId, ...surfacePanLast.current };
    window.parent.postMessage({ type: 'tabletop:canvas-input', ...input }, location.origin);
  }
  function sharedCanvasInput(input: CanvasInput) {
    if (input.phase === 'wheel') {
      changeZoom(zoomRef.current * (input.deltaY! < 0 ? 1.1 : 1 / 1.1), input.x, input.y);
    } else if (input.phase === 'pan-start') {
      panning.current = { pointerId: input.pointerId!, x: input.x, y: input.y, startX: panRef.current.x, startY: panRef.current.y };
    } else if (input.phase === 'focus' && boardRef.current) {
      const rect = boardRef.current.getBoundingClientRect();
      setPan(current => ({ x: current.x + rect.left + rect.width / 2 - input.x, y: current.y + rect.top + rect.height / 2 - input.y }));
    } else if (panning.current && panning.current.pointerId === input.pointerId) {
      const proposed = { x: panning.current.startX + input.x - panning.current.x, y: panning.current.startY + input.y - panning.current.y };
      setPan(proposed);
      panning.current.startX += panRef.current.x - proposed.x;
      panning.current.startY += panRef.current.y - proposed.y;
      if (input.phase === 'pan-end') panning.current = null;
    }
  }

  function openMinigameArea(event: React.PointerEvent<HTMLDivElement>) {
    const start = panning.current;
    if (!start || start.pointerId !== event.pointerId || mapTool !== "select" || areaDrawing || (surfaceMode && surfacePanDistance.current > 5)
      || event.ctrlKey || event.metaKey || event.shiftKey || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = { x: (event.clientX - bounds.left) * 100 / bounds.width, y: (event.clientY - bounds.top) * 100 / bounds.height };
    const hit = [...areaTokens].reverse().find(token => token.minigameArea && insideMinigameArea(point, token.minigameArea));
    if (hit) setOpenMinigame(hit.id);
  }

  function saveMinigameArea(area: MinigameArea) {
    if (!isDM || !areaDrawing || areaDrawing.sceneId !== activeScene?.id) return;
    if (!readMinigameArea(area)) {
      setError("Area terlalu kecil atau belum membentuk bidang. Coba gambar lagi.");
      return;
    }
    const { kind, sceneId, tokenId } = areaDrawing;
    setAreaDrawing(null);
    libraryCall("minigame:action", { type: tokenId ? "area:edit" : "create", kind, tokenId, sceneId, area }, "Area minigame gagal disimpan.");
  }

  const mapRatio = mapSize.width / mapSize.height;
  const mapScale = activeScene?.mapScale ?? 1;
  const worldLayout = adjacentMapLayout(viewportSize, mapRatio, pairedScene?.aspect ?? 0, mapScale);
  const canvasWidth = surfaceMode ? surfaceSize?.width ?? worldLayout.primaryWidth : worldLayout.primaryWidth;
  const canvasHeight = surfaceMode ? surfaceSize?.height ?? worldLayout.height : worldLayout.height;
  cameraBounds.current = { viewport: { width: viewportSize.width || 1200, height: viewportSize.height || 800 }, world: { width: worldLayout.width, height: worldLayout.height, primaryWidth: worldLayout.primaryWidth, secondaryLeft: worldLayout.secondaryLeft } };
  useEffect(() => { if (!surfaceMode) setPan(current => current); }, [viewportSize.width, viewportSize.height, worldLayout.width, worldLayout.height]);
  // Badge token (HP, AC, panah giliran): ukuran tetap di layar saat token besar, tapi tidak boleh lebih besar
  // dari ~1/3 lebar token di layar, supaya tidak menutupi token kecil saat zoom out atau di peta yang luas.
  const badgeScaleFor = (size = 1) => Math.min(1 / renderZoom, ((canvasWidth * size) / columns) * 0.34 / 18);
  // Label nama boleh sedikit lebih lebar dari token, tapi tidak boleh tetap besar saat token mengecil (nama saling tumpuk).
  const labelScaleFor = (size = 1) => Math.min(1 / renderZoom, ((canvasWidth * size) / columns) / 34);
  // Tombol panah: geser token terpilih (atau seluruh grup) satu kotak grid.
  arrowMoveRef.current = (dx: number, dy: number) => {
    if (!connected || !room || !activeScene || mapTool !== "select" || dragging.current) return false;
    const ids = group.length > 1 ? group : selected ? [selected] : [];
    const movers = room.tokens
      .filter(t => ids.includes(t.id) && (partyGroup ? canGroupToken(t) && !t.prop : isDM || (canMovePartyToken(t) && !t.minigame)))
      .map(t => {
        const preview = pendingTokenMoves.current.get(t.id);
        return preview?.sceneId === activeScene.id ? { ...t, x: preview.x, y: preview.y } : t;
      });
    if (!movers.length) return false;
    const stepX = 100 / columns, stepY = (canvasWidth / columns / canvasHeight) * 100;
    const clamp = (v: number, prop: boolean) => Math.round(Math.max(prop ? PROP_MIN : 0, Math.min(prop ? PROP_MAX : 100, v)) * 10000) / 10000;
    const moves = partyGroup ? translatePartyGroup(movers, dx * stepX, dy * stepY) :
      movers.map(t => ({ id: t.id, x: clamp(t.x + dx * stepX, offTableAllowed(t)), y: clamp(t.y + dy * stepY, offTableAllowed(t)) }));
    // Pemain tidak bisa menembus dinding atau pintu tertutup; seluruh grup ikut berhenti.
    if (!isDM && moves.some((m) => { const t = movers.find((item) => item.id === m.id)!; return blocksMovement(t, m, activeScene.marks) || !walkAllowed(activeScene, t, m); })) return true;
    if (moves.some((move, i) => move.x !== movers[i].x || move.y !== movers[i].y))
      sendTokenMoves(moves, activeScene.id, true, partyGroup);
    return true;
  };

  if (!roomId || !identity)
    return (
      <main className="game-start">
        <div className="game-start-background-party" aria-hidden="true">
          {tokenScreen.map((src, index) => <img key={src} src={src} alt="" className={`hero-background hero-background-${index + 1}`} />)}
        </div>
        <section className="game-start-card">
          <div className="game-start-heading">
            <div className="game-start-kicker">ONE SHOT</div>
            <h1>THE AGE<br /><em>OF HEROES</em></h1>
          </div>
          <form className="game-start-entry" onSubmit={event => { event.preventDefault(); if (!busy) void enter(); }}>
            <label className="lobby-name-label">
              PLAYER NAME
              <span className="lobby-name-field">
                <UserRound size={17} aria-hidden="true" />
                <input maxLength={24} placeholder="Masukkan namamu" value={name} onChange={event => setName(event.target.value)} />
              </span>
            </label>
            {lobbyNames.length > 0 && (
              <LobbyNamePicker names={lobbyNames} name={name} disabled={busy} onSelect={setName} />
            )}
            <button type="submit" className="submit-button game-start-button" disabled={busy}>
              {busy ? "STARTING…" : "START GAME"} <ArrowRight size={18} />
            </button>
            {/* <button type="button" className="game-start-reset" disabled={busy} onClick={() => void resetSession()}>
              RESET SESSION / CLAIM DM AGAIN
            </button> */}
          </form>
          {error && <div className="form-error">{error}</div>}
        </section>
      </main>
    );

  return (
    <div className={`app-shell${embedded ? " embedded" : ""}${surfaceMode ? " canvas-surface" : ""}`}>
      <div className="session-toolbar" role="region" aria-label="Kontrol sesi">
      <span className="campaign-save-status" role="status">
        {!connected
          ? "Koneksi terputus"
          : saveStatus === "error"
            ? "Gagal menyimpan. Periksa server."
            : ""}
      </span>
      {isDM && !embedded && (
        <button type="button" className="split-launch" aria-pressed={!!dualScene} disabled={!!pairedScene} title={pairedScene ? "Matikan Dua map untuk memakai Dua meja" : "Tampilkan scene kedua sebagai meja bawah"} onClick={() => {
          if (dualScene) { setDualScene(null); return; }
          // Meja bawah: scene tempat pemain dipisahkan (split party), lalu scene utama pemain, lalu scene lain pertama.
          const top = room?.activeSceneId;
          const sent = Object.values(room?.playerScenes || {}).find((id) => id !== top && room?.scenes?.some((s) => s.id === id));
          const main = room?.publishedSceneId && room.publishedSceneId !== top ? room.publishedSceneId : undefined;
          setDualScene(sent || main || room?.scenes?.find((s) => s.id !== top)?.id || top || null);
        }}>
          <Rows2 size={17} aria-hidden="true" /> {dualScene ? "Satu meja" : "Dua meja"}
        </button>
      )}
      {isDM && !embedded && <button type="button" className="split-launch paired-launch" aria-pressed={!!pairedScene}
        disabled={!connected || pairingScene || !!dualScene} title={dualScene ? 'Tutup meja bawah untuk memakai Dua map' : 'Dua scene berdampingan untuk DM dan pemain di scene ini'}
        onClick={() => {
          if (pairedScene) { pairScene(null); return; }
          const choices = room?.scenes?.filter(scene => scene.id !== activeScene?.id) ?? [];
          const next = choices.find(scene => scene.map) ?? choices[0];
          if (!next) { setError('Buat scene kedua lewat menu Scene terlebih dahulu.'); window.dispatchEvent(new Event('tabletop:pages-menu')); return; }
          pairScene(next.id);
        }}><Columns2 size={17} aria-hidden="true" />Dua map</button>}
      {isDM && (
        <button
          className="dm-launch"
          onClick={() => window.dispatchEvent(new Event("tabletop:dm-menu"))}
        >
          <Crown size={18} />
          DM
        </button>
      )}
      {isDM && (
        <RestControl
          rest={room?.rest ?? null}
          disabled={!connected}
          onStart={(kind, note, seconds) => socketRef.current?.emit("tabletop:action", { type: "rest:start", sceneId: activeScene?.id, kind, note, seconds })}
          onEnd={() => socketRef.current?.emit("tabletop:action", { type: "rest:end", sceneId: activeScene?.id })}
        />
      )}
      {canEditSelected && selectedToken?.characterId && (
        <button
          className="token-sheet-launch"
          onClick={() => {
            setRequestedCharacter({
              id: selectedToken.characterId!,
              nonce: Date.now(),
            });
            setCharactersLoaded(true);
          }}
        >
          Buka sheet {selectedToken.name}
        </button>
      )}
      {isDM && selectedToken?.monster && monsterSheet !== selectedToken.id && (
        <button className="token-sheet-launch" onClick={() => setMonsterSheet(selectedToken.id)}>
          Stat block {selectedToken.name}
        </button>
      )}
      {isDM && monsterSheet && (() => {
        const token = (room?.tokens || []).find((t) => t.id === monsterSheet);
        return token ? (
          <Suspense fallback={null}>
            <MonsterSheet
              token={token}
              onClose={() => setMonsterSheet(null)}
              onRoll={(expression, mode, label) => socketRef.current?.emit("dice:roll", { expression, mode, label })}
              onUpdate={(patch) => socketRef.current?.timeout(5000).emit("tabletop:action", { type: "token:update", sceneId: activeScene?.id, id: token.id, ...patch }, (timeout: Error | null, result?: { error?: string }) => { if (timeout || result?.error) setError(result?.error || "HP gagal diubah."); })}
            />
          </Suspense>
        ) : null;
      })()}
      {charactersLoaded ? (
        <Suspense fallback={<span role="status">Memuat karakter…</span>}>
          <Characters
            initialOpen
            requestedCharacter={requestedCharacter}
            characters={room?.characters || []}
            allyBuffs={room?.allyBuffs}
            socket={socketRef.current}
            connected={connected}
            tokens={room?.tokens || []}
            playerId={identity.playerId}
            dm={isDM}
            uploadToken={(file, name, characterId) => upload("token", file, { name, characterId })}
          />
        </Suspense>
      ) : (
        <button
          className="character-launch"
          onClick={() => setCharactersLoaded(true)}
        >
          Karakter
        </button>
      )}
      {activeScene && (
        <Suspense fallback={null}>
          <Minigames games={room?.minigames || []} characters={room?.characters || []} socket={socketRef.current} dm={isDM} playerId={identity.playerId} members={room?.members || []} connected={connected} openToken={openMinigame} onClose={() => setOpenMinigame(null)} onOpen={setOpenMinigame} uploadPuzzle={uploadPuzzleImage} uploadTriviaAudio={uploadTriviaAudio}
            areaTools={isDM && displayMap ? {
              tokens: areaTokens,
              shown: showMinigameAreas,
              setShown: setShowMinigameAreas,
              draw: (kind, shape, tokenId) => {
                setError("");
                setSelected(null);
                setGroup([]);
                setMapTool("select");
                setShowMinigameAreas(true);
                setAreaDrawing({ kind, shape, tokenId, sceneId: activeScene.id });
              },
            } : undefined} />
        </Suspense>
      )}
      </div>
      {diceAnimations.length > 0 && (
        <DiceOverlay>
          {diceAnimations.map((animation) => (
            <div className={`dice-animation-card ${animation.revealed ? "revealed" : ""}`} key={animation.id}>
              <div className="dice-animation-heading">
                <span>{animation.name} melempar d{animation.roll.sides}</span>
                {animation.revealed && <button onClick={() => finishAnimation(animation.id)} aria-label="Tutup hasil dadu"><X size={20} /></button>}
              </div>
              <div className="dice-roll-stage">
                <DiceScene
                  roll={animation.roll}
                  color={animation.color}
                  numberColor={animation.numberColor}
                  skin={animation.skin}
                  onComplete={() => setDiceAnimations((current) => current.map((item) => item.id === animation.id ? { ...item, revealed: true, revealedAt: item.revealedAt ?? Date.now() } : item))}
                />
              </div>
              {animation.revealed && diceEffects && <Suspense fallback={null}>
                <NaturalRollEffect rollId={animation.id} sides={animation.roll.sides} values={animation.roll.values} />
              </Suspense>}
              {animation.revealed && <div className="dice-outcome" role="status" aria-live="polite"><span>Hasil lemparan</span><strong>{animation.roll.total}</strong><p>{animation.text}</p></div>}
            </div>
          ))}
        </DiceOverlay>
      )}
      <div className={`workspace ${panelOpen ? "panel-visible" : ""}`}>
        {room?.shownImage && imageOpen && (
          <div className="player-image-overlay" role="dialog" aria-modal="true" aria-label="Gambar dari DM" onClick={() => setImageOpen(false)}>
            <img src={room.shownImage} alt="Gambar yang ditampilkan DM" onClick={(event) => event.stopPropagation()} />
            {isDM && <button type="button" onClick={(event) => { event.stopPropagation(); socketRef.current?.emit("tabletop:action", { type: "image:hide", sceneId: activeScene?.id }); }}>Tutup untuk semua</button>}
          </div>
        )}
        <nav className="tabletop-rail" aria-label="Alat meja">
          <button
            className={`rail-mode${mapTool === "select" ? " active" : ""}`}
            aria-pressed={mapTool === "select"}
            title="Pilih dan geser token (V)"
            onClick={() => setMapTool("select")}
          >
            <MousePointer2 size={21} /><span className="rail-label">Pilih</span>
          </button>
          <button
            className={`rail-mode${mapTool === "pan" ? " active" : ""}`}
            aria-pressed={mapTool === "pan"}
            title="Geser peta (H)"
            onClick={() => setMapTool("pan")}
          >
            <Hand size={20} /><span className="rail-label">Geser</span>
          </button>
          <div className="rail-caption">ALAT</div>
          <div id="player-tools-slot" />
          {isDM && !pairedScene && (
            <button
              className={`rail-toggle${gridVisible ? " active" : ""}`}
              aria-pressed={gridVisible}
              title="Tampilkan atau sembunyikan grid untuk semua pemain (G)"
              disabled={!connected}
              onClick={toggleGrid}
            >
              <Grid2X2 size={20} /><span className="rail-label">Grid</span>
            </button>
          )}
          <button
            className={toolsOpen ? "active" : ""}
            aria-expanded={toolsOpen}
            title="Peta dan token"
            onClick={() => {
              setToolsOpen((value) => !value);
              setDiceOpen(false);
            }}
          >
            <ImagePlus size={20} /><span className="rail-label">Token</span>
          </button>
          <button
            className={libraryOpen ? "active" : ""}
            aria-expanded={libraryOpen}
            title="Gudang Token: seret token tersimpan ke peta"
            onClick={() => {
              setLibraryOpen((value) => !value);
              setToolsOpen(false);
              setDiceOpen(false);
            }}
          >
            <Package size={20} /><span className="rail-label">Gudang</span>
          </button>
          <button
            className={diceOpen ? "active" : ""}
            aria-expanded={diceOpen}
            title="Lempar dadu (D)"
            onClick={() => {
              setDiceOpen((value) => !value);
              setToolsOpen(false);
            }}
          >
            <Dice5 size={20} /><span className="rail-label">Dadu</span>
          </button>
          <button
            className={rulesOpen ? "active" : ""}
            aria-expanded={rulesOpen}
            title="Cari aturan & spell (/ atau Ctrl+K)"
            onClick={() => { setRulesOpen((value) => !value); setToolsOpen(false); setDiceOpen(false); }}
          >
            <BookOpen size={20} /><span className="rail-label">Aturan</span>
          </button>
          <div className="rail-spacer" />
          <div className="rail-caption">RUANG</div>
          <button
            title="Chat"
            className={panelOpen && sidebar === "chat" ? "active" : ""}
            onClick={() => {
              setSidebar("chat");
              setPanelOpen(true);
              setToolsOpen(false);
              setDiceOpen(false);
              window.dispatchEvent(new Event("tabletop:popover-open"));
            }}
          >
            <MessageCircle size={20} /><span className="rail-label">Chat</span>
          </button>
          <button
            title="Party"
            className={panelOpen && sidebar === "players" ? "active" : ""}
            onClick={() => {
              setSidebar("players");
              setPanelOpen(true);
              setToolsOpen(false);
              setDiceOpen(false);
              window.dispatchEvent(new Event("tabletop:popover-open"));
            }}
          >
            <Users size={20} /><span className="rail-label">Party</span>
          </button>
        </nav>
        <main className={`stage${dualScene && isDM && !embedded ? " dual" : ""}`}>
          <div
            className={`map-viewport${libraryDrop ? " library-drop" : ""}`}
            ref={boardRef}
            onPointerDown={startPan}
            onPointerMove={panMove}
            onPointerUp={stopPan}
            onPointerCancel={stopPan}
            // Cegah browser menyeret gambar peta/token secara native (bikin token "nyangkut").
            onDragStart={(event) => event.preventDefault()}
            // Token yang diseret dari Gudang dijatuhkan di peta: buat token baru tepat di titik itu.
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(LIBRARY_DRAG) || !mapRef.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              if (!libraryDrop) setLibraryDrop(true);
            }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLibraryDrop(false); }}
            onDrop={(event) => {
              setLibraryDrop(false);
              const id = event.dataTransfer.getData(LIBRARY_DRAG);
              if (!id || !mapRef.current) return;
              event.preventDefault();
              placeFromLibrary(id, tokenPosition(event));
            }}
          >
            {isDM && areaDrawing && <div className="minigame-area-instructions" role="status">
              <span>{areaDrawing.shape === "polygon" ? "Seret mengikuti garis luar objek." : "Seret dari satu sudut ke sudut seberang."}</span>
              <button type="button" onClick={() => setAreaDrawing(null)}>Batal</button>
            </div>}
            {displayMap ? (
              <div ref={worldRef} className={`map-world${pairedScene ? ' with-adjacent' : ''}`} onPointerDown={startPan} onPointerMove={panMove} onPointerUp={stopPan} onPointerCancel={stopPan}
                style={{ width: surfaceMode ? canvasWidth : worldLayout.width, height: canvasHeight,
                transform: cameraTransform(panRef.current, zoomRef.current),
              }}>
              <div
                className="map-canvas"
                ref={mapRef}
                style={{
                  width: canvasWidth,
                  height: canvasHeight,
                  left: 0, top: 0, transform: 'none',
                  backgroundImage: `url("${displayMap}")`,
                }}
                onPointerDown={(e) => {
                  if (e.target !== e.currentTarget || e.button !== 0) return;
                  e.stopPropagation();
                  if (e.shiftKey && mapTool === "select") {
                    // Shift+seret di peta kosong: kotak seleksi (tambah Ctrl untuk menambah ke pilihan).
                    const r = e.currentTarget.getBoundingClientRect();
                    const px = ((e.clientX - r.left) / r.width) * 100, py = ((e.clientY - r.top) / r.height) * 100;
                    setBox({ pointerId: e.pointerId, x0: px, y0: py, x1: px, y1: py, add: e.ctrlKey || e.metaKey });
                    e.currentTarget.setPointerCapture(e.pointerId);
                    return;
                  }
                  panning.current = {
                    pointerId: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    startX: panRef.current.x,
                    startY: panRef.current.y,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  sendSurfacePan('pan-start', e);
                }}
                onPointerMove={(e) => {
                  if (box?.pointerId === e.pointerId) {
                    const r = e.currentTarget.getBoundingClientRect();
                    setBox({ ...box, x1: ((e.clientX - r.left) / r.width) * 100, y1: ((e.clientY - r.top) / r.height) * 100 });
                  } else panMove(e);
                }}
                onPointerUp={(e) => {
                  if (box?.pointerId !== e.pointerId) {
                    openMinigameArea(e);
                    return stopPan(e);
                  }
                  const [l, rr] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)], [t, b] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)];
                  const hit = (room?.tokens || []).filter((tk) => !tk.minigame && canGroupToken(tk) && tk.x >= l && tk.x <= rr && tk.y >= t && tk.y <= b).map((tk) => tk.id);
                  const base = box.add ? (group.length ? group : selected ? [selected] : []) : [];
                  const next = [...new Set([...base, ...hit])];
                  setBox(null);
                  setGroup(next.length > 1 ? next : []);
                  setSelected(next[0] ?? null);
                }}
                onPointerCancel={(e) => { if (box?.pointerId === e.pointerId) setBox(null); else stopPan(e); }}
              >
                {box && <div className="select-box" style={{ left: `${Math.min(box.x0, box.x1)}%`, top: `${Math.min(box.y0, box.y1)}%`, width: `${Math.abs(box.x1 - box.x0)}%`, height: `${Math.abs(box.y1 - box.y0)}%` }} />}
                {gridVisible && (
                  <div
                    className="map-grid"
                    style={{
                      backgroundSize: `${canvasWidth / columns}px ${canvasWidth / columns}px`,
                      backgroundPosition: `${(((activeScene?.grid.offsetX ?? 0) / 100) * canvasWidth) / columns}px ${(((activeScene?.grid.offsetY ?? 0) / 100) * canvasWidth) / columns}px`,
                    }}
                  />
                )}
                {activeScene?.weather && <div className={`weather weather-${activeScene.weather}`} aria-hidden="true"><i /><i /></div>}
                {activeScene?.minefield && (
                  <MinefieldLayer
                    field={activeScene.minefield}
                    grid={activeScene.grid}
                    dm={isDM}
                    mode={mineMode}
                    areaStart={mineCorner}
                    bursts={mineBursts.filter((b) => b.sceneId === activeScene.id)}
                    onPick={pickMineCell}
                    preview={movement && commitOnDrop() ? pathCells(movement.a, movement.b, activeScene.grid) : undefined}
                  />
                )}
                {activeScene?.runeAltar && (
                  <RuneAltarLayer
                    altar={activeScene.runeAltar}
                    dm={isDM}
                    picking={altarPick}
                    onPick={(a, b) => { mineAction({ type: "altar:setup", rect: { a, b } }); setAltarPick(false); }}
                    standing={myAltarCells}
                  />
                )}
                {(room?.tokens || []).filter(token => !token.minigameArea).sort((a, b) => Number(!!b.prop) - Number(!!a.prop)).map((token) => (
                  <button
                    key={token.id}
                    className={`map-token${token.prop ? " map-prop" : ""} ${selected === token.id || group.includes(token.id) ? "selected" : ""} ${dragging.current === token.id || (dragging.current && token.attachedTo === dragging.current) || groupDrag.current?.members.some(member => member.id === token.id || member.id === token.attachedTo) ? "dragging" : ""} ${activeScene?.combat.active && activeScene.combat.ids[activeScene.combat.turn] === token.id ? "combat-active" : ""}`}
                    style={tokenLayoutStyle(token, canvasWidth, canvasHeight, columns)}
                    onClick={(e) => {
                      if (mapTool !== "select" || e.ctrlKey || e.metaKey) return;
                      if (!(group.length > 1 && group.includes(token.id))) setSelected(token.id);
                      if (token.minigame && !e.shiftKey) setOpenMinigame(token.id);
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      if (mapTool === "pan" || e.button === 2) {
                        e.stopPropagation();
                        panning.current = {
                          pointerId: e.pointerId,
                          x: e.clientX,
                          y: e.clientY,
                          startX: panRef.current.x,
                          startY: panRef.current.y,
                        };
                        e.currentTarget.setPointerCapture(e.pointerId);
                        sendSurfacePan('pan-start', e);
                        return;
                      }
                      e.stopPropagation();
                      if (e.ctrlKey || e.metaKey) {
                        // Ctrl+klik: tambah/lepas token dari grup.
                        if (!canGroupToken(token) || e.button !== 0) return;
                        const base = group.length ? group : selected && selected !== token.id && room?.tokens.some(t => t.id === selected && canGroupToken(t)) ? [selected] : [];
                        const next = base.includes(token.id) ? base.filter((id) => id !== token.id) : [...base, token.id];
                        setGroup(next.length > 1 ? next : []);
                        setSelected(next.length ? (next.includes(token.id) ? token.id : next[next.length - 1]) : null);
                        return;
                      }
                      const inGroup = group.length > 1 && group.includes(token.id);
                      if (!inGroup) setGroup([]);
                      setSelected(token.id);
                      const movable = canMovePartyToken(token);
                      if (movable && !room?.tokens.some(other => other.id === token.attachedTo) && (!token.minigame || e.shiftKey || inGroup)) {
                        dragging.current = token.id;
                        dragPositions.current = [];
                        lastTokenMove.current = -Infinity;
                        tokenDragStart.current = { x: e.clientX, y: e.clientY };
                        groupDrag.current = inGroup ? {
                          lead: { x: token.x, y: token.y },
                          prop: freeOf(token),
                          together: !!partyGroup,
                          members: (room?.tokens || []).filter(t => group.includes(t.id) &&
                            (partyGroup ? canGroupToken(t) && !t.prop : canMovePartyToken(t))).map(t => ({ id: t.id, x: t.x, y: t.y, prop: offTableAllowed(t) })),
                        } : null;
                        e.currentTarget.setPointerCapture(e.pointerId);
                      }
                    }}
                    onPointerMove={(e) => {
                      if (panning.current?.pointerId === e.pointerId)
                        panMove(e);
                      else if (dragging.current === token.id) moveToken(e);
                    }}
                    onPointerUp={(e) => {
                      if (panning.current?.pointerId === e.pointerId)
                        stopPan(e);
                      else if (dragging.current === token.id) finishDrag(e);
                    }}
                    onPointerCancel={(e) => {
                      if (panning.current?.pointerId === e.pointerId)
                        stopPan(e);
                      else if (dragging.current === token.id) finishDrag(e);
                    }}
                    title={token.name}
                  >
                    {token.minigame ? <div className="minigame-token-mark" aria-hidden="true">{isDM ? gameCatalog[token.minigame].mark : '?'}</div> : <img src={token.image} alt={token.name} loading="lazy" decoding="async" style={tokenImageTransform(token)} />}
                    {connected && selected === token.id && group.length < 2 && canRotateSelected && mapTool === "select" && (
                      <span
                        className="token-rotate-handle"
                        aria-hidden="true"
                        title="Seret untuk memutar (Shift: bebas) · Q/E memutar 15° · R mencerminkan"
                        style={{ bottom: `calc(100% + ${6 / renderZoom}px)`, transform: `translateX(-50%) scale(${1 / renderZoom})` }}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => startTokenRotation(e, token)}
                        onPointerMove={(e) => updateTokenRotation(e, false)}
                        onPointerUp={(e) => updateTokenRotation(e, true)}
                        onPointerCancel={cancelTokenRotation}
                        onLostPointerCapture={cancelTokenRotation}
                      ><RotateCw size={15} /></span>
                    )}
                    {isDM && !!token.maxHp && (() => {
                      const hpPct = ((token.hp ?? 0) / token.maxHp) * 100;
                      return <b className={`token-hp${hpPct <= 25 ? " low" : hpPct <= 50 ? " mid" : ""}`} title={`HP ${token.hp ?? 0}/${token.maxHp}`} aria-label={`HP ${token.name}: ${token.hp ?? 0}/${token.maxHp}`} style={{ transform: `scale(${badgeScaleFor(token.size)})` }}>{token.hp ?? 0}<small>/{token.maxHp}</small></b>;
                    })()}
                    {activeScene?.combat.active && activeScene.combat.ids[activeScene.combat.turn] === token.id && <i className="token-turn-marker" aria-hidden="true" style={{ transform: `translateX(-50%) scale(${badgeScaleFor(token.size)})` }}><svg viewBox="0 0 24 16"><path d="M2 2 L12 14 L22 2 Z" /></svg></i>}
                    {isDM && token.ac !== undefined && <b className="token-ac" title={`AC ${token.ac}`} style={{ transform: `scale(${badgeScaleFor(token.size)})` }}>{token.ac}</b>}
                    {token.dead && <svg className="token-dead-mark" viewBox="0 0 100 100" role="img" aria-label={`${token.name}: Dead`}><path d="M 18 18 L 82 82 M 82 18 L 18 82" /></svg>}
                    {!!token.conditions?.length && <div className="token-conditions" style={{ transform: `scale(${badgeScaleFor(token.size)})` }} aria-label={`Conditions ${token.name}: ${token.conditions.join(", ")}`}>{token.conditions.map(condition => <TokenConditionBadge key={condition} condition={condition} />)}</div>}
                    {!token.prop && (token.name || token.hidden) && <span style={{ transform: `translateX(-50%) scale(${labelScaleFor(token.size)})` }}>
                      {token.name}
                      {token.hidden ? (token.name ? " · DM saja" : "DM saja") : ""}
                    </span>}
                  </button>
                ))}
                {isDM && (showMinigameAreas || areaDrawing) && <MinigameAreas tokens={areaTokens} drawing={areaDrawing} onFinish={saveMinigameArea} onCancel={() => setAreaDrawing(null)} />}
                {movement && activeScene && (() => {
                  const movedToken = activeScene.tokens.find((token) => token.id === movement.id);
                  const moved = distance(movement.a, movement.b, activeScene.grid);
                  const speedFt = movedToken?.characterId ? room?.characters?.find((character) => character.id === movedToken.characterId)?.sheet.speed : undefined;
                  const speed = speedFt === undefined ? undefined : activeScene.grid.unit === "m" ? speedFt * 0.3048 : speedFt;
                  const overSpeed = speed !== undefined && moved > speed;
                  return <svg className="token-movement" viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}>
                    <line x1={(movement.a.x / 100) * canvasWidth} y1={(movement.a.y / 100) * canvasHeight} x2={(movement.b.x / 100) * canvasWidth} y2={(movement.b.y / 100) * canvasHeight} className={overSpeed ? "over-speed" : ""} style={{ strokeWidth: 3 / renderZoom }} />
                    <text x={(movement.b.x / 100) * canvasWidth} y={(movement.b.y / 100) * canvasHeight - 12 / renderZoom} className={overSpeed ? "over-speed" : ""} style={{ fontSize: 15 / renderZoom, strokeWidth: 4 / renderZoom }}>{moved.toFixed(1)} {activeScene.grid.unit}{overSpeed ? ` / maks. ${speed?.toFixed(1)} ${activeScene.grid.unit}` : ""}</text>
                  </svg>;
                })()}
              </div>
              </div>
            ) : (
              <div className="empty-board">
                <div className="empty-emblem">
                  <Compass size={45} strokeWidth={1.25} />
                  <span>✦</span>
                </div>
                <span className="empty-eyebrow">THE WORLD AWAITS</span>
                <h2>Peta belum digelar.</h2>
                <p>
                  {isDM
                    ? "Unggah peta untuk membuka dunia baru bagi party-mu."
                    : "Dungeon Master sedang menyiapkan dunia untukmu."}
                </p>
                {isDM && (
                  <button
                    className="gold-button"
                    onClick={() => window.dispatchEvent(new Event('tabletop:dm-menu'))}
                  >
                    <Crown size={17} /> Buka menu DM
                  </button>
                )}
              </div>
            )}
            {pairedScene && <AdjacentMap ref={adjacentMapRef} roomId={roomId} scene={pairedScene} left={worldLayout.secondaryLeft} width={worldLayout.secondaryWidth}
              height={canvasHeight} worldWidth={worldLayout.width} viewport={viewportSize} pan={panRef.current} zoom={zoomRef.current} onInput={sharedCanvasInput} />}
            {sceneCurtain && (
              <div
                key={sceneCurtain.id}
                className="scene-curtain"
                role="status"
                onAnimationEnd={(event) => { if (event.animationName === "scene-curtain") setSceneCurtain(null); }}
              >
                <span>Change Map</span>
                {sceneCurtain.name && <strong>{sceneCurtain.name}</strong>}
              </div>
            )}
          </div>
          {hasCombatants && <section ref={combatOrderRef} className={`combat-order ${combatOrderOpen ? '' : 'collapsed'} ${combatOrderPos ? 'moved' : ''}`} style={combatOrderPos ? { left: combatOrderPos.x, top: combatOrderPos.y } : undefined} aria-label={`Urutan combat ronde ${activeScene?.combat.round}`}>
            <button className="combat-order-handle" aria-expanded={combatOrderOpen} title="Seret untuk memindahkan, klik untuk menciutkan" onPointerDown={startCombatDrag} onPointerMove={moveCombatDrag} onPointerUp={endCombatDrag} onPointerCancel={endCombatDrag} onDoubleClick={() => { setCombatOrderPos(null); try { localStorage.removeItem("meja-combat-order-pos"); } catch { /* abaikan */ } }} onClick={() => { if (combatDragged.current) { combatDragged.current = false; return; } setCombatOrderOpen((open) => !open); }}><em className="combat-round-label"><GripVertical size={12} aria-hidden="true" />RONDE <b key={activeScene?.combat.round} className="combat-round-number">{activeScene?.combat.round}</b></em> <span>{combatOrderOpen ? '−' : '+'}</span></button>
            {combatOrderOpen && <>
              <ol className="combat-turn-track" style={{ ["--count" as string]: combatants.length, ["--turn" as string]: Math.max(combatTurn, 0) }}>{combatants.map((token, index) => <li key={token.id} className={index === combatTurn ? 'current' : ''}>{index + 1}. {token.name || "Tanpa nama"}</li>)}</ol>
              {isDM ? <div className="combat-order-footer">
                {nextCombatantLabel}
                <button type="button" className="combat-next-turn" aria-label="Giliran selanjutnya" disabled={!connected || advancingCombat} onClick={advanceCombat}>
                  Selanjutnya <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div> : nextCombatantLabel}
            </>}
          </section>}
          {activeScene && (
            <Suspense fallback={null}>
              <BoardTools
                scene={activeScene}
                publishedSceneId={room?.publishedSceneId}
                memberOrder={(room?.members || []).map((m) => m.id)}
                chosenPointerColor={myColors?.pointerColor}
                onPointerColorChange={color => changePlayerColor("pointerColor", color)}
                players={(room?.members || []).filter((m) => !m.dm && m.id !== identity.playerId).map((m) => ({ id: m.id, name: m.name, online: m.online }))}
                playerScenes={room?.playerScenes}
                scenes={room?.scenes || []}
                socket={socketRef.current}
                dm={isDM}
                previewTokenId={previewTokenId}
                onPreviewToken={setPreviewTokenId}
                playerId={identity.playerId}
                selected={selected}
                onSelectMark={() => { setSelected(null); setGroup([]); }}
                connected={connected}
                width={canvasWidth}
                height={canvasHeight}
                onFocus={(point) => {
                  if (surfaceMode) {
                    const rect = mapRef.current?.getBoundingClientRect();
                    if (rect) window.parent.postMessage({ type: 'tabletop:canvas-input', phase: 'focus', x: rect.left + point.x / 100 * rect.width, y: rect.top + point.y / 100 * rect.height }, location.origin);
                    return;
                  }
                  setPan({
                    x: ((50 - point.x) / 100) * canvasWidth * zoomRef.current,
                    y: ((50 - point.y) / 100) * canvasHeight * zoomRef.current,
                  });
                }}
              />
            </Suspense>
          )}
          {dualScene && isDM && !embedded && room && (
            <section className="dual-board" aria-label="Meja bawah">
              <header>
                <strong>Meja bawah</strong>
                <select aria-label="Scene meja bawah" value={dualScene} onChange={(e) => setDualScene(e.target.value)}>
                  {(room.scenes || []).map((s) => <option key={s.id} value={s.id}>{s.name}{s.id === room.activeSceneId ? " (juga di atas)" : ""}</option>)}
                </select>
                <button type="button" title="Pindahkan scene meja bawah ke atas supaya bisa diatur lewat menu" onClick={() => {
                  const top = room.activeSceneId;
                  if (!top || top === dualScene) return;
                  socketRef.current?.emit("tabletop:action", { type: "scene:activate", sceneId: top, id: dualScene });
                  setDualScene(top);
                }}>⇅ Tukar</button>
                <span>Menu di kiri dan atas mengatur meja atas. Token di meja bawah tetap bisa digeser.</span>
                <button type="button" className="dual-close" aria-label="Tutup meja bawah" onClick={() => setDualScene(null)}><X size={15} aria-hidden="true" /></button>
              </header>
              <iframe key={dualScene} title="Meja bawah" src={`?room=${encodeURIComponent(roomId)}&view=${encodeURIComponent(dualScene)}&embed=1`} />
            </section>
          )}
          <div className="map-controls">
            <button
              title="Perbesar peta"
              disabled={!room?.map || zoom >= MAP_MAX_ZOOM}
              onClick={() => changeZoom(zoom * 1.25)}
            >
              <Plus size={18} />
            </button>
            <span className="zoom-label">{Math.round(zoom * 100)}%</span>
            <input
              aria-label="Zoom peta"
              title="Zoom peta"
              type="range"
              min={MAP_MIN_ZOOM * 100}
              max={MAP_MAX_ZOOM * 100}
              step="1"
              value={Math.round(zoom * 100)}
              disabled={!room?.map}
              onChange={(e) => changeZoom(Number(e.target.value) / 100)}
            />
            <button
              title="Perkecil peta"
              disabled={!room?.map || zoom <= MAP_MIN_ZOOM}
              onClick={() => changeZoom(zoom / 1.25)}
            >
              <Minus size={18} />
            </button>
            <button
              title="Kembalikan posisi dan zoom"
              disabled={!room?.map}
              onClick={() => {
                zoomRef.current = 1;
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw size={17} />
            </button>
          </div>
          <div className="canvas-help">
            {room?.map
              ? mapTool === "pan"
                ? "Seret untuk menggeser · scroll untuk zoom"
                : "Seret token atau tekan panah untuk memindahkan · Ctrl+klik atau Shift+seret untuk pilih banyak · klik kanan dan seret untuk menggeser"
              : isDM
                ? "Unggah peta lewat alat gambar untuk mulai"
                : "Menunggu peta dari Dungeon Master"}
          </div>
          {/* Pojok kanan bawah: panel Lantai Jebakan di atas, Jarak tempuh di bawah (kiri bawah dipakai panel token). */}
          {(activeScene?.walkMeter || (activeScene?.minefield && (isDM || activeScene.minefield.armed)) || (activeScene?.runeAltar && (isDM || activeScene.runeAltar.armed))) && <div className="corner-stack">
          {activeScene?.runeAltar && (isDM || activeScene.runeAltar.armed) && (
            <RuneAltarPanel altar={activeScene.runeAltar} dm={isDM} connected={connected} playerId={identity.playerId} members={room?.members || []} standing={myAltarCells} picking={altarPick} setPicking={setAltarPick} act={mineAction} gridColumns={activeScene.grid.columns} />
          )}
          {activeScene?.minefield && (isDM || activeScene.minefield.armed) && (
            <MinefieldPanel field={activeScene.minefield} dm={isDM} connected={connected} mode={mineMode} setMode={(m) => { setMineMode(m); setMineCorner(null); }} act={mineAction} />
          )}
          {activeScene?.walkMeter && (() => {
            // Jarak tempuh (mis. maze): pemain melihat token miliknya, GM melihat token yang sudah bergerak.
            const walked = activeScene.walked || {};
            const unit = activeScene.grid.unit;
            const limit = activeScene.walkLimit;
            const rows = (room?.tokens || []).filter((t) => !t.prop && !t.minigame && (isDM ? (walked[t.id] ?? 0) > 0 || t.id === selected : t.ownerId === identity?.playerId));
            return (
              <div className="walk-meter" role="status" aria-label="Jarak tempuh">
                <strong><Footprints size={14} aria-hidden="true" /> Jarak tempuh{limit ? ` · batas ${limit} ${unit}` : ""}</strong>
                {rows.length ? rows.map((t) => {
                  const used = Math.round(walked[t.id] ?? 0);
                  return <div key={t.id} className={limit && used >= limit ? "walk-done" : undefined}><span>{t.name}</span><b>{used}{limit ? ` / ${limit}` : ""} {unit}</b></div>;
                }) : <div><span>{isDM ? "Belum ada yang bergerak" : "Tidak ada token"}</span></div>}
                {isDM && (
                  <button type="button" disabled={!connected || !Object.keys(walked).length} onClick={() => socketRef.current?.emit("tabletop:action", { type: "walk:reset", sceneId: activeScene.id })}>
                    <RotateCcw size={13} aria-hidden="true" /> Reset
                  </button>
                )}
              </div>
            );
          })()}
          </div>}
          {!panelOpen && (
            <button
              className="sidebar-toggle"
              title="Buka chat dan party"
              onClick={() => setPanelOpen(true)}
            >
              <MessageCircle size={19} />
              <span>Chat & Party</span>
            </button>
          )}
          {panelOpen && (
            <button
              className="sidebar-close"
              title="Tutup panel chat dan party"
              onClick={() => setPanelOpen(false)}
            >
              <X size={18} />
            </button>
          )}
          {toolsOpen && (
            <div className="tabletop-popover tools-popover">
              <div className="popover-heading">
                <strong>Peralatan</strong>
                <button
                  title="Tutup peralatan"
                  onClick={() => setToolsOpen(false)}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="popover-actions">
                <button
                  onClick={() => tokenInput.current?.click()}
                  disabled={uploading}
                >
                  <Plus size={18} />
                  {uploading ? "Mengunggah..." : "Tambah token"}
                </button>
                {isDM && (
                  <button onClick={() => propInput.current?.click()} disabled={uploading || !connected || !displayMap} title={displayMap ? "Gambar persegi panjang di atas peta: bisa digeser, diubah ukuran, dan diputar" : "Pasang peta dulu"}>
                    <Plus size={18} />
                    Taruh gambar di peta
                  </button>
                )}
                {isDM && (
                  <button onClick={() => audioInput.current?.click()} disabled={uploading || !connected}>
                    <Plus size={18} />
                    Putar audio latar (MP3/OGG/WAV)
                  </button>
                )}
                {isDM && room?.ambience && (
                  <button onClick={() => socketRef.current?.emit("tabletop:action", { type: "audio:stop", sceneId: activeScene?.id })}>
                    Hentikan: {room.ambience.name}
                  </button>
                )}
                {room?.ambience && (
                  <label className="ambience-volume">
                    <button type="button" onClick={() => setAudioMuted((v) => !v)}>{audioMuted ? "Bunyikan" : "Bisukan"}</button>
                    <input type="range" min={0} max={1} step={0.05} value={audioVolume} aria-label="Volume audio latar" onChange={(e) => setAudioVolume(Number(e.target.value))} />
                  </label>
                )}
                {isDM && (
                  <button onClick={() => handoutInput.current?.click()} disabled={uploading || !connected}>
                    <Plus size={18} />
                    Unggah &amp; tampilkan gambar
                  </button>
                )}
                {isDM && (
                  <button
                    disabled={!connected || !(selectedToken?.image || activeScene?.map)}
                    onClick={() => socketRef.current?.timeout(5000).emit("tabletop:action", { type: "image:show", sceneId: activeScene?.id, url: selectedToken?.image || activeScene?.map }, (timeout: Error | null, result?: { error?: string }) => { if (timeout || result?.error) setError(result?.error || "Gambar gagal ditampilkan."); })}
                  >
                    Tampilkan ke pemain
                  </button>
                )}
                {canEditSelected && (
                  <button
                    className="remove-action"
                    title="Hapus token (Delete)"
                    onClick={removeSelectedToken}
                  >
                    <Trash2 size={18} />
                    Hapus {selectedToken?.name}
                  </button>
                )}
              </div>
            </div>
          )}
          {selectedToken && (canEditSelected || (canRotateSelected && group.length < 2)) && (
            <div className="token-quick" role="dialog" aria-label={`Pengaturan ${selectedToken.name || "token"}`}>
              {(() => {
                const send = (patch: Record<string, unknown>, failMsg: string, ids = [selectedToken.id]) => {
                  for (const id of ids)
                    socketRef.current?.timeout(5000).emit("tabletop:action", { type: "token:update", sceneId: activeScene?.id, id, ...patch }, (timeout: Error | null, result?: { error?: string }) => {
                      if (timeout || result?.error) setError(result?.error || failMsg);
                    });
                };
                const single = group.length < 2;
                const named = canEditSelected && !selectedToken.minigame && !selectedToken.prop && single;
                const visionScene = isDM && named ? activeScene : undefined;
                const baseName = selectedToken.name.replace(/\s+\d+$/, "");
                const maxSize = selectedToken.prop ? 80 : 6;
                const rotation = selectedToken.rotation ?? 0;
                const savable = !selectedToken.minigame && !selectedToken.prop && selectedToken.image && !(room?.library || []).some((item) => item.image === selectedToken.image && item.ownerId === selectedToken.ownerId);
                return <>
                  <div className="tq-head">
                    {named ? (
                      <input
                        className="tq-name"
                        aria-label="Nama token"
                        title="Nama token (kosongkan untuk tanpa nama). Enter menyimpan."
                        key={selectedToken.id + "|" + selectedToken.name}
                        defaultValue={selectedToken.name}
                        maxLength={32}
                        placeholder="Tanpa nama"
                        disabled={!connected}
                        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = selectedToken.name; e.currentTarget.blur(); } }}
                        onBlur={(e) => {
                          const name = e.currentTarget.value.trim();
                          if (name !== selectedToken.name) send({ name }, "Nama token gagal diubah.");
                        }}
                      />
                    ) : (
                      <strong className="tq-title">{single ? selectedToken.name || "Tanpa nama" : `${group.length} token dipilih`}</strong>
                    )}
                    {canEditSelected && <label className="tq-size" title="Ukuran token dalam kotak grid">
                      <input
                        id="token-size"
                        aria-label="Ukuran token dalam kotak grid"
                        type="number"
                        min="0.25"
                        max={maxSize}
                        step="0.25"
                        value={selectedToken.size ?? 1}
                        disabled={!connected}
                        onChange={(event) => {
                          const size = event.currentTarget.valueAsNumber;
                          if (Number.isFinite(size) && size >= 0.25 && size <= maxSize) socketRef.current?.emit("token:resize", { id: selectedToken.id, size });
                        }}
                      />
                      kotak
                    </label>}
                    <button type="button" className="tq-close" aria-label="Tutup" title="Tutup (Esc)" onClick={() => { setSelected(null); setGroup([]); }}><X size={14} /></button>
                  </div>
                  {single && canRotateSelected && (
                    <div className="tq-rotation" role="group" aria-label="Rotasi token">
                      <span>Putar</span>
                      <button type="button" className="tq-chip" disabled={!connected} aria-label="Putar 15 derajat ke kiri" title="Putar 15° ke kiri (Q)" onClick={() => turnToken(selectedToken.id, rotation - TOKEN_ROTATION_STEP, true)}>
                        <RotateCcw size={14} aria-hidden="true" /> −15°
                      </button>
                      <label className="tq-rotation-angle">
                        <input key={`${selectedToken.id}/${rotation}`} type="number" step="1" defaultValue={rotation} aria-label="Sudut rotasi token" title="Masukkan sudut rotasi. Enter menyimpan." disabled={!connected}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = String(rotation); e.currentTarget.blur(); }
                          }}
                          onBlur={(e) => {
                            const value = e.currentTarget.valueAsNumber;
                            const next = Number.isFinite(value) ? rotationDegrees(value) : rotation;
                            e.currentTarget.value = String(next);
                            if (next !== rotation) turnToken(selectedToken.id, next, true);
                          }}
                        /> °
                      </label>
                      <button type="button" className="tq-chip" disabled={!connected} aria-label="Putar 15 derajat ke kanan" title="Putar 15° ke kanan (E)" onClick={() => turnToken(selectedToken.id, rotation + TOKEN_ROTATION_STEP, true)}>
                        <RotateCw size={14} aria-hidden="true" /> +15°
                      </button>
                      <button type="button" className="tq-chip" disabled={!connected || rotation === 0} aria-label="Reset rotasi ke nol derajat" title="Kembalikan rotasi ke 0°" onClick={() => turnToken(selectedToken.id, 0, true)}>Reset</button>
                    </div>
                  )}
                  {group.length > 1 && <p className="tq-note">Seret salah satu untuk memindahkan semua · Delete menghapus · Esc melepas</p>}
                  {canEditSelected && (isDM || savable) && (
                    <div className="tq-chips">
                      {isDM && !selectedToken.prop && (
                        <button type="button" className="tq-chip danger" disabled={!connected} aria-pressed={!!selectedToken.dead} title={selectedToken.dead ? "Batalkan status Dead" : "Tandai Dead"} onClick={() => send({ dead: !selectedToken.dead }, "Status Dead gagal diperbarui.")}>
                          <Skull size={13} /> Dead
                        </button>
                      )}
                      {isDM && !visionScene && (
                        <button type="button" className="tq-chip warn" disabled={!connected} aria-pressed={!!selectedToken.hidden} title={selectedToken.hidden ? "Tersembunyi dari pemain. Klik untuk memunculkan." : "Terlihat pemain. Klik untuk menyembunyikan."} onClick={() => send({ hidden: !selectedToken.hidden }, "Status tampil token gagal diperbarui.", group.length > 1 ? group : [selectedToken.id])}>
                          {selectedToken.hidden ? <EyeOff size={13} /> : <Eye size={13} />} {selectedToken.hidden ? "Tersembunyi" : "Terlihat"}
                        </button>
                      )}
                      {isDM && !selectedToken.minigame && single && (
                        <button type="button" className="tq-chip" disabled={!connected} aria-pressed={!!selectedToken.movable} title="Semua pemain bisa menggeser dan memutar token ini (mis. peti, kereta, NPC tawanan)" onClick={() => send({ movable: !selectedToken.movable }, "Pengaturan token gagal disimpan.")}>
                          <Hand size={13} /> Digeser semua
                        </button>
                      )}
                      {!selectedToken.minigame && !selectedToken.prop && single && (() => {
                        // Benang Ariadne: token ini memegang ujung benang; tiap langkahnya meninggalkan jejak merah.
                        const holding = activeScene?.thread?.tokenId === selectedToken.id;
                        return (
                          <button type="button" className="tq-chip" disabled={!connected} aria-pressed={holding} title={holding ? "Lepas benang (jejak tetap ada)" : "Pegang benang Ariadne: setiap langkah token ini meninggalkan jejak benang merah"} onClick={() => socketRef.current?.timeout(5000).emit("tabletop:action", { type: holding ? "thread:release" : "thread:hold", sceneId: activeScene?.id, id: selectedToken.id }, (timeout: Error | null, result?: { error?: string }) => { if (timeout || result?.error) setError(result?.error || "Benang gagal diatur."); })}>
                            🧵 {holding ? "Memegang benang" : "Pegang benang"}
                          </button>
                        );
                      })()}
                      {isDM && !!activeScene?.thread?.points.length && single && (
                        <button type="button" className="tq-chip danger" disabled={!connected} title="Hapus seluruh jejak benang di scene ini" onClick={() => { if (confirm("Hapus seluruh benang Ariadne di scene ini?")) socketRef.current?.emit("tabletop:action", { type: "thread:clear", sceneId: activeScene?.id }); }}>
                          Hapus benang
                        </button>
                      )}
                      {isDM && !selectedToken.minigame && !selectedToken.prop && single && (
                        <label className="tq-owner" title="Pemain pemilik bisa menggerakkan token ini dan melihat dari sini (mis. familiar atau summon)">
                          <UserRound size={13} />
                          <select value={selectedToken.ownerId} disabled={!connected} onChange={(e) => send({ ownerId: e.target.value }, "Pemilik token gagal diubah.")}>
                            {!(room?.members || []).some((m) => m.id === selectedToken.ownerId) && <option value={selectedToken.ownerId}>Pemilik lama</option>}
                            {(room?.members || []).map((m) => <option key={m.id} value={m.id}>{m.id === identity?.playerId ? "Milik DM" : `Milik ${m.name}`}</option>)}
                          </select>
                        </label>
                      )}
                      {savable && (
                        <button type="button" className="tq-chip" disabled={!connected} title="Simpan token ini ke Gudang supaya bisa dipakai lagi di peta lain" onClick={() => libraryCall("library:save", selectedToken.id, "Token gagal disimpan ke gudang.")}>
                          <Package size={13} /> Simpan ke Gudang
                        </button>
                      )}
                    </div>
                  )}
                  {canEditSelected && single && !selectedToken.minigame && !selectedToken.prop && (() => {
                    const tokens = room?.tokens ?? [];
                    const partner = attachmentPartner(tokens, selectedToken);
                    const attach = (carrierId?: string) => libraryCall("tabletop:action", {
                      type: carrierId ? "token:attach" : "token:detach",
                      sceneId: activeScene?.id,
                      id: selectedToken.id,
                      carrierId,
                    }, "Kaitan token gagal diubah.");
                    if (partner || selectedToken.attachedTo) return <div className="tq-chips">
                      <button type="button" className="tq-chip" disabled={!connected} onClick={() => attach()}>
                        <Link2 size={13} /> Lepas kaitan{partner ? ` · ${partner.name}` : ""}
                      </button>
                    </div>;
                    const options = tokens.filter(token => token.id !== selectedToken.id && !token.minigame && !token.prop && !attachmentPartner(tokens, token));
                    return !!options.length && <div className="tq-chips">
                      <label className="tq-owner">
                        <Link2 size={13} />
                        <select aria-label="Kaitkan ke token pembawa" value="" disabled={!connected} onChange={event => attach(event.target.value)}>
                          <option value="" disabled>Kaitkan ke token…</option>
                          {options.map(token => <option key={token.id} value={token.id}>{token.name}</option>)}
                        </select>
                      </label>
                    </div>;
                  })()}
                  {named && <TokenConditionPicker key={selectedToken.id} value={selectedToken.conditions ?? []} disabled={!connected}
                    onChange={async conditions => {
                      const reply = await requestPlayerAction("tabletop:action", {
                        type: "token:update",
                        sceneId: activeScene?.id,
                        id: selectedToken.id,
                        characterRevision: selectedToken.characterRevision,
                        conditions,
                      });
                      if (reply.error) throw new Error(reply.error);
                    }} />}
                  {visionScene && (
                    <section className="tq-vision" aria-label="Khusus DM">
                      <h3>Khusus DM</h3>
                      <TokenVisionSettings token={selectedToken} unit={visionScene.grid.unit} disabled={!connected}
                        onChange={(patch) => send(patch, "Pengaturan pandangan atau cahaya gagal disimpan.")} />
                    </section>
                  )}
                  {canEditSelected && !selectedToken.minigame && single && (
                    <div className="tq-image">
                      <label className={`tq-chip tq-pick${!connected || uploading ? " disabled" : ""}`} title="Unggah gambar baru untuk token ini">
                        <ImageIcon size={13} /> Ganti gambar
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={!connected || uploading}
                          onChange={(event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void upload("token", file, { name: baseName, replaceToken: selectedToken.id, applyAll: isDM && !!selectedToken.monster && imageForAll });
                          }}
                        />
                      </label>
                      {isDM && selectedToken.monster && (
                        <>
                          <label className="tq-check" title={`Ganti/kembalikan gambar semua ${baseName}, termasuk yang ditaruh nanti`}>
                            <input type="checkbox" checked={imageForAll} onChange={(e) => setImageForAll(e.target.checked)} />
                            Semua {baseName}
                          </label>
                          <button type="button" className="tq-chip" disabled={!connected} title="Kembalikan gambar bawaan monster" onClick={() => socketRef.current?.timeout(5000).emit("tabletop:action", { type: "token:image-reset", sceneId: activeScene?.id, id: selectedToken.id, all: imageForAll }, (timeout: Error | null, result?: { error?: string }) => { if (timeout || result?.error) setError(result?.error || "Gambar gagal dikembalikan."); })}>
                            <RotateCcw size={13} /> Bawaan
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </>;
              })()}
            </div>
          )}
          {libraryOpen && identity && (
            <TokenLibrary
              items={room?.library || []}
              isDM={isDM}
              playerId={identity.playerId}
              members={room?.members || []}
              connected={connected}
              uploading={uploading}
              onClose={() => setLibraryOpen(false)}
              onPlace={(id) => placeFromLibrary(id)}
              onRename={(id, name) => libraryCall("library:rename", { id, name }, "Nama token gagal diubah.")}
              onRemove={(item) => { if (confirm(`Hapus "${item.name}" dari gudang? Token yang sudah ada di peta tidak ikut terhapus.`)) libraryCall("library:remove", item.id, "Token gagal dihapus dari gudang."); }}
              onUpload={(file) => void upload("token", file, { place: false })}
            />
          )}
          {diceOpen && (
            <div className="tabletop-popover dice-popover dice-panel" role="dialog" aria-label="Lempar dadu">
              <header className="dp-head">
                <div>
                  <span className="dp-kicker">Lempar dadu</span>
                  <strong className="dp-formula" aria-live="polite">
                    {rolling ? "Melempar…" : diceFormula(diceHover ?? 20)}
                  </strong>
                </div>
                <button type="button" className="dp-close" title="Tutup dadu" onClick={() => setDiceOpen(false)}>
                  <X size={16} />
                </button>
              </header>
              <div className="dp-dice" onPointerLeave={() => setDiceHover(null)}>
                {[4, 6, 8, 10, 12, 20, 100].map((sides) => (
                  <button
                    key={sides}
                    type="button"
                    className="dp-die"
                    disabled={!connected || rolling}
                    onPointerEnter={() => setDiceHover(sides)}
                    onFocus={() => setDiceHover(sides)}
                    onClick={() => throwDice(sides)}
                    aria-label={`Lempar ${diceFormula(sides)}`}
                  >
                    <DieIcon sides={sides} />
                    <span>d{sides}</span>
                  </button>
                ))}
              </div>
              <div className="dp-steppers">
                <div className="dp-stepper">
                  <span>Jumlah</span>
                  <div>
                    <button type="button" aria-label="Kurangi jumlah dadu" disabled={diceCount <= 1} onClick={() => setDiceCount((n) => Math.max(1, n - 1))}><Minus size={13} /></button>
                    <output aria-label="Jumlah dadu">{diceCount}</output>
                    <button type="button" aria-label="Tambah jumlah dadu" disabled={diceCount >= 10} onClick={() => setDiceCount((n) => Math.min(10, n + 1))}><Plus size={13} /></button>
                  </div>
                </div>
                <div className="dp-stepper">
                  <span>Modifier</span>
                  <div>
                    <button type="button" aria-label="Kurangi modifier" onClick={() => setModifier((m) => Math.max(-99, m - 1))}><Minus size={13} /></button>
                    <input
                      type="number"
                      aria-label="Modifier"
                      min={-99}
                      max={99}
                      value={modifier}
                      onChange={(e) => setModifier(Math.max(-99, Math.min(99, Number(e.target.value) || 0)))}
                    />
                    <button type="button" aria-label="Tambah modifier" onClick={() => setModifier((m) => Math.min(99, m + 1))}><Plus size={13} /></button>
                  </div>
                </div>
              </div>
              <div className="dp-mode">
                <span>Mode d20</span>
                <div role="radiogroup" aria-label="Mode d20">
                  {([["normal", "Normal"], ["advantage", "Advantage"], ["disadvantage", "Disadvantage"]] as const).map(([value, label]) => (
                    <button key={value} type="button" role="radio" aria-checked={rollMode === value} disabled={diceCount > 1 && value !== "normal"} onClick={() => setRollMode(value)}>{label}</button>
                  ))}
                </div>
                {diceCount > 1 && rollMode !== "normal" && <small>Advantage/disadvantage hanya untuk satu d20.</small>}
              </div>
              <details className="dice-appearance-dropdown">
                <summary>Preview & dice colors</summary>
                <div className="dice-appearance" style={{ "--dice-preview": diceBodyHex } as React.CSSProperties}>
                <figure className="dice-preview">
                  <figcaption>Preview d20</figcaption>
                  <div className="dice-preview-stage">
                    <Suspense fallback={null}>
                      <DiceAppearancePreview color={diceBodyColor} numberColor={myColors?.diceNumberColor} skin={selectedDiceSkin} />
                    </Suspense>
                    <div className="dice-skin-swatch dice-preview-fallback" aria-hidden="true">
                      {selectedDiceTexture && <img src={selectedDiceTexture} alt="" decoding="async" />}
                      <span style={{ color: myColors?.diceNumberColor ?? diceNumberFallback }}>20</span>
                    </div>
                  </div>
                </figure>
                <div className="dice-color-pickers">
                  <label>
                    <span>Dice color</span>
                    <PlayerColorPicker label="Dice color" value={myColors?.diceColor} fallback={diceBodyHex} disabled={!connected}
                      onChange={color => changePlayerColor("diceColor", color)} />
                  </label>
                  <label>
                    <span>Number color</span>
                    <PlayerColorPicker label="Number color" value={myColors?.diceNumberColor} fallback={diceNumberFallback} disabled={!connected}
                      onChange={color => changePlayerColor("diceNumberColor", color)} />
                  </label>
                </div>
                </div>
              </details>
              <details className="dice-case-dropdown">
                <summary>Case & Inventory <span>{myColors?.diceCase?.spins ?? 0} spins</span></summary>
                <DiceCasePanel key={`${room?.id}:${identity?.playerId}`} member={myColors} members={room?.members ?? []} equipped={selectedDiceSkin}
                  connected={connected} isDM={isDM} storageKey={`dice-case:${room?.id}:${identity?.playerId}`}
                  request={requestPlayerAction} color={diceBodyColor} numberColor={myColors?.diceNumberColor} />
              </details>
              <label className="dp-anim">
                <input
                  type="checkbox"
                  checked={diceEffects}
                  onChange={(e) => {
                    setDiceEffects(e.target.checked);
                    localStorage.setItem("meja-dice-animation", e.target.checked ? "on" : "off");
                  }}
                />
                Animasi dadu 3D
              </label>
              {rollError && <p className="dp-error" role="alert">{rollError}</p>}
            </div>
          )}
          <RuleSearch open={rulesOpen} onClose={() => setRulesOpen(false)} />
          {!embedded && room?.rest && (
            <RestOverlay
              rest={room.rest}
              isDM={isDM}
              onEnd={() => socketRef.current?.emit("tabletop:action", { type: "rest:end", sceneId: activeScene?.id })}
            />
          )}
          {removedNotice && (
            <div className="toast-removed" role="status" key={removedNotice.at}>
              <span>Token <b>{removedNotice.name}</b> dihapus.</span>
              {isDM && (
                <button
                  type="button"
                  onClick={() => {
                    socketRef.current?.timeout(5000).emit("campaign:undo", (timeout: Error | null, result?: { error?: string }) => {
                      if (timeout || result?.error) setError(result?.error || "Undo gagal.");
                    });
                    setRemovedNotice(null);
                  }}
                >
                  Batalkan
                </button>
              )}
              <button type="button" className="toast-close" aria-label="Tutup" onClick={() => setRemovedNotice(null)}><X size={14} /></button>
            </div>
          )}
          {error && (
            <div className="toast-error" onClick={() => setError("")}>
              {error} <X size={16} />
            </div>
          )}
        </main>
        <aside className="side-panel">
          <div className="side-tabs">
            <button
              className={sidebar === "chat" ? "active" : ""}
              onClick={() => setSidebar("chat")}
            >
              <MessageCircle size={17} /> Chat & Dadu
            </button>
            <button
              className={sidebar === "players" ? "active" : ""}
              onClick={() => setSidebar("players")}
            >
              <Users size={17} /> Party
            </button>
          </div>
          {sidebar === "chat" ? (
            <>
              <div className="chat-topline">
                <span>OBROLAN PARTY</span>
                <span className="chat-topline-right">
                  {room?.messages.length || 0} PESAN
                  {isDM && !!room?.messages.length && (
                    <button
                      type="button"
                      className="chat-clear"
                      title="Hapus semua pesan (khusus DM)"
                      onClick={() => {
                        if (!window.confirm(`Hapus semua ${room?.messages.length} pesan obrolan? Ini tidak bisa dibatalkan.`)) return;
                        socketRef.current?.timeout(5000).emit("chat:clear", (timeout: Error | null, result?: { error?: string }) => {
                          if (timeout || result?.error) setError(result?.error || "Obrolan gagal dihapus.");
                        });
                      }}
                    >
                      <Trash2 size={13} /> Hapus
                    </button>
                  )}
                </span>
              </div>
              <div className="messages">
                {!room?.messages.length && <div className="chat-intro">
                  <div className="chat-intro-icon">
                    <Sparkles size={21} />
                  </div>
                  <strong>Chat Room</strong>
                </div>}
                {room?.messages.filter((message) => !pendingRollIds.includes(message.id)).map((message) => message.kind === "status" ? (
                  // Baris status dari makro (AFK, kembali, ingin berbicara): ringkas di tengah chat.
                  <div className={`message-status${/berbicara$/.test(message.text) ? " hand" : /AFK/.test(message.text) ? " afk" : ""}`} key={message.id}>
                    {/berbicara$/.test(message.text) ? <Hand size={14} /> : /AFK/.test(message.text) ? <Coffee size={14} /> : <LogIn size={14} />}
                    <span>{message.text}</span>
                    <time>{new Date(message.time).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</time>
                  </div>
                ) : (
                  <div className={`message ${message.kind}${message.whisperTo ? " whisper" : ""}`} key={message.id}>
                    <div className="message-avatar">
                      {message.kind === "roll" ? (
                        <Dice5 size={17} />
                      ) : (
                        message.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="message-body">
                      <div className="message-meta">
                        <strong>{message.name}</strong>
                        <span>
                          {new Date(message.time).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      {message.whisperTo && <div className="message-whisper-label">Whisper ke {message.whisperTo.name}</div>}
                      {message.kind === "roll" && message.roll ? (
                        <div className="message-text has-card">
                          <RollCard roll={message.roll} text={message.text} label={message.label} mastery={message.mastery} />
                        </div>
                      ) : (
                        <div className="message-text">
                          {message.kind === "roll" && <Dice5 size={15} />}{" "}
                          {message.text}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={messagesEnd} />
              </div>
              <div className="chat-macros" role="group" aria-label="Makro status">
                {(() => {
                  const mine = room?.members.find((m) => m.id === identity.playerId)?.status;
                  const setStatus = (status: "afk" | "back" | "hand") =>
                    socketRef.current?.timeout(5000).emit("member:status", { status }, (timeout: Error | null, result?: { error?: string }) => {
                      if (timeout || result?.error) setError(result?.error || "Status gagal dikirim.");
                    });
                  return <>
                    <button type="button" className={mine === "afk" ? "on" : ""} disabled={!connected || mine === "afk"} onClick={() => setStatus("afk")} title="Beri tahu meja bahwa kamu pergi sebentar"><Coffee size={14} />AFK</button>
                    <button type="button" disabled={!connected || !mine} onClick={() => setStatus("back")} title="Info klo udah balik"><LogIn size={14} />Kembali</button>
                    <button type="button" className={mine === "hand" ? "on" : ""} disabled={!connected || mine === "hand"} onClick={() => setStatus("hand")} title="Angkat tangan: kamu mau ngomong"><Hand size={14} />Mau ngomong</button>
                  </>;
                })()}
              </div>
              <div className="chat-recipient">
                <label htmlFor="chat-recipient">Kirim ke</label>
                <select id="chat-recipient" value={chatRecipient} disabled={!connected || whisperSending}
                  onChange={event => { setChatRecipient(event.target.value); setWhisperError(""); }}>
                  <option value="">Semua pemain</option>
                  {!chatRecipientExists && <option value={chatRecipient} disabled>Penerima sudah tidak tersedia</option>}
                  {room?.members.filter(member => member.id !== identity.playerId).map(member =>
                    <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
                {chatRecipient && <small>DM bisa membaca whisper.</small>}
              </div>
              <form
                className={`chat-compose${chatRecipient ? " whisper" : ""}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  const socket = socketRef.current;
                  if (!socket?.connected || !chat.trim() || whisperSending || !chatRecipientExists) return;
                  if (!chatRecipient) {
                    socket.emit("chat:send", chat);
                    setChat("");
                    return;
                  }
                  setWhisperSending(true);
                  setWhisperError("");
                  socket.timeout(5000).emit("chat:whisper", { text: chat, to: chatRecipient }, (timeout: Error | null, result?: { ok?: boolean; error?: string }) => {
                    if (socketRef.current !== socket) return;
                    setWhisperSending(false);
                    if (timeout || !result?.ok) setWhisperError(result?.error || "Whisper belum bisa dikonfirmasi.");
                    else setChat(current => current === chat ? "" : current);
                  });
                }}
              >
                <input
                  placeholder={chatRecipient ? "Tulis whisper..." : "Tulis pesan..."}
                  aria-label={chatRecipient ? "Pesan whisper" : "Pesan chat"}
                  value={chat}
                  maxLength={500}
                  onChange={(e) => setChat(e.target.value)}
                />
                <button disabled={!connected || !chat.trim() || whisperSending || !chatRecipientExists} title="Kirim">
                  <Send size={18} />
                </button>
              </form>
              {whisperError && <p role="alert" className="chat-whisper-error">{whisperError}</p>}
              <div className="chat-tip">
                <Dice5 size={15} /> Klik “Lempar dadu” untuk roll bersama
              </div>
            </>
          ) : (
            <>
              <div className="chat-topline">
                <span>ANGGOTA PARTY</span>
                <span>
                  {room?.members.filter((m) => m.online).length || 0} ONLINE
                </span>
              </div>
              <div className="players-list">
                {room?.members.map((member) => (
                  <div className="player-row" key={member.id}>
                    <div className="player-avatar">
                      {member.name.charAt(0).toUpperCase()}
                      <i className={member.online ? "online" : ""} />
                    </div>
                    <div>
                      <strong>
                        {member.name}{" "}
                        {member.id === identity.playerId && "(Kamu)"}
                      </strong>
                      <small>
                        {member.dm ? "Dungeon Master" : "Petualang"} ·{" "}
                        {member.online ? "Online" : "Offline"}
                      </small>
                    </div>
                    {member.status === "afk" && <span className="member-status afk" title="Sedang AFK"><Coffee size={12} />AFK</span>}
                    {member.status === "hand" && (
                      <button type="button" className="member-status hand" disabled={!isDM}
                        title={isDM ? "mau ngomong · klik untuk menurunkan tangan" : "mau ngomong"}
                        onClick={() => socketRef.current?.emit("member:status", { status: "lower", playerId: member.id })}>
                        <Hand size={12} />Mau ngomong
                      </button>
                    )}
                    {member.dm && <Crown size={17} className="crown" />}
                    {isDM && !member.dm && member.id !== identity.playerId && (
                      <button type="button" className="party-member-remove" disabled={!connected || !!removingMember}
                        aria-label={`Hapus anggota ${member.name}`} title={`Hapus ${member.name} dari campaign`} onClick={() => removeMember(member)}>
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="party-invite">
                <Users size={24} />
                <strong>Ajak temanmu bergabung</strong>
                <p>
                  Bagikan kode <b>{roomId}</b> atau klik tombol undang di atas.
                </p>
              </div>
            </>
          )}
        </aside>
      </div>
      <input
        ref={mapInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => void upload("map", e.target.files?.[0])}
      />
      <input
        ref={audioInput}
        type="file"
        accept="audio/mpeg,audio/ogg,audio/wav"
        hidden
        onChange={(e) => void uploadAudio(e.target.files?.[0])}
      />
      {!embedded && room?.ambience && <audio ref={ambience} src={room.ambience.url} loop preload="auto" />}
      <input
        ref={handoutInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => void upload("handout", e.target.files?.[0])}
      />
      <input
        ref={propInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => void uploadProp(e.target.files?.[0])}
      />
      <input
        ref={tokenInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => void upload("token", e.target.files?.[0])}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
