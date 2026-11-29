import type { KitVariant, TeamId } from './soccerTypes';

export type TournamentStage = 'semifinal_1' | 'semifinal_2' | 'final' | 'champion';

export interface TournamentEntrant {
  id: string;
  name: string;
  isHuman: boolean;
  teamSlot: TeamId;
  kit?: KitVariant;
}

export interface TournamentMatch {
  id: string;
  stage: Exclude<TournamentStage, 'champion'>;
  label: string;
  home: TournamentEntrant;
  away: TournamentEntrant;
  homeScore: number | null;
  awayScore: number | null;
  winnerId: string | null;
}

export interface TournamentState {
  active: boolean;
  stage: TournamentStage;
  currentMatchIndex: number;
  matches: TournamentMatch[];
  champion: TournamentEntrant | null;
}

function createAtlasWhiteAiEntrant(): TournamentEntrant {
  return {
    id: 'cpu-atlas-fila3',
    name: 'ATLAS (FILA 3)',
    isHuman: false,
    teamSlot: 'team1',
    kit: 'white',
  };
}

function createFinalYellowAiEntrant(): TournamentEntrant {
  return {
    id: 'cpu-final-fila0',
    name: 'FINAL • FILA 0 (AMARELO)',
    isHuman: false,
    teamSlot: 'team1',
    kit: 'yellow',
  };
}

export function createFourTeamKnockout(humanSlot: TeamId = 'team2'): TournamentState {
  const humanEntrant: TournamentEntrant = {
    id: 'p1-human',
    name: 'P1 (VOCÊ)',
    isHuman: true,
    teamSlot: 'team2',
    kit: 'default',
  };

  const cpuTitan: TournamentEntrant = {
    id: 'cpu-titan',
    name: 'TITAN UNITED',
    isHuman: false,
    teamSlot: 'team1',
    kit: 'default',
  };

  const cpuAtlasFila3 = createAtlasWhiteAiEntrant();
  const cpuFinalFila0 = createFinalYellowAiEntrant();

  const firstMatch: TournamentMatch = {
    id: 'sf1',
    stage: 'semifinal_1',
    label: 'SEMIFINAL 1',
    home: humanSlot === 'team1' ? cpuTitan : cpuTitan,
    away: humanEntrant,
    homeScore: null,
    awayScore: null,
    winnerId: null,
  };

  const secondMatch: TournamentMatch = {
    id: 'sf2',
    stage: 'semifinal_2',
    label: 'SEMIFINAL 2 • ATLAS (FILA 3)',
    home: cpuAtlasFila3,
    away: humanEntrant,
    homeScore: null,
    awayScore: null,
    winnerId: null,
  };

  const finalMatch: TournamentMatch = {
    id: 'final',
    stage: 'final',
    label: 'FINAL DO TORNEIO • FILA 0',
    home: cpuFinalFila0,
    away: humanEntrant,
    homeScore: null,
    awayScore: null,
    winnerId: null,
  };

  return {
    active: true,
    stage: 'semifinal_1',
    currentMatchIndex: 0,
    matches: [firstMatch, secondMatch, finalMatch],
    champion: null,
  };
}

export function resolveTournamentMatchResult(
  state: TournamentState,
  team1Score: number,
  team2Score: number,
): {
  nextState: TournamentState;
  humanEliminated: boolean;
  tournamentWon: boolean;
} {
  const matches = state.matches.map((m) => ({ ...m }));
  const current = matches[state.currentMatchIndex];
  if (!current) {
    return { nextState: state, humanEliminated: false, tournamentWon: false };
  }

  current.homeScore = team1Score;
  current.awayScore = team2Score;

  const team1Won = team1Score > team2Score;
  const winner = team1Won ? current.home : current.away;
  const loser = team1Won ? current.away : current.home;
  current.winnerId = winner.id;

  if (loser.isHuman) {
    return {
      nextState: {
        ...state,
        active: false,
        matches,
        champion: null,
      },
      humanEliminated: true,
      tournamentWon: false,
    };
  }

  if (current.stage === 'semifinal_1') {
    const atlasMatch = matches[1];
    if (atlasMatch) {
      atlasMatch.home = createAtlasWhiteAiEntrant();
      atlasMatch.away = winner.isHuman
        ? { ...winner, teamSlot: 'team2', kit: 'default' }
        : { ...winner, teamSlot: 'team2' };
    }
    return {
      nextState: {
        ...state,
        stage: 'semifinal_2',
        currentMatchIndex: 1,
        matches,
      },
      humanEliminated: false,
      tournamentWon: false,
    };
  }

  if (current.stage === 'semifinal_2') {
    const finalMatch = matches[2];
    if (finalMatch) {
      finalMatch.home = createFinalYellowAiEntrant();
      finalMatch.away = winner.isHuman
        ? { ...winner, teamSlot: 'team2', kit: 'default' }
        : { ...winner, teamSlot: 'team2' };
    }
    return {
      nextState: {
        ...state,
        stage: 'final',
        currentMatchIndex: 2,
        matches,
      },
      humanEliminated: false,
      tournamentWon: false,
    };
  }

  return {
    nextState: {
      ...state,
      active: false,
      stage: 'champion',
      matches,
      champion: winner,
    },
    humanEliminated: false,
    tournamentWon: winner.isHuman,
  };
}
