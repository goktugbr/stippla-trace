import { expect, it } from 'vitest'; import { outline } from '../src/prims'; import { ringArea } from '../src/geom';
it('halkalar aynı yönde', () => { const o = outline([0,0,.5, 10,0,.5, 20,5,.8, 20,20,.4], 1); expect(new Set(o.map(r => Math.sign(ringArea(r)))).size).toBe(1); expect(Math.abs(ringArea(o.at(-1)!))).toBeGreaterThan(15); });
