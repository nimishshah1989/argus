import type { ModelLookupReply, PlateReadingReply } from '@uptimo/shared/machine-plate';

/**
 * A made-up plate and lookup (ADR 0380: the repo is public, so no real plate, plant or person is ever here). The
 * power line is worn, so it starts unticked with its reason; the controller serial was not on the plate.
 */
export const PLATE_FIXTURE: PlateReadingReply = {
  status: 'ready',
  problem: null,
  values: [
    { key: 'make', value: 'ACME Machine Tools', ticked: true, doubt: null },
    { key: 'model', value: 'TL500', ticked: true, doubt: null },
    { key: 'serial', value: 'TL5-21-0417', ticked: true, doubt: null },
    { key: 'year', value: '2021', ticked: true, doubt: null },
    { key: 'controller', value: 'Fanuc', ticked: true, doubt: null },
    { key: 'controllerModel', value: '0i-TF', ticked: true, doubt: null },
    { key: 'controllerSerial', value: null, ticked: false, doubt: null },
    { key: 'powerKw', value: '1? kW', ticked: false, doubt: 'Worn: one digit cannot be read' },
    { key: 'capacityKva', value: '25 kVA', ticked: true, doubt: null },
  ],
};

export const LOOKUP_FIXTURE: ModelLookupReply = {
  status: 'ready',
  problem: null,
  searched: 'ACME Machine Tools TL500',
  found: [
    {
      key: 'swingDiameter',
      value: 600,
      url: 'https://www.acme-machine.example/lathes/tl500',
      title: 'TL500 turning centre',
      quote: 'Swing over bed: 600 mm',
      sourceKind: 'maker',
    },
    {
      key: 'chuckSize',
      value: 380,
      url: 'https://www.acme-machine.example/lathes/tl500',
      title: 'TL500 turning centre',
      quote: 'Chuck: 15 in (380 mm)',
      sourceKind: 'maker',
    },
    {
      key: 'spindleSpeed',
      value: 2500,
      url: 'https://used-machines.example/listing/acme-tl500',
      title: 'Used ACME TL500 for sale',
      quote: 'Max spindle speed 2500 rpm',
      sourceKind: 'dealer',
    },
  ],
};
