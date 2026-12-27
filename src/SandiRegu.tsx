import { useState } from 'react';
import type { Game } from '../server/minigames';
import type { SandiView, TeamColor } from '../server/sandi-regu';
import './sandi-regu.css';

type Member = { id: string; name: string; online: boolean };
type Props = {
  game: Game;
  playerId: string;
  members: Member[];
  dm: boolean;
  disabled: boolean;
  send: (action: Record<string, unknown>) => void;
};

const names = { red: 'Merah', blue: 'Biru', neutral: 'Netral' };
const teams = ['red', 'blue'] as const;

function Lobby({ game, dm, members, disabled, send }: Props) {
  const [selected, setSelected] = useState(['', '', '', '']);
  const ready = selected.every(id => members.some(member => member.id === id)) && new Set(selected).size === 4;
  return <div className="sg-lobby">
    <div>
      <h3>Isi dua tim</h3>
      <p>Setiap tim punya satu Pemandu dan satu Penebak.</p>
    </div>
    {dm ? <div className="sg-assign">
      {teams.map((team, index) => <fieldset key={team} className={`sg-team sg-${team}`}>
        <legend>Tim {names[team]}</legend>
        {['Pemandu', 'Penebak'].map((role, offset) => {
          const seat = index * 2 + offset;
          return <label key={role}>{role}
            <select aria-label={`${role} ${names[team]}`} value={selected[seat]} disabled={disabled}
              onChange={event => {
                const id = event.target.value;
                setSelected(previous => previous.map((value, at) => at === seat ? id : value));
              }}>
              <option value="">Pilih pemain</option>
              {members.map(member => <option key={member.id} value={member.id}
                disabled={selected.some((id, at) => id === member.id && at !== seat)}>
                {member.name}{member.online ? '' : ' · Offline'}
              </option>)}
            </select>
          </label>;
        })}
      </fieldset>)}
      <button type="button" className="sg-primary" disabled={!ready || disabled}
        onClick={() => send({ type: 'sandi:start', round: game.round, players: selected })}>Mulai pertandingan</button>
    </div> : <p role="status">Menunggu DM menentukan empat peran.</p>}
  </div>;
}

export default function SandiRegu(props: Props) {
  const view = props.game.sandiRegu as SandiView | undefined;
  if (!view) return <Lobby {...props} />;
  return <Match key={`${props.game.round}:${view.version}`} {...props} view={view} />;
}

function Match({ game, playerId, members, disabled, send, view }: Props & { view: SandiView }) {
  const [word, setWord] = useState('');
  const [guesses, setGuesses] = useState(1);
  const [choice, setChoice] = useState<number | null>(null);
  const active = view.teams.find(team => team.color === view.active)!;
  const isActive = !view.winner && view.you?.team === view.active;
  const mayGuide = isActive && view.you?.role === 'guide' && !view.clue;
  const mayGuess = isActive && view.you?.role === 'guesser' && !!view.clue;
  const maxGuesses = Math.min(3, view.goal - active.found);
  const name = (id: string) => id === playerId ? 'Kamu' : members.find(member => member.id === id)?.name ?? 'Pemain';
  const action = (type: string, extra: Record<string, unknown> = {}) => send({
    type: `sandi:${type}`, round: game.round, version: view.version, ...extra,
  });
  const headline = view.winner ? `Tim ${names[view.winner]} menang`
    : view.clue ? view.clue.word
      : mayGuide ? 'Beri petunjuk' : `Menunggu petunjuk ${name(active.guide)}`;

  const red = view.teams.find(team => team.color === 'red')!;
  const blue = view.teams.find(team => team.color === 'blue')!;
  return <div className="sg-match">
    <div className={`sg-clue sg-${view.winner ?? view.active}`} aria-live="polite">
      <div>
        {!view.winner && <p>{view.clue ? `Petunjuk ${name(active.guide)} · Giliran ${names[view.active]}` : `Giliran ${names[view.active]}`}</p>}
        <h3 className={view.clue ? 'sg-clue-word' : ''}>{headline}</h3>
      </div>
      {view.clue && <div className="sg-count"><b>{view.clue.remaining}</b><span>tebakan tersisa</span></div>}
    </div>
    <aside className="sg-side sg-side-blue" aria-label="Tim Biru">
      <Team team={blue} goal={view.goal} name={name} active={!view.winner && view.active === 'blue'} />
    </aside>
    <section className="sg-field">
      {mayGuide && <form className="sg-clue-form" onSubmit={event => {
        event.preventDefault();
        action('clue', { word, count: guesses });
      }}>
        <label>Satu kata petunjuk<input value={word} onChange={event => setWord(event.target.value)} maxLength={24}
          autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={disabled} required /></label>
        <label>Jumlah tebakan<select value={guesses} onChange={event => setGuesses(Number(event.target.value))} disabled={disabled}>
          {Array.from({ length: maxGuesses }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select></label>
        <button type="submit" className="sg-primary" disabled={disabled || word.trim().length < 2}>Kirim petunjuk</button>
      </form>}

      <h4 className="sg-cards-label">{mayGuess ? 'Pilih kartu yang cocok dengan petunjuk'
        : view.you?.role === 'guide' && !view.winner ? 'Kartu berbingkai adalah target timmu'
          : 'Papan kata'}</h4>
      <div className="sg-grid" aria-label="24 kartu kata">
        {view.cards.map((card, index) => {
          const stateClass = card.revealed ? ` sg-revealed sg-${card.revealed}`
            : choice === index ? ' sg-chosen' : card.ownTarget ? ` sg-target sg-${view.you?.team}` : '';
          return <div className={card.word.length >= 9 ? 'sg-card-cell sg-long-word' : 'sg-card-cell'} key={index}>
            {mayGuess && !card.revealed ? <button type="button" className={`sg-card${stateClass}`} disabled={disabled}
              aria-pressed={choice === index} onClick={() => setChoice(choice === index ? null : index)}>{card.word}</button>
              : <div className={`sg-card${stateClass}`}>
                <strong>{card.word}</strong>
                {card.revealed && <small>{names[card.revealed]}</small>}
                {card.ownTarget && <small>Target timmu</small>}
              </div>}
          </div>;
        })}
      </div>

      {mayGuess && <div className="sg-controls">
        <p>{choice === null ? 'Pilih satu kartu' : <>Pilihanmu <strong>{view.cards[choice].word}</strong></>}</p>
        <div>
          <button type="button" disabled={disabled} onClick={() => action('end')}>Akhiri giliran</button>
          <button type="button" className="sg-primary" disabled={disabled || choice === null}
            onClick={() => action('guess', { index: choice })}>Kunci tebakan</button>
        </div>
      </div>}
    </section>

    <aside className="sg-side sg-side-red" aria-label="Tim Merah dan langkah terakhir">
      <Team team={red} goal={view.goal} name={name} active={!view.winner && view.active === 'red'} />
      {!!view.history.length && <section className="sg-history">
        <h4>Langkah terakhir</h4>
        <ul>{view.history.slice(0, 4).map((entry, index) => <li key={index}>
          {name(entry.playerId)} {entry.word ? <>membuka <b>{entry.word}</b> · {names[entry.revealed!]}</> : 'mengakhiri giliran.'}
        </li>)}</ul>
      </section>}
    </aside>
  </div>;
}

function Team({ team, goal, name, active }: {
  team: SandiView['teams'][number];
  goal: number;
  name: (id: string) => string;
  active: boolean;
}) {
  return <section className={`sg-team sg-${team.color}${active ? ' sg-team-active' : ''}`}>
    <div className="sg-team-head"><h4>Tim {names[team.color]}</h4></div>
    <div className="sg-team-role"><span>Penebak</span><b>{name(team.guesser)}</b></div>
    <div className="sg-team-tally"><strong>{team.found}<small>/{goal}</small></strong> target</div>
    <div className="sg-progress" aria-hidden="true">{Array.from({ length: goal }, (_, index) =>
      <i className={index < team.found ? 'sg-on' : ''} key={index} />
    )}</div>
    <div className="sg-team-role"><span>Pemandu</span><b>{name(team.guide)}</b></div>
  </section>;
}
