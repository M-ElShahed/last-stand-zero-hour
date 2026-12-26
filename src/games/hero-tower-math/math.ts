export type GateOperation = 'add' | 'subtract' | 'multiply' | 'divide' | 'percent' | 'recruit' | 'shield';
export interface MathGate { id: string; operation: GateOperation; value: number; label: string; result: number; }
export interface Combatant { id: string; name: string; power: number; kind: 'goblin' | 'orc' | 'archer' | 'shield' | 'splitter' | 'guardian'; hp: number; boss?: boolean; }

export function applyGate(power: number, gate: Pick<MathGate, 'operation' | 'value'>): number {
  const safe = Math.max(1, Math.floor(Number.isFinite(power) ? power : 1));
  const value = Number.isFinite(gate.value) ? gate.value : 0;
  let result: number;
  switch (gate.operation) {
    case 'add': result = safe + value; break;
    case 'subtract': result = safe - value; break;
    case 'multiply': result = safe * value; break;
    case 'divide': result = Math.floor(safe / Math.max(1, value)); break;
    case 'percent': result = Math.floor(safe * (1 + value / 100)); break;
    case 'recruit': result = safe + value; break;
    case 'shield': result = safe; break;
  }
  return Math.max(1, Math.min(99999, Math.floor(Number.isFinite(result) ? result : 99999)));
}
export function formatGate(gate: Pick<MathGate, 'operation' | 'value'>): string {
  const symbols: Record<GateOperation, string> = { add: '+', subtract: '−', multiply: '×', divide: '÷', percent: '+', recruit: '+', shield: '🛡' };
  return gate.operation === 'percent' ? `+${gate.value}%` : gate.operation === 'shield' ? 'SHIELD' : `${symbols[gate.operation]}${gate.value}`;
}
export function makeGatePair(power: number, stage: number, choice: number): [MathGate, MathGate] {
  const tier = Math.floor((stage - 1) / 6);
  const base = Math.max(4, Math.round(power * (0.12 + tier * 0.025)));
  const operations: GateOperation[] = stage < 4 ? ['add', 'subtract'] : stage < 9 ? ['add', 'multiply'] : ['multiply', 'percent', 'divide', 'recruit'];
  const aOp = operations[(stage + choice) % operations.length];
  const bOp = operations[(stage + choice + 1) % operations.length];
  const candidates = [
    { operation: aOp, value: aOp === 'multiply' ? 2 : aOp === 'divide' ? 2 : aOp === 'percent' ? 25 : base },
    { operation: bOp, value: bOp === 'multiply' ? 2 : bOp === 'divide' ? 2 : bOp === 'percent' ? 15 : Math.max(2, Math.floor(base * 0.65)) },
  ] as const;
  return candidates.map((candidate, index) => {
    const gate = { operation: candidate.operation, value: candidate.value };
    return { id: `s${stage}-c${choice}-g${index}`, ...gate, label: formatGate(gate), result: applyGate(power, gate) };
  }) as [MathGate, MathGate];
}
export function canDefeat(power: number, enemy: Combatant): boolean { return power >= enemy.power; }
export function resolveCombat(power: number, enemy: Combatant): { victory: boolean; remainingPower: number; reward: number } {
  if (!canDefeat(power, enemy)) return { victory: false, remainingPower: Math.max(1, power - Math.ceil(enemy.power * 0.12)), reward: 0 };
  return { victory: true, remainingPower: Math.max(1, power - Math.ceil(enemy.power * (enemy.boss ? 0.28 : 0.08))), reward: enemy.boss ? 180 : 20 + Math.floor(enemy.power * 0.12) };
}
