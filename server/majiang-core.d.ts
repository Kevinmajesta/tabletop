declare module '@kobalab/majiang-core' {
  type Reply = { dapai?: string; fulou?: string; gang?: string; hule?: boolean; daopai?: boolean };
  type Model = {
    zhuangfeng: number;
    jushu: number;
    changbang: number;
    lizhibang: number;
    defen: number[];
    lunban: number;
    player_id: number[];
    shan: { paishu: number; baopai: string[] };
    shoupai: { _zimo: string | null; _fulou: string[]; lizhi: boolean; toString(): string }[];
    he: { _pai: string[] }[];
  };
  type Message = {
    dapai?: { l: number; p: string };
    gang?: { l: number; m: string };
    fulou?: { l: number; m: string };
    hule?: {
      l: number;
      baojia: number | null;
      shoupai: string;
      fenpei: number[];
      defen: number;
      fu?: number;
      fanshu?: number;
      damanguan?: number;
      hupai: { name: string; fanshu: number | string }[];
      fubaopai: string[] | null;
    };
    pingju?: { name: string; fenpei: number[] };
    jieju?: { rank: number[] };
  };
  class Game {
    constructor(players: { action(message: Message): void }[], callback: undefined, rule: object, title: string);
    protected _sync: boolean;
    protected _status: string;
    readonly model: Model;
    kaiju(dealer: number): void;
    qipai(wall?: Shan): void;
    reply(id: number, reply: Reply): void;
    next(): void;
    get_dapai(): string[] | null;
    get_chi_mianzi(seat: number): string[] | null;
    get_peng_mianzi(seat: number): string[] | null;
    get_gang_mianzi(seat?: number): string[] | null;
    allow_lizhi(tile: string): boolean;
    allow_hule(seat?: number): boolean;
    allow_pingju(): boolean;
  }
  class Shan {
    constructor(rule: object);
    protected _pai: string[];
    protected _baopai: string[];
    protected _fubaopai: string[] | null;
  }
  function rule(overrides: object): object;
}
