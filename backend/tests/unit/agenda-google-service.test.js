// Google Agenda — montagem do convite .ics (RFC 5545). Mecanismo puro, sem rede/e-mail real.
// Nunca teve teste nenhum até agora (achado na auditoria de cobertura de 22/12/2026).
const test = require('node:test');
const assert = require('node:assert/strict');

const { montarIcs, uidEvento } = require('../../src/services/agendaGoogleService');

test('uidEvento: é determinístico (tipo-id@domínio) — a mesma chave sempre gera o mesmo UID', () => {
  const a = uidEvento('compromisso', 42);
  const b = uidEvento('compromisso', 42);
  assert.equal(a, b);
  assert.match(a, /^compromisso-42@/);
  assert.notEqual(a, uidEvento('compromisso', 43));
  assert.notEqual(a, uidEvento('tarefa', 42));
});

test('montarIcs: evento com horário usa DTSTART/DTEND com TZID (não dia inteiro)', () => {
  const ics = montarIcs({
    uid: 'compromisso-1@teste', sequence: 0, method: 'REQUEST',
    resumo: 'Reunião', descricao: 'Pauta', data: '2027-03-10', diaTodo: false,
    horaInicio: '09:00', horaFim: '10:30', destinatarioEmail: 'fulano@example.invalid', destinatarioNome: 'Fulano',
  });
  assert.match(ics, /METHOD:REQUEST/);
  assert.match(ics, /UID:compromisso-1@teste/);
  assert.match(ics, /SEQUENCE:0/);
  assert.match(ics, /DTSTART;TZID=America\/Sao_Paulo:20270310T090000/);
  assert.match(ics, /DTEND;TZID=America\/Sao_Paulo:20270310T103000/);
  assert.match(ics, /SUMMARY:Reunião/);
  assert.match(ics, /DESCRIPTION:Pauta/);
  assert.match(ics, /ATTENDEE;CN=Fulano;RSVP=TRUE:mailto:fulano@example\.invalid/);
  assert.match(ics, /STATUS:CONFIRMED/);
  assert.match(ics, /BEGIN:VTIMEZONE/, 'evento com horário leva o bloco de fuso horário');
});

test('montarIcs: evento "dia todo" usa DTSTART/DTEND só com data (DTEND é o dia SEGUINTE, exclusivo) e não leva VTIMEZONE', () => {
  const ics = montarIcs({
    uid: 'compromisso-2@teste', sequence: 0, method: 'REQUEST',
    resumo: 'Feriado', data: '2027-03-10', diaTodo: true,
    destinatarioEmail: 'fulano@example.invalid',
  });
  assert.match(ics, /DTSTART;VALUE=DATE:20270310/);
  assert.match(ics, /DTEND;VALUE=DATE:20270311/, 'dia seguinte, não o mesmo dia');
  assert.ok(!ics.includes('BEGIN:VTIMEZONE'), 'evento de dia inteiro não precisa de fuso horário');
  assert.ok(!ics.includes('DESCRIPTION'), 'sem descrição informada, a linha não aparece');
});

test('montarIcs: cancelamento (method CANCEL) muda o STATUS para CANCELLED, mesmo UID e SEQUENCE maior', () => {
  const ics = montarIcs({
    uid: 'compromisso-3@teste', sequence: 2, method: 'CANCEL',
    resumo: 'Reunião', data: '2027-03-10', diaTodo: true, destinatarioEmail: 'fulano@example.invalid',
  });
  assert.match(ics, /METHOD:CANCEL/);
  assert.match(ics, /STATUS:CANCELLED/);
  assert.match(ics, /SEQUENCE:2/);
});

test('montarIcs: hora de término ausente vira "início + 1 hora" (inclusive virada de dia, 23h -> 00h)', () => {
  const ics = montarIcs({
    uid: 'x@teste', sequence: 0, method: 'REQUEST', resumo: 'Tarde', data: '2027-03-10', diaTodo: false,
    horaInicio: '23:30', destinatarioEmail: 'fulano@example.invalid',
  });
  assert.match(ics, /DTSTART;TZID=America\/Sao_Paulo:20270310T233000/);
  assert.match(ics, /DTEND;TZID=America\/Sao_Paulo:20270310T003000/, 'não calcula a data seguinte, só a hora vira a meia-noite');
});

test('montarIcs: escapa texto especial do .ics (ponto e vírgula, vírgula, barra invertida, quebra de linha) — nunca quebra o arquivo', () => {
  const ics = montarIcs({
    uid: 'x@teste', sequence: 0, method: 'REQUEST',
    resumo: 'Reunião; importante, urgente \\ ok\nnova linha', data: '2027-03-10', diaTodo: true,
    destinatarioEmail: 'fulano@example.invalid',
  });
  assert.match(ics, /SUMMARY:Reunião\\; importante\\, urgente \\\\ ok\\nnova linha/);
});

test('montarIcs: aceita Date do MySQL (não só string) para a data do evento', () => {
  // new Date(ano, mês, dia) usa os componentes LOCAIS (não UTC) — soData() lê com getFullYear/
  // getMonth/getDate, também locais — assim o teste não depende do fuso horário da máquina.
  const ics = montarIcs({
    uid: 'x@teste', sequence: 0, method: 'REQUEST', resumo: 'x',
    data: new Date(2027, 2, 10), diaTodo: true, destinatarioEmail: 'fulano@example.invalid',
  });
  assert.match(ics, /DTSTART;VALUE=DATE:20270310/);
});
