export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type Puzzle = {
  puzzle: number[];
  solution: number[];
  difficulty: Difficulty;
  seed: string;
};

const CLUES: Record<Difficulty, number> = { easy: 42, medium: 36, hard: 30, expert: 25 };

export function hashSeed(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function isAllowed(board: number[], index: number, value: number) {
  const row = Math.floor(index / 9);
  const col = index % 9;
  for (let i = 0; i < 9; i++) {
    if (i !== col && board[row * 9 + i] === value) return false;
    if (i !== row && board[i * 9 + col] === value) return false;
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r++) {
    for (let c = boxCol; c < boxCol + 3; c++) {
      const cell = r * 9 + c;
      if (cell !== index && board[cell] === value) return false;
    }
  }
  return true;
}

export function candidates(board: number[], index: number) {
  if (board[index]) return [];
  return Array.from({ length: 9 }, (_, i) => i + 1).filter((value) => isAllowed(board, index, value));
}

function fillBoard(board: number[], random: () => number): boolean {
  let bestIndex = -1;
  let bestCandidates: number[] = [];
  for (let index = 0; index < 81; index++) {
    if (board[index]) continue;
    const options = candidates(board, index);
    if (!options.length) return false;
    if (bestIndex < 0 || options.length < bestCandidates.length) {
      bestIndex = index;
      bestCandidates = options;
      if (options.length === 1) break;
    }
  }
  if (bestIndex < 0) return true;
  for (const value of shuffled(bestCandidates, random)) {
    board[bestIndex] = value;
    if (fillBoard(board, random)) return true;
    board[bestIndex] = 0;
  }
  return false;
}

export function solve(board: number[]) {
  const copy = [...board];
  return fillBoard(copy, () => 0.5) ? copy : null;
}

export function countSolutions(board: number[], limit = 2) {
  const copy = [...board];
  let count = 0;
  const visit = () => {
    if (count >= limit) return;
    let bestIndex = -1;
    let bestCandidates: number[] = [];
    for (let index = 0; index < 81; index++) {
      if (copy[index]) continue;
      const options = candidates(copy, index);
      if (!options.length) return;
      if (bestIndex < 0 || options.length < bestCandidates.length) {
        bestIndex = index;
        bestCandidates = options;
      }
    }
    if (bestIndex < 0) { count++; return; }
    for (const value of bestCandidates) {
      copy[bestIndex] = value;
      visit();
      copy[bestIndex] = 0;
      if (count >= limit) return;
    }
  };
  visit();
  return count;
}

export function generatePuzzle(difficulty: Difficulty, seed: string): Puzzle {
  const random = seededRandom(hashSeed(`${seed}:${difficulty}`));
  const solution = Array(81).fill(0);
  fillBoard(solution, random);
  const puzzle = [...solution];
  const order = shuffled(Array.from({ length: 81 }, (_, index) => index), random);
  let clues = 81;
  for (const index of order) {
    if (clues <= CLUES[difficulty]) break;
    const value = puzzle[index];
    puzzle[index] = 0;
    if (countSolutions(puzzle) !== 1) puzzle[index] = value;
    else clues--;
  }
  return { puzzle, solution, difficulty, seed };
}

export function peers(index: number) {
  const row = Math.floor(index / 9);
  const col = index % 9;
  const result = new Set<number>();
  for (let i = 0; i < 9; i++) { result.add(row * 9 + i); result.add(i * 9 + col); }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r++) for (let c = boxCol; c < boxCol + 3; c++) result.add(r * 9 + c);
  result.delete(index);
  return [...result];
}

export function findHint(board: number[], solution: number[]) {
  for (let index = 0; index < 81; index++) {
    if (!board[index] && candidates(board, index).length === 1) return { index, value: solution[index], reason: 'In diesem Feld ist nur noch eine Zahl möglich.' };
  }
  let best = -1;
  let size = 10;
  for (let index = 0; index < 81; index++) {
    if (!board[index]) {
      const count = candidates(board, index).length;
      if (count && count < size) { best = index; size = count; }
    }
  }
  return best >= 0 ? { index: best, value: solution[best], reason: `Dieses Feld hat nur ${size} mögliche Kandidaten.` } : null;
}
