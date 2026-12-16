// F4: 100 duelos bot×bot em Node (no pátio do castelo), sem NaN, duração média de 20 a 90 s e vitórias dos dois lados.
// Roda o script `scripts/duelos.ts` (worker_threads, um duelo por vez por núcleo) e confere o resumo.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

describe('duelos bot×bot', () => {
  it('100 duelos: sem NaN, média 20–90 s, os dois lados vencem', () => {
    const script = fileURLToPath(new URL('../scripts/duelos.ts', import.meta.url));
    const out = execFileSync(process.execPath, [script, '--n=100', '--json'], { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 600_000 });
    const { summary, results } = JSON.parse(out.trim().split('\n').pop()!);
    expect(results.length).toBe(100);
    expect(summary.nan).toBe(0);
    expect(summary.avg).toBeGreaterThanOrEqual(20);
    expect(summary.avg).toBeLessThanOrEqual(90);
    expect(summary.winsA).toBeGreaterThan(15);
    expect(summary.winsB).toBeGreaterThan(15);
    // quase todo duelo termina (empate por tempo é raro)
    expect(summary.none).toBeLessThan(10);
    // o bot usa a fresta da armadura e faz parry de verdade
    expect(results.reduce((s: number, r: { gaps: number }) => s + r.gaps, 0)).toBeGreaterThan(40);
    expect(results.reduce((s: number, r: { parries: number }) => s + r.parries, 0)).toBeGreaterThan(50);
  }, 600_000);
});
