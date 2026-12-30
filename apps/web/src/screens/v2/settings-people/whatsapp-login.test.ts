import { describe, expect, it } from 'vitest';
import { passwordProblem } from '@uptimo/domain';
import {
  codePrefix,
  proposedUsername,
  simplePassword,
  whatsappNumber,
  whatsappUrl,
} from './whatsapp-login.js';

describe('send a login on WhatsApp', () => {
  it('reads Indian numbers saved with or without 91', () => {
    expect(whatsappNumber('+919876543210')).toBe('919876543210');
    expect(whatsappNumber('9876543210')).toBe('919876543210');
    expect(whatsappNumber('098765 43210')).toBe('919876543210');
    expect(whatsappNumber('91 98765-43210')).toBe('919876543210');
    expect(whatsappNumber('+44 7700 900123')).toBe('447700900123');
  });
  it('refuses what cannot be a mobile', () => {
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappNumber('')).toBeNull();
    expect(whatsappNumber('12345')).toBeNull();
    expect(whatsappNumber('+91 12345')).toBeNull();
  });
  it('makes simple passwords that pass the password rules', () => {
    for (let i = 0; i < 300; i += 1) {
      const password = simplePassword('cepl1234');
      expect(password).toMatch(/^[a-z]+\d{4,}$/);
      expect(passwordProblem(password, 'cepl1234')).toBeNull();
    }
  });
  it('opens WhatsApp Web on a desk and the app on a phone, message encoded', () => {
    expect(whatsappUrl('919876543210', 'a b\nc', false)).toBe(
      'https://web.whatsapp.com/send?phone=919876543210&text=a%20b%0Ac',
    );
    expect(whatsappUrl('919876543210', 'x', true)).toBe('https://wa.me/919876543210?text=x');
  });
});

describe('a user ID for a person with no login', () => {
  const people = [1, 2, 3, 4].map((n) => ({
    id: `p${n}`,
    name: `Person ${n}`,
    employeeCode: `10${n}`,
  }));
  const logins = [1, 2, 3].map((n) => ({
    username: `cepl10${n}`,
    personId: `p${n}`,
    shared: false,
  }));
  it('follows the company pattern with the employee code', () => {
    expect(codePrefix(people, logins)).toBe('cepl');
    expect(proposedUsername(people[3]!, people, logins)).toBe('cepl104');
  });
  it('uses the name when there is no pattern or no code', () => {
    expect(codePrefix(people, logins.slice(0, 2))).toBeNull();
    expect(proposedUsername({ id: 'x', name: 'Tarak P' }, people, [])).toBe('tarakp');
    expect(
      proposedUsername({ id: 'x', name: 'Tarak P' }, people, [
        { username: 'tarakp', personId: 'y', shared: false },
      ]),
    ).toBe('tarakp2');
    expect(proposedUsername({ id: 'x', name: 'Al' }, [], [])).toBe('al1');
  });
});
