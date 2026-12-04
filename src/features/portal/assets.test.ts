import logo from '@/assets/ITSL_1.png';
import counselling from '@/assets/beneficiosterapia.png';
import { describe, expect, it } from 'vitest';

describe('Recursos institucionales', () => {
  it('resuelve el logo usado en Layout desde el alias @/assets', () => {
    expect(logo).toContain('ITSL_1');
    expect(counselling).toContain('beneficiosterapia');
  });
});
