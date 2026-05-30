"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type ScheduleFeed = {
  dates?: Array<{
    games?: ScheduleGame[];
  }>;
};

type ScheduleGame = {
  gamePk: number;
  gameDate?: string;
  status?: { abstractGameState?: string; detailedState?: string };
  teams?: {
    away?: { team?: { abbreviation?: string; name?: string }; score?: number };
    home?: { team?: { abbreviation?: string; name?: string }; score?: number };
  };
};

type MlbFeed = {
  gameData?: {
    datetime?: { officialDate?: string };
    teams?: {
      away?: { abbreviation?: string; record?: { wins?: number; losses?: number } };
      home?: { abbreviation?: string; record?: { wins?: number; losses?: number } };
    };
    status?: { abstractGameState?: string; detailedState?: string };
  };
  liveData?: {
    linescore?: Linescore;
    plays?: {
      currentPlay?: Play;
      allPlays?: Play[];
    };
  };
};

type Linescore = {
  currentInningOrdinal?: string;
  inningHalf?: "Top" | "Bottom";
  teams?: {
    away?: { runs?: number };
    home?: { runs?: number };
  };
  offense?: {
    batter?: Person;
    first?: Person;
    second?: Person;
    third?: Person;
  };
  defense?: {
    pitcher?: Person;
  };
  balls?: number;
  strikes?: number;
  outs?: number;
};

type Person = {
  id?: number;
  fullName?: string;
};

type Play = {
  atBatIndex?: number;
  result?: { description?: string; event?: string };
  about?: { halfInning?: string; inning?: number; isComplete?: boolean };
  matchup?: {
    batter?: Person;
    pitcher?: Person;
    batSide?: { code?: string };
    pitchHand?: { code?: string };
  };
  count?: { balls?: number; strikes?: number; outs?: number };
  playEvents?: PitchEvent[];
};

type PitchEvent = {
  isPitch?: boolean;
  count?: { balls?: number; strikes?: number; outs?: number };
  details?: {
    description?: string;
    type?: { description?: string };
    call?: { description?: string };
  };
  pitchData?: {
    startSpeed?: number;
    endSpeed?: number;
    spinRate?: number;
    breaks?: {
      breakHorizontal?: number;
      breakVertical?: number;
      inducedVerticalBreak?: number;
      spinRate?: number;
    };
    coordinates?: {
      pX?: number;
      pZ?: number;
      pfxX?: number;
      pfxZ?: number;
    };
  };
  hitData?: {
    launchSpeed?: number;
  };
};

type GameView = {
  status: string;
  isLive: boolean;
  officialDate: string;
  away: TeamView;
  home: TeamView;
  inning: string;
  count: string;
  outs: number;
  runners: string;
  batter: string;
  pitcher: string;
  atBatLabel: string;
  atBatResult: string;
  pitches: PitchView[];
  atBats: AtBatSummary[];
  lineup: LineupPlayer[];
  guess: GuessView;
};

type TeamView = {
  abbreviation: string;
  record: string;
  runs: number;
};

type AtBatSummary = {
  index: number;
  label: string;
  meta: string;
  isComplete: boolean;
  batterId?: number;
  teamSide?: "away" | "home";
  inning: string;
  pitchCount: number;
  pitches: PitchView[];
};

type LineupPlayer = {
  id: number;
  name: string;
  shortName: string;
  teamSide: "away" | "home";
  team: string;
  atBats: AtBatSummary[];
  stats: {
    ab: number;
    h: number;
    bb: number;
    k: number;
  };
};

type PitchView = {
  number: number;
  count: string;
  result: string;
  type: string;
  velocity: string;
  exitVelocity: string;
  inducedHorizontalBreak: string;
  verticalBreak: string;
  spinRate: string;
  marker: PitchMarker;
  color: string;
  px?: number;
  pz?: number;
};

type PitchMarker = "dot" | "x" | "circle" | "triangle";

type GuessView = {
  label: string;
  supportText: string;
  confidence: string;
};

const REFRESH_MS = 3000;

export default function Home() {
  const [gamePk, setGamePk] = useState("");
  const [feed, setFeed] = useState<MlbFeed | null>(null);
  const [todaySchedule, setTodaySchedule] = useState<ScheduleGame[]>([]);
  const [yesterdaySchedule, setYesterdaySchedule] = useState<ScheduleGame[]>([]);
  const [pickerMode, setPickerMode] = useState<"today" | "manual">("today");
  const [selectedAtBatIndex, setSelectedAtBatIndex] = useState<number | null>(null);
  const [selectedPitchNumber, setSelectedPitchNumber] = useState<number | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [expandedPlayerAtBatIndex, setExpandedPlayerAtBatIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isScheduleLoading, setIsScheduleLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const game = useMemo(
    () => (feed ? makeGameView(feed, selectedAtBatIndex) : null),
    [feed, selectedAtBatIndex],
  );
  const selectedPitch =
    game?.pitches.find((pitch) => pitch.number === selectedPitchNumber) ?? game?.pitches.at(-1) ?? null;
  const selectedPlayer =
    game?.lineup.find((player) => player.id === selectedPlayerId) ?? null;

  const loadGame = useCallback(
    async (nextGamePk = gamePk, options: { quiet?: boolean } = {}) => {
      if (!nextGamePk) return;
      if (!options.quiet) setIsLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/game/${nextGamePk}`);
        const json = await response.json();

        if (!response.ok) {
          throw new Error(json.error || "Unable to load game.");
        }

        setFeed(json);
        setLastUpdated(
          new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          }),
        );
      } catch (loadError) {
        if (!options.quiet) setFeed(null);
        setError(loadError instanceof Error ? loadError.message : "Unable to load game.");
      } finally {
        if (!options.quiet) setIsLoading(false);
      }
    },
    [gamePk],
  );

  useEffect(() => {
    async function loadSchedule() {
      setIsScheduleLoading(true);

      try {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        const [todayDate, yesterdayDate] = [today, yesterday].map(formatLocalDateKey);
        const [todayResponse, yesterdayResponse] = await Promise.all([
          fetch(`/api/schedule?date=${todayDate}`),
          fetch(`/api/schedule?date=${yesterdayDate}`),
        ]);
        const [todayJson, yesterdayJson]: ScheduleFeed[] = await Promise.all([
          todayResponse.json(),
          yesterdayResponse.json(),
        ]);

        setTodaySchedule(todayJson.dates?.flatMap((date) => date.games ?? []) ?? []);
        setYesterdaySchedule(yesterdayJson.dates?.flatMap((date) => date.games ?? []) ?? []);
      } catch {
        setTodaySchedule([]);
        setYesterdaySchedule([]);
      } finally {
        setIsScheduleLoading(false);
      }
    }

    void loadSchedule();
  }, []);

  useEffect(() => {
    if (!gamePk || !game?.isLive) return;

    const id = window.setInterval(() => {
      void loadGame(gamePk, { quiet: true });
    }, REFRESH_MS);

    return () => window.clearInterval(id);
  }, [gamePk, game?.isLive, loadGame]);

  useEffect(() => {
    setSelectedPitchNumber(null);
  }, [selectedAtBatIndex, feed]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelectedAtBatIndex(null);
    void loadGame();
  }

  function handlePickGame(nextGamePk: number) {
    const next = String(nextGamePk);
    setGamePk(next);
    setSelectedAtBatIndex(null);
    setPickerMode("today");
    void loadGame(next);
  }

  return (
    <main className="app-shell">
      <section className="phone-frame" aria-label="PitchScope live at-bat companion">
        <header className="app-header">
          <div className="status-bar" aria-hidden="true">
            <span>9:41</span>
            <span>▮▮▮  Wi-Fi  ▰</span>
          </div>
          <div className="top-bar">
            <div className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">◯</span>
              <h1>PitchScope</h1>
            </div>
            <div className="header-actions">
              <span className="refresh-copy">Auto-refresh <i /> 3s</span>
              <button
                className="icon-button refresh"
                onClick={() => void loadGame()}
                aria-label="Refresh game"
                disabled={isLoading || !gamePk}
              >
                <span />
              </button>
              <button className="icon-button settings" aria-label="Settings">
                <span />
              </button>
            </div>
          </div>
        </header>

        <GamePicker
          error={error}
          game={game}
          gamePk={gamePk}
          isLoading={isLoading}
          isScheduleLoading={isScheduleLoading}
          lastUpdated={lastUpdated}
          mode={pickerMode}
          todaySchedule={todaySchedule}
          yesterdaySchedule={yesterdaySchedule}
          onGamePkChange={setGamePk}
          onModeChange={setPickerMode}
          onPickGame={handlePickGame}
          onSubmit={handleSubmit}
        />

        {game ? (
          <>
            <GameSummary game={game} />
            <LineupBox
              away={game.away.abbreviation}
              home={game.home.abbreviation}
              lineup={game.lineup}
              selectedPlayerId={selectedPlayerId}
              onSelectPlayer={setSelectedPlayerId}
            />
            <PlayerAtBats
              player={selectedPlayer}
              expandedAtBatIndex={expandedPlayerAtBatIndex}
              onToggleAtBat={(index) =>
                setExpandedPlayerAtBatIndex((current) => (current === index ? null : index))
              }
            />
            <PitchSequence
              pitches={game.pitches}
              selectedPitchNumber={selectedPitch?.number ?? null}
              onSelectPitch={setSelectedPitchNumber}
            />
            <PitchDetails pitch={selectedPitch} />
            <AtBatHistory
              atBats={game.atBats.slice(-12).reverse()}
              selectedAtBatIndex={selectedAtBatIndex}
              onSelect={setSelectedAtBatIndex}
            />
            <GuessCard guess={game.guess} lastUpdated={lastUpdated} />
          </>
        ) : (
          <EmptyState />
        )}
        <BottomNav />
      </section>
    </main>
  );
}

function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      <a className="active" href="#top"><span>◯</span>Game</a>
      <a href="#top"><span>♟</span>Matchups</a>
      <a href="#top"><span>▥</span>Stats</a>
      <a href="#top"><span>⚙</span>Settings</a>
    </nav>
  );
}

function GamePicker({
  error,
  game,
  gamePk,
  isLoading,
  isScheduleLoading,
  lastUpdated,
  mode,
  todaySchedule,
  yesterdaySchedule,
  onGamePkChange,
  onModeChange,
  onPickGame,
  onSubmit,
}: {
  error: string;
  game: GameView | null;
  gamePk: string;
  isLoading: boolean;
  isScheduleLoading: boolean;
  lastUpdated: string;
  mode: "today" | "manual";
  todaySchedule: ScheduleGame[];
  yesterdaySchedule: ScheduleGame[];
  onGamePkChange: (value: string) => void;
  onModeChange: (value: "today" | "manual") => void;
  onPickGame: (gamePk: number) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="panel game-form" aria-label="Game picker">
      <div className="picker-header">
        <label htmlFor="gamePk">Games</label>
        <div className="view-toggle compact" aria-label="Game selection mode">
          <button
            type="button"
            className={mode === "today" ? "active" : ""}
            onClick={() => onModeChange("today")}
            aria-pressed={mode === "today"}
          >
            Today
          </button>
          <button
            type="button"
            className={mode === "manual" ? "active" : ""}
            onClick={() => onModeChange("manual")}
            aria-pressed={mode === "manual"}
          >
            Manual
          </button>
          <button type="button" className="calendar-button" aria-label="Open calendar">
            ▦
          </button>
        </div>
      </div>

      {mode === "today" ? (
        <div className="game-list">
          {isScheduleLoading ? <p className="empty-copy">Loading today&apos;s games...</p> : null}
          {!isScheduleLoading && todaySchedule.length === 0 && yesterdaySchedule.length === 0 ? (
            <p className="empty-copy">No MLB games found for today or yesterday.</p>
          ) : null}
          <ScheduleSection
            title="Today"
            games={todaySchedule}
            gamePk={gamePk}
            onPickGame={onPickGame}
          />
          <ScheduleSection
            title="Yesterday"
            games={yesterdaySchedule}
            gamePk={gamePk}
            onPickGame={onPickGame}
          />
        </div>
      ) : (
        <form onSubmit={onSubmit}>
          <div className="input-row">
            <input
              id="gamePk"
              inputMode="numeric"
              pattern="[0-9]*"
              value={gamePk}
              onChange={(event) => onGamePkChange(event.target.value.trim())}
              placeholder="Enter gamePk"
              aria-describedby={error ? "game-error" : undefined}
            />
            <button type="submit" disabled={isLoading || !gamePk}>
              {isLoading ? "Loading" : "Load Game"}
            </button>
          </div>
        </form>
      )}

      <div className="form-status">
        <span className={error ? "status-dot error" : "status-dot"} />
        <span id={error ? "game-error" : undefined}>
          {error ||
            (game
              ? `${game.isLive ? "Auto-refreshing every 3s" : "Loaded"}${lastUpdated ? ` · ${lastUpdated}` : ""}`
              : "Pick today's game or enter a gamePk")}
        </span>
      </div>
    </section>
  );
}

function ScheduleSection({
  title,
  games,
  gamePk,
  onPickGame,
}: {
  title: string;
  games: ScheduleGame[];
  gamePk: string;
  onPickGame: (gamePk: number) => void;
}) {
  if (games.length === 0) return null;

  return (
    <div className="schedule-section">
      <h3>{title}</h3>
      {games.map((scheduledGame) => (
        <button
          key={scheduledGame.gamePk}
          className={`game-option ${String(scheduledGame.gamePk) === gamePk ? "selected" : ""}`}
          type="button"
          onClick={() => onPickGame(scheduledGame.gamePk)}
        >
          <span className="game-matchup">
            <b>{scheduledGame.teams?.away?.team?.abbreviation || "AWY"}</b>
            <em>@</em>
            <b>{scheduledGame.teams?.home?.team?.abbreviation || "HME"}</b>
          </span>
          <span className="game-scoreline">
            <strong>{formatScheduleScore(scheduledGame)}</strong>
            <small>{formatScheduleStatus(scheduledGame)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

function GameSummary({ game }: { game: GameView }) {
  return (
    <section className="panel scoreboard" aria-label="Current game state">
      <div className="score-meta">
        <span>{game.officialDate}</span>
        <span className="live-pill">{game.status}</span>
      </div>

      <div className="score-row">
        <TeamBadge team={game.away} side="away" />
        <div className="score-number">{game.away.runs}</div>
        <BaseDiamond runners={game.runners} />
        <div className="score-number">{game.home.runs}</div>
        <TeamBadge team={game.home} side="home" />
      </div>

      <div className="state-grid">
        <StatTile label="Inning" value={game.inning} />
        <StatTile label="Count" value={game.count} />
        <StatTile label="Outs" value={`${game.outs}`} />
        <StatTile label="Runners" value={game.runners} />
      </div>

      <div className="matchup">
        <div>
          <span>{game.atBatLabel}</span>
          <strong>{game.batter}</strong>
        </div>
        <div>
          <span>Pitching</span>
          <strong>{game.pitcher}</strong>
        </div>
      </div>
    </section>
  );
}

function LineupBox({
  away,
  home,
  lineup,
  selectedPlayerId,
  onSelectPlayer,
}: {
  away: string;
  home: string;
  lineup: LineupPlayer[];
  selectedPlayerId: number | null;
  onSelectPlayer: (id: number) => void;
}) {
  if (lineup.length === 0) return null;

  const awayPlayers = lineup.filter((player) => player.teamSide === "away");
  const homePlayers = lineup.filter((player) => player.teamSide === "home");

  return (
    <section className="panel lineup-panel" aria-label="Lineup box score">
      <div className="panel-title">
        <h2>Lineup</h2>
        <span>Tap hitter</span>
      </div>
      <LineupTable
        label={away}
        players={awayPlayers}
        selectedPlayerId={selectedPlayerId}
        onSelectPlayer={onSelectPlayer}
      />
      <LineupTable
        label={home}
        players={homePlayers}
        selectedPlayerId={selectedPlayerId}
        onSelectPlayer={onSelectPlayer}
      />
    </section>
  );
}

function LineupTable({
  label,
  players,
  selectedPlayerId,
  onSelectPlayer,
}: {
  label: string;
  players: LineupPlayer[];
  selectedPlayerId: number | null;
  onSelectPlayer: (id: number) => void;
}) {
  if (players.length === 0) return null;

  return (
    <div className="lineup-table">
      <div className="lineup-team">{label}</div>
      <div className="lineup-head" aria-hidden="true">
        <span>Player</span>
        <span>AB</span>
        <span>H</span>
        <span>BB</span>
        <span>K</span>
      </div>
      {players.map((player) => (
        <button
          key={player.id}
          type="button"
          className={selectedPlayerId === player.id ? "lineup-row selected" : "lineup-row"}
          onClick={() => onSelectPlayer(player.id)}
        >
          <span>{player.shortName}</span>
          <span>{player.stats.ab}</span>
          <span>{player.stats.h}</span>
          <span>{player.stats.bb}</span>
          <span>{player.stats.k}</span>
        </button>
      ))}
    </div>
  );
}

function PlayerAtBats({
  player,
  expandedAtBatIndex,
  onToggleAtBat,
}: {
  player: LineupPlayer | null;
  expandedAtBatIndex: number | null;
  onToggleAtBat: (index: number) => void;
}) {
  if (!player) return null;

  return (
    <section className="panel player-ab-panel" aria-label={`${player.name} at-bats`}>
      <div className="panel-title">
        <h2>{player.shortName}</h2>
        <span>
          {player.stats.ab}-{player.stats.h}, {player.stats.bb} BB
        </span>
      </div>
      <div className="player-ab-list">
        {player.atBats.map((atBat) => (
          <div key={atBat.index} className="player-ab-item">
            <button
              type="button"
              className={expandedAtBatIndex === atBat.index ? "player-ab-row selected" : "player-ab-row"}
              onClick={() => onToggleAtBat(atBat.index)}
            >
              <span>{atBat.inning}</span>
              <strong>{atBat.meta}</strong>
              <small>{atBat.pitchCount} pitches</small>
            </button>
            {expandedAtBatIndex === atBat.index ? <InlinePitchSequence atBat={atBat} /> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function InlinePitchSequence({ atBat }: { atBat: AtBatSummary }) {
  const [selectedPitchNumber, setSelectedPitchNumber] = useState<number | null>(
    atBat.pitches.at(-1)?.number ?? null,
  );
  const selectedPitch =
    atBat.pitches.find((pitch) => pitch.number === selectedPitchNumber) ?? atBat.pitches.at(-1) ?? null;

  return (
    <div className="inline-sequence">
      <PitchSequence
        pitches={atBat.pitches}
        selectedPitchNumber={selectedPitch?.number ?? null}
        onSelectPitch={setSelectedPitchNumber}
      />
      <PitchDetails pitch={selectedPitch} />
    </div>
  );
}

function AtBatHistory({
  atBats,
  selectedAtBatIndex,
  onSelect,
}: {
  atBats: AtBatSummary[];
  selectedAtBatIndex: number | null;
  onSelect: (index: number | null) => void;
}) {
  if (atBats.length === 0) return null;

  return (
    <section className="panel history-panel" aria-label="At-bat history">
      <div className="panel-title">
        <h2>At-Bat History</h2>
        <button type="button" className="text-button" onClick={() => onSelect(null)}>
          Live
        </button>
      </div>
      <div className="history-strip">
        {atBats.map((atBat) => (
          <button
            key={atBat.index}
            type="button"
            className={selectedAtBatIndex === atBat.index ? "history-chip selected" : "history-chip"}
            onClick={() => onSelect(atBat.index)}
          >
            <span>{atBat.label}</span>
            <small>{atBat.meta}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function PitchSequence({
  pitches,
  selectedPitchNumber,
  onSelectPitch,
}: {
  pitches: PitchView[];
  selectedPitchNumber: number | null;
  onSelectPitch: (number: number) => void;
}) {
  const [viewMode, setViewMode] = useState<"list" | "zone">("list");
  const locatedPitches = pitches.filter(
    (pitch) => typeof pitch.px === "number" && typeof pitch.pz === "number",
  );

  return (
    <section className="panel pitch-panel" aria-label="Current at-bat pitch sequence">
      <div className="panel-title">
        <h2>Pitch Sequence</h2>
        <div className="view-toggle" aria-label="Pitch sequence view">
          <button
            type="button"
            className={viewMode === "list" ? "active" : ""}
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
          >
            List
          </button>
          <button
            type="button"
            className={viewMode === "zone" ? "active" : ""}
            onClick={() => setViewMode("zone")}
            aria-pressed={viewMode === "zone"}
          >
            Zone
          </button>
        </div>
      </div>

      <PitchShapeLegend />

      {pitches.length && viewMode === "list" ? (
        <ol className="pitch-list">
          {pitches.map((pitch) => (
            <li key={pitch.number}>
              <button
                type="button"
                className={selectedPitchNumber === pitch.number ? "pitch-row selected" : "pitch-row"}
                onClick={() => onSelectPitch(pitch.number)}
              >
                <span className="pitch-index" style={{ background: pitch.color }}>
                  {pitch.number}
                </span>
                <span className="pitch-count">{pitch.count}</span>
                <div className="pitch-main">
                  <strong>{pitch.result}</strong>
                  <span>
                    {pitch.velocity} {pitch.type}
                  </span>
                </div>
                <PitchLocation pitch={pitch} />
              </button>
            </li>
          ))}
        </ol>
      ) : pitches.length ? (
        <AtBatZone
          pitches={pitches}
          locatedCount={locatedPitches.length}
          selectedPitchNumber={selectedPitchNumber}
          onSelectPitch={onSelectPitch}
        />
      ) : (
        <p className="empty-copy panel-padding">No pitches recorded for this at-bat yet.</p>
      )}
    </section>
  );
}

function PitchShapeLegend() {
  return (
    <div className="shape-legend" aria-label="Pitch result shape legend">
      <span><i className="legend-dot" /> Taken/other</span>
      <span><i className="legend-x" /> Swing</span>
      <span><i className="legend-circle" /> In play</span>
      <span><i className="legend-triangle" /> Foul</span>
    </div>
  );
}

function AtBatZone({
  pitches,
  locatedCount,
  selectedPitchNumber,
  onSelectPitch,
}: {
  pitches: PitchView[];
  locatedCount: number;
  selectedPitchNumber: number | null;
  onSelectPitch: (number: number) => void;
}) {
  const pitchTypes = Array.from(
    new Map(pitches.map((pitch) => [pitch.type, pitch.color])).entries(),
  );

  return (
    <div className="zone-view">
      <div className="zone-shell">
        <span className="batter-side left">L</span>
        <div className="big-zone" aria-label={`${locatedCount} pitch locations available`}>
          <span className="big-strike-zone" />
          <span className="zone-midline vertical" />
          <span className="zone-midline horizontal" />
          {pitches.map((pitch) => {
            const hasLocation = typeof pitch.px === "number" && typeof pitch.pz === "number";
            const left = hasLocation ? clamp(50 + pitch.px! * 20, 7, 93) : 50;
            const top = hasLocation ? clamp(100 - pitch.pz! * 22, 7, 93) : 50;

            return hasLocation ? (
              <button
                key={pitch.number}
                type="button"
                className={selectedPitchNumber === pitch.number ? "zone-marker selected" : "zone-marker"}
                style={{ left: `${left}%`, top: `${top}%` }}
                onClick={() => onSelectPitch(pitch.number)}
                aria-label={`${pitch.number}. ${pitch.result}, ${pitch.type}`}
              >
                <PitchMarkerDot pitch={pitch} className="zone-pitch-dot">
                  {pitch.number}
                </PitchMarkerDot>
              </button>
            ) : null;
          })}
        </div>
        <span className="batter-side right">R</span>
      </div>

      <div className="zone-legend">
        <strong>{locatedCount} plotted</strong>
        <span>{pitches.length - locatedCount} without location</span>
      </div>
      <div className="pitch-type-legend" aria-label="Pitch type colors">
        {pitchTypes.map(([type, color]) => (
          <span key={type}>
            <i style={{ background: color }} />
            {type}
          </span>
        ))}
      </div>
    </div>
  );
}

function PitchDetails({ pitch }: { pitch: PitchView | null }) {
  return (
    <section className="panel details-panel" aria-label="Selected pitch details">
      <div className="panel-title">
        <h2>Pitch Details</h2>
        <span>{pitch ? `Pitch ${pitch.number}` : "None"}</span>
      </div>
      {pitch ? (
        <div className="detail-grid">
          <StatTile label="Type" value={pitch.type} />
          <StatTile label="Velocity" value={pitch.velocity || "-"} />
          <StatTile label="Result" value={pitch.result} />
          <StatTile label="Exit Velo" value={pitch.exitVelocity} />
          <StatTile label="Count" value={pitch.count} />
          <StatTile label="H Break" value={pitch.inducedHorizontalBreak} />
          <StatTile label="V Break" value={pitch.verticalBreak} />
          <StatTile label="Spin" value={pitch.spinRate} />
        </div>
      ) : (
        <p className="empty-copy panel-padding">Tap a pitch to inspect its movement and contact data.</p>
      )}
    </section>
  );
}

function PitchLocation({ pitch }: { pitch: PitchView }) {
  const hasLocation = typeof pitch.px === "number" && typeof pitch.pz === "number";
  const left = hasLocation ? clamp(50 + pitch.px! * 20, 8, 92) : 50;
  const top = hasLocation ? clamp(100 - pitch.pz! * 22, 8, 92) : 50;

  return (
    <div className="zone" aria-label={hasLocation ? "Pitch location available" : "No location"}>
      <span className="strike-zone" />
      {hasLocation ? <PitchMarkerDot pitch={pitch} className="pitch-dot" left={left} top={top} /> : null}
    </div>
  );
}

function PitchMarkerDot({
  pitch,
  className,
  left,
  top,
  children,
}: {
  pitch: PitchView;
  className: string;
  left?: number;
  top?: number;
  children?: React.ReactNode;
}) {
  return (
    <span
      className={`${className} marker-${pitch.marker}`}
      style={
        {
          "--pitch-color": pitch.color,
          left: typeof left === "number" ? `${left}%` : undefined,
          top: typeof top === "number" ? `${top}%` : undefined,
        } as React.CSSProperties
      }
      title={`${pitch.number}. ${pitch.result}, ${pitch.type}`}
    >
      {children ? <span className="marker-label">{children}</span> : null}
    </span>
  );
}

function GuessCard({
  guess,
  lastUpdated,
}: {
  guess: GuessView;
  lastUpdated: string;
}) {
  return (
    <section className="panel guess-panel" aria-label="Next pitch guess">
      <div className="panel-title">
        <h2>Next Pitch Guess</h2>
        <span>{lastUpdated ? `Updated ${lastUpdated}` : "Ready"}</span>
      </div>
      <div className="guess-body">
        <div className="movement-icon" aria-hidden="true">
          <span />
        </div>
        <div>
          <strong>{guess.label}</strong>
          <span>{guess.supportText}</span>
          <small>{guess.confidence}</small>
        </div>
      </div>
    </section>
  );
}

function TeamBadge({ team, side }: { team: TeamView; side: "away" | "home" }) {
  return (
    <div className={`team-badge ${side}`}>
      <span>{team.abbreviation}</span>
      <small>{team.record}</small>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function BaseDiamond({ runners }: { runners: string }) {
  const occupied = new Set(runners.split(", ").filter(Boolean));

  return (
    <div className="diamond" aria-label={`Runners: ${runners}`}>
      <span className={occupied.has("2B") ? "occupied second" : "second"} />
      <span className={occupied.has("3B") ? "occupied third" : "third"} />
      <span className={occupied.has("1B") ? "occupied first" : "first"} />
    </div>
  );
}

function EmptyState() {
  return (
    <section className="panel empty-state">
      <h2>Pick a game to start tracking.</h2>
      <p>
        PitchScope will refresh live games every 3 seconds, plot pitch shapes,
        and keep each plate appearance in reach.
      </p>
    </section>
  );
}

function makeGameView(feed: MlbFeed, selectedAtBatIndex: number | null): GameView {
  const linescore = feed.liveData?.linescore;
  const currentPlay = feed.liveData?.plays?.currentPlay;
  const allPlays = feed.liveData?.plays?.allPlays ?? [];
  const atBats = getAtBatHistory(allPlays);
  const lineup = getLineupPlayers(
    atBats,
    allPlays,
    feed.gameData?.teams?.away?.abbreviation || "AWY",
    feed.gameData?.teams?.home?.abbreviation || "HME",
  );
  const selectedPlay =
    selectedAtBatIndex === null
      ? currentPlay
      : allPlays.find((play) => play.atBatIndex === selectedAtBatIndex) ?? currentPlay;
  const currentPitcherId = linescore?.defense?.pitcher?.id ?? currentPlay?.matchup?.pitcher?.id;
  const pitches = getAtBatPitches(selectedPlay);
  const status = feed.gameData?.status?.abstractGameState || feed.gameData?.status?.detailedState || "Live";

  return {
    status,
    isLive: status.toLowerCase() === "live",
    officialDate: formatDate(feed.gameData?.datetime?.officialDate),
    away: {
      abbreviation: feed.gameData?.teams?.away?.abbreviation || "AWY",
      record: formatRecord(feed.gameData?.teams?.away?.record),
      runs: linescore?.teams?.away?.runs ?? 0,
    },
    home: {
      abbreviation: feed.gameData?.teams?.home?.abbreviation || "HME",
      record: formatRecord(feed.gameData?.teams?.home?.record),
      runs: linescore?.teams?.home?.runs ?? 0,
    },
    inning: formatInning(linescore, selectedPlay),
    count: selectedAtBatIndex === null
      ? formatCount(linescore?.balls, linescore?.strikes, currentPlay?.count)
      : formatCount(selectedPlay?.count?.balls, selectedPlay?.count?.strikes),
    outs: selectedAtBatIndex === null ? linescore?.outs ?? currentPlay?.count?.outs ?? 0 : selectedPlay?.count?.outs ?? 0,
    runners: formatRunners(linescore),
    batter: selectedPlay?.matchup?.batter?.fullName || linescore?.offense?.batter?.fullName || "Unknown batter",
    pitcher: selectedPlay?.matchup?.pitcher?.fullName || linescore?.defense?.pitcher?.fullName || "Unknown pitcher",
    atBatLabel: selectedAtBatIndex === null ? "At Bat" : `AB ${selectedAtBatIndex + 1}`,
    atBatResult: selectedPlay?.result?.description || selectedPlay?.result?.event || "In progress",
    pitches,
    atBats,
    lineup,
    guess: makePitchGuess(allPlays, currentPitcherId, linescore?.balls, linescore?.strikes, currentPlay),
  };
}

function getAtBatHistory(allPlays: Play[]): AtBatSummary[] {
  return allPlays
    .filter((play) => typeof play.atBatIndex === "number" && (play.playEvents ?? []).some((event) => event.isPitch))
    .map((play) => ({
      index: play.atBatIndex ?? 0,
      label: play.matchup?.batter?.fullName?.split(" ").slice(-1)[0] || `AB ${(play.atBatIndex ?? 0) + 1}`,
      meta: play.result?.event || formatInning(undefined, play),
      isComplete: Boolean(play.about?.isComplete),
      batterId: play.matchup?.batter?.id,
      teamSide: play.about?.halfInning === "bottom" ? "home" : "away",
      inning: formatInning(undefined, play),
      pitchCount: (play.playEvents ?? []).filter((event) => event.isPitch).length,
      pitches: getAtBatPitches(play),
    }));
}

function getLineupPlayers(
  atBats: AtBatSummary[],
  allPlays: Play[],
  away: string,
  home: string,
): LineupPlayer[] {
  const byPlayer = new Map<number, LineupPlayer>();

  for (const atBat of atBats) {
    const play = allPlays.find((candidate) => candidate.atBatIndex === atBat.index);
    const id = play?.matchup?.batter?.id;
    const name = play?.matchup?.batter?.fullName;

    if (!id || !name || !atBat.teamSide) continue;

    const player =
      byPlayer.get(id) ??
      ({
        id,
        name,
        shortName: getShortName(name),
        teamSide: atBat.teamSide,
        team: atBat.teamSide === "away" ? away : home,
        atBats: [],
        stats: { ab: 0, h: 0, bb: 0, k: 0 },
      } satisfies LineupPlayer);

    player.atBats.push(atBat);
    applyBoxScoreResult(player, play?.result?.event);
    byPlayer.set(id, player);
  }

  return Array.from(byPlayer.values()).sort((a, b) => {
    if (a.teamSide !== b.teamSide) return a.teamSide === "away" ? -1 : 1;
    return (a.atBats[0]?.index ?? 0) - (b.atBats[0]?.index ?? 0);
  });
}

function applyBoxScoreResult(player: LineupPlayer, event = "") {
  const normalized = event.toLowerCase();

  if (normalized.includes("walk") || normalized.includes("hit by pitch")) {
    player.stats.bb += normalized.includes("walk") ? 1 : 0;
    return;
  }

  if (
    normalized.includes("single") ||
    normalized.includes("double") ||
    normalized.includes("triple") ||
    normalized.includes("home run")
  ) {
    player.stats.ab += 1;
    player.stats.h += 1;
    return;
  }

  if (normalized.includes("strikeout")) {
    player.stats.ab += 1;
    player.stats.k += 1;
    return;
  }

  if (event) {
    player.stats.ab += 1;
  }
}

function getAtBatPitches(play?: Play): PitchView[] {
  const pitchEvents = play?.playEvents?.filter((event) => event.isPitch) ?? [];

  return pitchEvents.map((event, index) => {
    const result = event.details?.call?.description || event.details?.description || "Pitch";
    const type = event.details?.type?.description || "Unknown pitch";
    const spinRate = event.pitchData?.spinRate ?? event.pitchData?.breaks?.spinRate;
    const horizontalBreak = event.pitchData?.breaks?.breakHorizontal ?? event.pitchData?.coordinates?.pfxX;
    const verticalBreak =
      event.pitchData?.breaks?.inducedVerticalBreak ??
      event.pitchData?.breaks?.breakVertical ??
      event.pitchData?.coordinates?.pfxZ;

    return {
      number: index + 1,
      count: formatCount(event.count?.balls, event.count?.strikes),
      result,
      type,
      velocity: event.pitchData?.startSpeed ? `${event.pitchData.startSpeed.toFixed(1)} mph` : "-",
      exitVelocity: event.hitData?.launchSpeed ? `${event.hitData.launchSpeed.toFixed(1)} mph` : "-",
      inducedHorizontalBreak: formatInches(horizontalBreak),
      verticalBreak: formatInches(verticalBreak),
      spinRate: spinRate ? `${Math.round(spinRate)} rpm` : "-",
      marker: getPitchMarker(result),
      color: getPitchTypeColor(type),
      px: event.pitchData?.coordinates?.pX,
      pz: event.pitchData?.coordinates?.pZ,
    };
  });
}

function getPitchMarker(result = ""): PitchMarker {
  const normalized = result.toLowerCase();

  if (normalized.includes("in play")) return "circle";
  if (normalized.includes("foul")) return "triangle";
  if (normalized.includes("swing")) return "x";

  return "dot";
}

function getPitchTypeColor(type = "") {
  const normalized = type.toLowerCase();

  if (normalized.includes("four-seam")) return "#d61f2c";
  if (normalized.includes("two-seam")) return "#e14b2d";
  if (normalized.includes("sinker")) return "#b91524";
  if (normalized.includes("cutter")) return "#f06a3c";
  if (normalized.includes("fastball")) return "#d61f2c";

  if (normalized.includes("change")) return "#1167d8";
  if (normalized.includes("split")) return "#0f8fb8";
  if (normalized.includes("fork")) return "#2857c8";

  if (normalized.includes("curve")) return "#2c9a2c";
  if (normalized.includes("slider")) return "#5aa832";
  if (normalized.includes("sweeper")) return "#16835a";
  if (normalized.includes("slurve")) return "#71a92d";

  return "#52637c";
}

function makePitchGuess(
  allPlays: Play[],
  pitcherId?: number,
  balls?: number,
  strikes?: number,
  currentPlay?: Play,
): GuessView {
  const scores = new Map<string, number>();
  const currentCount = `${balls ?? 0}-${strikes ?? 0}`;
  const currentBatterSide = currentPlay?.matchup?.batSide?.code;
  const currentPitchHand = currentPlay?.matchup?.pitchHand?.code;
  const currentPitches = getAtBatPitches(currentPlay);
  const previousPitchType = currentPitches.at(-1)?.type;

  // Simple weighted model: same pitcher is the pool; same count, handedness
  // matchup, and recent usage add weight. Repeating the previous pitch is
  // slightly discounted so the guess is not just "last pitch again."
  for (const play of allPlays) {
    if (play.matchup?.pitcher?.id !== pitcherId) continue;

    for (const event of play.playEvents ?? []) {
      if (!event.isPitch) continue;

      const pitchType = event.details?.type?.description;
      if (!pitchType) continue;

      let weight = 1;
      if (formatCount(event.count?.balls, event.count?.strikes) === currentCount) weight += 2.5;
      if (play.matchup?.batSide?.code === currentBatterSide) weight += 0.75;
      if (play.matchup?.pitchHand?.code === currentPitchHand) weight += 0.5;
      if (pitchType === previousPitchType) weight -= 0.5;

      scores.set(pitchType, (scores.get(pitchType) ?? 0) + Math.max(weight, 0.25));
    }
  }

  const chosen = topEntry(scores);

  if (!chosen) {
    return {
      label: "Need More Pitches",
      supportText: "No pitcher trend yet",
      confidence: "Waiting for a pattern",
    };
  }

  const [label, score] = chosen;
  const total = Array.from(scores.values()).reduce((sum, value) => sum + value, 0);
  const percent = Math.round((score / Math.max(total, 1)) * 100);

  return {
    label,
    supportText: `Weighted by ${currentCount}, handedness, and recent pitch`,
    confidence: `${percent}% model share`,
  };
}

function topEntry(map: Map<string, number>) {
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1])[0];
}

function formatScheduleStatus(game: ScheduleGame) {
  const state = game.status?.abstractGameState || game.status?.detailedState || "Scheduled";

  if (game.gameDate) {
    const time = new Date(game.gameDate).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    return state === "Preview" || state === "Scheduled" ? time : state;
  }

  return state;
}

function formatScheduleScore(game: ScheduleGame) {
  const away = game.teams?.away?.score;
  const home = game.teams?.home?.score;

  if (typeof away === "number" && typeof home === "number") {
    return `${away} - ${home}`;
  }

  return "vs";
}

function formatInning(linescore?: Linescore, play?: Play) {
  if (linescore?.inningHalf && linescore.currentInningOrdinal) {
    return `${linescore.inningHalf} ${linescore.currentInningOrdinal}`;
  }

  if (play?.about?.halfInning && play.about.inning) {
    return `${capitalize(play.about.halfInning)} ${ordinal(play.about.inning)}`;
  }

  return "Pre-game";
}

function formatCount(balls?: number, strikes?: number, fallback?: { balls?: number; strikes?: number }) {
  return `${balls ?? fallback?.balls ?? 0}-${strikes ?? fallback?.strikes ?? 0}`;
}

function formatRunners(linescore?: Linescore) {
  const runners = [
    linescore?.offense?.first ? "1B" : "",
    linescore?.offense?.second ? "2B" : "",
    linescore?.offense?.third ? "3B" : "",
  ].filter(Boolean);

  return runners.length ? runners.join(", ") : "None";
}

function formatRecord(record?: { wins?: number; losses?: number }) {
  if (typeof record?.wins !== "number" || typeof record.losses !== "number") {
    return "-";
  }

  return `${record.wins}-${record.losses}`;
}

function formatDate(date?: string) {
  if (!date) return "Today";

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

function getShortName(name: string) {
  const pieces = name.split(" ");
  const suffixes = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);
  const lastPiece = pieces.at(-1) || "";
  const hasSuffix = suffixes.has(lastPiece.toLowerCase().replace(",", ""));
  const lastName = hasSuffix
    ? pieces.slice(Math.max(1, pieces.length - 2)).join(" ")
    : lastPiece || name;
  const firstInitial = pieces[0]?.charAt(0);

  return firstInitial ? `${firstInitial}. ${lastName}` : lastName;
}

function formatLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatInches(value?: number) {
  return typeof value === "number" ? `${value.toFixed(1)} in` : "-";
}

function ordinal(value: number) {
  const suffix =
    value % 10 === 1 && value % 100 !== 11
      ? "st"
      : value % 10 === 2 && value % 100 !== 12
        ? "nd"
        : value % 10 === 3 && value % 100 !== 13
          ? "rd"
          : "th";
  return `${value}${suffix}`;
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
