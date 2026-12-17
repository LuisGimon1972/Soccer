import type { KitVariant, TeamId } from './soccerTypes';

export type TournamentStage = 'semifinal_1' | 'semifinal_2' | 'final' | 'champion';
export type ActiveTournamentStage = Exclude<TournamentStage, 'champion'>;

export interface TournamentEntrant {
  id: string;
  name: string;
  isHuman: boolean;
  teamSlot: TeamId;
  kit?: KitVariant;
}

export interface TournamentMatch {
  id: string;
  stage: ActiveTournamentStage;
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

export interface TournamentMatchResolution {
  nextState: TournamentState;
  humanEliminated: boolean;
  tournamentWon: boolean;
}

function getOpponentSlot(humanSlot: TeamId): TeamId {
  return humanSlot === 'team1' ? 'team2' : 'team1';
}

function createHumanEntrant(teamSlot: TeamId): TournamentEntrant {
  return {
    id: 'p1-human',
    name: 'P1 (VOCÊ)',
    isHuman: true,
    teamSlot,
    kit: 'default',
  };
}

function createTitanAiEntrant(teamSlot: TeamId): TournamentEntrant {
  return {
    id: 'cpu-titan',
    name: 'TITAN UNITED',
    isHuman: false,
    teamSlot,
    kit: 'default',
  };
}

function createAtlasWhiteAiEntrant(teamSlot: TeamId): TournamentEntrant {
  return {
    id: 'cpu-atlas-fila3',
    name: 'ATLAS (FILA 3)',
    isHuman: false,
    teamSlot,
    kit: 'white',
  };
}

function createFinalYellowAiEntrant(teamSlot: TeamId): TournamentEntrant {
  return {
    id: 'cpu-final-fila0',
    name: 'FINAL • FILA 0 (AMARELO)',
    isHuman: false,
    teamSlot,
    kit: 'yellow',
  };
}

function createMatch(
  id: string,
  stage: ActiveTournamentStage,
  label: string,
  home: TournamentEntrant,
  away: TournamentEntrant,
): TournamentMatch {
  return {
    id,
    stage,
    label,
    home,
    away,
    homeScore: null,
    awayScore: null,
    winnerId: null,
  };
}

function normalizeAdvancingEntrant(
  entrant: TournamentEntrant,
  teamSlot: TeamId,
): TournamentEntrant {
  return entrant.isHuman ? { ...entrant, teamSlot, kit: 'default' } : { ...entrant, teamSlot };
}

function cloneMatches(matches: readonly TournamentMatch[]): TournamentMatch[] {
  return matches.map((match) => ({
    ...match,
    home: { ...match.home },
    away: { ...match.away },
  }));
}

export function createFourTeamKnockout(humanSlot: TeamId = 'team2'): TournamentState {
  const cpuSlot = getOpponentSlot(humanSlot);
  const humanEntrant = createHumanEntrant(humanSlot);

  const firstMatch = createMatch(
    'sf1',
    'semifinal_1',
    'SEMIFINAL 1',
    createTitanAiEntrant(cpuSlot),
    humanEntrant,
  );

  const secondMatch = createMatch(
    'sf2',
    'semifinal_2',
    'SEMIFINAL 2 • ATLAS (FILA 3)',
    createAtlasWhiteAiEntrant(cpuSlot),
    humanEntrant,
  );

  const finalMatch = createMatch(
    'final',
    'final',
    'FINAL DO TORNEIO • FILA 0',
    createFinalYellowAiEntrant(cpuSlot),
    humanEntrant,
  );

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
): TournamentMatchResolution {
  const matches = cloneMatches(state.matches);
  const current = matches[state.currentMatchIndex];

  if (!current) {
    return { nextState: state, humanEliminated: false, tournamentWon: false };
  }

  current.homeScore = team1Score;
  current.awayScore = team2Score;

  // Em empates, mantemos a mesma regra anterior (team2 vence) caso não haja desempate prévio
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
    const nextMatch = matches[1];
    if (nextMatch) {
      const cpuSlot = getOpponentSlot(current.away.teamSlot);
      nextMatch.home = createAtlasWhiteAiEntrant(cpuSlot);
      nextMatch.away = normalizeAdvancingEntrant(winner, current.away.teamSlot);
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
    const nextMatch = matches[2];
    if (nextMatch) {
      const cpuSlot = getOpponentSlot(current.away.teamSlot);
      nextMatch.home = createFinalYellowAiEntrant(cpuSlot);
      nextMatch.away = normalizeAdvancingEntrant(winner, current.away.teamSlot);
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
