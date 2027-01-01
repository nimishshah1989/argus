/** What any sign-in may do, whatever its role holds, and why. Everything else must refuse a login with nothing. */
export const OPEN_TO_ANY_SIGN_IN: Readonly<Record<string, string>> = {
  'GET /api/v1/auth/me': 'who am I, and what do I hold',
  'GET /api/v1/auth/acting': 'a shared phone lists who may use it',
  'POST /api/v1/auth/acting': 'a shared phone says who is using it',
  'POST /api/v1/auth/logout': 'sign out',
  'POST /api/v1/auth/password': 'change my own password',
  'GET /api/v1/auth/sessions': 'my own devices',
  'DELETE /api/v1/auth/sessions/:id': 'sign one of my own devices out',
  'GET /api/v1/config': 'the plant lists every screen needs to draw itself',
  'GET /api/v1/fault-codes/rules':
    "the plant's approved code words, which the close-out card reads with (ADR 0331)",
  'GET /api/v1/push/key': "the server's public push key",
  'POST /api/v1/push/subscribe': 'this phone registers for its own alerts',
  'POST /api/v1/push/unsubscribe': 'this phone stops its own alerts',
  'POST /api/v1/push/test': 'a test alert to my own phones',
  // Reads every sign-in has had since M1; ADR 0130 leaves them open ("Not in this decision").
  'GET /api/v1/state': 'the open tickets: the floor, the desk and the board all draw from it',
  'GET /api/v1/state/crew': 'who is on which open ticket',
  'GET /api/v1/tickets': 'ticket lists (Mine, Team, closed)',
  'GET /api/v1/tickets/recent-codes': 'the codes used lately, to offer on a form',
  'GET /api/v1/tickets/:id': 'one ticket',
  'GET /api/v1/files/:id': 'a photo or file attached to a ticket',
  // Bhaven's review row 83 (ADR 0215): a breakdown's photos are part of the ticket, seen by whoever sees the ticket.
  'GET /api/v1/tickets/:id/photos': "a ticket's photos",
  'GET /api/v1/tickets/:id/photos/:photoId': 'one photo of a ticket',
  // Judged with the ticket in hand (own report, own cell): an unknown ticket is 404 before any role question.
  'GET /api/v1/tickets/:id/pdf':
    'the breakdown PDF: allowed per ticket, refused in access-map and report tests',
  // ADR 0285: anyone who uses the app may tell its makers what is wrong; the wall board and support are refused.
  'POST /api/v1/feedback': 'report an app problem or idea',
  'GET /api/v1/feedback/mine': 'my own app reports',
  // ADR 0431: anyone who signs in as themselves may ask for leave and see their own; signing is judged per request
  // against the company's approval steps, and a shared phone or the wall board is refused outright.
  'GET /api/v1/leave': 'my own leave requests, and those waiting for me to sign',
  'POST /api/v1/leave': 'ask for my own leave',
  'POST /api/v1/leave/:id/sign': 'sign a leave request: judged against its approval step',
  'POST /api/v1/leave/:id/cancel': 'take back my own leave request',
};
